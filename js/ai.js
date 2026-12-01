/* ==========================================================================
   ASSISTANT IA — Claude (Anthropic), appelé directement depuis l'iPhone
   avec TA clé API (Réglages › Assistant IA). Aucun serveur intermédiaire.
   Le modèle et le niveau d'effort se règlent dans config.js → AI.
   ========================================================================== */
import { AI, MISSION_TYPES } from './config.js';
import { getState, getPharmacy, missionsOf } from './store.js';
import { zoneOf, zoneById } from './geo.js';
import { dayLabel, DAY_SHORT, WEEK_ORDER } from './hours.js';
import { fmtTime } from './planner.js';

let sdkPromise = null;
const loadSdk = () => (sdkPromise ||= import(AI.sdkUrl));

async function client(apiKey = getState().ai.apiKey) {
  if (!apiKey) throw new Error('Ajoute ta clé dans Réglages › Assistant IA.');
  const mod = await loadSdk();
  const Anthropic = mod.default || mod.Anthropic;
  return { Anthropic, c: new Anthropic({ apiKey, dangerouslyAllowBrowser: true, maxRetries: 2 }) };
}

function friendlyError(err, Anthropic) {
  if (Anthropic && err instanceof Anthropic.AuthenticationError) return new Error('Clé API refusée — vérifie-la dans Réglages.');
  if (Anthropic && err instanceof Anthropic.PermissionDeniedError) return new Error('Accès refusé pour cette clé.');
  if (Anthropic && err instanceof Anthropic.RateLimitError) return new Error('Trop de demandes — réessaie dans un instant.');
  if (Anthropic && err instanceof Anthropic.BadRequestError && /credit|billing/i.test(err.message)) return new Error('Crédit épuisé sur ton compte Anthropic.');
  if (Anthropic && err instanceof Anthropic.APIConnectionError) return new Error('Pas de connexion internet.');
  return new Error(err?.message || 'L\'assistant ne répond pas.');
}

/** Vérifie qu'une clé fonctionne (petite requête). */
export async function testKey(apiKey) {
  const { Anthropic, c } = await client(apiKey);
  try {
    await c.messages.create({ model: AI.model, max_tokens: 16, output_config: { effort: 'low' }, messages: [{ role: 'user', content: 'Réponds juste OK.' }] });
  } catch (e) { throw friendlyError(e, Anthropic); }
}

/* ---------------- Contexte métier envoyé à l'IA ---------------- */
const SYSTEM = `Tu es l'assistant personnel de terrain de {NAME}, sales field executive chez Redpharma (groupe IQVIA) en Belgique, secteur Hainaut et Namur Ouest.
Son métier : visiter 7 à 10 pharmacies par jour pour aider les pharmaciens à développer leur officine, vendre des produits et des services payants.
Tu l'aides à préparer ses visites, prioriser, rédiger des comptes-rendus et des messages, trouver des arguments.
Règles :
- Réponds en français, tutoie-le, ton chaleureux et professionnel.
- Sois concret et court : listes à puces, pas de longs paragraphes. Sur mobile, va droit au but.
- Appuie-toi d'abord sur les données de l'app ci-dessous. Si une info manque, dis-le simplement plutôt que d'inventer.
- Les notes personnelles sur les pharmaciens servent uniquement à créer du lien de façon respectueuse.`;

function pharmacyBlock(p, full) {
  const st = getState();
  const z = zoneById(zoneOf(p));
  const ms = missionsOf(p.id);
  const lines = [`### ${p.name} — ${[p.address, p.zip, p.city].filter(Boolean).join(', ')}${z ? ` (zone ${z.short})` : ''}`];
  lines.push(`Segment ${p.segment || 'B'}${p.potential ? `, potentiel ${p.potential} €/an` : ''}, dernière visite : ${p.lastVisit ? new Date(p.lastVisit).toLocaleDateString('fr-BE') : 'jamais'}`);
  if (full) {
    lines.push(`Horaires : ${WEEK_ORDER.map((d) => `${DAY_SHORT[d]} ${dayLabel(p.hours, d)}`).join(' | ')}`);
    if (p.staff?.length) lines.push('Équipe :\n' + p.staff.map((s) => `- ${s.name} (${s.role || '—'})${st.ai.includePersonal && s.notes ? ` — ${s.notes}` : ''}`).join('\n'));
    if (p.products?.length) lines.push('Meilleures ventes : ' + [...p.products].sort((a, b) => b.level - a.level).map((x) => `${x.name} [${x.range}] ${x.level}/5`).join(', '));
    if (p.notes) lines.push(`Notes : ${p.notes}`);
    const v = (p.visits || []).slice(0, 3);
    if (v.length) lines.push('Dernières visites :\n' + v.map((x) => `- ${new Date(x.date).toLocaleDateString('fr-BE')}${x.orderAmount ? ` (commande ${x.orderAmount} €)` : ''} : ${x.notes || '—'}`).join('\n'));
  }
  if (ms.length) lines.push('Missions ouvertes :\n' + ms.map((m) => `- [${['', 'normale', 'haute', 'URGENTE'][m.priority]}] ${m.title} (${MISSION_TYPES.find((t) => t.id === m.type)?.label || m.type}, ~${m.value} €${m.due ? `, échéance ${m.due}` : ''})`).join('\n'));
  return lines.join('\n');
}

/** Construit le contexte : profil, tournée du jour, officines pertinentes. */
export function buildContext({ focusIds = [], question = '' } = {}) {
  const st = getState();
  const parts = [];
  const v = st.profile.vehicle;
  parts.push(`Aujourd'hui : ${new Date().toLocaleDateString('fr-BE', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}.`);
  parts.push(`Véhicule : ${v.type === 'ev' ? `électrique ${v.model}, charge ${v.socStart} %` : v.type === 'phev' ? 'hybride rechargeable' : 'thermique'}. Domicile : ${st.profile.home?.label || '—'}. Bureau : ${st.profile.work?.address || '—'}.`);

  const plan = st.plan;
  const opt = plan?.options?.find((o) => o.id === plan.chosen);
  const planIds = [];
  if (opt) {
    const stops = opt.steps.filter((s) => s.type === 'visit').map((s, i) => { planIds.push(s.pharmacyId); return `${i + 1}. ${fmtTime(s.start)} ${getPharmacy(s.pharmacyId)?.name || '?'}${plan.visited?.[s.pharmacyId] ? ' (faite)' : ''}`; });
    parts.push(`Tournée prévue (${plan.day}, « ${opt.title} ») :\n${stops.join('\n')}\nRetour prévu ${fmtTime(opt.metrics.end)}, ${Math.round(opt.metrics.driveKm)} km.`);
  }

  const q = question.toLowerCase();
  const mentioned = st.pharmacies.filter((p) => {
    const words = `${p.name} ${p.city}`.toLowerCase().replace(/pharmacie|\(exemple\)/g, '').split(/[\s,'-]+/).filter((w) => w.length > 3);
    return words.some((w) => q.includes(w));
  }).map((p) => p.id);
  const fullIds = new Set([...focusIds, ...planIds, ...mentioned]);
  const full = st.pharmacies.filter((p) => fullIds.has(p.id));
  const urgent = st.pharmacies.filter((p) => !fullIds.has(p.id) && missionsOf(p.id).length).slice(0, 40);
  if (full.length) parts.push('## Officines détaillées\n' + full.map((p) => pharmacyBlock(p, true)).join('\n\n'));
  if (urgent.length) parts.push('## Autres officines avec missions ouvertes\n' + urgent.map((p) => pharmacyBlock(p, false)).join('\n\n'));
  parts.push(`Répertoire : ${st.pharmacies.length} officines au total.`);
  return parts.join('\n\n');
}

/**
 * Pose une question (ou continue une conversation) en streaming.
 * @param {Array} messages  [{role:'user'|'assistant', content:string}]
 * @param {(t:string)=>void} onText  reçoit le texte au fil de l'eau
 */
export async function ask(messages, { focusIds = [], onText = () => {}, signal } = {}) {
  const { Anthropic, c } = await client();
  const st = getState();
  const lastQ = [...messages].reverse().find((m) => m.role === 'user')?.content || '';
  const context = buildContext({ focusIds, question: lastQ });
  try {
    const stream = c.beta.messages.stream({
      model: AI.model,
      max_tokens: AI.maxTokens,
      output_config: { effort: AI.effort },
      // Si Claude Opus refuse une demande, un autre modèle prend le relais automatiquement.
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      system: [
        { type: 'text', text: SYSTEM.replace('{NAME}', st.profile.firstName || 'l\'utilisateur') },
        { type: 'text', text: `# Données de l'app\n${context}`, cache_control: { type: 'ephemeral' } },
      ],
      messages,
    }, { signal });
    stream.on('text', onText);
    const msg = await stream.finalMessage();
    if (msg.stop_reason === 'refusal') throw new Error('L\'assistant n\'a pas pu répondre à cette demande. Reformule-la.');
    return msg.content.filter((b) => b.type === 'text').map((b) => b.text).join('');
  } catch (e) {
    if (e.name === 'AbortError') throw e;
    throw friendlyError(e, Anthropic);
  }
}

/* Raccourcis prêts à l'emploi */
export const PROMPTS = {
  brief: (p) => `Prépare ma visite chez ${p.name} : 1) qui je vais voir et un mot d'accroche personnel pour chacun, 2) les 3 sujets à pousser vu leurs ventes et mes missions, 3) une question d'ouverture, 4) une objection probable et ma réponse. Format très court.`,
  day: () => 'Résume ma journée en 5 lignes : ordre des visites, objectif clé de chacune, et ce à quoi je dois faire attention (horaires, recharge, trafic).',
  priorities: () => 'Quelles officines devrais-je prioriser cette semaine et pourquoi ? Donne un top 5 avec une phrase chacun.',
  report: (p, notes) => `Mets en forme ce compte-rendu de visite chez ${p.name}, en points clairs (contexte, ce qui a été dit, engagements, prochaine étape) : ${notes}`,
  email: () => 'Rédige un court e-mail de suivi professionnel au pharmacien de ma dernière visite, avec les prochaines étapes.',
};
