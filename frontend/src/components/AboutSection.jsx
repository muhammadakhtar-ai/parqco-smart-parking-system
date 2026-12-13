import { CalendarCheck, CarFront, Clock, Cpu, Gauge, LineChart, MapPinned, ShieldCheck, TrendingUp, Zap } from 'lucide-react';
import StatCard from './StatCard.jsx';

/**
 * About section for the home page. Written the way a parking operator
 * would explain the system: the problem first, the numbers that are
 * actually true, then what each part of the system does.
 */

const FEATURES = [
  {
    icon: CarFront,
    title: 'Live bay map',
    text: 'Every bay, free, occupied, reserved or under maintenance, on one map that updates the moment a slot changes. No refreshing the page, no guessing at the gate.',
  },
  {
    icon: CalendarCheck,
    title: 'Booking and challan',
    text: 'Drivers reserve a bay for the exact hours they need and get a confirmed challan number with a downloadable PDF slip. Overlapping bookings are rejected by the server, so a bay is never sold twice.',
  },
  {
    icon: TrendingUp,
    title: 'Forecasting',
    text: 'Expected occupancy is worked out from sensor history: the peak windows, how full the lot is likely to be, and which slot is most likely to be free at a given time. Bookings are shown exactly. Predictions are always labelled as chances.',
  },
  {
    icon: Clock,
    title: 'Next Free and overflow',
    text: 'When the lot is full, PARQCO states the exact time the next bay frees, taken from real booking end times. If every bay is busy, the system can open a virtual overflow bay, with zone, floor and fee set automatically, up to the 60-bay limit.',
  },
  {
    icon: Cpu,
    title: 'Virtual IoT sensors',
    text: 'Each bay reports through an ESP32-compatible sensor interface. The sensors run virtually today, so the system operates with no hardware cost. Physical ESP32 devices can be connected later, bay by bay, with no change to the software.',
  },
  {
    icon: ShieldCheck,
    title: 'Admin control',
    text: 'One panel for slots, bookings, users and sensor health. A bay that staff set by hand stays set. The sensor simulation never overwrites a manual decision, and manual changes are kept out of the forecast data.',
  },
];

export default function AboutSection() {
  return (
    <section className="section">
      <div className="container">
        <h2 className="section__title">About PARQCO</h2>
        <p className="section__lead">
          Finding parking should not be the hardest part of the trip. Drivers
          circle car parks because nobody can see which bays are free, so they
          guess, queue, and waste fuel and time. PARQCO removes the guessing.
          Every bay is connected to a live map, drivers reserve before they
          arrive, and operators can plan for peak hours instead of reacting
          to them.
        </p>

        <div className="stats">
          <StatCard label="Bays under management" value="60" icon={Gauge} note="Across 6 zones, A to F" />
          <StatCard label="Live updates" value="Real-time" icon={Zap} note="Pushed to every screen as slots change" />
          <StatCard label="Zones and floors" value="6" icon={MapPinned} note="10 bays per zone" />
          <StatCard label="Forecast history" value="28 days" icon={LineChart} note="Of sensor readings behind every forecast" />
        </div>

        <ul className="features__list">
          {FEATURES.map(({ icon: Icon, title, text }) => (
            <li key={title}>
              <Icon size={22} />
              <div>
                <h3>{title}</h3>
                <p>{text}</p>
              </div>
            </li>
          ))}
        </ul>

        <p className="section__lead">
          PARQCO is built for places where parking is contested every day:
          universities, shopping malls, hospitals and offices. It starts
          virtual-first, running on simulated sensors from day one, and takes
          physical ESP32 devices bay by bay as the budget allows.
        </p>
      </div>
    </section>
  );
}
