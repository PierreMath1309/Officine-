/* Réglages : profil, lieux, véhicule, planning des zones, assistant IA, sécurité, données. */
import { APP, APP_VERSION, ZONES, VEHICLE_TYPES, PLACES, DEFAULT_HOURS, HOURS_SYNC } from '../config.js';
import { getState, update, newPharmacy, exportBackup, importBackup, resetAll, hashPin } from '../store.js';
import { fetchOsmPharmacies } from '../geo.js';
import { parseOsmHours, normalizeHours } from '../hours.js';
import { buildDemoData } from '../seed.js';
import { icon, esc, $, $$, sheet, confirmSheet, toast, relDays } from '../ui.js';
import { addressPicker, vehicleTypeChoices, vehicleDetails, bindVehicle } from './forms.js';
import { testKey } from '../ai.js';

const DAYS = ['', 'Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi'];

/* ---------------- Actions de données (réutilisées ailleurs) ---------------- */
export function loadDemo() {
  const { pharmacies, missions } = buildDemoData();
  update((s) => {
    const ids = new Set(s.pharmacies.map((p) => p.id));
    s.pharmacies.push(...pharmacies.filter((p) => !ids.has(p.id)));
    s.missions.push(...missions.filter((m) => !s.missions.some((x) => x.id === m.id)));
  });
  toast('Officine d\'exemple ajoutée');
}

export function removeDemo() {
  update((s) => {
    s.pharmacies = s.pharmacies.filter((p) => !p.demo);
    s.missions = s.missions.filter((m) => !m.demo);
    s.plan = null;
  });
  toast('Exemple supprimé');
}

/** Applique les horaires OSM sur une officine, sauf si tu les as modifiés à la main. */
function applyOsmHours(p, osmStr, now) {
  p.openingHours = osmStr || p.openingHours || '';
  const week = parseOsmHours(osmStr);
  if (!week || p.hours?.source === 'manuel') return false;
  const changed = JSON.stringify(p.hours?.week) !== JSON.stringify(week);
  p.hours = { week, source: 'osm', checkedAt: now };
  return changed;
}

/** Import complet : ajoute les nouvelles officines du secteur et met à jour les existantes. */
export async function importOsm() {
  toast('Import OpenStreetMap en cours…');
  const list = await fetchOsmPharmacies().catch((e) => { toast(e.message, 'error'); return null; });
  if (!list) return 0;
  let added = 0, updated = 0;
  const now = new Date().toISOString();
  update((s) => {
    for (const o of list) {
      const ex = s.pharmacies.find((p) => p.osmId === o.osmId);
      if (ex) {
        for (const k of ['address', 'zip', 'city', 'phone', 'email', 'website']) if (!ex[k] && o[k]) ex[k] = o[k];
        if (applyOsmHours(ex, o.openingHours, now)) updated++;
      } else {
        const np = newPharmacy({ ...o, name: o.name.match(/pharma/i) ? o.name : `Pharmacie ${o.name}` });
        np.hours = normalizeHours(null, DEFAULT_HOURS);
        applyOsmHours(np, o.openingHours, now);
        s.pharmacies.push(np);
        added++;
      }
    }
    s.hoursSyncAt = now;
  });
  toast(`${added} officines importées${updated ? `, ${updated} horaires mis à jour` : ''}`);
  return added;
}

/** Mise à jour silencieuse des horaires (au démarrage, toutes les 2 semaines). */
export async function syncHoursIfDue() {
  const st = getState();
  if (!st.pharmacies.some((p) => p.osmId)) return;
  if (st.hoursSyncAt && (Date.now() - new Date(st.hoursSyncAt)) / 864e5 < HOURS_SYNC.everyDays) return;
  try {
    const list = await fetchOsmPharmacies();
    const byId = new Map(list.map((o) => [o.osmId, o]));
    const now = new Date().toISOString();
    let changed = 0;
    update((s) => {
      for (const p of s.pharmacies) {
        const o = p.osmId && byId.get(p.osmId);
        if (o && applyOsmHours(p, o.openingHours, now)) changed++;
      }
      s.hoursSyncAt = now;
    });
    if (changed) toast(`${changed} horaire${changed > 1 ? 's' : ''} d'officine mis à jour`);
  } catch { /* hors-ligne : on réessaiera plus tard */ }
}

/* ---------------- Écran ---------------- */
export function render(root, { rerender }) {
  function paint() {
    const st = getState();
    const p = st.profile;
    const v = p.vehicle;
    const vt = VEHICLE_TYPES.find((t) => t.id === v.type);
    const demoCount = st.pharmacies.filter((x) => x.demo).length;
    const row = (act, ic, title, sub, extra = '') => `<button class="list-row" data-act="${act}"><span class="row-icon">${icon(ic)}</span><div class="grow"><div class="title">${title}</div><div class="sub ellipsis">${sub}</div></div>${extra}${icon('chevron', 'chev')}</button>`;

    root.innerHTML = `
      <div class="view">
        <header class="page-head"><div><div class="eyebrow">${esc(APP.name)}</div><h1 class="page-title">Réglages</h1></div></header>

        <div class="card-hero row" style="gap:14px">
          <img src="icons/icon-180.png" alt="" style="width:58px;height:58px;border-radius:15px;position:relative;z-index:1">
          <div style="position:relative;z-index:1"><div class="serif" style="font-size:24px">${esc(p.firstName)}</div>
            <div class="muted small">Sales field executive · Hainaut & Namur Ouest</div></div>
        </div>

        <div class="section-title"><h3>Profil</h3></div>
        <div class="list">
          ${row('name', 'user', 'Prénom', esc(p.firstName))}
          ${row('vehicle', v.type === 'ev' ? 'bolt' : 'car', 'Véhicule', `${esc(vt?.label)}${v.type !== 'ice' ? ` · ${esc(v.model)} · ${v.battery} kWh` : ''}`)}
          ${v.type !== 'ice' ? row('soc', 'battery', 'Charge actuelle', `${v.socStart} %${p.socDate ? ' · saisie ' + relDays(p.socDate) : ''}`) : ''}
          ${row('day', 'clock', 'Journée de travail', `${esc(p.dayStart)} → ${esc(p.dayEnd)} · navigation ${({ waze: 'Waze', google: 'Google Maps', apple: 'Plans' })[p.navApp]}`)}
        </div>

        <div class="section-title"><h3>Lieux</h3></div>
        <div class="list">
          ${row('home', 'home', 'Domicile', esc(p.home?.label || 'À définir'))}
          ${row('work', 'briefcase', 'Bureau', esc(p.work?.address || p.work?.label || 'À définir'))}
        </div>

        <div class="section-title"><h3>Planning des zones</h3></div>
        <div class="list">
          ${[1, 2, 3, 4, 5].map((d) => `<label class="list-row"><span class="grow title">${DAYS[d]}</span>
            <select class="input" style="width:auto;height:38px;font-size:14px" data-day="${d}">
              ${ZONES.map((z, i) => `<option value="${z.id}" ${st.schedule[d] === z.id ? 'selected' : ''}>${i + 1} · ${esc(z.name)}</option>`).join('')}
            </select></label>`).join('')}
        </div>

        <div class="section-title"><h3>Assistant IA</h3></div>
        <div class="list">
          ${row('ai', 'sparkle', 'Clé Claude (Anthropic)', st.ai.apiKey ? 'Configurée ✓' : 'À configurer pour activer l\'assistant')}
        </div>

        <div class="section-title"><h3>Sécurité</h3></div>
        <div class="list">
          ${row('pin', 'lock', 'Code PIN', p.pinHash ? 'Activé — demandé à l\'ouverture' : 'Désactivé')}
        </div>

        <div class="section-title"><h3>Données</h3></div>
        <div class="list">
          ${row('osm', 'globe', 'Importer / mettre à jour les pharmacies', `OpenStreetMap · horaires ${st.hoursSyncAt ? 'mis à jour ' + relDays(st.hoursSyncAt) : 'jamais synchronisés'}`)}
          ${row('export', 'download', 'Sauvegarder mes données', 'Fichier .json (à garder dans Fichiers / iCloud)')}
          <label class="list-row"><span class="row-icon">${icon('upload')}</span><div class="grow"><div class="title">Restaurer une sauvegarde</div><div class="sub">Remplace les données actuelles</div></div>${icon('chevron', 'chev')}<input type="file" accept="application/json,.json" hidden data-import></label>
          ${demoCount ? row('demo-off', 'sparkle', 'Supprimer l\'exemple', 'Officine fictive de démonstration') : row('demo-on', 'sparkle', 'Recharger l\'exemple', 'Une officine fictive pour tester')}
          <button class="list-row" data-act="reset"><span class="row-icon" style="background:var(--danger-soft);color:var(--danger)">${icon('trash')}</span><div class="grow"><div class="title" style="color:var(--danger)">Tout effacer</div><div class="sub">Repartir de zéro</div></div></button>
        </div>

        <div class="section-title"><h3>À propos</h3></div>
        <div class="card small ink2 stack">
          <p><b>${esc(APP.name)}</b> ${APP_VERSION} — usage personnel. Tes données restent sur cet iPhone : aucun compte, aucun serveur, aucun achat.</p>
          <p class="muted">Fond de carte © Esri · données © OpenStreetMap · itinéraires OSRM · adresses Nominatim · IA Claude (Anthropic). Le trafic est estimé selon l'heure ; pour le temps réel, « Y aller » ouvre ton app de navigation.</p>
          <p class="muted">Pense à faire une sauvegarde chaque semaine.</p>
        </div>
      </div>`;

    $$('[data-day]', root).forEach((s) => s.addEventListener('change', () => { update((x) => { x.schedule[s.dataset.day] = s.value; }); toast('Planning mis à jour'); }));
    $('[data-import]', root).addEventListener('change', async (e) => {
      const f = e.target.files?.[0]; if (!f) return;
      if (!(await confirmSheet('Remplacer toutes les données actuelles par cette sauvegarde ?', { okLabel: 'Restaurer' }))) return;
      try { await importBackup(f); toast('Sauvegarde restaurée'); rerender(); } catch (err) { toast(err.message, 'error'); }
    });
  }

  function placeSheet(kind) {
    const st = getState();
    const cur = st.profile[kind];
    let picked = null;
    sheet({
      title: kind === 'home' ? 'Domicile' : 'Bureau', tall: true, body: '<div data-addr></div>',
      actions: '<button class="btn primary" data-s disabled>Enregistrer</button>',
      onMount: (w, c) => {
        addressPicker($('[data-addr]', w), {
          value: kind === 'home' ? (cur?.label || PLACES.homeQuery) : (cur?.address || PLACES.work.address),
          autoSearch: !cur,
          quick: kind === 'work' ? [{ label: 'Corporate Village · Zaventem', lat: PLACES.work.lat, lng: PLACES.work.lng }] : [],
          onPick: (r) => { picked = r; $('[data-s]', w).disabled = false; },
        });
        $('[data-s]', w).onclick = () => {
          update((s) => {
            s.profile[kind] = kind === 'home'
              ? { label: picked.label, lat: picked.lat, lng: picked.lng }
              : { label: 'Bureau', address: picked.label, lat: picked.lat, lng: picked.lng };
            if (kind === 'home') s.plan = null;
          });
          c(); toast(kind === 'home' ? 'Domicile mis à jour' : 'Bureau mis à jour'); paint();
        };
      },
    });
  }

  async function onAction(e) {
    const b = e.target.closest('[data-act]'); if (!b) return;
    const st = getState();
    const act = b.dataset.act;
    if (act === 'name') {
      sheet({
        title: 'Prénom', body: `<label class="field"><span>Prénom</span><input name="n" value="${esc(st.profile.firstName)}"></label>`,
        actions: '<button class="btn primary" data-s>Enregistrer</button>',
        onMount: (w, c) => { $('[data-s]', w).onclick = () => { update((s) => { s.profile.firstName = $('[name=n]', w).value.trim(); }); c(); paint(); }; },
      });
    }
    if (act === 'home' || act === 'work') placeSheet(act);
    if (act === 'soc') { const { askCharge } = await import('./charge.js'); askCharge({ force: true, after: paint }); }
    if (act === 'vehicle') {
      const v = structuredClone(st.profile.vehicle);
      sheet({
        title: 'Véhicule', tall: true,
        body: `<div data-types>${vehicleTypeChoices(v.type)}</div><div style="margin-top:20px" data-veh>${vehicleDetails(v)}</div>`,
        actions: '<button class="btn primary" data-s>Enregistrer</button>',
        onMount: (w, c) => {
          bindVehicle($('[data-veh]', w), v);
          $('[data-types]', w).addEventListener('click', (ev) => {
            const t = ev.target.closest('[data-vtype]'); if (!t) return;
            v.type = t.dataset.vtype;
            if (v.type === 'phev') Object.assign(v, { model: 'Hybride rechargeable', battery: 15, consumption: 19 });
            $$('[data-vtype]', w).forEach((x) => x.classList.toggle('active', x === t));
            $('[data-veh]', w).innerHTML = vehicleDetails(v);
          });
          $('[data-s]', w).onclick = () => { update((s) => { s.profile.vehicle = v; s.plan = null; }); c(); toast('Véhicule mis à jour'); paint(); };
        },
      });
    }
    if (act === 'day') {
      let nav = st.profile.navApp;
      sheet({
        title: 'Journée de travail',
        body: `<div class="grid-2"><label class="field"><span>Départ</span><input type="time" name="a" value="${st.profile.dayStart}"></label>
          <label class="field"><span>Retour au plus tard</span><input type="time" name="b" value="${st.profile.dayEnd}"></label></div>
          <div class="field" style="margin-top:18px"><span>Application de navigation</span><div class="seg" data-nav>
          ${[['waze', 'Waze'], ['google', 'Google Maps'], ['apple', 'Plans']].map(([k, l]) => `<button class="${nav === k ? 'active' : ''}" data-k="${k}">${l}</button>`).join('')}</div></div>`,
        actions: '<button class="btn primary" data-s>Enregistrer</button>',
        onMount: (w, c) => {
          $('[data-nav]', w).onclick = (ev) => { const k = ev.target.closest('[data-k]'); if (!k) return; nav = k.dataset.k; $$('[data-k]', w).forEach((x) => x.classList.toggle('active', x === k)); };
          $('[data-s]', w).onclick = () => { update((s) => { s.profile.dayStart = $('[name=a]', w).value; s.profile.dayEnd = $('[name=b]', w).value; s.profile.navApp = nav; s.plan = null; }); c(); paint(); };
        },
      });
    }
    if (act === 'ai') {
      sheet({
        title: 'Assistant IA', tall: true,
        body: `
          <p class="ink2">L'assistant utilise <b>Claude</b> (Anthropic). Il te faut ta propre clé API :</p>
          <ol class="small ink2 steps">
            <li>Sur ton ordinateur, va sur <b>console.anthropic.com</b> et crée un compte.</li>
            <li><i>Billing</i> : ajoute un petit crédit (ex. 5 $ — une préparation de visite coûte environ 2 à 5 centimes).</li>
            <li><i>API keys</i> → <i>Create key</i>, copie la clé (elle commence par <code>sk-ant-</code>).</li>
            <li>Colle-la ci-dessous.</li>
          </ol>
          <label class="field" style="margin-top:14px"><span>${icon('lock', 'tiny')} Clé API</span><input name="k" type="password" autocomplete="off" placeholder="sk-ant-…" value="${esc(st.ai.apiKey)}"></label>
          <label class="row between" style="margin-top:16px">
            <span><b style="font-size:15px">Inclure les notes personnelles</b><br><span class="small muted">Les notes privées sur l'équipe sont envoyées à l'IA pour personnaliser les briefs</span></span>
            <span class="switch"><input type="checkbox" name="perso" ${st.ai.includePersonal ? 'checked' : ''}><i></i></span>
          </label>
          <div class="notice" style="margin-top:16px">${icon('lock')}<span>La clé reste sur ton iPhone. Les questions partent directement chez Anthropic, sans autre serveur. Fixe une limite de dépense mensuelle dans la console pour être tranquille.</span></div>`,
        actions: `${st.ai.apiKey ? '<button class="btn ghost" data-off style="flex:0 0 auto">Retirer</button>' : ''}<button class="btn primary" data-s>Tester et enregistrer</button>`,
        onMount: (w, c) => {
          $('[data-s]', w).onclick = async () => {
            const k = $('[name=k]', w).value.trim();
            const perso = $('[name=perso]', w).checked;
            if (!k) { toast('Colle ta clé', 'error'); return; }
            const btn = $('[data-s]', w); btn.disabled = true; btn.textContent = 'Test en cours…';
            try { await testKey(k); update((s) => { s.ai.apiKey = k; s.ai.includePersonal = perso; }); c(); toast('Assistant IA activé'); paint(); }
            catch (err) { btn.disabled = false; btn.textContent = 'Tester et enregistrer'; toast(err.message, 'error'); }
          };
          $('[data-off]', w)?.addEventListener('click', () => { update((s) => { s.ai.apiKey = ''; }); c(); toast('Clé retirée'); paint(); });
        },
      });
    }
    if (act === 'pin') {
      sheet({
        title: 'Code PIN',
        body: `<label class="field"><span>Nouveau code (4 chiffres)</span><input name="p" type="password" inputmode="numeric" pattern="[0-9]*" maxlength="4" placeholder="••••"></label>
          <p class="small muted" style="margin:8px 4px">Le code masque l'app à l'ouverture. Si tu l'oublies, il faudra tout effacer (garde une sauvegarde).</p>`,
        actions: `${st.profile.pinHash ? '<button class="btn ghost" data-off>Désactiver</button>' : ''}<button class="btn primary" data-s>Enregistrer</button>`,
        onMount: (w, c) => {
          $('[data-s]', w).onclick = async () => {
            const v = $('[name=p]', w).value;
            if (!/^\d{4}$/.test(v)) { toast('4 chiffres requis', 'error'); return; }
            const h = await hashPin(v);
            update((s) => { s.profile.pinHash = h; }); c(); toast('Code activé'); paint();
          };
          $('[data-off]', w)?.addEventListener('click', () => { update((s) => { s.profile.pinHash = null; }); c(); toast('Code désactivé'); paint(); });
        },
      });
    }
    if (act === 'osm') { await importOsm(); paint(); }
    if (act === 'demo-on') { loadDemo(); paint(); }
    if (act === 'demo-off') { if (await confirmSheet('Supprimer l\'officine d\'exemple et ses missions ?', { okLabel: 'Supprimer', danger: true })) { removeDemo(); paint(); } }
    if (act === 'export') {
      const blob = await exportBackup();
      const name = `officine-sauvegarde-${new Date().toISOString().slice(0, 10)}.json`;
      const file = new File([blob], name, { type: 'application/json' });
      if (navigator.canShare?.({ files: [file] })) {
        try { await navigator.share({ files: [file], title: 'Sauvegarde Officine' }); } catch {}
      } else {
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob); a.download = name; a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 2000);
      }
    }
    if (act === 'reset') {
      if (await confirmSheet('Effacer toutes les données (officines, missions, photos, réglages) ? Action définitive.', { okLabel: 'Tout effacer', danger: true })) {
        resetAll(); location.hash = ''; location.reload();
      }
    }
  }

  paint();
  root.addEventListener('click', onAction);
  return () => root.removeEventListener('click', onAction);
}
