import { Link } from 'react-router-dom';
import { CheckCircle2 } from 'lucide-react';
import SlipButton from './SlipButton.jsx';
import { formatDateTime, formatMoney } from '../utils/format.js';

/** Shown right after a booking succeeds: the challan with driver name and vehicle registration number. */
export default function BookingConfirmation({ slip, bookingId, onBookAnother }) {
  const rows = [
    ['Driver name', slip.driverName],
    ['Vehicle reg. no.', slip.vehicleNumber || slip.vehiclePlate || slip.vehicle],
    ['Slot', `${slip.slotId} · Floor ${slip.floor} · ${slip.zone}`],
    ['Arrive', slip.start || (slip.startTime && formatDateTime(slip.startTime))],
    ['Leave', slip.end || (slip.endTime && formatDateTime(slip.endTime))],
    ['Duration', slip.duration],
    ['Amount', typeof slip.amount === 'number' ? formatMoney(slip.amount) : slip.amount],
  ];

  return (
    <div className="container page">
      <section className="card receipt">
        <CheckCircle2 size={40} className="receipt__icon" />
        <h1>Booking confirmed</h1>
        <p className="muted">Show this challan at the parking entrance. A copy was also sent to {slip.email}.</p>

        <div className="receipt__challan">
          <span>Challan number</span>
          <strong>{slip.challanNumber}</strong>
        </div>

        {slip.qrImageDataUrl && (
          <div className="receipt__qr">
            <img src={slip.qrImageDataUrl} alt="Exit verification QR code" width="180" height="180" />
            <p className="muted small">Show this QR code at the exit gate for vehicle verification.</p>
          </div>
        )}

        <dl className="summary__list receipt__list">
          {rows.map(([label, value]) => (
            <div key={label}><dt>{label}</dt><dd>{value}</dd></div>
          ))}
        </dl>

        <div className="receipt__actions">
          <SlipButton bookingId={bookingId} challanNumber={slip.challanNumber} className="btn btn-primary" label="Download slip (PDF)" />
          <Link to="/bookings" className="btn btn-ghost">My bookings</Link>
          <button type="button" className="btn btn-ghost" onClick={onBookAnother}>Book another slot</button>
        </div>
      </section>
    </div>
  );
}
