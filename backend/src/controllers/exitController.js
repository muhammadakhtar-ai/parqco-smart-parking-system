import mongoose from 'mongoose';
import { z } from 'zod';
import Booking from '../models/Booking.js';
import ParkingLocation from '../models/ParkingLocation.js';
import Payment, { PAYMENT_STATUS } from '../models/Payment.js';
import Slot from '../models/Slot.js';
import User from '../models/User.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { broadcast } from '../sockets/io.js';
import { normalizeVehicleNumber } from '../utils/vehicle.js';
import { parseExitQrPayload, isValidExitQr } from '../utils/exitQr.js';
import { attachExitSlipImages, buildExitSlipData, buildExitSlipPdf } from '../utils/exitSlip.js';
import { amountInWords, attachExitQr } from '../utils/slip.js';
import { buildExitQrPayload } from '../utils/exitQr.js';
import { isMailConfigured, sendMail } from '../utils/mailer.js';
import { exitSlipEmailHtml } from '../utils/emailTemplates.js';

export const exitVerifySchema = z.object({
  query: z.string().trim().min(1, 'Enter the vehicle number or challan number'),
});

export const exitConfirmSchema = exitVerifySchema.extend({
  paymentCollected: z.boolean().optional().default(false),
});

const escapeRegExp = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** "LEA 1234", "lea-1234" and "LEA1234" should all find the same vehicle. */
function vehiclePattern(raw) {
  const compact = String(raw).toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (compact.length < 4) return null;
  return new RegExp(`^${compact.split('').map(escapeRegExp).join('[-\\s]*')}$`, 'i');
}

async function findBooking(rawQuery) {
  const query = String(rawQuery).trim();
  const upper = query.toUpperCase().replace(/\s+/g, '');
  const conditions = [{ challanNumber: upper }];

  if (mongoose.isValidObjectId(query)) conditions.push({ _id: query });

  const normalized = normalizeVehicleNumber(query);
  if (normalized) conditions.push({ vehiclePlate: normalized });
  const pattern = vehiclePattern(query);
  if (pattern) conditions.push({ vehiclePlate: pattern });

  const matches = await Booking.find({ $or: conditions })
    .populate('user', 'name email')
    .sort({ startTime: -1 })
    .limit(10);

  if (!matches.length) return null;

  const now = new Date();
  // Prefer the booking that can actually leave now: started, not cancelled,
  // and not already exit-verified. Otherwise return the newest match so the
  // admin sees the exact reason (cancelled, not started, already exited).
  return (
    matches.find(
      (booking) =>
        booking.status !== 'cancelled' && !booking.exitVerified && booking.startTime <= now
    ) || matches[0]
  );
}

/**
 * Works out whether this vehicle may leave. Pure read: nothing is saved here,
 * so the admin can verify first and confirm only when the driver is at the gate.
 */
async function assessExit(booking, now = new Date()) {
  const [slot, payment, location, verifiedBy] = await Promise.all([
    Slot.findOne({ slotId: booking.slotId }),
    Payment.findOne({ booking: booking._id }).sort({ updatedAt: -1 }),
    ParkingLocation.findOne({ key: 'parqco' }).lean().catch(() => null),
    booking.exitVerifiedBy ? User.findById(booking.exitVerifiedBy).select('name') : null,
  ]);

  const paymentStatus = payment?.status ?? PAYMENT_STATUS.PENDING;
  const bookingPaid =
    paymentStatus === PAYMENT_STATUS.PAID || paymentStatus === PAYMENT_STATUS.CONFIRMED;
  const alreadyExited = Boolean(booking.exitVerified || booking.exitTime);
  const hourlyRate = slot?.hourlyRate ?? 100;

  // Once a vehicle has exited, its times and charges are frozen at the saved
  // exit moment. Checking the same vehicle again later must never grow the
  // parked time, overstay or extra charge.
  const exitMoment = alreadyExited && booking.exitTime ? new Date(booking.exitTime) : now;
  const parkedMinutes = Math.max(0, Math.round((exitMoment - booking.startTime) / 60000));
  const overstayMinutes =
    alreadyExited && booking.overstayMinutes != null
      ? Math.max(0, Math.round(Number(booking.overstayMinutes) || 0))
      : Math.max(0, Math.ceil((exitMoment - booking.endTime) / 60000));
  const extraCharge =
    alreadyExited && booking.extraCharge != null
      ? Math.max(0, Number(booking.extraCharge) || 0)
      : overstayMinutes > 0
        ? Math.ceil(overstayMinutes / 60) * hourlyRate
        : 0;

  const bookingAmount = Number(booking.amount) || 0;
  const totalAmount = bookingAmount + extraCharge;
  let totalPaid = 0;
  if (booking.exitPaymentCollected) {
    totalPaid = totalAmount;
  } else if (bookingPaid) {
    const recorded = Number(payment?.amount) || 0;
    totalPaid = Math.min(recorded > 0 ? recorded : bookingAmount, totalAmount);
  }
  const bookingDue = bookingPaid ? 0 : bookingAmount;
  // Before exit this is the money to collect at the gate. After exit it is
  // the honest frozen balance (usually zero, because exit needed payment).
  const totalDue = alreadyExited ? Math.max(0, totalAmount - totalPaid) : bookingDue + extraCharge;
  const totalLabel = totalDue === 0 ? 'Total Paid' : alreadyExited ? 'Balance due' : 'Total due at gate';
  const totalShown = totalDue === 0 ? totalPaid : alreadyExited ? totalDue : totalDue;

  let reason = null;
  if (booking.status === 'cancelled') {
    reason = 'This booking was cancelled. The vehicle is not verified for exit.';
  } else if (alreadyExited) {
    reason = 'This vehicle has already been verified and has exited.';
  } else if (booking.startTime > now) {
    reason = 'This booking has not started yet. The vehicle is not parked under this booking.';
  } else if (totalDue > 0) {
    reason =
      extraCharge > 0 && bookingDue > 0
        ? 'Booking payment and overstay charge are pending.'
        : extraCharge > 0
          ? 'Overstay charge is pending.'
          : 'Booking payment is pending.';
  }

  const state = alreadyExited
    ? 'already-exited'
    : !reason
      ? 'verified'
      : totalDue > 0 && booking.status !== 'cancelled' && booking.startTime <= now
        ? 'payment-due'
        : 'not-verified';

  // Barcode + QR images for the challan-style result card. The QR is the
  // same signed exit QR as the slip; no personal data is inside it.
  const images = await attachExitQr({
    challanNumber: booking.challanNumber || null,
    qrPayload: booking.challanNumber ? buildExitQrPayload(booking) : null,
  }).catch(() => ({}));

  return {
    verified: !reason,
    exitAllowed: !reason,
    state,
    // A payment-pending vehicle may still leave once the admin confirms the
    // money was collected at the gate; other reasons can never be overridden.
    canConfirmWithPayment:
      totalDue > 0 &&
      booking.status !== 'cancelled' &&
      !alreadyExited &&
      booking.startTime <= now,
    reason,
    checkedAt: now,
    booking: {
      id: booking._id,
      challanNumber: booking.challanNumber || null,
      driverName: booking.driverName || booking.user?.name || 'Deleted user',
      driverEmail: booking.user?.email || null,
      vehiclePlate: booking.vehiclePlate || null,
      slotId: booking.slotId,
      zone: slot?.zone || null,
      floor: slot?.floor ?? null,
      slotStatus: slot?.status || null,
      slotControlMode: slot?.controlMode || null,
      status: booking.status,
      entryTime: booking.startTime,
      bookedEndTime: booking.endTime,
      exitTime: booking.exitTime || null,
      exitVerified: Boolean(booking.exitVerified),
      alreadyExited,
      exitPaymentCollected: Boolean(booking.exitPaymentCollected),
      verifiedByName: verifiedBy?.name || null,
      locationName: location?.name || '',
      locationAddress: location?.address || '',
      parkedMinutes,
      overstayMinutes,
      hourlyRate,
      bookingAmount,
      bookingDue,
      extraCharge,
      totalAmount,
      totalPaid,
      totalDue,
      balanceDue: totalDue,
      totalLabel,
      totalShown,
      amountInWords: amountInWords(totalShown),
      paymentStatus,
      paymentMethod: payment?.method || null,
      qrImageDataUrl: images.qrImageDataUrl || null,
      barcodeImageDataUrl: images.barcodeImageDataUrl || null,
    },
  };
}

async function loadAssessment(query) {
  // A scanned slip QR carries a signed verify code; a fake or edited QR fails here.
  const qr = parseExitQrPayload(query);
  if (qr) {
    const booking = await Booking.findOne({ challanNumber: qr.challanNumber }).populate(
      'user',
      'name email'
    );
    if (!booking || !isValidExitQr(booking, qr.code)) {
      throw new ApiError(404, 'This QR code is not valid. The vehicle is not verified.');
    }
    return { booking, assessment: await assessExit(booking) };
  }
  const booking = await findBooking(query);
  if (!booking) {
    throw new ApiError(
      404,
      'No booking found for this vehicle or challan number. The vehicle is not verified.'
    );
  }
  return { booking, assessment: await assessExit(booking) };
}

/** POST /api/bookings/exit/verify - admin gate check, read only. */
export const verifyExit = asyncHandler(async (req, res) => {
  const { assessment } = await loadAssessment(req.body.query);
  res.json({ success: true, ...assessment });
});

/**
 * E-mails the exit slip PDF to the driver once exit is complete.
 * Background only: a mail problem must never block the gate.
 */
function emailExitSlipInBackground(booking) {
  const user = booking.user;
  if (!user?.email || !isMailConfigured()) return;
  (async () => {
    const [slot, payment, location, verifiedBy] = await Promise.all([
      Slot.findOne({ slotId: booking.slotId }),
      Payment.findOne({ booking: booking._id }).sort({ updatedAt: -1 }),
      ParkingLocation.findOne({ key: 'parqco' }).lean().catch(() => null),
      booking.exitVerifiedBy ? User.findById(booking.exitVerifiedBy).select('name') : null,
    ]);
    const slip = buildExitSlipData({ booking, user, slot, location, payment, verifiedBy });
    const pdf = await buildExitSlipPdf(slip);
    await sendMail({
      to: user.email,
      toName: user.name,
      subject: `PARQCO exit verified - exit slip ${slip.challanNumber} (PDF attached)`,
      html: exitSlipEmailHtml(slip),
      attachments: [{ filename: `Exit-Slip-${slip.challanNumber}.pdf`, content: pdf }],
    });
  })().catch((error) => console.error('[EXIT] exit slip email failed:', error.message));
}

/** POST /api/bookings/exit/confirm - admin confirms the vehicle has left. */
export const confirmExit = asyncHandler(async (req, res) => {
  const { booking, assessment } = await loadAssessment(req.body.query);
  const { totalDue, extraCharge } = assessment.booking;

  if (!assessment.verified) {
    if (!assessment.canConfirmWithPayment || !req.body.paymentCollected) {
      return res.status(409).json({
        success: false,
        message: assessment.reason || 'This vehicle is not verified for exit.',
        ...assessment,
      });
    }
  }

  const now = new Date();
  // Atomic guard: two gate clicks at the same moment cannot exit one vehicle twice.
  const updated = await Booking.findOneAndUpdate(
    {
      _id: booking._id,
      status: { $in: ['confirmed', 'completed'] },
      exitVerified: { $ne: true },
    },
    {
      $set: {
        status: 'completed',
        exitTime: now,
        exitVerified: true,
        exitVerifiedBy: req.user._id,
        overstayMinutes: assessment.booking.overstayMinutes,
        extraCharge,
        exitPaymentCollected: totalDue > 0 && Boolean(req.body.paymentCollected),
      },
    },
    { new: true }
  );

  if (!updated) {
    throw new ApiError(409, 'This vehicle has already been verified and has exited.');
  }

  // Money collected at the gate is recorded against the booking payment.
  if (totalDue > 0 && req.body.paymentCollected) {
    await Payment.findOneAndUpdate(
      { booking: booking._id },
      {
        $set: {
          user: booking.user?._id || booking.user,
          status: PAYMENT_STATUS.CONFIRMED,
          amount: booking.amount + extraCharge,
          method: 'cash',
          paidAt: now,
          confirmedAt: now,
          confirmedBy: req.user._id,
        },
      },
      { upsert: true, new: true }
    );
  }

  // Release the bay for the next driver. A slot the admin controls manually,
  // or one under maintenance, keeps the status the admin set.
  const slot = await Slot.findOne({ slotId: booking.slotId });
  let slotReleased = false;
  if (slot && slot.status === 'occupied' && slot.controlMode !== 'manual') {
    slot.status = 'available';
    await slot.save();
    slotReleased = true;
  }

  // Share the exit report with the driver: exit slip PDF by email.
  emailExitSlipInBackground({ ...updated.toObject(), user: booking.user });

  broadcast('slot:update', { slotId: booking.slotId, status: slot?.status || 'available' });
  broadcast('booking:update', { slotId: booking.slotId });

  const finalAssessment = await assessExit(updated, now);
  res.json({
    success: true,
    message: 'Vehicle verified. Exit allowed.',
    slotReleased,
    slotNote: slotReleased
      ? `Slot ${booking.slotId} is now available.`
      : slot?.controlMode === 'manual'
        ? `Slot ${booking.slotId} is under manual admin control, so its status was not changed.`
        : slot?.status === 'maintenance'
          ? `Slot ${booking.slotId} is under maintenance, so its status was not changed.`
          : `Slot ${booking.slotId} was not marked occupied, so no slot change was needed.`,
    ...finalAssessment,
    // assessExit now reports "already exited" for the completed booking;
    // the confirm response itself is the successful verification.
    verified: true,
    exitAllowed: true,
    state: 'verified',
    reason: null,
  });
});

/**
 * GET /api/bookings/:id/exit-slip - admin only.
 * The challan-style exit slip (4 copies, A4 landscape PDF) for a booking
 * whose exit was verified. Add ?format=json for the screen preview data.
 * A vehicle that has not exited yet gets a clear error, never a slip.
 */
export const getExitSlip = asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) throw new ApiError(400, 'Invalid booking id.');

  const booking = await Booking.findById(req.params.id).populate('user', 'name email');
  if (!booking) throw new ApiError(404, 'Booking not found.');
  const ownerId = booking.user?._id || booking.user;
  if (req.user.role !== 'admin' && String(ownerId) !== String(req.user._id)) {
    throw new ApiError(403, 'You can only download your own exit slip.');
  }
  if (!booking.exitVerified && !booking.exitTime) {
    throw new ApiError(409, 'This vehicle has not exited yet. Verify the exit first, then download the exit slip.');
  }

  const [slot, payment, location, verifiedBy] = await Promise.all([
    Slot.findOne({ slotId: booking.slotId }),
    Payment.findOne({ booking: booking._id }).sort({ updatedAt: -1 }),
    ParkingLocation.findOne({ key: 'parqco' }).lean().catch(() => null),
    booking.exitVerifiedBy ? User.findById(booking.exitVerifiedBy).select('name') : null,
  ]);

  const slip = buildExitSlipData({
    booking,
    user: booking.user,
    slot,
    location,
    payment,
    verifiedBy,
  });

  if (req.query.format === 'json') {
    return res.json({ success: true, exitSlip: await attachExitSlipImages(slip) });
  }

  const pdf = await buildExitSlipPdf(slip);
  res.set({
    'Content-Type': 'application/pdf',
    'Content-Length': pdf.length,
    'Content-Disposition': `attachment; filename="Exit-Slip-${slip.challanNumber}.pdf"`,
    'Cache-Control': 'private, no-store',
  });
  res.send(pdf);
});
