import { useCallback, useEffect, useState } from 'react';
import api from '../../api/client.js';
import PageHeader from '../../components/PageHeader.jsx';
import DataTable from '../../components/DataTable.jsx';
import { Alert, Loading } from '../../components/Feedback.jsx';
import { errorMessage, formatDateTime, formatMoney } from '../../utils/format.js';

const TABS = [
  { key: 'paid', label: 'Waiting approval' },
  { key: 'confirmed', label: 'Approved' },
  { key: 'pending', label: 'Pending' },
  { key: '', label: 'All payments' },
];

const statusLabel = (status) =>
  status === 'paid' ? 'waiting approval' : status === 'confirmed' ? 'approved' : 'pending';

/**
 * Separate admin page for Meezan Bank payment verification.
 * Driver submits transaction ID, admin checks the bank app here,
 * then approves or rejects. Screenshot alone never proves payment.
 */
export default function AdminPayments() {
  const [tab, setTab] = useState('paid');
  const [payments, setPayments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [proofView, setProofView] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const query = tab ? `?status=${tab}` : '';
      setPayments((await api.get(`/payments${query}`)).data.payment || []);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [tab]);

  useEffect(() => { load(); }, [load]);

  const decide = async (payment, action) => {
    const verb = action === 'confirm' ? 'Approve' : 'Reject';
    const challan = payment.booking?.challanNumber || 'this booking';
    if (!window.confirm(`${verb} payment for ${challan}? Check your Meezan Bank app first.`)) return;
    setError('');
    setMessage('');
    try {
      await api.patch(`/payments/${payment.booking?._id || payment.booking}/${action}`);
      setMessage(action === 'confirm' ? 'Payment approved.' : 'Payment rejected. Driver can submit again.');
      load();
    } catch (err) {
      setError(errorMessage(err));
    }
  };

  const columns = [
    { header: 'Challan', render: (p) => p.booking?.challanNumber || '–' },
    {
      header: 'Driver',
      render: (p) => (
        <>
          <strong>{p.booking?.driverName || p.user?.name || 'Deleted user'}</strong>
          <br />
          <span className="muted small">{p.user?.email}</span>
        </>
      ),
    },
    { header: 'Vehicle / Slot', render: (p) => `${p.booking?.vehiclePlate || '–'} · ${p.booking?.slotId || '–'}` },
    { header: 'Amount', render: (p) => formatMoney(p.amount) },
    { header: 'Method', render: (p) => (p.method === 'bank' ? 'Meezan Bank' : p.method || '–') },
    { header: 'Transaction ID', render: (p) => p.transactionId || '–' },
    { header: 'Submitted', render: (p) => (p.paidAt ? formatDateTime(p.paidAt) : '–') },
    {
      header: 'Payment proof',
      render: (p) =>
        p.proofImage ? (
          <button type="button" className="proofbtn" onClick={() => setProofView(p)}>
            <img className="proofthumb" src={p.proofImage} alt={`Payment proof for ${p.booking?.challanNumber || 'booking'}`} />
            <br />
            <span className="muted small">View screenshot</span>
          </button>
        ) : (
          'No screenshot'
        ),
    },
    {
      header: 'Status',
      render: (p) => <span className={`pill pill--${p.status}`}>{statusLabel(p.status)}</span>,
    },
    {
      header: 'Action',
      render: (p) =>
        p.status === 'paid' ? (
          <span className="payactions">
            <button className="btn btn-primary btn-sm" onClick={() => decide(p, 'confirm')}>
              Approve payment
            </button>
            <button className="btn btn-ghost btn-sm" onClick={() => decide(p, 'reject')}>
              Reject
            </button>
          </span>
        ) : (
          '–'
        ),
    },
  ];

  return (
    <>
      <PageHeader
        title="Payment verification"
        subtitle="Check your Meezan Bank app, match amount and transaction ID, then approve or reject."
      />
      <Alert type="success">{message}</Alert>
      <Alert>{error}</Alert>
      <div className="tabs" role="tablist">
        {TABS.map((item) => (
          <button
            key={item.key || 'all'}
            role="tab"
            aria-selected={tab === item.key}
            className={tab === item.key ? 'active' : ''}
            onClick={() => setTab(item.key)}
          >
            {item.label}
          </button>
        ))}
      </div>
      {loading ? (
        <Loading />
      ) : (
        <DataTable
          columns={columns}
          rows={payments}
          emptyTitle={tab === 'paid' ? 'No payments waiting for approval' : 'No payments here'}
        />
      )}
      {proofView && (
        <div className="proofmodal" role="dialog" aria-label="Payment proof screenshot" onClick={() => setProofView(null)}>
          <div className="proofmodal__box" onClick={(event) => event.stopPropagation()}>
            <div className="proofmodal__head">
              <strong>
                Payment proof - {proofView.booking?.challanNumber || 'Booking'} - {formatMoney(proofView.amount)}
              </strong>
              <button type="button" className="btn btn-ghost btn-sm" onClick={() => setProofView(null)}>
                Close
              </button>
            </div>
            <p className="muted small">
              Transaction ID: {proofView.transactionId || '-'} - check your Meezan Bank app before approve.
            </p>
            <img src={proofView.proofImage} alt="Full payment proof screenshot" />
          </div>
        </div>
      )}
    </>
  );
}
