import PDFDocument from 'pdfkit';
import bwipjs from 'bwip-js';
import { slipStatusOf } from './bookingStatus.js';
import { buildExitQrPayload, exitQrImageBuffer, exitQrImageDataUrl } from './exitQr.js';
import { MEEZAN_QR_BASE64 } from './meezanQr.js';

/**
 * PARQCO booking slip in original challan style.
 *
 * One A4 landscape page carries four copies side by side, like a printed
 * challan book: Driver copy and Admin copy, with a dotted cut line
 * between them. Every copy has the parking header, exit QR, a real Code 128
 * barcode of the challan number, the booking detail box, a Particulars /
 * Amount table, the black total bar and the amount in words.
 *
 * The exit QR payload is unchanged (challan + signed verify code, no
 * personal data), so slips printed before this design still verify at the
 * gate. No identity numbers are printed on the slip.
 */

const C = {
  asphalt: '#171B21',
  paint: '#F2B705',
  text: '#1B1F27',
  label: '#5F6672',
  rowAlt: '#F6F6F3',
  line: '#C9CCC4',
  muted: '#9AA1AB',
};

const STATUS_STYLE = {
  confirmed: { bg: '#E7F4EC', fg: '#155C3F' },
  paid: { bg: '#E7EDFA', fg: '#274B96' },
  pending: { bg: '#FDF0C2', fg: '#6E5200' },
  cancelled: { bg: '#FDECEC', fg: '#8F2424' },
  completed: { bg: '#E9EBE5', fg: '#454B55' },
};

const COPIES = ['Driver Copy', 'Admin Copy'];

// Meezan Bank payment account shown on the booking slip (public payment
// details only, supplied by the owner; never PIN/password/OTP).
export const PAYMENT_ACCOUNT = {
  bank: 'Meezan Bank',
  title: 'MUHAMMAD AKHTAR',
  accountNumber: '12840110411967',
  iban: 'PK86MEZN0012840110411967',
  branch: 'DAAJAL BRANCH',
};
const paymentQrBuffer = () => Buffer.from(MEEZAN_QR_BASE64, 'base64');

const formatDateTime = (value) => {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '-';
  return date
    .toLocaleString('en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
      timeZone: 'Asia/Karachi',
    })
    .replace(/\b(am|pm)\b/i, (m) => m.toUpperCase());
};

const formatDuration = (start, end) => {
  const hours = Math.round(((new Date(end) - new Date(start)) / 36e5) * 10) / 10;
  if (!Number.isFinite(hours)) return '-';
  return `${hours} ${hours === 1 ? 'hour' : 'hours'}`;
};

const money = (n = 0) =>
  Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const formatMoney = (n = 0) => `PKR ${money(n)}`;

// ---------- Amount in words (English, rupees) ----------
const ONES = [
  'zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine',
  'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen',
  'seventeen', 'eighteen', 'nineteen',
];
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty', 'sixty', 'seventy', 'eighty', 'ninety'];

function wordsUnderThousand(n) {
  const parts = [];
  if (n >= 100) {
    parts.push(`${ONES[Math.floor(n / 100)]} hundred`);
    n %= 100;
  }
  if (n >= 20) {
    parts.push(TENS[Math.floor(n / 10)] + (n % 10 ? `-${ONES[n % 10]}` : ''));
  } else if (n > 0) {
    parts.push(ONES[n]);
  }
  return parts.join(' ');
}

/** 3600 -> "Three thousand six hundred rupees only" */
export function amountInWords(value) {
  let n = Math.round(Number(value) || 0);
  if (n <= 0) return 'Zero rupees only';
  const scales = [
    [10000000, 'crore'],
    [100000, 'lakh'],
    [1000, 'thousand'],
  ];
  const parts = [];
  for (const [size, name] of scales) {
    if (n >= size) {
      parts.push(`${wordsUnderThousand(Math.floor(n / size))} ${name}`);
      n %= size;
    }
  }
  if (n > 0) parts.push(wordsUnderThousand(n));
  const text = parts.join(' ');
  return `${text.charAt(0).toUpperCase()}${text.slice(1)} rupees only`;
}

// ---------- Barcode (real Code 128 of the challan number) ----------
export async function barcodeBuffer(challanNumber) {
  if (!challanNumber) return null;
  try {
    return await bwipjs.toBuffer({
      bcid: 'code128',
      text: String(challanNumber),
      scale: 3,
      height: 11,
      includetext: false,
      paddingwidth: 6,
      paddingheight: 2,
    });
  } catch {
    return null;
  }
}

async function barcodeDataUrl(challanNumber) {
  const buffer = await barcodeBuffer(challanNumber);
  return buffer ? `data:image/png;base64,${buffer.toString('base64')}` : null;
}

/**
 * Collects everything the slip needs. Old and new field names are both
 * included so the e-mail template keeps working. The slip status follows
 * the PAYMENT (pending / confirmed / completed / cancelled).
 */
export function buildSlipData({ booking, user, slot, location }) {
  const floor = slot?.floor;
  const floorText = floor ? (/floor/i.test(String(floor)) ? String(floor) : `Floor ${floor}`) : '';
  const label = slipStatusOf(booking);
  const amount = Number(booking.amount) || 0;
  const extraCharge = Number(booking.extraCharge) || 0;
  const totalAmount = amount + extraCharge;

  return {
    bookingId: String(booking._id),
    challanNumber: booking.challanNumber,
    status: label.key,
    statusBadge: label.badge,
    amountLabel: label.amountLabel,
    statusNote: label.note,
    paymentStatus: booking.paymentStatus ?? 'pending',
    name: booking.driverName || user?.name || '-',
    driverName: booking.driverName || user?.name || '-',
    vehicle: booking.vehiclePlate || '-',
    vehiclePlate: booking.vehiclePlate || '-',
    slotId: booking.slotId || '-',
    floor: floorText,
    zone: slot?.zone || '-',
    hourlyRate: slot?.hourlyRate ?? null,
    startTime: booking.startTime,
    endTime: booking.endTime,
    duration: formatDuration(booking.startTime, booking.endTime),
    phone: user?.phone || '-',
    email: user?.email || '-',
    amount,
    extraCharge,
    totalAmount,
    amountInWords: amountInWords(totalAmount),
    bookedAt: booking.createdAt,
    locationName: location?.name || '',
    locationAddress: location?.address || '',
    // Signed exit QR (challan + verify code only, no personal data)
    qrPayload: buildExitQrPayload(booking),
    paymentAccount: PAYMENT_ACCOUNT,
  };
}

/** Adds QR + barcode images (data URLs) for the slip screen. Safe on any slip. */
export async function attachExitQr(slip) {
  if (!slip) return slip;
  if (!slip.qrImageDataUrl) {
    slip.qrImageDataUrl = await exitQrImageDataUrl(slip.qrPayload).catch(() => null);
  }
  if (!slip.barcodeImageDataUrl) {
    slip.barcodeImageDataUrl = await barcodeDataUrl(slip.challanNumber).catch(() => null);
  }
  return slip;
}

function drawCopy(doc, slip, copyLabel, x, y, w, h, qrImage, barcodeImage) {
  const pad = 9;
  const innerX = x + pad;
  const innerW = w - pad * 2;
  const st = STATUS_STYLE[slip.status] || STATUS_STYLE.pending;
  let cy = y;

  // Copy label, like "Student Copy" on a printed challan
  doc.font('Helvetica-Bold').fontSize(9).fillColor(C.text)
    .text(copyLabel, innerX, cy, { lineBreak: false });
  const badgeText = String(slip.statusBadge || slip.status || 'pending').toUpperCase();
  doc.font('Helvetica-Bold').fontSize(7.5);
  const badgeW = doc.widthOfString(badgeText) + 18;
  doc.roundedRect(innerX + innerW - badgeW, cy - 2, badgeW, 15, 7).fill(st.bg);
  doc.fillColor(st.fg)
    .text(badgeText, innerX + innerW - badgeW, cy + 2, { width: badgeW, align: 'center', lineBreak: false });
  cy += 18;

  // Header band: parking P mark + PARQCO name
  const headerH = 46;
  doc.rect(innerX, cy, innerW, headerH).fill(C.asphalt);
  doc.rect(innerX, cy + headerH, innerW, 3).fill(C.paint);
  const logoS = 32;
  const logoX = innerX + 8;
  const logoY = cy + 7;
  doc.roundedRect(logoX, logoY, logoS, logoS, 6).lineWidth(2).strokeColor(C.paint).stroke();
  doc.moveTo(logoX + 6, logoY + 5).lineTo(logoX + 6, logoY + logoS - 5)
    .lineWidth(1.6).strokeColor(C.paint).stroke();
  doc.moveTo(logoX + logoS - 6, logoY + 5).lineTo(logoX + logoS - 6, logoY + logoS - 5)
    .lineWidth(1.6).strokeColor(C.paint).stroke();
  doc.font('Helvetica-Bold').fontSize(19).fillColor('#FFFFFF')
    .text('P', logoX, logoY + 6, { width: logoS, align: 'center', lineBreak: false });
  const wordX = logoX + logoS + 8;
  doc.font('Helvetica-Bold').fontSize(17).fillColor('#FFFFFF')
    .text('PARQCO', wordX, cy + 7, { lineBreak: false });
  doc.font('Helvetica').fontSize(7.5).fillColor(C.muted)
    .text('Smart Parking System', wordX + 1, cy + 28, { lineBreak: false });
  cy += headerH + 9;

  // Location (admin-saved)
  if (slip.locationName || slip.locationAddress) {
    const loc = slip.locationAddress
      ? `${slip.locationName ? `${slip.locationName}, ` : ''}${slip.locationAddress}`
      : slip.locationName;
    doc.font('Helvetica').fontSize(7.5).fillColor(C.label)
      .text(loc, innerX, cy, { width: innerW, height: 20, ellipsis: true });
    cy += 21;
  }

  // QR left, scan instruction right — like "SCAN TO PAY" on a challan
  const qrSize = 56;
  if (qrImage) {
    doc.image(qrImage, innerX, cy, { width: qrSize, height: qrSize });
  }
  const scanX = innerX + qrSize + 8;
  const scanW = innerW - qrSize - 8;
  doc.font('Helvetica-Bold').fontSize(9).fillColor('#155C3F')
    .text('SCAN AT', scanX, cy + 8, { width: scanW, lineBreak: false });
  doc.text('EXIT GATE', scanX, cy + 20, { width: scanW, lineBreak: false });
  doc.font('Helvetica').fontSize(7.5).fillColor(C.label)
    .text('Show this QR code at the exit gate. Admin scans it to verify your vehicle.', scanX, cy + 36, { width: scanW });
  cy += qrSize + 8;

  // Barcode + challan number under it
  doc.moveTo(innerX, cy).lineTo(innerX + innerW, cy).lineWidth(0.7).strokeColor(C.line).stroke();
  cy += 6;
  if (barcodeImage) {
    const barH = 32;
    doc.image(barcodeImage, innerX + 4, cy, { width: innerW - 8, height: barH });
    cy += barH + 3;
  }
  doc.font('Helvetica').fontSize(8).fillColor(C.label)
    .text('Challan No.', innerX, cy, { width: innerW, align: 'center', lineBreak: false });
  doc.font('Helvetica-Bold').fontSize(12.5).fillColor(C.text)
    .text(String(slip.challanNumber || '-'), innerX, cy + 11, { width: innerW, align: 'center', lineBreak: false });
  cy += 30;
  doc.font('Helvetica-Bold').fontSize(8.5).fillColor(C.text)
    .text(`Slip Valid Till: ${formatDateTime(slip.endTime)}`, innerX, cy, { width: innerW, align: 'center', lineBreak: false });
  cy += 13;
  doc.font('Helvetica').fontSize(7.5).fillColor(C.label)
    .text(`Booked: ${formatDateTime(slip.bookedAt)}`, innerX, cy, { width: innerW, align: 'center', lineBreak: false });
  cy += 15;

  // Detail box
  const details = [
    ['Driver', slip.name],
    ['Vehicle', slip.vehicle],
    ['Slot', `${slip.slotId}${slip.floor ? ` (${slip.floor})` : ''}`],
    ['Zone', slip.zone],
    ['Entry', formatDateTime(slip.startTime)],
    ['Booked end', formatDateTime(slip.endTime)],
    ['Duration', slip.duration],
    ['Payment', String(slip.paymentStatus || '-')],
  ];
  const rowH = 14;
  doc.rect(innerX, cy, innerW, rowH * details.length).lineWidth(0.8).strokeColor(C.line).stroke();
  details.forEach(([key, value], i) => {
    const ry = cy + i * rowH;
    if (i % 2 === 0) doc.rect(innerX + 0.5, ry + 0.5, innerW - 1, rowH - 1).fill(C.rowAlt);
    doc.font('Helvetica').fontSize(7.8).fillColor(C.label)
      .text(`${key}:`, innerX + 6, ry + 4.5, { lineBreak: false });
    doc.font('Helvetica-Bold').fontSize(8.2).fillColor(C.text)
      .text(String(value ?? '-'), innerX + 62, ry + 4, { width: innerW - 68, lineBreak: false, ellipsis: true });
  });
  cy += rowH * details.length + 10;

  // Particulars | Amount (Rs) table
  const amountColW = 58;
  const partColW = innerW - amountColW;
  const tableHeadH = 18;
  doc.rect(innerX, cy, innerW, tableHeadH).lineWidth(0.8).strokeColor(C.line).stroke();
  doc.moveTo(innerX + partColW, cy).lineTo(innerX + partColW, cy + tableHeadH)
    .lineWidth(0.8).strokeColor(C.line).stroke();
  doc.font('Helvetica-Bold').fontSize(8.5).fillColor(C.text)
    .text('Particular', innerX, cy + 5, { width: partColW, align: 'center', lineBreak: false });
  doc.text('Amount (Rs)', innerX + partColW, cy + 5, { width: amountColW, align: 'center', lineBreak: false });
  cy += tableHeadH;

  const rateNote = slip.hourlyRate ? ` (${slip.duration} x Rs ${money(slip.hourlyRate)})` : '';
  const lines = [[`Parking charges${rateNote}`, slip.amount]];
  if (slip.extraCharge > 0) lines.push(['Extra charge (overstay)', slip.extraCharge]);
  lines.forEach(([label, value]) => {
    const lh = 26;
    doc.rect(innerX, cy, innerW, lh).lineWidth(0.8).strokeColor(C.line).stroke();
    doc.moveTo(innerX + partColW, cy).lineTo(innerX + partColW, cy + lh)
      .lineWidth(0.8).strokeColor(C.line).stroke();
    doc.font('Helvetica').fontSize(8).fillColor(C.text)
      .text(label, innerX + 6, cy + 5, { width: partColW - 10, height: lh - 6, ellipsis: true });
    doc.font('Helvetica').fontSize(8.5)
      .text(money(value), innerX + partColW, cy + 8, { width: amountColW - 6, align: 'right', lineBreak: false });
    cy += lh;
  });

  // Black total bar
  const totalH = 22;
  doc.rect(innerX, cy, innerW, totalH).fill(C.asphalt);
  doc.font('Helvetica-Bold').fontSize(9).fillColor('#FFFFFF')
    .text(slip.amountLabel === 'AMOUNT PAID' ? 'Total Amount Paid' : 'Total Amount to Pay', innerX + 7, cy + 6, { lineBreak: false });
  doc.font('Helvetica-Bold').fontSize(10.5).fillColor(C.paint)
    .text(money(slip.totalAmount), innerX + partColW, cy + 5, { width: amountColW - 6, align: 'right', lineBreak: false });
  cy += totalH + 7;

  doc.font('Helvetica').fontSize(7.8).fillColor(C.label)
    .text('Amount (In Words):', innerX, cy, { lineBreak: false });
  doc.font('Helvetica-Bold').fontSize(7.8).fillColor(C.text)
    .text(slip.amountInWords || amountInWords(slip.totalAmount), innerX, cy + 11, { width: innerW, height: 24, ellipsis: true });
  cy += 30;

  // Payment box: Meezan Bank QR + account number (copy from screen slip)
  const pay = slip.paymentAccount || PAYMENT_ACCOUNT;
  const payH = 68;
  doc.rect(innerX, cy, innerW, payH).lineWidth(0.8).strokeColor(C.line).stroke();
  const payQr = paymentQrBuffer();
  if (payQr) doc.image(payQr, innerX + 6, cy + 6, { width: 56, height: 56 });
  const payX = innerX + 76;
  const payW = innerW - 82;
  doc.font('Helvetica-Bold').fontSize(8.5).fillColor('#155C3F')
    .text('SCAN TO PAY - MEEZAN BANK', payX, cy + 6, { width: payW, lineBreak: false, ellipsis: true });
  doc.font('Helvetica-Bold').fontSize(8).fillColor(C.text)
    .text(pay.title, payX, cy + 19, { width: payW, lineBreak: false, ellipsis: true });
  doc.font('Helvetica').fontSize(7.8).fillColor(C.label)
    .text(`A/C: ${pay.accountNumber}`, payX, cy + 31, { width: payW, lineBreak: false, ellipsis: true });
  doc.text(`IBAN: ${pay.iban}`, payX, cy + 43, { width: payW, lineBreak: false, ellipsis: true });
  doc.text(pay.branch, payX, cy + 55, { width: payW, lineBreak: false, ellipsis: true });
  cy += payH + 7;

  if (slip.statusNote) {
    doc.font('Helvetica-Bold').fontSize(7.8).fillColor(st.fg)
      .text(slip.statusNote, innerX, cy, { width: innerW, height: 22, ellipsis: true });
    cy += 24;
  }

  // Footer inside the copy, below the payment box
  if (cy + 14 < y + h) {
    doc.font('Helvetica').fontSize(7.3).fillColor(C.label)
      .text('PARQCO Smart Parking System - Valid for booked slot only.', innerX, cy + 2, { width: innerW, lineBreak: false, ellipsis: true });
  }
}

/** Draws the challan-style slip (2 copies: Driver + Admin, A4 landscape) as a PDF Buffer. */
export async function buildSlipPdf(slip) {
  const [qrImage, barcodeImage] = await Promise.all([
    exitQrImageBuffer(slip.qrPayload).catch(() => null),
    barcodeBuffer(slip.challanNumber).catch(() => null),
  ]);
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', layout: 'landscape', margin: 0 });
    const chunks = [];
    doc.on('data', (chunk) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const W = doc.page.width; // 841.89
    const H = doc.page.height; // 595.28
    const margin = 16;
    const copyW = Math.min((W - margin * 2) / COPIES.length, 300);
    const startX = (W - copyW * COPIES.length) / 2;
    const copyY = margin;
    const copyH = H - margin * 2;

    COPIES.forEach((label, i) => {
      const x = startX + i * copyW;
      drawCopy(doc, slip, label, x, copyY, copyW, copyH, qrImage, barcodeImage);
      // Dotted cut line between copies
      if (i < COPIES.length - 1) {
        doc.save();
        doc.dash(3, { space: 3 });
        doc.moveTo(x + copyW, 8).lineTo(x + copyW, H - 8)
          .lineWidth(0.8).strokeColor('#8A8F98').stroke();
        doc.restore();
      }
    });

    doc.end();
  });
}
