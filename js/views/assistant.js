/* Assistant IA : conversation + raccourcis (brief de visite, journée, priorités…). */
import { getState, update } from '../store.js';
import { ask, PROMPTS } from '../ai.js';
import { icon, esc, $, $$, sheet, toast, haptic } from '../ui.js';

/** Mise en forme légère du texte de l'IA (gras, listes, titres). */
export function md(text) {
  const lines = esc(text).split('\n');
  let html = '', inList = false;
  for (const raw of lines) {
    const l = raw.replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/(^|\s)\*(\S.*?)\*(?=\s|$)/g, '$1<i>$2</i>');
    const li = l.match(/^\s*(?:[-•*]|\d+[.)])\s+(.*)$/);
    if (li) { if (!inList) { html += '<ul>'; inList = true; } html += `<li>${li[1]}</li>`; continue; }
    if (inList) { html += '</ul>'; inList = false; }
    const h = l.match(/^#{1,4}\s+(.*)$/);
    if (h) html += `<h4>${h[1]}</h4>`;
    else if (l.trim()) html += `<p>${l}</p>`;
  }
  if (inList) html += '</ul>';
  return html;
}

const noKeyHtml = () => `
  <div class="card empty">
    ${icon('sparkle')}
    <h3>Active ton assistant</h3>
    <p>Ajoute ta clé Claude (Anthropic) dans Réglages › Assistant IA. Compte quelques centimes par question.</p>
    <a class="btn primary" href="#/reglages" style="margin-top:16px">Configurer</a>
  </div>`;

/** Feuille IA ponctuelle (ex. « Brief IA » depuis une fiche). */
export function aiSheet({ title, prompt, focusIds = [] }) {
  if (!getState().ai.apiKey) {
    sheet({ title: 'Assistant IA', body: noKeyHtml() });
    return;
  }
  const ctrl = new AbortController();
  sheet({
    title, tall: true,
    body: `<div class="ai-answer" data-out><div class="thinking"><span></span><span></span><span></span> L'assistant prépare ta réponse…</div></div>`,
    actions: `<button class="btn ghost" data-copy style="flex:0 0 auto" disabled>${icon('note')}Copier</button><a class="btn soft" href="#/assistant" data-close>${icon('chat')}Continuer</a>`,
    onMount: async (w) => {
      w.addEventListener('click', (e) => { if (e.target.closest('[data-close]')) ctrl.abort(); });
      const out = $('[data-out]', w);
      let text = '';
      try {
        const final = await ask([{ role: 'user', content: prompt }], {
          focusIds, signal: ctrl.signal,
          onText: (t) => { text += t; out.innerHTML = md(text); },
        });
        text = final || text;
        out.innerHTML = md(text);
        update((s) => { s.ai.history = [...s.ai.history, { role: 'user', content: prompt }, { role: 'assistant', content: text }].slice(-20); });
        const cp = $('[data-copy]', w);
        cp.disabled = false;
        cp.onclick = async () => { try { await navigator.clipboard.writeText(text); toast('Copié'); } catch { toast('Copie impossible', 'error'); } };
      } catch (e) {
        if (e.name !== 'AbortError') out.innerHTML = `<div class="notice amber">${icon('close')}<span>${esc(e.message)}</span></div>`;
      }
    },
  });
}

export function render(root) {
  let busy = false;
  let ctrl = null;

  function bubbles() {
    const h = getState().ai.history;
    if (!h.length) {
      return `<div class="ai-welcome">
        <span class="ai-orb">${icon('sparkle')}</span>
        <h3 class="serif">Que puis-je préparer pour toi ?</h3>
        <p class="muted small">Je connais ta tournée, tes officines, leurs équipes et tes missions.</p>
      </div>`;
    }
    return h.map((m) => `<div class="bubble ${m.role}">${m.role === 'assistant' ? md(m.content) : `<p>${esc(m.content)}</p>`}</div>`).join('');
  }

  function paint() {
    const st = getState();
    root.innerHTML = `
      <div class="view chat-view">
        <header class="page-head">
          <div><div class="eyebrow">Claude</div><h1 class="page-title">Assistant</h1></div>
          ${st.ai.history.length ? `<button class="icon-btn" data-clear aria-label="Nouvelle conversation">${icon('edit')}</button>` : ''}
        </header>
        ${!st.ai.apiKey ? noKeyHtml() : `
          <div class="chat" data-chat>${bubbles()}</div>
          <div class="chips prompt-chips" data-prompts>
            <button class="chip" data-p="day">${icon('route')}Ma journée</button>
            <button class="chip" data-p="priorities">${icon('flag')}Priorités de la semaine</button>
            <button class="chip" data-p="email">${icon('chat')}E-mail de suivi</button>
          </div>
          <form class="composer" data-form>
            <textarea rows="1" name="q" placeholder="Pose ta question… (micro du clavier pour dicter)"></textarea>
            <button class="icon-btn solid round" type="submit" aria-label="Envoyer">${icon('send')}</button>
          </form>`}
      </div>`;
    if (!st.ai.apiKey) return;
    const chat = $('[data-chat]', root);
    const ta = $('[name=q]', root);
    const scroll = () => window.scrollTo({ top: document.body.scrollHeight, behavior: 'smooth' });
    scroll();
    ta.addEventListener('input', () => { ta.style.height = 'auto'; ta.style.height = `${Math.min(140, ta.scrollHeight)}px`; });
    $('[data-clear]', root)?.addEventListener('click', () => { update((s) => { s.ai.history = []; }); paint(); });
    $('[data-prompts]', root).addEventListener('click', (e) => { const b = e.target.closest('[data-p]'); if (b) send(PROMPTS[b.dataset.p]()); });
    $('[data-form]', root).addEventListener('submit', (e) => { e.preventDefault(); const q = ta.value.trim(); if (q) send(q); });

    async function send(q) {
      if (busy) return;
      busy = true; haptic();
      ta.value = ''; ta.style.height = 'auto';
      const history = [...getState().ai.history, { role: 'user', content: q }];
      if (!getState().ai.history.length) chat.innerHTML = '';
      chat.insertAdjacentHTML('beforeend', `<div class="bubble user"><p>${esc(q)}</p></div><div class="bubble assistant" data-live><div class="thinking"><span></span><span></span><span></span></div></div>`);
      scroll();
      const live = $('[data-live]', chat);
      let text = '';
      ctrl = new AbortController();
      try {
        const final = await ask(history.slice(-12), { signal: ctrl.signal, onText: (t) => { text += t; live.innerHTML = md(text); } });
        text = final || text;
        update((s) => { s.ai.history = [...history, { role: 'assistant', content: text }].slice(-20); });
        live.innerHTML = md(text);
        live.removeAttribute('data-live');
      } catch (e) {
        if (e.name !== 'AbortError') { live.innerHTML = `<p style="color:var(--danger)">${esc(e.message)}</p>`; live.removeAttribute('data-live'); }
      }
      busy = false; scroll();
    }
  }

  paint();
  return () => ctrl?.abort();
}
