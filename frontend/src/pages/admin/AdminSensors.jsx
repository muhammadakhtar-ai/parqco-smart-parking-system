import { useEffect, useMemo, useState } from 'react';
import { BatteryLow, Cpu, Radio, Search, Wifi, WifiOff } from 'lucide-react';
import api from '../../api/client.js';
import PageHeader from '../../components/PageHeader.jsx';
import StatCard from '../../components/StatCard.jsx';
import { Alert, Loading } from '../../components/Feedback.jsx';
import { errorMessage, formatDateTime } from '../../utils/format.js';

const FILTERS = ['All', 'Online', 'Offline', 'Occupied', 'Empty'];

function relativeTime(value) {
  if (!value) return 'Never reported';
  const seconds = Math.max(0, Math.floor((Date.now() - new Date(value).getTime()) / 1000));
  if (seconds < 10) return 'Just now';
  if (seconds < 60) return `${seconds} seconds ago`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes} minute${minutes === 1 ? '' : 's'} ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} hour${hours === 1 ? '' : 's'} ago`;
  const days = Math.floor(hours / 24);
  return `${days} day${days === 1 ? '' : 's'} ago`;
}

function statePillClass(sensor) {
  if (sensor.slotStatus === 'maintenance') return 'pill--maintenance';
  if (sensor.state === 'Occupied') return 'pill--occupied';
  if (sensor.state === 'Empty') return 'pill--available';
  return '';
}

function DeviceCard({ sensor }) {
  const lowBattery = sensor.battery != null && sensor.battery < 25;
  return (
    <article className={`iot-device${sensor.online ? ' is-online' : ''}`}>
      <div className="iot-device__head">
        <span className="iot-device__icon" aria-hidden="true"><Cpu size={20} /></span>
        <div className="iot-device__id">
          <strong>{sensor.sensorId}</strong>
          <span>Slot {sensor.slotId}{sensor.zone ? ` · ${sensor.zone}` : ''}{sensor.floor != null ? ` · Floor ${sensor.floor}` : ''}</span>
        </div>
        <span className={`pill ${sensor.online ? 'pill--available' : 'pill--cancelled'}`}>
          {sensor.online ? 'Online' : 'Offline'}
        </span>
      </div>

      <div className="iot-device__status">
        <span className={`iot-device__dot iot-device__dot--${sensor.slotStatus === 'maintenance' ? 'maintenance' : sensor.state.toLowerCase().replace(' ', '-')}`} aria-hidden="true" />
        <strong>{sensor.slotStatus === 'maintenance' ? 'Maintenance' : sensor.state}</strong>
        <span className={`pill ${statePillClass(sensor)}`}>
          {sensor.slotStatus === 'maintenance' ? 'Maintenance' : sensor.state}
        </span>
      </div>

      <dl className="iot-device__rows">
        <div>
          <dt>Device type</dt>
          <dd>{sensor.sensorType === 'real' ? 'Real IoT' : 'Virtual IoT'}</dd>
        </div>
        <div>
          <dt>Control</dt>
          <dd>{sensor.controlMode === 'manual' ? 'Manual (admin)' : 'Auto (sensor)'}</dd>
        </div>
        <div>
          <dt>Last reading</dt>
          <dd title={sensor.lastSeen ? formatDateTime(sensor.lastSeen) : undefined}>{relativeTime(sensor.lastSeen)}</dd>
        </div>
        <div>
          <dt>Battery</dt>
          <dd className="iot-device__battery">
            {sensor.battery == null ? 'No reading' : (
              <>
                <span className="battery" title={`${sensor.battery}%`}>
                  <span style={{ width: `${Math.min(100, Math.max(0, sensor.battery))}%` }} className={lowBattery ? 'is-low' : ''} />
                </span>
                <span>{sensor.battery}%{lowBattery ? ' · Low' : ''}</span>
                {lowBattery && <BatteryLow size={16} aria-label="Low battery" />}
              </>
            )}
          </dd>
        </div>
      </dl>
    </article>
  );
}

export default function AdminSensors() {
  const [sensors, setSensors] = useState(null);
  const [error, setError] = useState('');
  const [updatedAt, setUpdatedAt] = useState(null);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('All');

  useEffect(() => {
    let alive = true;
    const load = () => api.get('/sensors')
      .then((r) => { if (alive) { setSensors(r.data.sensors); setError(''); setUpdatedAt(new Date()); } })
      .catch((err) => { if (alive) setError(errorMessage(err)); });
    load();
    const timer = setInterval(load, 10000); // refresh every 10 seconds
    return () => { alive = false; clearInterval(timer); };
  }, []);

  const counts = useMemo(() => {
    const list = sensors || [];
    return {
      total: list.length,
      online: list.filter((s) => s.online).length,
      offline: list.filter((s) => !s.online).length,
      occupied: list.filter((s) => s.state === 'Occupied').length,
      empty: list.filter((s) => s.state === 'Empty').length,
      noData: list.filter((s) => s.state === 'No data').length,
    };
  }, [sensors]);

  const visible = useMemo(() => {
    const query = search.trim().toLowerCase();
    return (sensors || []).filter((s) => {
      if (filter === 'Online' && !s.online) return false;
      if (filter === 'Offline' && s.online) return false;
      if (filter === 'Occupied' && s.state !== 'Occupied') return false;
      if (filter === 'Empty' && s.state !== 'Empty') return false;
      if (query && !`${s.sensorId} ${s.slotId} ${s.zone || ''}`.toLowerCase().includes(query)) return false;
      return true;
    });
  }, [sensors, search, filter]);

  const zones = useMemo(() => {
    const groups = new Map();
    for (const sensor of visible) {
      const zone = sensor.zone || 'Parking slots';
      if (!groups.has(zone)) groups.set(zone, []);
      groups.get(zone).push(sensor);
    }
    return [...groups.entries()];
  }, [visible]);

  if (error && !sensors) return <Alert>{error}</Alert>;
  if (!sensors) return <Loading />;

  return (
    <>
      <PageHeader
        title="IoT Sensors"
        subtitle="Live device status for every parking slot. A device is offline if it has not reported for 15 minutes."
        actions={<span className="pill pill--admin iot-badge"><Radio size={14} /> Virtual IoT</span>}
      />

      <div className="card iot-note">
        <p>
          <strong>Virtual IoT devices.</strong> Each slot has a virtual sensor ID. The virtual device sends the
          same occupied / empty signal that a real ESP32 sensor would send to the same API, so the full IoT
          flow works end to end. In future, a real ESP32 sensor on each slot can connect without changing
          this dashboard.
        </p>
        <p className="iot-note__meta">
          {updatedAt ? `Auto-refresh every 10 seconds · Updated ${updatedAt.toLocaleTimeString('en-GB')}` : 'Auto-refresh every 10 seconds'}
        </p>
      </div>

      {error && <Alert>{error}</Alert>}

      <div className="stats stats--five iot-stats">
        <StatCard label="Total devices" value={counts.total} icon={Cpu} note="One device per slot" />
        <StatCard label="Online" value={counts.online} tone="free" icon={Wifi} note="Reported in last 15 minutes" />
        <StatCard label="Occupied" value={counts.occupied} tone="busy" note="Vehicle parked signal" />
        <StatCard label="Empty" value={counts.empty} tone="free" note={counts.noData ? `${counts.noData} with no reading yet` : 'Free slot signal'} />
        <StatCard label="Offline" value={counts.offline} icon={WifiOff} note="No recent reading" />
      </div>

      <div className="card iot-tools">
        <label className="iot-search">
          <Search size={18} aria-hidden="true" />
          <input
            className="input"
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search sensor ID or slot, e.g. SENSOR_A101"
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="characters"
            aria-label="Search sensor ID or slot"
          />
        </label>
        <div className="iot-filters" role="group" aria-label="Filter devices">
          {FILTERS.map((name) => (
            <button
              key={name}
              type="button"
              className={`btn btn-sm iot-chip${filter === name ? ' is-active' : ''}`}
              onClick={() => setFilter(name)}
              aria-pressed={filter === name}
            >
              {name}
            </button>
          ))}
        </div>
      </div>

      {sensors.length === 0 ? (
        <div className="card iot-empty">
          <h2>No IoT devices yet</h2>
          <p>Parking slots with sensor IDs will appear here as devices.</p>
        </div>
      ) : visible.length === 0 ? (
        <div className="card iot-empty">
          <h2>No device matches</h2>
          <p>Try a different sensor ID, slot number, or filter.</p>
          <button type="button" className="btn btn-ghost" onClick={() => { setSearch(''); setFilter('All'); }}>
            Clear search and filter
          </button>
        </div>
      ) : zones.map(([zone, devices]) => (
        <section key={zone} className="iot-zone">
          <div className="iot-zone__head">
            <h2>{zone}</h2>
            <span>{devices.length} device{devices.length === 1 ? '' : 's'}</span>
          </div>
          <div className="iot-grid">
            {devices.map((sensor) => <DeviceCard key={sensor.sensorId} sensor={sensor} />)}
          </div>
        </section>
      ))}

      <div className="card iot-help">
        <h2>How to check virtual IoT</h2>
        <ol>
          <li>Keep PARQCO running and keep this page open.</li>
          <li>Open a second PowerShell in the project folder and run <code>npm run simulate</code>.</li>
          <li>Watch devices here change between Occupied and Empty, with last reading updating live.</li>
          <li>Press <code>Ctrl+C</code> in the second PowerShell to stop the virtual devices.</li>
        </ol>
        <p>Slots under manual admin control or maintenance are marked on their device card and are not changed by sensor signals.</p>
      </div>
    </>
  );
}
