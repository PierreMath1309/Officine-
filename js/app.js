/* ==========================================================================
   OFFICINE — point d'entrée : navigation, menu latéral (⋯ en haut à droite),
   verrouillage, demande de charge du matin, mise à jour des horaires.
   Pour ajouter un écran : crée js/views/mon-ecran.js (fonction render),
   puis ajoute-le dans ROUTES et dans MENU.
   ========================================================================== */
import { APP, APP_VERSION } from './config.js';
import { getState } from './store.js';
import { icon, esc } from './ui.js';
import * as onboarding from './views/onboarding.js';
import * as tournee from './views/tournee.js';
import * as carte from './views/carte.js';
import * as officines from './views/officines.js';
import * as fiche from './views/fiche.js';
import * as missions from './views/missions.js';
import * as reglages from './views/reglages.js';
import * as assistant from './views/assistant.js';
import * as lock from './views/lock.js';
import { askCharge, shouldAskCharge } from './views/charge.js';
import { navUrl } from './views/tournee.js';

const ROUTES = { tournee, carte, officines, officine: fiche, missions, assistant, reglages };
const MENU = [
  { route: 'tournee',   label: 'Tournée du jour', icon: 'route' },
  { route: 'carte',     label: 'Carte du secteur', icon: 'map' },
  { route: 'officines', label: 'Officines',        icon: 'store' },
  { route: 'missions',  label: 'Missions',         icon: 'tasks' },
  { route: 'assistant', label: 'Assistant IA',     icon: 'sparkle' },
  { route: 'reglages',  label: 'Réglages',         icon: 'gear' },
];

const app = document.getElementById('app');
let cleanup = null;

export function go(path) { location.hash = `#/${path}`; }

/* ---------------- Menu latéral droit ---------------- */
const menuBtn = document.createElement('button');
menuBtn.className = 'menu-btn hidden';
menuBtn.setAttribute('aria-label', 'Menu');
menuBtn.innerHTML = '<span></span><span></span><span></span>';
document.body.appendChild(menuBtn);

const drawer = document.createElement('div');
drawer.className = 'drawer-wrap';
document.body.appendChild(drawer);

function openMenu() {
  const st = getState();
  const { route } = parse();
  const cur = route === 'officine' ? 'officines' : route;
  drawer.innerHTML = `
    <div class="drawer-backdrop" data-close></div>
    <aside class="drawer" role="dialog" aria-label="Menu">
      <header class="drawer-head">
        <img src="icons/icon-180.png" alt="">
        <div class="grow"><div class="serif" style="font-size:22px">${esc(APP.name)}</div><div class="small muted">${esc(st.profile.firstName)}</div></div>
        <button class="icon-btn round" data-close aria-label="Fermer">${icon('close')}</button>
      </header>
      <nav class="drawer-nav">
        ${MENU.map((m) => `<a href="#/${m.route}" class="${m.route === cur ? 'active' : ''}" data-close>${icon(m.icon)}<span>${m.label}</span>${icon('chevron', 'chev')}</a>`).join('')}
      </nav>
      <div class="drawer-label">Raccourcis</div>
      <div class="drawer-quick">
        ${st.profile.work ? `<a class="quick-tile" href="${navUrl(st.profile.work)}" target="_blank" rel="noopener" data-close>${icon('briefcase')}<b>Boulot</b><span>Zaventem</span></a>` : ''}
        ${st.profile.home ? `<a class="quick-tile" href="${navUrl(st.profile.home)}" target="_blank" rel="noopener" data-close>${icon('home')}<b>Maison</b><span>Domicile</span></a>` : ''}
        ${st.profile.vehicle.type !== 'ice' ? `<button class="quick-tile" data-charge>${icon('battery')}<b>${st.profile.vehicle.socStart} %</b><span>Charge</span></button>` : ''}
      </div>
      <footer class="drawer-foot small muted">Version ${APP_VERSION}</footer>
    </aside>`;
  requestAnimationFrame(() => drawer.classList.add('open'));
  document.body.classList.add('no-scroll');
}
function closeMenu() {
  drawer.classList.remove('open');
  document.body.classList.remove('no-scroll');
}
menuBtn.addEventListener('click', openMenu);
drawer.addEventListener('click', (e) => {
  if (e.target.closest('[data-charge]')) { closeMenu(); askCharge({ force: true, after: render }); return; }
  if (e.target.closest('[data-close]')) closeMenu();
});
// Glisser vers la droite pour fermer
let x0 = null;
drawer.addEventListener('touchstart', (e) => { x0 = e.touches[0].clientX; }, { passive: true });
drawer.addEventListener('touchend', (e) => { if (x0 != null && e.changedTouches[0].clientX - x0 > 70) closeMenu(); x0 = null; });

/* ---------------- Navigation ---------------- */
function parse() {
  const [route = 'tournee', ...rest] = location.hash.replace(/^#\/?/, '').split('/');
  return { route: route || 'tournee', params: rest.map(decodeURIComponent) };
}

function render() {
  cleanup?.(); cleanup = null;
  closeMenu();
  const s = getState();
  if (!s.profile.onboarded) {
    menuBtn.classList.add('hidden');
    cleanup = onboarding.render(app, { done: () => { go('tournee'); render(); setTimeout(startup, 400); } }) || null;
    return;
  }
  const { route, params } = parse();
  const view = ROUTES[route] || tournee;
  menuBtn.classList.remove('hidden');
  menuBtn.classList.toggle('on-photo', route === 'officine' || route === 'carte');
  window.scrollTo(0, 0);
  cleanup = view.render(app, { params, go, rerender: render }) || null;
}

window.addEventListener('hashchange', render);

/* ---------------- Au lancement ---------------- */
function startup() {
  if (shouldAskCharge()) askCharge({ after: render });
  reglages.syncHoursIfDue();
}

/* Verrouillage par code PIN (au lancement et après 5 min en arrière-plan) */
let hiddenAt = 0;
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { hiddenAt = Date.now(); return; }
  const p = getState().profile;
  if (p.pinHash && hiddenAt && Date.now() - hiddenAt > 5 * 60 * 1000) lock.show(startup);
  else if (hiddenAt && Date.now() - hiddenAt > 30 * 60 * 1000) startup();
});

render();
if (getState().profile.onboarded) {
  if (getState().profile.pinHash) lock.show(startup); else setTimeout(startup, 500);
}

/* Hors-ligne + mises à jour automatiques */
if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.register('sw.js').then((reg) => {
    reg.update().catch(() => {});
  }).catch(() => {});
  // Nouvelle version publiée → rechargement discret
  let reloaded = false;
  const hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (reloaded || !hadController) return;
    reloaded = true;
    if (!document.querySelector('.sheet-wrap')) location.reload();
  });
}
