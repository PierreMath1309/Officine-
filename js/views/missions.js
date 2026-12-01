/* Toutes les missions : à faire, par échéance / priorité / zone. */
import { ZONES } from '../config.js';
import { getState, getPharmacy } from '../store.js';
import { zoneOf } from '../geo.js';
import { icon, esc, $, $$, fmtEuro } from '../ui.js';
import { missionRow, missionSheet } from './fiche.js';

let ui = { tab: 'open', zone: 'all' };

export function render(root) {
  function paint() {
    const st = getState();
    const all = st.missions.filter((m) => getPharmacy(m.pharmacyId) && (ui.zone === 'all' || zoneOf(getPharmacy(m.pharmacyId)) === ui.zone));
    const open = all.filter((m) => m.status === 'open').sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999'));
    const done = all.filter((m) => m.status === 'done').sort((a, b) => new Date(b.doneAt) - new Date(a.doneAt));
    const now = new Date();
    const week = new Date(now.getTime() + 7 * 864e5);
    const groups = [
      ['En retard', open.filter((m) => m.due && new Date(m.due + 'T23:59') < now)],
      ['Cette semaine', open.filter((m) => m.due && new Date(m.due + 'T23:59') >= now && new Date(m.due) <= week)],
      ['Urgentes', open.filter((m) => !m.due && m.priority === 3)],
      ['À planifier', open.filter((m) => (!m.due || new Date(m.due) > week) && !(!m.due && m.priority === 3)).sort((a, b) => b.priority - a.priority)],
    ].filter(([, l]) => l.length);
    const pipeline = open.reduce((s, m) => s + (m.value || 0), 0);
    const won = done.filter((m) => new Date(m.doneAt) > new Date(now.getFullYear(), now.getMonth(), 1)).reduce((s, m) => s + (m.value || 0), 0);

    root.innerHTML = `
      <div class="view">
        <header class="page-head">
          <div><div class="eyebrow">Plan d'action</div><h1 class="page-title">Missions</h1></div>
        </header>
        <div class="stats">
          <div><b>${open.length}</b><span>ouvertes</span></div>
          <div><b>${fmtEuro(pipeline)}</b><span>potentiel</span></div>
          <div><b>${fmtEuro(won)}</b><span>réalisé ce mois</span></div>
        </div>
        <div class="seg" style="margin-top:16px" data-tab>
          <button class="${ui.tab === 'open' ? 'active' : ''}" data-t="open">À faire</button>
          <button class="${ui.tab === 'done' ? 'active' : ''}" data-t="done">Terminées</button>
        </div>
        <div class="chips" style="margin-top:12px" data-zones>
          <button class="chip ${ui.zone === 'all' ? 'active' : ''}" data-z="all">Toutes zones</button>
          ${ZONES.map((z, i) => `<button class="chip ${ui.zone === z.id ? 'active' : ''}" data-z="${z.id}"><span class="dot" style="background:${z.color}"></span>${i + 1} · ${esc(z.short)}</button>`).join('')}
        </div>
        ${ui.tab === 'open'
          ? (groups.length ? groups.map(([t, l]) => `<div class="section-title"><h3>${t}</h3><span class="small muted">${l.length}</span></div><div class="list">${l.map((m) => missionRow(m, true)).join('')}</div>`).join('')
            : `<div class="card empty" style="margin-top:16px">${icon('tasks')}<h3>Rien en attente</h3><p>Crée des missions depuis la fiche d'une officine ou avec le bouton +.</p></div>`)
          : (done.length ? `<div class="list" style="margin-top:14px">${done.slice(0, 100).map((m) => missionRow(m, true)).join('')}</div>` : `<div class="empty"><p>Aucune mission terminée.</p></div>`)}
        <button class="fab" data-add aria-label="Nouvelle mission">${icon('plus')}<span>Mission</span></button>
      </div>`;

    $('[data-add]', root).onclick = () => {
      if (!st.pharmacies.length) return;
      missionSheet({}, paint);
    };
    $('[data-tab]', root).onclick = (e) => { const b = e.target.closest('[data-t]'); if (b) { ui.tab = b.dataset.t; paint(); } };
    $('[data-zones]', root).onclick = (e) => { const b = e.target.closest('[data-z]'); if (b) { ui.zone = b.dataset.z; paint(); } };
    $$('[data-mission]', root).forEach((b) => b.addEventListener('click', () => missionSheet(getState().missions.find((m) => m.id === b.dataset.mission), paint)));
  }
  paint();
}
