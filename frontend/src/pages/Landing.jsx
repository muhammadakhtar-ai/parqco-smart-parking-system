import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Radio, MapPinned, CalendarCheck, LineChart, ShieldCheck, Smartphone } from 'lucide-react';
import api from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';
import AboutSection from '../components/AboutSection.jsx';

/** Turns the public summary numbers into a list of bay statuses for the hero board. */
function buildHeroBays(summary, count = 60) {
  if (!summary || !summary.total) return Array(count).fill('available');
  const scale = count / summary.total;
  const occupied = Math.round(summary.occupied * scale);
  const reserved = Math.round(summary.reserved * scale);
  const bays = [
    ...Array(occupied).fill('occupied'),
    ...Array(reserved).fill('reserved'),
  ];
  while (bays.length < count) bays.push('available');
  // Interleave statuses (every 3rd bay first) so the grid does not look sorted
  const order = Array.from({ length: count }, (_, i) => i).sort((x, y) => (x % 3) - (y % 3) || x - y);
  const spread = Array(count);
  order.forEach((position, i) => { spread[position] = bays[i]; });
  return spread;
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

  useEffect(() => {
    api.get('/slots/summary').then((response) => setSummary(response.data.summary)).catch(() => {});
  }, []);

  const bays = buildHeroBays(summary);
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
                <div><dt>Reserved</dt><dd>{summary.reserved}</dd></div>
              </dl>
            )}
          </div>

          <div className="hero__board" aria-hidden="true">
            <div className="hero__board-head">
              <span className="live-dot" /> Live availability
            </div>
            <div className="hero__bays">
              {bays.map((status, index) => (
                <span key={index} className={`mini-bay mini-bay--${status}`} />
              ))}
            </div>
            <div className="hero__board-foot">Based on the lot&rsquo;s current occupancy</div>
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
