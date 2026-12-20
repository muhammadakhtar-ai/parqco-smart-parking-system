import { useState } from 'react';
import { Copy, Check } from 'lucide-react';
import { MEEZAN_QR_DATA_URL } from '../utils/meezanQr.js';

export const PAYMENT_ACCOUNT = {
  bank: 'Meezan Bank',
  title: 'MUHAMMAD AKHTAR',
  accountNumber: '12840110411967',
  iban: 'PK86MEZN0012840110411967',
  branch: 'DAAJAL BRANCH',
};

/** Meezan Bank payment QR with copy-number buttons, shown on the booking slip. */
export default function PaymentQr({ amount }) {
  const [copied, setCopied] = useState('');
  const copy = async (label, value) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(label);
      setTimeout(() => setCopied(''), 2000);
    } catch {
      setCopied('');
    }
  };
  return (
    <div className="challan__pay">
      <img src={MEEZAN_QR_DATA_URL} alt="Meezan Bank payment QR code" width="110" height="110" />
      <div className="challan__payinfo">
        <strong className="challan__scan">SCAN TO PAY - MEEZAN BANK</strong>
        <span>{PAYMENT_ACCOUNT.title}</span>
        <span className="challan__payrow">
          A/C: <strong>{PAYMENT_ACCOUNT.accountNumber}</strong>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => copy('account', PAYMENT_ACCOUNT.accountNumber)}>
            {copied === 'account' ? <Check size={14} /> : <Copy size={14} />} {copied === 'account' ? 'Copied' : 'Copy number'}
          </button>
        </span>
        <span className="challan__payrow">
          IBAN: <strong>{PAYMENT_ACCOUNT.iban}</strong>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => copy('iban', PAYMENT_ACCOUNT.iban)}>
            {copied === 'iban' ? <Check size={14} /> : <Copy size={14} />} {copied === 'iban' ? 'Copied' : 'Copy IBAN'}
          </button>
        </span>
        <span className="muted small">{PAYMENT_ACCOUNT.branch}{amount ? ` - pay exact amount Rs ${amount}` : ''}. After payment, admin confirms it.</span>
      </div>
    </div>
  );
}
