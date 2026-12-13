'use strict';
// ÉCRANS : relie le moteur au prototype. Les interviews réelles ont une propriété « rec » ; les autres sont des exemples.

// Téléphone : fenêtre étroite, OU écran tactile dont le plus petit côté fait au plus 500 px (un iPhone ouvert directement en paysage
// reste un téléphone pour toute la session). Un ordinateur à souris n'est jamais compté comme téléphone par la 2e règle.
const PHONE = typeof matchMedia === 'function' && (matchMedia('(max-width: 500px)').matches
  || (matchMedia('(pointer: coarse)').matches && typeof screen === 'object' && Math.min(screen.width, screen.height) <= 500));
// 7 déc. 2026 (demande) : une phrase pensée pour l’iPhone et sa version pour l’ordinateur (PHONE faux). Sur l’iPhone, rien ne change.
// Seules les phrases d’explication et les messages passent par ici : jamais un titre ni le libellé d’un bouton.
const selon = (iphone, ordi) => PHONE ? iphone : ordi;
// 7 déc. 2026 (demande) : sur un Mac, l'appareil s'appelle « MacBook » (l'utilisateur n'a qu'un MacBook ; un Mac ne dit pas son modèle).
const APPAREIL = PHONE ? 'iPhone' : /Macintosh/.test(navigator.userAgent) ? 'MacBook' : 'ordinateur';
const LE_APPAREIL = APPAREIL === 'iPhone' ? 'L’iPhone' : `Le ${APPAREIL}`, DU_APPAREIL = APPAREIL === 'iPhone' ? 'de l’iPhone' : `du ${APPAREIL}`;
// 8 déc. 2026 (relecture) : « l’iPhone » / « le MacBook » au milieu d'une phrase ; « touchez » sur l'iPhone, « cliquez sur » sur l'ordinateur
// (phrases seulement, jamais un bouton) ; sur l'ordinateur, pas de mode Avion.
const le_appareil = LE_APPAREIL[0].toLowerCase() + LE_APPAREIL.slice(1);
const touchez = PHONE ? 'touchez' : 'cliquez sur', Touchez = PHONE ? 'Touchez' : 'Cliquez sur';
const AVION_OFF = selon(' (mode Avion désactivé)', ' (connexion Internet nécessaire)');
const MODELS = {
  // [identifiant, nom, description : 3 lignes au plus sur un téléphone, la même partout]
  // 7 déc. 2026 (demande, soir) : ordre Groq, ElevenLabs, puis l'ordinateur ; même titre que sur l'iPhone : « Via mon ordinateur (confidentiel) » (demande : ne pas toucher aux titres).
  voice: [
    // 8 déc. 2026 (demande) : descriptions raccourcies, choisies par l'utilisateur (maquettes/textes-avant-apres-2026-12-07.html, lignes 1, 2, 12, 13).
    // Les titres ne changent pas. Lignes 2 et 12 : textes écrits par l'utilisateur lui-même (12 sans emoji, tel quel) ; 13 : « MacBook » = APPAREIL.
    ['groq', 'Via Groq (service tiers)', '⚡ Gratuit et rapide : une heure en moins d’une minute. Distingue mal les voix. Son envoyé aux États-Unis.'],
    ['scribe', 'Via ElevenLabs (service tiers)', '🎯 Plus précis, distingue les voix. Limité à 4 h 30 de transcription par mois. Son envoyé aux États-Unis ; confidentialité à activer dans votre compte.'],
    ...(PHONE ? [['computer', 'Via mon ordinateur (confidentiel)', 'Le son part vers votre Mac par AirDrop ; c’est lui qui transcrit via un modèle local, rien ne va sur Internet. Temps de transcription = 3 fois la durée de l’audio.']] : [['local', 'Via mon ordinateur (confidentiel)', `🔒 Confidentiel : votre ${APPAREIL} transcrit lui-même, rien n’est envoyé. Un téléchargement la première fois (environ 250 Mo). Temps de transcription = 3 fois la durée de l’audio.`]])],
};
// 9 déc. 2026 (demande) : l'écran « Analyse » (V.ia : résumé, titre, citations, question à un petit modèle de langage sur l'appareil),
// relié à aucun bouton, est supprimé avec ce qui ne servait qu'à lui (TASKS, MODELS.text, analyse, la tâche « ask » du calcul…).
// Les résultats déjà gardés dans une interview (rec.ai) restent dans les données, les copies et les exports (moteur/sauvegarde.js).

const Reel = window.Reel = { job: null, warn: '', examples: true, settings: { demo: true, places: true, voice: 'groq' } };
try { Object.assign(Reel.settings, JSON.parse(localStorage.getItem('a-voix-haute') || '{}')); } catch (e) {}
// 2 déc. 2026 : la transcription en ligne (Groq) devient le choix par défaut, une fois, y compris pour un réglage déjà enregistré.
if (!(Reel.settings.v >= 2) || !(Reel.settings.voice === 'auto' || MODELS.voice.some(m => m[0] === Reel.settings.voice))) Reel.settings.voice = 'groq';
// 11 déc. 2026 (demande) : ElevenLabs devient la transcription par défaut, une fois ; ensuite, le choix fait dans les Réglages
// (ElevenLabs, Groq ou « auto » : 2 personnes → Groq, 3 et plus → ElevenLabs ; voir P16.suggereT, moteur/p16.js). Résumé : Reel.settings.resume.
if (!(Reel.settings.v >= 5)) Reel.settings.voice = 'scribe';
if (!['groq', 'scribe', 'auto'].includes(Reel.settings.voice)) Reel.settings.voice = 'scribe';
if (!['groq', 'local'].includes(Reel.settings.resume)) Reel.settings.resume = 'groq';
// Les interviews de démonstration et la photo du lieu (Wikipédia) restent toujours actives : leurs interrupteurs ont été
// retirés des Réglages à la demande du propriétaire, qui veut garder les deux (2 déc. 2026).
// 6 déc. 2026 (demande) : plus d'interviews de démonstration. Seule l'adresse « ?demo » les remontre (essais d'écran).
Reel.settings.demo = /[?&]demo\b/.test(location.search); Reel.settings.places = true; Reel.settings.v = 5;
if (Reel.settings.dark) document.body.classList.add('dark');
// La clé Groq est saisie dans Réglages et ne quitte cet appareil que pour appeler Groq. Elle n'est jamais dans le code.
// Les deux services en ligne. Chaque clé est saisie dans Réglages, gardée sur cet appareil, jamais dans le code.
const ONLINE = {
  groq: { name: 'Groq', store: 'a-voix-haute.groq', url: 'https://api.groq.com/openai/v1/audio/transcriptions', max: 24 * 1024 * 1024,
    hint: 'gsk_…', faut: 'Il faut d’abord une clé, gratuite chez Groq.',
    // 7 déc. 2026 (demande) : sur l’ordinateur, la phrase pensée pour l’iPhone est remplacée (selon, moteur/ecrans.js).
    // 8 déc. 2026 (demande) : fiche raccourcie (choix de l'utilisateur, ligne 3) ; « l’appareil » = l’iPhone ou le MacBook.
    info: `<b>Ce que Groq reçoit.</b> Le son seulement ; sujet, lieu et noms restent sur ${le_appareil}.<br><br><b>Vos données.</b> Service tiers aux États-Unis. Groq n’entraîne pas d’IA avec, et ne garde le son qu’en cas de panne ou d’abus (30 jours au plus) ; le réglage conseillé dans les instructions supprime cette exception.<br><br><b>Qui parle.</b> Après la transcription, l’appli écoute le son sur votre appareil pour proposer qui parle (18 Mo la première fois, environ 15 min par heure de son). Gardez la page ouverte.<br><br><span class="small">Outils : modèle WeSpeaker ResNet34-LM (licence CC BY 4.0) et ONNX Runtime Web (Microsoft, licence MIT).</span>`,
    steps: ['Ouvrez <a class="textlink" href="https://console.groq.com" target="_blank" rel="noopener">console.groq.com</a> et créez un compte gratuit.', `Dans le menu, ${touchez} « API Keys », puis « Create API Key ».`, 'Copiez la clé affichée : elle commence par « gsk_ » et n’est montrée qu’une fois.', `Collez-la ci-dessous, puis ${touchez} « Enregistrer la clé » : l’appli la vérifie aussitôt${AVION_OFF}.`, 'Conseillé : sur console.groq.com, dans « Settings », ouvrez « Data Controls » et activez « Zero Data Retention » : Groq ne garde alors plus rien du son ni du texte.'],
    auth: key => ({ Authorization: `Bearer ${key}` }), check: 'https://api.groq.com/openai/v1/models' },
  scribe: { name: 'ElevenLabs', store: 'a-voix-haute.eleven', url: 'https://api.elevenlabs.io/v1/speech-to-text', max: 0,
    hint: 'sk_…', faut: 'Il faut d’abord une clé (compte gratuit possible).',
    // 8 déc. 2026 (demande) : fiche raccourcie (choix de l'utilisateur, ligne 4).
    info: 'Le plus précis ; il distingue les voix. Environ une minute par heure d’interview. 4 h 30 gratuites par mois (usage non professionnel), payant au-delà.<br><br><b>Vos données.</b> Envoyées à un service tiers, qui les conserve. Sans le réglage de la dernière étape des instructions, elles peuvent servir à entraîner ses modèles.',
    steps: ['Ouvrez <a class="textlink" href="https://elevenlabs.io" target="_blank" rel="noopener">elevenlabs.io</a> et créez un compte.', 'Ouvrez votre profil, puis « API Keys » et « Create API Key ». Si des permissions sont demandées, autorisez « Speech to Text ».', 'Copiez la clé affichée : elle commence par « sk_ » et n’est montrée qu’une fois.', `Collez-la ci-dessous, puis ${touchez} « Enregistrer la clé » : l’appli la vérifie aussitôt${AVION_OFF}.`, 'Dans votre compte ElevenLabs, ouvrez « Data use » et désactivez l’entraînement sur vos données.'],
    auth: key => ({ 'xi-api-key': key }), check: 'https://api.elevenlabs.io/v1/speech-to-text' }
};
// 11 déc. 2026 (demande) : une clé ElevenLabs de secours, facultative, gardée comme la première (même mémoire de l'appareil).
// Si la clé principale est refusée ou à court de crédit, l'appli demande (Oui / Non) avant de refaire le même envoi avec celle-ci.
ONLINE.scribe2 = { ...ONLINE.scribe, store: 'a-voix-haute.eleven2', secours: true };
const keyOf = svc => { try { return (localStorage.getItem(ONLINE[svc].store) || '').trim(); } catch (e) { return ''; } };
const groqKey = () => keyOf('groq');
// Un service est utilisable s'il a une clé ; pour ElevenLabs, la clé de secours suffit.
const aCle = svc => !!keyOf(svc) || (svc === 'scribe' && !!keyOf('scribe2'));
// Ce refus vient-il de la clé (refusée, droits, crédit épuisé) ? Alors la clé de secours peut servir. Rend la raison en clair, sinon ''.
// Pas pour une panne, un réseau coupé ou un son refusé (400, 422, 413…). Le texte du service est lu sur une copie : il reste lisible ensuite.
// La question « utiliser la 2e clé ? » : posée en bas de l'écran, juste au-dessus des boutons du bas. Rend true (Oui) ou false (Non).
// Arrêter la transcription vaut Non. Le texte ne contient jamais la clé.
const demandeCle = (job, texte) => new Promise(res => {
  const fin = v => { if (Reel.demandeCle && Reel.demandeCle.fin === fin) { Reel.demandeCle = null; placeDemandeCle(); res(v); } };
  Reel.demandeCle = { texte, fin };
  job.abort.signal.addEventListener('abort', () => fin(false));
  placeDemandeCle();
});
function placeDemandeCle() {
  let d = document.getElementById('demande-cle'); const q = Reel.demandeCle;
  if (!q) { if (d) d.remove(); return; }
  if (!d) { d = document.createElement('div'); d.id = 'demande-cle'; d.setAttribute('aria-live', 'assertive'); document.body.appendChild(d);
    d.style.cssText = 'position:fixed;z-index:60;box-sizing:border-box;padding:14px 16px;border-radius:14px;background:var(--card,#fff);color:var(--ink);border:1px solid var(--line);box-shadow:0 10px 28px rgba(0,0,0,.18);font-size:15px'; }
  // Une question (Oui / Non), ou une simple information après coup (OK).
  if (d.dataset.t !== q.texte) { d.dataset.t = q.texte; d.setAttribute('role', q.info ? 'status' : 'alertdialog');
    d.innerHTML = `<p style="margin:0 0 10px;font-weight:600;line-height:1.35">${esc(q.texte)}</p><span style="display:flex;gap:8px">${q.info ? '<button class="btn" data-act="cleNon" style="flex:1">OK</button>' : '<button class="btn" data-act="cleOui" style="flex:1">Oui</button><button class="btn soft" data-act="cleNon" style="flex:1">Non</button>'}</span>`; }
  // La colonne de l'interview (à droite sur l'ordinateur), et le plus haut des éléments collés en bas de cette colonne.
  const col = document.querySelector('.droite') || document.querySelector('.screen') || document.body, c = col.getBoundingClientRect();
  const bas = [...col.querySelectorAll('.p16r-pied, nav.tabs, .tabs')].map(e => e.getBoundingClientRect()).filter(b => b.height && b.top > c.top + c.height / 2).reduce((m, b) => Math.min(m, b.top), Math.min(c.bottom, innerHeight));
  Object.assign(d.style, { left: (c.left + 16) + 'px', width: (c.width - 32) + 'px', bottom: (innerHeight - bas + 10) + 'px' });
}
{ const avant = draw; draw = (...a) => { const out = avant(...a); if (Reel.demandeCle || document.getElementById('demande-cle')) placeDemandeCle(); return out; }; }
addEventListener('resize', () => { if (Reel.demandeCle) placeDemandeCle(); });
async function raisonCle(r) {
  if (![401, 402, 403, 429].includes(r.status)) return '';
  let t = ''; try { t = await r.clone().text(); } catch (e) { /* réponse sans texte */ }
  if (r.status === 402 || /quota|credit|insufficient|payment/i.test(t)) return 'crédit épuisé';
  if (r.status === 429) return '';   // simple limite de vitesse : la même pour les deux clés, on attend
  if (/missing_permission/i.test(t)) return 'droits insuffisants';
  return r.status === 401 ? 'clé invalide' : 'clé bloquée';
}
// 4 déc. 2026 (audit d'usage) : « ✓ Activée » seulement si le service a accepté la clé. 'ok', 'attente' (pas encore vérifiée) ou 'refus'.
// Une clé sans mention n'a jamais été vérifiée : « Activée, non testée » (4 déc. 2026, demande : testée en vert, non testée en orange).
const etatCle = svc => !keyOf(svc) ? '' : (Reel.settings.cles || {})[svc] || 'attente';
const noteCle = (svc, v) => { if (etatCle(svc) !== v) { Reel.settings.cles = { ...Reel.settings.cles, [svc]: v }; remember(); } };
// 11 déc. 2026 (demande) : le temps transcrit avec chaque clé (ElevenLabs principale, ElevenLabs de secours, Groq), compté sur cet appareil.
// La clé n'est jamais gardée ici : seulement son empreinte (un court calcul tiré de la clé, qui ne permet pas de la retrouver). Clé changée → compteur à zéro.
// ElevenLabs : le crédit réel du compte est lu (GET /v1/user/subscription, gratuit, aucun son envoyé) au test de la clé et après une transcription ;
// jamais tout seul à l'ouverture (règle : rien ne part seul). Groq n'a pas de solde : ses en-têtes de limite (x-ratelimit-*) sont gardés s'il les envoie.
const USAGE = 'a-voix-haute.usage';
const empreinte = k => { let h = 0x811c9dc5; for (let i = 0; i < k.length; i++) { h ^= k.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return h.toString(36); };
const moisIci = () => { const d = new Date(); return d.getFullYear() + '-' + (d.getMonth() + 1); };
const Compte = {
  lire() { try { return JSON.parse(localStorage.getItem(USAGE) || '{}') || {}; } catch (e) { return {}; } },
  de(svc) { const k = keyOf(svc); if (!k) return null; const u = Compte.lire()[svc], fp = empreinte(k); if (u && u.fp === fp) { if (!u.depuis) { u.depuis = Date.now(); Compte.pose(svc, u); } return u; }
    const n = { fp, sec: 0, mois: moisIci(), secMois: 0, depuis: Date.now() }; Compte.pose(svc, n); return n; },
  // 11 déc. 2026 (demande) : « Remettre à zéro » repart de maintenant (le crédit lu chez ElevenLabs et la limite Groq sont gardés).
  zero(svc) { const u = Compte.de(svc); if (!u) return; u.sec = 0; u.secMois = 0; u.mois = moisIci(); u.depuis = Date.now(); Compte.pose(svc, u); },
  pose(svc, u) { const t = Compte.lire(); t[svc] = u; try { localStorage.setItem(USAGE, JSON.stringify(t)); } catch (e) { /* sans mémoire */ } },
  // 12 déc. 2026 (demande : comparer avec les consoles des services) : chaque usage est noté avec son heure (ev : { t, sec } ou { t, tok }),
  // pour compter depuis la date de renouvellement choisie. 1 000 notes au plus par clé.
  note(svc, e) { const u = Compte.de(svc); if (!u) return; u.ev = Compte.evs(u).concat({ t: Date.now(), ...e }).slice(-1000); Compte.pose(svc, u); },
  evs: u => Array.isArray(u.ev) ? u.ev : u.sec > 0 ? [{ t: u.depuis || Date.now(), sec: u.sec }] : [],
  ajoute(svc, sec) { const u = Compte.de(svc); if (!u || !(sec > 0)) return; u.ev = Compte.evs(u).concat({ t: Date.now(), sec }).slice(-1000);   // avant u.sec += sec : sinon l'ancien total serait compté deux fois
    if (u.mois !== moisIci()) { u.mois = moisIci(); u.secMois = 0; } u.sec += sec; u.secMois += sec; Compte.pose(svc, u); },
  jetons(svc, n) { if (n > 0) Compte.note(svc, { tok: Math.round(n) }); },
  // Début de la période en cours : le dernier « jour J » du mois passé (J = jour de la date de renouvellement saisie) ; sans date saisie,
  // la date de renouvellement lue chez ElevenLabs ; sinon le jour où la clé a été ajoutée.
  debut(u) { const iso = u.renouv || (u.credit && u.credit.reset ? new Date(u.credit.reset * 1000).toISOString().slice(0, 10) : '');
    if (!iso) return u.depuis || Date.now();
    const j = +iso.slice(8, 10), n = new Date(), jour = (a, m) => new Date(a, m, Math.min(j, new Date(a, m + 1, 0).getDate()));
    let d = jour(n.getFullYear(), n.getMonth()); if (d > n) d = jour(n.getFullYear(), n.getMonth() - 1); return d.getTime(); },
  renouv(svc, iso) { const u = Compte.de(svc); if (!u) return; if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) u.renouv = iso; else delete u.renouv; Compte.pose(svc, u); },
  limites(svc, r) { const h = {}; try { r.headers.forEach((v, n) => { if (/^x-ratelimit-/i.test(n)) h[n.toLowerCase()] = v; }); } catch (e) { return; }
    if (!Object.keys(h).length) return; const u = Compte.de(svc); if (!u) return; u.lim = { ...h, at: Date.now() }; Compte.pose(svc, u); },
  async credit(svc) {
    const key = keyOf(svc); if (!key) return; let r = null;
    try { r = await fetch('https://api.elevenlabs.io/v1/user/subscription', { headers: ONLINE[svc].auth(key) }); } catch (e) { return; }
    if (keyOf(svc) !== key) return; const u = Compte.de(svc); if (!u) return;
    if (r.ok) { let j = {}; try { j = await r.json(); } catch (e) { return; }
      if (typeof j.character_count !== 'number') return;
      u.credit = { tier: String(j.tier || ''), used: j.character_count, limit: j.character_limit, reset: j.next_character_count_reset_unix || 0, at: Date.now() }; }
    else if (r.status === 401 || r.status === 403) { let t = ''; try { t = await r.text(); } catch (e) { /* rien */ } u.credit = { non: /missing_permission/i.test(t) ? 'droits' : 'refus', at: Date.now() }; }
    else return;
    Compte.pose(svc, u); },
  hm(s) { s = Math.round(s || 0); if (s < 60) return `${s} s`; const m = Math.round(s / 60); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')} min`; },
  html(svc) {
    if (!['scribe', 'scribe2', 'groq', 'claude'].includes(svc)) return '';
    const u = Compte.de(svc); if (!u) return '';
    const nb = n => Number(n).toLocaleString('fr-FR'), jour = t => new Date(t).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
    const p = (x, mut) => `<p class="small${mut ? ' mut' : ''}" style="margin:6px 0 0;line-height:1.4">${x}</p>`;
    // 12 déc. 2026 (demande : « simple, straight to the point ») : une date de renouvellement par clé, et ce qui a été consommé depuis,
    // dans les unités des consoles (durée de son, jetons). Plus de « Remettre à zéro », plus de limites Groq.
    const d0 = Compte.debut(u), ev = Compte.evs(u).filter(e => e.t >= d0), sec = ev.reduce((s, e) => s + (e.sec || 0), 0), tok = ev.reduce((s, e) => s + (e.tok || 0), 0), nr = ev.filter(e => e.tok).length,
      res = ev.reduce((s, e) => s + (e.res || 0), 0), nres = ev.filter(e => e.res).length;
    const val = u.renouv || (u.credit && u.credit.reset ? new Date(u.credit.reset * 1000).toISOString().slice(0, 10) : '');
    // 13 déc. 2026 (demande : « la même référence de calcul ») : pour chaque clé, la même base = les minutes d'interview,
    // puis entre parenthèses l'unité que montre la console du service (jetons pour Groq et Claude).
    const quoi = [svc !== 'claude' ? `${Compte.hm(sec)} d’interview transcrites` : '',
      svc === 'groq' || svc === 'claude' ? `${Compte.hm(res)} d’interview résumées (${nres} résumé${nres > 1 ? 's' : ''} · console : ${nb(tok)} jetons, ${nr} demande${nr > 1 ? 's' : ''})` : ''].filter(Boolean).join(' · ');
    let t = `<label class="small" style="display:flex;align-items:center;gap:8px;margin:0"><b>Date de renouvellement</b><input type="date" data-compte="${svc}" value="${val}" style="font:inherit;padding:4px 6px;border:1px solid var(--line);border-radius:8px;background:none;color:inherit"></label>`
      + p(`<b>Depuis le ${jour(d0)} :</b> ${quoi}.`);
    if (svc === 'scribe' || svc === 'scribe2') { const c = u.credit;
      if (c && !c.non) t += p(`Lu chez ElevenLabs : crédits utilisés ${nb(c.used)} / ${nb(c.limit)} (forfait ${esc(c.tier || '?')}).`, 1); }
    return `<div class="usagecle" style="margin-top:12px;padding-top:10px;border-top:1px dashed var(--line)">${t}</div>`;
  }
};
// Ce que veut dire un refus. Le texte du service est en anglais : il n'est jamais montré.
async function refus(svc, r) {
  let t = ''; try { t = JSON.stringify(await r.json()); } catch (e) { /* réponse sans texte */ }
  const n = ONLINE[svc].name;
  if (/missing_permission/i.test(t)) return ['droits', `${n} reconnaît cette clé, mais elle n’autorise pas la transcription : recréez-la en autorisant « Speech to Text ».`];
  if (/quota/i.test(t)) return ['quota', `le crédit de votre compte ${n} est épuisé pour ce mois.`];
  if (/unusual_activity/i.test(t)) return ['bloque', `${n} bloque l’offre gratuite depuis cette connexion. Si vous utilisez un VPN, coupez-le.`];
  return r.status === 401 ? ['refus', `${n} refuse la clé : collez-la de nouveau, en entier, dans Réglages.`] : ['bloque', `${n} a bloqué la demande (code ${r.status}). Si vous utilisez un VPN, coupez-le, puis réessayez.`];
}
// Question gratuite au service : aucun son n'est envoyé.
async function testeCle(svc) {
  const o = ONLINE[svc], key = keyOf(svc), dit = (ok, text) => { (Reel.keyTest = Reel.keyTest || {})[svc] = { ok, text }; };
  if (!key) return;
  dit(null, 'Vérification de la clé…'); draw();
  let etat = '', r = null;
  // ElevenLabs (4 déc. 2026) : une demande de transcription SANS son. Clé bonne et droit « Speech to Text » : il répond « il manque le son »
  // (400 ou 422). Une clé limitée à la transcription n'a pas le droit de répondre aux autres questions : le test échouait à tort.
  let corps; if (o.url === ONLINE.scribe.url) { corps = new FormData(); corps.append('model_id', 'scribe_v2'); }
  try { r = await fetch(o.check, { headers: o.auth(key), ...(corps ? { method: 'POST', body: corps } : {}) }); } catch (e) { /* pas de réseau */ }
  const non = r && !r.ok && (r.status === 401 || r.status === 403) ? await refus(svc, r) : null;
  if (keyOf(svc) !== key) return;   // la clé a été changée ou supprimée entre-temps
  // 8 déc. 2026 (relecture) : sur l'ordinateur, ni mode Avion ni « touchez ».
  if (!r) dit(null, `Votre clé est gardée, mais elle n’a pas pu être vérifiée : pas de connexion Internet${selon(' (le mode Avion la coupe)', '')}. ${Touchez} « Tester la clé » une fois connecté.`);
  else if (r.ok || (corps && (r.status === 400 || r.status === 422))) { etat = 'ok'; dit(true, `✓ ${o.name} accepte cette clé.`); }
  else if (non && non[0] === 'droits') { etat = 'refus'; dit(false, non[1]); }
  else if (non && non[0] === 'refus') { etat = 'refus'; dit(false, `${o.name} refuse cette clé. Copiez-la de nouveau, en entier, puis collez-la dans le cadre.`); }
  else dit(null, non ? `Votre clé est gardée, mais pas encore vérifiée : ${non[1]}` : `Votre clé est gardée, mais ${o.name} n’a pas pu la vérifier (code ${r.status}). Réessayez dans un moment.`);
  if (etat) noteCle(svc, etat);
  if (r && corps && etat !== 'refus') { await Compte.credit(svc); if (keyOf(svc) !== key) return; }   // 11 déc. 2026 : le crédit réel du compte, lu au test (rien à l'ouverture)
  if (pageGauche() === 'settings') draw();   // 7 déc. 2026 : sur l'ordinateur, les Réglages peuvent être à gauche pendant qu'on agit à droite
}
// Où transcrire CETTE interview : le choix fait sur sa page, sinon celui des Réglages.
const whereFor = rec => MODELS.voice.some(m => m[0] === rec.where) ? rec.where : window.P16 ? P16.suggereT(rec.combien) : Reel.settings.voice === 'auto' ? 'groq' : Reel.settings.voice;
const LOCAL_MODEL = PHONE ? 'Xenova/whisper-tiny' : 'Xenova/whisper-small';
const voiceFor = rec => ONLINE[whereFor(rec)] ? whereFor(rec) : LOCAL_MODEL;
const remember = () => { try { localStorage.setItem('a-voix-haute', JSON.stringify(Reel.settings)); } catch (e) {} };

const current = () => DATA[S.cur] && DATA[S.cur].rec;
const short = ms => ms < 60000 ? `${Math.round(ms / 1000)} s` : `${Math.round(ms / 60000)} min`;
const mmss = s => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
// 8 déc. 2026 (demande) : une durée en clair : « 10 s », « 1 min 23 », « 1 h 05 ».
const duree = s => { s = Math.max(0, Math.round(s)); const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = s % 60;
  return h ? `${h} h ${String(m).padStart(2, '0')}` : m ? `${m} min${x ? ' ' + String(x).padStart(2, '0') : ''}` : `${x} s`; };
const trashButton = `<button class="round" data-act="discard" aria-label="Supprimer l’enregistrement" style="color:var(--rec)">${ic.trash}</button>`;
// 7 déc. 2026 (relecture) : sur l'ordinateur, l'avertissement ne s'affiche que dans sa colonne : ceux du micro (Reel.warnMicro) sur l'écran
// d'enregistrement, à gauche ; les autres (écoute, transcription…) ailleurs, donc sur l'interview de droite. Sur l'iPhone, rien ne change.
// 9 déc. 2026 (demande) : « dans quelle langue ? », quand le moteur confidentiel hésite (voir transcribe).
const LANGUES_CHOIX = [['french', 'Français'], ['english', 'Anglais'], ['german', 'Allemand'], ['italian', 'Italien'], ['spanish', 'Espagnol']];
const questionLangue = () => { const q = Reel.demandeLangue, d = DATA[S.cur]; return q && d && d.rec && d.rec.id === q.id ? `<div class="joint" role="alert" style="margin:10px 0 0"><b>Dans quelle langue cet enregistrement a-t-il été fait ?</b><div>${LANGUES_CHOIX.map(([v, t]) => `<button data-act="langue" data-l="${v}">${t}</button>`).join(' ')}</div></div>` : ''; };
const message = () => questionLangue() + (Reel.warn && (!BUREAU() || (Reel.warn === Reel.warnMicro) === (S.screen === 'record')) ? `<div class="warn" role="alert">${esc(Reel.warn)}</div>` : '');
const warnMicro = t => { Reel.warn = Reel.warnMicro = t; };

// Démonstrations gardées : une longue avec chapitres, une en anglais à relire, deux courtes.
for (let i = DATA.length - 1; i >= 0; i--) if (![0, 1, 3, 4, 6, 9, 10, 13].includes(i)) { DATA.splice(i, 1); talks.splice(i, 1); }
// Une démonstration supprimée ne revient pas à la prochaine ouverture (revue, n° 29).
for (let i = DATA.length - 1; i >= 0; i--) if ((Reel.settings.demoGone || []).includes(DATA[i][1])) { DATA.splice(i, 1); talks.splice(i, 1); }
// Une démonstration de novembre est déplacée en septembre, à sa place dans l’ordre des dates.
{ const from = DATA.findIndex(d => d[0] === 'Aïcha Benali'); if (from >= 0) { const row = DATA.splice(from, 1)[0], talk = talks.splice(from, 1)[0];
  row[3] = '12 sept.'; row[5] = 'Septembre 2026';
  const to = DATA.findIndex(d => d[5] === 'Septembre 2026');
  DATA.splice(to < 0 ? DATA.length : to, 0, row); talks.splice(to < 0 ? talks.length : to, 0, talk); } }
for (const d of DATA) d[3] = d[3].startsWith('Auj') ? '30 nov. 2026' : d[3] === 'Hier' ? '29 nov. 2026' : d[3] + ' 2026';

// ---------- Lien entre une interview enregistrée et la liste affichée ----------
// Dernier état écrit sur l’appareil, pour repérer les corrections.
const written = new WeakMap(), state = rec => JSON.stringify([rec.meta, rec.names, rec.photo, rec.segs, rec.journaliste, rec.quiOk]);
// 3 déc. 2026 (demande) : deux interviews n'ont jamais la même photo tant qu'il en reste une libre. L'ordre : le sujet, le lieu, puis une
// image quelconque. Le choix est gardé avec l'interview (rec.auto) : il ne change que si le sujet ou le lieu change. Quand toutes les
// images sont prises, on reprend la moins utilisée, celle dont l'interview est la plus ancienne. Une photo choisie à la main reste.
let reserved = [];   // au démarrage : les photos des interviews pas encore remises dans la liste
function photoFor(rec) {
  if (rec.photo) return rec.photo;
  const place = rec.placeImg && rec.placeImg.place === norm(rec.meta[2].trim()) ? rec.placeImg.src : '';
  const liked = [...themes(rec.meta[1], rec.segs.filter(g => !g.hors), rec.id), place].filter(Boolean), wish = (liked[0] || '').slice(0, 200);
  const others = [...DATA.filter(d => d.rec && d.rec.id !== rec.id).map(d => [d.rec.id, d[9]]), ...reserved.filter(x => x[0] !== rec.id)];
  const taken = new Set(others.map(x => x[1])), demo = new Set(DATA.filter(d => !d.rec).map(d => d[9]));
  if (rec.auto && rec.auto.wish === wish && !taken.has(rec.auto.src)) return rec.auto.src;
  const from = Math.floor(rec.id / 1000) % DEFAULTS.length, all = [...new Set([...liked, ...DEFAULTS.slice(from), ...DEFAULTS.slice(0, from)])];
  const last = src => Math.max(...others.filter(x => x[1] === src).map(x => x[0])), times = src => others.filter(x => x[1] === src).length;
  const src = all.find(s => !taken.has(s) && !demo.has(s)) || all.find(s => !taken.has(s)) || [...all].sort((a, b) => times(a) - times(b) || last(a) - last(b))[0];
  rec.auto = { src, wish };
  if (rec.done && Base.db) Base.save(rec).catch(() => {});
  return src;
}
const titreAuto = id => { const day = new Date(id); return `Interview du ${day.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })} à ${day.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}`; };   // titre écrit par l'appli, pas par la personne
const whoIn = rec => (rec.names || []).filter(n => n && !/^(Interlocuteur( \d+)?|Vous|Voix \d+)$/.test(n)).join(' · ') || 'À préciser : interlocuteur';
// 3 déc. 2026 (demande) : « Transcrire seulement la suite ». `rec.heard` = nombre de parties déjà transcrites ; pour une interview plus
// ancienne, il est déduit du texte. Rend la première partie à transcrire, ou 0 quand il n'y a pas de suite en attente.
const suiteFrom = rec => { if (!rec.segs.length || Sauve.live(rec)) return 0;
  const done = rec.segs.reduce((m, g) => Math.max(m, (g.part || 0) + 1), rec.heard || 0); return done < rec.parts.length ? done : 0; };
const suiteTime = rec => short(rec.parts.slice(suiteFrom(rec)).reduce((sum, p) => sum + (p.ms || 0), 0));
const started = (rec, from) => !!rec.partial && (rec.partial.from || 0) === from && !!(rec.partial.done || rec.partial.part > from);
function row(rec) {
  written.set(rec, state(rec));
  const date = new Date(rec.id);
  const month = date.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
  const d = [whoIn(rec), rec.meta[1], rec.meta[2],
    date.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' }),
    short(rec.ms), month[0].toUpperCase() + month.slice(1),
    suiteFrom(rec) ? 'suite à transcrire' : rec.segs.length ? (rec.ready ? 'prête' : 'à relire') : 'à transcrire', rec.lang === 'english' ? 'EN' : 'FR', 0 /* 11 déc. 2026 (demande) : plus de favoris ; rec.fav déjà stocké est ignoré */, photoFor(rec)];
  d.rec = rec;
  d.custom = !!rec.photo;
  return d;
}
function refreshRow(rec) {
  const i = DATA.findIndex(d => d.rec && d.rec.id === rec.id);
  if (i < 0) return;
  DATA[i] = row(rec);
  talks[i] = rec.segs;
  // Photo choisie à la main et déjà portée par une autre interview : c'est l'autre qui change.
  if (rec.photo) DATA.forEach((d, k) => { if (k !== i && d.rec && !d.rec.photo && d[9] === rec.photo) DATA[k] = row(d.rec); });
}
// Après chaque geste sur l'interview affichée, les corrections sont écrites sur l'appareil.
// « quiet » : sans redessiner, pour ne pas effacer ce qui est en cours de saisie dans la fiche.
Reel.sync = async quiet => {
  const d = DATA[S.cur], rec = d && d.rec;
  if (!rec || !['text', 'process'].includes(pageDroite())) return;   // 7 déc. 2026 : sur l'ordinateur, l'interview de droite, même si l'on agit à gauche
  if (d.custom) rec.photo = d[9];
  rec.names = [...S.names];
  rec.meta = [whoIn(rec), d[1], d[2]];
  rec.segs = talks[S.cur];
  if (written.get(rec) !== state(rec)) { await Base.save(rec); refreshRow(rec); if (!quiet) draw(); }
  lookupPlace(rec);
};
// Photo du lieu : cherchée sur Wikipédia (seul le nom du lieu est envoyé), gardée sur l'appareil avec l'interview.
// Les blasons, cartes, logos et drapeaux sont écartés : jamais d'image avec du texte.
async function lookupPlace(rec) {
  const place = rec.meta[2].trim(), key = norm(place);
  // Interview confidentielle (transcrite sur un ordinateur) : rien ne part, pas même le nom du lieu.
  if (!ONLINE[whereFor(rec)]) return;
  if (!Reel.settings.places || typeof fetch !== 'function' || !place || place.startsWith('À préciser') || (rec.placeImg && rec.placeImg.place === key)) return;
  rec.placeImg = { place: key, src: '' };   // noté tout de suite : une seule recherche par lieu
  try {
    const r = await fetch('https://fr.wikipedia.org/api/rest_v1/page/summary/' + encodeURIComponent(place) + '?redirect=true');
    if (!r.ok) throw new Error('introuvable');
    const page = await r.json(), src = page.thumbnail && page.thumbnail.source;
    if (!src || /\.svg|logo|blason|coat|armoiries|flag|drapeau|map|carte|locator|plan/i.test(decodeURIComponent(src))) throw new Error('pas de photo');
    const blob = await (await fetch(src)).blob();
    const data = await new Promise((ok, ko) => { const f = new FileReader(); f.onload = () => ok(f.result); f.onerror = ko; f.readAsDataURL(blob); });
    rec.placeImg = { place: key, src: data, page: Sauve.wiki(page.content_urls && page.content_urls.desktop && page.content_urls.desktop.page) };
  } catch (e) { /* hors ligne ou lieu inconnu : le dessin par défaut reste */ }
  await Base.save(rec);
  refreshRow(rec);
  if (!S.sheet) draw();
}
Reel.photoCredit = () => { const rec = current(), p = rec && rec.placeImg; return p && p.src && Sauve.wiki(p.page) && DATA[S.cur][9] === p.src ? ` Photo du lieu : <a class="textlink" href="${esc(p.page)}" target="_blank" rel="noopener">Wikipédia</a> (licence libre, auteur indiqué sur la page).` : ''; };

// ---------- Enregistrement ----------
// Un seul démarrage à la fois : un second appel (bouton « Reprendre » pendant la reprise automatique) attend le premier,
// sinon deux enregistreurs tourneraient et un micro resterait ouvert. « quiet » : essai automatique, sans fiche d'erreur.
// Rend « vrai » si l'enregistrement tourne.
let starting = null;
function record(interview, agreed, quiet) {
  if (Micro.r && !Micro.r.closed) { S.screen = 'record'; draw(); return Promise.resolve(true); }
  finNul();   // nouvel enregistrement
  if (!starting) { const mine = starting = begin(interview, agreed, quiet).finally(() => { if (starting === mine) starting = null; }); }
  return starting;
}
const micError = e => {
  const micro = e && e.mic, place = !micro && e && e.name === 'QuotaExceededError';
  // 7 déc. 2026 (demande) : sur l’ordinateur, la phrase pensée pour l’iPhone est remplacée (selon, moteur/ecrans.js).
  // 8 déc. 2026 (relecture) : « le MacBook » au lieu de « cet ordinateur ».
  return place ? ['Plus assez de place', 'Il n’y a plus assez de place sur ' + le_appareil + ' pour enregistrer. Vérifiez vos fichiers de sauvegarde, supprimez les interviews les plus anciennes, puis réessayez. Rien de ce qui est déjà enregistré n’est perdu.']
    : micro ? ['Micro indisponible', e.name === 'NotAllowedError' ? (PHONE ? 'L’iPhone refuse le micro à cette page. Autorisez-le dans Réglages de l’iPhone > Apps > Safari > Micro, puis rouvrez l’appli.' : 'Le navigateur refuse le micro à cette page. Autorisez-le (icône à gauche de l’adresse), puis réessayez.') : 'Le micro ne répond pas. Il est peut-être pris par un appel ou une autre appli. Fermez-la, puis réessayez.']
    : ['Enregistrement impossible', 'La mémoire de l’appli ne répond pas : rien ne serait gardé. Fermez l’appli, rouvrez-la, puis réessayez. Ce qui est déjà enregistré est gardé.'];
};
async function begin(interview, agreed, quiet) {
  stopJob(); Lecteur.stop(); Alerte.ready();
  Sauve.sounds.clear();   // le son préparé pour une copie ne reste pas en mémoire pendant un enregistrement (revue, n° 22)
  if (Micro.r && Micro.r.closed && (!interview || Micro.r.interview.id !== interview.id)) { stopRetry(); await putAway(); }
  const fresh = !interview, from = S.screen;
  if (fresh) {
    const id = Date.now();
    interview = { id, meta: ['À préciser : interlocuteur', titreAuto(id), 'À préciser : lieu'],
      names: ['Interlocuteur 1', 'Interlocuteur 2', 'Interlocuteur 3'], parts: [], ms: 0, segs: [], marks: [], lang: 'french', ai: {}, done: false };
    // Pendant que l'iPhone ouvre le micro (ou demande l'autorisation), l'écran dit que rien n'est encore enregistré.
    Object.assign(S, { screen: 'record', ready: true, live: false, stopped: false, paused: false, sec: 0, marks: 0, agreed });
  }
  if (!quiet) { S.sheet = null; Reel.warn = ''; draw(); }
  try {
    await Micro.start(interview);
  } catch (e) {
    if (e && e.name === 'Abandon') return false;
    // M-2 : micro pas ouvert, la session audio de l'iPhone quitte « play-and-record » (« playback » si l'alarme sonne, pour qu'elle s'entende).
    if (!(Micro.r && !Micro.r.closed)) Alerte.session(Alarme.on ? 'playback' : 'auto');
    if (fresh) { await Base.erase(interview.id).catch(() => {}); Object.assign(S, { ready: false, screen: from }); }
    const place = e && !e.mic && e.name === 'QuotaExceededError';   // un micro refusé ne parle jamais de place, même si elle manquait avant
    if (place) Sauve.full = true;
    if (!quiet) { const [title, text] = micError(e); S.sheet = { t: 'error', title, text }; if (place) Sauve.openPlace(); draw(); }
    return false;
  }
  Object.assign(S, { screen: 'record', ready: false, live: true, stopped: false, paused: false, sec: interview.ms / 1000, marks: interview.marks.length, agreed });
  if (!quiet) { S.sheet = null; Reel.warn = ''; }
  draw();
  return true;
}
// « Retour » pendant que l'iPhone ouvre le micro : le démarrage est abandonné (revue, n° 10).
Reel.giveUp = () => { Micro.cancel(); starting = null; Reel.busy = false; S.ready = false; };
// Coupure : l'appli essaie de repartir seule, plusieurs fois, de plus en plus espacées. Si le premier essai échoue, elle
// sonne : le téléphone est souvent posé sur la table, personne ne regarde l'écran.
// Une coupure dans les 5 secondes qui suivent un démarrage compte comme un essai manqué (sinon : coupures en rafale).
const RETRY = [100, 1500, 4000, 8000, 15000];
let tries = 0, again = 0, wave = 0;   // « wave » : un arrêt voulu annule aussi l'essai déjà parti
const stopRetry = () => { clearTimeout(again); again = 0; tries = 0; wave++; };
Micro.onLock = () => { if (S.live && pageGauche() === 'record' && !S.sheet) draw(); };
// 9 déc. 2026 (demande) : « Si l'app repère que l'enregistrement est coupé ou ne fonctionne pas, je voudrais un petit signal sonore, car je
// serai en interview et ne regarderai pas mon téléphone ou mon ordinateur. » Dès qu'une coupure est repérée (micro coupé ou muet, enregistreur
// qui ne livre plus de son, mémoire qui n'écrit plus) : écran rouge plein et signal sonore (Alerte.ring), répété toutes les 20 s tant que
// l'enregistrement ne repart pas et que personne n'a touché l'écran. Jamais pendant une pause (rien n'y est surveillé, et une coupure en
// pause ne sonne pas). Le signal s'arrête dès que l'enregistrement repart, ou au premier appui ; l'écran rouge reste jusqu'à la reprise.
// Relecture Fable (9 déc.) : le 1er signal part 1,5 s après la coupure, et pas du tout si la reprise automatique a réussi entre-temps
// (sinon les bips s'enregistraient au début de la nouvelle partie). Ensuite, un seul rythme : toutes les 20 s (les essais de reprise ne
// sonnent plus eux-mêmes). M-2 : sans micro ouvert, la session audio de l'iPhone passe en « playback » avant de sonner (sinon, en mode
// silencieux, les bips sont muets) ; elle revient à « auto » à la fin (finish) ou quand l'enregistrement repart.
const Alarme = {
  on: false, vu: false, timer: 0, premier: 0, sonnee: false, annulee: 0, prochain: 0, nul: false, retour: null, ferme: 0,   // nul : silence total, l'enregistrement continue ; retour : écran « Le son est revenu » ; ferme : heure de « Fermer » (Micro.onNul)
  // Une 2e coupure moins d'1 min après une reprise qui avait annulé le 1er signal (micro qui repart puis se recoupe) : le signal part tout de suite.
  start() { if (Alarme.on) return; Alarme.on = Alerte.alarme = true; Alarme.vu = false; clearTimeout(Alarme.premier); Alarme.sonnee = false; clearInterval(Alarme.timer); Alarme.prochain = Date.now() + (Date.now() - Alarme.annulee < 60000 ? 0 : 1500); Alarme.premier = setTimeout(() => { Alarme.sonne(); Alarme.timer = setInterval(Alarme.sonne, 20000); }, Date.now() - Alarme.annulee < 60000 ? 0 : 1500); },   // puis toutes les 20 s après le 1er signal
  sonne() {
    if (!Alarme.on || Alarme.vu) return;
    // Relecture Fable (9 déc.), N-2 : un seul signal par échéance, que l'appel vienne de la minuterie ou du tic (Worker).
    if (Date.now() < Alarme.prochain - 1000) return;
    Alarme.prochain = Date.now() + 20000;
    // N-1 : jamais « playback » pendant qu'un micro est en train de s'ouvrir (reprise automatique) : l'enregistrement repartirait ainsi.
    if (!(Micro.r && !Micro.r.closed) && !starting) Alerte.session('playback');
    Alarme.sonnee = true; Alerte.last = 0; Alerte.ring();
  },
  stop() { if (!Alarme.on) return; Alarme.on = Alerte.alarme = Alarme.nul = false; Alarme.prochain = 0; if (!Alarme.sonnee) Alarme.annulee = Date.now(); clearTimeout(Alarme.premier); clearInterval(Alarme.timer); if (!(Micro.r && !Micro.r.closed) && !starting) Alerte.session('auto'); if (pageGauche() === 'record') draw(); }
};
for (const t of ['pointerdown', 'keydown']) document.addEventListener(t, () => { if (Alarme.on) Alarme.vu = true; }, true);
Micro.onCut = text => {
  if (S.paused) return;   // en pause : pas d'alerte (onInterrupt le dit calmement)
  Object.assign(S, { stopped: true, ready: false, screen: 'record', sheet: null });
  // 9 déc. 2026 (demande) : l'heure de la vraie coupure (Micro.interrupt, r.coupeA), pas celle du déverrouillage.
  warnMicro(`Interrompu à ${new Date(Micro.r && Micro.r.coupeA || Date.now()).toLocaleTimeString('fr-FR')}. ${text}`);
  // Une vraie coupure pendant l'alarme de silence total : celle-ci est arrêtée, puis l'alarme de coupure part (et sonne) normalement.
  nulDe = ''; Alarme.retour = null; if (Alarme.nul) Alarme.stop(); Alarme.start(); draw();
};
// 10 déc. 2026 (relecture Fable v26) : silence total (Micro.surveille) : écran rouge et signal, mais l'enregistrement continue (une fausse
// alarme ne fait rien perdre). « Fermer » (ou un appui sur l'écran rouge) le referme ; la surveillance continue : un nouveau silence, après
// un retour du son, sonne de nouveau. Le son revenu, les bips s'arrêtent mais l'écran rouge reste (il ne disparaît pas sous le doigt) :
// « Le son est revenu. Aucun son de … à … » (Alarme.retour), jusqu'à « Fermer ». La phrase d'état garde « Aucun son de … à … ».
const NUL = h => `Le micro n’envoie plus aucun son depuis ${h}. Vérifiez le micro : l’enregistrement continue.`;
let nulDe = '';
// 10 déc. 2026 (relecture Fable v26) : plus d'écran « son revenu » ni de silence en cours : nouvel enregistrement, enregistrement fini ou
// supprimé, message de perte (veille, coupure en pause) qui ne doit jamais être caché.
const finNul = () => { Alarme.retour = null; nulDe = ''; };
Micro.onNul = on => {
  if (on) { nulDe = ''; if (S.paused || S.stopped || Alarme.on) return; nulDe = heure(Date.now() - Micro.SANS_SON); warnMicro(NUL(nulDe)); Alarme.retour = null; Alarme.start(); Alarme.nul = true; return draw(); }
  if (!nulDe) return;
  const trace = `Aucun son de ${nulDe} à ${heure(Date.now())}.`; nulDe = '';
  if (Alarme.nul) { Alarme.stop(); Alarme.retour = trace; }
  const vieux = t => /^Le micro n’envoie plus aucun son depuis/.test(t || '');
  if (vieux(Reel.warnMicro)) Reel.warnMicro = trace; if (vieux(Reel.warn)) Reel.warn = trace; draw();
};
Micro.onInterrupt = (text, why) => {
  const r = Micro.r, full = r.full, mine = ++wave, held = S.paused;
  if (r.fini) return;   // relecture Fable (9 déc.), M-5 : « Sauvegarder » touché pendant l'arrêt : jamais de reprise automatique ensuite
  if (Date.now() - r.begun >= 5000) tries = 0;
  Object.assign(S, { stopped: true, ready: false, screen: 'record', sheet: null });
  // 8 déc. 2026 (relecture) : « touchez » sur l'iPhone, « cliquez sur » sur l'ordinateur (ici et dans finish).
  const giveUp = () => { warnMicro(text + (full ? ` Envoyez une copie d’une interview, supprimez-la, puis ${touchez} « Reprendre ».` : ` L’enregistrement ne repart pas seul : ${touchez} « Reprendre ». L’appli réessaie aussi toutes les 15 s.`)); Alarme.start(); if (full) { Sauve.full = true; Sauve.openPlace(); } draw(); };
  if (full) return giveUp();
  // En pause, l'appli ne rallume jamais le micro d'elle-même.
  if (held) { S.paused = false; Alarme.stop(); finNul(); warnMicro(text + ` Vous étiez en pause : ${touchez} « Reprendre » pour continuer.`); return draw(); }
  const plan = () => {
    // 9 déc. 2026 (analyse Fable M2, appel entrant) : après les 5 essais, l'appli continue d'essayer toutes les 15 s, et à chaque retour.
    if (tries >= RETRY.length) { giveUp(); clearTimeout(again); again = setTimeout(attempt, 15000); return; }
    warnMicro(text + ' Reprise automatique en cours…'); draw();
    clearTimeout(again); again = setTimeout(attempt, RETRY[tries++]);
  };
  const attempt = async () => {
    if (mine !== wave || Micro.r !== r || !S.stopped || r.fini) return;
    if (document.visibilityState === 'hidden') return void document.addEventListener('visibilitychange', attempt, { once: true });
    const ok = await record(r.interview, S.agreed, true);
    // 9 déc. 2026 (demande : écran verrouillé 30 s, il manquait environ 45 s, et le message disait « quelques secondes ») : le vrai trou,
    // du dernier son reçu de l'ancien enregistrement au vrai démarrage du nouveau (Micro.trou). Inconnu : une phrase sans chiffre.
    // Relecture Fable v26, n° 3 : le premier son perdu passe au nouvel enregistrement même s'il est déjà recoupé (Micro.trou le pose).
    if (ok && Micro.r && Micro.r !== r) Micro.trou(r, Micro.r);
    if (ok) { if (Micro.r && !Micro.r.closed) Alarme.stop(); if (Micro.r && !Micro.r.closed && Micro.r !== r) { const n = Micro.r, ms = Micro.trou(r, n);
      // 9 déc. 2026 (relecture Fable v26, n° 3) : coupures en rafale : « Interrompu à » donne l'heure du premier son perdu (n.perdu), la même
      // mesure que le trou total.
      const debut = why && n.perdu && n.perdu !== r.coupeA ? `Interrompu à ${heure(n.perdu)}. ${why}` : text;
      warnMicro(debut + ` L’enregistrement est reparti tout seul à ${heure(n.parti || Date.now())}${ms === null ? '. Un moment manque, mais l’appli ne sait pas combien de temps.' : ` : il manque ${dureeTrou(ms)}.`}`); draw(); } return; }
    if (mine !== wave || Micro.r !== r || !S.stopped) return;
    plan();   // le signal garde son propre rythme (Alarme), un seul
  };
  Alarme.start();
  plan();
};

// 3 déc. 2026 (revue, n° 3) : pendant une reprise, « Supprimer » n'efface que ce qui vient d'être ajouté, jamais l'interview d'avant.
Reel.addition = () => Reel.suite && Micro.r && Micro.r.interview.id === Reel.suite.id && DATA.some(d => d.rec && d.rec.id === Reel.suite.id) ? Reel.suite : null;
async function dropSuite(rec, suite) {
  Reel.suite = null;
  Micro.lost = Micro.lost.filter(l => l.interview.id !== rec.id || l.chunk.part < suite.parts);
  rec.parts.length = suite.parts; rec.marks.length = Math.min(rec.marks.length, suite.marks);
  rec.ms = rec.parts.reduce((sum, p) => sum + (p.ms || 0), 0); rec.done = true;
  if (Reel.part && Reel.part.id === rec.id && Reel.part.k >= rec.parts.length) { Lecteur.stop(); Reel.part = null; }   // 9 déc. 2026 (relecture Fable v26, mineur) : on écoutait la suite supprimée : le lecteur revient au début (avant : 0:00 / 0:00)
  await Base.save(rec);   // la fiche d'abord : si l'effacement du son échoue, rien ne manque à l'interview
  await Base.run('chunks', 'readwrite', s => s.delete(IDBKeyRange.bound([rec.id, suite.parts], [rec.id, []]))).catch(() => {});
  refreshRow(rec);
  const i = DATA.findIndex(d => d.rec === rec);
  Object.assign(S, { cur: i, segs: talks[i], names: [...rec.names], sheet: null, screen: rec.segs.length ? 'text' : 'process' });
  Sauve.measuredAt = 0; Sauve.refresh(); draw();
}
// 3 déc. 2026 (revue, n° 11) : un enregistrement coupé et jamais « Terminé » est rangé dans la liste avant d'en commencer un autre.
async function putAway() {
  const r = Micro.r; if (!r || !r.closed) return;
  const rec = r.interview;
  await r.closing; await Micro.flush().catch(() => {});
  rec.done = true; await Base.save(rec).catch(() => {});
  Micro.r = null;
  if (DATA.some(d => d.rec && d.rec.id === rec.id)) return refreshRow(rec);
  const open = DATA[S.cur];
  DATA.unshift(row(rec)); talks.unshift(rec.segs); S.cur = Math.max(0, DATA.indexOf(open));
}

async function finish() {
  stopRetry(); Micro.cancel(); starting = null;
  const r = Micro.r;
  if (!r) { finNul(); Object.assign(S, { live: false, stopped: false, screen: 'home' }); return draw(); }
  const rec = r.interview;
  r.fini = true;   // relecture Fable (9 déc.), M-5 : une coupure en cours de traitement ne relance plus le micro (Micro.onInterrupt)
  // 9 déc. 2026 (analyse Fable B3) : si la mémoire tarde à répondre, l'écran le dit au bout de 3 s au lieu de rester figé.
  const lent = setTimeout(() => { warnMicro(`Sauvegarde en cours… La mémoire ${DU_APPAREIL} répond lentement. Ne fermez pas l’appli.`); draw(); }, 3000);
  try {
    await Micro.close();
    stopRetry();   // M-5 : une reprise prévue pendant la fermeture est annulée aussi
    await Micro.flush();
    rec.done = true;
    await Base.save(rec, Base.LIMITE);
    clearTimeout(lent);
  } catch (e) {
    clearTimeout(lent);
    // La fin n'a pas pu être écrite : l'écran le dit, et « Sauvegarder » peut être touché de nouveau.
    rec.done = false;
    Object.assign(S, { stopped: true, screen: 'record', sheet: null });
    Reel.warn = Reel.warnMicro = e && e.name === 'QuotaExceededError' ? `Le micro est arrêté, mais il n’y a plus assez de place pour écrire la fin. Ce qui était déjà écrit est gardé. Libérez de la place, puis ${touchez} « Sauvegarder ».` : `Le micro est arrêté, mais la fin n’a pas pu être écrite. Ce qui était déjà écrit est gardé. ${Touchez} « Sauvegarder » pour réessayer, sans fermer l’appli.`;
    finNul(); if (Alarme.nul) Alarme.stop();   // 10 déc. 2026 : micro fermé, l'alarme de silence total n'a plus de sens
    if (e && e.name === 'QuotaExceededError') { Sauve.full = true; Sauve.openPlace(); }
    return draw();
  }
  Micro.r = null; Reel.suite = null;
  let i = DATA.findIndex(d => d.rec && d.rec.id === rec.id);
  if (i < 0) { DATA.unshift(row(rec)); talks.unshift(rec.segs); i = 0; } else refreshRow(rec);
  Object.assign(S, { cur: i, segs: talks[i], names: [...rec.names], live: false, stopped: false, screen: 'process', sheet: null, gauche: 'home' });   // 7 déc. 2026 : sur l'ordinateur, la liste revient à gauche
  Reel.warn = '';
  Sauve.refresh();   // place restante, à jour après chaque enregistrement
  Alarme.stop(); finNul(); Alerte.session('auto');   // M-2 : plus de micro ni d'alarme : la session audio de l'iPhone redevient normale
  draw();
}
// ---------- Corbeille : une interview supprimée se récupère pendant 30 minutes ----------
// Le son et la fiche restent sur l'appareil ; seule une marque (numéro et heure, dans localStorage) les cache. Elle ne
// prend pas de place dans la base : on peut donc supprimer même quand la mémoire est pleine. Passé 30 minutes, tout est
// effacé, ou à la prochaine ouverture si l'appli était fermée.
// 9 déc. 2026 (demande) : 30 minutes au lieu de 3. Sur la liste, une seule ligne : la dernière supprimée. Toutes les
// supprimées encore récupérables sont dans les Réglages, rubrique « Interviews supprimées » (Corbeille.rubrique).
const Corbeille = {
  KEY: 'avh.supprimees', DELAY: 30 * 60000, list: [],   // { d, talk, at, next }
  marks() { try { return JSON.parse(localStorage.getItem(Corbeille.KEY)) || {}; } catch (e) { return {}; } },
  write() { try { localStorage.setItem(Corbeille.KEY, JSON.stringify(Object.fromEntries(Corbeille.list.filter(g => g.d.rec).map(g => [g.d.rec.id, g.at])))); } catch (e) { /* sans marque, l'interview réapparaît au prochain démarrage : rien n'est perdu */ } },
  left: g => Corbeille.DELAY - (Date.now() - g.at),
  has: id => Corbeille.list.some(g => g.d.rec && g.d.rec.id === id),
  // 9 déc. 2026 (relecture Fable v26, mineur) : seule la dernière supprimée a sa ligne sous la liste ; pour les autres, « Récupérer » n'est
  // plus que dans les Réglages, et le message qui l'indique le dit.
  // 11 déc. 2026 (P16, validée) : plus de ligne sous la liste ; « Récupérer » n'est que dans les Réglages.
  ou: () => ' dans les Réglages, rubrique « Interviews supprimées »',
  // L'appareil manque de place : attendre 30 minutes empêcherait d'enregistrer, on propose donc d'effacer tout de suite.
  tight: () => Sauve.short(),
  // 8 déc. 2026 (demande, ligne 6) : « Effacée pour de bon dans 30 min » (3 min avant le 9 déc.).
  time: g => { const m = Math.ceil(Corbeille.left(g) / 60000); return `dans ${Math.max(1, m)} min`; },
  // De la plus récente à la plus ancienne (l'heure de suppression, pas l'ordre de la liste, qui suit la base au démarrage).
  recent: () => [...Corbeille.list].sort((a, b) => b.at - a.at),
  line: g => `<div class="undo"><span><b>${esc(g.d[1])}</b><span class="reste">Effacée pour de bon <i style="font-style:normal" data-left="${g.at}">${Corbeille.time(g)}</i></span></span><span style="flex:none">${g.d.rec && Corbeille.tight() ? `<button data-act="goneNow" data-at="${g.at}" style="color:var(--rec);margin-right:12px">Effacer</button>` : ''}<button data-act="goneBack" data-at="${g.at}">↩ Récupérer</button></span></div>`,
  // 9 déc. 2026 (demande : « je veux voir que la dernière ») : la liste ne montre que la dernière supprimée ; all = toutes (Réglages).
  // 9 déc. 2026 (relecture Fable v26, mineur) : sous la liste, une petite phrase dit que d'autres supprimées attendent dans les Réglages, avec le lien.
  html: all => { const L = Corbeille.recent(), k = L.length - 1, s = k > 1 ? 's' : '';
    return L.slice(0, all ? undefined : 1).map(Corbeille.line).join('') + (!all && k > 0 ? `<p class="small mut goneplus">Et ${k} autre${s} supprimée${s} : <button class="textlink" data-go="settings">voir les Réglages</button></p>` : ''); },
  // 9 déc. 2026 (demande : « laisse-les juste toutes dans les settings pendant 30 min ») : rubrique des Réglages, absente sans supprimée.
  rubrique: () => Corbeille.list.length ? `<h3 class="section">Interviews supprimées</h3><div class="card"><p class="small mut" style="margin:0 0 8px">Une interview supprimée reste récupérable pendant 30 minutes, puis elle est effacée pour de bon.</p>${Corbeille.html(true)}</div>` : '',   // 11 déc. 2026 (P16) : dans un cadre, comme les autres rubriques
  // 9 déc. 2026 (demande) : une supprimée garde son son 30 minutes. Quand la place manque, un bouton les efface toutes tout de suite
  // (cadre « manque de place » de la liste et des Réglages, fenêtre du même nom). min : nombre de supprimées avec son à partir duquel il paraît.
  sons: () => Corbeille.list.filter(g => g.d.rec),
  // 9 déc. 2026 (relecture Fable v26, n° 2) : effacer est définitif : le premier appui ne fait que déplier, sur place (pas de fenêtre en
  // plus), les titres concernés, « Effacer définitivement (N) » en rouge et « Annuler ». ou : l'endroit du bouton (liste, Réglages, écran
  // d'enregistrement, fenêtre « manque de place ») : seul celui qu'on a touché se déplie (S.goneAsk).
  allNow: (min, ou) => {
    const L = Corbeille.recent().filter(g => g.d.rec), n = L.length;
    if (n < min || !Corbeille.tight()) return '';
    if (S.goneAsk !== ou) return `<button class="btn soft" data-act="goneAll" data-ou="${ou}" style="margin-top:8px">Effacer les interviews supprimées (${n})</button>`;
    return `<div class="goneask"><ul>${L.map(g => `<li>${esc(g.d[1])}</li>`).join('')}</ul><button class="btn red" data-act="goneAllYes">Effacer définitivement (${n})</button><button class="btn soft" data-act="goneAllNo">Annuler</button></div>`;
  },
  async purgeAll() { for (const g of Corbeille.sons()) await Corbeille.purge(g); },
  put(d, talk, next) {
    let at = Date.now();
    while (Corbeille.list.some(g => g.at === at)) at++;   // l'heure sert aussi de numéro
    Corbeille.list.unshift({ d, talk, at, next });
    if (!d.rec) { Reel.settings.demoGone = [...(Reel.settings.demoGone || []), d[1]]; remember(); }
    Corbeille.write();
  },
  back(at) {
    const g = Corbeille.list.find(x => x.at === at);
    if (!g) return;
    Corbeille.list = Corbeille.list.filter(x => x !== g);
    Corbeille.write();
    const rec = g.d.rec;
    if (!rec) { Reel.settings.demoGone = (Reel.settings.demoGone || []).filter(t => t !== g.d[1]); remember(); }
    let i = rec ? DATA.findIndex(d => !d.rec || d.rec.id < rec.id) : DATA.indexOf(g.next);
    if (i < 0) i = DATA.length;
    DATA.splice(i, 0, rec ? row(rec) : g.d); talks.splice(i, 0, rec ? rec.segs : g.talk);
    Object.assign(S, { cur: 0, segs: talks[0] || [], del: null, qui: null, edit: null });
  },
  async purge(g) {
    Corbeille.list = Corbeille.list.filter(x => x !== g);
    if (g.d.rec) {
      const id = g.d.rec.id;
      Micro.lost = Micro.lost.filter(l => l.interview.id !== id);
      // La marque n'est retirée qu'une fois l'effacement réussi : sinon l'interview réapparaîtrait.
      try { await Base.erase(id); } catch (e) { Corbeille.list.push(g); throw e; }
      Sauve.full = false;   // de la place vient d'être rendue ; un nouvel échec le redirait
      Sauve.measuredAt = 0; Sauve.refresh();
    }
    Corbeille.write();
  },
  working: false,
  async tick() {
    document.querySelectorAll('[data-left]').forEach(e => { const g = Corbeille.list.find(x => x.at === +e.dataset.left); if (g) e.textContent = Corbeille.time(g); });
    if (Corbeille.working) return;
    const old = Corbeille.list.filter(g => Corbeille.left(g) <= 0);
    if (!old.length) return;
    Corbeille.working = true;
    try { for (const g of old) await Corbeille.purge(g); } catch (e) { /* nouvel essai au prochain passage */ }
    Corbeille.working = false;
    const zone = document.getElementById('gone');   // seul le bandeau change : une recherche en cours de saisie n'est pas touchée
    if (zone) zone.innerHTML = Corbeille.html();
    const tout = document.getElementById('gone-all');   // 9 déc. 2026 : la rubrique des Réglages, de même (une clé en cours de saisie reste)
    if (tout) tout.innerHTML = Corbeille.rubrique();
  }
};
Reel.gone = Corbeille.html;
setInterval(Corbeille.tick, 5000);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') Corbeille.tick(); });
function remove(d, stay) {
  const rec = d.rec;
  if (rec && Reel.job && Reel.job.id === rec.id) stopJob();
  Lecteur.stop();
  const i = rec ? DATA.findIndex(x => x.rec && x.rec.id === rec.id) : DATA.indexOf(d);
  Corbeille.put(d, i >= 0 ? talks[i] : rec ? rec.segs : [], DATA[i + 1]);
  if (i >= 0) { DATA.splice(i, 1); talks.splice(i, 1); }
  // 7 déc. 2026 (relecture) : sur l'ordinateur, une interview supprimée depuis la droite laisse la gauche telle quelle (enregistrement, Réglages…) ;
  // supprimée depuis la gauche (liste, enregistrement annulé), on revient à la liste comme sur l'iPhone. S.gauche n'est jamais une page d'interview.
  const gauche = BUREAU() && INTERVIEW(S.screen) && !INTERVIEW(S.gauche) ? S.gauche : 'home';
  Object.assign(S, { cur: 0, segs: talks[0] || [], del: null, qui: null, edit: null, sheet: null, screen: stay || gauche });
  // 8 déc. 2026 (relecture) : comme le ✓ de droite, draw() voit « même page » à gauche et remet ce qui y était tapé (une clé…).
  // La fenêtre « Supprimer cette interview ? » qui vient de se fermer ne compte pas comme un changement.
  if (BUREAU()) { stage.dataset.v = S.screen; draw.sheet = null; }
  draw();
}

// ---------- Intelligence artificielle ----------
function stopJob(note) {
  const job = Reel.job;
  if (!job) return;
  clearInterval(job.timer);
  if (job.worker && !job.keep) { job.worker.terminate(); Reel.worker = null; }
  if (job.abort) job.abort.abort();
  if (job.lock) job.lock.release().catch(() => {});
  Reel.job = null;
  if (note) Reel.warn = note;
}
// Un seul calcul à la fois, toujours lancé par un bouton, toujours arrêtable.
function startJob(kind, rec, payload, receive, end) {
  stopJob(); Reel.warn = ''; Reel.demandeLangue = null;   // relecture Fable (9 déc. 2026) : la question de langue ne survit pas à un autre calcul
  // Ouverte comme un simple fichier, la page n’a pas le droit de lancer le moteur de calcul (« The operation is insecure »).
  if (location.protocol === 'file:') { Reel.warn = 'La transcription et l’analyse ne marchent pas quand la page est ouverte comme un simple fichier. Fermez-la, puis double-cliquez sur « Ouvrir le prototype.command ».'; return draw(); }
  let worker;
  try { worker = Reel.worker || (Reel.worker = new Worker('moteur/ia.worker.js', { type: 'module' })); }
  catch (e) { Reel.warn = 'Le moteur de calcul n’a pas pu démarrer : ' + e.message; return draw(); }
  const job = Reel.job = { kind, id: rec.id, worker, step: 'Préparation…', start: Date.now(), text: '' };
  job.timer = setInterval(showStep, 1000);
  if (navigator.wakeLock) navigator.wakeLock.request('screen').then(l => { if (Reel.job === job) job.lock = l; else l.release().catch(() => {}); }).catch(() => {});
  let queue = Promise.resolve();
  const redraw = () => { if (!S.sheet) draw(); };
  worker.onmessage = ({ data }) => {
    queue = queue.then(async () => {
      if (Reel.job !== job) return;
      if (data.step) { job.step = data.step; showStep(); }
      if (data.computing) job.computing = job.computing || Date.now();
      if (data.block) { job.total = data.total; job.first = job.first || data.block; job.blockAt = job.blockAt || Date.now(); job.block = data.block; }
      if (data.error) { stopJob('Le calcul a échoué : ' + data.error); return redraw(); }
      if (data.done) {
        const now = Date.now(), load = job.computing ? job.computing - job.start : 0;
        await end();
        job.keep = true; stopJob();
        // 8 déc. 2026 (demande, ligne 11) : « Dernière transcription : 1 min 23 (dont 10 s de préparation). » ; traduction et questions gardent « Dernier calcul ».
        const timing = Reel.timing = { id: rec.id, kind, text: `${kind === 'transcribe' ? 'Dernière transcription' : 'Dernier calcul'} : ${duree((now - job.start) / 1000)} (dont ${duree(load / 1000)} de préparation).` };
        rec.timing = timing.text; await Base.save(rec).catch(() => {});
        return redraw();
      }
      await receive(data, job);
    }).catch(e => { stopJob('Une erreur est survenue : ' + e.message); redraw(); });
  };
  worker.onerror = e => { stopJob('Le moteur n’a pas démarré. ' + (e.message || '')); redraw(); };
  worker.postMessage({ type: kind, ...payload });
  draw();
}
function showStep() {
  const el = document.getElementById('job-step');
  const j = Reel.job;
  if (!el || !j) return;
  // Temps restant estimé d'après les blocs déjà transcrits pendant ce calcul.
  const left = j.block > j.first ? ` · reste environ ${mmss((Date.now() - j.blockAt) / (j.block - j.first) * (j.total - j.block + 1) / 1000)}` : '';
  el.textContent = `${j.step} · ${mmss((Date.now() - j.start) / 1000)}${left}`;
}
async function pcm(blob) {
  const context = new AudioContext({ sampleRate: 16000 });
  try { return (await context.decodeAudioData(await blob.arrayBuffer())).getChannelData(0); }
  finally { context.close(); }
}
// 11 déc. 2026 (audit cycles I3) : un son trop lourd pour un seul envoi (Groq : 25 Mo au plus ; souvent un long fichier importé) est
// décodé, puis découpé en morceaux de 10 min (WAV 16 kHz mono, environ 19 Mo), envoyés un par un. L'interview gardée ne change pas.
// Décoder demande de la mémoire : au-delà de MAX_MIN minutes d'un seul bloc, pas de découpage ici, ElevenLabs (pas de limite de poids) est proposé.
const Decoupe = {
  MORCEAU: 600, MAX_MIN: PHONE ? 30 : 180,
  tropLong: part => ((part && part.ms) || 0) > Decoupe.MAX_MIN * 60000,
  // Vrai quand Groq ne pourrait pas transcrire cette interview ici : une partie de plus de 24 Mo, trop longue pour être découpée.
  horsGroq: rec => (rec.parts || []).some(p => (p.bytes || 0) > ONLINE.groq.max && Decoupe.tropLong(p)),
  // Le début du fichier ressemble-t-il à un son ? (MP4/M4A/MOV/3GP, MP3, AAC, WAV, Ogg, FLAC, WebM, AIFF, CAF, AMR)
  sonConnu: async f => { const b = new Uint8Array(await f.slice(0, 12).arrayBuffer()), t = String.fromCharCode(...b);
    return /^(ID3|RIFF|OggS|fLaC|FORM|caff|#!AMR)/.test(t) || t.slice(4, 8) === 'ftyp' || (b[0] === 0xff && (b[1] & 0xe0) === 0xe0) || (b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3); },
  wav: x => { const b = new DataView(new ArrayBuffer(44 + x.length * 2)), t = (o, s) => [...s].forEach((c, i) => b.setUint8(o + i, c.charCodeAt(0)));
    t(0, 'RIFF'); b.setUint32(4, 36 + x.length * 2, true); t(8, 'WAVEfmt '); b.setUint32(16, 16, true); b.setUint16(20, 1, true); b.setUint16(22, 1, true);
    b.setUint32(24, 16000, true); b.setUint32(28, 32000, true); b.setUint16(32, 2, true); b.setUint16(34, 16, true); t(36, 'data'); b.setUint32(40, x.length * 2, true);
    for (let i = 0; i < x.length; i++) b.setInt16(44 + i * 2, Math.max(-1, Math.min(1, x[i])) * 0x7fff, true);
    return new Blob([b.buffer], { type: 'audio/wav' }); },
  async morceaux(rec, k, blob, S0, job) {
    const ou = `Choisissez ElevenLabs : touchez « ⋯ », puis « Mode de transcription ».`, mo = Math.round(blob.size / 1e6);
    if (Decoupe.tropLong(rec.parts[k])) throw new Error(`le son ${Reel.plages(rec, [k + 1])} pèse ${mo} Mo et dure plus de ${Decoupe.MAX_MIN} min : trop long pour être découpé ${selon('sur l’iPhone', 'ici')} avant l’envoi à ${S0.name}, qui n’accepte que 25 Mo par envoi. ${ou}`);
    job.step = 'Préparation du son : découpage en morceaux de 10 min…'; showStep();
    let x; try { x = await pcm(blob); } catch (e) { throw new Error(`le son ${Reel.plages(rec, [k + 1])} (${mo} Mo) n’a pas pu être découpé pour ${S0.name}, qui n’accepte que 25 Mo par envoi. ${ou}`); }
    if (!rec.parts[k].ms) { rec.parts[k].ms = Math.round(x.length / 16); rec.ms = rec.parts.reduce((sum, p) => sum + (p.ms || 0), 0); }
    const n = 16000 * Math.min(Decoupe.MORCEAU, Math.floor((S0.max - 1000) / 32000)), out = [];   // chaque morceau reste sous la limite du service (32 ko par seconde)
    for (let a = 0; a < x.length; a += n) { const b = Math.min(x.length, a + n); out.push({ file: new File([Decoupe.wav(x.subarray(a, b))], `partie-${k + 1}-morceau-${out.length + 1}.wav`, { type: 'audio/wav' }), base: a / 16000, s: (b - a) / 16000 }); }
    return out;
  }
};
// Aucun des moteurs ne dit qui parle. Proposition simple, À VÉRIFIER : un passage qui se termine par une question est
// attribué à la première voix (celle qui interroge), les autres à la deuxième. La page le dit sous la transcription.
function guessVoices(segs, combien) { for (const g of segs) g.s = combien === 1 ? 0 : /\?[\s»"”']*$/.test(g.x) ? 0 : 1; }
// 3 déc. 2026 (revue, n° 1) : ElevenLabs numérote les voix à sa façon dans CHAQUE envoi (une partie = 10 minutes). Au début de chaque
// partie, le texte le dit et propose d'échanger deux voix à partir de là. « C'est juste » retire le message.
Reel.joint = i => {
  const rec = current(), g = S.segs[i], before = Reel.avantVu(i);   // 9 déc. 2026 : un passage écarté (voix lointaine) ne compte pas
  if (!rec || !before || !(g.part > before.part) || !(rec.guessed === 'parts' || (rec.check || []).includes(g.part)) || (rec.joints || []).includes(g.part)) return '';
  const used = [...new Set(S.segs.filter(x => !x.hors).map(x => x.s))].sort((a, b) => a - b).slice(0, 4), pairs = used.flatMap((a, n) => used.slice(n + 1).map(b => [a, b]));
  if (!pairs.length) return '';
  // 9 déc. 2026 (demande) : plus de « Nouvelle partie du son » : le titre dit seulement « Les voix ont pu s’inverser ici ».
  const suite = (rec.check || []).includes(g.part);
  return `<div class="joint"><b>${suite ? 'Suite de l’interview' : 'Les voix ont pu s’inverser ici'}</b><span>${suite ? 'Les voix ont pu s’inverser ici. ' : ''}Vérifiez qui parle.</span><div>${pairs.map(([a, b]) => `<button data-act="swapVoices" data-i="${i}" data-x="${a}" data-y="${b}">⇄ ${pairs.length === 1 ? 'Inverser à partir d’ici' : `${esc(S.names[a])} et ${esc(S.names[b])}`}</button>`).join('')}<button data-act="jointOk" data-i="${i}">C’est juste</button></div></div>`;
};
const enoughNames = rec => { while (rec.names.length < (rec.combien || 0)) rec.names.push(`Interlocuteur ${rec.names.length + 1}`); };
// 3 déc. 2026 (revue, n° 2) : Groq ne reçoit QUE le son. Avant, le sujet, le lieu et les noms des voix partaient aussi, sans que l'appli le dise.
// ElevenLabs rend une liste de mots, chacun avec son heure et sa voix (« speaker_0 », « speaker_1 »…). On en fait des
// passages : un nouveau passage à chaque changement de voix, ou en fin de phrase quand le passage dépasse 45 mots.
// `voices` garde, pour CET envoi, la correspondance entre la voix du service et le numéro d'interlocuteur.
function scribeSegments(words, part, base, voices) {
  const out = [];
  let cur = null;
  const close = () => { if (cur && cur.x.trim()) { cur.x = cur.x.replace(/\s+/g, ' ').trim(); if (cur.w.length !== cur.x.split(' ').length) delete cur.w; out.push(cur); } cur = null; };
  for (const w of words || []) {
    if (w.type === 'audio_event') continue;
    if (w.type === 'spacing') { if (cur) cur.x += ' '; continue; }
    const id = w.speaker_id || 'speaker_0';
    if (!(id in voices)) voices[id] = Object.keys(voices).length;
    const s = voices[id], start = typeof w.start === 'number' ? w.start : (cur ? cur.start : 0);
    if (cur && (cur.s !== s || (cur.w.length >= 45 && /[.!?…]["»”’')\]]*\s*$/.test(cur.x)))) close();
    if (!cur) cur = { s, t: mmss(base + start), x: '', part, start: Math.round(start * 100) / 100, w: [] };
    cur.x += w.text; cur.w.push(Math.round(start * 100) / 100);
  }
  close();
  return out;
}
// Qui parle dans la suite, avant l'écoute : celui qui posait les questions continue de les poser, celui qui parlait le plus répond.
function suiteVoices(rec, found, combien) {
  const words = new Map(), asks = new Map();
  for (const g of rec.segs) { if (g.hors) continue; words.set(g.s, (words.get(g.s) || 0) + g.x.split(/\s+/).length); if (/\?[\s»"”']*$/.test(g.x)) asks.set(g.s, (asks.get(g.s) || 0) + 1); }
  const known = [...words.keys()], rate = s => (asks.get(s) || 0) / words.get(s);
  const ask = known.length > 1 ? [...known].sort((a, b) => rate(b) - rate(a) || words.get(a) - words.get(b))[0] : 0;
  const talk = known.filter(s => s !== ask || known.length < 2).sort((a, b) => words.get(b) - words.get(a))[0];
  const other = known.length > 1 ? talk : 1;
  for (const g of found) g.s = combien === 1 ? talk : /\?[\s»"”']*$/.test(g.x) ? ask : other;
}
// La suite s'ajoute APRÈS le texte déjà là : passages, corrections, noms et chapitres d'avant ne changent pas.
async function addSuite(rec, P, n, listened) {
  const found = P.segs, from = P.from;
  delete rec.partial; rec.heard = n;
  if (!found.length) { Reel.warn = 'Aucune parole reconnue dans la suite. Votre texte n’a pas changé.'; await Base.save(rec); refreshRow(rec); return false; }
  if (!listened) suiteVoices(rec, found, P.combien);
  const most = found.reduce((m, g) => Math.max(m, g.s), (P.combien || 1) - 1);
  while (rec.names.length <= most) rec.names.push(`Interlocuteur ${rec.names.length + 1}`);
  // ElevenLabs numérote les voix à sa façon dans chaque partie : l'avertissement est à chaque partie ; sinon, au début de la suite.
  const parts = [...new Set(found.map(g => g.part))];
  rec.check = [...(rec.check || []), ...(listened ? parts : parts.slice(0, 1))];
  if (rec.segs.some(g => g.ch)) found[0].ch = 'Suite';
  rec.guessed = rec.guessed || new Set([...rec.segs, ...found].map(g => g.s)).size > 1;
  rec.segs = [...rec.segs, ...majuscules(found, [...rec.segs].reverse().find(g => typeof g.x === 'string' && g.x.trim()))]; rec.ready = false;
  marquesEnChapitres(rec);   // 5 déc. 2026 (demande) : les moments posés pendant la suite
  refreshRow(rec);   // avant l'écriture : un appui à cet instant remettrait l'ancien texte
  const i = DATA.findIndex(d => d.rec === rec);
  if (current() === rec) Object.assign(S, { cur: i, segs: rec.segs, names: [...rec.names], screen: S.screen === 'process' ? 'text' : S.screen, droite: S.droite === 'process' ? 'text' : S.droite });
  try { await Base.save(rec); } catch (e) { written.delete(rec); throw e; }
  return true;
}
// 10 déc. 2026 (demande : « une transcription n'a pas mis de majuscule à la toute première phrase ») : chaque passage transcrit commence
// par une majuscule. Seule la première lettre change, et seulement si le mot n'en a pas déjà une ailleurs (« iPhone », « eBay » restent).
const majuscule = x => x.replace(/^([\s«"“'(¿¡—–.…-]*)(\p{Ll})(?!\p{L}*\p{Lu})/u, (m, avant, l) => avant + l.toLocaleUpperCase('fr-FR'));
// Un passage prend la majuscule s’il ouvre la transcription, change de voix, ou suit une phrase finie (. ! ? …, suivis ou non de » " ” ) ' ’) ;
// pas au milieu d’une phrase. Relecture Fable (10 déc.) : un passage vide ne compte pas, on regarde celui d'avant
// (avant = le dernier passage non vide du texte déjà là).
// 10 déc. 2026 (demande : « faut toujours une majuscule quand qq1 reprend la parole ») : la règle vaut aussi À L'AFFICHAGE et dans le
// Word, pour les interviews déjà transcrites et les passages redécoupés par l'écoute des voix (voix.js) : le passage i ouvre une prise de
// parole si c'est le premier passage non vide visible, ou si la voix du passage non vide visible d'avant est une autre.
const ouvreParole = (segs, i) => { let k = i - 1; while (k >= 0 && (segs[k].hors || typeof segs[k].x !== 'string' || !segs[k].x.trim())) k--; return k < 0 || segs[k].s !== segs[i].s; };
const majuscules = (found, avant) => { let p = avant;
  found.forEach(g => { if (typeof g.x !== 'string' || !g.x.trim()) return; if (!p || p.s !== g.s || /[.!?…][\s»"”)'’]*$/.test(p.x || '')) g.x = majuscule(g.x); p = g; }); return found; };
// L'ancienne transcription n'est remplacée qu'une fois la nouvelle complète, et d'un seul coup : la liste et l'écran suivent AVANT l'écriture,
// sinon un appui à cet instant remettrait l'ancien texte. L'ancien état (passages, voix, noms, chapitres) reste dans le retour en arrière.
async function remplace(rec, found, change) {
  const ici = current() === rec;
  const avant = rec.segs;
  change();
  rec.segs = majuscules(found); rec.ready = false; delete rec.joints; delete rec.check;
  reporteChapitres(avant, rec.segs);
  marquesEnChapitres(rec);   // 5 déc. 2026 (demande) : les moments posés à l'enregistrement, pas encore devenus chapitres
  refreshRow(rec);
  if (ici) Object.assign(S, { cur: DATA.findIndex(d => d.rec === rec), segs: rec.segs, names: [...rec.names], screen: S.screen === 'process' ? 'text' : S.screen, droite: S.droite === 'process' ? 'text' : S.droite, sel: null, find: '' });
  draw();
  try { await Base.save(rec); } catch (e) { written.delete(rec); throw e; }
}
async function transcribeOnline(rec, svc, suite) {
  Reel.demandeLangue = null;
  stopJob(); Reel.warn = '';
  const S0 = ONLINE[svc];
  // Clé de secours (11 déc. 2026) : sert directement si la principale est vide, sinon seulement si la principale est refusée.
  let key = keyOf(svc), secours = svc === 'scribe' ? keyOf('scribe2') : '', svcCle = svc;
  if (!key && secours) { key = secours; secours = ''; svcCle = 'scribe2'; }
  if (!key) { Reel.warn = `Pour transcrire via ${S0.name}, ajoutez votre clé ${S0.name} dans Réglages. Sinon, choisissez un autre service.`; return draw(); }
  if (!rec.parts.length) { Reel.warn = 'Aucun son à transcrire.'; return draw(); }
  const from = suite ? suite.from : 0, same = rec.partial && rec.partial.v === 2 && (rec.partial.from || 0) === from && rec.partial.model === svc && rec.partial.lang === rec.lang;
  if (!same) rec.partial = { v: 2, model: svc, lang: rec.lang, part: from, from, done: 0, segs: [] };
  if (suite) rec.partial.combien = suite.combien;
  const P = rec.partial, found = P.segs, n = rec.parts.length;
  const offset = k => rec.parts.slice(0, k).reduce((sum, p) => sum + (p.ms || 0), 0) / 1000;
  let detected = '';
  const manque = P.manque || (P.manque = []);   // B1 (analyse Fable) : parties refusées « son illisible » (code 400 ou 422), sautées ; gardé si l'envoi reprend plus tard
  const job = Reel.job = { kind: 'transcribe', id: rec.id, step: `Envoi à ${S0.name}…`, start: Date.now(), text: '', abort: new AbortController(), online: S0.name };
  job.timer = setInterval(showStep, 1000);
  // M3 (analyse Fable) : l'écran reste allumé pendant l'envoi, comme pour les calculs sur l'appareil (redemandé au retour : voir plus bas).
  if (navigator.wakeLock) navigator.wakeLock.request('screen').then(l => { if (Reel.job === job) job.lock = l; else l.release().catch(() => {}); }).catch(() => {});
  draw();
  try {
    for (let k = P.part; k < n; k++) {
      const blob = await Base.audio(rec, k);
      if (Reel.job !== job) return;
      if (blob) {
        // 11 déc. 2026 (audit cycles I3) : trop lourd pour un envoi : découpé en morceaux de 10 min (Decoupe) ; reprise au morceau près (P.done).
        const envois = S0.max && blob.size > S0.max ? await Decoupe.morceaux(rec, k, blob, S0, job) : [{ file: null, base: 0 }];
        if (Reel.job !== job) return;
        if (!envois[0].file) { const type = (rec.parts[k].type || blob.type || 'audio/mp4').split(';')[0];
          const ext = type.includes('webm') ? 'webm' : type.includes('wav') ? 'wav' : type.includes('mpeg') ? 'mp3' : type.includes('ogg') ? 'ogg' : 'm4a';
          envois[0].file = new File([blob], `partie-${k + 1}.${ext}`, { type }); }
        for (let j = envois.length > 1 ? P.done || 0 : 0; j < envois.length; j++) {
        const file = envois[j].file, base = envois[j].base;
        job.step = `Envoi à ${S0.name}${n > 1 ? ` : partie ${k + 1} sur ${n}` : ''}${envois.length > 1 ? ` (morceau ${j + 1} sur ${envois.length})` : ''}`; showStep();
        const send = async extra => {
          const form = new FormData();
          form.append('file', file);
          for (const [name, value] of extra) form.append(name, value);
          // M3 : délai maximal par envoi (20 Mo au plus, même sur un réseau lent). Passé ce délai, l'envoi est arrêté et c'est dit.
          const ici = new AbortController(), coupe = () => ici.abort(), timer = setTimeout(() => { job.lent = true; ici.abort(); }, Math.max(8 * 60e3, file.size / 50));   // audit I3 : un gros fichier (ElevenLabs) a plus de temps : 50 ko/s au moins
          job.abort.signal.addEventListener('abort', coupe);
          try { return await fetch(S0.url, { method: 'POST', headers: S0.auth(key), body: form, signal: ici.signal }); }
          catch (e) { if (job.lent && !job.abort.signal.aborted) throw new Error(`l’envoi du son ${Reel.plages(rec, [k + 1])} a pris trop de temps. Vérifiez la connexion, puis réessayez : la transcription reprendra à ${mmss(Reel.debut(rec, k) + base)}.`); throw e; }   // 9 déc. 2026 (relecture Fable v26, n° 8) : l'endroit, pas « la partie N »
          finally { clearTimeout(timer); job.abort.signal.removeEventListener('abort', coupe); }
        };
        let r;
        if (svc === 'groq') {
          // L'heure de chaque mot est demandée : elle sert à garder les heures justes quand une phrase change de passage.
          r = await send([['model', 'whisper-large-v3'], ['response_format', 'verbose_json'], ['temperature', '0'],
            ['timestamp_granularities[]', 'word'], ['timestamp_granularities[]', 'segment']]);
        } else {
          // Le modèle le plus récent d'abord ; s'il est refusé (422), le précédent, cité en exemple dans leur documentation.
          // Audit cycles M6 (11 déc. 2026) : « 5+ » (combien = 5) veut dire 5 ou plus : aucun nombre n'est imposé à ElevenLabs.
          const nb = suite ? suite.combien : rec.combien;
          const fields = model => [['model_id', model], ['diarize', 'true'], ['tag_audio_events', 'false'], ['timestamps_granularity', 'word'], ...(nb && nb < 5 ? [['num_speakers', String(nb)]] : [])];
          // Audit cycles M15 : le modèle accepté est retenu pour les parties suivantes (avant : v3 puis v2 renvoyés à chaque partie).
          const essai = async () => { if (job.modele) return send(fields(job.modele)); let x = await send(fields('scribe_v3'));
            if (x.status === 422 || x.status === 400) { x = await send(fields('scribe_v2')); if (x.ok) job.modele = 'scribe_v2'; } else if (x.ok) job.modele = 'scribe_v3'; return x; };
          r = await essai();
          const raison = secours ? await raisonCle(r) : '';
          if (raison) {
            // La clé principale est en cause. 11 déc. 2026 (demande) : rien en silence, l'appli DEMANDE avant d'utiliser la 2e clé.
            if (raison === 'clé invalide') noteCle('scribe', 'refus');   // audit cycles M3 : un crédit épuisé n'est pas une clé refusée
            const oui = await demandeCle(job, raison === 'crédit épuisé'
              ? `Le crédit de la 1re clé ${S0.name} est expiré. Utiliser celui de la 2e clé du même service ?`
              : `La 1re clé ${S0.name} est refusée. Utiliser la 2e clé du même service ?`);
            if (Reel.job !== job) return;
            if (!oui) { secours = ''; if (raison === 'crédit épuisé' && r.status !== 401 && r.status !== 403) throw new Error(`le crédit de votre compte ${S0.name} est épuisé pour ce mois.`); }
          }
          if (raison && secours) {
            // Oui : le même envoi part avec la clé de secours, et le reste de l'interview aussi.
            key = secours; secours = ''; svcCle = 'scribe2'; job.relais = raison;
            r = await essai();
            const raison2 = await raisonCle(r);
            if (raison2) { if (raison2 === 'clé invalide') noteCle('scribe2', 'refus');
              throw new Error(`la clé principale (${raison}) et la clé de secours (${raison2}) ont été refusées. Vérifiez-les dans Réglages, ${S0.name}. La transcription reprendra à ${mmss(Reel.debut(rec, k))}.`); }
          }
        }
        if (r.status === 400 || r.status === 422) { if (!manque.includes(k + 1)) manque.push(k + 1); P.code = r.status; }
        else if (!r.ok) {
          const non = r.status === 401 || r.status === 403 ? await refus(svc, r) : null;
          if (non && non[0] === 'refus') noteCle(svcCle, 'refus');
          throw new Error(non ? non[1]
            : r.status === 402 ? `le crédit de votre compte ${S0.name} est épuisé.`   // audit cycles M1 (402 = paiement demandé)
            : r.status === 429 ? `la limite de ${S0.name} est atteinte. Réessayez plus tard : la transcription reprendra à ${mmss(Reel.debut(rec, k))}.`
            : r.status === 413 ? `le son ${Reel.plages(rec, [k + 1])} est trop lourd pour ${S0.name}.`   // 9 déc. 2026 (relecture Fable v26, n° 8)
            : r.status >= 500 ? `${S0.name} est en panne (code ${r.status}). Réessayez dans un moment.`
            : `${S0.name} n’a pas pu lire ce son (code ${r.status}).`);
        }
        if (r.ok) noteCle(svcCle, 'ok');
        let data = {};   // audit cycles M2 : une page d'erreur au lieu de JSON donnait un message technique en anglais
        if (r.ok) try { data = await r.json(); } catch (e) { throw new Error(`${S0.name} a renvoyé une réponse illisible (peut-être une panne passagère). Réessayez dans un moment : la transcription reprendra à ${mmss(Reel.debut(rec, k) + base)}.`); }
        // 11 déc. 2026 (demande) : la durée de ce son est ajoutée au compteur de la clé qui l'a transcrit ; Groq : ses limites, s'il les dit.
        if (svc === 'groq') Compte.limites('groq', r);
        if (r.ok) { Compte.ajoute(svcCle, envois.length > 1 ? envois[j].s : (rec.parts[k].ms || 0) / 1000 || +data.duration || 0); (job.cles = job.cles || new Set()).add(svcCle); }
        // langue reconnue par le service (sert à l'étiquette FR / EN et à proposer la traduction)
        const heard = String(data.language || data.language_code || '').toLowerCase();
        if (heard) detected = langueDe(heard);   // 8 déc. 2026, soir : la vraie langue (avant : tout ce qui n'était pas l'anglais devenait « français »)
        if (!r.ok) { /* partie sautée (B1) */ } else if (svc === 'groq') {
          // un morceau (I3) : ses heures partent du début du morceau ; elles sont remises à l'heure de la partie
          const decale = L => base ? L.map(g => ({ ...g, start: (g.start || 0) + base, ...(typeof g.end === 'number' && { end: g.end + base }) })) : L;
          const segs = decale(data.segments && data.segments.length ? data.segments : data.text ? [{ start: 0, text: data.text }] : []);
          const words = decale(Array.isArray(data.words) ? data.words : []);
          found.push(...segs.filter(g => (g.text || '').trim()).map(g => {
            const x = g.text.trim(), seg = { s: 1, t: mmss(offset(k) + (g.start || 0)), x, part: k, start: g.start || 0, ...(g.end > g.start && { e: g.end }) };
            // Heure de début de chaque mot, seulement si Groq rend exactement autant de mots que le texte en contient.
            const mine = g.end === undefined ? [] : words.filter(w => w.start >= (g.start || 0) - 0.01 && w.start < g.end - 0.01);
            if (mine.length && mine.length === x.split(/\s+/).length) seg.w = mine.map(w => Math.round(w.start * 100) / 100);
            else { const w = Voix.heures(x, mine); if (w) seg.w = w; }
            return seg;
          }));
        } else {
          found.push(...(Array.isArray(data.words) && data.words.length ? scribeSegments(data.words, k, offset(k), {}) : data.text ? [{ s: 0, t: mmss(offset(k)), x: data.text.trim(), part: k, start: 0 }] : []));
        }
        if (j + 1 < envois.length) { P.done = j + 1; await Base.save(rec); if (Reel.job !== job) return; }
        }
      }
      P.part = k + 1; P.done = 0;
      await Base.save(rec);
    }
    if (Reel.job !== job) return;
    // Relecture Fable (9 déc.), mineur : si TOUTES les parties ont été refusées (400 ou 422), ce n'est pas « une partie illisible » :
    // l'erreur d'avant est gardée (rien n'est sauté), et un nouvel essai repart du début.
    if (manque.length && Array.from({ length: n - from }, (_, j) => from + j + 1).every(k => manque.includes(k))) {
      const code = P.code; delete rec.partial; Base.save(rec).catch(() => {});
      throw new Error(`${S0.name} n’a pas pu lire ce son${code ? ` (code ${code})` : ''}.`);
    }
    const took = (Date.now() - job.start) / 1000;
    stopJob();
    // 11 déc. 2026 : après la transcription, le crédit ElevenLabs de la (ou des) clé(s) utilisée(s) est relu (appel gratuit, aucun son).
    for (const c of job.cles || []) if (c !== 'groq') Compte.credit(c).then(() => { if (pageGauche() === 'settings') draw(); });
    rec.timing = `Dernière transcription : ${duree(took)} (en ligne, ${S0.name}).`;   // 8 déc. 2026 (demande, ligne 11) : même forme que la transcription sur l'ordinateur
    // B1 : comme pour la transcription sur l'appareil, la partie illisible manque, et c'est dit.
    // 9 déc. 2026 (relecture Fable v26, n° 8) : l'endroit dans l'enregistrement (« de 10:02 à 20:05 »), plus « la partie 2 ».
    const trous = manque.length ? `Le son ${Reel.plages(rec, manque)} n’a pas pu être lu par ${S0.name} : il manque dans la transcription.` : '';
    // 11 déc. 2026 : la clé de secours a servi ; c'est dit (jamais la clé elle-même).
    const relais = job.relais ? `Clé principale refusée (${job.relais}) : la clé de secours a pris le relais.` : '';
    // Le relais est dit à la même place que la question, en bas de l'écran (un avertissement passager pouvait ne pas se voir).
    if (relais) { const fin = () => { if (Reel.demandeCle && Reel.demandeCle.fin === fin) { Reel.demandeCle = null; placeDemandeCle(); } }; Reel.demandeCle = { texte: relais, info: true, fin }; }
    if (suite) { if (await addSuite(rec, P, n, svc === 'scribe' && suite.combien !== 1) && window.Voix) { if (svc === 'groq') Voix.apres(rec, suite); else setTimeout(() => Voix.mesure(rec), 0); } if (trous) Reel.warn = (Reel.warn ? Reel.warn + ' ' : '') + trous; return draw(); }
    delete rec.partial;
    if (!found.length) { rec.heard = n; if (detected) { rec.lang = detected; rec.langSure = true; } Reel.warn = 'Aucune parole reconnue.' + (trous ? ' ' + trous : ''); await Base.save(rec); return draw(); }
    await remplace(rec, found, () => {
      rec.heard = n; if (detected) { rec.lang = detected; rec.langSure = true; }
      // Groq ne dit pas qui parle : proposition d'après les questions. ElevenLabs le dit : ses voix sont gardées.
      if (rec.combien === 1) { guessVoices(found, 1); rec.guessed = false; }
      else if (svc === 'groq') { guessVoices(found); rec.guessed = true; }
      else {
        rec.guessed = n > 1 ? 'parts' : false;
        const most = found.reduce((m, g) => Math.max(m, g.s), 0);
        while (rec.names.length <= most) rec.names.push(`Interlocuteur ${rec.names.length + 1}`);
      }
      enoughNames(rec);
    });
    if (svc === 'groq' && window.Voix) Voix.apres(rec);
    else if (window.Voix) setTimeout(() => Voix.mesure(rec), 0);   // 9 déc. 2026 : ElevenLabs, pas d'écoute ; voix lointaines mesurées si la case est cochée (rien sinon)
    // L'écoute des voix (Voix.apres) efface l'avertissement en démarrant : il est remis juste après, et gardé dans la ligne de la dernière transcription.
    // Audit cycles M5 (11 déc. 2026) : ElevenLabs a entendu moins de voix que de personnes annoncées : c'est dit, avec la marche à suivre.
    const entendues = svc === 'scribe' ? new Set(found.map(g => g.s)).size : 0;
    if (svc === 'scribe' && rec.combien >= 2 && entendues < rec.combien) setTimeout(() => { Reel.warn = (Reel.warn ? Reel.warn + ' ' : '') + `${S0.name} n’a distingué que ${entendues} voix sur les ${rec.combien}${rec.combien >= 5 ? ' ou plus' : ''} annoncées : vérifiez qui parle. Pour réessayer, ${touchez} « ⋯ », puis « Retranscrire mon interview ».`; draw(); }, 60);
    if (trous) { rec.timing += ' ' + trous; Base.save(rec).catch(() => {}); }
    if (trous) setTimeout(() => { Reel.warn = (Reel.warn ? Reel.warn + ' ' : '') + trous; draw(); }, 50);
  } catch (e) {
    if (e.name === 'AbortError') return;
    const offline = e instanceof TypeError;   // fetch : pas de réseau, ou appel bloqué
    if (Reel.job === job) stopJob();
    // M3 : la page a été cachée pendant l'envoi (écran verrouillé, autre appli) : la cause la plus probable est dite.
    if (offline && job.cache) Reel.warn = 'L’envoi a été interrompu (écran verrouillé ou réseau). Ce qui est déjà transcrit est gardé : relancez la transcription, elle reprendra là où elle s’est arrêtée.';
    else Reel.warn = offline ? `${S0.name} est injoignable : vérifiez la connexion Internet${selon(' (le mode Avion coupe l’envoi)', '')}. Ce qui est déjà transcrit est gardé.` : `La transcription via ${S0.name} s’est arrêtée : ` + e.message;
  }
  draw();
}
async function transcribe(rec, suite) {
  if (ONLINE[voiceFor(rec)]) return transcribeOnline(rec, voiceFor(rec), suite);
  stopJob(); Reel.warn = '';
  if (!rec.parts.length) { Reel.warn = 'Aucun son à transcrire.'; return draw(); }
  // Garde-fou : chaque bloc transcrit est écrit aussitôt. Si la page est fermée, le calcul reprend au bloc suivant
  // de la partie en cours. Le son n'est lu qu'une partie à la fois (10 minutes au plus pour un nouvel enregistrement).
  const voice = voiceFor(rec);
  const from = suite ? suite.from : 0, same = rec.partial && rec.partial.v === 2 && (rec.partial.from || 0) === from && rec.partial.model === voice && rec.partial.lang === rec.lang;
  if (!same) rec.partial = { v: 2, model: voice, lang: rec.lang, part: from, from, done: 0, segs: [] };
  if (suite) rec.partial.combien = suite.combien;
  const P = rec.partial, found = P.segs, n = rec.parts.length;
  const offset = k => rec.parts.slice(0, k).reduce((sum, p) => sum + (p.ms || 0), 0) / 1000;
  // 9 déc. 2026 : la bibliothèque (transformers.js 3.7.2) ne reconnaît pas la langue (sans langue, elle impose l'anglais). La langue est
  // donc : celle trouvée par Groq / ElevenLabs (rec.langSure), sinon celle déjà reconnue pour ce calcul (P.langue, reprise), sinon
  // reconnue par le modèle lui-même sur les 30 premières secondes (detecterLangue, ia.worker.js). rec.lang n'est changé qu'à la fin
  // (rec.partial.lang le compare pour reprendre au bon endroit).
  startJob('transcribe', rec, { count: rec.parts.length, first: P.part, model: voice, language: rec.langSure ? rec.lang : P.langue || null, skip: P.done }, async (data, job) => {
    if (data.need !== undefined) {
      let samples = null;
      try {
        const blob = await Base.audio(rec, data.need);
        if (blob) {
          samples = (await pcm(blob)).slice();
          if (!rec.parts[data.need].ms) { rec.parts[data.need].ms = Math.round(samples.length / 16); rec.ms = rec.parts.reduce((sum, p) => sum + (p.ms || 0), 0); }
        }
      } catch (e) { Reel.warn = `Le son ${Reel.plages(rec, [data.need + 1])} n’a pas pu être lu : il manque dans la transcription.`; }   // 9 déc. 2026 (relecture Fable v26, n° 8)
      return job.worker.postMessage({ type: 'part', samples }, samples ? [samples.buffer] : []);
    }
    // 9 déc. 2026 (demande) : le modèle hésite sur la langue : on s'arrête et on la demande (le modèle reste chargé).
    if (data.hesite) { Reel.demandeLangue = { id: rec.id, suite: suite || null }; job.keep = true; stopJob(); return draw(); }
    if (data.langue) { P.langue = data.langue; return Base.save(rec); }     // langue reconnue par le modèle (gardée pour une reprise)
    if (data.partDone !== undefined) { P.part = data.partDone + 1; P.done = 0; return Base.save(rec); }
    if (!data.segments) return;
    found.push(...data.segments.map(g => ({ s: 1, t: mmss(offset(g.part) + g.start), x: g.text, part: g.part, start: g.start })));
    P.done++;
    await Base.save(rec);
  }, async () => {
    // 9 déc. 2026 : langue reconnue, notée à la fin (pour une nouvelle transcription : dans remplace, pour que « Reculer » garde l'ancienne)
    const noterLangue = () => { if (P.langue && !rec.langSure) { rec.lang = P.langue; rec.langSure = true; } };
    if (suite) { noterLangue(); if (await addSuite(rec, P, n, false) && window.Voix) Voix.apres(rec, suite); return; }
    delete rec.partial;
    if (!found.length) { rec.heard = n; noterLangue(); Reel.warn = 'Aucune parole reconnue.'; await Base.save(rec); return; }
    await remplace(rec, found, () => { rec.heard = n; noterLangue(); guessVoices(found, rec.combien); rec.guessed = rec.combien !== 1; enoughNames(rec); });
    if (window.Voix) Voix.apres(rec);
  });
}
// 8 déc. 2026, soir (demande) : langues reconnues, et traduction vers le français pour l'anglais et l'allemand (modèles sur l'appareil, rien n'est envoyé).
// Groq donne « german », ElevenLabs « deu » / « de » : tout est ramené à un nom simple.
const langueDe = h => { h = String(h || '').toLowerCase(); return /^(en|eng|english)\b/.test(h) ? 'english' : /^(de|deu|ger|german)\b/.test(h) ? 'german' : /^(fr|fra|fre|french)\b/.test(h) ? 'french' : /^(it|ita|italian)\b/.test(h) ? 'italian' : /^(es|spa|spanish)\b/.test(h) ? 'spanish' : h || 'french'; };
// Tailles lues sur Hugging Face le 8 déc. 2026 (version allégée : encodeur + décodeur ≈ 107 et 109 Mo ; avant, « ≈ 80 Mo » était faux).
const TRADUCTION = { english: ['Xenova/opus-mt-en-fr', '≈ 110 Mo'], german: ['Xenova/opus-mt-de-fr', '≈ 110 Mo'] };
function translate(rec) {
  const list = rec.segs.filter(g => !g.fr && !g.hors), m = Object.prototype.hasOwnProperty.call(TRADUCTION, rec.lang) ? TRADUCTION[rec.lang] : null;
  if (!list.length || !m) return;
  startJob('translate', rec, { texts: list.map(g => g.x), model: m[0] }, async data => {
    if (!data.translation) return;
    list[data.translation.k].fr = data.translation.text;
    await Base.save(rec);
  }, async () => {});
}

// ---------- Chapitres ----------
// 5 déc. 2026 (demande) : plus de chapitres automatiques (un toutes les 3 minutes, nommés d'après deux mots fréquents : peu utiles).
// Les chapitres se posent à la main (« Ajouter des chapitres », en mode Modifier). Après « Retranscrire », chacun est reporté sur le
// nouveau passage le plus proche dans le temps, dans la même partie de l'enregistrement.
// 5 déc. 2026 (demande) : les repères posés pendant l'enregistrement (bouton « Repère », inchangé) deviennent des chapitres dans le texte.
// Chaque moment (`rec.marks`, en ms depuis le début de l'enregistrement) donne « Chapitre N » au passage dont le début (`start`, en s dans sa
// partie) est le plus proche, dans la même partie ; N = son rang parmi les chapitres, dans l'ordre du texte. Un passage qui a déjà un chapitre le garde.
// `rec.marksFaits` compte les moments déjà traités : un chapitre supprimé ensuite n'est jamais recréé ; un moment d'une partie pas encore transcrite attend.
function marquesEnChapitres(rec) {
  const M = rec.marks || [], L = rec.segs || [], P = rec.parts || [];
  let n = Math.min(rec.marksFaits || 0, M.length);
  if (n >= M.length || !L.length) return false;
  const cibles = new Set(), n0 = n;
  for (; n < M.length; n++) {
    let t = M[n], k = 0;
    while (k < P.length - 1 && t > (P[k].ms || 0)) t -= P[k++].ms || 0;
    const ici = L.filter(g => (g.part || 0) === k);
    if (!ici.length) break;
    let best = null; t /= 1000;
    ici.forEach(g => { if (typeof g.start === 'number' && !g.hors && (!best || Math.abs(g.start - t) < Math.abs(best.start - t))) best = g; });
    if (best && !best.ch) cibles.add(best);
  }
  rec.marksFaits = n;
  let r = 0; L.forEach(g => { if (g.ch || cibles.has(g)) r++; if (cibles.has(g)) g.ch = `Chapitre ${r}`; });
  return n > n0;
}
Reel.marquesEnChapitres = marquesEnChapitres;
function reporteChapitres(anciens, nouveaux) {
  anciens.filter(g => g.ch && g.start !== undefined).forEach(g => {
    let best = null;
    nouveaux.forEach(n => { if (n.start !== undefined && (n.part || 0) === (g.part || 0) && (!best || Math.abs(n.start - g.start) < Math.abs(best.start - g.start))) best = n; });
    if (best) best.ch = best.ch ? best.ch + ' · ' + g.ch : g.ch;
  });
}

// ---------- Lecture vocale : l’état de l’enregistrement est annoncé à chaque changement ----------
// Un seul onglet à la fois (`Onglet`, moteur.js) : l'écran de celui qui n'a pas la main.
const AILLEURS = '<div class="phone"><div class="screen"><div class="scroll center" style="display:flex;flex-direction:column;justify-content:center;gap:14px" role="alert"><h2>L’appli est déjà ouverte ailleurs</h2><p>Elle ne marche que dans un onglet à la fois, pour que vos corrections ne s’effacent pas entre elles.</p><p class="mut">Fermez l’autre onglet ou l’autre fenêtre, puis ' + touchez + ' « Réessayer ». Vos interviews ne sont pas touchées.</p><button class="btn" onclick="location.reload()">Réessayer</button></div></div></div>';   // 8 déc. 2026 (relecture) : « cliquez sur » sur l'ordinateur
Onglet.onPerdu = () => {   // cet onglet dormait : un autre a pris la suite
  Base.ferme = Reel.ailleurs = true;
  stopRetry(); Micro.cancel(); stopJob(); Lecteur.stop(); clearTimeout(ficheTimer); clearTimeout(editTimer); Corbeille.list = [];
  finNul(); Object.assign(S, { live: false, ready: false, edit: null, qui: null, sheet: null });
  if (Micro.r) Micro.close().catch(() => {}).then(() => { Micro.r = null; });
  draw();
};
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') return;
  if (Reel.ailleurs && navigator.locks && navigator.locks.query) navigator.locks.query().then(q => { if (!q.held.some(l => l.name === Onglet.NOM)) location.reload(); }).catch(() => {});
});
let spoken = '';
const plainDraw = draw;
draw = () => {
  if (Reel.ailleurs) { stage.innerHTML = AILLEURS; return fit(); }
  if (!S.sheet) Reel.audioReady = null;   // libère la mémoire dès que la fiche est refermée
  const t0 = document.querySelector('.tete.seule'), haut = t0 ? t0.scrollTop : -1, cale = t0 ? t0.style.paddingBottom : '';
  plainDraw();
  const t1 = haut >= 0 && document.querySelector('.tete.seule'); if (t1) { t1.style.paddingBottom = cale; t1.scrollTop = haut; }   // un service coché : l'avertissement reste en haut
  const state = S.live ? (S.stopped ? 'Enregistrement arrêté.' : S.paused ? 'Enregistrement en pause.' : 'Enregistrement en cours.') : (spoken ? 'Enregistrement terminé.' : '');
  const text = [state, S.live ? Reel.warn : ''].filter(Boolean).join(' '), zone = document.getElementById('announce');
  if (text !== spoken && zone) zone.textContent = text;
  spoken = S.live ? text : '';
};

// ---------- Écrans remplacés ----------
const demo = { process: V.process, settings: V.settings, home: V.home };
const SLEEPY = PHONE ? 'Cet iPhone peut éteindre l’écran, ce qui couperait le micro. Dans ses réglages : Luminosité et affichage > Verrouillage automatique > Jamais.' : `Si l’écran s’éteint, le micro peut se couper : réglez la mise en veille ${DU_APPAREIL}.`;   // 8 déc. 2026 (relecture)
// 9 déc. 2026 (demande) : plus d'explication sous « Prêt pour l’enregistrement » (avant : AVANT, « Un appel ou un message peut couper le
// micro… »). Sur l'iPhone, un simple rappel au-dessus du titre : « Mode avion activé ? » (l'appli ne peut pas savoir s'il l'est).
const AVION = PHONE ? '<p class="avionq">Mode avion activé ?</p>' : '';
// 3 déc. 2026 (demandes) : plus de fenêtre « Avant d'enregistrer ». « Enregistrer une interview » mène ici, prêt ; rien ne démarre
// avant le bouton rouge.
// 4 déc. 2026 (demandes) : plus de champ de titre (il est dans la fiche, après) ; une seule page avant et pendant l'enregistrement. Le temps,
// les barres et le gros bouton ne bougent pas : au démarrage, « Repère » et « Sauvegarder » apparaissent à leur place, déjà réservée.
// 9 déc. 2026 (demande) : écran d'alerte rouge plein, par-dessus tout, tant que l'alarme est en cours (Alarme). 10 déc. 2026 (relecture Fable v26) : silence total (Alarme.nul) : rien n'est arrêté, donc pas de « Reprendre » ; « Fermer » ou un appui n'importe où le referme.
const ALARME = () => Alarme.retour && !Alarme.on ? `<div class="alarme" role="alert" data-act="alarmeOk"><div class="alarme-in"><h2>Le son est revenu</h2><p>${esc(Alarme.retour)}</p><button class="btn" data-act="alarmeOk">Fermer</button></div></div>` : Alarme.nul ? `<div class="alarme" role="alert" data-act="alarmeOk"><div class="alarme-in"><h2>Le micro n’envoie plus aucun son</h2><p>${esc((Reel.warnMicro || "").replace(/^Le micro n’envoie plus aucun son d/, "D"))}</p><button class="btn" data-act="alarmeOk">Fermer</button></div></div>` : `<div class="alarme" role="alert"><div class="alarme-in"><h2>L’enregistrement est coupé</h2><p>${esc(Reel.warnMicro || '')}</p><button class="btn" data-act="resume">● Reprendre l’enregistrement</button><button class="btn vert" data-act="finish">Sauvegarder</button></div></div>`;
// Toujours présent : pendant l'enregistrement, ce bloc est caché (comme le titre) mais garde sa place, pour que le temps et les boutons ne bougent pas.
// 9 déc. 2026 (demande) : « Émettre un bip sonore de test » (avant : « Tester le signal sonore »), sans phrase d'explication, SOUS la rangée
// Repère / Démarrer / Sauvegarder, sur l'iPhone comme sur l'ordinateur. Caché (place gardée) et désactivé pendant « Ouverture du micro… » et
// pendant l'enregistrement.
const TEST_SON = cache => `<div class="testson"${cache ? ' style="visibility:hidden" aria-hidden="true"' : ''}><button class="textlink" ${cache ? 'disabled' : 'data-act="testSon"'}>Faire un test de son</button></div>`;
V.record = () => {
  const live = S.live, wait = S.ready && !live, stop = live && S.stopped, off = !live ? 'style="visibility:hidden" disabled' : '';
  // 7 déc. 2026 (demande) : « Prêt pour l’enregistrement » avec le logo avant de démarrer, « Enregistrement en cours » ensuite (même place).
  // 8 déc. 2026 (relecture) : sur l'ordinateur, c'est le navigateur qui demande le micro, et l'on clique.
  const etat = stop ? 'ARRÊTÉ' : S.paused ? 'EN PAUSE' : `<span class="titrerec">${mark(30)}Enregistrement en cours</span>`;
  return `${nav(live || wait ? 'home' : S.back && S.back !== 'record' ? S.back : 'welcome', live ? '<button class="delbig" data-act="discard">Supprimer</button>' : '')}${live && !S.agreed ? '<div class="consent"><span style="flex:1">Avez-vous demandé l’accord de vos interlocuteurs ?</span><button data-act="agree">Accord reçu</button></div>' : ''}${message()}
 <div class="center recmid">${live ? '' : Sauve.placeBox('enreg', 1) /* relecture Fable v26 : dès 1 supprimée */}<div class="avion ${live ? 'encours' : ''}"><div ${live ? 'aria-hidden="true"' : ''}>${AVION}<h2 class="titrerec">${mark(30)}Prêt pour l’enregistrement</h2></div>${live ? `<div class="etatrec"><b style="color:${stop || S.paused ? '#F2C46D' : '#fff'}">${etat}</b><p class="mut small" id="saved">${stop ? 'Reprenez : la suite s’ajoute à la fin.' : ''}</p><p class="mut small" id="sound">${S.marks ? `${S.marks} repère${S.marks > 1 ? 's' : ''} posé${S.marks > 1 ? 's' : ''}` : ''}</p>${'' /* P16 (P10) : plus de phrase sur l’écran qui s’éteint */}</div>` : ''}</div><div class="time" ${live ? 'data-time' : ''}>${clock(live ? S.sec : 0)}</div><div class="meter">${'<i></i>'.repeat(30)}</div>${wait ? `<p class="mut small ouvremicro" role="status">Ouverture du micro… Rien n’est encore enregistré. ${selon('Si l’iPhone demande le micro, touchez « Autoriser ».', 'Si le navigateur demande le micro, cliquez sur « Autoriser ».')}</p>` : ''}</div>
 ${stop && Alarme.on && !S.sheet ? '' : stop ? `<div class="bottom" style="display:flex;flex-direction:column;gap:10px"><button class="btn red" data-act="resume">● Reprendre l’enregistrement</button><button class="btn vert" data-act="finish">Sauvegarder</button></div>`
  : `${TEST_SON(live || wait)}<div class="ctl">${live ? `<button class="main" data-act="pause"><span>${S.paused ? ic.play : ic.pause}</span>${S.paused ? 'Reprendre' : 'Pause'}</button>` : `<button class="main" ${wait ? 'disabled' : 'data-act="start"'} aria-label="Démarrer l’enregistrement"><span>${ic.play}</span>Démarrer</button>`}${live ? `<button class="sauve" data-act="finish"><span>${ic.stop}</span>Sauvegarder</button>` : ''}</div>`}${live && (Alarme.on || Alarme.retour) && !S.sheet ? ALARME() : ''}`;   // une fenêtre ouverte (place manquante : Sauve.openPlace) passe devant
};

const jobBox = () => `<div class="card pad"><b id="job-step">${esc(Reel.job.step)}</b><div class="progress"><i></i></div><p class="small mut">${Reel.job.abort ? `Le son est envoyé à ${Reel.job.online}. Gardez cette page ouverte.` : 'Calcul sur cet appareil. Gardez cette page ouverte.'}</p><button class="btn soft" data-act="jobStop">Arrêter</button></div>`;

// 3 déc. 2026 (demande) : un seul choix visible ; un appui l'ouvre, et chaque mode touché montre sa description.
// 3 déc. 2026 (demandes) : « Transcrire » et « Retranscrire » demandent combien de personnes ont parlé, puis avec quel service. Les deux
// questions s'affichent sous le bouton, comme les choix de « Sauvegarder une copie » ; un second appui referme.
// 5 déc. 2026 (demande) : cet avertissement en gros et en gras ; « Retranscrire » le fait venir tout en haut de l'écran (`montreChoix`).
// 9 déc. 2026 (relecture Fable v26, mineur) : si des passages ont été écartés ou gardés (voix lointaines), la phrase dit que ces choix seront perdus.
const REMPLACE = rec => '<p class="remplace" style="margin:10px 2px 0">La transcription actuelle et vos corrections seront remplacées.' + (rec && rec.segs.some(g => g.hors || g.garde) ? ' Vos choix « Écarter » et « Garder » (voix lointaines) seront aussi perdus.' : '') + '</p>';
const choixIci = (rec, suite) => { const k = S.choix; if (!k || k.id !== rec.id || k.suite !== suite) return '';
  const perdu = S.screen === 'text' && !suite ? REMPLACE(rec) : '';
  // 3 déc. 2026 (demande) : cette question ne vient qu'avec Groq, après « Lancer la transcription ». Groq n'a pas de réglage pour la recevoir :
  // le nombre sert juste après, quand l'appli compare elle-même les voix. ElevenLabs distingue les voix sans cette aide.
  if (k.t === 'combien') return `${perdu}<div id="choix" style="margin-top:12px"><div class="card pad"><b>${suite ? 'Combien de personnes parlent dans la suite' : 'Combien de personnes ont parlé'}, vous compris ?</b><span class="dit">Groq écrit le texte. Ce nombre aide ensuite l’appli à reconnaître qui parle.</span><div class="combien">${[1, 2, 3, 4, 5, 6].map(n => `<button data-act="combien" data-v="${n}" class="${rec.combien === n ? 'on' : ''}">${n}</button>`).join('')}</div><button class="textlink" data-act="combien" data-v="0" style="display:block;margin:12px auto 0;font-size:13.5px">Je ne sais pas</button>${Reel.caseLoin ? Reel.caseLoin(rec) : ''}</div></div>`;   // 9 déc. 2026 (demande) : « Ignorer les voix lointaines », juste sous le nombre de personnes (moteur/voix.js)
  // 3 déc. 2026 (demande) : aucun service choisi d'avance ; chaque service a sa description sous son nom, et « Lancer » s'ouvre sous celui qu'on touche.
  const on = k.where, list = suite ? MODELS.voice.filter(m => ONLINE[m[0]]) : MODELS.voice;
  return `${perdu}<div id="choix" style="margin-top:12px"><div class="card">${list.map(x => `<button class="row choixrow" data-act="where" data-v="${x[0]}" aria-pressed="${x[0] === on}"><span style="text-align:left"><b>${x[1]}</b><span class="dit">${x[2]}</span>${ONLINE[x[0]] && rec.parts.length && !String(rec.id).startsWith('demo') && ['', 'refus'].includes(etatCle(x[0])) ? `<span class="dit" style="color:var(--warn)">🔑 ${etatCle(x[0]) ? 'Votre clé a été refusée : elle est à recoller dans Réglages.' : ONLINE[x[0]].faut}</span>` : ''}</span><span class="coche">${x[0] === on ? '✓' : ''}</span></button>`).join('')}</div>${['scribe', 'local'].includes(on) && Reel.caseLoin ? `<div class="card" style="margin-top:12px">${Reel.caseLoin(rec)}</div>` : ''}</div>`; };   // sans question du nombre de personnes (ElevenLabs, sur l'ordinateur) : la case vient sous le service choisi
// Rien n'est écrit tant qu'aucune copie n'existe (3 déc. 2026, demande).
const dejaCopie = rec => { const t = Sauve.etat(rec); return t ? `<p class="small mut dejacopie" style="margin:10px 2px 0">${t}</p>` : ''; };
Reel.choisit = rec => !(Reel.job && Reel.job.id === rec.id) && ouvre(rec);
// Un choix est ouvert : le bouton du dessus passe en bleu clair, le seul bouton plein est celui qui valide (3 déc. 2026, demande).
const ouvre = rec => S.copie === rec.id || !!(S.choix && S.choix.id === rec.id);
// 3 déc. 2026 (demande) : dès qu'on touche « Transcrire » ou « Sauvegarder une copie », l'autre bouton disparaît ; « Revenir en arrière »,
// toujours visible tout en bas, ramène les deux.
// 4 déc. 2026 (demande) : le bouton qui valide est toujours là, au-dessus de « Revenir en arrière », quel que soit le choix (gris tant que rien
// n'est choisi). Toucher un choix le coche, sans changer sa forme. Seule la question « combien de personnes » (Groq) répond d'un appui.
const valider = rec => S.copie === rec.id ? Sauve.valider(rec) : S.choix.t === 'choix' ? `<button class="btn" data-act="lancer" ${S.choix.where ? '' : 'disabled'}>Valider la ${rec.segs.length && !S.choix.suite ? 're' : ''}transcription</button>` : '';
// 5 déc. 2026 (demandes) : un ✓ vert à droite de « Supprimer », d'« Options » et de « Revenir en arrière », toujours à la même place.
// Quelque chose est ouvert : il le referme. Tout est fermé : il ramène à la liste des interviews.
const COCHE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.500l4.500 4.500L19 7.500"/></svg>';
const coche = ouvert => `<button class="valide" ${ouvert ? 'data-act="valide"' : 'data-go="home"'} aria-label="Valider">${COCHE}</button>`;
// Version 16 (demande) : le menu « Options » s’ouvre EN SUPERPOSITION, ancré juste au-dessus de [Options] [✓], qui ne bougent pas et ne changent
// pas de taille ; rien d’autre dans la page ne bouge. Un toucher en dehors (ou sur Options) le referme (prototype.html, écouteur des appuis).
// 10 déc. 2026 (maquette options-resumer, validée) : `haut` = la feuille des choix (Exporter, Transcrire), posée juste au-dessus des boutons.
const menuOpt = (o, items, haut = '') => `<div class="valrang menuancre">${o ? `<div class="menuopt" role="group" aria-label="Options">${haut}${items}</div>` : ''}<button class="btn options" data-act="options" aria-expanded="${o}">Options</button>${coche(o)}</div>`;
// 10 déc. 2026 (maquette options-resumer) : tant qu'aucune ligne n'est choisie, les boutons du menu restent ([Transcrire|Exporter] [Supprimer]) ;
// une ligne choisie (ou une copie en préparation, ou la question du nombre de personnes) les remplace par [Valider…] [Revenir en arrière].
const pris = rec => S.copie === rec.id ? !!(Sauve.pick || Sauve.attend(rec) || Sauve.working === rec.id) : !!(S.choix && S.choix.id === rec.id && (S.choix.where || S.choix.t === 'combien'));
const feuille = rec => { if (!Reel.choisit(rec)) return ''; const k = S.choix, copie = S.copie === rec.id;
  const titre = copie ? 'Choisissez le mode d’exportation' : k.t === 'combien' ? '' : `Choisissez le mode de ${rec.segs.length && !k.suite ? 're' : ''}transcription`;
  return `<div class="feuille" role="group" aria-label="${titre || 'Transcription'}">${titre ? `<b class="feuilletitre">${titre}</b>` : ''}${copie ? Sauve.inline(rec) : `${S.screen !== 'text' && rec.segs.length && !k.suite ? REMPLACE(rec) : ''}${choixIci(rec, k.suite)}`}</div>`; };
Reel.feuille = feuille;
const neuf = rec => S.screen === 'text' || !rec.segs.length;   // les pages où la feuille du bas remplace les choix sous le bouton
const retour = rec => Reel.choisit(rec) && (pris(rec) || !neuf(rec)) ? `<div class="retour menuancre">${neuf(rec) ? feuille(rec) : ''}${valider(rec)}<div class="valrang"><button class="btn soft" data-act="bkClose">Revenir en arrière</button>${coche(true)}</div></div>` : '';
Reel.retour = retour;
const ICI = () => S.screen === 'text' || S.screen === 'process';   // les deux pages où les choix s'ouvrent sous leur bouton
const montreChoix = () => { draw(); if (document.querySelector('.feuille')) return;   // la feuille du bas défile seule
  const b = document.getElementById('choix'), m = document.querySelector('p.remplace'), z = m && m.closest('.tete,.scroll');
  // 5 déc. 2026 (demande) : l'avertissement tout en haut. S'il n'y a pas assez à faire défiler dessous, une marge est ajoutée en bas.
  if (b && z) { z.style.paddingBottom = ''; const monte = (m.getBoundingClientRect().top - z.getBoundingClientRect().top) / zoom() - 8, manque = monte - (z.scrollHeight - z.clientHeight - z.scrollTop);
    if (manque > 0 && z.matches('.tete')) z.style.paddingBottom = Math.ceil(manque) + 'px'; z.scrollTop += monte; z.scrollTop += (m.getBoundingClientRect().top - z.getBoundingClientRect().top) / zoom() - 8; }
  else if (b) b.scrollIntoView({ block: 'nearest' }); };
const motCopie = rec => Sauve.noteId === rec.id && Sauve.note ? `<p class="small mut" style="margin:8px 2px 0" role="status">${esc(Sauve.note)}</p>` : '';
// 4 déc. 2026 (demande) : la page du texte finit comme celle d'avant la transcription. Les boutons laissent la place au texte pendant une
// modification ou une transcription. 5 déc. 2026 (demande) : d'abord seulement [Options] [✓] ; « Options » montre au-dessus Retranscrire et
// Sauvegarder une copie, et laisse sa place à Supprimer, sans déplacer le ✓.
Reel.pied = rec => { const ch = Reel.choisit(rec); if ((ch && pris(rec)) || (Reel.job && Reel.job.id === rec.id)) return '';
  if (!String(rec.id).startsWith('demo')) Sauve.avance(rec);
  const o = !!S.options || ch;
  // 5 déc. 2026, midi (demande) : « Options » a le dessin de « Retranscrire » ; ouvert, il disparaît et « Supprimer » prend sa place, à gauche du ✓.
  // 7 déc. 2026 (demande) : « Sauvegarder une copie » passe en haut, en bleu ; « Retranscrire » prend sa place et son dessin clair.
  // Version 16 (demande) : les trois choix s'ouvrent en superposition au-dessus de [Options] [✓] (`menuOpt`), qui restent en place.
  // 10 déc. 2026 (demande) : plus de bouton « Exporter en Word » : le Word est dans la copie (Sauve.build). Bouton : Sauve.bouton (« Exporter »).
  return `<div class="pied fixe">${ch ? '' : motCopie(rec)}${menuOpt(o, `<div class="duo"><button class="btn soft" data-act="transcribe">Retranscrire</button>${Sauve.bouton(rec, 'btn soft copier', 'Exporter')}</div><button class="btn suppr" data-act="delHere">Supprimer</button>`, feuille(rec))}</div>`; };   /* 10 déc. 2026 (demande) : iPhone puis Mac, [Retranscrire] [Exporter] en bleu clair ; Exporter = l'ancien « Sauvegarder une copie » */
V.process = () => {
  const rec = current();
  if (!rec) return demo.process();
  if (!ouvre(rec)) Sauve.avance(rec);
  const busy = Reel.job && Reel.job.id === rec.id && Reel.job.kind === 'transcribe';
  const redo = rec.segs.length > 0;
  // 4 déc. 2026 (demandes) : la fiche est dans la page, à la place de « Donner un nom… » ; elle se garde à chaque lettre. Dès qu'un choix est
  // ouvert, les boutons disparaissent, « Transcrire » compris. Jamais deux fiches à la fois : celle de la page s'efface si « Infos » est ouvert.
  const enMenu = !busy && !redo && ouvre(rec) && !pris(rec), ici = !busy && (!ouvre(rec) || enMenu), tag = ici ? 'div' : 'button', d = DATA[S.cur];
  // 7 déc. 2026 (demande, version 15) : sous le lecteur, la consigne numérotée ; le micro bleu (poursuivre CETTE interview, une partie de plus),
  // dessin seul sans texte, est à droite de la phrase 1. Le bouton rouge et le logo, eux, commencent une NOUVELLE interview.
  const continuer = !redo && ici && !ouvre(rec) && rec.parts.length && !Micro.r ? `<div class="consigne"><div class="ligne"><p>1. Appuyez sur ce micro bleu si vous souhaitez poursuivre l’interview.</p><button class="micsuite" data-act="again" aria-label="Poursuivre l’interview">${MICRO}</button></div><p>2. Sinon, donnez-lui un nom ci-dessous.</p></div>` : '';
  // Version 13 (demande) : comme sur la page du texte, d'abord [Options] [✓] ; « Options » montre Transcrire et Sauvegarder une copie, et
  // Supprimer prend la place d'Options (même composant que `Reel.pied`). Une interview déjà transcrite (redo) garde l'ancienne présentation.
  // Version 14 : une transcription interrompue avant le premier texte garde « Reprendre la transcription… » visible, au-dessus d'Options.
  // Version 16 : Transcrire, Sauvegarder une copie et Supprimer s'ouvrent en superposition (`menuOpt`) ; rien d'autre ne bouge.
  const o = !!S.options || enMenu, menu = !redo, reprise = started(rec, 0) ? 'Reprendre la transcription là où elle s’est arrêtée' : '';
  // 10 déc. 2026 (demande) : sur l'iPhone puis aussi sur le Mac, [Transcrire] [Exporter] côte à côte en bleu clair ; Exporter = l'ancien « Sauvegarder une copie ».
  const choix = rec.parts.length ? `<div class="duo"><button class="btn soft" data-act="transcribe">${reprise ? 'Reprendre' : 'Transcrire'}</button>${Sauve.bouton(rec, 'btn soft copier', 'Exporter')}</div>${dejaCopie(rec)}<button class="btn suppr" data-act="delHere">Supprimer</button>`
    : `<button class="btn" data-act="transcribe">${reprise || 'Transcrire'}</button>${rec.parts.length ? `${Sauve.bouton(rec, 'btn soft copier')}${dejaCopie(rec)}` : ''}<button class="btn suppr" data-act="delHere">Supprimer</button>`;
  const fichePage = ici && !(S.sheet && S.sheet.t === 'meta');
  // 9 déc. 2026 (demande : « virer les boutons Partie 1 et Partie 2 partout ») : plus de boutons Partie dans la barre du haut.
  return `${nav(redo ? 'text' : 'home', '')}<div class="scroll ${ici ? 'bas' : ''}"><div class="headrow" style="position:relative"><${tag} class="headcard" ${ici ? '' : 'data-act="meta" aria-label="Modifier les infos de l’interview"'}><span class="pic"><img src="${esc(DATA[S.cur][9])}" alt=""></span><span class="txt"><span class="subject">${esc(DATA[S.cur][1])}</span>${DATA[S.cur][0].startsWith('À préciser') ? '' : `<span class="who">${esc(DATA[S.cur][0])}</span>`}<span class="meta">${DATA[S.cur][3]} · ${DATA[S.cur][4]}${ici ? '' : ' · <b style="color:var(--acc)">✎ Modifier</b>'}</span></span></${tag}></div>
  ${redo ? '' : player(rec, '', true)}${continuer}${message()}
  ${'' /* Versions 17-18 (demande) : menu Options ouvert, tout le panneau sous les cases (photos, nom, lieu) est caché sans rien déplacer (visibility), puis revient tel quel. */}
  ${fichePage ? `<div class="fiche${o && menu && PHONE ? ' sousmenu' : ''}">${fiche(d)}</div>` : ''}
  ${ici ? '<div class="pied">' : ''}${busy ? jobBox() : `${menu && ouvre(rec) && !enMenu ? '' : !enMenu && S.copie === rec.id ? Sauve.inline(rec) /* 8 déc. 2026 (demande) : plus de [Options] [✓] sous les choix de la copie : seuls « Valider la sauvegarde » et « Revenir en arrière » */ : !enMenu && ouvre(rec) ? `${rec.segs.length && S.choix && !S.choix.suite ? REMPLACE(rec) : ''}${choixIci(rec, true)}${choixIci(rec, false)}`
    : menu ? `${reprise ? `<button class="btn" data-act="transcribe">${reprise}</button>` : ''}${enMenu ? '' : motCopie(rec)}${menuOpt(o, choix, feuille(rec))}`
    : `${suiteFrom(rec) ? `<button class="btn" data-act="suite">${started(rec, suiteFrom(rec)) ? 'Reprendre la transcription de la suite' : `Transcrire seulement la suite (${suiteTime(rec)})`}</button><p class="small mut" style="margin:6px 0 0">Vos corrections sont gardées : le nouveau texte s’ajoute à la fin.</p>` : ''}
  <button class="btn ${suiteFrom(rec) ? 'soft' : ''}" data-act="transcribe" style="margin-top:${suiteFrom(rec) ? 16 : 0}px">${started(rec, 0) ? 'Reprendre la transcription là où elle s’est arrêtée' : suiteFrom(rec) ? 'Tout retranscrire' : rec.segs.length ? 'Retranscrire' : 'Transcrire'}</button>
  ${rec.segs.length ? REMPLACE(rec) : ''}`}
  ${!rec.parts.length || ouvre(rec) || menu ? '' : `${Sauve.bouton(rec, 'btn soft copier')}${motCopie(rec) || dejaCopie(rec)}`}
  ${redo || ouvre(rec) || menu ? '' : `<div class="valrang"><button class="btn suppr" data-act="delHere">Supprimer</button>${coche(o)}</div>`}`}${ici ? '</div>' : ''}</div>${retour(rec)}${tabs('home')}`;
};

// 5 déc. 2026 (demande) : sur la barre du lecteur (page du texte), un petit trait numéroté au moment de chaque chapitre de la partie affichée
// (numéro = rang du chapitre dans le texte). Sans chapitre, la barre reste telle quelle. Les traits ne prennent pas les appuis.
function traits(rec, part, total, barre) {
  if (S.screen !== 'text' || current() !== rec || !(total > 0)) return barre;
  const L = []; let r = 0;
  S.segs.forEach(g => { if (!g.ch) return; r++; if (typeof g.start !== 'number') return; if (part < 0) L.push([r, Math.min(1, Math.max(0, (Reel.debut(rec, g.part || 0) + g.start) / total))]); else if ((g.part || 0) === part) L.push([r, Math.min(1, Math.max(0, g.start / total))]); });
  if (!L.length) return barre;
  return `<span class="piste">${barre}<span class="traits" aria-hidden="true">${L.map(([n, x]) => `<i style="--x:${x.toFixed(4)}"><b>${n}</b></i>`).join('')}</span></span>`;
}
// « plus » : ce qui va à côté des parties quand il y en a plusieurs. « ecoute » (7 déc. 2026, version 12, page d'après l'enregistrement
// seulement) : la barre prend toute la largeur, avec dessous « Réécouter l’interview » à gauche et le temps à droite.
const MICRO = '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21"/></svg>';
// 9 déc. 2026 (demande : « pourquoi on crée une partie 2 ? on pourrait tout fusionner, c'est plus logique, et virer les boutons Partie 1
// et Partie 2 partout ») : les boutons Partie (partsRow, version 19) sont retirés. Les parties restent des fichiers séparés en interne
// (stockage, transcription, copies), mais l'interview s'écoute partout d'un seul tenant (Reel.fusion).
// 7 déc. 2026 (demande) : une interview transcrite en plusieurs parties s'écoute d'un seul tenant : une barre sur toute la durée,
// plus de boutons Partie 1 / Partie 2. La lecture passe seule à la partie suivante (Lecteur.onEnd).
// 9 déc. 2026 (demande) : de même AVANT la transcription (avant : boutons Partie gardés), et plus d'étiquette « Partie 2 » dans le texte
// (Reel.partie, retiré) : une seule durée, une seule barre de temps, partout.
// 9 déc. 2026 : le passage visible d'avant (les passages écartés, voix lointaines, sont masqués).
Reel.avantVu = i => { for (let k = i - 1; k >= 0; k--) if (!S.segs[k].hors) return S.segs[k]; return undefined; };
Reel.fusion = rec => !!rec && rec.parts.length > 1;
Reel.debut = (rec, k) => rec.parts.slice(0, k).reduce((s, p) => s + (p.ms || 0), 0) / 1000;   // en secondes
// 9 déc. 2026 (relecture Fable v26, n° 8) : les messages d'erreur ne disent plus « la partie 2 » (plus rien ne montre les parties) mais
// l'endroit dans l'enregistrement, avec les mêmes heures que le texte (mmss) : « de 10:02 à 20:05 ». nums : numéros de partie, à partir de 1.
// Des parties qui se suivent ne font qu'un seul passage ; durée inconnue : « à partir de 30:00 ». Les messages de progression (« partie 1
// sur 3 ») et les noms de fichiers restent tels quels (décision de l'utilisateur).
Reel.plages = (rec, nums) => {
  const L = [];
  for (const n of [...new Set(nums)].sort((a, b) => a - b)) {
    const a = Reel.debut(rec, n - 1), ms = (rec.parts[n - 1] || {}).ms || 0, der = L[L.length - 1];
    if (der && der.n === n - 1 && der.b !== null && Math.abs(der.b - a) < 1) Object.assign(der, { n, b: ms ? a + ms / 1000 : null });
    else L.push({ n, a, b: ms ? a + ms / 1000 : null });
  }
  const T = L.map(p => p.b === null ? `à partir de ${mmss(p.a)}` : `de ${mmss(p.a)} à ${mmss(p.b)}`);
  return T.length > 1 ? `${T.slice(0, -1).join(', ')} et ${T[T.length - 1]}` : T[0] || '';
};
// 8 déc. 2026 (demande : « dès que la barre de lecture s’affiche, je veux ce texte ») : « Réécouter l’interview » sous la barre partout,
// sur Mac et iPhone (classe .relire ; .lib est la bande de photos) ; « ecoute » garde seulement son sens d’avant (pas de boutons Partie, pas d’écoute d’un seul tenant).
// 9 déc. 2026 (demande) : « ecoute » ne change plus que la présentation (page d'après l'enregistrement) : l'écoute est d'un seul tenant partout.
function player(rec, plus = '', ecoute = false) {
  if (Reel.fusion(rec) && rec.parts.some(p => !p.ms)) dureesInconnues(rec);
  const part = Reel.part && Reel.part.id === rec.id ? Reel.part.k : 0;
  const fusion = Reel.fusion(rec), off = fusion ? Reel.debut(rec, part) : 0;
  const total = (fusion ? rec.parts.reduce((s, p) => s + (p.ms || 0), 0) : rec.parts[part] ? rec.parts[part].ms : 0) / 1000;
  const a = Lecteur.key === rec.id + '/' + part ? Lecteur.audio : null;
  const at = (a ? a.currentTime : 0) + off;
  const cote = plus && rec.parts.length > 1 && !fusion;
  return `${cote ? '<div class="cote">' : ''}${cote ? plus + '</div>' : ''}
  <div class="player real relire${ecoute ? ' ecoute' : ''}"><button data-act="play" aria-label="${a && !a.paused ? 'Pause' : 'Écouter'}">${a && !a.paused ? ic.pause : ic.play}</button>${traits(rec, fusion ? -1 : part, total, `<input id="seek" type="range" min="0" max="${total.toFixed(1)}" step="0.1" value="${at}" aria-label="Position"${fusion ? ` data-off="${off}"` : ''}>`)}<span class="sousbarre"><span class="lib-ecoute">Réécouter l’interview</span><span class="small mut" id="pos">${mmss(at)} / ${mmss(total)}</span></span></div>${cote ? '' : plus}`;
}
Reel.player = player;
// 5 déc. 2026 (demande) : les flèches de chapitre placent aussi la lecture au début du chapitre, si le passage a son temps (`start`).
// Ce qui jouait continue de jouer depuis là ; sinon la lecture attend, simplement placée.
Reel.chapAudio = g => {
  const rec = current();
  if (!rec || !g || typeof g.start !== 'number' || !(rec.parts || []).length) return;
  const k = Math.min(g.part || 0, rec.parts.length - 1), avant = Reel.part && Reel.part.id === rec.id ? Reel.part.k : 0;
  const joue = !!Lecteur.audio && !Lecteur.audio.paused && Lecteur.key === rec.id + '/' + avant;
  if (k !== avant) { Reel.part = { id: rec.id, k }; if (joue) return Lecteur.play(rec, k, g.start).then(() => draw()).catch(fail); Lecteur.stop(); draw(); }
  Lecteur.load(rec, k).then(a => { if (a) { a.currentTime = g.start; Lecteur.onChange(); } }).catch(fail);
};
Reel.delNote = d => d && d.rec && d.rec.parts.length ? Sauve.delNote(d.rec) : '';
// Ce qui s'ouvre sous le cadre : les questions de « Retranscrire ».
Reel.ouvert = () => '';   // 10 déc. 2026 (maquette options-resumer) : les choix sont dans la feuille du bas (`feuille`)
Reel.tools = rec => {
  const busy = Reel.job && Reel.job.id === rec.id;
  const more = !busy && suiteFrom(rec) ? `<div class="joint" style="margin:10px 0 0"><b>La suite n’est pas encore transcrite (${suiteTime(rec)})</b><div><button data-act="suite">Transcrire la suite</button></div></div>` : '';
  return `${message()}${more}${busy ? jobBox() : `${Object.prototype.hasOwnProperty.call(TRADUCTION, rec.lang) && rec.segs.some(g => !g.fr && !g.hors) ? `<div class="chips tools2"><button data-act="translate">Traduire en français (${TRADUCTION[rec.lang][1]})</button></div>` : ''}`}`;
};
Lecteur.onChange = () => {
  const a = Lecteur.audio, seek = document.getElementById('seek'), pos = document.getElementById('pos');
  const button = document.querySelector('[data-act="play"]');
  if (!a || !seek || !pos) return;
  const off = +(seek.dataset.off || 0);   // interview fusionnée : début de la partie qui joue
  seek.value = off + a.currentTime;
  pos.textContent = `${mmss(off + a.currentTime)} / ${mmss(+seek.max)}`;
  if (button) button.innerHTML = a.paused ? ic.play : ic.pause;
};
// 9 déc. 2026 (relecture Fable v26, n° 4) : une partie SANS SON (le micro n'a rien livré : aucun morceau gardé) est sautée, la lecture
// passe à la suivante. Une partie dont le son existe mais ne se lit pas reste dite (erreur de lecture). Rend 'joue', 'rien' (aucune
// partie avec du son à partir de k) ou 'depasse' (un autre chargement a été demandé entre-temps : on ne fait rien).
// `t` : position dans la partie k (non donnée : on reprend où l'on était) ; les parties suivantes partent du début.
async function jouerSuite(rec, k, t) {
  for (let n = k; n < rec.parts.length; n++) {
    const p = Lecteur.load(rec, n), tour = Lecteur.tour, a = await p;
    if (tour !== Lecteur.tour) return 'depasse';
    if (!a) continue;
    Reel.part = { id: rec.id, k: n };
    if (n !== k) a.currentTime = 0; else if (t !== undefined) a.currentTime = t;
    await a.play();
    return 'joue';
  }
  return 'rien';
}
// 9 déc. 2026 (relecture Fable v26, mineur) : au passage d'une partie à l'autre, seule la barre change (son décalage data-off) : la page
// n'est plus redessinée, un champ en cours de saisie garde la main. Sans barre fusionnée, la page est redessinée comme avant.
function majBarre(rec) {
  if (current() !== rec) return;
  const seek = document.getElementById('seek');
  if (seek && seek.dataset.off !== undefined) { seek.dataset.off = Reel.debut(rec, Reel.part && Reel.part.id === rec.id ? Reel.part.k : 0); Lecteur.onChange(); }
  else if (['text', 'process'].includes(pageDroite())) draw();
}
// 9 déc. 2026 (relecture Fable v26, mineur) : une partie dont le son existe mais dont la durée n'a jamais été notée (son importé, appli
// fermée brutalement) comptait pour zéro dans la barre d'un seul tenant. Sa durée est mesurée une fois, à part (sans toucher au son qui joue).
const durees = new Set();
function dureesInconnues(rec) {
  const cle = rec.id + '/' + rec.parts.length;
  if (durees.has(cle) || (Micro.r && !Micro.r.closed && Micro.r.interview.id === rec.id)) return;
  durees.add(cle);
  (async () => {
    let change = false;
    for (const [k, p] of rec.parts.entries()) {
      if (p.ms) continue;
      const blob = await Base.audio(rec, k).catch(() => null);
      if (!blob) continue;
      const url = URL.createObjectURL(blob), a = new Audio();
      const d = await new Promise(ok => {
        const fin = setTimeout(() => ok(NaN), 10000), rend = v => { clearTimeout(fin); a.onloadedmetadata = a.onerror = a.ontimeupdate = null; ok(v); };
        a.onerror = () => rend(NaN);
        a.onloadedmetadata = () => { if (a.duration !== Infinity) return rend(a.duration); a.ontimeupdate = () => rend(a.duration); a.currentTime = 1e7; };
        a.preload = 'metadata'; a.src = url;
      });
      a.removeAttribute('src'); URL.revokeObjectURL(url);
      if (isFinite(d) && d > 0 && !p.ms) { p.ms = Math.round(d * 1000); change = true; }
    }
    if (!change) return;
    rec.ms = rec.parts.reduce((s, p) => s + (p.ms || 0), 0);
    if (current() === rec && ['text', 'process'].includes(pageDroite())) draw();
  })().catch(() => {});
}
// À la fin d'une partie (10 minutes), la suivante part toute seule (revue, n° 19).
Lecteur.onEnd = (rec, k) => {
  if (k + 1 >= rec.parts.length || (Micro.r && !Micro.r.closed)) return;
  Reel.part = { id: rec.id, k: k + 1 };
  // 9 déc. 2026 : la page d'avant la transcription (« process ») a aussi la barre fusionnée : elle se redessine aussi (décalage data-off).
  // 9 déc. 2026 (relecture Fable v26, n° 4) : les parties sans son sont sautées ; s'il n'en reste aucune, la barre reste sur la partie finie.
  jouerSuite(rec, k + 1, 0).then(r => { if (r === 'rien') Reel.part = { id: rec.id, k }; if (r !== 'depasse') majBarre(rec); }).catch(fail);   // relecture Fable (9 déc.) : une partie suivante illisible est dite
};

// Clés des services en ligne, dans Réglages : une ligne par service (activée ou non) ; un clic la déplie pour coller,
// tester ou supprimer la clé. Les deux services peuvent être activés en même temps.
// 4 déc. 2026 (audit d'usage) : dans Safari sur iPhone, un cadre discret sur l'accueil invite à mettre l'appli sur l'écran d'accueil.
// Source (webkit.org/tracking-prevention) : Safari efface ce qu'un site a écrit après 7 jours d'utilisation sans y toucher ; une appli ouverte par son
// icône en est dispensée, et ses données sont séparées de celles de Safari : ni les interviews ni les clés ne passent de l'un à l'autre.
const SAFARI = /iPhone|iPod/.test(navigator.userAgent) && /Version\/.*Safari\//.test(navigator.userAgent) && !/CriOS|FxiOS|EdgiOS|OPiOS|OPT\/|GSA|DuckDuckGo|YaBrowser|Brave|FBAN|FBAV|Instagram/.test(navigator.userAgent)
  && navigator.standalone !== true && !(typeof matchMedia === 'function' && matchMedia('(display-mode: standalone)').matches);
const PARTAGER = '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 15V3M8 7l4-4 4 4M8 10H5v11h14V10h-3"/></svg>';
Reel.icone = () => { let ferme = !SAFARI; try { ferme = ferme || !!localStorage.getItem('avh.icone'); } catch (e) { /* sans mémoire */ }
  if (ferme) return '';
  const n = DATA.filter(d => d.rec).length, cle = keyOf('groq') || keyOf('scribe');
  return `<div class="icone"><b>Gardez l’appli sur l’écran d’accueil</b>${n ? `<button class="textlink" data-go="settings">Sauvegardez d’abord ${n > 1 ? `vos ${n} interviews` : 'votre interview'}</button>\u00a0: l’icône ne ${n > 1 ? 'les ' : 'l’'}aura pas. Puis t` : 'T'}ouchez <span style="white-space:nowrap">Partager ${PARTAGER}</span> et « Sur l’écran d’accueil ». Sinon, l’iPhone peut ${n > 1 ? 'les effacer' : n ? 'l’effacer' : 'effacer vos interviews'} après 7 jours sans ouvrir l’appli.${cle ? ' Votre clé sera à recoller.' : ''}<button class="ferme" data-act="iconeNon" aria-label="Fermer ce conseil">✕</button></div>`; };
// 7 déc. 2026 (demande) : l'adresse de l'appli sur GitHub, à partager, avec un bouton pour la copier.
const LIEN_APPLI = 'https://alex123berlin.github.io/a-voix-haute/';
const lienAppli = () => `<h3 class="section">Adresse de l’appli</h3><div class="card pad"><input id="lienappli" readonly value="${LIEN_APPLI}" aria-label="${selon('Adresse de l’appli', 'Adresse du logiciel')}" style="width:100%;box-sizing:border-box;padding:10px 12px;border:1px solid var(--line,#ddd);border-radius:10px;font:inherit;font-size:14px;background:transparent;color:inherit">${Reel.lienEchec ? '<p class="small" id="lien-echec" role="status" style="margin:6px 2px 0;color:var(--warn)">Copie impossible : sélectionnez l’adresse et copiez-la.</p>' : ''}<button class="btn soft" data-act="copyLink" style="margin-top:10px">${Reel.lienCopie ? 'Adresse copiée ✓' : 'Copier l’adresse'}</button></div>`;
// 11 déc. 2026 (demande) : sous la clé ElevenLabs, une clé de secours facultative, avec son test et sa pastille. Sa valeur n'est jamais affichée.
const ETAT_CLE = { ok: '✓ Activée et testée', attente: 'Activée, non testée', refus: 'Clé refusée' };
const cleSecours = () => { const svc = 'scribe2', k = keyOf(svc), etat = etatCle(svc), t = Reel.keyTest && Reel.keyTest[svc], ask = Reel.keyAsk === svc;
  const dit = t ? `<p class="small" role="status" style="margin:8px 0 0;color:${t.ok === true ? 'var(--ok)' : t.ok === false ? 'var(--rec)' : 'var(--warn)'}">${esc(t.text)}</p>` : '';
  return `<div id="cle-secours" style="margin-top:16px;padding-top:14px;border-top:1px solid var(--line)"><b>Clé de secours (facultative)</b><br><span class="etatcle ${etat}">${ETAT_CLE[etat] || 'Non activée'}</span><p class="small mut" style="margin:8px 0 10px">Une seconde clé ElevenLabs (par exemple d’un autre compte) : si la clé principale est refusée ou n’a plus de crédit, l’appli vous propose d’utiliser celle-ci.</p>${k && etat !== 'refus' ? (ask
      ? `<span class="small" style="display:block">Supprimer la clé de secours de l’appareil ?</span><span style="display:flex;gap:8px;margin-top:8px"><button class="btn red" data-act="keyDel" data-svc="${svc}" data-sure="1" style="flex:1">Supprimer</button><button class="btn soft" data-act="keyKeep" style="flex:1">Garder</button></span>`
      : `<button class="btn soft" data-act="keyTest" data-svc="${svc}">Tester la clé de secours</button>${dit}<button class="btn soft" data-act="keyDel" data-svc="${svc}" style="margin-top:8px;color:var(--rec)">Supprimer la clé de secours</button>`)
    : `<input id="key-${svc}" type="text" enterkeyhint="done" autocomplete="off" data-lpignore="true" data-1p-ignore data-form-type="other" autocapitalize="off" spellcheck="false" placeholder="Collez la clé de secours ici (${ONLINE[svc].hint})" aria-label="Clé de secours ElevenLabs" style="-webkit-text-security:disc;display:block;width:100%;box-sizing:border-box;padding:10px;border:1px solid var(--line);border-radius:8px;background:var(--bg);color:var(--ink)"><button class="btn" data-act="keySave" data-svc="${svc}" style="margin-top:10px">Enregistrer la clé de secours</button>${dit}`}${k ? Compte.html(svc) : ''}</div>`; };
// 11 déc. 2026 (demande) : la pastille d'un service compte ses clés, accordée au nombre : « ✓ 1 clé activée et testée », « 2 clés activées, non testées »…
// Pour ElevenLabs, la clé principale et la clé de secours ; une clé refusée est dite à part.
const pastilleCles = svc => {
  const etats = (svc === 'scribe' ? ['scribe', 'scribe2'] : [svc]).filter(c => keyOf(c)).map(etatCle), act = etats.filter(e => e !== 'refus'), n = act.length, ref = etats.length - n, att = act.filter(e => e === 'attente').length;
  const refus = ref ? (n ? ` · ${ref} refusée` : ref > 1 ? `${ref} clés refusées` : 'Clé refusée') : '';
  if (!n) return `<span class="etatcle ${ref ? 'refus' : ''}">${refus || 'Non activée'}</span>`;
  const base = n > 1 ? `${n} clés activées` : '1 clé activée', s = n > 1 ? 's' : '';
  const texte = !att ? `✓ ${base} et testée${s}` : att === n ? `${base}, non testée${s}` : `${base}, ${att} non testée`;
  return `<span class="etatcle ${att ? 'attente' : 'ok'}">${texte}${refus}</span>`;
};
const keyRows = () => `<h3 class="section">Clés des services en ligne</h3><div class="card">${Object.keys(ONLINE).filter(svc => !ONLINE[svc].secours /* 12 déc. 2026 : la clé Claude revient (option du résumé, moteur/resume.js) */).map(svc => { const o = ONLINE[svc], k = keyOf(svc), open = Reel.keyOpen === svc, tab = open ? Reel.keyTab : null, t = Reel.keyTest && Reel.keyTest[svc], ask = Reel.keyAsk === svc, etat = etatCle(svc);
  const dit = t ? `<p class="small" role="status" style="margin:8px 0 0;color:${t.ok === true ? 'var(--ok)' : t.ok === false ? 'var(--rec)' : 'var(--warn)'}">${esc(t.text)}</p>` : '';
  return `<button class="row" data-act="keyOpen" data-svc="${svc}" aria-expanded="${open}"><span style="text-align:left"><b>${o.name}</b><br>${pastilleCles(svc)}</span><span>${open ? '⌄' : '›'}</span></button>${open ? `<div class="row" style="display:block"><div class="chips" style="margin:0 0 10px">${[['info', 'Informations'], ['steps', 'Instructions'], ...(k ? [['voir', 'Voir la clé']] : [])].map(([id, label]) => `<button class="${tab === id ? 'on' : ''}" data-act="keyTab" data-v="${id}" aria-expanded="${tab === id}">${label}</button>`).join('')}</div>${tab === 'voir' && k ? `<p class="cleen">${esc(k)}</p>` : tab === 'info' ? `<p class="small mut" style="margin:0 0 12px">${o.info}</p>` : tab === 'steps' ? `<ol class="small mut" style="margin:0 0 12px;padding-left:20px;line-height:1.5">${o.steps.map(t => `<li>${t.replace(/« /g, '«\u00a0').replace(/ »/g, '\u00a0»')}</li>`).join('')}</ol>` : ''}
  ${k && etat !== 'refus' ? (ask
      ? `<span class="small" style="display:block">Supprimer cette clé de l’appareil ?</span><span style="display:flex;gap:8px;margin-top:8px"><button class="btn red" data-act="keyDel" data-svc="${svc}" data-sure="1" style="flex:1">Supprimer</button><button class="btn soft" data-act="keyKeep" style="flex:1">Garder</button></span>`
      : `<button class="btn soft" data-act="keyTest" data-svc="${svc}">Tester la clé</button>${dit}<button class="btn soft" data-act="keyDel" data-svc="${svc}" style="margin-top:8px;color:var(--rec)">Supprimer la clé</button>`)
    : `<input id="key-${svc}" type="text" enterkeyhint="done" autocomplete="off" data-lpignore="true" data-1p-ignore data-form-type="other" autocapitalize="off" spellcheck="false" placeholder="Collez la clé ici (${o.hint})" value="${esc(Reel.keyDraft || '')}" aria-label="Clé ${o.name}" style="-webkit-text-security:disc;display:block;width:100%;box-sizing:border-box;padding:10px;border:1px solid var(--line);border-radius:8px;background:var(--bg);color:var(--ink)"><button class="btn" data-act="keySave" data-svc="${svc}" style="margin-top:10px">Enregistrer la clé</button>${dit}`}${k ? Compte.html(svc) : ''}${svc === 'scribe' ? cleSecours() : ''}</div>` : ''}`; }).join('')}</div>${Reel.retourCle ? `<button class="btn ${etatCle(Reel.retourCle.svc) === 'ok' ? '' : 'soft'}" data-act="keyBack" style="margin-top:12px">Revenir à l’interview</button>` : ''}`;
// À changer à chaque version déposée : dit si le téléphone a bien la dernière (une appli restée ouverte garde l'ancienne page).
const APP_DATE = '13 décembre 2026, version 38';
V.settings = () => {
  // Le nom technique du modèle reste dans le « i » ; la ligne dit seulement sa taille et ce qu'on peut en attendre.
  const unused = (kind, title) => `<h3 class="section">${title}</h3><div class="card">${MODELS[kind].map(m => `<button class="row" data-act="model" data-kind="${kind}" data-v="${m[0]}"><span style="text-align:left"><b>${m[1]}</b><br><span class="small mut">${m[2].split(' · ').slice(1).join(' · ')}</span></span><span>${Reel.settings[kind] === m[0] ? '✓' : ''}</span></button>`).join('')}</div>`;
  const sw = (on, act, label) => `<button class="sw ${on ? 'on' : ''}" data-act="${act}" aria-label="${label}"></button>`;
  // 9 déc. 2026 (demande) : le cadre « Nouvelle version » est tout en haut, au-dessus d'« Affichage » (avant : tout en bas, 7 déc.).
  // 5 déc. 2026 (demande) : « Espace disque » est la dernière section, seulement quand la place est mesurée (Sauve.room()).
  const reglages = Sauve.settings(), place = Sauve.room();
  return `<div class="news"><div style="padding:6px 20px 10px"><h1>Réglages</h1></div><div class="scroll">
  ${HorsLigne.row()}
  <h3 class="section">Affichage</h3><div class="card"><div class="row"><span>Mode sombre</span>${sw(document.body.classList.contains('dark'), 'dark', 'Mode sombre')}</div></div>
  ${window.P16 && P16.reglages ? P16.reglages() : '' /* 11 déc. 2026 (demande) : transcription et résumé par défaut */}
  ${keyRows() /* 13 déc. 2026 (demande) : les clés au-dessus de « Sauvegarde » */}
  ${lienAppli() /* 9 déc. 2026 (demande) : « Adresse de l’appli / du logiciel » sous « Clés des services en ligne », sur Mac puis aussi sur iPhone */}
  ${reglages}
  <div id="gone-all">${Corbeille.rubrique() /* 9 déc. 2026 (demande) : toutes les supprimées, sous « Sauvegarde » (où était la corbeille) */}</div>
  ${place ?`<h3 class="section">Espace disque</h3><div class="card pad">${place}</div>` : ''}
  <p class="small mut center" id="version" style="margin-top:18px">Version du ${APP_DATE}</p></div>${tabs('settings')}</div>`;
};

const demoSheet = sheet;
sheet = () => {
  const k = S.sheet, rec = current();
  const wrap = fenetre;
  if (k && k.t === 'error') return wrap(`<h2>${esc(k.title || 'Enregistrement impossible')}</h2><p class="mut" style="margin:8px 0 16px">${esc(k.text)}</p><button class="btn" data-act="close2">Compris</button>`);
  if (k && k.t === 'place') return wrap(Sauve.placeSheet());
  if (k && k.t === 'copied') return wrap(Sauve.copiedSheet(k.id));
  // 8 déc. 2026 (demande, ligne 7) : « (compte gratuit possible) ». Fenêtre « Via mon ordinateur » (iPhone) : étape 4 juste, étape 5 ajoutée (relecture).
  if (k && k.t === 'nokey') return wrap(`<h2>Il faut une clé ${ONLINE[k.svc].name}</h2><p class="mut" style="margin:8px 0 16px">C’est un code personnel que ${ONLINE[k.svc].name} donne quand on crée un compte${k.svc === 'groq' ? ' (gratuit)' : ' (compte gratuit possible)'}. L’appli vous guide, et c’est à faire une seule fois. Votre enregistrement est gardé.</p><button class="btn" data-act="keyGo" data-svc="${k.svc}">Ajouter ma clé</button>`);
  if (k && k.t === 'bk' && rec) return wrap(Sauve.sheet(rec));
  // 10 déc. 2026 (demande) : étapes 1 à 3 réécrites (Mac, logiciel, Téléchargements) ; étape 5 (renvoyer à l’iPhone) retirée.
  if (k && k.t === 'later') return wrap(`<h2>Via mon ordinateur</h2><div style="display:flex;gap:12px;align-items:flex-start;margin:12px 0"><span style="font-size:22px;line-height:1.2">📤</span><span><b>1. Envoyez le son</b><br><span class="small mut">Bouton ci-dessous, puis AirDrop vers votre Mac. Le son arrive dans Téléchargements.</span></span></div><div style="display:flex;gap:12px;align-items:flex-start;margin:12px 0"><span style="font-size:22px;line-height:1.2">💻</span><span><b>2. Ouvrez le logiciel sur le Mac</b><br><span class="small mut">Dans Chrome : <b style="word-break:break-all">${esc(location.host + location.pathname)}</b></span></span></div><div style="display:flex;gap:12px;align-items:flex-start;margin:12px 0"><span style="font-size:22px;line-height:1.2">📥</span><span><b>3. Importez depuis le logiciel</b><br><span class="small mut">Interviews › Importer un enregistrement › choisissez le son reçu, dans Téléchargements.</span></span></div><div style="display:flex;gap:12px;align-items:flex-start;margin:12px 0"><span style="font-size:22px;line-height:1.2">✍️</span><span><b>4. Transcrivez</b><br><span class="small mut">Options › Transcrire › « Via mon ordinateur (confidentiel) » › Lancer la transcription. Rien ne part sur Internet.</span></span></div>${rec && S.screen !== 'settings' ? `<button class="btn" data-act="file" data-v="audio" style="margin-top:6px">${Reel.audioReady ? 'Le son est prêt : touchez pour l’envoyer' : 'Envoyer la bande audio'}</button>` : '<p class="small mut">Le bouton d’envoi se trouve sur la page de chaque interview.</p>'}`);
  return demoSheet();
};

const entete = rec => [rec.meta[0], rec.meta[2]].filter(v => v && !v.startsWith('À préciser')).concat(new Date(rec.id).toLocaleString('fr-FR'), short(rec.ms)).join(' · ');
// « Via mon ordinateur » : le son, à envoyer à l'ordinateur.
async function exportFile(rec) {
  // 7 déc. 2026 (demande) : même nom que le son d'une copie, <sujet>_<date>_2-son.m4a (ou _2-son-partie-N), pour que
  // l'import (importAudio) retrouve le sujet comme titre.
  const base = Sauve.base(rec);
  const kept = Reel.audioReady && Reel.audioReady.id === rec.id ? Reel.audioReady.files : null, files = kept || [];
  for (let k = 0; !kept && k < rec.parts.length; k++) {
    const blob = await Base.audio(rec, k);
    if (blob) files.push(new File([blob], Sauve.nomSon(base, k, rec.parts.length, blob.type), { type: blob.type }));
  }
  if (navigator.canShare && navigator.canShare({ files })) {
    try { await navigator.share({ files }); Reel.audioReady = null; return draw(); }
    catch (e) {
      if (e.name === 'AbortError') return;
      // Longue lecture : l'iPhone exige un nouveau geste. Les fichiers restent prêts et le bouton le dit.
      if (e.name === 'NotAllowedError' && !kept) { Reel.audioReady = { id: rec.id, files }; return draw(); }
    }
  }
  Reel.audioReady = null;
  files.forEach(f => Fichiers.download(f, f.name));
}

// Importe un fichier audio (par exemple enregistré sur le téléphone) comme une nouvelle interview.
async function importAudio(files) {
  files = [].concat(files).sort((x, y) => x.name.localeCompare(y.name, 'fr', { numeric: true }));
  let id = Date.now(); while (DATA.some(d => d.rec && d.rec.id === id)) id++;   // plusieurs copies importées d'un coup : un identifiant chacune
  const first = files[0];
  const rec = { id, meta: ['À préciser : interlocuteur', first.name.replace(/\.[^.]+$/, '').replace(/-partie-\d+$/, '').replace(/^(.+)_\d{4}-\d\d-\d\d(?:_\d\dh\d\d)?_2-son$/, (m, t) => t.replace(/-/g, ' ')).slice(0, 80) || 'Enregistrement importé', 'À préciser : lieu'],
    names: ['Interlocuteur 1', 'Interlocuteur 2', 'Interlocuteur 3'], parts: [], ms: 0, segs: [], marks: [], lang: 'french', ai: {}, done: true };
  try { for (const [k, file] of files.entries()) {
    const part = { type: file.type || 'audio/mp4', ms: 0 };
    let illisible = false;
    try {
      const a = new Audio(URL.createObjectURL(file));
      await new Promise(ok => { a.onloadedmetadata = ok; a.onerror = () => { illisible = true; ok(); }; setTimeout(ok, 3000); });
      if (isFinite(a.duration) && a.duration > 0) part.ms = Math.round(a.duration * 1000);
    } catch (e) { /* durée inconnue : elle sera mesurée à la transcription */ }
    // Audit cycles M13 (11 déc. 2026) : un fichier que ce navigateur ne sait pas lire ET dont le début ne ressemble à aucun format de son
    // connu est refusé dès l'import (avant : accepté, 0 s, erreur seulement à la transcription). Un vrai son que le navigateur ne lit pas
    // (AMR, CAF…) reste accepté : les services en ligne peuvent le transcrire.
    if (illisible && !(await Decoupe.sonConnu(file))) throw Object.assign(new Error(`« ${file.name} » n’est pas un son lisible`), { clair: true });
    rec.parts.push(part);
    part.bytes = file.size;
    await Base.chunk({ id, part: k, n: 0, data: await file.arrayBuffer() });
  }
  rec.ms = rec.parts.reduce((sum, p) => sum + p.ms, 0);
  await Base.save(rec); } catch (e) {
    // revue, n° 17 : rien ne reste caché dans la mémoire, et le message est sous le bouton d'import
    await Base.erase(id).catch(() => {});
    const full = e && e.name === 'QuotaExceededError'; if (full) Sauve.full = true;
    // 7 déc. 2026 (demande) : sur l’ordinateur, la phrase pensée pour l’iPhone est remplacée (selon, moteur/ecrans.js).
    Sauve.restoreNote = { text: e && e.clair ? e.message + '. Rien n’a été ajouté.' : full ? 'Il n’y a pas assez de place ' + selon('sur le téléphone', 'sur ' + le_appareil) + ' pour importer ce son. Rien n’a été ajouté.' : (PAS_LU(e) ? illisibleTexte() + ' Rien n’a été ajouté.' : 'L’import a échoué : ' + (e && e.message) + '. Rien n’a été ajouté.'), ok: false };
    return draw();
  }
  DATA.unshift(row(rec)); talks.unshift(rec.segs);
  Object.assign(S, { cur: 0, segs: talks[0], names: [...rec.names], screen: 'process', sheet: null });
  Reel.warn = ''; draw();
}
// 3 déc. 2026 (demande) : un seul bouton, en bas de « Mes interviews ». Il accepte un son, ou une copie .zip faite par l'appli (son, texte, noms).
// 7 déc. 2026 (demande) : cette copie est le « fichier d'interview » (.zip, plus tard .avh), qui va et vient entre l'iPhone et l'ordinateur ;
// une interview déjà là est mise à jour selon les règles de Sauve.compare (question sous le bouton si on ne peut pas trancher).
// Le contenu décide, pas le nom : un fichier ZIP commence toujours par « PK ».
const SOUND = /\.(m4a|mp4|mp3|wav|webm|aac|ogg|opus|flac|aiff?|caf|mov|amr|3gp)$/i;
async function importAny(files) {
  Sauve.restoreNote = null; Sauve.question = null; Sauve.annule = null;
  const zips = [], sounds = [], other = [], words = [];
  for (const f of files) {
    const b = new Uint8Array(await f.slice(0, 2).arrayBuffer());
    (/\.docx$/i.test(f.name) ? words : b[0] === 0x50 && b[1] === 0x4b ? zips : /^(audio|video)\//.test(f.type) || SOUND.test(f.name) ? sounds : other).push(f);
  }
  const notes = [];
  for (const f of zips) { await Sauve.restore(f); if (Sauve.restoreNote) notes.push(Sauve.restoreNote); }
  // 7 déc. 2026 : le Word d'une copie porte, caché, la fiche de l'interview (Sauve.fromWord) : il rend le texte à l'interview
  // déjà présente, ou la recrée avec le son choisi en même temps (ce son n'est alors pas importé une deuxième fois).
  for (const f of words) {
    if (Sauve.working) break;
    Sauve.working = 'restore';
    try { const res = await Sauve.fromWord(f, sounds); notes.push(res.note); res.used.forEach(u => sounds.splice(sounds.indexOf(u), 1)); }
    catch (e) { notes.push({ text: PAS_LU(e) ? `« ${f.name} » : ${illisibleTexte()}` : `« ${f.name} » : la reprise a échoué (${e && e.message}).`, ok: false }); }
    finally { Sauve.working = null; }
  }
  // Relecture Fable (10 déc.) : une copie ouverte (décompressée) donne « Fiche technique.json » (Sauve.FICHE ; « interview.json » avant) :
  // elle ne se réimporte pas seule, c'est le .zip d'origine qu'il faut choisir.
  const FICHE_SEULE = /^(fiche technique|interview)( ?\(\d+\)| \d+)?\.json$/i;
  other.forEach(f => notes.push({ text: FICHE_SEULE.test(f.name) ? 'C’est la fiche technique d’une copie ouverte : choisissez plutôt le fichier .zip d’origine de la copie.' : `« ${f.name} » n’est ni un son, ni une copie faite par À Voix Haute.`, ok: false }));
  Sauve.restoreNote = notes.length ? { text: notes.map(n => n.text).join(' '), ok: notes.some(n => n.ok === false) ? false : notes.every(n => n.ok === true) ? true : null } : null;
  // 7 déc. 2026 (relecture) : les sons de copies faites par l'appli (<sujet>_<date>_2-son…) redeviennent chacun leur interview ;
  // les autres sons choisis ensemble forment une seule interview, comme avant.
  const groups = new Map();
  for (const f of sounds) { const m = f.name.match(/^(.+_\d{4}-\d\d-\d\d(?:_\d\dh\d\d)?)_2-son(?:-partie-\d+)?\.\w+$/), k = m ? m[1] : ''; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(f); }
  for (const g of groups.values()) await importAudio(g);
  if (!sounds.length) draw();
}
Reel.importBox = () => { const n = Sauve.restoreNote;
  // 7 déc. 2026 (demande) : sur l'ordinateur, dire que ses interviews ne sont pas celles de l'iPhone, et comment en renvoyer une.
  const sync = '';   // 11 déc. 2026 (P15-P16, validée) : la phrase « Ces interviews sont sur ce MacBook seulement… » est retirée   // 7 déc. 2026 (demande) : plus de phrase « Pour en renvoyer une… » sur la page principale
  // 7 déc. 2026 (demande) : aide courte, deux lignes à tirets, la même sur l'iPhone et l'ordinateur. Les anciens .zip et les Word
  // du 7 déc. se lisent toujours (Sauve.restore, Sauve.fromWord) mais ne sont plus mentionnés.
  // Sous le bouton : la question « Garder celle d'ici / Prendre celle du fichier », ou « Annuler ce changement » (Sauve.importQuestion).
  return sync + `<h3 class="section">Importer<button class="infobtn" data-act="importInfo" aria-label="Ce que l’on peut importer" aria-expanded="${!!Reel.importInfo}">i</button></h3>${Reel.importInfo ? '<ul class="small mut" id="import-aide" style="list-style:none;margin:0 2px 8px;padding:0"><li>– <b>Une bande audio</b> enregistrée ailleurs (Dictaphone, ordinateur…) ou reçue de l’iPhone. Plusieurs sons choisis ensemble forment une seule interview.</li><li style="margin-top:4px">– <b>Un zip</b> exporté par cette appli (sur l’iPhone ou l’ordinateur) : l’interview revient avec son texte, ses voix et ses repères. Choisissez le zip lui-même, pas les fichiers qu’il contient.</li></ul>' : ''}<div class="card"><label class="row" style="cursor:pointer"><span>Importer un enregistrement${PHONE ? ' <span class="mut">(la bande audio ou le zip)</span>' : '' /* 11 déc. 2026 (P16) : la parenthèse seulement sur l’iPhone */}</span><span>↑</span><input id="import" type="file" multiple hidden></label></div>${n ? `<p class="small" style="margin:8px 4px;color:${n.ok === true ? 'var(--ok)' : n.ok === false ? 'var(--warn)' : 'var(--mut)'}" role="status">${esc(n.text)}</p>` : ''}${Sauve.importQuestion()}`; };
// 8 déc. 2026 (essai de l'utilisateur sur le Mac) : « The requested file could not be read… » (NotReadableError) = le Mac refuse de donner le
// fichier choisi (déplacé après le choix, par exemple rangé sur le Bureau, ou pas vraiment sur le Mac, resté dans iCloud). Message en français.
const messageImport = x => PAS_LU(x) ? illisibleTexte() + ' Rien n’a été ajouté.' : 'L’import a échoué : ' + (x && x.message);   // PAS_LU, illisibleTexte : moteur/sauvegarde.js
// 12 déc. 2026 : la date de renouvellement d'une clé (Réglages › Clés), gardée sur cet appareil.
document.addEventListener('change', e => { const f = e.target; if (f.dataset && f.dataset.compte) { Compte.renouv(f.dataset.compte, f.value); draw(); } });
document.addEventListener('change', e => { if (e.target.id === 'import' && e.target.files.length) importAny([...e.target.files]).catch(x => { Sauve.restoreNote = { text: messageImport(x), ok: false }; draw(); }); });

// ---------- Gestes : renvoie « vrai » quand le geste est entièrement traité ici ----------
const hidden = [];
function showExamples(show) {
  Reel.examples = show;
  if (!show) for (let i = DATA.length - 1; i >= 0; i--) { if (!DATA[i].rec) hidden.unshift([DATA.splice(i, 1)[0], talks.splice(i, 1)[0]]); }
  else hidden.splice(0).forEach(([d, t]) => { DATA.push(d); talks.push(t); });
  S.cur = 0; S.segs = talks[0] || [];
}
// Avant de continuer un enregistrement : la suite se place d'après la durée de ce qui existe. Une durée restée inconnue (son importé, appli fermée
// brutalement) est mesurée ; un repère posé dans les dernières secondes, perdues à la fermeture, est ramené à la fin de ce qui a été gardé.
async function mesure(rec) {
  for (const [k, p] of rec.parts.entries()) if (!p.ms) { const a = await Lecteur.load(rec, k).catch(() => null); if (a && isFinite(a.duration)) p.ms = Math.round(a.duration * 1000); }
  rec.ms = rec.parts.reduce((sum, p) => sum + (p.ms || 0), 0);
  rec.marks = rec.marks.map(m => Math.min(m, rec.ms));
}
// 8 déc. 2026 (relecture) : sur l'ordinateur, une erreur survenue sur l'écran d'enregistrement (à gauche) s'y affiche : message() n'y montre
// que l'avertissement du micro (warnMicro). Sinon, rien ne la montrait.
const fail = e => { const t = 'Une erreur est survenue : ' + (e && e.message);
  if (BUREAU() && (S.screen === 'record' || (pageGauche() === 'record' && !S.droite))) warnMicro(t); else Reel.warn = t; draw(); };
// 3 déc. 2026 : dans une démonstration, « Retranscrire l'audio » et « Sauvegarder une copie » montrent les mêmes choix que pour une vraie
// interview ; rien ne part, et c'est dit au moment de valider.
Reel.demoRec = () => ({ id: 'demo' + S.cur, names: S.names, parts: [{ type: 'audio/mp4', ms: 1000 }], segs: S.segs, combien: 0 });
function demoGeste(a, el) {
  const rec = Reel.demoRec(), k = S.choix, v = el.dataset.v, fin = t => { S.choix = null; S.copie = 0; Sauve.pick = null; Sauve.note = t; Sauve.noteId = rec.id; draw(); return true; };
  if (a === 'transcribe') { S.choix = k && k.id === rec.id ? null : { id: rec.id, t: 'choix', suite: false }; S.copie = 0; Sauve.pick = null; Sauve.note = ''; montreChoix(); return true; }
  if (a === 'where' && k) { S.choix = { ...k, where: v }; draw(); return true; }
  if (a === 'bkClose') return fin('');
  if (a === 'lancer' && k && k.where === 'groq') { S.choix = { ...k, t: 'combien' }; montreChoix(); return true; }
  if (a === 'lancer' || a === 'combien') return fin('Démonstration : il n’y a pas de son à transcrire.');
  if (a === 'bkWay') { Sauve.pick = el.dataset.way; draw(); return true; }
  if (a === 'bkOne' && el.dataset.valider && !el.dataset.way) { Sauve.note = Sauve.CHOISIR; Sauve.noteId = rec.id; draw(); return true; }   // 10 déc. 2026 : rien de choisi, rien ne part
  if (a === 'bkOne' && !el.dataset.way) { S.copie = rec.id; S.choix = null; Sauve.pick = null;   /* maquette options-resumer (10 déc.) : rien de coché à l’ouverture */   /* 10 déc. 2026 : sur le Mac aussi, la liste ; rien de coché si la sauvegarde automatique est activée */ Sauve.note = ''; draw(); return true; }
  if (a === 'bkOne') return fin('Démonstration : il n’y a rien à sauvegarder.');
  return false;
}
Reel.action = (a, el, i) => {
  if (Onglet.attend) return true;   // les interviews ne sont pas encore lues
  if (Reel.busy && a !== 'jobStop') return true;   // « Arrêter » doit marcher pendant un envoi
  const rec = current(), done = p => { Reel.busy = true; Promise.resolve(p).catch(fail).finally(() => { Reel.busy = false; }); return true; };
  if (!rec && S.screen === 'text' && DATA[S.cur] && demoGeste(a, el)) return true;
  if (a === 'wordOne') { if (rec) Sauve.exportWord(rec); return true; }   // 10 déc. 2026 (demande) : aussi sur iPhone   // 7 déc. 2026 (demande) : Exporter en Word (moteur/sauvegarde.js)
  if (Sauve.action(a, el, rec)) return true;
  // Le bouton rouge « Démarrer » démarre vraiment : une fois touché, on peut poser le téléphone.
  if (a === 'start' || a === 'go') return done(record(null, true));
  if (a === 'quick') return done(record(null, false));
  if (a === 'again' && rec) { if (!Micro.r || (Micro.r.closed && Micro.r.interview.id !== rec.id)) Reel.suite = { id: rec.id, parts: rec.parts.length, marks: rec.marks.length }; S.sheet = null; return done(mesure(rec).then(() => record(rec, true))); }
  if (a === 'back') { S.screen = 'record'; draw(); return true; }
  if ((a === 'pause' || a === 'finish' || a === 'mark') && Date.now() - Alarme.ferme < 1000) return true;   // 1 s après « Fermer » : l'appui ne touche pas le bouton sous l'écran rouge
  if (a === 'pause') { if (S.paused) Micro.resume(); else Micro.pause(); S.paused = !S.paused; draw(); return true; }
  if (a === 'stop') return done(Micro.close().then(() => { S.stopped = true; draw(); }));
  if (a === 'alarmeOk') { Alarme.stop(); Alarme.retour = null; Alarme.ferme = Date.now(); draw(); return true; }
  if (a === 'resume') { stopRetry(); const r = Micro.r; return done(Promise.resolve(r.closing).then(() => record(r.interview, S.agreed))); }
  if (a === 'testSon') { Alerte.essai(!!starting); return true; }   // 9 déc. 2026 (demande) : « Tester le signal sonore ». M-2 : pendant « Ouverture du micro… », le lien est caché (V.record) et la session n'est pas touchée
  if (a === 'finish') return done(finish());
  // 3 déc. 2026 (question) : en pause, le temps n'avance pas ; les repères tombaient tous au même endroit. Un double appui n'en pose qu'un.
  if (a === 'mark' && (S.paused || !Micro.r || Micro.r.before + Micro.elapsed(Micro.r) - (Micro.r.interview.marks[Micro.r.interview.marks.length - 1] ?? -1e9) < 1000)) return true;
  if (a === 'mark') { Micro.r.interview.marks.push(Micro.r.before + Micro.elapsed(Micro.r)); Base.save(Micro.r.interview).catch(() => {}); }   // écrit tout de suite : gardé même si l'appli est fermée brutalement
  if (a === 'discardYes') {
    // « live » : la demande vient de l’enregistrement en cours (son écran ou son bandeau), pas d’une interview ouverte.
    if (S.sheet && S.sheet.live && Micro.r) { stopRetry(); Micro.cancel(); starting = null; const r = Micro.r.interview, suite = Reel.addition(); return done(Micro.close().then(() => { Micro.r = null; finNul(); S.live = false; S.stopped = false; return suite ? dropSuite(r, suite) : remove(row(r)); })); }
    if (rec) { remove(DATA[S.cur]); return true; }
  }
  if (a === 'goneBack') { Corbeille.back(+el.dataset.at); draw(); return true; }
  if (a === 'goneNow') { const g = Corbeille.list.find(x => x.at === +el.dataset.at); return g ? done(Corbeille.purge(g).then(() => draw())) : true; }
  // 9 déc. 2026 : place manquante. Relecture Fable v26, n° 2 : le premier appui déplie la confirmation (Corbeille.allNow), le second efface.
  if (a === 'goneAll') { S.goneAsk = el.dataset.ou || ''; draw(); const oui = document.querySelector('[data-act="goneAllYes"]'); if (oui) oui.focus(); return true; }
  if (a === 'goneAllNo') { S.goneAsk = null; draw(); return true; }
  if (a === 'goneAllYes') { S.goneAsk = null; if (S.sheet && S.sheet.t === 'place') S.sheet = null; return done(Corbeille.purgeAll().then(() => draw())); }
  if (a === 'delYes' && DATA[i]) {
    const gone = DATA[i];
    if (gone.rec && Micro.r && Micro.r.interview.id === gone.rec.id) { stopRetry(); Micro.cancel(); starting = null; return done(Micro.close().then(() => { Micro.r = null; finNul(); S.live = false; return remove(gone); })); }
    remove(gone); return true;
  }
  if (a === 'open' && DATA[i].rec) {
    const r = DATA[i].rec;
    // 9 déc. 2026 (relecture Fable v26, mineur) : rouverte sans son chargé, l'interview repart du début (avant : début de la dernière partie écoutée).
    if (Reel.part && Reel.part.id === r.id && !Lecteur.key.startsWith(r.id + '/') && !Lecteur.encours) Reel.part = null;
    if (r.segs.length && marquesEnChapitres(r)) Base.save(r).catch(fail);   // 5 déc. 2026 (demande) : interview déjà transcrite, moments pas encore convertis
    Object.assign(S, { cur: i, segs: talks[i], names: [...r.names], sel: null, hit: 0, sheet: null, find: norm(S.q.trim()).length > 2 ? S.q.trim() : '', screen: r.segs.length ? 'text' : 'process' });
    Reel.warn = ''; draw(); return true;
  }
  if (a === 'appUpdate') { HorsLigne.update(); return true; }
  if (a === 'places') { Reel.settings.places = !Reel.settings.places; remember(); draw(); return true; }
  if (a === 'examples') { showExamples(!Reel.examples); Reel.settings.demo = Reel.examples; remember(); draw(); return true; }
  if (a === 'model') { Reel.settings[el.dataset.kind] = el.dataset.v; remember(); Reel.voiceOpen = false; if (el.dataset.v === 'computer') S.sheet = { t: 'later' }; draw(); return true; }
  if (a === 'keySave') { const svc = el.dataset.svc, f = document.getElementById('key-' + svc), v = f ? f.value.replace(/\s+/g, '') : '', non = t => { (Reel.keyTest = Reel.keyTest || {})[svc] = { ok: false, text: t }; draw(); const x = document.getElementById('key-' + svc); if (x) x.focus(); return true; };
    if (!v) return non('Collez d’abord votre clé dans le cadre ci-dessus.');
    if (/[^\x21-\x7e]/.test(v)) return non(`Ce texte n’est pas une clé : elle commence par « ${ONLINE[svc].hint.slice(0, -1)} », sans accent.`);
    // 7 déc. 2026 (demande) : sur l’ordinateur, la phrase pensée pour l’iPhone est remplacée (selon, moteur/ecrans.js).
    try { localStorage.setItem(ONLINE[svc].store, v); } catch (x) { return non('La clé n’a pas pu être gardée ' + selon('sur ce téléphone', 'sur ' + le_appareil) + ' : la mémoire de l’appli est pleine ou fermée.'); }
    if (!ONLINE[svc].secours) { Reel.keyDraft = ''; Reel.keyTab = null; } if (f) f.value = f.defaultValue; noteCle(svc, 'attente'); testeCle(svc); return true; }
  if (a === 'compteZero') { Compte.zero(el.dataset.svc); draw(); return true; }
  if (a === 'keyDel') { const svc = el.dataset.svc; if (el.dataset.sure) { try { localStorage.removeItem(ONLINE[svc].store); } catch (x) { /* sans mémoire */ } Reel.keyAsk = null; if (Reel.keyTest) delete Reel.keyTest[svc]; } else Reel.keyAsk = svc; draw(); return true; }
  // De retour sur l'interview, le service choisi est toujours coché : il ne reste qu'à lancer.
  if (a === 'keyBack') { const b = Reel.retourCle, n = b ? DATA.findIndex(d => d.rec && d.rec.id === b.id) : -1; Reel.retourCle = null;
    if (n < 0) { S.screen = 'home'; draw(); return true; }
    Object.assign(S, { cur: n, segs: talks[n], names: [...DATA[n].rec.names], sheet: null, copie: 0, screen: b.screen, choix: b.choix }); montreChoix(); return true; }
  if (a === 'keyGo') { Reel.retourCle = rec && ICI() ? { id: rec.id, svc: el.dataset.svc, screen: S.screen, choix: S.choix } : null; Object.assign(Reel, { keyOpen: el.dataset.svc, keyTab: 'steps', keyAsk: null, keyDraft: '' }); Object.assign(S, { sheet: null, screen: 'settings' }); draw(); const f = document.getElementById('key-' + el.dataset.svc); if (f) f.scrollIntoView({ block: 'center' }); return true; }
  if (a === 'keyOpen') { Reel.keyOpen = Reel.keyOpen === el.dataset.svc ? null : el.dataset.svc; Reel.keyAsk = null; Reel.keyTab = null; Reel.keyDraft = ''; if (Reel.keyTest) delete Reel.keyTest[el.dataset.svc]; draw(); return true; }
  if (a === 'keyTab') { const f = document.getElementById('key-' + Reel.keyOpen); Reel.keyDraft = f ? f.value : ''; Reel.keyTab = Reel.keyTab === el.dataset.v ? null : el.dataset.v; draw(); return true; }
  if (a === 'keyInfo') { Reel.keyInfo = Reel.keyInfo === el.dataset.svc ? null : el.dataset.svc; draw(); return true; }
  if (a === 'iconeNon') { try { localStorage.setItem('avh.icone', '1'); } catch (e) { /* sans mémoire */ } draw(); return true; }
  if (a === 'copyLink') {   // 7 déc. 2026 (demande)
    // 8 déc. 2026 (relecture) : setSelectionRange (Safari sur iPhone ne sélectionne pas avec select() seul) ; échec total : une phrase sous
    // le champ (pas de fenêtre), et l'adresse reste sélectionnée pour la copier à la main.
    const fini = () => { Reel.lienCopie = true; Reel.lienEchec = false; draw(); setTimeout(() => { Reel.lienCopie = false; if (pageGauche() === 'settings' && !S.sheet) draw(); }, 2500); };
    const choisit = () => { const i = document.getElementById('lienappli'); if (i) { i.focus(); i.select(); try { i.setSelectionRange(0, 999); } catch (e) {} } return i; };
    const parMain = () => { if (choisit()) { try { if (document.execCommand('copy')) return fini(); } catch (e) {} } Reel.lienEchec = true; draw(); choisit(); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(LIEN_APPLI).then(fini, parMain); else parMain();
    return true;
  }
  if (a === 'importInfo') { Reel.importInfo = !Reel.importInfo; draw(); return true; }
  if (a === 'keyKeep') { Reel.keyAsk = null; draw(); return true; }
  if (a === 'keyTest') { testeCle(el.dataset.svc); return true; }
  if (a === 'cleOui' || a === 'cleNon') { if (Reel.demandeCle) Reel.demandeCle.fin(a === 'cleOui'); return true; }
  if (a === 'jobStop') { stopJob('Calcul arrêté.'); draw(); return true; }
  // 9 déc. 2026 (demande) : aussi depuis le nom d’un passage (« ⇄ Inverser les voix à partir d’ici », prototype.html : inverseIci), et sur
  // les interviews de démonstration ; la liste des noms se referme. Annulable (memo), comme depuis le cadre « Les voix ont pu s’inverser ici ».
  if (a === 'swapVoices') { memo(); const x = +el.dataset.x, y = +el.dataset.y; S.segs.slice(i).forEach(g => { g.s = g.s === x ? y : g.s === y ? x : g.s; }); draw(); Reel.sync(true); return true; }
  if (!rec) return false;
  if (a === 'suite' || a === 'transcribe') { const suite = a === 'suite', k = S.choix;
    S.choix = ICI() && k && k.id === rec.id && k.suite === suite ? null : { id: rec.id, t: 'choix', suite }; S.copie = 0; Sauve.pick = null;
    S.sheet = null; Sauve.note = ''; if (!ICI()) S.screen = 'process'; montreChoix(); return true; }
  // 3 déc. 2026 (demande) : le nombre de personnes n'est demandé qu'avec Groq, une fois « Lancer la transcription » touché.
  if ((a === 'lancer' || a === 'combien') && S.choix && S.choix.where) { const k = S.choix, svc = k.where;
    if (svc === 'computer' || (ONLINE[svc] && !aCle(svc))) { S.sheet = svc === 'computer' ? { t: 'later' } : { t: 'nokey', svc }; draw(); return true; }
    if (a === 'lancer' && svc === 'groq') { S.choix = { ...k, t: 'combien' }; montreChoix(); return true; }
    if (Reel.loinChoisi) Reel.loinChoisi(rec);   // 9 déc. 2026 (demande) : la case « Ignorer les voix lointaines » est gardée avec l'interview
    const from = k.suite ? suiteFrom(rec) : 0, combien = a === 'combien' ? +el.dataset.v || 0 : 0; S.choix = null;
    if (k.suite) { draw(); if (from) transcribe(rec, { from, combien }).catch(fail); return true; }
    if (a === 'combien') rec.combien = combien;   // un nombre déjà donné reste connu, quel que soit le service
    draw(); Base.save(rec).then(() => transcribe(rec)).catch(fail); return true; }   // pas « done » : l'appli reste utilisable pendant l'envoi (revue, n° 6)
  if (a === 'later') { S.sheet = { t: 'later' }; draw(); return true; }
  if (a === 'jointOk') { rec.joints = [...(rec.joints || []), S.segs[i].part]; Base.save(rec).catch(fail); draw(); return true; }
  if (a === 'translate') { translate(rec); return true; }
  if (a === 'langue' && Reel.demandeLangue && Reel.demandeLangue.id === rec.id) { const q = Reel.demandeLangue; Reel.demandeLangue = null;
    rec.lang = el.dataset.l; rec.langSure = true; draw(); Base.save(rec).then(() => transcribe(rec, q.suite || undefined)).catch(fail); return true; }
  if (a === 'where') { rec.where = el.dataset.v; if (S.choix) S.choix = { ...S.choix, where: rec.where }; return done(Base.save(rec).then(() => draw())); }
  // 5 déc. 2026 (demande) : plus de puces « ⚑ mm:ss » sous le lecteur ; les moments posés sont des chapitres (flèches ▲ ▼ à côté de « Modifier »).
  if (a === 'ready') { rec.ready = !rec.ready; return done(Base.save(rec).then(() => { refreshRow(rec); draw(); })); }
  if (a === 'file') return done(exportFile(rec));
  // 9 déc. 2026 (relecture Fable v26) : geste « part » (boutons Partie 1 / Partie 2) retiré : plus aucun bouton ne l'envoie.
  if (a === 'play') {
    const k = Reel.part && Reel.part.id === rec.id ? Reel.part.k : 0;
    if (Micro.r && !Micro.r.closed) { Reel.warn = 'Terminez l’enregistrement en cours avant d’écouter.'; draw(); return true; }
    const la = Lecteur.key === rec.id + '/' + k ? Lecteur.audio : null;
    if (la && !la.paused) { la.pause(); return true; }
    // 9 déc. 2026 (relecture Fable v26, mineur) : après la fin de la dernière partie, Écouter reprend au début de l'interview (avant :
    // seulement la dernière partie). N° 4 : une partie sans son est sautée.
    if (Reel.fusion(rec) && la && la.ended) return done(jouerSuite(rec, 0, 0).then(() => majBarre(rec)));
    return done(jouerSuite(rec, k).then(r => { if (r !== 'depasse') majBarre(rec); }));
  }
  return false;
};
// La fiche, dans la page « Transcrire » comme dans la fenêtre ouverte depuis le texte : gardée à chaque lettre, sans bouton. Le lieu n'est cherché qu'une fois le champ quitté (`change`).
let ficheTimer = 0;
const surFiche = e => (e.target.id === 'm1' || e.target.id === 'm2') && (S.sheet ? S.sheet.t === 'meta' : pageDroite() === 'process') && DATA[S.cur];
document.addEventListener('input', e => { const d = surFiche(e); if (!d) return;
  const rec = d.rec, v = e.target.value.trim();
  if (e.target.id === 'm1') { d[1] = v || (rec ? titreAuto(rec.id) : d[1]); const t = rec && document.querySelector('.headcard .subject'); if (t) t.textContent = d[1]; } else d[2] = v || 'À préciser : lieu';
  const dit = document.querySelector(`.cases [data-i="${e.target.id === 'm1' ? 1 : 2}"] span`); if (dit) dit.textContent = caseDit(d, e.target.id === 'm1' ? 1 : 2);
  if (!rec) return;   // démonstration : rien à écrire sur l'appareil
  rec.meta = [whoIn(rec), d[1], d[2]];
  clearTimeout(ficheTimer); ficheTimer = setTimeout(() => Base.save(rec).catch(fail), 300); });
document.addEventListener('change', e => { if (surFiche(e)) Reel.sync(true).catch(fail); });
// Pendant la saisie : ✓ (ou la touche du clavier) valide, ✕ remet ce qu'il y avait avant. Comme chaque lettre est déjà gardée, l'état d'avant est
// noté à l'entrée dans le champ, avec la photo choisie d'après le titre ou le lieu, et réécrit sur l'appareil.
document.addEventListener('focusin', e => { const d = surFiche(e); if (!d) return;
  const id = e.target.id, n = id === 'm1' ? 1 : 2, rec = d.rec;
  if (!S.saisie || S.saisie.id !== id || S.saisie.k !== cleFiche(d)) S.saisie = { id, n, k: cleFiche(d), champ: e.target.value, texte: d[n], photo: d[9], auto: rec && rec.auto, lieu: rec && rec.placeImg };
  e.target.parentNode.classList.add('saisie'); });
// Le court délai laisse passer l'appui sur ✓ ou ✕ si l'iPhone quitte le champ avant, et un simple réaffichage de la page.
document.addEventListener('focusout', e => { const s = S.saisie; if (!s || e.target.id !== s.id) return;
  setTimeout(() => { const x = document.activeElement; if (S.saisie !== s || (x && x.id === s.id)) return; S.saisie = null; const f = document.getElementById(s.id); if (f) f.parentNode.classList.remove('saisie'); }, 300); });
for (const t of ['pointerdown', 'mousedown']) document.addEventListener(t, e => { if (e.target.closest && e.target.closest('.field button')) e.preventDefault(); });   // le clavier ne se ferme pas avant l'appui
function finSaisie(garde) {
  const s = S.saisie, f = s && document.getElementById(s.id), d = DATA[S.cur]; S.saisie = null;
  if (!s || !f || s.k !== cleFiche(d)) return;
  f.parentNode.classList.remove('saisie');
  if (!garde) {
    clearTimeout(ficheTimer); f.value = s.champ; d[s.n] = s.texte; d[9] = s.photo;
    const rec = d.rec, t = document.querySelector('.headcard .subject'), dit = document.querySelector(`.cases [data-i="${s.n}"] span`);
    if (rec) { rec.auto = s.auto; rec.placeImg = s.lieu; rec.meta = [whoIn(rec), d[1], d[2]]; if (s.n === 1 && t) t.textContent = d[1]; Base.save(rec).then(() => refreshRow(rec)).catch(fail); }
    if (dit) dit.textContent = caseDit(d, s.n);
  }
  f.blur();
  if (garde) Reel.sync(true).catch(fail);
}
document.addEventListener('keydown', e => { if (e.key !== 'Enter' || e.isComposing) return; if (surFiche(e)) { e.preventDefault(); finSaisie(true); } else if (/^key-/.test(e.target.id || '')) { const b = document.querySelector(`[data-act="keySave"][data-svc="${e.target.id.slice(4)}"]`); if (b) b.click(); } });
document.addEventListener('input', e => {
  if (e.target.id === 'seek') {
    const rec = current(), value = +e.target.value;
    let k = Reel.part && Reel.part.id === rec.id ? Reel.part.k : 0;
    if (e.target.dataset.off !== undefined) {   // interview fusionnée : la position choisie peut être dans une autre partie
      let n = 0; while (n + 1 < rec.parts.length && value >= Reel.debut(rec, n + 1)) n++;
      const t = value - Reel.debut(rec, n);
      // 9 déc. 2026 (relecture Fable v26, n° 5) : chaque mouvement de la barre demande une partie ; seul le dernier chargement compte
      // (Lecteur.load). « joue » est retenu pendant le glissement : le son d'avant est arrêté dès le premier passage de la jonction.
      if (n !== k) { const joue = Lecteur.encours && Reel.glisse ? Reel.glisse.joue : !!Lecteur.audio && !Lecteur.audio.paused; Reel.glisse = { joue }; Reel.part = { id: rec.id, k: n }; Lecteur.stop(); (joue ? Lecteur.play(rec, n, t) : Lecteur.load(rec, n).then(a => { if (a) a.currentTime = t; })).then(() => majBarre(rec)).catch(fail); return; }
      return Lecteur.load(rec, k).then(a => { if (a) { a.currentTime = t; Lecteur.onChange(); } }).catch(fail);
    }
    Lecteur.load(rec, k).then(a => { if (a) { a.currentTime = value; Lecteur.onChange(); } }).catch(fail);
  }
});

// Chronomètre, niveau sonore et alertes pendant l'enregistrement.
// 3 déc. 2026 : plus de « Aucun son détecté ». Sur l'iPhone, cette mesure peut rester à zéro alors que le son s'enregistre. Une vraie
// coupure du micro est signalée par l'iPhone lui-même (Micro.interrupt).
// 9 déc. 2026 (demande + analyses Fable T7 et M1) : la même boucle surveille l'enregistrement (Micro.surveille). « dt » : temps depuis le
// tour d'avant. Au retour d'un écran verrouillé, d'une autre appli ou d'un ordinateur en veille, ce temps est long (plus de 10 s). L'appli
// attend 2,5 s (les morceaux retenus pendant ce temps arrivent alors d'un coup), puis compte : si le son de ce moment n'est pas arrivé
// (un morceau toutes les 3 s), le trou ne compte pas dans la durée, la suite part dans une nouvelle partie (Micro.saute), l'écran le dit
// et le signal sonore retentit une fois. Si le son est arrivé (onglet simplement ralenti par le navigateur) : rien, pas de fausse alerte.
const Trou = { tic: 0, n: 0, attend: null };
const heure = t => new Date(t).toLocaleTimeString('fr-FR');
// 9 déc. 2026 (demande) : durée d'un trou, en mots : « environ 45 s » jusqu'à 89 s, puis en minutes arrondies (« environ 2 min »).
const dureeTrou = ms => { const s = Math.round(ms / 1000); return s < 90 ? `environ ${Math.max(1, s)} s` : `environ ${Math.round(s / 60)} min`; };
Reel.dureeTrou = dureeTrou;
// Relecture Fable (9 déc.), M-4 : un trou en attente d'examen n'est jamais remplacé par le suivant (onglet caché du Mac : un tour par
// minute, chaque tour est un trou) : les deux sont réunis, et le compte se fait sur toute la durée. Et la boucle est aussi relancée par un
// petit Worker (moteur/tic.worker.js), que Chrome ne ralentit pas quand l'onglet est caché : la surveillance continue en arrière-plan.
const tic = () => {
  const r = Micro.r, now = Date.now(), dt = Trou.tic ? now - Trou.tic : 0;
  if (Alarme.on && (!S.live || S.paused || (r && !r.closed && !S.stopped && !Alarme.nul))) Alarme.stop();
  if (Alarme.on && Alarme.prochain && now >= Alarme.prochain + 1500) Alarme.sonne();   // N-2 : minuteries ralenties (onglet caché du Mac)
  const actif = S.live && r && !r.closed && r.recorder.state === 'recording';
  if (actif && dt > 10000) Trou.attend = Trou.attend && Trou.attend.r === r ? { ...Trou.attend, a: now } : { de: Trou.tic, a: now, n: Trou.n, r };
  if (S.live && !Trou.w && !Trou.sansW) { try { Trou.w = new Worker('moteur/tic.worker.js'); Trou.w.onmessage = tic; Trou.w.onerror = () => {}; } catch (e) { Trou.sansW = true; } }
  if (!S.live && Trou.w) { Trou.w.terminate(); Trou.w = null; }
  if (actif && Trou.attend && Trou.attend.r === r && now - Trou.attend.a > 2500) {
    const t = Trou.attend, manque = (t.a - t.de) - (r.nRecu - t.n) * 3000 - 3000;
    Trou.attend = null;
    if (manque >= 5000) { Micro.saute(manque); finNul(); warnMicro(`L’appareil s’est mis en veille de ${heure(t.de)} à ${heure(t.a)} : ce moment n’est pas enregistré.`); Alerte.last = 0; Alerte.ring(); draw(); }
  }
  if (!actif) Trou.attend = null;
  Trou.tic = now; Trou.n = r ? r.nRecu : 0;
  if (actif) Micro.surveille(dt);
  if (!S.live || !r) return;
  if (!r.closed) S.sec = r.interview.parts.length ? (r.before + Micro.elapsed(r)) / 1000 : 0;
  document.querySelectorAll('[data-time]').forEach(t => t.textContent = clock(S.sec));
  const running = !r.closed && r.recorder.state === 'recording';
  const level = running && r.measure ? r.measure() : 0;
  document.querySelectorAll('.meter i').forEach((b, k) => b.style.height = 6 + Math.min(110, level * 2) * Math.abs(Math.sin((k + 1) * 1.7 + Date.now() / 200)) + 'px');
  const saved = document.getElementById('saved');
  if (running && saved) {
    // Le son est écrit toutes les 3 secondes ; on n'en parle que si cela tarde (3 déc. 2026, demande : la phrase du micro à la place).
    const late = Math.round((Date.now() - (r.saved || r.begun)) / 1000);   // 9 déc. 2026 (analyse Fable T3) : aussi quand rien n'est encore écrit
    saved.textContent = late > 12 ? `Dernière sauvegarde il y a ${late} s` : '';
  }
};
setInterval(tic, 150);

document.addEventListener('visibilitychange', () => {
  if (Micro.r && !Micro.r.closed && document.visibilityState === 'hidden') { if (Micro.r.recorder.state === 'recording') Micro.r.recorder.requestData(); }
  else if (Micro.r && !Micro.r.closed) Micro.awake();
});
document.addEventListener('visibilitychange', () => {
  const job = Reel.job;
  if (document.visibilityState === 'hidden') { if (job) job.cache = true; return; }
  if (job && navigator.wakeLock) navigator.wakeLock.request('screen').then(l => { if (Reel.job === job) { if (job.lock) job.lock.release().catch(() => {}); job.lock = l; } else l.release().catch(() => {}); }).catch(() => {});
  // 9 déc. 2026 (analyse Fable, mineur) : une nouvelle version est cherchée au retour, au plus une fois par heure (appli ouverte des jours).
  if (HorsLigne.reg && Date.now() - HorsLigne.cherche > 3600e3) { HorsLigne.cherche = Date.now(); HorsLigne.reg.update().catch(() => {}); }
});
addEventListener('beforeunload', e => { if ((Micro.r && !Micro.r.closed) || Micro.lost.length || Reel.job) { e.preventDefault(); e.returnValue = ''; } });

// ---------- Appli gardée sur le téléphone (sw.js) : elle s'ouvre sans réseau ----------
// La page n'est JAMAIS rechargée d'elle-même : une nouvelle version attend la fermeture de l'appli ou un appui sur « Mettre à jour ».
// 7 déc. 2026 (demande) : met à jour le « 1 » rouge de l'onglet Réglages sans redessiner la page (une saisie en cours n'est pas dérangée).
// 9 déc. 2026 (demande) : le cadre rouge « Nouvelle version » apparaît en même temps que la pastille, même si les Réglages sont déjà
// ouverts derrière une fenêtre (S.sheet) : il est ajouté (ou retiré) directement en haut de la page, sans tout redessiner.
const cadreMajAJour = () => {
  if (pageGauche() !== 'settings') return;
  const h1 = [...document.querySelectorAll('.news h1')].find(h => h.textContent === 'Réglages'), z = h1 && h1.closest('.news').querySelector('.scroll');
  if (!z) return;
  const t = z.firstElementChild, la = !!(t && t.matches('h3.section') && t.textContent === 'Nouvelle version'), veut = HorsLigne.state === 'update';
  if (veut && !la) z.insertAdjacentHTML('afterbegin', HorsLigne.row());
  else if (!veut && la) { if (t.nextElementSibling) t.nextElementSibling.remove(); t.remove(); }
};
const pastilleAJour = () => (cadreMajAJour(), document.querySelectorAll('.tabs [data-go="settings"]').forEach(b => { const p = b.querySelector('.pastille'), h = pastilleMaj(); if (p && !h) p.remove(); else if (!p && h) b.insertAdjacentHTML('beforeend', h); }));
const HorsLigne = {
  state: 'none', reg: null, cherche: Date.now(), lent: false,
  async start() {
    try {
      const reg = HorsLigne.reg = await navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' });
      const look = () => { HorsLigne.state = reg.waiting && reg.active ? 'update' : reg.active ? 'ready' : 'loading'; if (pageGauche() === 'settings' && !S.sheet) draw(); else pastilleAJour(); if (HorsLigne.state === 'update') Rappel.start(); };
      const follow = w => w && w.addEventListener('statechange', () => { if (w.state === 'redundant' && !reg.active) { HorsLigne.state = 'none'; if (pageGauche() === 'settings' && !S.sheet) draw(); } else look(); });
      follow(reg.installing); reg.addEventListener('updatefound', () => follow(reg.installing)); look();
    } catch (e) { HorsLigne.state = 'none'; }   // ordinateur, page ouverte comme un fichier : sans importance
  },
  // 13 déc. 2026 (relecture Fable) : pas de mise à jour (rechargement) pendant un résumé, sinon un résumé Claude payé était perdu.
  busy: () => !!(Micro.r || starting || Micro.lost.length || Reel.job || Sauve.working || Auto.enCours || (typeof Resume !== 'undefined' && Resume.enCours)),   // 9 déc. 2026 : Auto.enCours, copie automatique dans un dossier (moteur/sauvegarde.js)
  update() {
    if (HorsLigne.busy() || !HorsLigne.reg || !HorsLigne.reg.waiting) return draw();
    const w = HorsLigne.reg.waiting;
    // 9 déc. 2026 (analyse Fable M11) : appli occupée au moment où la nouvelle version s'installe : rechargée dès qu'elle ne l'est plus.
    const recharge = () => { if (!HorsLigne.busy()) return location.reload(); setTimeout(recharge, 2000); };
    w.addEventListener('statechange', () => { if (w.state === 'activated') recharge(); });
    w.postMessage('mettre-a-jour');
    // Sans effet au bout de 5 s : l'écran dit quoi faire.
    setTimeout(() => { if (w.state !== 'activated' && w.state !== 'redundant') { HorsLigne.lent = true; if (pageGauche() === 'settings' && !S.sheet) draw(); } }, 5000);
  },
  // 3 déc. 2026 (demande) : plus de cadre « Enregistrer sans Internet » (il n'y avait rien à y régler). Seule une nouvelle version s'affiche.
  row() {
    // 9 déc. 2026 (demande) : encadré rouge, du même rouge que la pastille « 1 » (#e5322d), pour qu'on voie qu'il faut toucher ici.
    if (HorsLigne.state !== 'update') return '';
    return `<h3 class="section">Nouvelle version</h3><div class="card pad" style="border:2px solid #e5322d"><p style="margin:0 0 8px">Une nouvelle version de l’appli est prête. ${HorsLigne.busy() ? 'Terminez d’abord l’enregistrement ou le calcul en cours.' : 'Vos interviews ne changent pas.'}</p>${HorsLigne.lent ? '<p class="small" style="margin:0 0 8px;color:#e5322d">La mise à jour ne s’est pas faite. Fermez l’appli et rouvrez-la.</p>' : ''}<button class="btn soft" data-act="appUpdate" ${HorsLigne.busy() ? 'disabled' : ''}>Mettre à jour</button></div>`;
  }
};

// 8 déc. 2026 (demande, maquette E « maquettes/maj-pastille-2026-12-08.html ») : pour qu'une nouvelle version ne passe pas inaperçue, le « 1 »
// de Réglages rebondit 3 fois et, au 3e rebond, « Nouvelle version » sort du rond (CSS .saute, .bullemaj), reste 30 s, puis y rentre.
// La 1re fois quelques secondes après la détection, puis toutes les 10 minutes (demande : 30 s ouverte, toutes les 10 min), sans limite. Jamais pendant un enregistrement, une transcription, une copie
// (HorsLigne.busy), sur la page d'enregistrement, ni appli cachée. Seulement la barre visible (sur l'ordinateur : celle de la colonne de gauche).
// Un appui sur la bulle mène aux Réglages (bouton « Mettre à jour »). Rien n'est redessiné : une saisie en cours n'est pas dérangée.
const Rappel = {
  ECART: 10 * 60e3, OUVERTE: 33e3, PREMIER: 4e3, dernier: 0, minuterie: null, fin: null,
  // relecture Fable (8 déc.) : pas devant une fenêtre ouverte ni pendant « Modifier » ; sur iPhone, pas sur une interview (la bulle cacherait le ✓)
  peut: () => HorsLigne.state === 'update' && !HorsLigne.busy() && document.visibilityState === 'visible' && S.screen !== 'record' && pageGauche() !== 'record' && !S.live
    && !S.sheet && !(PHONE && INTERVIEW(S.screen)),
  // pose la bulle ; « deja » = ms déjà écoulées (après un redessin, l'animation reprend où elle en était au lieu de disparaître)
  pose(deja) {
    const b = [...document.querySelectorAll('.tabs [data-go="settings"]')].find(x => x.offsetParent && x.querySelector('.pastille'));
    if (!b) return false;
    const nav = b.closest('.tabs'); nav.querySelectorAll('.bullemaj').forEach(x => x.remove()); b.classList.remove('saute'); void b.offsetWidth;
    b.classList.add('saute');
    nav.insertAdjacentHTML('beforeend', '<span class="bullemaj" role="button" data-go="settings" aria-label="Nouvelle version : ouvrir les Réglages"><b>1</b>Nouvelle version</span>');
    if (deja) { const t = deja / 1000; b.querySelector('.pastille').style.animationDelay = `${-t}s, ${1.15 - t}s`; nav.querySelector('.bullemaj').style.animationDelay = `${1.15 - t}s`; }
    return true;
  },
  enleve() { document.querySelectorAll('.tabs .saute').forEach(x => { x.classList.remove('saute'); const p = x.querySelector('.pastille'); if (p) p.style.animationDelay = ''; }); document.querySelectorAll('.bullemaj').forEach(x => x.remove()); },
  joue() {
    if (!Rappel.peut() || !Rappel.pose(0)) return false;
    Rappel.dernier = Date.now(); clearTimeout(Rappel.fin); Rappel.fin = setTimeout(Rappel.enleve, Rappel.OUVERTE);
    return true;
  },
  // appelé à la fin de draw() : la bulle survit à un redessin pendant ses 30 s, si elle a toujours le droit d'être là
  apresDessin() { const d = Date.now() - Rappel.dernier; if (Rappel.dernier && d < Rappel.OUVERTE && Rappel.peut()) Rappel.pose(d); },
  tic() { if (HorsLigne.state !== 'update') return; if (Date.now() - Rappel.dernier >= (Rappel.dernier ? Rappel.ECART : 0)) Rappel.joue(); },
  start() { if (Rappel.minuterie) return; setTimeout(() => Rappel.tic(), Rappel.PREMIER); Rappel.minuterie = setInterval(() => Rappel.tic(), 15e3); }
};
Reel.rappel = Rappel;

// Au démarrage : retrouver les interviews enregistrées, y compris après une fermeture brutale.
Reel.ready = (async () => {
  // Audit cycles M7 (11 déc. 2026) : attendre que TOUS les fichiers du moteur soient chargés (resume.js, p16.js, p16-resultat.js… enveloppent
  // des fonctions de celui-ci). Avant, la mémoire répondait parfois plus vite : le titre affiché changeait d'une ouverture à l'autre.
  if (document.readyState === 'loading') await new Promise(ok => document.addEventListener('DOMContentLoaded', ok, { once: true }));
  if (!await Onglet.prendre()) { Reel.ailleurs = true; return draw(); }
  try {
    await Delai(Base.open(), 10000);   // 9 déc. 2026 (analyse Fable B3) : jamais d'écran figé sans message
    await Delai(Base.recover(), 10000);
    const saved = (await Delai(Base.all(), 10000)).sort((a, b) => a.id - b.id);
    const OLD = { 0: ['Vous'], 1: ['Interlocuteur', 'Voix 2'], 2: ['Voix 3'] };
    const marks = Corbeille.marks();
    reserved = saved.filter(x => !marks[x.id] && (x.photo || x.auto)).map(x => [x.id, x.photo || x.auto.src]);
    for (const rec of saved) {
      // Supprimée avant la fermeture de l'appli : encore récupérable, ou effacée si les 30 minutes sont passées (tick, Corbeille.DELAY).
      if (marks[rec.id]) { Corbeille.list.unshift({ d: row(rec), talk: rec.segs, at: marks[rec.id] }); continue; }
      const before = (rec.names || []).join('|');
      rec.names = (rec.names || []).map((n, k) => OLD[k] && OLD[k].includes(n) ? `Interlocuteur ${k + 1}` : n);
      if (rec.names.join('|') !== before) Base.save(rec).catch(() => {});
      DATA.unshift(row(rec)); talks.unshift(rec.segs);
    }
    reserved = [];
    showExamples(!!Reel.settings.demo);
    // 9 déc. 2026 (relecture Fable v26, mineur) : l'effacement des supprimées expirées ne retarde plus l'affichage (voir plus bas).
    Sauve.init();   // demande le stockage persistant, mesure la place
    ouvrePremiere();   // 7 déc. 2026 : sur l'ordinateur, selon OUVERTURE_BUREAU (prototype.html)
  } catch (e) {
    S.sheet = { t: 'error', title: 'N’enregistrez rien ici', text: 'La mémoire de l’appli ne s’ouvre pas : rien ne serait gardé. Fermez l’appli et rouvrez-la. Si le message revient, n’utilisez pas ce navigateur (la navigation privée empêche aussi de garder les interviews).' };
  }
  draw();
  // Après l'affichage : effacement des supprimées dont les 30 minutes sont passées (appli fermée entre-temps). Sans risque : seules les
  // interviews marquées supprimées sont effacées, la marque n'est retirée qu'après l'effacement réussi (Corbeille.purge), et un seul
  // effacement à la fois (Corbeille.working).
  setTimeout(Corbeille.tick, 0);
})();

// ---------- 8 déc. 2026, soir (demande : « je veux que ça s'appelle un logiciel partout sur Mac ») ----------
// Sur l'ordinateur, chaque texte affiché qui dit « l’appli » dit « le logiciel », accordé (ouvert, chargé, rouvrez-le…). L'iPhone garde « appli ».
// Jamais dans ce que la personne a écrit ou dit : texte des interviews, titres, résumés, champs de saisie.
const LOGICIEL = [
  ['L’appli est déjà ouverte ailleurs', 'Le logiciel est déjà ouvert ailleurs'],
  ['Elle ne marche que dans un onglet à la fois', 'Il ne marche que dans un onglet à la fois'],
  ['L’appli n’est pas chargée en entier', 'Le logiciel n’est pas chargé en entier'],
  ['Fermez l’appli, rouvrez-la', 'Fermez le logiciel, rouvrez-le'],
  ['Fermez l’appli et rouvrez-la', 'Fermez le logiciel et rouvrez-le'],
  ['Quittez l’appli (Cmd + Q), rouvrez-la', 'Quittez le logiciel (Cmd + Q), rouvrez-le'],
  ['l’appli a été fermée', 'le logiciel a été fermé'],
  ['l’appli est ouverte', 'le logiciel est ouvert'], ['une autre appli. Fermez-la', 'un autre logiciel. Fermez-le'],
  ['Dans l’application', 'Dans le logiciel'],
  ['cette appli', 'ce logiciel'],
  ['de l’appli', 'du logiciel'], ['à l’appli', 'au logiciel'],
  ['L’appli', 'Le logiciel'], ['l’appli', 'le logiciel']
];
const enLogiciel = t => { for (const [a, b] of LOGICIEL) if (t.includes(a)) t = t.split(a).join(b); return t; };
const PERSO = '#read,.seg,.story,.headcard,.resume,.bkrow b,textarea,input,[contenteditable],script,style';
const logicielDans = root => {
  if (PHONE || !root) return;
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, { acceptNode: n => /appli/.test(n.nodeValue) && !(n.parentElement && n.parentElement.closest(PERSO)) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT });
  const L = []; while (w.nextNode()) L.push(w.currentNode);
  for (const n of L) { const v = enLogiciel(n.nodeValue); if (v !== n.nodeValue) n.nodeValue = v; }
};
if (!PHONE && typeof MutationObserver === 'function') {
  const go = () => { logicielDans(document.body); new MutationObserver(ms => { for (const m of ms) { if (m.type === 'characterData') logicielDans(m.target.parentElement); else m.addedNodes.forEach(x => logicielDans(x.nodeType === 3 ? x.parentElement : x)); } }).observe(document.body, { childList: true, subtree: true, characterData: true }); };
  if (document.body) go(); else addEventListener('DOMContentLoaded', go);
}

// ---------- 10 déc. 2026 (demande, maquette B de maquettes/qui-parle-propositions.html) : « Qui parle ? », puis l'affichage presse ----------
// Interview transcrite, pas encore validée (rec.quiOk) : sous le lecteur, une carte pour nommer chaque voix et choisir le journaliste.
// rec.journaliste : l'indice de la voix du journaliste dans rec.names ; -1 = « Personne » ; undefined = pas encore choisi.
// Après « Valider » (rec.quiOk), en lecture : la carte disparaît et le texte passe en affichage presse (maquettes/affichage-presse-4.html) :
// questions du journaliste en gras sans nom ; chaque réponse précédée du nom, en couleur de sa voix, suivi de « : » (demande du 10 déc. : plus de « — »). « Modifier » ramène la carte.
const QP_COL = ['#5b4fd6', '#c4513c', '#2f8a4c', '#a86e08', '#2f78b7', '#a8458f'];   // les couleurs des voix (COL), en plus foncé pour le texte
const QP_VIDE = n => !n || !n.trim() || /^(Interlocuteur( \d+)?|Voix \d+)$/.test(n.trim());
// Les voix présentes dans le texte (passages visibles), dans l'ordre d'apparition, avec leur premier passage.
const qpVoix = () => { const L = []; S.segs.forEach((g, i) => { if (!g.hors && !L.some(v => v.s === g.s)) L.push({ s: g.s, i, g }); }); return L; };
const qpPhrase = x => { const t = majuscule((x || '').trim()), m = t.match(/^.{12,}?[.?!…](?=\s|$)/); const p = m ? m[0] : t; return p.length > 110 ? p.slice(0, 107).trimEnd() + '…' : p; };
const qpRec = () => { const rec = current(); return rec && S.segs === rec.segs && rec.segs.some(g => !g.hors) ? rec : null; };
Reel.quiVoit = () => { const rec = qpRec(); return !!rec && !Reel.choisit(rec) && !(Reel.job && Reel.job.id === rec.id) && !rec.quiOk; };
Reel.presse = () => { const rec = qpRec(); return !!rec && !!rec.quiOk && rec.journaliste !== undefined; };
// Ce qui manque encore : la phrase rouge (vide si tout est prêt). « noms » : les noms tels qu'ils sont tapés.
const qpManque = (rec, noms) => {
  const V = qpVoix(), sans = V.filter(v => QP_VIDE(noms[v.s])).length, m = [];
  if (sans) m.push(sans === 1 ? 'un nom' : `${sans} noms`);
  if (rec.journaliste === undefined) m.push('le journaliste');
  return m.length ? 'Il manque ' + m.join(' et ') + '.' : '';
};
const qpNoms = () => { const N = [...S.names]; document.querySelectorAll('.qp input[data-v]').forEach(f => { N[+f.dataset.v] = f.value.trim() || N[+f.dataset.v]; }); return N; };
Reel.quiCarte = () => {
  if (!Reel.quiVoit()) return '';
  const rec = qpRec(), j = rec.journaliste, manque = qpManque(rec, S.names);
  return `<div class="qp" role="group" aria-label="Qui parle ?"><h4>Qui parle ?</h4>${qpVoix().map(v => `<div class="qpv"><div class="qpl"><button class="qppl" ${typeof v.g.start === 'number' ? `data-act="loinEcoute" data-i="${v.i}"` : 'disabled'} style="background:${COL[v.s % COL.length]}" aria-label="Écouter la première phrase de cette voix">▶</button><input data-v="${v.s}" value="${QP_VIDE(S.names[v.s]) ? '' : esc(S.names[v.s])}" placeholder="${esc(S.names[v.s] || 'Nom…')}" aria-label="Nom de cette voix" autocomplete="off" enterkeyhint="done" maxlength="60"><button class="qpj${j === v.s ? ' on' : ''}" data-act="qpJ" data-v="${v.s}" aria-pressed="${j === v.s}">Journaliste</button></div><p class="qpx">${esc(qpPhrase(v.g.x))}</p></div>`).join('')}<div class="qpb"><button class="qpj${j === -1 ? ' on' : ''}" data-act="qpJ" data-v="-1" aria-pressed="${j === -1}">Personne n’est journaliste</button><button class="qpok" data-act="qpOk" ${manque ? 'disabled' : ''}>Valider</button></div><p class="qpm" role="status">${manque}</p></div>`;
};
// L'affichage presse : passages consécutifs de la même voix réunis ; les chapitres restent des titres.
Reel.presseHtml = q => {
  const rec = qpRec(), j = rec.journaliste, mk = typeof marked === 'function' ? x => marked(x, q) : esc;
  const nomJ = j >= 0 ? S.names[j] : '';
  const ligne = `<p class="pjl">Journaliste : ${j >= 0 ? esc(nomJ) : 'personne'} · <button data-act="modif">Changer</button></p>`;
  let h = '', bloc = null, premier = true;   // la ligne du journaliste vient sous la première ligne des chapitres (elle porte « Modifier »)
  const ferme = () => { if (!bloc) return; h += bloc.s === j ? `<p class="pq">${bloc.x.join(' ')}</p>` : `<p class="pr"><b style="color:${QP_COL[bloc.s % QP_COL.length]}">${esc(S.names[bloc.s] || '')} :</b> ${bloc.x.join(' ')}</p>`; bloc = null; };
  S.segs.forEach((g, i) => {
    if (g.hors) return;
    if (g.ch) { ferme(); h += `<div class="chap" data-ch="${esc(g.ch)}">${esc(g.ch)} · ${esc(g.t)}</div>`; }
    else if (premier) h += '<div class="chap" aria-hidden="true"></div>';
    if (premier) { h += ligne; premier = false; }
    if (bloc && bloc.s !== g.s) ferme();
    if (!bloc) bloc = { s: g.s, x: [] };
    bloc.x.push(mk(ouvreParole(S.segs, i) ? majuscule(g.x) : g.x) + (g.fr ? ` <span class="tr">${mk(g.fr)}</span>` : ''));
  });
  ferme();
  return `<div class="presse">${h}</div><p class="small mut center">Fin de l’interview</p>`;
};
// Les noms tapés valent partout dès que le champ est quitté (comme « Renommer cet interlocuteur »).
const qpGarde = () => {
  let change = false;
  document.querySelectorAll('.qp input[data-v]').forEach(f => { const k = +f.dataset.v, v = f.value.trim(); if (v && v !== S.names[k]) { if (!change && typeof memo === 'function') memo(); S.names[k] = v; change = true; } });
  return change;
};
document.addEventListener('input', e => { if (!e.target.closest || !e.target.closest('.qp')) return; const rec = qpRec(); if (!rec) return;
  const m = qpManque(rec, qpNoms()), b = document.querySelector('.qp .qpok'), t = document.querySelector('.qp .qpm');
  if (b) b.disabled = !!m; if (t) t.textContent = m; });
document.addEventListener('change', e => { if (!e.target.closest || !e.target.closest('.qp') || !e.target.dataset.v) return; if (qpGarde()) Reel.sync().catch(fail); });
document.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing && e.target.closest && e.target.closest('.qp input')) { e.preventDefault(); e.target.blur(); } });
for (const t of ['pointerdown', 'mousedown']) document.addEventListener(t, e => { if (e.target.closest && e.target.closest('.qp button') && document.activeElement && document.activeElement.closest && document.activeElement.closest('.qp')) e.preventDefault(); });   // le champ reste ouvert jusqu'au geste
{ const avant = Reel.action;
  Reel.action = (a, el, i) => {
    if (a !== 'qpJ' && a !== 'qpOk') return avant(a, el, i);
    if (Onglet.attend || Reel.busy) return true;
    const rec = qpRec(); if (!rec) return true;
    qpGarde();
    if (a === 'qpJ') rec.journaliste = +el.dataset.v;
    else { if (qpManque(rec, S.names)) { draw(); return true; } rec.quiOk = true; }
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    Reel.sync().then(() => draw()).catch(fail);
    return true;
  };
}
