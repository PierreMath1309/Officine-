/* ==========================================================================
   HORAIRES D'OUVERTURE
   Format stocké sur chaque officine :
   hours = {
     week: { 1: [['09:00','12:30'], ['13:30','18:30']], …, 6: [['09:00','12:00']], 0: [] },
     source: 'osm' | 'manuel' | 'defaut',
     checkedAt: '2026-12-01T…'   // dernière vérification / mise à jour
   }
   Jours : 0 = dimanche, 1 = lundi … 6 = samedi. Un jour vide = fermé.
   ========================================================================== */

export const DAY_SHORT = ['Di', 'Lu', 'Ma', 'Me', 'Je', 'Ve', 'Sa'];
export const DAY_LONG = ['Dimanche', 'Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi'];
export const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0];

/** Horaires par défaut d'une officine belge (modifiable dans config.js → DEFAULT_HOURS). */
export function defaultWeek(def) {
  const week = {};
  for (let d = 0; d < 7; d++) {
    if ((def.closedDays || []).includes(d)) week[d] = [];
    else if (d === 6) week[d] = [[def.open, '12:30']];
    else week[d] = def.lunchStart ? [[def.open, def.lunchStart], [def.lunchEnd, def.close]] : [[def.open, def.close]];
  }
  return week;
}

/** Convertit l'ancien format (open/close/lunch/closedDays) vers le format semaine. */
export function normalizeHours(h, def) {
  if (h && h.week) return h;
  const base = { ...def, ...(h || {}) };
  return { week: defaultWeek(base), source: h ? 'manuel' : 'defaut', checkedAt: null };
}

/* ---------------- Lecture du format OpenStreetMap ----------------
   Exemples gérés : "Mo-Fr 08:30-12:00,13:30-18:00; Sa 09:00-12:00; Su off",
   "Mo-Sa 09:00-18:30", "Mo,Tu,Th 09:00-18:00", "24/7".                       */
const OSM_DAYS = { Su: 0, Mo: 1, Tu: 2, We: 3, Th: 4, Fr: 5, Sa: 6 };

export function parseOsmHours(str) {
  if (!str || typeof str !== 'string') return null;
  const s = str.trim();
  if (s === '24/7') { const w = {}; for (let d = 0; d < 7; d++) w[d] = [['00:00', '23:59']]; return w; }
  const week = { 0: [], 1: [], 2: [], 3: [], 4: [], 5: [], 6: [] };
  let understood = false;
  for (const rule of s.split(';').map((r) => r.trim()).filter(Boolean)) {
    if (/^PH\b/.test(rule) || /\b(SH|week|[A-Z][a-z]{2} \d)/.test(rule)) continue; // jours fériés, vacances : ignorés
    const m = rule.match(/^((?:(?:Mo|Tu|We|Th|Fr|Sa|Su)(?:\s*-\s*(?:Mo|Tu|We|Th|Fr|Sa|Su))?\s*,?\s*)+)?\s*(.*)$/);
    if (!m) continue;
    const daySpec = (m[1] || '').trim();
    const timeSpec = (m[2] || '').trim();
    let days = [];
    if (!daySpec) days = [0, 1, 2, 3, 4, 5, 6];
    else {
      for (const part of daySpec.split(',').map((x) => x.trim()).filter(Boolean)) {
        const [a, b] = part.split('-').map((x) => OSM_DAYS[x.trim()]);
        if (a == null) continue;
        if (b == null) days.push(a);
        else for (let d = a; ; d = (d + 1) % 7) { days.push(d); if (d === b) break; }
      }
    }
    if (/^(off|closed)$/i.test(timeSpec)) { days.forEach((d) => { week[d] = []; }); understood = true; continue; }
    const ranges = [...timeSpec.matchAll(/(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})/g)]
      .map((r) => [`${r[1].padStart(2, '0')}:${r[2]}`, `${r[3].padStart(2, '0')}:${r[4]}`]);
    if (!ranges.length) continue;
    days.forEach((d) => { week[d] = ranges; });
    understood = true;
  }
  return understood ? week : null;
}

/** Plages d'ouverture d'un jour donné (minutes). */
export function windowsFor(hours, weekday) {
  const toMin = (t) => { const [h, m] = String(t).split(':').map(Number); return h * 60 + (m || 0); };
  return (hours?.week?.[weekday] || []).map(([a, b]) => [toMin(a), toMin(b)]).filter(([a, b]) => b > a);
}

export const isClosedOn = (hours, weekday) => windowsFor(hours, weekday).length === 0;

/** Texte court : "09:00–12:30 · 13:30–18:30" ou "Fermé". */
export function dayLabel(hours, weekday) {
  const w = hours?.week?.[weekday] || [];
  return w.length ? w.map(([a, b]) => `${a}–${b}`).join(' · ') : 'Fermé';
}

/** Statut en direct : ouvert / ferme bientôt / fermé. */
export function liveStatus(hours, date = new Date()) {
  const t = date.getHours() * 60 + date.getMinutes();
  const w = windowsFor(hours, date.getDay());
  const cur = w.find(([a, b]) => t >= a && t < b);
  if (cur) return cur[1] - t <= 30 ? { kind: 'soon', label: 'Ferme bientôt' } : { kind: 'open', label: 'Ouvert' };
  const next = w.find(([a]) => a > t);
  if (next) return { kind: 'closed', label: `Ouvre à ${String(Math.floor(next[0] / 60)).padStart(2, '0')}:${String(next[0] % 60).padStart(2, '0')}` };
  return { kind: 'closed', label: 'Fermé' };
}

/** Faut-il revérifier ces horaires ? (plus de N jours) */
export const needsCheck = (hours, days = 90) => !hours?.checkedAt || (Date.now() - new Date(hours.checkedAt)) / 864e5 > days;
