/* ==========================================================================
   Stockage local : tout reste sur TON iPhone (aucun serveur, aucun compte).
   - Données texte : localStorage
   - Photos : IndexedDB (compressées)
   - Sauvegarde / restauration : fichier .json (Réglages)
   ========================================================================== */
import { DEFAULT_SCHEDULE, DEFAULT_HOURS, SEGMENTS, PLACES } from './config.js';
import { normalizeHours } from './hours.js';

const KEY = 'officine.state.v1';
const CHARGERS_KEY = 'officine.chargers.v1';

const defaultState = () => ({
  schema: 1,
  profile: {
    onboarded: false,
    firstName: '',
    home: null, // { label, lat, lng }
    work: { ...PLACES.work }, // bureau
    socDate: null, // jour où la charge du matin a été saisie
    vehicle: { type: 'ev', model: 'Volkswagen ID.4', battery: 77, consumption: 18.5, dc: 135, socStart: 90, reserve: 15, homeCharging: true },
    dayStart: '08:30',
    dayEnd: '17:30',
    navApp: 'waze', // waze | google | apple
    pinHash: null,
  },
  ai: { apiKey: '', includePersonal: true, history: [] },
  hoursSyncAt: null,
  schedule: { ...DEFAULT_SCHEDULE },
  pharmacies: [],
  missions: [],
  plan: null, // dernière tournée choisie
  createdAt: new Date().toISOString(),
});

let state = load();
const listeners = new Set();

function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return defaultState();
    const s = JSON.parse(raw);
    const d = defaultState();
    const st = { ...d, ...s, ai: { ...d.ai, ...(s.ai || {}) }, profile: { ...d.profile, ...s.profile, vehicle: { ...d.profile.vehicle, ...(s.profile?.vehicle || {}) } } };
    st.pharmacies = (st.pharmacies || []).map((p) => ({ ...p, hours: normalizeHours(p.hours, DEFAULT_HOURS) }));
    return st;
  } catch {
    return defaultState();
  }
}

let saveTimer = null;
function persist() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { console.error(e); }
  }, 120);
}

export const getState = () => state;
export function update(mutator) {
  mutator(state);
  persist();
  listeners.forEach((fn) => fn(state));
}
export const subscribe = (fn) => (listeners.add(fn), () => listeners.delete(fn));

export const uid = (p = 'id') => `${p}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;

/* ---------------- Officines ---------------- */
export const getPharmacy = (id) => state.pharmacies.find((p) => p.id === id);

export function newPharmacy(data = {}) {
  return {
    id: uid('ph'), name: 'Nouvelle pharmacie', address: '', zip: '', city: '',
    lat: null, lng: null, zone: null, phone: '', email: '', website: '',
    hours: normalizeHours(null, DEFAULT_HOURS), segment: 'B', potential: 0, frequencyDays: null,
    lastVisit: null, staff: [], products: [], notes: '', visits: [], photo: null, tags: [],
    createdAt: new Date().toISOString(),
    ...data,
  };
}

export function savePharmacy(p) {
  update((s) => {
    const i = s.pharmacies.findIndex((x) => x.id === p.id);
    if (i >= 0) s.pharmacies[i] = p; else s.pharmacies.push(p);
  });
}

export function deletePharmacy(id) {
  const p = getPharmacy(id);
  if (p?.photo) deletePhoto(p.photo);
  update((s) => {
    s.pharmacies = s.pharmacies.filter((x) => x.id !== id);
    s.missions = s.missions.filter((m) => m.pharmacyId !== id);
  });
}

export const visitFrequency = (p) => p.frequencyDays || SEGMENTS[p.segment || 'B'].frequencyDays;

/* ---------------- Missions ---------------- */
export const missionsOf = (pharmacyId, openOnly = true) =>
  state.missions.filter((m) => m.pharmacyId === pharmacyId && (!openOnly || m.status === 'open'));

export function saveMission(m) {
  update((s) => {
    const i = s.missions.findIndex((x) => x.id === m.id);
    if (i >= 0) s.missions[i] = m; else s.missions.push(m);
  });
}
export function deleteMission(id) {
  update((s) => { s.missions = s.missions.filter((m) => m.id !== id); });
}

/* ---------------- Visites ---------------- */
export function recordVisit(pharmacyId, { notes = '', orderAmount = 0, missionsDone = [], hoursConfirmed = false }) {
  update((s) => {
    const p = s.pharmacies.find((x) => x.id === pharmacyId);
    if (!p) return;
    const now = new Date().toISOString();
    p.visits = p.visits || [];
    p.visits.unshift({ date: now, notes, orderAmount: +orderAmount || 0, missionsDone });
    p.lastVisit = now;
    if (hoursConfirmed && p.hours) p.hours.checkedAt = now;
    s.missions.forEach((m) => {
      if (missionsDone.includes(m.id)) { m.status = 'done'; m.doneAt = now; }
    });
    if (s.plan?.visited) s.plan.visited[pharmacyId] = now;
  });
}

/* ---------------- Bornes (cache) ---------------- */
export function getChargers() {
  try { return JSON.parse(localStorage.getItem(CHARGERS_KEY) || 'null'); } catch { return null; }
}
export function setChargers(list) {
  try { localStorage.setItem(CHARGERS_KEY, JSON.stringify({ at: Date.now(), list })); } catch {}
}

/* ---------------- Photos (IndexedDB) ---------------- */
let dbp = null;
function db() {
  if (!dbp) {
    dbp = new Promise((resolve, reject) => {
      const req = indexedDB.open('officine-media', 1);
      req.onupgradeneeded = () => req.result.createObjectStore('photos');
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  return dbp;
}
async function tx(mode, fn) {
  const d = await db();
  return new Promise((resolve, reject) => {
    const t = d.transaction('photos', mode);
    const r = fn(t.objectStore('photos'));
    t.oncomplete = () => resolve(r?.result);
    t.onerror = () => reject(t.error);
  });
}
const urlCache = new Map();

/** Réduit l'image (max 1200 px) puis l'enregistre. Renvoie la clé. */
export async function savePhoto(file, key = uid('photo')) {
  const blob = await compressImage(file, 1200, 0.82);
  await tx('readwrite', (st) => st.put(blob, key));
  urlCache.delete(key);
  return key;
}
export async function photoURL(key) {
  if (!key) return null;
  if (urlCache.has(key)) return urlCache.get(key);
  try {
    const blob = await tx('readonly', (st) => st.get(key));
    if (!blob) return null;
    const url = URL.createObjectURL(blob);
    urlCache.set(key, url);
    return url;
  } catch { return null; }
}
export async function deletePhoto(key) {
  try { await tx('readwrite', (st) => st.delete(key)); urlCache.delete(key); } catch {}
}

function compressImage(file, max, quality) {
  return new Promise((resolve) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      const scale = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * scale);
      c.height = Math.round(img.height * scale);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      c.toBlob((b) => resolve(b || file), 'image/jpeg', quality);
    };
    img.onerror = () => resolve(file);
    img.src = url;
  });
}

const blobToDataURL = (b) => new Promise((r) => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(b); });

/* ---------------- Sauvegarde / restauration ---------------- */
export async function exportBackup() {
  const photos = {};
  for (const p of state.pharmacies) {
    if (!p.photo) continue;
    try {
      const blob = await tx('readonly', (st) => st.get(p.photo));
      if (blob) photos[p.photo] = await blobToDataURL(blob);
    } catch {}
  }
  const data = { app: 'officine', exportedAt: new Date().toISOString(), state, photos };
  return new Blob([JSON.stringify(data)], { type: 'application/json' });
}

export async function importBackup(file) {
  const data = JSON.parse(await file.text());
  if (data.app !== 'officine' || !data.state) throw new Error('Fichier de sauvegarde non reconnu');
  for (const [key, dataUrl] of Object.entries(data.photos || {})) {
    const blob = await (await fetch(dataUrl)).blob();
    await tx('readwrite', (st) => st.put(blob, key));
  }
  state = { ...defaultState(), ...data.state };
  state.pharmacies = (state.pharmacies || []).map((p) => ({ ...p, hours: normalizeHours(p.hours, DEFAULT_HOURS) }));
  persist();
  listeners.forEach((fn) => fn(state));
}

export function resetAll() {
  localStorage.removeItem(KEY);
  indexedDB.deleteDatabase('officine-media');
  state = defaultState();
}

/* ---------------- Code PIN ---------------- */
export async function hashPin(pin) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`officine:${pin}`));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

if (navigator.storage?.persist) navigator.storage.persist().catch(() => {});
