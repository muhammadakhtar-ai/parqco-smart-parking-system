import { Router } from 'express';
import { protect, restrictTo, deviceAuth } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { loginLimiter, otpLimiter } from '../middleware/rateLimit.js';
import * as auth from '../controllers/authController.js';
import * as slots from '../controllers/slotController.js';
import * as bookings from '../controllers/bookingController.js';
import * as exitGate from '../controllers/exitController.js';
import * as sensors from '../controllers/sensorController.js';
import * as predictions from '../controllers/predictionController.js';
import * as admin from '../controllers/adminController.js';
import * as location from '../controllers/locationController.js';
import paymentRoutes from './payment.routes.js';
import assistantRoutes from './assistant.routes.js';

const router = Router();
const adminOnly = [protect, restrictTo('admin')];

router.get('/health', (_req, res) => res.json({ success: true, service: 'PARQCO API', time: new Date() }));

// Authentication (registration and password reset are confirmed with an e-mailed code)
router.post('/auth/register', otpLimiter, validate(auth.registerSchema), auth.register);
router.post('/auth/verify-otp', otpLimiter, validate(auth.verifyOtpSchema), auth.verifyRegistration);
router.post('/auth/resend-otp', otpLimiter, validate(auth.resendOtpSchema), auth.resendOtp);
router.post('/auth/forgot-password', otpLimiter, validate(auth.forgotPasswordSchema), auth.forgotPassword);
router.post('/auth/verify-reset-otp', otpLimiter, validate(auth.verifyOtpSchema), auth.verifyResetOtp);
router.post('/auth/reset-password', otpLimiter, validate(auth.resetPasswordSchema), auth.resetPassword);
router.post('/auth/login', loginLimiter, validate(auth.loginSchema), auth.login);
router.get('/auth/me', protect, auth.me);

// Parking slots
router.get('/slots/summary', slots.getSummary); // public (landing page)
router.get('/slots/availability', protect, slots.checkAvailability);
router.get('/slots', protect, slots.listSlots);
router.post('/slots/auto-generate', protect, validate(slots.autoGenerateSchema), slots.autoGenerateSlot);
router.post('/slots', ...adminOnly, validate(slots.slotSchema), slots.createSlot);
router.put('/slots/:id', ...adminOnly, validate(slots.slotSchema.partial()), slots.updateSlot);
router.delete('/slots/:id', ...adminOnly, slots.deleteSlot);

// Bookings (a booking returns a challan; its PDF slip is at /bookings/:id/slip)
router.post('/bookings', protect, validate(bookings.bookingSchema), bookings.createBooking);
router.get('/bookings/my', protect, bookings.myBookings);
router.get('/bookings', ...adminOnly, bookings.allBookings);
router.get('/bookings/:id/slip', protect, bookings.getSlip);
router.delete('/bookings/:id', protect, bookings.cancelBooking);
// Vehicle exit verification at the gate (admin only; vehicle number, challan number or slip QR)
router.post('/bookings/exit/verify', ...adminOnly, validate(exitGate.exitVerifySchema), exitGate.verifyExit);
router.post('/bookings/exit/confirm', ...adminOnly, validate(exitGate.exitConfirmSchema), exitGate.confirmExit);
// Exit slip download (admin or the booking owner; only after exit was verified)
router.get('/bookings/:id/exit-slip', protect, exitGate.getExitSlip);

// IoT sensors
router.post('/sensor-data', deviceAuth, validate(sensors.sensorReadingSchema), sensors.ingestReading);
router.get('/sensors', ...adminOnly, sensors.sensorOverview);

// ML predictions
router.get('/predictions/today', protect, predictions.todayForecast);
router.get('/predictions/weekly', protect, predictions.weeklyPeaks);
router.get('/predictions/slots', protect, predictions.slotPredictions);

// Parking location on the map: public to read, admin-only to move
router.get('/location', location.getLocation);
router.put('/location', ...adminOnly, validate(location.locationSchema), location.updateLocation);

// Admin
router.get('/admin/stats', ...adminOnly, admin.getStats);
router.get('/admin/users', ...adminOnly, admin.listUsers);

// Payments and the RAG parking assistant (each router defines its own sub-paths)
router.use('/payments', paymentRoutes);
router.use('/assistant', assistantRoutes);

export default router;