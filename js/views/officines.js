/* Répertoire des officines : recherche, filtres par zone, tri. */
import { ZONES } from '../config.js';
import { getState, missionsOf, newPharmacy, savePharmacy, visitFrequency } from '../store.js';
import { zoneOf, zoneById } from '../geo.js';
import { icon, esc, $, $$, thumb, hydratePhotos, relDays, sheet } from '../ui.js';
import { importOsm } from './reglages.js';
import { editPharmacySheet } from './fiche.js';

let ui = { q: '', zone: 'all', sort: 'priority' }; // mémorisé pendant la session

export function render(root, { go }) {
  function list() {
    const st = getState();
    const q = ui.q.toLowerCase();
    let items = st.pharmacies.filter((p) => (ui.zone === 'all' || zoneOf(p) === ui.zone)
      && (!q || `${p.name} ${p.city} ${p.address} ${p.zip} ${(p.staff || []).map((s) => s.name).join(' ')}`.toLowerCase().includes(q)));
    const meta = (p) => {
      const open = missionsOf(p.id);
      const days = p.lastVisit ? (Date.now() - new Date(p.lastVisit)) / 864e5 : Infinity;
      return { open, overdue: days > visitFrequency(p), urgent: open.some((m) => m.priority === 3) };
    };
    const rank = (p) => { const m = meta(p); return (m.urgent ? 100 : 0) + m.open.length * 10 + (m.overdue ? 5 : 0); };
    if (ui.sort === 'priority') items.sort((a, b) => rank(b) - rank(a) || a.name.localeCompare(b.name));
    if (ui.sort === 'az') items.sort((a, b) => a.name.localeCompare(b.name));
    if (ui.sort === 'city') items.sort((a, b) => (a.city || '').localeCompare(b.city || '') || a.name.localeCompare(b.name));
    if (ui.sort === 'visit') items.sort((a, b) => new Date(a.lastVisit || 0) - new Date(b.lastVisit || 0));
    return { items, meta, total: st.pharmacies.length };
  }

  function paintList() {
    const { items, meta, total } = list();
    const box = $('[data-list]', root);
    $('[data-count]', root).textContent = `${items.length} sur ${total}`;
    if (!total) {
      box.innerHTML = `<div class="card empty">${icon('store')}<h3>Aucune officine</h3><p>Importe toutes les pharmacies de ton secteur depuis OpenStreetMap, puis complète chaque fiche.</p>
        <button class="btn primary" style="margin-top:16px" data-import>${icon('globe')}Importer mon secteur</button></div>`;
      $('[data-import]', box).onclick = () => importOsm().then(paintList);
      return;
    }
    if (!items.length) { box.innerHTML = `<div class="empty"><p>Aucun résultat.</p></div>`; return; }
    const shown = items.slice(0, 250);
    box.innerHTML = `<div class="list">${shown.map((p) => {
      const m = meta(p); const z = zoneById(zoneOf(p));
      return `<button class="list-row" data-id="${p.id}">
        ${thumb(p, 'md')}
        <div class="grow">
          <div class="title ellipsis">${esc(p.name)}</div>
          <div class="sub ellipsis"><span class="zone-dot" style="background:${z?.color || '#ccc'}"></span> ${esc(p.city || p.address || 'Adresse à compléter')} · ${relDays(p.lastVisit)}</div>
          <div class="row wrap" style="gap:6px;margin-top:6px">
            ${m.urgent ? '<span class="badge danger">urgent</span>' : ''}
            ${m.open.length ? `<span class="badge">${m.open.length} mission${m.open.length > 1 ? 's' : ''}</span>` : ''}
            ${m.overdue ? '<span class="badge amber">à revoir</span>' : ''}
            ${p.segment === 'A' ? '<span class="badge gold">clé</span>' : ''}
            ${p.demo ? '<span class="badge ghost">exemple</span>' : ''}
          </div>
        </div>
        ${icon('chevron', 'chev')}
      </button>`;
    }).join('')}</div>${items.length > shown.length ? `<p class="small muted" style="text-align:center;margin-top:12px">+ ${items.length - shown.length} autres : affine ta recherche</p>` : ''}`;
    hydratePhotos(box);
    $$('[data-id]', box).forEach((b) => b.addEventListener('click', () => go(`officine/${b.dataset.id}`)));
  }

  root.innerHTML = `
    <div class="view">
      <header class="page-head">
        <div><div class="eyebrow">Répertoire</div><h1 class="page-title">Officines</h1></div>
        <div class="row" style="gap:8px">
          <button class="icon-btn" data-more aria-label="Options">${icon('globe')}</button>
        </div>
      </header>
      <div class="search">${icon('search')}<input class="input" type="search" placeholder="Nom, commune, pharmacien…" value="${esc(ui.q)}" data-q></div>
      <div class="chips" style="margin-top:12px" data-zones>
        <button class="chip ${ui.zone === 'all' ? 'active' : ''}" data-z="all">Toutes</button>
        ${ZONES.map((z, i) => `<button class="chip ${ui.zone === z.id ? 'active' : ''}" data-z="${z.id}"><span class="dot" style="background:${z.color}"></span>${i + 1} · ${esc(z.short)}</button>`).join('')}
      </div>
      <div class="row between" style="margin:8px 4px 10px">
        <span class="small muted" data-count></span>
        <select class="input" style="width:auto;height:34px;font-size:13px;padding:0 30px 0 12px;background-position:right 8px center;background-size:15px" data-sort>
          <option value="priority" ${ui.sort === 'priority' ? 'selected' : ''}>Priorité</option>
          <option value="az" ${ui.sort === 'az' ? 'selected' : ''}>A → Z</option>
          <option value="city" ${ui.sort === 'city' ? 'selected' : ''}>Commune</option>
          <option value="visit" ${ui.sort === 'visit' ? 'selected' : ''}>Plus ancienne visite</option>
        </select>
      </div>
      <div data-list></div>
      <button class="fab" data-add aria-label="Ajouter une officine">${icon('plus')}<span>Officine</span></button>
    </div>`;

  const sel = $('[data-sort]', root);
  $('[data-q]', root).addEventListener('input', (e) => { ui.q = e.target.value; paintList(); });
  sel.addEventListener('change', (e) => { ui.sort = e.target.value; paintList(); });
  $('[data-zones]', root).addEventListener('click', (e) => {
    const b = e.target.closest('[data-z]'); if (!b) return;
    ui.zone = b.dataset.z;
    $$('[data-z]', root).forEach((x) => x.classList.toggle('active', x === b));
    paintList();
  });
  $('[data-add]', root).onclick = () => editPharmacySheet(newPharmacy(), (p) => { savePharmacy(p); go(`officine/${p.id}`); });
  $('[data-more]', root).onclick = () => sheet({
    title: 'Importer',
    body: `<p class="muted">Récupère toutes les pharmacies de tes 5 zones depuis OpenStreetMap (nom, adresse, téléphone, position). Les officines déjà présentes ne sont pas dupliquées et tes notes sont conservées.</p>`,
    actions: `<button class="btn primary" data-go>${icon('globe')}Importer maintenant</button>`,
    onMount: (w, close) => { $('[data-go]', w).onclick = async () => { close(); await importOsm(); paintList(); }; },
  });
  paintList();
}
