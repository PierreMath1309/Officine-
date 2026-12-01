/* Fiche d'une officine + formulaires d'édition (officine, horaires, équipe, produits, missions). */
import { ZONES, MISSION_TYPES, PRIORITIES, PRODUCT_RANGES, SEGMENTS, HOURS_SYNC } from '../config.js';
import { getState, getPharmacy, savePharmacy, deletePharmacy, missionsOf, saveMission, deleteMission, savePhoto, deletePhoto, uid, visitFrequency } from '../store.js';
import { zoneOf, zoneById, geocode, currentPosition } from '../geo.js';
import { WEEK_ORDER, DAY_LONG, dayLabel, liveStatus, needsCheck } from '../hours.js';
import { icon, esc, $, $$, thumb, hydratePhotos, sheet, confirmSheet, toast, fmtEuro, fmtDate, relDays, initials, formData, haptic } from '../ui.js';
import { navUrl, visitSheet } from './tournee.js';
import { aiSheet } from './assistant.js';
import { PROMPTS } from '../ai.js';

/** Bouton « + » rond et bien visible pour ajouter une info. */
export const addBtn = (attr, label) => `<button class="add-btn" ${attr} aria-label="${esc(label)}">${icon('plus')}<span>${esc(label)}</span></button>`;

export function render(root, { params, go }) {
  const id = params[0];

  function paint() {
    const p = getPharmacy(id);
    if (!p) { root.innerHTML = `<div class="view"><div class="empty">${icon('store')}<h3>Officine introuvable</h3><a class="btn soft" href="#/officines" style="margin-top:14px">Retour</a></div></div>`; return; }
    const z = zoneById(zoneOf(p));
    const ms = missionsOf(p.id);
    const freq = visitFrequency(p);
    const today = new Date().getDay();
    const live = liveStatus(p.hours);
    const check = needsCheck(p.hours, HOURS_SYNC.recheckAfterDays);
    const srcLabel = { osm: 'OpenStreetMap', manuel: 'saisis par toi', defaut: 'par défaut — à vérifier' }[p.hours?.source] || '';

    root.innerHTML = `
      <div class="view">
        <div class="detail-hero">
          ${thumb(p, 'lg')}
          <div class="detail-top">
            <button class="icon-btn round" data-back aria-label="Retour">${icon('back')}</button>
            <div class="row" style="gap:8px">
              <label class="icon-btn round" aria-label="Photo">${icon('camera')}<input type="file" accept="image/*" capture="environment" hidden data-photo-input></label>
              <button class="icon-btn round" data-edit aria-label="Modifier">${icon('edit')}</button>
            </div>
          </div>
          <div class="detail-title">
            <div class="row wrap" style="gap:6px;margin-bottom:8px">
              <span class="badge live ${live.kind}"><i></i>${esc(live.label)}</span>
              ${z ? `<span class="badge glass"><span class="zone-dot" style="background:${z.color}"></span>${esc(z.name)}</span>` : ''}
              <span class="badge glass">${esc(SEGMENTS[p.segment || 'B'].label)}</span>
            </div>
            <h1>${esc(p.name)}</h1>
            <p>${esc([p.address, [p.zip, p.city].filter(Boolean).join(' ')].filter(Boolean).join(', ') || 'Adresse à compléter')}</p>
          </div>
        </div>

        <div class="detail-body">
          <div class="actions-row" style="margin-top:18px">
            ${p.phone ? `<a class="action-tile" href="tel:${esc(p.phone.replace(/\s/g, ''))}">${icon('phone')}Appeler</a>` : `<button class="action-tile" data-edit>${icon('phone')}Ajouter tél.</button>`}
            ${p.lat != null ? `<a class="action-tile" href="${navUrl(p)}" target="_blank" rel="noopener">${icon('nav')}Y aller</a>` : `<button class="action-tile" data-edit>${icon('pin')}Localiser</button>`}
            <button class="action-tile" data-visit>${icon('check')}Visite</button>
            <button class="action-tile ai" data-ai>${icon('sparkle')}Brief IA</button>
          </div>

          <div class="stats" style="margin-top:14px">
            <div><b>${relDays(p.lastVisit).replace('il y a ', '')}</b><span>dernière visite</span></div>
            <div><b>${freq} j</b><span>fréquence cible</span></div>
            <div><b>${p.potential ? fmtEuro(p.potential) : '—'}</b><span>potentiel / an</span></div>
          </div>

          <div class="section-title"><h3>Horaires</h3>${addBtn('data-hours', 'Modifier')}</div>
          <div class="card hours-card">
            ${WEEK_ORDER.map((d) => `<div class="hours-row ${d === today ? 'today' : ''} ${dayLabel(p.hours, d) === 'Fermé' ? 'closed' : ''}"><span>${DAY_LONG[d]}</span><b>${esc(dayLabel(p.hours, d))}</b></div>`).join('')}
            <div class="hours-foot small muted">
              <span>Horaires ${esc(srcLabel)}${p.hours?.checkedAt ? ` · vérifiés ${relDays(p.hours.checkedAt)}` : ''}</span>
              ${check ? `<button class="badge amber" data-confirm-hours>${icon('check')}Confirmer</button>` : ''}
            </div>
          </div>

          <div class="section-title"><h3>Équipe</h3>${addBtn('data-add-staff', 'Personne')}</div>
          ${p.staff?.length ? `<div class="card flush">${p.staff.map((s) => `
            <button class="person" style="width:100%;text-align:left" data-staff="${s.id}">
              <span class="avatar">${esc(initials(s.name))}</span>
              <div class="grow">
                <b>${esc(s.name)}</b><div class="small muted">${esc(s.role || '')}</div>
                ${s.notes ? `<div class="private">${icon('heart')}<span>${esc(s.notes)}</span></div>` : ''}
              </div>
            </button>`).join('')}</div>`
            : `<button class="card empty-add" data-add-staff>${icon('users')}<span>Ajoute les personnes qui travaillent ici, avec ce qui compte pour elles (club de foot, passions…).</span></button>`}

          <div class="section-title"><h3>Meilleures ventes</h3>${addBtn('data-add-product', 'Produit')}</div>
          ${p.products?.length ? `<div class="card">${[...p.products].sort((a, b) => b.level - a.level).map((pr, i) => `
            <button style="display:block;width:100%;text-align:left;${i ? 'margin-top:14px' : ''}" data-product="${pr.id}">
              <div class="row between"><div><b style="font-size:15px">${esc(pr.name)}</b> <span class="small muted">· ${esc(pr.range)}</span></div><span class="small muted">${pr.level}/5</span></div>
              <div class="bar" style="margin-top:6px"><i style="width:${pr.level * 20}%"></i></div>
            </button>`).join('')}</div>`
            : `<button class="card empty-add" data-add-product>${icon('chart')}<span>Note les produits et gammes qui se vendent le mieux pour cibler tes propositions.</span></button>`}

          <div class="section-title"><h3>Missions en cours</h3>${addBtn('data-add-mission', 'Mission')}</div>
          ${ms.length ? `<div class="list">${ms.sort((a, b) => b.priority - a.priority).map((m) => missionRow(m)).join('')}</div>`
            : `<button class="card empty-add" data-add-mission>${icon('tasks')}<span>Aucune mission ouverte. Les missions alimentent le calcul des tournées.</span></button>`}

          <div class="section-title"><h3>Notes</h3>${addBtn('data-note', p.notes ? 'Modifier' : 'Note')}</div>
          ${p.notes ? `<div class="card"><p style="white-space:pre-wrap">${esc(p.notes)}</p></div>` : `<button class="card empty-add" data-note>${icon('note')}<span>Contexte, concurrence, habitudes de l'officine…</span></button>`}

          <div class="section-title"><h3>Historique</h3>${addBtn('data-visit', 'Visite')}</div>
          ${(p.visits || []).length ? `<div class="list">${p.visits.slice(0, 15).map((v) => `
            <div class="list-row" style="align-items:flex-start"><span class="row-icon">${icon('calendar')}</span>
              <div class="grow"><b>${fmtDate(v.date, { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' })}</b>
                ${v.orderAmount ? `<span class="badge" style="margin-left:6px">${fmtEuro(v.orderAmount)}</span>` : ''}
                ${v.missionsDone?.length ? `<div class="small muted">${v.missionsDone.length} mission(s) réalisée(s)</div>` : ''}
                ${v.notes ? `<div class="small ink2" style="margin-top:4px;white-space:pre-wrap">${esc(v.notes)}</div>` : ''}
              </div></div>`).join('')}</div>`
            : `<div class="card"><p class="muted small">Pas encore de visite enregistrée.</p></div>`}

          <button class="btn ghost block" style="margin-top:28px;color:var(--danger)" data-delete>${icon('trash')}Supprimer cette officine</button>
        </div>
        <button class="fab" data-quick aria-label="Ajouter une information">${icon('plus')}</button>
      </div>`;

    hydratePhotos(root);
    const on = (sel, fn) => $$(sel, root).forEach((b) => b.addEventListener('click', fn));
    const actions = {
      staff: () => staffSheet(id, null, paint),
      product: () => productSheet(id, null, paint),
      mission: () => missionSheet({ pharmacyId: id }, paint),
      visit: () => visitSheet(id, paint),
      hours: () => hoursSheet(id, paint),
      note: () => noteSheet(id, paint),
    };
    on('[data-back]', () => (history.length > 1 ? history.back() : go('officines')));
    on('[data-edit]', () => editPharmacySheet(structuredClone(getPharmacy(id)), (np) => { savePharmacy(np); paint(); }));
    on('[data-visit]', actions.visit);
    on('[data-add-mission]', actions.mission);
    on('[data-add-staff]', actions.staff);
    on('[data-add-product]', actions.product);
    on('[data-hours]', actions.hours);
    on('[data-note]', actions.note);
    on('[data-ai]', () => aiSheet({ title: 'Brief de visite', prompt: PROMPTS.brief(getPharmacy(id)), focusIds: [id] }));
    on('[data-confirm-hours]', () => { const np = structuredClone(getPharmacy(id)); np.hours.checkedAt = new Date().toISOString(); savePharmacy(np); toast('Horaires confirmés'); paint(); });
    on('[data-quick]', () => quickAddSheet(actions));
    $$('[data-staff]', root).forEach((b) => b.addEventListener('click', () => staffSheet(id, b.dataset.staff, paint)));
    $$('[data-product]', root).forEach((b) => b.addEventListener('click', () => productSheet(id, b.dataset.product, paint)));
    $$('[data-mission]', root).forEach((b) => b.addEventListener('click', () => missionSheet(getState().missions.find((m) => m.id === b.dataset.mission), paint)));
    $('[data-photo-input]', root).addEventListener('change', async (e) => {
      const f = e.target.files?.[0]; if (!f) return;
      const cur = getPharmacy(id);
      if (cur.photo) await deletePhoto(cur.photo);
      const key = await savePhoto(f);
      savePharmacy({ ...getPharmacy(id), photo: key });
      toast('Photo enregistrée'); paint();
    });
    on('[data-delete]', async () => {
      if (await confirmSheet(`Supprimer « ${p.name} » et ses missions ? Cette action est définitive.`, { okLabel: 'Supprimer', danger: true })) {
        deletePharmacy(id); toast('Officine supprimée'); go('officines');
      }
    });
  }
  paint();
}

/* ---------------- Ajout rapide (bouton + flottant) ---------------- */
function quickAddSheet(actions) {
  const items = [
    ['staff', 'users', 'Une personne', 'Nom, fonction, note perso'],
    ['product', 'chart', 'Un produit', 'Gamme et niveau de ventes'],
    ['mission', 'tasks', 'Une mission', 'Pour une prochaine visite'],
    ['visit', 'check', 'Un compte-rendu', 'Ce qui a été dit, commande'],
    ['note', 'note', 'Une note', 'Contexte, concurrence…'],
    ['hours', 'clock', 'Les horaires', 'Ouverture par jour'],
  ];
  sheet({
    title: 'Ajouter',
    body: `<div class="quick-grid">${items.map(([k, ic, t, s]) => `<button class="quick-item" data-k="${k}"><span class="row-icon">${icon(ic)}</span><b>${t}</b><span class="small muted">${s}</span></button>`).join('')}</div>`,
    onMount: (w, close) => $$('[data-k]', w).forEach((b) => b.addEventListener('click', () => { close(); setTimeout(() => actions[b.dataset.k](), 280); })),
  });
}

function noteSheet(pid, after) {
  const p = getPharmacy(pid);
  sheet({
    title: 'Notes',
    body: `<label class="field"><span>Notes sur l'officine</span><textarea name="n" style="min-height:180px" placeholder="Contexte, concurrence, habitudes… (astuce : touche le micro du clavier pour dicter)">${esc(p.notes)}</textarea></label>`,
    actions: '<button class="btn primary" data-s>Enregistrer</button>',
    onMount: (w, c) => { $('[data-s]', w).onclick = () => { savePharmacy({ ...getPharmacy(pid), notes: $('[name=n]', w).value.trim() }); c(); toast('Note enregistrée'); after(); }; },
  });
}

/* ---------------- Horaires jour par jour ---------------- */
export function hoursSheet(pid, after) {
  const p = getPharmacy(pid);
  const week = structuredClone(p.hours?.week || {});
  const rowHtml = (d) => {
    const w = week[d] || [];
    const am = w[0] || ['', ''], pm = w[1] || ['', ''];
    return `<div class="hours-edit ${w.length ? '' : 'off'}" data-day="${d}">
      <div class="row between"><b>${DAY_LONG[d]}</b><label class="row" style="gap:8px"><span class="small muted" data-state>${w.length ? 'Ouvert' : 'Fermé'}</span><span class="switch"><input type="checkbox" data-open ${w.length ? 'checked' : ''}><i></i></span></label></div>
      <div class="hours-inputs">
        <div><span class="tiny muted">Matin (ou journée continue)</span><div class="row" style="gap:6px"><input class="input" type="time" data-t="0" value="${am[0]}"><span class="muted">–</span><input class="input" type="time" data-t="1" value="${am[1]}"></div></div>
        <div><span class="tiny muted">Après-midi (laisser vide si continu)</span><div class="row" style="gap:6px"><input class="input" type="time" data-t="2" value="${pm[0]}"><span class="muted">–</span><input class="input" type="time" data-t="3" value="${pm[1]}"></div></div>
      </div>
    </div>`;
  };
  sheet({
    title: 'Horaires', tall: true,
    body: `<p class="small muted" style="margin-bottom:12px">Utilisés pour planifier tes visites quand l'officine est ouverte. Tes modifications ne sont jamais écrasées par la mise à jour automatique.</p>
      <button class="btn soft sm" data-copy style="margin-bottom:12px">${icon('layers')}Copier lundi sur mardi → vendredi</button>
      <div data-days>${WEEK_ORDER.map(rowHtml).join('')}</div>`,
    actions: '<button class="btn primary" data-s>Enregistrer</button>',
    onMount: (w, close) => {
      const read = (el) => {
        if (!$('[data-open]', el).checked) return [];
        const t = $$('[data-t]', el).map((i) => i.value);
        const out = [];
        if (t[0] && t[1]) out.push([t[0], t[1]]);
        if (t[2] && t[3]) out.push([t[2], t[3]]);
        return out;
      };
      const setOpen = (el, open) => { el.classList.toggle('off', !open); $('[data-state]', el).textContent = open ? 'Ouvert' : 'Fermé'; };
      w.addEventListener('change', (e) => { const el = e.target.closest('[data-day]'); if (el && e.target.matches('[data-open]')) setOpen(el, e.target.checked); });
      $('[data-copy]', w).onclick = () => {
        const mon = $$('[data-day="1"] [data-t]', w).map((i) => i.value);
        const open = $('[data-day="1"] [data-open]', w).checked;
        [2, 3, 4, 5].forEach((d) => {
          const el = $(`[data-day="${d}"]`, w);
          $$('[data-t]', el).forEach((i, k) => { i.value = mon[k]; });
          $('[data-open]', el).checked = open; setOpen(el, open);
        });
        toast('Horaires du lundi copiés');
      };
      $('[data-s]', w).onclick = () => {
        const nw = {};
        $$('[data-day]', w).forEach((el) => { nw[el.dataset.day] = read(el); });
        savePharmacy({ ...getPharmacy(pid), hours: { week: nw, source: 'manuel', checkedAt: new Date().toISOString() } });
        close(); haptic(); toast('Horaires enregistrés'); after?.();
      };
    },
  });
}

export function missionRow(m, withPharmacy = false) {
  const t = MISSION_TYPES.find((x) => x.id === m.type);
  const p = withPharmacy ? getPharmacy(m.pharmacyId) : null;
  const late = m.due && new Date(m.due + 'T23:59') < new Date();
  return `<button class="list-row" data-mission="${m.id}">
    <span class="row-icon" ${m.priority === 3 ? 'style="background:var(--danger-soft);color:var(--danger)"' : m.priority === 2 ? 'style="background:var(--amber-soft);color:var(--amber)"' : ''}>${icon(t?.icon || 'check')}</span>
    <div class="grow">
      <div class="title ellipsis">${esc(m.title)}</div>
      <div class="sub ellipsis">${p ? esc(p.name) + ' · ' : ''}${esc(t?.label || '')} · ${m.durationMin} min${m.value ? ' · ' + fmtEuro(m.value) : ''}</div>
    </div>
    ${m.due ? `<span class="badge ${late ? 'danger' : 'ghost'}">${fmtDate(m.due)}</span>` : ''}
  </button>`;
}

/* ---------------- Édition d'une officine ---------------- */
export function editPharmacySheet(p, onSave) {
  sheet({
    title: getPharmacy(p.id) ? 'Modifier l\'officine' : 'Nouvelle officine',
    tall: true,
    body: `<form data-form autocomplete="off">
      <label class="field"><span>Nom</span><input name="name" value="${esc(p.name)}" required placeholder="Pharmacie…"></label>
      <label class="field"><span>Adresse</span><input name="address" value="${esc(p.address)}" placeholder="Rue et numéro"></label>
      <div class="grid-2" style="margin-top:14px">
        <label class="field"><span>Code postal</span><input name="zip" inputmode="numeric" value="${esc(p.zip)}"></label>
        <label class="field"><span>Commune</span><input name="city" value="${esc(p.city)}"></label>
      </div>
      <div class="row" style="margin-top:12px;gap:8px">
        <button type="button" class="btn soft sm grow" data-geo>${icon('pin')}Localiser l'adresse</button>
        <button type="button" class="btn ghost sm" data-here>${icon('locate')}Je suis ici</button>
      </div>
      <p class="small muted" data-geo-status style="margin:8px 4px 0">${p.lat != null ? `Position : ${p.lat.toFixed(4)}, ${p.lng.toFixed(4)}` : 'Pas encore localisée — nécessaire pour les tournées.'}</p>
      <div class="grid-2" style="margin-top:14px">
        <label class="field"><span>Téléphone</span><input name="phone" type="tel" value="${esc(p.phone)}"></label>
        <label class="field"><span>E-mail</span><input name="email" type="email" value="${esc(p.email)}"></label>
      </div>
      <div class="grid-2" style="margin-top:14px">
        <label class="field"><span>Segment</span><select name="segment">${Object.entries(SEGMENTS).map(([k, s]) => `<option value="${k}" ${p.segment === k ? 'selected' : ''}>${esc(s.label)}</option>`).join('')}</select></label>
        <label class="field"><span>Zone</span><select name="zone"><option value="">Automatique</option>${ZONES.map((z, i) => `<option value="${z.id}" ${p.zone === z.id ? 'selected' : ''}>${i + 1} · ${esc(z.short)}</option>`).join('')}</select></label>
      </div>
      <div class="grid-2" style="margin-top:14px">
        <label class="field"><span>Potentiel annuel (€)</span><input name="potential" type="number" inputmode="numeric" value="${p.potential || ''}"></label>
        <label class="field"><span>Visite tous les (jours)</span><input name="frequencyDays" type="number" inputmode="numeric" placeholder="${SEGMENTS[p.segment || 'B'].frequencyDays}" value="${p.frequencyDays || ''}"></label>
      </div>
      <p class="small muted" style="margin:16px 4px 0">Les horaires, l'équipe, les produits et les notes s'ajoutent ensuite depuis la fiche avec les boutons « + ».</p>
    </form>`,
    actions: `<button class="btn primary" data-save>Enregistrer</button>`,
    onMount: (w, close) => {
      const form = $('[data-form]', w);
      let lat = p.lat, lng = p.lng;
      const status = $('[data-geo-status]', w);
      $('[data-geo]', w).onclick = async () => {
        const f = formData(form);
        const q = [f.address, f.zip, f.city].filter(Boolean).join(', ') || f.name;
        status.textContent = 'Recherche…';
        try {
          const r = await geocode(q);
          if (!r.length) { status.textContent = 'Adresse introuvable — vérifie la commune.'; return; }
          lat = r[0].lat; lng = r[0].lng;
          status.innerHTML = `✓ ${esc(r[0].label)}`;
          if (!f.zip && r[0].zip) $('[name=zip]', w).value = r[0].zip;
          if (!f.city && r[0].city) $('[name=city]', w).value = r[0].city;
        } catch (e) { status.textContent = e.message; }
      };
      $('[data-here]', w).onclick = async () => {
        try { const pos = await currentPosition(); lat = pos.lat; lng = pos.lng; status.textContent = `✓ Position actuelle : ${lat.toFixed(4)}, ${lng.toFixed(4)}`; } catch (e) { status.textContent = e.message; }
      };
      $('[data-save]', w).onclick = () => {
        const f = formData(form);
        if (!f.name) { toast('Le nom est obligatoire', 'error'); return; }
        const np = {
          ...p, name: f.name, address: f.address, zip: f.zip, city: f.city, phone: f.phone, email: f.email,
          segment: f.segment, zone: f.zone || null, potential: f.potential || 0, frequencyDays: f.frequencyDays || null,
          lat, lng,
        };
        close(); haptic(); onSave(np); toast('Officine enregistrée');
      };
    },
  });
}

/* ---------------- Équipe ---------------- */
function staffSheet(pid, sid, after) {
  const p = getPharmacy(pid);
  const s = p.staff.find((x) => x.id === sid) || { id: uid('st'), name: '', role: '', notes: '' };
  sheet({
    title: sid ? s.name : 'Nouvelle personne',
    body: `<form data-form>
      <label class="field"><span>Nom</span><input name="name" value="${esc(s.name)}" placeholder="Prénom Nom"></label>
      <label class="field"><span>Fonction</span><input name="role" value="${esc(s.role)}" list="roles" placeholder="Pharmacien titulaire…">
        <datalist id="roles"><option>Pharmacien(ne) titulaire</option><option>Pharmacien(ne) adjoint(e)</option><option>Assistant(e) en pharmacie</option><option>Responsable parapharmacie</option><option>Étudiant(e)</option></datalist></label>
      <label class="field"><span>${icon('lock', 'tiny')} Note personnelle (privée)</span><textarea name="notes" placeholder="Ex. : fan du FC Barcelone, 2 enfants, préfère le matin…">${esc(s.notes)}</textarea></label>
    </form>`,
    actions: `${sid ? `<button class="btn ghost" data-del style="flex:0 0 auto;color:var(--danger)">${icon('trash')}</button>` : ''}<button class="btn primary" data-save>Enregistrer</button>`,
    onMount: (w, close) => {
      $('[data-save]', w).onclick = () => {
        const f = formData($('[data-form]', w));
        if (!f.name) { toast('Indique un nom', 'error'); return; }
        const np = structuredClone(getPharmacy(pid));
        const i = np.staff.findIndex((x) => x.id === s.id);
        const ns = { ...s, ...f };
        if (i >= 0) np.staff[i] = ns; else np.staff.push(ns);
        savePharmacy(np); close(); after();
      };
      $('[data-del]', w)?.addEventListener('click', () => {
        const np = structuredClone(getPharmacy(pid));
        np.staff = np.staff.filter((x) => x.id !== s.id);
        savePharmacy(np); close(); after();
      });
    },
  });
}

/* ---------------- Produits ---------------- */
function productSheet(pid, prid, after) {
  const p = getPharmacy(pid);
  const pr = p.products.find((x) => x.id === prid) || { id: uid('pr'), name: '', range: PRODUCT_RANGES[0], level: 3 };
  sheet({
    title: prid ? 'Produit' : 'Nouveau produit',
    body: `<form data-form>
      <label class="field"><span>Produit ou marque</span><input name="name" value="${esc(pr.name)}" placeholder="Ex. : gamme anti-âge X"></label>
      <label class="field"><span>Gamme</span><select name="range">${PRODUCT_RANGES.map((r) => `<option ${r === pr.range ? 'selected' : ''}>${esc(r)}</option>`).join('')}</select></label>
      <div class="field"><div class="slider-row"><span class="small" style="font-weight:600;color:var(--ink-2)">Niveau de ventes</span><b data-out>${pr.level}/5</b></div>
        <input class="range" type="range" name="level" min="1" max="5" step="1" value="${pr.level}" data-num></div>
    </form>`,
    actions: `${prid ? `<button class="btn ghost" data-del style="flex:0 0 auto;color:var(--danger)">${icon('trash')}</button>` : ''}<button class="btn primary" data-save>Enregistrer</button>`,
    onMount: (w, close) => {
      $('[name=level]', w).addEventListener('input', (e) => { $('[data-out]', w).textContent = `${e.target.value}/5`; });
      $('[data-save]', w).onclick = () => {
        const f = formData($('[data-form]', w));
        if (!f.name) { toast('Indique un produit', 'error'); return; }
        const np = structuredClone(getPharmacy(pid));
        const i = np.products.findIndex((x) => x.id === pr.id);
        const n = { ...pr, ...f };
        if (i >= 0) np.products[i] = n; else np.products.push(n);
        savePharmacy(np); close(); after();
      };
      $('[data-del]', w)?.addEventListener('click', () => {
        const np = structuredClone(getPharmacy(pid));
        np.products = np.products.filter((x) => x.id !== pr.id);
        savePharmacy(np); close(); after();
      });
    },
  });
}

/* ---------------- Missions ---------------- */
export function missionSheet(m0, after) {
  const isNew = !m0.id;
  const t0 = MISSION_TYPES[0];
  const m = isNew ? { id: uid('m'), pharmacyId: m0.pharmacyId || '', type: t0.id, title: '', priority: 1, durationMin: t0.duration, value: t0.value, due: '', status: 'open', notes: '', createdAt: new Date().toISOString() } : { ...m0 };
  const phs = [...getState().pharmacies].sort((a, b) => a.name.localeCompare(b.name));
  sheet({
    title: isNew ? 'Nouvelle mission' : 'Mission',
    tall: true,
    body: `<form data-form>
      ${!m0.pharmacyId || !isNew ? `<label class="field"><span>Officine</span><select name="pharmacyId">${phs.map((p) => `<option value="${p.id}" ${p.id === m.pharmacyId ? 'selected' : ''}>${esc(p.name)} — ${esc(p.city)}</option>`).join('')}</select></label>` : ''}
      <label class="field"><span>Type</span><select name="type">${MISSION_TYPES.map((t) => `<option value="${t.id}" ${t.id === m.type ? 'selected' : ''}>${esc(t.label)}</option>`).join('')}</select></label>
      <label class="field"><span>Intitulé</span><input name="title" value="${esc(m.title)}" placeholder="Ex. : présenter l'offre e-learning"></label>
      <div class="field"><span>Priorité</span><div class="seg" data-prio>${PRIORITIES.map((p) => `<button type="button" class="${p.id === m.priority ? 'active' : ''}" data-p="${p.id}">${esc(p.label)}</button>`).join('')}</div></div>
      <div class="grid-2" style="margin-top:14px">
        <label class="field"><span>Durée (min)</span><input name="durationMin" type="number" inputmode="numeric" value="${m.durationMin}"></label>
        <label class="field"><span>Valeur estimée (€)</span><input name="value" type="number" inputmode="numeric" value="${m.value}"></label>
      </div>
      <label class="field" style="margin-top:14px"><span>Échéance (facultatif)</span><input name="due" type="date" value="${esc(m.due || '')}"></label>
      <label class="field"><span>Notes</span><textarea name="notes">${esc(m.notes)}</textarea></label>
    </form>`,
    actions: isNew ? `<button class="btn primary" data-save>Créer la mission</button>`
      : `<button class="btn ghost" data-del style="flex:0 0 auto;color:var(--danger)">${icon('trash')}</button>
         ${m.status === 'open' ? `<button class="btn soft" data-done>${icon('check')}Faite</button>` : `<button class="btn soft" data-reopen>Rouvrir</button>`}
         <button class="btn primary" data-save>Enregistrer</button>`,
    onMount: (w, close) => {
      let prio = m.priority;
      const form = $('[data-form]', w);
      $('[data-prio]', w).addEventListener('click', (e) => {
        const b = e.target.closest('[data-p]'); if (!b) return;
        prio = +b.dataset.p;
        $$('[data-p]', w).forEach((x) => x.classList.toggle('active', x === b));
      });
      $('[name=type]', w).addEventListener('change', (e) => {
        const t = MISSION_TYPES.find((x) => x.id === e.target.value);
        $('[name=durationMin]', w).value = t.duration;
        $('[name=value]', w).value = t.value;
        const ti = $('[name=title]', w); if (!ti.value) ti.placeholder = t.label;
      });
      const collect = () => {
        const f = formData(form);
        const t = MISSION_TYPES.find((x) => x.id === f.type);
        return { ...m, ...f, pharmacyId: f.pharmacyId || m.pharmacyId, title: f.title || t.label, priority: prio, durationMin: f.durationMin || t.duration, value: f.value || 0, due: f.due || null };
      };
      $('[data-save]', w).onclick = () => {
        const nm = collect();
        if (!nm.pharmacyId) { toast('Choisis une officine', 'error'); return; }
        saveMission(nm); close(); haptic(); toast(isNew ? 'Mission créée' : 'Mission mise à jour'); after?.();
      };
      $('[data-done]', w)?.addEventListener('click', () => { saveMission({ ...collect(), status: 'done', doneAt: new Date().toISOString() }); close(); toast('Mission terminée'); after?.(); });
      $('[data-reopen]', w)?.addEventListener('click', () => { saveMission({ ...collect(), status: 'open', doneAt: null }); close(); after?.(); });
      $('[data-del]', w)?.addEventListener('click', async () => { deleteMission(m.id); close(); toast('Mission supprimée'); after?.(); });
    },
  });
}
