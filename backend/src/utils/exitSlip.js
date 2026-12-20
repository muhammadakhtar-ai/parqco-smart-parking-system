import PDFDocument from 'pdfkit';
import { amountInWords, attachExitQr, barcodeBuffer } from './slip.js';
import { buildExitQrPayload, exitQrImageBuffer } from './exitQr.js';

/**
 * PARQCO exit slip in the same original challan style as the booking slip.
 *
 * One A4 landscape page carries two copies only, Driver Copy and Admin Copy. It shows the
 * VERIFIED mark, exit QR, a real Code 128 barcode of the challan number,
 * entry/exit detail, the Particulars / Amount table, the black total bar,
 * the amount in words and the balance due line.
 *
 * All values come from the real exited booking. No identity numbers are
 * printed, and the QR is the same signed exit QR as the booking slip.
 */

const C = {
  asphalt: '#171B21',
  paint: '#F2B705',
  text: '#1B1F27',
  label: '#5F6672',
  rowAlt: '#F6F6F3',
  line: '#C9CCC4',
  muted: '#9AA1AB',
  green: '#155C3F',
};

const COPIES = ['Driver Copy', 'Admin Copy']; // only two exit slip copies

const formatDateTime = (value) => {
  const date = new Date(value);
  if (!value || Number.isNaN(date.getTime())) return '-';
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

/** 2870 -> "47 h 50 min", 45 -> "45 minutes", 0 -> "None" (overstay) */
export function formatParkedMinutes(minutes, { noneWhenZero = false } = {}) {
  const total = Math.max(0, Math.round(Number(minutes) || 0));
  if (!total) return noneWhenZero ? 'None' : '0 minutes';
  const hours = Math.floor(total / 60);
  const rest = total % 60;
  if (!hours) return `${rest} ${rest === 1 ? 'minute' : 'minutes'}`;
  return rest ? `${hours} h ${rest} min` : `${hours} h`;
}

const money = (n = 0) =>
  Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/**
 * Collects everything the exit slip needs from an exited booking.
 * Money is honest: "Total Paid" is only claimed when the balance is zero.
 * A payment record that only covered the booking amount leaves the
 * overstay extra charge as balance due.
 */
export function buildExitSlipData({ booking, user, slot, location, payment, verifiedBy }) {
  const bookingAmount = Number(booking.amount) || 0;
  const exitTime = booking.exitTime || null;
  const start = new Date(booking.startTime);
  const end = new Date(booking.endTime);
  const exit = exitTime ? new Date(exitTime) : null;

  const parkedMinutes =
    exit && !Number.isNaN(exit.getTime())
      ? Math.max(0, Math.round((exit - start) / 60000))
      : 0;
  const overstayMinutes =
    booking.overstayMinutes != null
      ? Math.max(0, Math.round(Number(booking.overstayMinutes) || 0))
      : exit
        ? Math.max(0, Math.ceil((exit - end) / 60000))
        : 0;
  const hourlyRate = slot?.hourlyRate ?? 100;
  const extraCharge =
    booking.extraCharge != null
      ? Math.max(0, Number(booking.extraCharge) || 0)
      : overstayMinutes > 0
        ? Math.ceil(overstayMinutes / 60) * hourlyRate
        : 0;

  const totalAmount = bookingAmount + extraCharge;
  const paymentStatus = payment?.status ?? 'pending';
  const paymentDone = paymentStatus === 'paid' || paymentStatus === 'confirmed';

  let totalPaid = 0;
  if (booking.exitPaymentCollected) {
    // Admin collected everything due at the gate before confirming exit.
    totalPaid = totalAmount;
  } else if (paymentDone) {
    const recorded = Number(payment?.amount) || 0;
    totalPaid = Math.min(recorded > 0 ? recorded : bookingAmount, totalAmount);
  }
  const balanceDue = Math.max(0, totalAmount - totalPaid);
  const totalLabel = balanceDue === 0 ? 'Total Paid' : 'Total Amount';
  const totalShown = balanceDue === 0 ? totalPaid : totalAmount;

  const floor = slot?.floor;
  const floorText = floor ? (/floor/i.test(String(floor)) ? String(floor) : `Floor ${floor}`) : '';

  return {
    bookingId: String(booking._id),
    challanNumber: booking.challanNumber || '-',
    driverName: booking.driverName || user?.name || 'Deleted user',
    vehiclePlate: booking.vehiclePlate || '-',
    slotId: booking.slotId || '-',
    floor: floorText,
    zone: slot?.zone || '-',
    entryTime: booking.startTime,
    bookedEndTime: booking.endTime,
    exitTime,
    parkedMinutes,
    totalParked: formatParkedMinutes(parkedMinutes),
    overstayMinutes,
    overstay: formatParkedMinutes(overstayMinutes, { noneWhenZero: true }),
    paymentStatus,
    paymentMethod: payment?.method || null,
    bookingAmount,
    extraCharge,
    totalAmount,
    totalPaid,
    balanceDue,
    totalLabel,
    totalShown,
    amountInWords: amountInWords(totalShown),
    verifiedByName: verifiedBy?.name || null,
    locationName: location?.name || '',
    locationAddress: location?.address || '',
    // Same signed exit QR as the booking slip (challan + verify code only)
    qrPayload: booking.challanNumber ? buildExitQrPayload(booking) : null,
  };
}

/** Adds QR + barcode images (data URLs) for the slip screen preview. */
export async function attachExitSlipImages(slip) {
  return attachExitQr(slip);
}

function drawExitCopy(doc, slip, copyLabel, x, y, w, h, qrImage, barcodeImage) {
  const pad = 9;
  const innerX = x + pad;
  const innerW = w - pad * 2;
  let cy = y;

  // Header band: parking P mark + PARQCO name + EXIT SLIP badge
  const headerH = 52;
  doc.roundedRect(innerX, cy, innerW, headerH, 7).fill(C.asphalt);
  doc.rect(innerX, cy + headerH - 3, innerW, 3).fill(C.paint);
  const logoS = 34;
  const logoX = innerX + 8;
  const logoY = cy + 8;
  doc.roundedRect(logoX, logoY, logoS, logoS, 6).lineWidth(2).strokeColor(C.paint).stroke();
  doc.moveTo(logoX + 6, logoY + 5).lineTo(logoX + 6, logoY + logoS - 5)
    .lineWidth(1.6).strokeColor(C.paint).stroke();
  doc.moveTo(logoX + logoS - 6, logoY + 5).lineTo(logoX + logoS - 6, logoY + logoS - 5)
    .lineWidth(1.6).strokeColor(C.paint).stroke();
  doc.font('Helvetica-Bold').fontSize(20).fillColor('#FFFFFF')
    .text('P', logoX, logoY + 7, { width: logoS, align: 'center', lineBreak: false });
  const wordX = logoX + logoS + 8;
  doc.font('Helvetica-Bold').fontSize(14).fillColor('#FFFFFF')
    .text('PARQCO', wordX, cy + 9, { lineBreak: false });
  doc.font('Helvetica').fontSize(7.5).fillColor(C.muted)
    .text('Smart Parking', wordX + 1, cy + 29, { lineBreak: false });
  const badgeW = 56;
  doc.roundedRect(innerX + innerW - badgeW - 8, cy + 14, badgeW, 20, 9).fill(C.paint);
  doc.font('Helvetica-Bold').fontSize(8).fillColor(C.asphalt)
    .text('EXIT SLIP', innerX + innerW - badgeW - 8, cy + 20, { width: badgeW, align: 'center', lineBreak: false });
  cy += headerH + 8;

  // Copy label + VERIFIED mark
  doc.font('Helvetica-Bold').fontSize(9.5).fillColor(C.text)
    .text(copyLabel, innerX, cy, { lineBreak: false });
  doc.font('Helvetica-Bold').fontSize(8.5).fillColor(C.green)
    .text('VERIFIED', innerX + innerW - 70, cy + 1, { width: 70, align: 'right', lineBreak: false });
  cy += 16;

  // Location (admin-saved)
  if (slip.locationName || slip.locationAddress) {
    const loc = slip.locationAddress
      ? `${slip.locationName ? `${slip.locationName}, ` : ''}${slip.locationAddress}`
      : slip.locationName;
    doc.font('Helvetica').fontSize(7.5).fillColor(C.label)
      .text(loc, innerX, cy, { width: innerW, height: 18, ellipsis: true });
    cy += 19;
  }

  // Exit QR, centred like the approved template
  const qrSize = 62;
  if (qrImage) {
    doc.image(qrImage, innerX + (innerW - qrSize) / 2, cy, { width: qrSize, height: qrSize });
  }
  cy += qrSize + 4;
  doc.font('Helvetica-Bold').fontSize(8).fillColor(C.green)
    .text('EXIT VERIFIED', innerX, cy, { width: innerW, align: 'center', lineBreak: false });
  cy += 15;

  // Real Code 128 barcode + challan number under it
  if (barcodeImage) {
    const barH = 34;
    doc.image(barcodeImage, innerX + 10, cy, { width: innerW - 20, height: barH });
    cy += barH + 3;
  }
  doc.font('Helvetica').fontSize(7.8).fillColor(C.label)
    .text(`Challan No: ${slip.challanNumber}`, innerX, cy, { width: innerW, align: 'center', lineBreak: false });
  cy += 16;

  // Detail box
  const details = [
    ['Driver', slip.driverName],
    ['Vehicle', slip.vehiclePlate],
    ['Slot', `${slip.slotId}${slip.floor ? ` (${slip.floor})` : ''} · ${slip.zone}`],
    ['Entry', formatDateTime(slip.entryTime)],
    ['Booked end', formatDateTime(slip.bookedEndTime)],
    ['Exit time', formatDateTime(slip.exitTime)],
    ['Total parked', slip.totalParked],
    ['Overstay', slip.overstay],
    ['Payment', String(slip.paymentStatus || '-')],
  ];
  const rowH = 15;
  doc.rect(innerX, cy, innerW, rowH * details.length).lineWidth(0.8).strokeColor(C.line).stroke();
  details.forEach(([key, value], i) => {
    const ry = cy + i * rowH;
    if (i % 2 === 0) doc.rect(innerX + 0.5, ry + 0.5, innerW - 1, rowH - 1).fill(C.rowAlt);
    doc.font('Helvetica').fontSize(7.8).fillColor(C.label)
      .text(key, innerX + 6, ry + 4, { lineBreak: false });
    doc.font('Helvetica-Bold').fontSize(8).fillColor(C.text)
      .text(String(value ?? '-'), innerX + 66, ry + 3.5, { width: innerW - 72, align: 'right', lineBreak: false, ellipsis: true });
  });
  cy += rowH * details.length + 9;

  // Particulars | Amount (Rs) table
  const amountColW = 58;
  const partColW = innerW - amountColW;
  const tableHeadH = 17;
  doc.rect(innerX, cy, innerW, tableHeadH).fill(C.asphalt);
  doc.font('Helvetica-Bold').fontSize(8.5).fillColor('#FFFFFF')
    .text('Particular', innerX + 7, cy + 4.5, { lineBreak: false });
  doc.text('Amount (Rs)', innerX + partColW, cy + 4.5, { width: amountColW - 6, align: 'right', lineBreak: false });
  cy += tableHeadH;

  const lines = [
    ['Booking amount', slip.bookingAmount],
    ['Extra charge', slip.extraCharge],
  ];
  lines.forEach(([label, value]) => {
    const lh = 20;
    doc.rect(innerX, cy, innerW, lh).lineWidth(0.8).strokeColor(C.line).stroke();
    doc.moveTo(innerX + partColW, cy).lineTo(innerX + partColW, cy + lh)
      .lineWidth(0.8).strokeColor(C.line).stroke();
    doc.font('Helvetica').fontSize(8).fillColor(C.text)
      .text(label, innerX + 7, cy + 6, { width: partColW - 12, lineBreak: false, ellipsis: true });
    doc.font('Helvetica').fontSize(8.5)
      .text(money(value), innerX + partColW, cy + 6, { width: amountColW - 6, align: 'right', lineBreak: false });
    cy += lh;
  });

  // Black total bar — "Total Paid" only when nothing is due
  const totalH = 22;
  doc.rect(innerX, cy, innerW, totalH).fill(C.asphalt);
  doc.font('Helvetica-Bold').fontSize(9).fillColor('#FFFFFF')
    .text(slip.totalLabel, innerX + 7, cy + 6, { lineBreak: false });
  doc.font('Helvetica-Bold').fontSize(10.5).fillColor(C.paint)
    .text(`Rs ${money(slip.totalShown)}`, innerX + partColW - 24, cy + 5, { width: amountColW + 18, align: 'right', lineBreak: false });
  cy += totalH + 7;

  doc.font('Helvetica').fontSize(7.8).fillColor(C.label)
    .text(`Amount (In Words): ${slip.amountInWords}`, innerX, cy, { width: innerW, height: 26, ellipsis: true });
  cy += 28;

  doc.font('Helvetica-Bold').fontSize(8).fillColor(C.green)
    .text(`Vehicle exit verified. Balance due: Rs ${money(slip.balanceDue)}`, innerX, cy, { width: innerW, align: 'center', height: 20, ellipsis: true });
  cy += 20;

  if (slip.verifiedByName) {
    doc.font('Helvetica').fontSize(7.5).fillColor(C.label)
      .text(`Verified by: ${slip.verifiedByName}`, innerX, cy, { width: innerW, align: 'center', lineBreak: false, ellipsis: true });
    cy += 14;
  }

  // Footer inside the copy, kept above the page edge
  const footerY = Math.min(cy + 4, y + h - 24);
  doc.moveTo(innerX, footerY).lineTo(innerX + innerW, footerY).lineWidth(0.7).strokeColor(C.line).stroke();
  doc.font('Helvetica').fontSize(7.3).fillColor(C.label)
    .text('Valid for booked slot only · PARQCO', innerX, footerY + 5, { width: innerW, align: 'center', lineBreak: false });
}

/** Draws the exit slip (4 copies, A4 landscape) as a PDF Buffer. */
export async function buildExitSlipPdf(slip) {
  const [qrImage, barcodeImage] = await Promise.all([
    slip.qrPayload ? exitQrImageBuffer(slip.qrPayload).catch(() => null) : null,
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
    // Two copies only, centered at a readable width instead of stretching
    const copyW = Math.min(320, (W - margin * 2) / COPIES.length);
    const startX = (W - copyW * COPIES.length) / 2;
    const copyY = margin;
    const copyH = H - margin * 2;

    COPIES.forEach((label, i) => {
      const x = startX + i * copyW;
      // Copy border, like the approved template
      doc.roundedRect(x + 3, copyY, copyW - 6, copyH, 8).lineWidth(0.9).strokeColor('#3A3F47').stroke();
      drawExitCopy(doc, slip, label, x + 3, copyY + 8, copyW - 6, copyH - 16, qrImage, barcodeImage);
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
