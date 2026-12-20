import { Link } from 'react-router-dom';
import { CheckCircle2 } from 'lucide-react';
import SlipButton from './SlipButton.jsx';
import PaymentQr from './PaymentQr.jsx';
import PaymentSubmit from './PaymentSubmit.jsx';
import { formatDateTime, formatMoney } from '../utils/format.js';

/**
 * Shown right after a booking succeeds: the challan in original challan
 * style (Driver Copy on screen; the PDF carries Driver and Admin copies). Barcode encodes the challan number, QR is for exit
 * verification. On mobile it stays one clean column.
 */
export default function BookingConfirmation({ slip, bookingId, onBookAnother }) {
  const total = typeof slip.totalAmount === 'number' ? slip.totalAmount : slip.amount;
  const rows = [
    ['Driver', slip.driverName],
    ['Vehicle', slip.vehicleNumber || slip.vehiclePlate || slip.vehicle],
    ['Slot', `${slip.slotId}${slip.floor ? ` (${slip.floor})` : ''}`],
    ['Zone', slip.zone],
    ['Entry', slip.start || (slip.startTime && formatDateTime(slip.startTime))],
    ['Booked end', slip.end || (slip.endTime && formatDateTime(slip.endTime))],
    ['Duration', slip.duration],
    ['Payment', slip.paymentStatus],
  ];

  return (
    <div className="container page">
      <section className="card receipt">
        <CheckCircle2 size={40} className="receipt__icon" />
        <h1>Booking confirmed</h1>
        <p className="muted">Show this challan at the parking entrance. A copy was also sent to {slip.email}.</p>

        <div className="challan">
          <div className="challan__copyrow">
            <strong>Driver Copy</strong>
            {slip.statusBadge && <span className="challan__badge">{slip.statusBadge}</span>}
          </div>

          <div className="challan__header">
            <span className="challan__logo" aria-hidden="true">P</span>
            <span className="challan__brand">
              <strong>PARQCO</strong>
              <small>Smart Parking System</small>
            </span>
          </div>
          {(slip.locationName || slip.locationAddress) && (
            <p className="challan__location">
              {[slip.locationName, slip.locationAddress].filter(Boolean).join(', ')}
            </p>
          )}

          {slip.qrImageDataUrl && (
            <div className="challan__qr">
              <img src={slip.qrImageDataUrl} alt="Exit verification QR code" width="110" height="110" />
              <div>
                <strong className="challan__scan">SCAN AT EXIT GATE</strong>
                <p className="muted small">Show this QR code at the exit gate. Admin scans it to verify your vehicle.</p>
              </div>
            </div>
          )}

          {slip.barcodeImageDataUrl && (
            <div className="challan__barcode">
              <img src={slip.barcodeImageDataUrl} alt={`Barcode of challan ${slip.challanNumber}`} />
            </div>
          )}
          <div className="challan__number">
            <span>Challan No.</span>
            <strong>{slip.challanNumber}</strong>
            {slip.endTime && <span className="challan__valid">Slip Valid Till: {formatDateTime(slip.endTime)}</span>}
          </div>

          <dl className="challan__details">
            {rows.map(([label, value]) => (
              <div key={label}><dt>{label}:</dt><dd>{value ?? '-'}</dd></div>
            ))}
          </dl>

          <table className="challan__table">
            <thead>
              <tr><th>Particular</th><th>Amount (Rs)</th></tr>
            </thead>
            <tbody>
              <tr>
                <td>Parking charges{slip.hourlyRate ? ` (${slip.duration} x Rs ${slip.hourlyRate})` : ''}</td>
                <td>{typeof slip.amount === 'number' ? slip.amount.toFixed(2) : slip.amount}</td>
              </tr>
              {slip.extraCharge > 0 && (
                <tr><td>Extra charge (overstay)</td><td>{slip.extraCharge.toFixed(2)}</td></tr>
              )}
            </tbody>
          </table>
          <div className="challan__total">
            <span>{slip.amountLabel === 'AMOUNT PAID' ? 'Total Amount Paid' : 'Total Amount to Pay'}</span>
            <strong>{typeof total === 'number' ? total.toFixed(2) : total}</strong>
          </div>
          {slip.amountInWords && (
            <p className="challan__words">Amount (In Words): <strong>{slip.amountInWords}</strong></p>
          )}
          <PaymentQr amount={typeof total === 'number' ? total.toFixed(2) : total} />
          <PaymentSubmit bookingId={bookingId} paymentStatus={slip.paymentStatus} />
          <p className="challan__foot">PARQCO Smart Parking System • Valid for booked slot only. Amount: {typeof total === 'number' ? formatMoney(total) : total}</p>
        </div>

        <div className="receipt__actions">
          <SlipButton bookingId={bookingId} challanNumber={slip.challanNumber} className="btn btn-primary" label="Download slip (PDF)" />
          <Link to="/bookings" className="btn btn-ghost">My bookings</Link>
          <button type="button" className="btn btn-ghost" onClick={onBookAnother}>Book another slot</button>
        </div>
      </section>
    </div>
  );
}
