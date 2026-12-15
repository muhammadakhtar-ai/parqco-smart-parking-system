import crypto from 'node:crypto';
import QRCode from 'qrcode';
import { env } from '../config/env.js';

/**
 * Exit QR payload printed on the booking slip.
 * Format: PARQCO-EXIT:<challanNumber>:<verifyCode>
 * It carries no personal data. The verify code is an HMAC of the booking,
 * so a hand-made or edited QR fails verification at the gate. Old bookings
 * get a valid QR the next time their slip is generated, because the code is
 * derived from the booking itself and needs no stored token.
 */
const PREFIX = 'PARQCO-EXIT';

function verifyCode(booking) {
  return crypto
    .createHmac('sha256', env.jwtSecret)
    .update(`parqco-exit:${booking._id}:${booking.challanNumber}`)
    .digest('hex')
    .slice(0, 20)
    .toUpperCase();
}

export function buildExitQrPayload(booking) {
  if (!booking?._id || !booking?.challanNumber) return null;
  return `${PREFIX}:${booking.challanNumber}:${verifyCode(booking)}`;
}

/** Returns { challanNumber, code } for a PARQCO exit QR, or null for other input. */
export function parseExitQrPayload(input) {
  const text = String(input ?? '').trim();
  const match = text.match(/^PARQCO-EXIT:([A-Za-z0-9-]+):([A-Fa-f0-9]{20})$/);
  if (!match) return null;
  return { challanNumber: match[1].toUpperCase(), code: match[2].toUpperCase() };
}

export function isValidExitQr(booking, code) {
  if (!booking || !code) return false;
  const expected = Buffer.from(verifyCode(booking));
  const given = Buffer.from(String(code).toUpperCase());
  return expected.length === given.length && crypto.timingSafeEqual(expected, given);
}

/** PNG data URL for the slip screen and e-mail; null when there is no payload. */
export async function exitQrImageDataUrl(payload) {
  if (!payload) return null;
  return QRCode.toDataURL(payload, { width: 320, margin: 1, errorCorrectionLevel: 'M' });
}

/** PNG buffer for embedding in the PDF slip; null when there is no payload. */
export async function exitQrImageBuffer(payload) {
  if (!payload) return null;
  return QRCode.toBuffer(payload, { width: 320, margin: 1, errorCorrectionLevel: 'M' });
}
