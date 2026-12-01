/* Composants de formulaire partagés : recherche d'adresse, véhicule, mini-carte des zones. */
import { EV_PRESETS, VEHICLE_TYPES, ZONES, SERVICES } from '../config.js';
import { geocode, currentPosition, reverseGeocode } from '../geo.js';
import { icon, esc, $, $$, toast } from '../ui.js';

/* ---------------- Recherche d'adresse ---------------- */
export function addressPicker(container, { placeholder = 'Rue, numéro, commune…', value = '', quick = [], onPick, autoSearch = false }) {
  container.innerHTML = `
    <div class="search">${icon('search')}<input class="input" type="text" inputmode="search" autocomplete="street-address" placeholder="${esc(placeholder)}" value="${esc(value)}"></div>
    <div class="row wrap" style="margin-top:10px;gap:8px">
      <button class="chip" data-locate>${icon('locate')}Ma position</button>
      ${quick.map((q, i) => `<button class="chip" data-quick="${i}">${icon('pin')}${esc(q.label)}</button>`).join('')}
    </div>
    <div class="suggest"></div>`;
  const input = $('input', container), list = $('.suggest', container);
  let timer = null, results = [];
  const showResults = () => {
    list.innerHTML = results.map((r, i) => `<button data-i="${i}">${icon('pin')}<span class="grow">${esc(r.label)}</span></button>`).join('')
      || (input.value.length > 3 ? '<p class="muted small" style="padding:10px 6px">Aucun résultat — précise la commune.</p>' : '');
  };
  input.addEventListener('input', () => {
    clearTimeout(timer);
    const q = input.value.trim();
    if (q.length < 4) { results = []; showResults(); return; }
    timer = setTimeout(async () => {
      try { results = await geocode(q); showResults(); } catch (e) { list.innerHTML = `<p class="muted small">${esc(e.message)}</p>`; }
    }, 450);
  });
  list.addEventListener('click', (e) => {
    const b = e.target.closest('[data-i]');
    if (!b) return;
    const r = results[+b.dataset.i];
    input.value = r.label; results = []; showResults();
    onPick(r);
  });
  if (autoSearch && value) setTimeout(() => input.dispatchEvent(new Event('input')), 50);
  $('[data-locate]', container).addEventListener('click', async () => {
    try {
      const pos = await currentPosition();
      let r = { label: 'Ma position', ...pos };
      try { r = await reverseGeocode(pos.lat, pos.lng); } catch {}
      input.value = r.label;
      onPick(r);
    } catch (e) { toast(e.message, 'error'); }
  });
  $$('[data-quick]', container).forEach((b) => b.addEventListener('click', () => {
    const q = quick[+b.dataset.quick];
    input.value = q.label; onPick(q);
  }));
}

/* ---------------- Véhicule ---------------- */
export function vehicleTypeChoices(current) {
  const ic = { ev: 'bolt', phev: 'leaf', ice: 'car' };
  return VEHICLE_TYPES.map((t) => `
    <button class="choice ${current === t.id ? 'active' : ''}" data-vtype="${t.id}">
      <span class="row-icon">${icon(ic[t.id])}</span>
      <span><b>${esc(t.label)}</b><br><span class="small muted">${esc(t.sub)}</span></span>
      <span class="check">${icon('check')}</span>
    </button>`).join('');
}

export function vehicleDetails(v) {
  if (v.type === 'ice') {
    return `<div class="notice">${icon('car')}<span>Véhicule thermique : les tournées sont optimisées sur le temps et la distance. Le coût carburant est estimé (réglable dans config.js).</span></div>`;
  }
  const isPhev = v.type === 'phev';
  return `
    <label class="field"><span>Modèle</span>
      <select name="model">${(isPhev ? [{ model: 'Hybride rechargeable', battery: 15, consumption: 19, dc: 0 }] : EV_PRESETS)
        .map((p) => `<option ${p.model === v.model ? 'selected' : ''}>${esc(p.model)}</option>`).join('')}</select>
    </label>
    <div class="grid-2" style="margin-top:14px">
      <label class="field"><span>Batterie utile (kWh)</span><input name="battery" type="number" inputmode="decimal" step="0.5" value="${v.battery}"></label>
      <label class="field"><span>Conso. (kWh/100 km)</span><input name="consumption" type="number" inputmode="decimal" step="0.1" value="${v.consumption}"></label>
    </div>
    ${isPhev ? '' : `<div class="field" style="margin-top:18px">
      <div class="slider-row"><span class="small" style="font-weight:600;color:var(--ink-2)">Charge au départ (le matin)</span><b data-out="socStart">${v.socStart} %</b></div>
      <input class="range" name="socStart" type="range" min="20" max="100" step="5" value="${v.socStart}">
    </div>
    <div class="field">
      <div class="slider-row"><span class="small" style="font-weight:600;color:var(--ink-2)">Réserve de sécurité</span><b data-out="reserve">${v.reserve} %</b></div>
      <input class="range" name="reserve" type="range" min="5" max="30" step="1" value="${v.reserve}">
    </div>
    <label class="row between" style="margin-top:16px">
      <span><b style="font-size:15px">Recharge à domicile</b><br><span class="small muted">Je pars chargé chaque matin</span></span>
      <span class="switch"><input type="checkbox" name="homeCharging" ${v.homeCharging ? 'checked' : ''}><i></i></span>
    </label>`}`;
}

/** Lie les champs véhicule au modèle v (muté en place). */
export function bindVehicle(root, v, onChange = () => {}) {
  root.addEventListener('input', (e) => {
    const el = e.target;
    if (!el.name) return;
    if (el.name === 'model') {
      const p = EV_PRESETS.find((x) => x.model === el.value);
      v.model = el.value;
      if (p) {
        v.battery = p.battery; v.consumption = p.consumption; v.dc = p.dc;
        $('[name=battery]', root).value = p.battery;
        $('[name=consumption]', root).value = p.consumption;
      }
    } else if (el.type === 'checkbox') v[el.name] = el.checked;
    else if (['battery', 'consumption', 'socStart', 'reserve'].includes(el.name)) v[el.name] = +el.value;
    const out = $(`[data-out="${el.name}"]`, root);
    if (out) out.textContent = `${el.value} %`;
    onChange(v);
  });
}

/* ---------------- Mini-carte des zones ---------------- */
export function zoneMiniMap(el, { home, interactive = false, onZone } = {}) {
  if (!window.L) { el.innerHTML = '<div class="empty"><p>Carte indisponible hors-ligne.</p></div>'; return null; }
  const map = L.map(el, { zoomSnap: 0.25, zoomControl: false, attributionControl: false, dragging: interactive, scrollWheelZoom: false, doubleClickZoom: false, touchZoom: interactive, boxZoom: false, keyboard: false });
  L.tileLayer(SERVICES.tiles, { maxNativeZoom: SERVICES.tilesMaxZoom, maxZoom: 18 }).addTo(map);
  const group = L.featureGroup().addTo(map);
  ZONES.forEach((z, i) => {
    const poly = L.polygon(z.polygon, { color: z.color, weight: 1.5, fillColor: z.color, fillOpacity: 0.22 }).addTo(group);
    poly.bindTooltip(`${i + 1}`, { permanent: true, direction: 'center', className: 'zone-label' });
    if (onZone) poly.on('click', () => onZone(z.id));
  });
  if (home) {
    L.marker([home.lat, home.lng], { icon: L.divIcon({ className: '', html: `<div class="pin-home">${icon('home')}</div>`, iconSize: [34, 34], iconAnchor: [17, 17] }) }).addTo(group);
  }
  setTimeout(() => { map.invalidateSize(); map.fitBounds(group.getBounds(), { padding: [12, 12] }); }, 60);
  return map;
}
