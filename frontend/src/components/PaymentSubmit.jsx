import { useState } from 'react';
import api from '../api/client.js';
import { errorMessage } from '../utils/format.js';

/**
 * Driver paid by Meezan Bank QR: submit the bank transaction ID.
 * Payment then waits for admin approval (admin checks the bank app).
 */
export default function PaymentSubmit({ bookingId, paymentStatus, transactionId, onDone }) {
  const [txn, setTxn] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  const [proof, setProof] = useState(null); // { dataUrl, name }

  if (paymentStatus === 'confirmed') {
    return <p className="paystate paystate--ok">Payment approved by admin. Thank you.</p>;
  }
  if (paymentStatus === 'paid' || done) {
    return (
      <p className="paystate paystate--wait">
        Payment submitted{transactionId ? ` (Txn ${transactionId})` : ''}. Waiting for admin approval.
      </p>
    );
  }

  const submit = async (event) => {
    event.preventDefault();
    setError('');
    setBusy(true);
    try {
      await api.post(`/payments/${bookingId}/pay`, {
        method: 'bank',
        transactionId: txn.trim(),
        proofImage: proof?.dataUrl || '',
        proofName: proof?.name || '',
      });
      setDone(true);
      onDone?.();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="paysubmit" onSubmit={submit}>
      <label>
        Paid by Meezan QR? Enter bank transaction ID
        <input
          value={txn}
          onChange={(e) => setTxn(e.target.value)}
          placeholder="Transaction ID from Meezan receipt"
          required
          minLength={6}
        />
      </label>
      <label>
        Upload payment proof screenshot
        <input
          type="file"
          accept="image/png,image/jpeg,image/webp"
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (!file) return setProof(null);
            if (file.size > 2_000_000) {
              setError('Screenshot is too large. Upload a screenshot under 2 MB.');
              return;
            }
            const reader = new FileReader();
            reader.onload = () => setProof({ dataUrl: reader.result, name: file.name });
            reader.readAsDataURL(file);
          }}
        />
      </label>
      {proof && <img className="proofpreview" src={proof.dataUrl} alt="Payment proof preview" />}
      <button type="submit" className="btn btn-primary btn-sm" disabled={busy}>
        {busy ? 'Submitting…' : 'Submit payment for approval'}
      </button>
      {error && <span className="slip-error" role="alert">{error}</span>}
    </form>
  );
}
