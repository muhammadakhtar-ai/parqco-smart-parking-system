import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { MapPin, Search, Save, LocateFixed, Copy, ExternalLink, Eye } from 'lucide-react';
import api from '../../api/client.js';
import ParkingMap, { searchPlaces, reverseGeocode } from '../../components/ParkingMap.jsx';
import { PARKING } from '../../config.js';

const EMPTY = {
  name: PARKING.name,
  address: PARKING.address,
  lat: PARKING.lat,
  lng: PARKING.lng,
  areaRadiusMeters: 130,
  phone: '',
  openingHours: '',
};

/**
 * Admin: set where the car park is and what clients see about it.
 *
 * Search any place, click or drag the pin, or stand at the gate and use
 * your own position. Dropping the pin fills the address automatically.
 * A live preview shows exactly what clients will see before saving.
 * Saving updates every client immediately, including open map pages.
 */
export default function AdminLocation() {
  const [form, setForm] = useState(EMPTY);
  const [savedForm, setSavedForm] = useState(EMPTY);
  const [meta, setMeta] = useState({ updatedAt: null, updatedByName: null, isDefault: true });
  const [focus, setFocus] = useState(null);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState('');
  const addressTouched = useRef(false);

  const applyLocation = useCallback((location) => {
    const next = {
      name: location.name,
      address: location.address,
      lat: location.lat,
      lng: location.lng,
      areaRadiusMeters: location.areaRadiusMeters ?? 130,
      phone: location.phone || '',
      openingHours: location.openingHours || '',
    };
    setForm(next);
    setSavedForm(next);
    setMeta({
      updatedAt: location.updatedAt || null,
      updatedByName: location.updatedByName || null,
      isDefault: Boolean(location.isDefault),
    });
    addressTouched.current = false;
  }, []);

  useEffect(() => {
    api.get('/location')
      .then(({ data }) => {
        applyLocation(data.location);
        setFocus({ lat: data.location.lat, lng: data.location.lng, zoom: 16 });
      })
      .catch(() => setError('Could not load the current location. Showing the built-in default.'));
  }, [applyLocation]);

  const dirty = useMemo(
    () => JSON.stringify(form) !== JSON.stringify(savedForm),
    [form, savedForm]
  );

  const problems = useMemo(() => {
    const list = [];
    if (form.name.trim().length < 2) list.push('Location name needs at least 2 characters.');
    if (form.address.trim().length < 5) list.push('Address needs at least 5 characters.');
    const lat = Number(form.lat);
    const lng = Number(form.lng);
    if (!Number.isFinite(lat) || lat < -90 || lat > 90) list.push('Latitude must be between -90 and 90.');
    if (!Number.isFinite(lng) || lng < -180 || lng > 180) list.push('Longitude must be between -180 and 180.');
    const radius = Number(form.areaRadiusMeters);
    if (!Number.isFinite(radius) || radius < 30 || radius > 2000) list.push('Area radius must be between 30 and 2000 metres.');
    return list;
  }, [form]);

  // Pin moved by click or drag: update coordinates and, unless the admin
  // has typed an address by hand, fill the address from the map data.
  const movePin = useCallback(async ({ lat, lng }) => {
    setSaved('');
    setForm((current) => ({
      ...current,
      lat: Number(lat.toFixed(6)),
      lng: Number(lng.toFixed(6)),
    }));
    if (!addressTouched.current) {
      const address = await reverseGeocode(lat, lng).catch(() => '');
      if (address) {
        setForm((current) => (addressTouched.current ? current : { ...current, address }));
      }
    }
  }, []);

  const runSearch = async (event) => {
    event.preventDefault();
    const text = query.trim();
    if (!text) return;
    setSearching(true);
    setError('');
    try {
      const found = await searchPlaces(text, { lat: Number(form.lat), lng: Number(form.lng) });
      setResults(found);
      if (found.length === 0) setError(`No place found for "${text}". Try a city, road or landmark name.`);
    } catch {
      setResults([]);
      setError('Place search is unavailable right now. You can still click the map to place the pin.');
    } finally {
      setSearching(false);
    }
  };

  const choosePlace = (place) => {
    setResults([]);
    setSaved('');
    addressTouched.current = false;
    setForm((current) => ({
      ...current,
      address: place.label,
      lat: Number(place.lat.toFixed(6)),
      lng: Number(place.lng.toFixed(6)),
    }));
    setFocus({ lat: place.lat, lng: place.lng, zoom: 16 });
  };

  const useMyPosition = () => {
    if (!navigator.geolocation) {
      setError('Your browser does not support location.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (p) => {
        const pos = { lat: p.coords.latitude, lng: p.coords.longitude };
        setFocus({ ...pos, zoom: 17 });
        movePin(pos);
      },
      () => setError('Could not get your location. Please allow location access in the browser.'),
      { timeout: 10000, enableHighAccuracy: true }
    );
  };

  const copyCoordinates = async () => {
    try {
      await navigator.clipboard.writeText(`${form.lat}, ${form.lng}`);
      setSaved('Coordinates copied.');
    } catch {
      setError('Copy failed. The coordinates are shown in the form below.');
    }
  };

  const save = async (event) => {
    event.preventDefault();
    if (problems.length > 0) {
      setError(problems[0]);
      return;
    }
    setSaving(true);
    setError('');
    setSaved('');
    try {
      const { data } = await api.put('/location', {
        name: form.name.trim(),
        address: form.address.trim(),
        lat: Number(form.lat),
        lng: Number(form.lng),
        areaRadiusMeters: Number(form.areaRadiusMeters),
        phone: form.phone.trim(),
        openingHours: form.openingHours.trim(),
      });
      applyLocation(data.location);
      setSaved('Location saved. Clients now see this pin, name and address on the map.');
    } catch (err) {
      setError(err.response?.data?.message || 'Could not save the location. Please check the values and try again.');
    } finally {
      setSaving(false);
    }
  };

  const mapsCheckUrl = `https://www.google.com/maps/search/?api=1&query=${form.lat},${form.lng}`;

  return (
    <div>
      <div className="page-header">
        <div>
          <h1>Parking location</h1>
          <p>
            Set the place and the name clients see. Search any place, click or
            drag the pin, or stand at the gate and use your own position.
          </p>
          <p className="small muted">
            {meta.isDefault
              ? 'Currently showing the built-in default location. Save once to make it yours.'
              : `Last updated${meta.updatedByName ? ` by ${meta.updatedByName}` : ''}${meta.updatedAt ? ` on ${new Date(meta.updatedAt).toLocaleString()}` : ''}.`}
            {dirty ? ' You have unsaved changes.' : ''}
          </p>
        </div>
      </div>

      {error && <div className="alert alert--error" role="alert">{error}</div>}
      {saved && <div className="alert alert--success" role="status">{saved}</div>}

      <form className="map-search" onSubmit={runSearch}>
        <label className="map-search__field">
          <Search size={18} aria-hidden="true" />
          <input
            className="input"
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search a place, for example: Islamia University Bahawalpur"
            aria-label="Search a place"
          />
        </label>
        <button type="submit" className="btn btn-primary" disabled={searching}>
          {searching ? 'Searching…' : 'Search'}
        </button>
        <button type="button" className="btn btn-ghost" onClick={useMyPosition}>
          <LocateFixed size={17} /> Use my position
        </button>
      </form>

      {results.length > 0 && (
        <ul className="map-results">
          {results.map((place) => (
            <li key={`${place.lat},${place.lng}`}>
              <button type="button" onClick={() => choosePlace(place)}>
                <MapPin size={16} aria-hidden="true" />
                <span>{place.label}</span>
              </button>
            </li>
          ))}
        </ul>
      )}

      <ParkingMap
        position={{ lat: Number(form.lat) || PARKING.lat, lng: Number(form.lng) || PARKING.lng }}
        radius={Number(form.areaRadiusMeters) || 130}
        draggable
        onMove={movePin}
        focus={focus}
      />

      <div className="map-actions">
        <button type="button" className="btn btn-ghost btn-sm" onClick={copyCoordinates}>
          <Copy size={15} /> Copy coordinates
        </button>
        <a className="btn btn-ghost btn-sm" href={mapsCheckUrl} target="_blank" rel="noreferrer">
          <ExternalLink size={15} /> Check pin in Google Maps
        </a>
      </div>

      <form className="card map-form" onSubmit={save}>
        <div className="form form--row">
          <label className="field">
            Location name shown to clients
            <input
              className="input"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              required
              maxLength={120}
              placeholder="PARQCO Parking"
            />
          </label>
          <label className="field">
            Phone (optional)
            <input
              className="input"
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
              maxLength={30}
              placeholder="+92 300 0000000"
            />
          </label>
          <label className="field">
            Opening hours (optional)
            <input
              className="input"
              value={form.openingHours}
              onChange={(e) => setForm({ ...form, openingHours: e.target.value })}
              maxLength={80}
              placeholder="Open 24 hours"
            />
          </label>
        </div>

        <label className="field">
          Address shown to clients
          <input
            className="input"
            value={form.address}
            onChange={(e) => {
              addressTouched.current = true;
              setForm({ ...form, address: e.target.value });
            }}
            required
            maxLength={300}
          />
          <span className="small muted">Filled automatically when you drop the pin. Edit it freely; your text will not be overwritten.</span>
        </label>

        <div className="form form--row">
          <label className="field">
            Latitude
            <input
              className="input"
              type="number"
              step="any"
              min="-90"
              max="90"
              value={form.lat}
              onChange={(e) => setForm({ ...form, lat: e.target.value })}
              required
            />
          </label>
          <label className="field">
            Longitude
            <input
              className="input"
              type="number"
              step="any"
              min="-180"
              max="180"
              value={form.lng}
              onChange={(e) => setForm({ ...form, lng: e.target.value })}
              required
            />
          </label>
          <label className="field">
            Parking area radius: {form.areaRadiusMeters} m
            <input
              type="range"
              min="30"
              max="600"
              step="10"
              value={Math.min(600, Math.max(30, Number(form.areaRadiusMeters) || 130))}
              onChange={(e) => setForm({ ...form, areaRadiusMeters: Number(e.target.value) })}
              aria-label="Parking area radius in metres"
            />
          </label>
        </div>

        <div className="map-preview" aria-label="Client preview">
          <div className="map-preview__head"><Eye size={16} /> What clients will see</div>
          <strong>{form.name.trim() || 'Location name'}</strong>
          <span>{form.address.trim() || 'Address'}</span>
          {(form.phone.trim() || form.openingHours.trim()) && (
            <span className="muted small">
              {[form.openingHours.trim(), form.phone.trim()].filter(Boolean).join(' · ')}
            </span>
          )}
        </div>

        {problems.length > 0 && dirty && (
          <div className="alert alert--error" role="alert">{problems[0]}</div>
        )}

        <div>
          <button type="submit" className="btn btn-primary" disabled={saving || !dirty || problems.length > 0}>
            <Save size={17} /> {saving ? 'Saving…' : dirty ? 'Save location' : 'Saved'}
          </button>
        </div>
      </form>
    </div>
  );
}
