// Booking/payment status pill. Colours come from the design system
// (.pill classes in styles/global.css) so every badge matches.
const STYLES = {
  pending: { label: 'Pending payment', className: 'pill pill--admin' },
  paid: { label: 'Paid', className: 'pill pill--completed' },
  confirmed: { label: 'Confirmed', className: 'pill pill--confirmed' },
  expired: { label: 'Expired', className: 'pill pill--maintenance' },
  cancelled: { label: 'Cancelled', className: 'pill pill--cancelled' },
};

export default function StatusBadge({ status }) {
  const s = STYLES[status] ?? { label: status, className: 'pill' };
  return <span className={s.className}>{s.label}</span>;
}
