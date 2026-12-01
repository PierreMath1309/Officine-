/* Première ouverture : accueil guidé en quelques étapes. */
import { APP, ZONES, EV_PRESETS, PLACES } from '../config.js';
import { todayKey } from './charge.js';
import { getState, update, hashPin } from '../store.js';
import { icon, esc, $, $$, toast } from '../ui.js';
import { addressPicker, vehicleTypeChoices, vehicleDetails, bindVehicle, zoneMiniMap } from './forms.js';
import { loadDemo, importOsm } from './reglages.js';

const DAYS = ['', 'Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi'];
const QUICK_HOME = [{ label: 'Louvain-la-Neuve', lat: 50.6688, lng: 4.6118 }];

export function render(root, { done }) {
  const draft = structuredClone(getState().profile);
  const schedule = { ...getState().schedule };
  let dataChoice = 'demo';
  let pin = '';
  let step = 0;
  let map = null;

  const steps = [
    // 0 — Bienvenue
    () => ({
      dark: true,
      html: `
        <div style="flex:1;display:flex;flex-direction:column;justify-content:center">
          <img class="ob-logo" src="icons/icon-512.png" alt="">
          <div class="brand-word">Offi<span>cine</span></div>
          <p class="lead" style="font-size:18px">${esc(APP.tagline)}. Ton assistant de terrain pour des tournées plus intelligentes.</p>
          <div class="feature-list">
            <div><span class="row-icon">${icon('route')}</span>Des tournées optimisées : temps, trafic et recharge</div>
            <div><span class="row-icon">${icon('store')}</span>Un répertoire précis de chaque officine et de son équipe</div>
            <div><span class="row-icon">${icon('layers')}</span>Ton secteur découpé en 5 parcelles, une par jour</div>
          </div>
        </div>`,
      foot: `<button class="btn gold block" data-next>Commencer</button>`,
    }),
    // 1 — Prénom
    () => ({
      html: `
        <h1>Enchanté.<br><em>Comment t'appelles-tu ?</em></h1>
        <p class="lead">Juste ton prénom, pour personnaliser l'app.</p>
        <div class="ob-content">
          <label class="field"><span>Prénom</span><input name="firstName" autocomplete="given-name" value="${esc(draft.firstName)}" placeholder="Ton prénom"></label>
        </div>`,
      valid: () => draft.firstName.trim().length > 0,
      bind: (el) => { const i = $('[name=firstName]', el); i.focus(); i.addEventListener('input', () => { draft.firstName = i.value; refreshFoot(); }); },
    }),
    // 2 — Domicile
    () => ({
      html: `
        <h1>D'où pars-tu<br><em>chaque matin ?</em></h1>
        <p class="lead">Ton domicile est le point de départ et d'arrivée de chaque tournée. Le bureau de Zaventem est déjà enregistré.</p>
        <div class="ob-content">
          <div data-addr></div>
          <div data-picked style="margin-top:14px">${draft.home ? pickedCard(draft.home) : ''}</div>
        </div>`,
      valid: () => !!draft.home,
      bind: (el) => addressPicker($('[data-addr]', el), {
        value: draft.home?.label || PLACES.homeQuery, autoSearch: !draft.home, quick: QUICK_HOME,
        onPick: (r) => { draft.home = { label: r.label, lat: r.lat, lng: r.lng }; $('[data-picked]', el).innerHTML = pickedCard(draft.home); refreshFoot(); },
      }),
    }),
    // 3 — Type de véhicule
    () => ({
      html: `
        <h1>Ton <em>véhicule</em></h1>
        <p class="lead">Pour calculer l'autonomie, les recharges et le coût de chaque tournée.</p>
        <div class="ob-content">${vehicleTypeChoices(draft.vehicle.type)}</div>`,
      valid: () => !!draft.vehicle.type,
      bind: (el) => $$('[data-vtype]', el).forEach((b) => b.addEventListener('click', () => {
        draft.vehicle.type = b.dataset.vtype;
        if (b.dataset.vtype === 'phev') Object.assign(draft.vehicle, { model: 'Hybride rechargeable', battery: 15, consumption: 19 });
        if (b.dataset.vtype === 'ev' && !EV_PRESETS.some((p) => p.model === draft.vehicle.model)) Object.assign(draft.vehicle, EV_PRESETS[4]);
        $$('[data-vtype]', el).forEach((x) => x.classList.toggle('active', x === b));
        setTimeout(next, 220);
      })),
    }),
    // 4 — Détails véhicule
    () => ({
      html: `
        <h1>Les <em>détails</em></h1>
        <p class="lead">${draft.vehicle.type === 'ice' ? 'Rien de plus à régler.' : 'Valeurs pré-remplies selon le modèle : ajuste si besoin.'}</p>
        <div class="ob-content" data-veh>${vehicleDetails(draft.vehicle)}</div>`,
      bind: (el) => bindVehicle($('[data-veh]', el), draft.vehicle),
    }),
    // 5 — Journée type
    () => ({
      html: `
        <h1>Ta <em>journée</em> type</h1>
        <p class="lead">L'app remplit tes journées entre ces heures, avec 7 à 10 visites.</p>
        <div class="ob-content">
          <div class="grid-2">
            <label class="field"><span>Départ</span><input type="time" name="dayStart" value="${draft.dayStart}"></label>
            <label class="field"><span>Retour au plus tard</span><input type="time" name="dayEnd" value="${draft.dayEnd}"></label>
          </div>
          <div class="field" style="margin-top:20px"><span>Application de navigation</span>
            <div class="seg" data-nav>
              ${[['waze', 'Waze'], ['google', 'Google Maps'], ['apple', 'Plans']].map(([k, l]) => `<button class="${draft.navApp === k ? 'active' : ''}" data-k="${k}">${l}</button>`).join('')}
            </div>
          </div>
        </div>`,
      bind: (el) => {
        $$('input[type=time]', el).forEach((i) => i.addEventListener('input', () => { draft[i.name] = i.value; }));
        $('[data-nav]', el).addEventListener('click', (e) => {
          const b = e.target.closest('[data-k]'); if (!b) return;
          draft.navApp = b.dataset.k;
          $$('[data-nav] button', el).forEach((x) => x.classList.toggle('active', x === b));
        });
      },
    }),
    // 6 — Secteur
    () => ({
      html: `
        <h1>Ton <em>secteur</em></h1>
        <p class="lead">Hainaut et Namur Ouest, en 5 parcelles. Choisis la zone de chaque jour (modifiable ensuite).</p>
        <div class="ob-content">
          <div class="mini-map" data-map></div>
          <div class="list" style="margin-top:14px">
            ${[1, 2, 3, 4, 5].map((d) => `
              <label class="list-row"><span class="grow title">${DAYS[d]}</span>
                <select class="input" style="width:auto;height:38px;font-size:14px" data-day="${d}">
                  ${ZONES.map((z, i) => `<option value="${z.id}" ${schedule[d] === z.id ? 'selected' : ''}>${i + 1} · ${esc(z.name)}</option>`).join('')}
                </select></label>`).join('')}
          </div>
        </div>`,
      bind: (el) => {
        map = zoneMiniMap($('[data-map]', el), { home: draft.home });
        $$('[data-day]', el).forEach((s) => s.addEventListener('change', () => { schedule[s.dataset.day] = s.value; }));
      },
    }),
    // 7 — Données + PIN
    () => ({
      html: `
        <h1>Tes <em>officines</em></h1>
        <p class="lead">Comment veux-tu démarrer ton répertoire ?</p>
        <div class="ob-content">
          ${[
            ['osm', 'globe', 'Importer les vraies pharmacies', 'Depuis OpenStreetMap, toutes celles de ton secteur'],
            ['demo', 'sparkle', 'Découvrir avec un exemple', 'Une officine fictive complète, supprimable en un geste'],
            ['empty', 'plus', 'Commencer vide', 'Tu ajoutes tes officines toi-même'],
          ].map(([k, ic, t, s]) => `
            <button class="choice ${dataChoice === k ? 'active' : ''}" data-data="${k}">
              <span class="row-icon">${icon(ic)}</span><span><b>${t}</b><br><span class="small muted">${s}</span></span><span class="check">${icon('check')}</span>
            </button>`).join('')}
          <label class="field" style="margin-top:22px"><span>${icon('lock', 'tiny')} Code PIN à 4 chiffres (facultatif)</span>
            <input name="pin" type="password" inputmode="numeric" pattern="[0-9]*" maxlength="4" placeholder="••••" value="${esc(pin)}"></label>
          <p class="small muted" style="margin:6px 4px 0">Protège l'accès à tes notes personnelles si quelqu'un prend ton téléphone.</p>
        </div>`,
      bind: (el) => {
        $$('[data-data]', el).forEach((b) => b.addEventListener('click', () => {
          dataChoice = b.dataset.data;
          $$('[data-data]', el).forEach((x) => x.classList.toggle('active', x === b));
        }));
        $('[name=pin]', el).addEventListener('input', (e) => { pin = e.target.value.replace(/\D/g, '').slice(0, 4); e.target.value = pin; });
      },
    }),
    // 8 — Prêt
    () => ({
      dark: true,
      html: `
        <div style="flex:1;display:flex;flex-direction:column;justify-content:center">
          <span class="row-icon" style="width:64px;height:64px;border-radius:20px;background:rgba(227,204,143,.15);color:#E3CC8F">${icon('check')}</span>
          <h1 style="margin-top:26px">Tout est prêt,<br><em>${esc(draft.firstName)}.</em></h1>
          <p class="lead">Ton secteur, ton véhicule et ton planning sont configurés. Il ne reste qu'à prendre la route.</p>
        </div>`,
      foot: `<button class="btn gold block" data-finish>Entrer dans Officine</button>`,
    }),
  ];

  const pickedCard = (h) => `<div class="card row">${'<span class="row-icon">' + icon('home') + '</span>'}<div class="grow"><b class="ellipsis" style="display:block">${esc(h.label)}</b><span class="small muted">${h.lat.toFixed(4)}, ${h.lng.toFixed(4)}</span></div>${icon('check')}</div>`;

  function refreshFoot() {
    const nb = $('[data-next]', root);
    const s = steps[step]();
    if (nb && s.valid) nb.disabled = !s.valid();
  }

  function next() { if (step < steps.length - 1) { step++; paint(); } }
  function back() { if (step > 0) { step--; paint(); } }

  function paint() {
    map?.remove(); map = null;
    const s = steps[step]();
    const total = steps.length - 2;
    root.innerHTML = `
      <div class="ob ${s.dark ? 'dark' : ''}">
        ${!s.dark ? `<div class="ob-progress">${Array.from({ length: total }, (_, i) => `<i class="${i < step ? 'on' : ''}"></i>`).join('')}</div>` : ''}
        <div class="ob-step">${s.html}</div>
        <div class="ob-foot">
          ${s.foot || `${step > 1 ? `<button class="btn ghost" style="flex:0 0 54px;padding:0" data-back aria-label="Retour">${icon('back')}</button>` : ''}
          <button class="btn primary" data-next>Continuer</button>`}
        </div>
      </div>`;
    s.bind?.(root);
    refreshFoot();
    $('[data-next]', root)?.addEventListener('click', next);
    $('[data-back]', root)?.addEventListener('click', back);
    $('[data-finish]', root)?.addEventListener('click', finish);
  }

  async function finish() {
    const btn = $('[data-finish]', root);
    btn.disabled = true; btn.textContent = 'Préparation…';
    const pinHash = pin.length === 4 ? await hashPin(pin) : null;
    update((st) => {
      st.profile = { ...draft, firstName: draft.firstName.trim(), pinHash, onboarded: true, socDate: todayKey() };
      st.schedule = schedule;
    });
    try {
      if (dataChoice === 'demo') loadDemo();
      if (dataChoice === 'osm') await importOsm({ silent: false });
    } catch (e) { toast(e.message, 'error'); }
    done();
  }

  paint();
  return () => map?.remove();
}
