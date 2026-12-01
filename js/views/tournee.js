/* Écran principal : zone du jour, calcul des tournées, déroulé de la journée. */
import { ZONES, MISSION_TYPES, PLANNER } from '../config.js';
import { getState, update, getPharmacy, missionsOf, recordVisit, getChargers, setChargers } from '../store.js';
import { planDay, fmtTime, toMin } from '../planner.js';
import { zoneOf, zoneById, fetchOsmChargers } from '../geo.js';
import { icon, esc, $, $$, fmtEuro, fmtKm, fmtDur, thumb, hydratePhotos, sheet, toast, haptic } from '../ui.js';
import { askCharge } from './charge.js';
import { aiSheet } from './assistant.js';
import { PROMPTS } from '../ai.js';

let chargersFailed = false; // évite de relancer une recherche de bornes qui a échoué
const dayKey = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/* ---------------- Liens de navigation ---------------- */
export function navUrl(pt, app = getState().profile.navApp) {
  const ll = `${pt.lat},${pt.lng}`;
  if (app === 'google') return `https://www.google.com/maps/dir/?api=1&destination=${ll}&travelmode=driving`;
  if (app === 'apple') return `https://maps.apple.com/?daddr=${ll}&dirflg=d`;
  return `https://waze.com/ul?ll=${ll}&navigate=yes`;
}
function fullRouteUrl(option, home) {
  const pts = option.steps.filter((s) => s.lat != null).map((s) => `${s.lat},${s.lng}`);
  const wp = pts.slice(0, 9).join('|');
  return `https://www.google.com/maps/dir/?api=1&origin=${home.lat},${home.lng}&destination=${home.lat},${home.lng}&travelmode=driving&waypoints=${encodeURIComponent(wp)}`;
}

function nextWorkday(d) {
  const n = new Date(d); n.setDate(n.getDate() + 1);
  while (n.getDay() === 0 || n.getDay() === 6) n.setDate(n.getDate() + 1);
  return n;
}

const soc = (pct) => (pct == null ? '' : `<span class="soc ${pct < 20 ? 'crit' : pct < 35 ? 'low' : ''}"><span class="soc-bar"><i style="width:${Math.max(4, Math.min(100, pct))}%"></i></span>${pct} %</span>`);

export function render(root, { go }) {
  const s = getState();
  const now = new Date();
  let target = now.getDay() === 0 || now.getDay() === 6 || now.getHours() >= 17 ? nextWorkday(now) : now;
  let zones = [s.schedule[target.getDay()] || ZONES[0].id];
  if (s.plan && s.plan.day === dayKey(target)) zones = s.plan.zoneIds;

  function paint() {
    const st = getState();
    const isToday = dayKey(target) === dayKey(now);
    const plan = st.plan && st.plan.day === dayKey(target) ? st.plan : null;
    const inZone = st.pharmacies.filter((p) => zones.includes(zoneOf(p)));
    const openM = st.missions.filter((m) => m.status === 'open' && inZone.some((p) => p.id === m.pharmacyId));
    const urgentM = openM.filter((m) => m.priority === 3 || (m.due && new Date(m.due) - now < 7 * 864e5));
    const z0 = zoneById(zones[0]);
    const dateLabel = target.toLocaleDateString('fr-BE', { weekday: 'long', day: 'numeric', month: 'long' });
    const hour = now.getHours();
    const hello = hour < 12 ? 'Bonjour' : hour < 18 ? 'Bel après-midi' : 'Bonsoir';

    root.innerHTML = `
      <div class="view">
        <header class="page-head">
          <div>
            <div class="eyebrow">${esc(dateLabel)}</div>
            <h1 class="page-title">${hello}, <em>${esc(st.profile.firstName || '')}</em></h1>
          </div>
        </header>

        <div class="quick-row">
          ${st.profile.work ? `<a class="quick-pill" href="${navUrl(st.profile.work)}" target="_blank" rel="noopener">${icon('briefcase')}<span><b>Boulot</b><small>Zaventem</small></span></a>` : ''}
          ${st.profile.vehicle.type !== 'ice' ? `<button class="quick-pill" data-charge>${icon('battery')}<span><b>${st.profile.vehicle.socStart} %</b><small>Charge</small></span></button>` : ''}
          <button class="quick-pill" data-ai-day>${icon('sparkle')}<span><b>Brief</b><small>de la journée</small></span></button>
        </div>

        <section class="card-hero">
          <div class="row between">
            <span class="eyebrow">${isToday ? 'Aujourd\'hui' : 'Prochaine tournée'}</span>
            <div class="seg" style="background:rgba(255,255,255,.1);width:170px" data-day>
              <button class="${isToday ? 'active' : ''}" data-d="today" style="${isToday ? '' : 'color:#E6F3DA'}">Auj.</button>
              <button class="${!isToday ? 'active' : ''}" data-d="next" style="${!isToday ? '' : 'color:#E6F3DA'}">Suivant</button>
            </div>
          </div>
          <h2>${zones.length > 1 ? zones.map((z) => esc(zoneById(z).short)).join(' + ') : esc(z0.name)}</h2>
          <p class="muted small" style="margin-top:4px">${esc(zones.length > 1 ? 'Zones combinées' : z0.hint)}</p>
          <div class="stats" style="margin-top:16px">
            <div><b>${inZone.length}</b><span>officines</span></div>
            <div><b>${openM.length}</b><span>missions</span></div>
            <div><b>${urgentM.length}</b><span>urgentes</span></div>
          </div>
          <button class="btn gold block" style="margin-top:16px" data-plan>${icon('sparkle')}${plan ? 'Recalculer' : 'Calculer mes tournées'}</button>
        </section>

        <div class="section-title"><h3>Zones</h3><span class="small muted">touche pour combiner</span></div>
        <div class="chips" data-zones>
          ${ZONES.map((z, i) => `<button class="chip ${zones.includes(z.id) ? 'active' : ''}" data-z="${z.id}"><span class="dot" style="background:${z.color}"></span>${i + 1} · ${esc(z.short)}</button>`).join('')}
        </div>

        <div data-result>${plan ? planHtml(plan, st, isToday) : emptyHtml(st)}</div>
      </div>`;

    hydratePhotos(root);
    if (plan) drawChart(plan);

    $('[data-charge]', root)?.addEventListener('click', () => askCharge({ force: true, after: () => { if (getState().plan?.day === dayKey(target)) runPlan(); else paint(); } }));
    $('[data-ai-day]', root).onclick = () => aiSheet({ title: 'Brief de la journée', prompt: PROMPTS.day() });
    $('[data-day]', root).onclick = (e) => {
      const b = e.target.closest('[data-d]'); if (!b) return;
      target = b.dataset.d === 'today' ? now : nextWorkday(now);
      const p = getState().plan;
      zones = p && p.day === dayKey(target) ? p.zoneIds : [getState().schedule[target.getDay()] || ZONES[0].id];
      paint();
    };
    $('[data-zones]', root).onclick = (e) => {
      const b = e.target.closest('[data-z]'); if (!b) return;
      haptic();
      const id = b.dataset.z;
      if (zones.includes(id)) { if (zones.length > 1) zones = zones.filter((z) => z !== id); }
      else zones = [...zones, id];
      paint();
    };
    $('[data-plan]', root).onclick = runPlan;
    bindPlan(root, paint, go);
  }

  async function runPlan() {
    const res = $('[data-result]', root);
    res.innerHTML = `<div class="loader"><div class="spinner"></div><span data-msg>Préparation…</span></div>`;
    res.scrollIntoView({ behavior: 'smooth', block: 'center' });
    const msg = (t) => { const m = $('[data-msg]', root); if (m) m.textContent = t; };
    const st = getState();
    let chargers = [];
    if (st.profile.vehicle.type === 'ev') {
      const cache = getChargers();
      if (cache && Date.now() - cache.at < 30 * 864e5) chargers = cache.list;
      else {
        msg('Recherche des bornes de recharge…');
        try {
          if (chargersFailed) throw new Error();
          chargers = await Promise.race([fetchOsmChargers(), new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 16000))]);
          setChargers(chargers);
        } catch { chargersFailed = true; chargers = cache?.list || []; }
      }
    }
    const d = new Date(target); d.setHours(0, 0, 0, 0);
    try {
      const out = await planDay({ state: st, zoneIds: zones, date: d, chargers, onProgress: msg });
      if (!out.options.length) throw new Error('Aucune tournée possible avec ces horaires. Élargis la zone ou la plage horaire.');
      update((x) => {
        x.plan = { day: dayKey(target), zoneIds: zones, options: out.options, chosen: (out.options.find((o) => o.recommended) || out.options[0]).id, visited: {}, source: out.source, candidates: out.candidates, at: Date.now(), soc: st.profile.vehicle.socStart };
      });
      haptic();
      paint();
      setTimeout(() => $('.options', root)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 80);
    } catch (e) {
      res.innerHTML = `<div class="card empty">${icon('route')}<h3>Pas de tournée</h3><p>${esc(e.message)}</p></div>`;
    }
  }

  paint();
  // La charge a changé depuis le calcul (saisie du matin) : on recalcule la tournée du jour.
  const pl = getState().plan;
  if (pl && pl.day === dayKey(target) && dayKey(target) === dayKey(now) && pl.soc != null && pl.soc !== getState().profile.vehicle.socStart && getState().profile.vehicle.type !== 'ice') {
    toast('Charge mise à jour — recalcul de la tournée');
    runPlan();
  }
}

function emptyHtml(st) {
  if (!st.pharmacies.length) {
    return `<div class="card empty" style="margin-top:18px">${icon('store')}<h3>Ton répertoire est vide</h3>
      <p>Importe les pharmacies de ton secteur ou ajoute-les à la main.</p>
      <a class="btn soft" style="margin-top:16px" href="#/officines">Ouvrir le répertoire</a></div>`;
  }
  return `<div class="card empty" style="margin-top:18px">${icon('sparkle')}<h3>Prêt quand tu l'es</h3>
    <p>Officine compare plusieurs tournées et te recommande la plus rentable.</p></div>`;
}

/* ---------------- Rendu d'une tournée ---------------- */
function planHtml(plan, st, isToday) {
  const opt = plan.options.find((o) => o.id === plan.chosen) || plan.options[0];
  const isEV = st.profile.vehicle.type === 'ev';
  const visits = opt.steps.filter((x) => x.type === 'visit');
  const done = visits.filter((v) => plan.visited?.[v.pharmacyId]).length;
  let n = 0;

  const optCards = plan.options.map((o) => `
    <button class="opt ${o.id === opt.id ? 'active' : ''}" data-opt="${o.id}">
      <div class="opt-head">
        <span class="row-icon">${icon(o.icon)}</span>
        <div class="grow"><h4>${esc(o.title)}</h4><div class="small muted">${esc(o.subtitle)}</div></div>
      </div>
      <div class="metrics">
        <div><b>${o.metrics.stops}</b><span>visites</span></div>
        <div><b>${fmtTime(o.metrics.end)}</b><span>retour</span></div>
        <div><b>${fmtKm(o.metrics.driveKm)}</b><span>route</span></div>
        <div><b>${fmtDur(o.metrics.driveMin)}</b><span>conduite</span></div>
      </div>
      <div class="opt-foot">
        ${o.recommended ? `<span class="badge gold">${icon('star')}Recommandée</span>` : ''}
        ${o.metrics.potential ? `<span class="badge">${fmtEuro(o.metrics.potential)} potentiel</span>` : ''}
        ${isEV ? (o.metrics.chargeStops ? `<span class="badge amber">${icon('bolt')}${o.metrics.chargeStops} recharge</span>` : `<span class="badge">${icon('bolt')}Sans recharge</span>`) : ''}
        <span class="badge ghost">${fmtEuro(o.metrics.cost)} ${isEV ? 'énergie' : 'carburant'}</span>
      </div>
    </button>`).join('');

  const items = [];
  items.push(`
    <div class="tl-item"><div class="tl-time">${fmtTime(opt.metrics.start)}</div><div class="tl-rail"><span class="tl-node">${icon('home')}</span></div>
      <div class="tl-body"><div class="tl-card soft row between"><div><b>Départ</b><div class="small muted ellipsis">${esc(st.profile.home?.label || 'Domicile')}</div></div>${isEV ? soc(st.profile.vehicle.socStart) : ''}</div></div></div>`);

  for (const step of opt.steps) {
    if (step.type === 'visit') {
      n++;
      const p = getPharmacy(step.pharmacyId);
      if (!p) continue;
      const ms = missionsOf(p.id);
      const visited = plan.visited?.[p.id];
      items.push(`
        <div class="tl-item">
          <div class="tl-time">${fmtTime(step.start)}<small>${fmtDur(step.visitMin)}</small></div>
          <div class="tl-rail"><span class="tl-node num ${visited ? 'done' : ''}">${visited ? icon('check') : n}</span></div>
          <div class="tl-body">
            <div class="tl-leg">${icon('car')}${fmtDur(step.driveMin)} · ${fmtKm(step.driveKm)}${step.traffic > 1.12 ? ` · <span style="color:var(--amber)">trafic dense</span>` : ''}${step.wait > 2 ? ` · attente ${fmtDur(step.wait)}` : ''}</div>
            <div class="tl-card ${visited ? 'visited' : ''}">
              <div class="row">
                ${thumb(p, 'sm')}
                <div class="grow"><b class="clamp2" style="line-height:1.25">${esc(p.name)}</b><span class="small muted">${esc(p.city || p.address)}</span></div>
                ${isEV ? soc(step.socArrive) : ''}
              </div>
              ${ms.slice(0, 3).map((m) => `<div class="mission-line">${icon(MISSION_TYPES.find((t) => t.id === m.type)?.icon || 'check')}<span class="grow">${esc(m.title)}</span>${m.priority === 3 ? '<span class="badge danger">urgent</span>' : ''}</div>`).join('')}
              ${!ms.length ? `<div class="mission-line">${icon('chat')}<span>Visite relationnelle — ${p.lastVisit ? 'dernière visite ' + new Date(p.lastVisit).toLocaleDateString('fr-BE', { day: 'numeric', month: 'short' }) : 'première visite'}</span></div>` : ''}
              ${step.ac ? `<div class="mission-line" style="color:#7A5F22">${icon('bolt')}<span>Borne à ${step.ac.distM} m : branche-toi pendant la visite (+${Math.round(step.ac.kwh)} kWh)</span></div>` : ''}
              <div class="row" style="margin-top:12px;gap:8px">
                <a class="btn soft sm grow" href="${navUrl(p)}" target="_blank" rel="noopener">${icon('nav')}Y aller</a>
                <button class="btn ghost sm" data-open="${p.id}">Fiche</button>
                ${isToday && !visited ? `<button class="btn primary sm" data-visit="${p.id}">${icon('check')}</button>` : ''}
              </div>
            </div>
          </div>
        </div>`);
    } else if (step.type === 'charge') {
      const c = step.charger;
      items.push(`
        <div class="tl-item"><div class="tl-time">${fmtTime(step.start)}<small>${fmtDur(step.end - step.start)}</small></div>
          <div class="tl-rail"><span class="tl-node charge">${icon('bolt')}</span></div>
          <div class="tl-body"><div class="tl-card charge">
            <div class="row"><span class="row-icon" style="background:var(--gold-soft);color:#8A6A28">${icon('bolt')}</span>
              <div class="grow"><b>Recharge rapide</b><div class="small muted ellipsis">${esc(c ? `${c.name}${c.operator && c.operator !== c.name ? ' · ' + c.operator : ''}` : 'Borne rapide à proximité')}</div></div>
              <span class="soc">${step.socArrive}% → ${step.socLeave}%</span></div>
            ${c ? `<a class="btn ghost sm" style="margin-top:10px;width:100%" href="${navUrl(c)}" target="_blank" rel="noopener">${icon('nav')}Naviguer vers la borne</a>` : '<p class="small muted" style="margin-top:8px">Données de bornes indisponibles — cherche une borne rapide sur ton trajet.</p>'}
          </div></div></div>`);
    } else if (step.type === 'lunch') {
      items.push(`
        <div class="tl-item"><div class="tl-time">${fmtTime(step.start)}<small>${fmtDur(step.end - step.start)}</small></div>
          <div class="tl-rail"><span class="tl-node lunch">${icon('cup')}</span></div>
          <div class="tl-body"><div class="tl-card soft"><b>Pause déjeuner</b>${step.merged ? '<div class="small muted">Pendant la fermeture de midi</div>' : ''}</div></div></div>`);
    } else if (step.type === 'home') {
      items.push(`
        <div class="tl-item"><div class="tl-time">${fmtTime(step.arrive)}</div><div class="tl-rail"><span class="tl-node">${icon('flag')}</span></div>
          <div class="tl-body"><div class="tl-leg">${icon('car')}${fmtDur(step.driveMin)} · ${fmtKm(step.driveKm)}</div>
          <div class="tl-card soft row between"><div><b>Retour</b><div class="small muted">${isEV && st.profile.vehicle.homeCharging ? 'Recharge à la maison ce soir' : 'Fin de journée'}</div></div>${isEV ? soc(step.socArrive) : ''}</div></div></div>`);
    }
  }

  return `
    <div class="section-title"><h3>${plan.options.length} tournées proposées</h3><span class="small muted">${plan.source === 'routier' ? 'temps routiers réels' : 'temps estimés (hors-ligne)'}</span></div>
    <div class="options">${optCards}</div>
    ${Math.max(...plan.options.map((o) => o.metrics.stops)) < PLANNER.minStops ? `<div class="notice amber" style="margin-bottom:12px">${icon('layers')}<span>Moins de ${PLANNER.minStops} visites possibles dans cette zone aujourd'hui (${plan.candidates} officine${plan.candidates > 1 ? 's' : ''} disponible${plan.candidates > 1 ? 's' : ''}). Ajoute une zone voisine avec les puces ci-dessus pour remplir ta journée.</span></div>` : ''}

    <div class="card" style="margin-top:6px">
      <div class="row between">
        <div><div class="eyebrow">${esc(opt.title)}</div><div class="serif" style="font-size:24px;margin-top:2px">${opt.metrics.stops} visite${opt.metrics.stops > 1 ? 's' : ''} · retour ${fmtTime(opt.metrics.end)}</div></div>
      </div>
      <div class="stats" style="margin-top:14px">
        <div><b>${fmtDur(opt.metrics.visitMin)}</b><span>en officine</span></div>
        <div><b>${fmtDur(opt.metrics.driveMin)}</b><span>au volant</span></div>
        <div><b>${isEV ? `${opt.metrics.socEnd} %` : fmtEuro(opt.metrics.cost)}</b><span>${isEV ? 'batterie au retour' : 'carburant'}</span></div>
      </div>
      ${isEV ? '<svg class="energy-chart" data-chart style="margin-top:12px"></svg><div class="row between tiny muted"><span>Départ</span><span>Niveau de batterie au fil de la journée</span><span>Retour</span></div>' : ''}
      ${isToday ? `<div class="small muted" style="margin-top:12px">${done}/${visits.length} visites validées</div><div class="bar" style="margin-top:6px"><i style="width:${(done / Math.max(1, visits.length)) * 100}%"></i></div>` : ''}
      <div class="row" style="margin-top:14px;gap:8px">
        <a class="btn primary grow" href="${fullRouteUrl(opt, st.profile.home)}" target="_blank" rel="noopener">${icon('nav')}Itinéraire complet</a>
        <a class="btn soft" href="#/carte">${icon('map')}</a>
      </div>
      ${opt.steps.filter((x) => x.lat != null).length > 9 ? '<p class="tiny muted" style="margin-top:8px">Google Maps limite à 9 étapes : utilise « Y aller » pour les suivantes.</p>' : ''}
    </div>

    <div class="section-title"><h3>Déroulé</h3><span class="small muted">${fmtTime(opt.metrics.start)} → ${fmtTime(opt.metrics.end)}</span></div>
    <div class="timeline">${items.join('')}</div>`;
}

function drawChart(plan) {
  const svg = document.querySelector('[data-chart]');
  if (!svg) return;
  const st = getState();
  const opt = plan.options.find((o) => o.id === plan.chosen) || plan.options[0];
  const pts = [{ t: opt.metrics.start, v: st.profile.vehicle.socStart }];
  for (const s of opt.steps) {
    if (s.type === 'visit' || s.type === 'home') pts.push({ t: s.arrive, v: s.socArrive });
    if (s.type === 'charge') { pts.push({ t: s.start, v: s.socArrive }); pts.push({ t: s.end, v: s.socLeave }); }
  }
  const W = svg.clientWidth || 320, H = 90, pad = 6;
  const t0 = pts[0].t, t1 = pts[pts.length - 1].t || t0 + 1;
  const x = (t) => pad + ((t - t0) / Math.max(1, t1 - t0)) * (W - pad * 2);
  const y = (v) => pad + (1 - v / 100) * (H - pad * 2);
  const line = pts.map((p, i) => `${i ? 'L' : 'M'}${x(p.t).toFixed(1)},${y(p.v).toFixed(1)}`).join(' ');
  const area = `${line} L${x(t1).toFixed(1)},${H - pad} L${x(t0).toFixed(1)},${H - pad} Z`;
  const r = st.profile.vehicle.reserve;
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  svg.innerHTML = `
    <defs><linearGradient id="eg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#6DB33F" stop-opacity=".28"/><stop offset="1" stop-color="#6DB33F" stop-opacity="0"/></linearGradient></defs>
    <line x1="${pad}" x2="${W - pad}" y1="${y(r)}" y2="${y(r)}" stroke="#C98A22" stroke-dasharray="3 4" stroke-width="1"/>
    <text x="${W - pad}" y="${y(r) - 4}" text-anchor="end" font-size="9" fill="#C98A22">réserve ${r}%</text>
    <path d="${area}" fill="url(#eg)"/>
    <path d="${line}" fill="none" stroke="#3F8F33" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>
    ${pts.map((p) => `<circle cx="${x(p.t).toFixed(1)}" cy="${y(p.v).toFixed(1)}" r="2.6" fill="#fff" stroke="#3F8F33" stroke-width="1.5"/>`).join('')}`;
}

function bindPlan(root, paint, go) {
  $$('[data-opt]', root).forEach((b) => b.addEventListener('click', () => {
    haptic();
    update((s) => { s.plan.chosen = b.dataset.opt; });
    const y = window.scrollY;
    paint();
    window.scrollTo(0, y);
  }));
  $$('[data-open]', root).forEach((b) => b.addEventListener('click', () => go(`officine/${b.dataset.open}`)));
  $$('[data-visit]', root).forEach((b) => b.addEventListener('click', () => visitSheet(b.dataset.visit, () => {
    const y = window.scrollY; paint(); window.scrollTo(0, y);
  })));
}

/* ---------------- Valider une visite ---------------- */
export function visitSheet(pharmacyId, after) {
  const p = getPharmacy(pharmacyId);
  const ms = missionsOf(pharmacyId);
  sheet({
    title: 'Compte-rendu de visite',
    body: `
      <div class="row" style="margin-bottom:16px">${thumb(p, 'sm')}<div><b>${esc(p.name)}</b><div class="small muted">${esc(p.city)}</div></div></div>
      ${ms.length ? `<div class="field"><span>Missions réalisées</span><div class="list">
        ${ms.map((m) => `<label class="list-row"><span class="grow">${esc(m.title)}<br><span class="small muted">${fmtEuro(m.value)}</span></span>
          <span class="switch"><input type="checkbox" name="m" value="${m.id}"><i></i></span></label>`).join('')}</div></div>` : ''}
      <label class="row between" style="margin:4px 4px 16px"><span><b style="font-size:15px">Horaires vérifiés sur place</b><br><span class="small muted">Les horaires affichés sur la fiche sont corrects</span></span><span class="switch"><input type="checkbox" name="hours"><i></i></span></label>
      <label class="field"><span>Montant commandé (€)</span><input name="amount" type="number" inputmode="decimal" placeholder="0"></label>
      <label class="field"><span>Notes</span><textarea name="notes" placeholder="Ce qui a été dit, prochaines étapes, infos sur l'équipe…"></textarea></label>`,
    actions: `<button class="btn primary" data-save>${icon('check')}Enregistrer la visite</button>`,
    onMount: (w, close) => {
      $('[data-save]', w).onclick = () => {
        recordVisit(pharmacyId, {
          notes: $('[name=notes]', w).value.trim(),
          orderAmount: +$('[name=amount]', w).value || 0,
          missionsDone: $$('[name=m]:checked', w).map((i) => i.value),
          hoursConfirmed: $('[name=hours]', w).checked,
        });
        close(); toast('Visite enregistrée'); haptic(); after?.();
      };
    },
  });
}
