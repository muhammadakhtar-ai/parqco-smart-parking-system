import { useState } from 'react';
import { CheckCircle2, ScanLine, XCircle } from 'lucide-react';
import api from '../../api/client.js';
import PageHeader from '../../components/PageHeader.jsx';
import { Alert } from '../../components/Feedback.jsx';
import { errorMessage, formatDateTime, formatMoney } from '../../utils/format.js';

const formatDuration = (minutes) => {
  if (!minutes) return '0 minutes';
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (!hours) return `${rest} minutes`;
  return rest ? `${hours} h ${rest} min` : `${hours} h`;
};

export default function AdminExitVerification() {
  const [query, setQuery] = useState('');
  const [result, setResult] = useState(null);
  const [notFound, setNotFound] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [paymentCollected, setPaymentCollected] = useState(false);
  const [checking, setChecking] = useState(false);
  const [confirming, setConfirming] = useState(false);

  const verify = async (event) => {
    event.preventDefault();
    if (!query.trim()) return;
    setChecking(true);
    setError('');
    setSuccess('');
    setNotFound('');
    setResult(null);
    setPaymentCollected(false);
    try {
      const { data } = await api.post('/bookings/exit/verify', { query: query.trim() });
      setResult(data);
    } catch (err) {
      // No booking / fake QR is a gate answer, not a system error.
      if (err?.response?.status === 404) setNotFound(errorMessage(err));
      else setError(errorMessage(err));
    } finally {
      setChecking(false);
    }
  };

  const confirmExit = async () => {
    setConfirming(true);
    setError('');
    try {
      const { data } = await api.post('/bookings/exit/confirm', {
        query: query.trim(),
        paymentCollected,
      });
      setResult(data);
      setSuccess(data.slotNote ? `${data.message} ${data.slotNote}` : data.message);
      setPaymentCollected(false);
    } catch (err) {
      if (err?.response?.data?.booking) setResult(err.response.data);
      setError(errorMessage(err));
    } finally {
      setConfirming(false);
    }
  };

  const booking = result?.booking;
  const verified = Boolean(result?.verified);
  const canConfirm =
    booking && !booking.exitVerified && (verified || (result.canConfirmWithPayment && paymentCollected));

  return (
    <>
      <PageHeader
        title="Exit verification"
        subtitle="Check the vehicle at the exit gate before it leaves."
      />
      <Alert>{error}</Alert>
      <Alert type="success">{success}</Alert>

      <section className="card">
        <div className="card__head">
          <h2>
            Vehicle check
            <small>Scan the slip QR code, or type the vehicle number / challan number.</small>
          </h2>
          <ScanLine size={26} />
        </div>
        <form className="form" onSubmit={verify}>
          <label className="field">
            Vehicle number, challan number or scanned QR text
            <input
              className="input"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="e.g. LEA-1234 or CH-20261215-0001"
              autoComplete="off"
            />
          </label>
          <div>
            <button type="submit" className="btn btn-primary" disabled={checking || !query.trim()}>
              {checking ? 'Checking…' : 'Verify vehicle'}
            </button>
          </div>
        </form>
      </section>

      {notFound && (
        <section className="card exit-result exit-result--bad" aria-live="polite">
          <h2><XCircle size={24} /> Not verified — exit not allowed</h2>
          <p>{notFound}</p>
        </section>
      )}

      {booking && (
        <section
          className={`card exit-result ${verified ? 'exit-result--ok' : 'exit-result--bad'}`}
          aria-live="polite"
        >
          <h2>
            {verified ? <CheckCircle2 size={24} /> : <XCircle size={24} />}
            {verified ? 'Verified — exit allowed' : 'Not verified — exit not allowed'}
          </h2>
          {result.reason && <p>{result.reason}</p>}

          <dl className="summary__list">
            <div><dt>Driver</dt><dd>{booking.driverName}</dd></div>
            <div><dt>Vehicle</dt><dd>{booking.vehiclePlate || '–'}</dd></div>
            <div><dt>Challan</dt><dd>{booking.challanNumber || '–'}</dd></div>
            <div>
              <dt>Slot</dt>
              <dd>{booking.slotId}{booking.zone ? ` · ${booking.zone}` : ''}</dd>
            </div>
            <div><dt>Entry (booked start)</dt><dd>{formatDateTime(booking.entryTime)}</dd></div>
            <div><dt>Booked end</dt><dd>{formatDateTime(booking.bookedEndTime)}</dd></div>
            {booking.exitTime && (
              <div><dt>Exit time</dt><dd>{formatDateTime(booking.exitTime)}</dd></div>
            )}
            <div><dt>Total parked time</dt><dd>{formatDuration(booking.parkedMinutes)}</dd></div>
            <div>
              <dt>Overstay</dt>
              <dd>{booking.overstayMinutes ? formatDuration(booking.overstayMinutes) : 'None'}</dd>
            </div>
            <div><dt>Booking amount</dt><dd>{formatMoney(booking.bookingAmount)}</dd></div>
            <div><dt>Extra charge</dt><dd>{formatMoney(booking.extraCharge)}</dd></div>
            <div><dt>Payment status</dt><dd>{booking.paymentStatus}</dd></div>
            <div className="summary__total">
              <dt>Total due at gate</dt><dd>{formatMoney(booking.totalDue)}</dd>
            </div>
          </dl>

          {result.canConfirmWithPayment && !booking.exitVerified && (
            <label className="exit-result__pay">
              <input
                type="checkbox"
                checked={paymentCollected}
                onChange={(event) => setPaymentCollected(event.target.checked)}
              />
              <span>Payment collected at gate ({formatMoney(booking.totalDue)})</span>
            </label>
          )}

          {!booking.exitVerified && (
            <div>
              <button
                type="button"
                className="btn btn-primary"
                onClick={confirmExit}
                disabled={!canConfirm || confirming}
              >
                {confirming ? 'Confirming…' : 'Confirm exit'}
              </button>
            </div>
          )}
        </section>
      )}
    </>
  );
}
