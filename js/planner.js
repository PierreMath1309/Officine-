/* ==========================================================================
   PLANIFICATEUR DE TOURNÉE
   --------------------------------------------------------------------------
   1. Note chaque officine (missions ouvertes × priorité × valeur, échéances,
      retard de visite, segment A/B/C).
   2. Calcule les temps de trajet réels (OSRM) entre domicile et officines.
   3. Construit plusieurs tournées selon des stratégies différentes
      (rentable, rapide, urgences, relances) par insertion + optimisation 2-opt.
   4. Simule la journée minute par minute : trafic selon l'heure, horaires
      d'ouverture, pause déjeuner, autonomie et recharges du véhicule.
   Les règles se règlent dans config.js (PLANNER, TRAFFIC, PRIORITIES…).
   ========================================================================== */
import { PLANNER, PRIORITIES, SEGMENTS, TRAFFIC } from './config.js';
import { haversineKm, zoneOf, travelMatrix } from './geo.js';
import { visitFrequency } from './store.js';
import { windowsFor, isClosedOn } from './hours.js';

export const toMin = (hhmm) => { const [h, m] = String(hhmm || '0:0').split(':').map(Number); return h * 60 + (m || 0); };
export const fmtTime = (min) => { const m = Math.round(min); return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/* ---------------- Note d'une officine ---------------- */
export function scorePharmacy(p, allMissions, date = new Date()) {
  const open = allMissions.filter((m) => m.pharmacyId === p.id && m.status === 'open');
  let value = 0, deadline = 0, prioMax = 0, missionMin = 0;
  for (const m of open) {
    const w = PRIORITIES.find((x) => x.id === m.priority)?.weight || 1;
    value += (m.value || 0) * w;
    prioMax = Math.max(prioMax, m.priority || 1);
    missionMin += m.durationMin || 0;
    if (m.due) {
      const left = (new Date(m.due + 'T18:00') - date) / 864e5;
      deadline += left <= 0 ? 3 : left <= 3 ? 2 : left <= 7 ? 1 : 0;
    }
  }
  const freq = visitFrequency(p);
  const days = p.lastVisit ? (date - new Date(p.lastVisit)) / 864e5 : freq * 1.5;
  const overdue = clamp(days / freq, 0, 3);
  const seg = SEGMENTS[p.segment || 'B']?.weight || 1;
  const score = (5 + value / 60 + overdue * 12 + deadline * 9 + open.length * 3) * seg;
  const visitMin = clamp(PLANNER.baseVisitMin + (open.length ? missionMin : 10), 20, PLANNER.maxVisitMin);
  return {
    score, visitMin, open, overdue, daysSince: Math.round(days),
    value: open.reduce((s, m) => s + (m.value || 0), 0),
    urgent: deadline > 0 || prioMax >= 3,
  };
}

/* ---------------- Trafic estimé ---------------- */
function trafficFactor(min, weekday, a, b) {
  let f = 1;
  for (const s of TRAFFIC.slots) if (min >= toMin(s.from) && min <= toMin(s.to)) f = Math.max(f, s.factor);
  if (weekday === 5 && min >= 15 * 60) f += TRAFFIC.fridayEveningExtra;
  const mid = { lat: (a.lat + b.lat) / 2, lng: (a.lng + b.lng) / 2 };
  let extra = 0;
  for (const h of TRAFFIC.hotspots) {
    if ([a, b, mid].some((pt) => haversineKm(pt, h) <= h.radiusKm)) extra = Math.max(extra, h.extra);
  }
  return f * (1 + extra * (f > 1 ? 1.4 : 0.6));
}

/* ---------------- Fenêtres d'ouverture ---------------- */
/* Horaires réels du jour (par officine, mis à jour depuis OpenStreetMap ou à la main).
   On exige que l'officine soit ouverte pendant toute la visite si possible,
   et au minimum 25 minutes avant la fermeture. */
function earliestStart(p, t, dur, weekday) {
  for (const [o, c] of windowsFor(p.hours, weekday)) {
    const s = Math.max(t, o);
    if (s + Math.min(dur, 25) <= c) return s;
  }
  return Infinity;
}

/* ---------------- Recharge ---------------- */
function bestCharger(from, to, chargers) {
  if (!chargers?.length) return null;
  const direct = haversineKm(from, to);
  let best = null, bestCost = Infinity;
  for (const c of chargers) {
    if (!c.fast) continue;
    if (haversineKm(from, c) > direct + 15) continue;
    const detour = haversineKm(from, c) + haversineKm(c, to) - direct;
    if (detour < bestCost) { bestCost = detour; best = c; }
  }
  return best;
}
function nearbyCharger(pt, chargers, radiusM) {
  if (!chargers?.length) return null;
  let best = null, bd = Infinity;
  for (const c of chargers) {
    const d = haversineKm(pt, c) * 1000;
    if (d < bd) { bd = d; best = c; }
  }
  return bd <= radiusM ? { ...best, distM: Math.round(bd) } : null;
}

/* ---------------- Simulation d'une journée ---------------- */
function simulate(order, ctx) {
  const { nodes, M, profile, date, info, chargers } = ctx;
  const v = profile.vehicle;
  const weekday = date.getDay();
  const isEV = v.type === 'ev';
  const winter = [10, 11, 0, 1, 2].includes(date.getMonth()) ? 1 + PLANNER.winterConsumptionBoost : 1;
  const cons = (v.consumption || 17) * winter / 100; // kWh/km
  const cap = v.battery || 60;
  const reserve = cap * (v.reserve ?? 15) / 100;
  let energy = cap * (v.socStart ?? 90) / 100;
  const lunchFrom = toMin(PLANNER.lunchWindow[0]), lunchTo = toMin(PLANNER.lunchWindow[1]);

  let t = toMin(profile.dayStart);
  let prev = 0;
  let lunch = false;
  const steps = [];
  const m = { driveMin: 0, driveKm: 0, visitMin: 0, waitMin: 0, chargeMin: 0, chargeKwh: 0, energyKwh: 0, chargeStops: 0, feasible: true };

  const drive = (fromPt, toPt, sec, meters) => {
    const tf = trafficFactor(t, weekday, fromPt, toPt);
    const min = (sec / 60) * tf;
    const km = meters / 1000;
    m.driveMin += min; m.driveKm += km;
    const kwh = km * cons;
    energy -= kwh; m.energyKwh += kwh;
    t += min;
    return { min, km, tf };
  };

  const legs = [...order, 0];
  for (let k = 0; k < legs.length; k++) {
    const idx = legs[k];
    const isHome = idx === 0;

    // Pause déjeuner si on a dépassé 12h15 sans pause
    if (!lunch && t >= toMin('12:15') && t <= lunchTo && !isHome) {
      steps.push({ type: 'lunch', start: t, end: t + PLANNER.lunchMin });
      t += PLANNER.lunchMin; lunch = true;
    }

    const from = nodes[prev], to = nodes[idx];
    let sec = M.durations[prev][idx], meters = M.distances[prev][idx];

    // Autonomie : faut-il recharger avant ce trajet ?
    if (isEV && energy - (meters / 1000) * cons < reserve) {
      const c = bestCharger(from, to, chargers);
      const cpt = c || from;
      const d1 = haversineKm(from, cpt) * PLANNER.roadFactor;
      const leg1 = drive(from, cpt, (d1 / PLANNER.fallbackSpeedKmh) * 3600 + (c ? 120 : 600), d1 * 1000);
      const target = cap * PLANNER.chargeTargetPct / 100;
      const kwh = Math.max(0, target - energy);
      const power = Math.max(20, Math.min(v.dc || 100, c?.kw || 100) * 0.72);
      const cmin = (kwh / power) * 60 + 6;
      steps.push({
        type: 'charge', charger: c, lat: cpt.lat, lng: cpt.lng, arrive: t, start: t, end: t + cmin, driveMin: leg1.min, driveKm: leg1.km,
        kwh, socArrive: Math.round((energy / cap) * 100), socLeave: PLANNER.chargeTargetPct,
      });
      t += cmin; energy = target; m.chargeMin += cmin; m.chargeKwh += kwh; m.chargeStops++;
      const d2 = haversineKm(cpt, to) * PLANNER.roadFactor;
      sec = (d2 / PLANNER.fallbackSpeedKmh) * 3600 + 60; meters = d2 * 1000;
    }

    const leg = drive(from, to, sec, meters);

    if (isHome) {
      steps.push({ type: 'home', arrive: t, driveMin: leg.min, driveKm: leg.km, traffic: leg.tf, socArrive: Math.round((energy / cap) * 100) });
      break;
    }

    t += PLANNER.parkingMin;
    const p = to.p, inf = info[idx];
    const start = earliestStart(p, t, inf.visitMin, weekday);
    if (start === Infinity) { m.feasible = false; return { steps, m, end: Infinity }; }
    let wait = start - t;
    if (!lunch && wait >= 25 && t >= lunchFrom - 15 && t <= lunchTo) { lunch = true; steps.push({ type: 'lunch', start: t, end: start, merged: true }); wait = 0; }
    m.waitMin += wait;
    const socArrive = Math.round((energy / cap) * 100);
    let acNote = null;
    if (isEV) {
      const near = nearbyCharger(p, chargers, PLANNER.chargeDuringVisitRadiusM);
      if (near && inf.visitMin >= 20 && energy < cap * 0.75) {
        const add = Math.min(PLANNER.acPowerKw * (inf.visitMin / 60) * 0.9, cap * 0.8 - energy);
        if (add > 1) { energy += add; m.chargeKwh += add; acNote = { ...near, kwh: add }; }
      }
    }
    steps.push({
      type: 'visit', pharmacyId: p.id, lat: p.lat, lng: p.lng, arrive: t - PLANNER.parkingMin, start, end: start + inf.visitMin,
      wait, driveMin: leg.min, driveKm: leg.km, traffic: leg.tf, visitMin: inf.visitMin,
      missions: inf.open.map((x) => x.id), socArrive, ac: acNote, urgent: inf.urgent,
    });
    m.visitMin += inf.visitMin;
    t = start + inf.visitMin;
    prev = idx;
  }

  m.end = t;
  m.socEnd = Math.round((energy / cap) * 100);
  m.minSoc = Math.min(...steps.filter((s) => s.socArrive != null).map((s) => s.socArrive), m.socEnd);
  if (isEV && energy < reserve * 0.6) m.feasible = false;
  if (t > toMin(profile.dayEnd) + PLANNER.overtimeToleranceMin) m.feasible = false;
  return { steps, m, end: t };
}

/* ---------------- Construction par insertion ---------------- */
function construct(ctx, weightFn, { forced = [], stopAt = PLANNER.maxStops } = {}) {
  let order = [];
  let cur = simulate(order, ctx);
  const used = new Set();

  const tryInsert = (idx) => {
    let best = null;
    for (let pos = 0; pos <= order.length; pos++) {
      const trial = [...order.slice(0, pos), idx, ...order.slice(pos)];
      const r = simulate(trial, ctx);
      if (!r.m.feasible) continue;
      const delta = Math.max(5, r.end - cur.end);
      if (!best || delta < best.delta) best = { trial, r, delta };
    }
    return best;
  };

  for (const idx of forced) {
    if (order.length >= stopAt) break;
    const b = tryInsert(idx);
    if (b) { order = b.trial; cur = b.r; used.add(idx); }
  }

  while (order.length < stopAt) {
    let best = null;
    for (let idx = 1; idx < ctx.nodes.length; idx++) {
      if (used.has(idx)) continue;
      const b = tryInsert(idx);
      if (!b) continue;
      const ratio = weightFn(ctx.info[idx]) / b.delta;
      if (!best || ratio > best.ratio) best = { ...b, idx, ratio };
    }
    if (!best) break;
    order = best.trial; cur = best.r; used.add(best.idx);
  }
  return twoOpt(order, ctx);
}

function twoOpt(order, ctx) {
  let best = order, bestEnd = simulate(order, ctx).end;
  let improved = true, guard = 0;
  while (improved && guard++ < 30) {
    improved = false;
    for (let i = 0; i < best.length - 1; i++) {
      for (let j = i + 1; j < best.length; j++) {
        const trial = [...best.slice(0, i), ...best.slice(i, j + 1).reverse(), ...best.slice(j + 1)];
        const r = simulate(trial, ctx);
        if (r.m.feasible && r.end < bestEnd - 0.5) { best = trial; bestEnd = r.end; improved = true; }
      }
    }
  }
  return best;
}

/* ---------------- Point d'entrée ---------------- */
const STRATEGIES = [
  { id: 'rentable', title: 'La plus rentable', subtitle: 'Maximise le potentiel par heure de travail', icon: 'chart',
    weight: (i) => i.score },
  { id: 'rapide', title: 'La plus fluide', subtitle: 'Moins de route, retour plus tôt', icon: 'bolt',
    weight: (i) => Math.pow(i.score, 0.25), opts: () => ({ stopAt: PLANNER.minStops }) },
  { id: 'urgences', title: 'Urgences d\'abord', subtitle: 'Échéances et missions prioritaires', icon: 'flag',
    weight: (i) => Math.pow(i.score, 1.3) * (i.urgent ? 3 : 1),
    opts: (ctx) => ({ forced: ctx.info.map((x, k) => (x?.urgent ? k : -1)).filter((k) => k > 0).sort((a, b) => ctx.info[b].score - ctx.info[a].score) }) },
  { id: 'relances', title: 'Relances', subtitle: 'Officines pas vues depuis longtemps', icon: 'clock',
    weight: (i) => 1 + i.overdue * 10 },
];

/**
 * Construit les tournées proposées.
 * @returns {Promise<{options:Array, candidates:number, source:string}>}
 */
export async function planDay({ state, zoneIds, date = new Date(), chargers = [], onProgress = () => {} }) {
  const { profile } = state;
  if (!profile.home) throw new Error('Indique ton domicile dans Réglages.');
  const weekday = date.getDay();
  onProgress('Sélection des officines…');

  let pool = state.pharmacies
    .filter((p) => p.lat != null && zoneIds.includes(zoneOf(p)))
    .filter((p) => !isClosedOn(p.hours, weekday))
    .map((p) => ({ p, ...scorePharmacy(p, state.missions, date) }))
    .filter((x) => x.urgent || x.daysSince >= 5); // pas deux fois la même semaine
  if (pool.length === 0) throw new Error('Aucune officine disponible dans cette zone. Ajoute des officines ou choisis une autre zone.');
  pool.sort((a, b) => b.score - a.score);
  pool = pool.slice(0, 55);

  const nodes = [{ lat: profile.home.lat, lng: profile.home.lng, home: true }, ...pool.map((x) => ({ lat: x.p.lat, lng: x.p.lng, p: x.p }))];
  onProgress('Calcul des temps de trajet…');
  const M = await travelMatrix(nodes);
  const ctx = { nodes, M, profile, date, info: [null, ...pool], chargers };

  onProgress('Optimisation des tournées…');
  await new Promise((r) => setTimeout(r, 30));
  const options = [];
  const seen = new Set();
  for (const s of STRATEGIES) {
    const order = construct(ctx, s.weight, s.opts ? s.opts(ctx) : {});
    if (!order.length) continue;
    const sig = [...order].sort((a, b) => a - b).join(',');
    if (seen.has(sig)) continue;
    seen.add(sig);
    const sim = simulate(order, ctx);
    const potential = order.reduce((sum, i) => sum + ctx.info[i].value, 0);
    const score = order.reduce((sum, i) => sum + ctx.info[i].score, 0);
    const hours = (sim.end - toMin(profile.dayStart)) / 60;
    options.push({
      id: s.id, title: s.title, subtitle: s.subtitle, icon: s.icon,
      steps: sim.steps, metrics: { ...sim.m, potential, score, perHour: score / Math.max(hours, 1), stops: order.length, start: toMin(profile.dayStart), cost: costOf(sim.m, profile) },
      points: [nodes[0], ...sim.steps.filter((x) => x.lat != null).map((x) => ({ lat: x.lat, lng: x.lng })), nodes[0]],
    });
    if (options.length >= 3) break;
  }
  if (options.length) {
    const best = options.reduce((a, b) => (b.metrics.perHour > a.metrics.perHour ? b : a));
    best.recommended = true;
  }
  return { options, candidates: pool.length, source: M.source, zoneIds, date: date.toISOString() };
}

function costOf(m, profile) {
  const v = profile.vehicle;
  if (v.type === 'ice') return (m.driveKm * PLANNER.fuelConsumption / 100) * PLANNER.fuelPriceL;
  if (v.type === 'phev') {
    const elecKm = Math.min(m.driveKm, ((v.battery || 15) / (v.consumption || 18)) * 100);
    return elecKm * (v.consumption || 18) / 100 * PLANNER.priceHomeKwh + (m.driveKm - elecKm) * PLANNER.fuelConsumption / 100 * PLANNER.fuelPriceL;
  }
  const publicKwh = m.chargeKwh;
  const homeKwh = Math.max(0, m.energyKwh - publicKwh);
  return publicKwh * PLANNER.pricePublicKwh + homeKwh * PLANNER.priceHomeKwh;
}
