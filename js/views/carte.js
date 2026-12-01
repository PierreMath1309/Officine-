/* Carte du secteur : 5 parcelles, officines, domicile, tournée du jour, bornes. */
import { ZONES, SERVICES } from '../config.js';
import { getState, update, getChargers, setChargers, missionsOf } from '../store.js';
import { zoneOf, zoneById, routeGeometry, fetchOsmChargers, currentPosition } from '../geo.js';
import { icon, esc, $, toast } from '../ui.js';
import { fmtTime } from '../planner.js';
import { navUrl } from './tournee.js';

let lastView = null; // garde le zoom entre deux visites de l'écran

export function render(root, { go }) {
  root.innerHTML = `
    <div class="view map-view">
      <div id="map"></div>
      <div class="map-overlay">
        <div class="chips" data-zones>
          <button class="chip active" data-z="all">Tout le secteur</button>
          ${ZONES.map((z, i) => `<button class="chip" data-z="${z.id}"><span class="dot" style="background:${z.color}"></span>${i + 1} · ${esc(z.short)}</button>`).join('')}
        </div>
      </div>
      <div class="map-legend hidden" data-legend></div>
      <div class="map-fabs">
        <button class="icon-btn wide" data-work title="Boulot">${icon('briefcase')}<span>Boulot</span></button>
        <button class="icon-btn" data-route title="Tournée">${icon('route')}</button>
        <button class="icon-btn" data-chargers title="Bornes">${icon('bolt')}</button>
        <button class="icon-btn" data-locate title="Ma position">${icon('locate')}</button>
      </div>
    </div>`;

  if (!window.L) {
    $('#map', root).innerHTML = `<div class="empty" style="padding-top:140px">${icon('map')}<h3>Carte hors-ligne</h3><p>Reconnecte-toi pour afficher la carte.</p></div>`;
    return;
  }

  const st = getState();
  const map = L.map('map', { zoomControl: false, attributionControl: true, zoomSnap: 0.25 }).setView([50.45, 4.0], 9);
  L.tileLayer(SERVICES.tiles, { maxNativeZoom: SERVICES.tilesMaxZoom, maxZoom: 18, attribution: SERVICES.tilesAttribution }).addTo(map);
  map.createPane('labels'); map.getPane('labels').style.zIndex = 450; map.getPane('labels').style.pointerEvents = 'none';
  L.tileLayer(SERVICES.tilesLabels, { maxNativeZoom: SERVICES.tilesMaxZoom, maxZoom: 18, pane: 'labels' }).addTo(map);

  // Parcelles
  const zoneLayers = {};
  ZONES.forEach((z, i) => {
    const poly = L.polygon(z.polygon, { color: z.color, weight: 1.6, fillColor: z.color, fillOpacity: 0.12 }).addTo(map);
    poly.bindTooltip(`${i + 1} · ${z.short}`, { permanent: true, direction: 'center', className: 'zone-label' });
    zoneLayers[z.id] = poly;
  });

  // Domicile
  if (st.profile.home) {
    L.marker([st.profile.home.lat, st.profile.home.lng], {
      icon: L.divIcon({ className: '', html: `<div class="pin-home">${icon('home')}</div>`, iconSize: [34, 34], iconAnchor: [17, 17] }),
      zIndexOffset: 1000,
    }).addTo(map).bindPopup(`<b>Domicile</b><br>${esc(st.profile.home.label)}`);
  }

  // Bureau (Zaventem)
  const work = st.profile.work;
  let workMarker = null;
  if (work?.lat) {
    workMarker = L.marker([work.lat, work.lng], {
      icon: L.divIcon({ className: '', html: `<div class="pin-home pin-work">${icon('briefcase')}</div>`, iconSize: [34, 34], iconAnchor: [17, 17] }),
      zIndexOffset: 1000,
    }).addTo(map).bindPopup(`<b>Bureau</b><br>${esc(work.address || work.label)}<br><a href="${navUrl(work)}" target="_blank" rel="noopener" style="display:inline-block;margin-top:8px;font-weight:700">Itinéraire →</a>`);
  }
  $('[data-work]', root).onclick = () => {
    if (!workMarker) { toast('Ajoute l\'adresse du bureau dans Réglages', 'error'); return; }
    const pts = [[work.lat, work.lng]];
    if (st.profile.home) pts.push([st.profile.home.lat, st.profile.home.lng]);
    map.fitBounds(L.latLngBounds(pts), { padding: [70, 70] });
    workMarker.openPopup();
    window.open(navUrl(work), '_blank');
  };

  // Officines
  const pharmLayer = L.layerGroup().addTo(map);
  st.pharmacies.filter((p) => p.lat != null).forEach((p) => {
    const z = zoneById(zoneOf(p));
    const open = missionsOf(p.id).length;
    const m = L.circleMarker([p.lat, p.lng], {
      radius: open ? 7 : 5.5, color: '#fff', weight: 1.6, fillColor: z?.color || '#889A8D', fillOpacity: 0.95,
    }).addTo(pharmLayer);
    m.bindPopup(`<b>${esc(p.name)}</b><br><span style="color:#889A8D">${esc([p.address, p.city].filter(Boolean).join(', '))}</span>
      ${open ? `<br><span style="color:#3F8F33;font-weight:600">${open} mission${open > 1 ? 's' : ''} ouverte${open > 1 ? 's' : ''}</span>` : ''}
      <br><a href="#/officine/${p.id}" style="display:inline-block;margin-top:8px;font-weight:700">Ouvrir la fiche →</a>`);
  });

  // Tournée du jour
  const routeLayer = L.layerGroup();
  let routeOn = false;
  const plan = st.plan;
  const opt = plan?.options.find((o) => o.id === plan.chosen);
  async function showRoute(fit = true) {
    if (!opt) { toast('Calcule d\'abord une tournée', 'error'); return; }
    routeLayer.clearLayers();
    let geom = opt.geometry;
    if (!geom) {
      geom = await routeGeometry(opt.points);
      update((s) => { const o = s.plan.options.find((x) => x.id === opt.id); if (o) o.geometry = geom; });
    }
    L.polyline(geom, { color: '#1B4523', weight: 7, opacity: 0.18 }).addTo(routeLayer);
    L.polyline(geom, { color: '#3F8F33', weight: 3.5, opacity: 0.95 }).addTo(routeLayer);
    let n = 0;
    for (const s of opt.steps) {
      if (s.type === 'visit') {
        n++;
        L.marker([s.lat, s.lng], { icon: L.divIcon({ className: '', html: `<div class="pin-num">${n}</div>`, iconSize: [26, 26], iconAnchor: [13, 13] }), zIndexOffset: 900 })
          .addTo(routeLayer).on('click', () => go(`officine/${s.pharmacyId}`));
      } else if (s.type === 'charge' && s.lat != null) {
        L.marker([s.lat, s.lng], { icon: L.divIcon({ className: '', html: `<div class="pin-charge">${icon('bolt')}</div>`, iconSize: [24, 24], iconAnchor: [12, 12] }) }).addTo(routeLayer);
      }
    }
    routeLayer.addTo(map);
    if (fit) map.fitBounds(L.latLngBounds(geom), { padding: [60, 60] });
    const leg = $('[data-legend]', root);
    leg.classList.remove('hidden');
    leg.innerHTML = `<b>${esc(opt.title)}</b><br>${opt.metrics.stops} visites · ${Math.round(opt.metrics.driveKm)} km · retour ${fmtTime(opt.metrics.end)}`;
    routeOn = true;
    $('[data-route]', root).classList.add('on');
  }
  function hideRoute() {
    map.removeLayer(routeLayer); routeOn = false;
    $('[data-route]', root).classList.remove('on');
    $('[data-legend]', root).classList.add('hidden');
  }
  $('[data-route]', root).onclick = () => (routeOn ? hideRoute() : showRoute(true));

  // Bornes
  const chargerLayer = L.layerGroup();
  let chargersOn = false;
  $('[data-chargers]', root).onclick = async () => {
    const btn = $('[data-chargers]', root);
    if (chargersOn) { map.removeLayer(chargerLayer); chargersOn = false; btn.classList.remove('on'); return; }
    let list = getChargers()?.list;
    if (!list) {
      toast('Chargement des bornes…');
      try { list = await fetchOsmChargers(); setChargers(list); } catch (e) { toast(e.message, 'error'); return; }
    }
    chargerLayer.clearLayers();
    list.filter((c) => c.fast).forEach((c) => {
      L.circleMarker([c.lat, c.lng], { radius: 4.5, color: '#fff', weight: 1, fillColor: '#BF9F5E', fillOpacity: 1 })
        .bindPopup(`<b>${esc(c.name)}</b><br>${esc(c.operator)} · ${Math.round(c.kw)} kW`).addTo(chargerLayer);
    });
    chargerLayer.addTo(map); chargersOn = true; btn.classList.add('on');
    toast(`${list.filter((c) => c.fast).length} bornes rapides affichées`);
  };

  // Position
  let meMarker = null;
  $('[data-locate]', root).onclick = async () => {
    try {
      const p = await currentPosition();
      meMarker?.remove();
      meMarker = L.circleMarker([p.lat, p.lng], { radius: 8, color: '#fff', weight: 3, fillColor: '#2F7FE0', fillOpacity: 1 }).addTo(map);
      map.setView([p.lat, p.lng], 13);
    } catch (e) { toast(e.message, 'error'); }
  };

  // Filtre zones
  $('[data-zones]', root).onclick = (e) => {
    const b = e.target.closest('[data-z]'); if (!b) return;
    root.querySelectorAll('[data-z]').forEach((x) => x.classList.toggle('active', x === b));
    const id = b.dataset.z;
    ZONES.forEach((z) => zoneLayers[z.id].setStyle({ fillOpacity: id === 'all' || id === z.id ? 0.14 : 0.03, opacity: id === 'all' || id === z.id ? 1 : 0.35 }));
    if (id === 'all') map.fitBounds(L.featureGroup(Object.values(zoneLayers)).getBounds(), { padding: [20, 20] });
    else map.fitBounds(zoneLayers[id].getBounds(), { padding: [30, 30] });
  };

  const restore = lastView;
  requestAnimationFrame(() => {
    map.invalidateSize();
    if (restore) map.setView(restore.c, restore.z);
    else map.fitBounds(L.featureGroup(Object.values(zoneLayers)).getBounds(), { padding: [16, 16] });
    if (opt) showRoute(!restore);
  });

  return () => { lastView = { c: map.getCenter(), z: map.getZoom() }; map.remove(); };
}
