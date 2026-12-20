import { useCallback, useEffect, useState } from 'react';
import api from '../../api/client.js';
import PageHeader from '../../components/PageHeader.jsx';
import DataTable from '../../components/DataTable.jsx';
import SlipButton from '../../components/SlipButton.jsx';
import { Alert, Loading } from '../../components/Feedback.jsx';
import { errorMessage, formatDateTime, formatMoney } from '../../utils/format.js';

export default function AdminBookings() {
  const [bookings, setBookings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      setBookings((await api.get('/bookings')).data.bookings);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const decidePayment = async (booking, action) => {
    const verb = action === 'confirm' ? 'Approve' : 'Reject';
    if (!window.confirm(`${verb} payment for ${booking.challanNumber || booking.slotId}? Check your Meezan Bank app first.`)) return;
    try {
      await api.patch(`/payments/${booking._id}/${action}`);
      load();
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  const cancel = async (booking) => {
    if (!window.confirm(`Cancel booking for slot ${booking.slotId}?`)) return;
    try {
      await api.delete(`/bookings/${booking._id}`);
      load();
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  if (loading) return <Loading />;

  const columns = [
    { header: 'Challan', render: (b) => b.challanNumber || '–' },
    { header: 'Driver', render: (b) => <><strong>{b.driverName || b.user?.name || 'Deleted user'}</strong><br /><span className="muted small">{b.user?.email}</span></> },
    { header: 'Slot', render: (b) => b.slotId },
    { header: 'Vehicle', render: (b) => b.vehiclePlate || '–' },
    { header: 'Time', render: (b) => `${formatDateTime(b.startTime)} to ${formatDateTime(b.endTime)}` },
    { header: 'Amount', render: (b) => formatMoney(b.amount) },
    { header: 'Status', render: (b) => <span className={`pill pill--${b.status}`}>{b.status}</span> },
    {
      header: 'Payment',
      render: (b) => (
        <>
          <span className={`pill pill--${b.paymentStatus || 'pending'}`}>
            {b.paymentStatus === 'paid' ? 'waiting approval' : b.paymentStatus === 'confirmed' ? 'approved' : 'pending'}
          </span>
          {b.paymentTransactionId && <><br /><span className="muted small">Txn {b.paymentTransactionId}</span></>}
          {b.paymentStatus === 'paid' && (
            <span className="payactions">
              <button className="btn btn-primary btn-sm" onClick={() => decidePayment(b, 'confirm')}>Approve payment</button>
              <button className="btn btn-ghost btn-sm" onClick={() => decidePayment(b, 'reject')}>Reject</button>
            </span>
          )}
        </>
      ),
    },
    { header: 'Exit', render: (b) => (b.exitVerified ? formatDateTime(b.exitTime) : 'Not exited') },
    { header: 'Actions', render: (b) => (
      <>
        <SlipButton bookingId={b._id} challanNumber={b.challanNumber} />
        {b.exitVerified && (
          <SlipButton bookingId={b._id} challanNumber={b.challanNumber} label="Exit slip" exit />
        )}
        {b.status === 'confirmed' && <button className="btn btn-ghost btn-sm" onClick={() => cancel(b)}>Cancel</button>}
      </>
    ) },
  ];

  return (
    <>
      <PageHeader title="Bookings" subtitle="The 200 most recent reservations." />
      <Alert>{error}</Alert>
      <DataTable columns={columns} rows={bookings} emptyTitle="No bookings yet" />
    </>
  );
}
