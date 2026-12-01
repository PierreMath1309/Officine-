/* Géographie : distances, zones, géocodage, calcul routier, imports OSM. */
import { ZONES, SERVICES, PLANNER, SECTOR_BBOX } from './config.js';

export function haversineKm(a, b) {
  const R = 6371, toR = Math.PI / 180;
  const dLat = (b.lat - a.lat) * toR, dLng = (b.lng - a.lng) * toR;
  const x = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * toR) * Math.cos(b.lat * toR) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
}

function pointInPolygon(lat, lng, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [yi, xi] = poly[i], [yj, xj] = poly[j];
    if ((yi > lat) !== (yj > lat) && lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

export function zoneCentroid(z) {
  const n = z.polygon.length;
  return {
    lat: z.polygon.reduce((s, p) => s + p[0], 0) / n,
    lng: z.polygon.reduce((s, p) => s + p[1], 0) / n,
  };
}

/** Zone d'un point : polygone qui le contient, sinon null. */
export function zoneAt(lat, lng) {
  const z = ZONES.find((zz) => pointInPolygon(lat, lng, zz.polygon));
  return z ? z.id : null;
}

/** Zone effective d'une officine (choix manuel prioritaire, sinon automatique, sinon la plus proche). */
export function zoneOf(p) {
  if (p.zone) return p.zone;
  if (p.lat == null) return null;
  const z = zoneAt(p.lat, p.lng);
  if (z) return z;
  let best = null, bd = Infinity;
  for (const zz of ZONES) {
    const d = haversineKm(p, zoneCentroid(zz));
    if (d < bd) { bd = d; best = zz.id; }
  }
  return bd < 25 ? best : null;
}

export const zoneById = (id) => ZONES.find((z) => z.id === id);

/* ---------------- Géocodage (Nominatim / OpenStreetMap) ---------------- */
export async function geocode(query) {
  const url = `${SERVICES.nominatim}/search?format=jsonv2&addressdetails=1&limit=6&countrycodes=be&accept-language=fr&q=${encodeURIComponent(query)}`;
  const res = await fetch(url, { headers: { Accept: 'application/json' } });
  if (!res.ok) throw new Error('Recherche d\'adresse indisponible');
  const data = await res.json();
  return data.map((d) => ({
    label: d.display_name.split(',').slice(0, 4).join(',').trim(),
    lat: +d.lat, lng: +d.lon,
    city: d.address?.city || d.address?.town || d.address?.village || d.address?.municipality || '',
    zip: d.address?.postcode || '',
    road: [d.address?.road, d.address?.house_number].filter(Boolean).join(' '),
  }));
}

export async function reverseGeocode(lat, lng) {
  const url = `${SERVICES.nominatim}/reverse?format=jsonv2&accept-language=fr&lat=${lat}&lon=${lng}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error('Adresse introuvable');
  const d = await res.json();
  const a = d.address || {};
  return {
    label: [[a.road, a.house_number].filter(Boolean).join(' '), a.town || a.city || a.village].filter(Boolean).join(', ') || d.display_name,
    lat, lng,
  };
}

export function currentPosition() {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) return reject(new Error('Localisation indisponible'));
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude }),
      () => reject(new Error('Autorise la localisation dans Réglages > Safari')),
      { enableHighAccuracy: true, timeout: 12000 },
    );
  });
}

/* ---------------- Calcul routier (OSRM), avec repli hors-ligne ---------------- */
const withTimeout = (ms) => {
  const c = new AbortController();
  setTimeout(() => c.abort(), ms);
  return c.signal;
};

function fallbackMatrix(points) {
  const n = points.length;
  const durations = [], distances = [];
  for (let i = 0; i < n; i++) {
    durations.push([]); distances.push([]);
    for (let j = 0; j < n; j++) {
      const km = i === j ? 0 : haversineKm(points[i], points[j]) * PLANNER.roadFactor;
      distances[i].push(km * 1000);
      durations[i].push((km / PLANNER.fallbackSpeedKmh) * 3600 + (i === j ? 0 : 120));
    }
  }
  return { durations, distances, source: 'estimation' };
}

/** Matrice des temps (s) et distances (m) entre tous les points. */
export async function travelMatrix(points) {
  if (points.length < 2) return fallbackMatrix(points);
  try {
    const coords = points.map((p) => `${p.lng.toFixed(5)},${p.lat.toFixed(5)}`).join(';');
    const res = await fetch(`${SERVICES.osrm}/table/v1/driving/${coords}?annotations=duration,distance`, { signal: withTimeout(9000) });
    if (!res.ok) throw new Error('osrm');
    const d = await res.json();
    if (d.code !== 'Ok') throw new Error('osrm');
    // Remplace les trous éventuels par l'estimation
    const fb = fallbackMatrix(points);
    d.durations = d.durations.map((row, i) => row.map((v, j) => (v == null ? fb.durations[i][j] : v)));
    d.distances = d.distances.map((row, i) => row.map((v, j) => (v == null ? fb.distances[i][j] : v)));
    return { durations: d.durations, distances: d.distances, source: 'routier' };
  } catch {
    return fallbackMatrix(points);
  }
}

/** Tracé réel de l'itinéraire (GeoJSON) pour la carte. */
export async function routeGeometry(points) {
  try {
    const coords = points.map((p) => `${p.lng.toFixed(5)},${p.lat.toFixed(5)}`).join(';');
    const res = await fetch(`${SERVICES.osrm}/route/v1/driving/${coords}?overview=full&geometries=geojson`, { signal: withTimeout(10000) });
    const d = await res.json();
    if (d.code !== 'Ok') throw new Error();
    return d.routes[0].geometry.coordinates.map(([lng, lat]) => [lat, lng]);
  } catch {
    return points.map((p) => [p.lat, p.lng]);
  }
}

/* ---------------- Imports OpenStreetMap (Overpass) ---------------- */
async function overpass(query, timeoutMs = 30000) {
  let lastErr = null;
  for (const url of SERVICES.overpass) {
    try {
      const res = await fetch(`${url}?data=${encodeURIComponent(query)}`, { signal: withTimeout(timeoutMs) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return (await res.json()).elements || [];
    } catch (e) { lastErr = e; }
  }
  console.warn('Overpass', lastErr);
  throw new Error('Serveur OpenStreetMap indisponible — réessaie dans une minute.');
}

const bboxStr = () => `${SECTOR_BBOX.south},${SECTOR_BBOX.west},${SECTOR_BBOX.north},${SECTOR_BBOX.east}`;

/** Toutes les pharmacies OSM du secteur (filtrées sur les 5 zones). */
export async function fetchOsmPharmacies() {
  const els = await overpass(`[out:json][timeout:60];(node["amenity"="pharmacy"](${bboxStr()});way["amenity"="pharmacy"](${bboxStr()}););out center tags;`, 60000);
  return els.map((e) => {
    const t = e.tags || {};
    const lat = e.lat ?? e.center?.lat, lng = e.lon ?? e.center?.lon;
    return {
      osmId: `${e.type}/${e.id}`,
      name: t.name || 'Pharmacie',
      address: [t['addr:street'], t['addr:housenumber']].filter(Boolean).join(' '),
      zip: t['addr:postcode'] || '',
      city: t['addr:city'] || '',
      phone: t.phone || t['contact:phone'] || '',
      email: t.email || t['contact:email'] || '',
      website: t.website || t['contact:website'] || '',
      openingHours: t.opening_hours || '',
      lat, lng,
    };
  }).filter((p) => p.lat && zoneAt(p.lat, p.lng));
}

/** Bornes de recharge du secteur (mises en cache par l'app). */
export async function fetchOsmChargers() {
  const els = await overpass(`[out:json][timeout:25];node["amenity"="charging_station"](${bboxStr()});out tags;`, 15000);
  return els.map((e) => {
    const t = e.tags || {};
    let kw = 0;
    for (const [k, v] of Object.entries(t)) {
      if (/output$/.test(k) || k === 'maxpower' || k === 'charging_station:output') {
        const m = String(v).match(/([\d.]+)\s*(kw|w)?/i);
        if (m) kw = Math.max(kw, /^w$/i.test(m[2] || '') ? +m[1] / 1000 : +m[1]);
      }
    }
    const label = `${t.name || ''} ${t.operator || ''} ${t.brand || ''} ${t.network || ''}`;
    const fast = kw >= 50 || /fastned|ionity|tesla|allego|electra|total.*hpc|power ?dot/i.test(label);
    return {
      lat: e.lat, lng: e.lon,
      name: t.name || t.operator || t.brand || 'Borne de recharge',
      operator: t.operator || t.network || '',
      kw: kw || (fast ? 100 : 11),
      fast,
    };
  });
}
