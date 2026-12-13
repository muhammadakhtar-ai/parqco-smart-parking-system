import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { MapPin, Navigation, Search, LocateFixed } from 'lucide-react';
import api from '../api/client.js';
import { socket } from '../api/socket.js';
import ParkingMap, { distanceKm, searchPlaces } from '../components/ParkingMap.jsx';
import { PARKING } from '../config.js';

/**
 * Public map page. Anyone can find the car park before creating an
 * account. The pin comes from the server, so when an admin moves the
 * location it changes here immediately, including on open pages.
 */
export default function Location() {
  const [location, setLocation] = useState(PARKING);
  const [summary, setSummary] = useState(null);
  const [userPos, setUserPos] = useState(null);
  const [focus, setFocus] = useState(null);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const [message, setMessage] = useState('');

  useEffect(() => {
    api.get('/location')
      .then(({ data }) => setLocation(data.location))
      .catch(() => { /* keep the built-in default pin */ });
    api.get('/slots/summary')
      .then(({ data }) => setSummary(data.summary))
      .catch(() => {});

    const onMoved = (next) => setLocation(next);
    socket.on('location:updated', onMoved);
    return () => socket.off('location:updated', onMoved);
  }, []);

  const runSearch = useCallback(async (event) => {
    event.preventDefault();
    const text = query.trim();
    if (!text) return;
    setSearching(true);
    setMessage('');
    try {
      const found = await searchPlaces(text, location);
      setResults(found);
      if (found.length === 0) setMessage(`No place found for "${text}". Try a city, road or landmark name.`);
    } catch {
      setResults([]);
      setMessage('Place search is unavailable right now. The parking pin is still on the map.');
    } finally {
      setSearching(false);
    }
  }, [query, location]);

  const findMe = () => {
    if (!navigator.geolocation) {
      setMessage('Your browser does not support location.');
      return;
    }
    setMessage('Finding your location…');
    navigator.geolocation.getCurrentPosition(
      (p) => {
        const pos = { lat: p.coords.latitude, lng: p.coords.longitude };
        setUserPos(pos);
        setFocus({ ...pos, zoom: 14 });
        setMessage('');
      },
      () => setMessage('Could not get your location. Please allow location access in the browser.'),
      { timeout: 10000 }
    );
  };

  const directionsUrl = `https://www.google.com/maps/dir/?api=1&destination=${location.lat},${location.lng}`;
  const popupHtml = `<strong>${location.name}</strong><br>${location.address}`
    + (summary ? `<br><strong>${summary.available} of ${summary.total} bays free</strong> right now` : '');

  return (
    <div className="container page">
      <div className="page-header">
        <div>
          <h1>Parking location</h1>
          <p>{location.name} · {location.address}</p>
          {(location.openingHours || location.phone) && (
            <p className="small muted">
              {[location.openingHours, location.phone].filter(Boolean).join(' · ')}
            </p>
          )}
        </div>
        {summary && (
          <span className="live-badge">
            <span className="live-dot" /> {summary.available} of {summary.total} bays free
          </span>
        )}
      </div>

      <form className="map-search" onSubmit={runSearch}>
        <label className="map-search__field">
          <Search size={18} aria-hidden="true" />
          <input
            className="input"
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search a place, road or landmark near the parking"
            aria-label="Search a place"
          />
        </label>
        <button type="submit" className="btn btn-primary" disabled={searching}>
          {searching ? 'Searching…' : 'Search'}
        </button>
        <button type="button" className="btn btn-ghost" onClick={findMe}>
          <LocateFixed size={17} /> My location
        </button>
      </form>

      {results.length > 0 && (
        <ul className="map-results">
          {results.map((place) => (
            <li key={`${place.lat},${place.lng}`}>
              <button
                type="button"
                onClick={() => {
                  setResults([]);
                  setFocus({ lat: place.lat, lng: place.lng, zoom: 15 });
                }}
              >
                <MapPin size={16} aria-hidden="true" />
                <span>{place.label}</span>
                <span className="muted small">{distanceKm(place, location).toFixed(1)} km from parking</span>
              </button>
            </li>
          ))}
        </ul>
      )}

      {message && <p className="map-message" role="status">{message}</p>}

      <ParkingMap
        position={location}
        radius={location.areaRadiusMeters || 130}
        popupHtml={popupHtml}
        userPosition={userPos}
        focus={focus}
      />

      <div className="map-actions">
        <a className="btn btn-primary" href={directionsUrl} target="_blank" rel="noreferrer">
          <Navigation size={17} /> Get directions
        </a>
        <button type="button" className="btn btn-outline" onClick={() => setFocus({ lat: location.lat, lng: location.lng, zoom: 16 })}>
          <MapPin size={17} /> Show parking pin
        </button>
        <Link className="btn btn-ghost" to="/book">Book a bay</Link>
      </div>

      {userPos && (
        <p className="map-message">
          You are about <strong>{distanceKm(userPos, location).toFixed(2)} km</strong> from {location.name}.
        </p>
      )}

      <p className="muted small map-note">
        Map by Leaflet and OpenStreetMap. The yellow circle marks the parking
        area. The pin is set by the parking operator and is always current.
      </p>
    </div>
  );
}
