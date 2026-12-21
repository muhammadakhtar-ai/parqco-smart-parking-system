import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Radio, MapPinned, CalendarCheck, LineChart, ShieldCheck, Smartphone } from 'lucide-react';
import api from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';
import AboutSection from '../components/AboutSection.jsx';
import { socket } from '../api/socket.js';

/** Real bays from the summary: each bay keeps its slot code and live status. */
function buildHeroBays(summary, count = 60) {
  if (summary?.bays?.length) return summary.bays;
  // Fallback before the first summary loads (or with an older backend):
  // booked/reserved bays must still show, in yellow, not plain green.
  if (!summary || !summary.total) {
    return Array.from({ length: count }, (_, i) => ({ slotId: '', status: 'available', key: i }));
  }
  const scale = count / summary.total;
  const occupied = Math.min(count, Math.round(summary.occupied * scale));
  const booked = Math.min(count - occupied, Math.round((summary.booked ?? summary.reserved ?? 0) * scale));
  const statuses = [
    ...Array(occupied).fill('occupied'),
    ...Array(booked).fill('reserved'),
  ];
  while (statuses.length < count) statuses.push('available');
  return statuses.map((status, i) => ({ slotId: '', status, key: i }));
}

const steps = [
  { icon: Radio, title: 'Sensors watch every bay', text: 'A sensor on each bay reports whether a car is parked there. Changes reach the server within seconds.' },
  { icon: MapPinned, title: 'Drivers see the live map', text: 'The dashboard shows which bays are free on every floor. It updates on its own, no refresh needed.' },
  { icon: CalendarCheck, title: 'Reserve before arriving', text: 'Pick a bay and a time. The system holds it for those hours and will not sell it twice.' },
  { icon: LineChart, title: 'Plan around the busy hours', text: 'The forecast is worked out from past occupancy, so drivers and operators can see when the lot fills up.' },
];

const features = [
  { icon: Radio, title: 'Live bay status', text: 'Virtual IoT sensors report every change as it happens, bay by bay, floor by floor.' },
  { icon: LineChart, title: 'Occupancy forecast', text: 'Hourly predictions from the lot\u2019s own sensor history, with the expected busy windows marked clearly.' },
  { icon: Smartphone, title: 'Works on any screen', text: 'One responsive web app for drivers on their phones and for staff at the front desk.' },
  { icon: ShieldCheck, title: 'Admin control panel', text: 'Slots, bookings, users and sensor health managed from one place, with manual override when staff need it.' },
];

export default function Landing() {
  const { user } = useAuth();
  const [summary, setSummary] = useState(null);

  const loadSummary = useCallback(() => {
    api.get('/slots/summary').then((response) => setSummary(response.data.summary)).catch(() => {});
  }, []);

  // Home numbers and the Live availability grid stay live: reload on every
  // booking/slot broadcast, on socket reconnect and when the tab is focused,
  // with a slow safety reload in case an event is ever missed.
  useEffect(() => {
    loadSummary();
    socket.on('slot:update', loadSummary);
    socket.on('booking:update', loadSummary);
    socket.on('connect', loadSummary);
    window.addEventListener('focus', loadSummary);
    const timer = setInterval(loadSummary, 30000);
    return () => {
      socket.off('slot:update', loadSummary);
      socket.off('booking:update', loadSummary);
      socket.off('connect', loadSummary);
      window.removeEventListener('focus', loadSummary);
      clearInterval(timer);
    };
  }, [loadSummary]);

  const bays = buildHeroBays(summary);
  const bayCount = (status) => bays.filter((bay) => bay.status === status).length;
  const primaryTarget = user ? '/dashboard' : '/register';

  return (
    <>
      <section className="hero">
        <div className="container hero__inner">
          <div className="hero__copy">
            <h1>Know which bay is free before you leave home.</h1>
            <p>
              PARQCO connects the sensors in every bay to a live map, online
              reservations and a forecast of the busiest hours. Drivers stop
              circling, and operators can finally see how their car park is used.
            </p>
            <div className="hero__cta">
              <Link to={primaryTarget} className="btn btn-primary btn-lg">{user ? 'Open the live lot' : 'Create an account'}</Link>
              <Link to={user ? '/book' : '/login'} className="btn btn-outline btn-lg">{user ? 'Book a bay' : 'Sign in'}</Link>
            </div>
            {summary && (
              <dl className="hero__numbers">
                <div><dt>Free right now</dt><dd>{summary.available}</dd></div>
                <div><dt>Occupied</dt><dd>{summary.occupied}</dd></div>
                <div><dt>Reserved / Booked</dt><dd>{summary.booked ?? summary.reserved}</dd></div>
              </dl>
            )}
          </div>

          <div className="hero__board">
            <div className="hero__board-head">
              <span className="live-dot" /> Live availability
            </div>
            <div className="hero__bays">
              {bays.map((bay, index) => (
                <span
                  key={bay.slotId || bay.key || index}
                  className={`mini-bay mini-bay--${bay.status}`}
                  title={bay.slotId ? `${bay.slotId} — ${bay.status === 'reserved' ? 'Reserved / Booked' : bay.status}` : undefined}
                >
                  {bay.slotId}
                </span>
              ))}
            </div>
            <div className="hero__legend">
              <span><i className="legend-swatch legend-swatch--available" /> Free {bayCount('available')}</span>
              <span><i className="legend-swatch legend-swatch--reserved" /> Reserved / Booked {bayCount('reserved')}</span>
              <span><i className="legend-swatch legend-swatch--occupied" /> Occupied {bayCount('occupied')}</span>
              {bayCount('maintenance') > 0 && (
                <span><i className="legend-swatch legend-swatch--maintenance" /> Maintenance {bayCount('maintenance')}</span>
              )}
            </div>
            <div className="hero__board-foot">Yellow bay = booked slot. Updates live, no refresh needed.</div>
          </div>
        </div>
      </section>

      <section className="section">
        <div className="container">
          <h2 className="section__title">How it works</h2>
          <ol className="steps">
            {steps.map(({ icon: Icon, title, text }, index) => (
              <li key={title} className="steps__item">
                <span className="steps__number">{index + 1}</span>
                <Icon size={22} />
                <h3>{title}</h3>
                <p>{text}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="section section--tint">
        <div className="container features">
          <div>
            <h2 className="section__title">Built for car parks that fill up early</h2>
            <p className="section__lead">
              Universities, malls, hospitals and offices run PARQCO to keep
              drivers moving and to understand how their parking is really used.
            </p>
          </div>
          <ul className="features__list">
            {features.map(({ icon: Icon, title, text }) => (
              <li key={title}>
                <Icon size={22} />
                <div>
                  <h3>{title}</h3>
                  <p>{text}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <AboutSection />

      <section className="section">
        <div className="container cta-band">
          <h2>Stop circling. Check the map first.</h2>
          <Link to={primaryTarget} className="btn btn-primary btn-lg">{user ? 'Go to dashboard' : 'Create an account'}</Link>
        </div>
      </section>
    </>
  );
}
