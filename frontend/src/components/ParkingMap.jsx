import { useEffect, useRef } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

/**
 * Leaflet map (OpenStreetMap tiles, free, no API key).
 *
 * Plain Leaflet instead of react-leaflet: one dependency, no React
 * version coupling, full control of the map lifecycle.
 *
 * Props:
 *   position     { lat, lng } of the parking pin (required)
 *   popupHtml    HTML shown when the parking pin is clicked
 *   draggable    admin mode: drag the pin or click anywhere to move it
 *   onMove       called with { lat, lng } after a drag or map click
 *   userPosition { lat, lng } of the visitor, shown as a blue dot
 *   focus        { lat, lng, zoom } — fly the map here when it changes
 */

// Custom pins (divIcon) so the build never depends on Leaflet's image paths.
const parkingPin = L.divIcon({
  className: 'map-pin-wrap',
  html: '<div class="map-pin"><span>P</span></div>',
  iconSize: [38, 38],
  iconAnchor: [19, 34],
  popupAnchor: [0, -32],
});

const userPin = L.divIcon({
  className: 'map-pin-wrap',
  html: '<div class="map-pin map-pin--user"></div>',
  iconSize: [18, 18],
  iconAnchor: [9, 9],
  popupAnchor: [0, -10],
});

export default function ParkingMap({ position, popupHtml, draggable = false, onMove, userPosition, focus, radius = 130 }) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const markerRef = useRef(null);
  const circleRef = useRef(null);
  const userMarkerRef = useRef(null);
  const onMoveRef = useRef(onMove);
  onMoveRef.current = onMove;

  // Create the map once.
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return undefined;

    const map = L.map(containerRef.current, { scrollWheelZoom: true })
      .setView([position.lat, position.lng], 16);

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    }).addTo(map);

    circleRef.current = L.circle([position.lat, position.lng], {
      radius,
      color: '#171b21',
      weight: 1.5,
      fillColor: '#f2b705',
      fillOpacity: 0.14,
    }).addTo(map);

    markerRef.current = L.marker([position.lat, position.lng], {
      icon: parkingPin,
      draggable,
      title: 'PARQCO parking',
    }).addTo(map);

    if (draggable) {
      markerRef.current.on('dragend', (event) => {
        const { lat, lng } = event.target.getLatLng();
        onMoveRef.current?.({ lat, lng });
      });
      map.on('click', (event) => {
        onMoveRef.current?.({ lat: event.latlng.lat, lng: event.latlng.lng });
      });
    }

    mapRef.current = map;
    // Leaflet measures the container on init; re-measure after layout settles.
    const timer = setTimeout(() => map.invalidateSize(), 60);

    return () => {
      clearTimeout(timer);
      map.remove();
      mapRef.current = null;
      markerRef.current = null;
      circleRef.current = null;
      userMarkerRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Keep the parking pin and its area circle where the data says.
  useEffect(() => {
    if (!mapRef.current || !markerRef.current) return;
    markerRef.current.setLatLng([position.lat, position.lng]);
    circleRef.current?.setLatLng([position.lat, position.lng]);
    circleRef.current?.setRadius(radius);
    if (popupHtml) markerRef.current.bindPopup(popupHtml);
  }, [position.lat, position.lng, popupHtml, radius]);

  // Visitor's own position.
  useEffect(() => {
    if (!mapRef.current) return;
    if (!userPosition) {
      userMarkerRef.current?.remove();
      userMarkerRef.current = null;
      return;
    }
    if (!userMarkerRef.current) {
      userMarkerRef.current = L.marker([userPosition.lat, userPosition.lng], { icon: userPin })
        .addTo(mapRef.current)
        .bindPopup('You are here');
    } else {
      userMarkerRef.current.setLatLng([userPosition.lat, userPosition.lng]);
    }
  }, [userPosition]);

  // Fly to a searched place or the visitor.
  useEffect(() => {
    if (!mapRef.current || !focus) return;
    mapRef.current.flyTo([focus.lat, focus.lng], focus.zoom || 16, { duration: 0.9 });
  }, [focus]);

  return <div ref={containerRef} className="map-frame" role="application" aria-label="Map showing the PARQCO parking location" />;
}

/** Straight-line distance in kilometres between two { lat, lng } points. */
export function distanceKm(a, b) {
  const R = 6371;
  const rad = (d) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2
    + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/**
 * Place search through OpenStreetMap Nominatim (free, no API key).
 * Called only when the user presses Search, per Nominatim usage policy.
 */
export async function searchPlaces(query, near) {
  // Bias results toward the current pin so local places rank first.
  const bias = near
    ? `&viewbox=${near.lng - 0.6},${near.lat + 0.6},${near.lng + 0.6},${near.lat - 0.6}`
    : '';
  const ask = async (text) => {
    const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=5&countrycodes=pk${bias}&q=${encodeURIComponent(text)}`;
    const response = await fetch(url, { headers: { Accept: 'application/json' } });
    if (!response.ok) throw new Error('Place search is unavailable right now.');
    const rows = await response.json();
    return rows.map((row) => ({
      label: row.display_name,
      lat: Number(row.lat),
      lng: Number(row.lon),
    }));
  };

  // Long postal addresses ("Basti Dhandla p/o Dajal Tehsil Jampur District
  // Rajanpur") are often missing from the map. Try the full text first,
  // then shorter forms, so the nearest town is still found.
  const clean = query.replace(/\bp\/?o\b/gi, ' ').replace(/\s+/g, ' ').trim();
  const words = clean.split(' ');
  const tries = [clean];
  if (!/pakistan/i.test(clean)) tries.push(`${clean}, Pakistan`);
  for (let drop = 1; drop < words.length - 1; drop += 1) {
    tries.push(words.slice(drop).join(' '));
  }
  for (const text of [...new Set(tries)]) {
    const found = await ask(text);
    if (found.length > 0) return found;
  }
  return [];
}

/**
 * Address for a dropped pin, through OpenStreetMap Nominatim reverse
 * geocoding (free, no API key). Returns '' when nothing is found.
 */
export async function reverseGeocode(lat, lng) {
  const url = `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lng}`;
  const response = await fetch(url, { headers: { Accept: 'application/json' } });
  if (!response.ok) return '';
  const data = await response.json();
  return data.display_name || '';
}
