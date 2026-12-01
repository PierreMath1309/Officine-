/* Saisie de la charge de la voiture le matin. La tournée en tient compte. */
import { PLANNER } from '../config.js';
import { getState, update } from '../store.js';
import { icon, $, $$, sheet, toast, haptic } from '../ui.js';

export const todayKey = () => { const d = new Date(); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; };

/** Doit-on demander la charge maintenant ? (véhicule électrique/hybride, matin, pas encore saisie aujourd'hui) */
export function shouldAskCharge() {
  const p = getState().profile;
  const h = new Date().getHours();
  return p.onboarded && p.vehicle.type !== 'ice' && p.socDate !== todayKey() && h >= 5 && h < 14;
}

function rangeKm(v, soc) {
  const winter = [10, 11, 0, 1, 2].includes(new Date().getMonth()) ? 1 + PLANNER.winterConsumptionBoost : 1;
  return Math.round(((v.battery * soc) / 100) / ((v.consumption * winter) / 100));
}

export function askCharge({ force = false, after } = {}) {
  if (!force && !shouldAskCharge()) return;
  const v = getState().profile.vehicle;
  let soc = v.socStart ?? 90;
  const hello = new Date().getHours() < 12 ? 'Bonjour' : 'Re-bonjour';
  sheet({
    title: `${hello} ☀︎`,
    body: `
      <p class="ink2" style="margin-bottom:18px">Quel est le niveau de charge de ta ${v.type === 'phev' ? 'batterie' : 'voiture'} ce matin ? Ta tournée sera calculée avec.</p>
      <div class="charge-dial">
        <div class="charge-battery"><i data-fill style="width:${soc}%"></i></div>
        <div class="charge-value"><b data-v>${soc}</b><span>%</span></div>
        <div class="small muted" data-range>≈ ${rangeKm(v, soc)} km d'autonomie</div>
      </div>
      <input class="range" type="range" min="5" max="100" step="1" value="${soc}" data-soc style="margin-top:18px">
      <div class="row" style="gap:8px;margin-top:14px;justify-content:center">
        ${[100, 90, 80, 70, 50].map((x) => `<button class="chip" data-q="${x}">${x} %</button>`).join('')}
      </div>`,
    actions: `<button class="btn ghost" data-skip style="flex:0 0 auto">Plus tard</button><button class="btn primary" data-ok>${icon('check')}C'est noté</button>`,
    onMount: (w, close) => {
      const paint = () => {
        $('[data-v]', w).textContent = soc;
        $('[data-fill]', w).style.width = `${soc}%`;
        $('[data-fill]', w).className = soc < 20 ? 'crit' : soc < 35 ? 'low' : '';
        $('[data-range]', w).textContent = `≈ ${rangeKm(v, soc)} km d'autonomie`;
        $('[data-soc]', w).value = soc;
        $('[data-soc]', w).dispatchEvent(new Event('input', { bubbles: true }));
      };
      $('[data-soc]', w).addEventListener('input', (e) => { if (+e.target.value !== soc) { soc = +e.target.value; paint(); } });
      $$('[data-q]', w).forEach((b) => b.addEventListener('click', () => { soc = +b.dataset.q; haptic(); paint(); }));
      $('[data-skip]', w).onclick = () => { update((s) => { s.profile.socDate = todayKey(); }); close(); };
      $('[data-ok]', w).onclick = () => {
        update((s) => { s.profile.vehicle.socStart = soc; s.profile.socDate = todayKey(); });
        close(); haptic(); toast(`Charge ${soc} % enregistrée`);
        after?.();
      };
    },
  });
}
