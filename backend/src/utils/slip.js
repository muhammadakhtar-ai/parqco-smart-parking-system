import PDFDocument from 'pdfkit';
import { slipStatusOf } from './bookingStatus.js';
import { buildExitQrPayload, exitQrImageBuffer, exitQrImageDataUrl } from './exitQr.js';

const C = {
  asphalt: '#171B21',
  asphaltSoft: '#22272F',
  paint: '#F2B705',
  text: '#1B1F27',
  label: '#5F6672',
  rowAlt: '#F6F6F3',
  line: '#E2E4DE',
  muted: '#9AA1AB',
};

const STATUS_STYLE = {
  confirmed: { bg: '#E7F4EC', fg: '#155C3F' },
  paid: { bg: '#E7EDFA', fg: '#274B96' },
  pending: { bg: '#FDF0C2', fg: '#6E5200' },
  cancelled: { bg: '#FDECEC', fg: '#8F2424' },
  completed: { bg: '#E9EBE5', fg: '#454B55' },
};

const formatDateTime = (value) =>
  new Date(value)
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

const formatDuration = (start, end) => {
  const hours = Math.round(((new Date(end) - new Date(start)) / 36e5) * 10) / 10;
  return `${hours} ${hours === 1 ? 'hour' : 'hours'}`;
};

const formatMoney = (n = 0) =>
  `PKR ${Number(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/**
 * Collects everything the slip needs. Phone and email come from the
 * driver's registered account. Old and new field names are both included
 * so the e-mail template keeps working.
 *
 * `booking` should come from withPaymentStatus() so it carries `paymentStatus`.
 * The slip status follows the PAYMENT:
 *   no payment / pending -> PENDING   (amount due)
 *   paid / confirmed     -> CONFIRMED (amount paid)
 *   paid + time over     -> COMPLETED
 *   cancelled            -> CANCELLED
 */
export function buildSlipData({ booking, user, slot, location }) {
  const floor = slot?.floor;
  const floorText = floor ? (/floor/i.test(String(floor)) ? String(floor) : `Floor ${floor}`) : '';
  const label = slipStatusOf(booking);

  return {
    bookingId: String(booking._id),
    challanNumber: booking.challanNumber,
    status: label.key, // pending | confirmed | completed | cancelled
    statusBadge: label.badge, // text printed in the badge
    amountLabel: label.amountLabel, // AMOUNT DUE | AMOUNT PAID | AMOUNT
    statusNote: label.note, // one-line message under the amount box
    paymentStatus: booking.paymentStatus ?? 'pending',
    name: booking.driverName || user?.name || '-',
    driverName: booking.driverName || user?.name || '-',
    vehicle: booking.vehiclePlate,
    vehiclePlate: booking.vehiclePlate,
    slotId: booking.slotId,
    floor: floorText,
    zone: slot?.zone || '-',
    startTime: booking.startTime,
    endTime: booking.endTime,
    duration: formatDuration(booking.startTime, booking.endTime),
    phone: user?.phone || '-',
    email: user?.email || '-',
    amount: booking.amount,
    bookedAt: booking.createdAt,
    locationName: location?.name || '',
    locationAddress: location?.address || '',
    // Signed exit QR (challan + verify code only, no personal data)
    qrPayload: buildExitQrPayload(booking),
  };
}

/** Adds the QR image (data URL) for the slip screen. Safe to call on any slip. */
export async function attachExitQr(slip) {
  if (slip && !slip.qrImageDataUrl) {
    slip.qrImageDataUrl = await exitQrImageDataUrl(slip.qrPayload).catch(() => null);
  }
  return slip;
}

/** Draws the PARQCO slip and resolves with the PDF as a Buffer. */
export async function buildSlipPdf(slip) {
  const qrImage = await exitQrImageBuffer(slip.qrPayload).catch(() => null);
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 0 });
    const chunks = [];
    doc.on('data', (chunk) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    const W = doc.page.width;
    const H = doc.page.height;
    const PAD = 35;

    const rows = [
      ['Name', slip.name],
      ['Vehicle', slip.vehicle],
      ['Slot', `${slip.slotId}${slip.floor ? ` (${slip.floor})` : ''}`],
      ['Zone', slip.zone],
      ['Start', formatDateTime(slip.startTime)],
      ['End', formatDateTime(slip.endTime)],
      ['Duration', slip.duration],
      ['Phone', slip.phone],
      ['Email', slip.email],
      ...(slip.locationName
        ? [['Location', slip.locationAddress ? `${slip.locationName}, ${slip.locationAddress}` : slip.locationName]]
        : []),
    ];

    // ---------- Header ----------
    // Asphalt band, road-marking yellow rule, drawn parking logo mark:
    // a painted bay outline with the letter P, like real car park signage.
    // Drawn with vectors so the slip never depends on an image file.
    doc.rect(0, 0, W, 113).fill(C.asphalt);
    doc.rect(0, 113, W, 4).fill(C.paint);

    const logoX = PAD;
    const logoY = 24;
    const logoS = 64;
    doc.roundedRect(logoX, logoY, logoS, logoS, 10).lineWidth(3).strokeColor(C.paint).stroke();
    // Bay lines either side of the P
    doc.moveTo(logoX + 12, logoY + 10).lineTo(logoX + 12, logoY + logoS - 10)
      .lineWidth(2.5).strokeColor(C.paint).stroke();
    doc.moveTo(logoX + logoS - 12, logoY + 10).lineTo(logoX + logoS - 12, logoY + logoS - 10)
      .lineWidth(2.5).strokeColor(C.paint).stroke();
    doc.font('Helvetica-Bold').fontSize(38).fillColor('#FFFFFF')
      .text('P', logoX, logoY + 13, { width: logoS, align: 'center', lineBreak: false });

    const wordX = logoX + logoS + 18;
    doc.font('Helvetica-Bold').fontSize(34).fillColor('#FFFFFF')
      .text('PARQCO', wordX, 26, { lineBreak: false });
    doc.font('Helvetica').fontSize(12.5).fillColor(C.muted)
      .text('Smart Parking Management System', wordX + 2, 68, { lineBreak: false });

    const chipW = 138;
    const chipX = W - PAD - chipW;
    doc.roundedRect(chipX, 38, chipW, 34, 8).fill(C.paint);
    doc.font('Helvetica-Bold').fontSize(13).fillColor(C.asphalt)
      .text('PARKING SLIP', chipX, 48, { width: chipW, align: 'center', lineBreak: false });

    // ---------- Challan number + status badge ----------
    doc.font('Helvetica').fontSize(11).fillColor(C.label).text('CHALLAN NO.', PAD, 133, { lineBreak: false });
    doc.font('Helvetica-Bold').fontSize(25).fillColor(C.text).text(slip.challanNumber, PAD, 148, { lineBreak: false });

    const st = STATUS_STYLE[slip.status] || STATUS_STYLE.pending;
    const badgeW = 112;
    const badgeX = W - PAD - badgeW;
    doc.roundedRect(badgeX, 146, badgeW, 28, 14).fill(st.bg);
    doc.circle(badgeX + 16, 160, 3.5).fill(st.fg);
    doc.font('Helvetica-Bold').fontSize(12).fillColor(st.fg)
      .text(String(slip.statusBadge || slip.status || 'pending').toUpperCase(), badgeX + 26, 154, { lineBreak: false });

    doc.moveTo(PAD, 190).lineTo(W - PAD, 190).lineWidth(1).strokeColor(C.line).stroke();

    // ---------- Detail rows ----------
    const ROW_H = 32;
    let y = 196;
    rows.forEach(([key, value], i) => {
      if (i % 2 === 0) doc.rect(28, y, W - 56, ROW_H).fill(C.rowAlt);
      doc.font('Helvetica').fontSize(11.5).fillColor(C.label).text(`${key} :`, 44, y + 12, { lineBreak: false });
      const valueText = String(value ?? '-');
      doc.font('Helvetica-Bold').fontSize(valueText.length > 52 ? 11.5 : 13).fillColor(C.text)
        .text(valueText, 165, y + 9, { width: W - 165 - PAD, lineBreak: false, ellipsis: true });
      y += ROW_H;
    });

    // ---------- Amount box ----------
    y += 14;
    doc.roundedRect(28, y, W - 56, 68, 12).fill(C.asphalt);
    doc.font('Helvetica').fontSize(10.5).fillColor(C.muted)
      .text(slip.amountLabel || 'AMOUNT DUE', 47, y + 12, { lineBreak: false });
    doc.font('Helvetica-Bold').fontSize(27).fillColor(C.paint)
      .text(formatMoney(slip.amount), 47, y + 28, { lineBreak: false });
    doc.font('Helvetica').fontSize(10.5).fillColor(C.label)
      .text(`Booked ${formatDateTime(slip.bookedAt)}`, 0, y + 42, { width: W - 47, align: 'right', lineBreak: false });

    // ---------- Status message (follows the payment) ----------
    y += 68 + 12;
    if (slip.statusNote) {
      doc.roundedRect(28, y, W - 56, 30, 8).fill(st.bg);
      doc.font('Helvetica-Bold').fontSize(11).fillColor(st.fg)
        .text(slip.statusNote, 28, y + 9, { width: W - 56, align: 'center', lineBreak: false });
      y += 30;
    }

    // ---------- Exit QR + notes ----------
    y += 16;
    if (qrImage) {
      const qrSize = 92;
      doc.roundedRect(28, y, W - 56, qrSize + 16, 12).lineWidth(1).strokeColor(C.line).stroke();
      doc.image(qrImage, 44, y + 8, { width: qrSize, height: qrSize });
      const textX = 44 + qrSize + 20;
      doc.font('Helvetica-Bold').fontSize(13).fillColor(C.text)
        .text('Exit verification QR', textX, y + 16, { lineBreak: false });
      doc.font('Helvetica').fontSize(10.5).fillColor(C.label)
        .text('Show this QR code at the exit gate. The admin will scan it', textX, y + 38, { lineBreak: false });
      doc.text('to verify your vehicle before you leave.', textX, y + 53, { lineBreak: false });
      doc.text(`Booking ID : ${slip.bookingId}`, textX, y + 74, { lineBreak: false });
      y += qrSize + 16;
    } else {
      doc.font('Helvetica-Bold').fontSize(12).fillColor(C.text)
        .text('Show this slip (or the challan number) at the parking entrance.', 0, y, { width: W, align: 'center', lineBreak: false });
      doc.font('Helvetica').fontSize(10.5).fillColor(C.label)
        .text(`Booking ID : ${slip.bookingId}`, 0, y + 20, { width: W, align: 'center', lineBreak: false });
    }

    // ---------- Footer ----------
    doc.rect(0, H - 48, W, 3).fill(C.paint);
    doc.rect(0, H - 45, W, 45).fill(C.asphalt);
    doc.font('Helvetica').fontSize(9.5).fillColor(C.muted)
      .text('PARQCO  •  Smart Parking System  •  Valid for booked slot only', 0, H - 28, {
        width: W,
        align: 'center',
        lineBreak: false,
      });

    doc.end();
  });
}