/* Écran de verrouillage (code PIN à 4 chiffres). */
import { getState, hashPin } from '../store.js';
import { icon } from '../ui.js';

let open = false;

export function show(onUnlock) {
  if (open) return;
  open = true;
  const el = document.createElement('div');
  el.className = 'lock';
  let pin = '';
  el.innerHTML = `
    <img src="icons/icon-180.png" alt="">
    <div class="serif" style="font-size:26px">Officine</div>
    <div class="small" style="opacity:.7">Entre ton code</div>
    <div class="pin-dots">${'<i></i>'.repeat(4)}</div>
    <div class="keypad">
      ${[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => `<button data-k="${n}">${n}</button>`).join('')}
      <button class="blank" disabled></button><button data-k="0">0</button>
      <button class="blank" data-k="del" aria-label="Effacer">${icon('back')}</button>
    </div>`;
  document.body.appendChild(el);
  const dots = el.querySelector('.pin-dots');
  const paint = () => dots.querySelectorAll('i').forEach((d, i) => d.classList.toggle('on', i < pin.length));
  el.addEventListener('click', async (e) => {
    const k = e.target.closest('[data-k]')?.dataset.k;
    if (!k) return;
    pin = k === 'del' ? pin.slice(0, -1) : (pin + k).slice(0, 4);
    paint();
    if (pin.length === 4) {
      if ((await hashPin(pin)) === getState().profile.pinHash) {
        el.style.transition = 'opacity .3s'; el.style.opacity = '0';
        setTimeout(() => { el.remove(); open = false; onUnlock?.(); }, 300);
      } else {
        dots.classList.add('shake'); navigator.vibrate?.(60);
        setTimeout(() => { dots.classList.remove('shake'); pin = ''; paint(); }, 420);
      }
    }
  });
}
