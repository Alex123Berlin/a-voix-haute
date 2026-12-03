'use strict';
// ÉCRANS : relie le moteur au prototype. Les interviews réelles ont une propriété « rec » ; les autres sont des exemples.

const PHONE = typeof matchMedia === 'function' && matchMedia('(max-width: 500px)').matches;
const MODELS = {
  // [identifiant, nom, description : 3 lignes au plus sur un téléphone, la même partout]
  voice: [
    ['groq', 'Via Groq (service tiers)', '⚡ Gratuit et très rapide : une heure en moins d’une minute. Ne reconnaît pas les voix. Le son est envoyé à Groq (États-Unis).'],
    ['scribe', 'Via ElevenLabs (service tiers)', '🎯 Le plus précis, et il reconnaît les voix. 4 h 30 gratuites par mois. Le son est envoyé à ElevenLabs (États-Unis), qui peut s’en servir.'],
    ...(PHONE
      ? [['computer', 'Via mon ordinateur (confidentiel)', '🔒 Vous envoyez le son à votre ordinateur, qui le transcrit lui-même avec le modèle Whisper (d’OpenAI), téléchargé une seule fois en local.']]
      : [['local', 'Via cet ordinateur (confidentiel)', '🔒 Votre ordinateur transcrit lui-même avec le modèle Whisper (d’OpenAI), téléchargé une seule fois en local. Rien n’est envoyé.']])],
  text: [
    ['onnx-community/Qwen2.5-0.5B-Instruct', 'Léger', 'Qwen 2.5 0,5B · environ 510 Mo · réponses simples, erreurs fréquentes'],
    ['onnx-community/Qwen2.5-1.5B-Instruct', 'Plus capable', 'Qwen 2.5 1,5B · environ 1,6 Go · très lent, peut échouer']]
};
const TASKS = {
  resume: ['Résumé', 'Résume cet extrait d’interview en 5 points au maximum.'],
  titre: ['Proposer un titre', 'Propose un seul titre de moins de 12 mots pour cette interview. Réponds seulement par le titre.'],
  citations: ['Citations marquantes', 'Recopie mot pour mot 3 phrases marquantes de cet extrait, une par ligne, entre guillemets.'],
  question: ['Poser une question', '']
};

const Reel = window.Reel = { job: null, warn: '', question: '', examples: true, settings: { demo: true, places: true, voice: 'groq', text: 'onnx-community/Qwen2.5-0.5B-Instruct' } };
try { Object.assign(Reel.settings, JSON.parse(localStorage.getItem('a-voix-haute') || '{}')); } catch (e) {}
// 2 déc. 2026 : la transcription en ligne (Groq) devient le choix par défaut, une fois, y compris pour un réglage déjà enregistré.
if (!(Reel.settings.v >= 2) || !MODELS.voice.some(m => m[0] === Reel.settings.voice)) Reel.settings.voice = 'groq';
// Les interviews de démonstration et la photo du lieu (Wikipédia) restent toujours actives : leurs interrupteurs ont été
// retirés des Réglages à la demande du propriétaire, qui veut garder les deux (2 déc. 2026).
Reel.settings.demo = true; Reel.settings.places = true; Reel.settings.v = 4;
// La clé Groq est saisie dans Réglages et ne quitte cet appareil que pour appeler Groq. Elle n'est jamais dans le code.
// Les deux services en ligne. Chaque clé est saisie dans Réglages, gardée sur cet appareil, jamais dans le code.
const ONLINE = {
  groq: { name: 'Groq', store: 'a-voix-haute.groq', url: 'https://api.groq.com/openai/v1/audio/transcriptions', max: 24 * 1024 * 1024,
    hint: 'gsk_…',
    info: 'Rapide et gratuit : une heure d’interview est transcrite en moins d’une minute, avec un très bon texte. Par rapport à ElevenLabs : Groq ne reconnaît pas les voix (l’application les propose, à vérifier) et il est un peu moins précis ; en échange, son offre gratuite est large.<br><br><b>Vos données.</b> Elles sont envoyées à un service tiers. Le contrat de Groq lui interdit d’entraîner une IA avec. Le son n’est pas conservé, sauf en cas de panne ou d’abus suspecté (30 jours au plus). L’étape « Zero Data Retention » des instructions supprime aussi cette exception.',
    steps: ['Ouvrez console.groq.com et créez un compte gratuit.', 'Dans le menu, touchez « API Keys », puis « Create API Key ».', 'Copiez la clé affichée : elle commence par « gsk_ » et n’est montrée qu’une fois.', 'Collez-la ci-dessous, puis touchez « Enregistrer la clé ».', 'Touchez « Tester la clé », mode Avion désactivé.', 'Conseillé : sur console.groq.com, dans « Settings », ouvrez « Data Controls » et activez « Zero Data Retention » : Groq ne garde alors plus rien du son ni du texte.'],
    auth: key => ({ Authorization: `Bearer ${key}` }), check: 'https://api.groq.com/openai/v1/models' },
  scribe: { name: 'ElevenLabs', store: 'a-voix-haute.eleven', url: 'https://api.elevenlabs.io/v1/speech-to-text', max: 0,
    hint: 'sk_…',
    info: 'Le plus précis, et il reconnaît les voix en les écoutant. Par rapport à Groq : il est un peu plus lent (environ une minute par heure d’interview), 4 h 30 de transcription par mois sont gratuites, pour un usage non professionnel ; au-delà, il est payant.<br><br><b>Vos données.</b> Elles sont envoyées à un service tiers, qui les conserve et peut s’en servir pour entraîner ses modèles. Vous pouvez refuser l’entraînement (dernière étape des instructions) ; la non-conservation est réservée à leur offre Entreprise.',
    steps: ['Ouvrez elevenlabs.io et créez un compte.', 'Ouvrez votre profil, puis « API Keys » et « Create API Key ». Si des permissions sont demandées, autorisez « Speech to Text ».', 'Copiez la clé affichée : elle commence par « sk_ » et n’est montrée qu’une fois.', 'Collez-la ci-dessous, puis touchez « Enregistrer la clé ».', 'Touchez « Tester la clé », mode Avion désactivé.', 'Dans votre compte ElevenLabs, ouvrez « Data use » et désactivez l’entraînement sur vos données.'],
    auth: key => ({ 'xi-api-key': key }), check: 'https://api.elevenlabs.io/v1/user' }
};
const keyOf = svc => { try { return (localStorage.getItem(ONLINE[svc].store) || '').trim(); } catch (e) { return ''; } };
const groqKey = () => keyOf('groq');
// Où transcrire CETTE interview : le choix fait sur sa page, sinon celui des Réglages.
const whereFor = rec => MODELS.voice.some(m => m[0] === rec.where) ? rec.where : Reel.settings.voice;
const LOCAL_MODEL = PHONE ? 'Xenova/whisper-tiny' : 'Xenova/whisper-small';
const voiceFor = rec => ONLINE[whereFor(rec)] ? whereFor(rec) : LOCAL_MODEL;
const remember = () => { try { localStorage.setItem('a-voix-haute', JSON.stringify(Reel.settings)); } catch (e) {} };

const current = () => DATA[S.cur] && DATA[S.cur].rec;
const short = ms => ms < 60000 ? `${Math.round(ms / 1000)} s` : `${Math.round(ms / 60000)} min`;
const mmss = s => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const modelName = (kind, id) => (MODELS[kind].find(m => m[0] === id) || MODELS[kind][1]);
const trashButton = `<button class="round" data-act="discard" aria-label="Supprimer l’enregistrement" style="color:var(--rec)">${ic.trash}</button>`;
// Trace du dernier calcul : si la page a été fermée par le téléphone en plein calcul, on le dit à la réouverture.
const TRACE = 'avh.calcul';
const trace = step => { try { step ? localStorage.setItem(TRACE, step) : localStorage.removeItem(TRACE); } catch (e) { /* sans mémoire */ } };
let crashed = ''; try { crashed = localStorage.getItem(TRACE) || ''; localStorage.removeItem(TRACE); } catch (e) { /* sans mémoire */ }
const crashNote = () => crashed ? `<div class="warn" role="alert" onclick="crashed='';this.remove()">La dernière fois, l’application s’est arrêtée pendant : « ${esc(crashed)} ». Le téléphone a sans doute manqué de mémoire. Dans Réglages, essayez la qualité « Très rapide ». Touchez ce message pour le fermer.</div>` : '';
const message = () => (Reel.warn ? `<div class="warn" role="alert">${esc(Reel.warn)}</div>` : '');

// Démonstrations gardées : une longue avec chapitres, une en anglais à relire, deux courtes.
for (let i = DATA.length - 1; i >= 0; i--) if (![0, 1, 3, 4, 6, 9, 10, 13].includes(i)) { DATA.splice(i, 1); talks.splice(i, 1); }
// Une démonstration de novembre est déplacée en septembre, à sa place dans l’ordre des dates.
{ const from = DATA.findIndex(d => d[0] === 'Aïcha Benali'), row = DATA.splice(from, 1)[0], talk = talks.splice(from, 1)[0];
  row[3] = '12 sept.'; row[5] = 'Septembre 2026';
  const to = DATA.findIndex(d => d[5] === 'Septembre 2026');
  DATA.splice(to, 0, row); talks.splice(to, 0, talk); }
for (const d of DATA) d[3] = d[3].startsWith('Auj') ? '30 nov. 2026' : d[3] === 'Hier' ? '29 nov. 2026' : d[3] + ' 2026';

// ---------- Lien entre une interview enregistrée et la liste affichée ----------
// Dernier état écrit sur l’appareil, pour repérer les corrections.
const written = new WeakMap(), state = rec => JSON.stringify([rec.meta, rec.names, rec.photo, rec.segs]);
function row(rec) {
  written.set(rec, state(rec));
  const date = new Date(rec.id);
  const month = date.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
  const named = (rec.names || []).filter(n => n && !/^(Interlocuteur( \d+)?|Vous|Voix \d+)$/.test(n));
  const d = [named.length ? named.join(' · ') : 'À préciser : interlocuteur', rec.meta[1], rec.meta[2],
    date.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' }),
    short(rec.ms), month[0].toUpperCase() + month.slice(1),
    rec.segs.length ? (rec.ready ? 'prête' : 'à relire') : 'à transcrire', rec.lang === 'english' ? 'EN' : 'FR', rec.fav ? 1 : 0, rec.photo || pickPhoto(rec.meta[1], rec.meta[2], rec.segs, rec.id, rec.placeImg && rec.placeImg.place === norm(rec.meta[2].trim()) ? rec.placeImg.src : '')];
  d.rec = rec;
  d.custom = !!rec.photo;
  return d;
}
function refreshRow(rec) {
  const i = DATA.findIndex(d => d.rec && d.rec.id === rec.id);
  if (i < 0) return;
  DATA[i] = row(rec);
  talks[i] = rec.segs;
}
// Après chaque geste sur l'interview affichée, les corrections sont écrites sur l'appareil.
// « quiet » : sans redessiner, pour ne pas effacer ce qui est en cours de saisie dans la fiche.
Reel.sync = async quiet => {
  const d = DATA[S.cur], rec = d && d.rec;
  if (!rec || !['text', 'word', 'process'].includes(S.screen)) return;
  if (d.custom) rec.photo = d[9];
  rec.meta = [d[0], d[1], d[2]];
  rec.names = [...S.names];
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
    rec.placeImg = { place: key, src: data, page: (page.content_urls && page.content_urls.desktop && page.content_urls.desktop.page) || '' };
  } catch (e) { /* hors ligne ou lieu inconnu : le dessin par défaut reste */ }
  await Base.save(rec);
  refreshRow(rec);
  if (!S.sheet) draw();
}
Reel.photoCredit = () => { const rec = current(), p = rec && rec.placeImg; return p && p.src && p.page && DATA[S.cur][9] === p.src ? ` Photo du lieu : <a class="textlink" href="${esc(p.page)}" target="_blank" rel="noopener">Wikipédia</a> (licence libre, auteur indiqué sur la page).` : ''; };

// ---------- Enregistrement ----------
// Un seul démarrage à la fois : un second appel (bouton « Reprendre » pendant la reprise automatique) attend le premier,
// sinon deux enregistreurs tourneraient et un micro resterait ouvert. « quiet » : essai automatique, sans fiche d'erreur.
// Rend « vrai » si l'enregistrement tourne.
let starting = null;
function record(interview, agreed, quiet) {
  if (Micro.r && !Micro.r.closed) { S.screen = 'record'; draw(); return Promise.resolve(true); }
  if (!starting) { const mine = starting = begin(interview, agreed, quiet).finally(() => { if (starting === mine) starting = null; }); }
  return starting;
}
const micError = e => {
  const place = e && e.name === 'QuotaExceededError', micro = e && e.mic;
  return place ? ['Plus assez de place', 'Il n’y a plus assez de place sur l’iPhone pour enregistrer. Vérifiez vos fichiers de sauvegarde, supprimez les interviews les plus anciennes, puis réessayez. Rien de ce qui est déjà enregistré n’est perdu.']
    : micro ? ['Micro indisponible', e.name === 'NotAllowedError' ? (PHONE ? 'L’iPhone refuse le micro à cette page. Autorisez-le dans Réglages de l’iPhone > Apps > Safari > Micro, puis rouvrez l’appli.' : 'Le navigateur refuse le micro à cette page. Autorisez-le (icône à gauche de l’adresse), puis réessayez.') : 'Le micro ne répond pas. Il est peut-être pris par un appel ou une autre appli. Fermez-la, puis réessayez.']
    : ['Enregistrement impossible', 'La mémoire de l’appli ne répond pas : rien ne serait gardé. Fermez l’appli, rouvrez-la, puis réessayez. Ce qui est déjà enregistré est gardé.'];
};
async function begin(interview, agreed, quiet) {
  stopJob(); Lecteur.stop(); Alerte.ready();
  const fresh = !interview, from = S.screen;
  if (fresh) {
    const id = Date.now(), day = new Date(id);
    interview = { id, meta: ['À préciser : interlocuteur', `Interview du ${day.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })} à ${day.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}`, 'À préciser : lieu'],
      names: ['Interlocuteur 1', 'Interlocuteur 2', 'Interlocuteur 3'], parts: [], ms: 0, segs: [], marks: [], lang: 'french', ai: {}, done: false };
    // Pendant que l'iPhone ouvre le micro (ou demande l'autorisation), l'écran dit que rien n'est encore enregistré.
    Object.assign(S, { screen: 'record', ready: true, live: false, stopped: false, paused: false, sec: 0, marks: 0, agreed });
  }
  if (!quiet) { S.sheet = null; Reel.warn = ''; draw(); }
  try {
    await Micro.start(interview);
  } catch (e) {
    if (e && e.name === 'Abandon') return false;
    if (fresh) { await Base.erase(interview.id).catch(() => {}); Object.assign(S, { ready: false, screen: from }); }
    if (!quiet) { const [title, text] = micError(e); S.sheet = { t: 'error', title, text }; draw(); }
    return false;
  }
  Object.assign(S, { screen: 'record', ready: false, live: true, stopped: false, paused: false, sec: interview.ms / 1000, marks: interview.marks.length, agreed });
  if (!quiet) { S.sheet = null; Reel.warn = ''; }
  draw();
  return true;
}
// Coupure : l'appli essaie de repartir seule, plusieurs fois, de plus en plus espacées. Si le premier essai échoue, elle
// sonne : le téléphone est souvent posé sur la table, personne ne regarde l'écran.
// Une coupure dans les 5 secondes qui suivent un démarrage compte comme un essai manqué (sinon : coupures en rafale).
const RETRY = [100, 1500, 4000, 8000, 15000];
let tries = 0, again = 0, wave = 0;   // « wave » : un arrêt voulu annule aussi l'essai déjà parti
const stopRetry = () => { clearTimeout(again); again = 0; tries = 0; wave++; };
Micro.onLock = () => { if (S.live && S.screen === 'record' && !S.sheet) draw(); };
Micro.onInterrupt = text => {
  const r = Micro.r, full = r.full, mine = ++wave, held = S.paused;
  if (Date.now() - r.begun >= 5000) tries = 0;
  Object.assign(S, { stopped: true, ready: false, screen: 'record', sheet: null });
  const giveUp = () => { Reel.warn = text + (full ? ' Libérez de la place (supprimez une interview dont vous avez vérifié le fichier de sauvegarde), puis touchez « Reprendre ».' : ' L’enregistrement ne repart pas seul : touchez « Reprendre ».'); Alerte.ring(); draw(); };
  if (full) return giveUp();
  // En pause, l'appli ne rallume jamais le micro d'elle-même.
  if (held) { S.paused = false; Reel.warn = text + ' Vous étiez en pause : touchez « Reprendre » pour continuer.'; return draw(); }
  const plan = () => {
    if (tries >= RETRY.length) return giveUp();
    Reel.warn = text + ' Reprise automatique en cours…'; draw();
    clearTimeout(again); again = setTimeout(attempt, RETRY[tries++]);
  };
  const attempt = async () => {
    if (mine !== wave || Micro.r !== r || !S.stopped) return;
    if (document.visibilityState === 'hidden') { Alerte.ring(); return void document.addEventListener('visibilitychange', attempt, { once: true }); }
    const ok = await record(r.interview, S.agreed, true);
    if (ok) { if (Micro.r && !Micro.r.closed && Micro.r !== r) { Reel.warn = text + ' L’enregistrement est reparti tout seul : il peut manquer quelques secondes.'; draw(); } return; }
    if (mine !== wave || Micro.r !== r || !S.stopped) return;
    Alerte.ring(); plan();
  };
  if (tries) Alerte.ring();
  plan();
};

async function finish() {
  stopRetry(); Micro.cancel(); starting = null;
  const r = Micro.r;
  if (!r) { Object.assign(S, { live: false, stopped: false, screen: 'home' }); return draw(); }
  const rec = r.interview;
  try {
    await Micro.close();
    await Micro.flush();
    rec.done = true;
    await Base.save(rec);
  } catch (e) {
    // La fin n'a pas pu être écrite : l'écran le dit, et « Terminer » peut être touché de nouveau.
    rec.done = false;
    Object.assign(S, { stopped: true, screen: 'record', sheet: null });
    Reel.warn = e && e.name === 'QuotaExceededError' ? 'Le micro est arrêté, mais il n’y a plus assez de place pour écrire la fin. Ce qui était déjà écrit est gardé. Libérez de la place, puis touchez « Terminer ».' : 'Le micro est arrêté, mais la fin n’a pas pu être écrite. Ce qui était déjà écrit est gardé. Touchez « Terminer » pour réessayer, sans fermer l’appli.';
    return draw();
  }
  Micro.r = null;
  let i = DATA.findIndex(d => d.rec && d.rec.id === rec.id);
  if (i < 0) { DATA.unshift(row(rec)); talks.unshift(rec.segs); i = 0; } else refreshRow(rec);
  Object.assign(S, { cur: i, segs: talks[i], names: [...rec.names], live: false, stopped: false, screen: 'process', sheet: { t: 'meta' } });
  Reel.warn = '';
  draw();
}
async function remove(id) {
  if (Reel.job && Reel.job.id === id) stopJob();
  Lecteur.stop();
  Micro.lost = Micro.lost.filter(l => l.interview.id !== id);
  await Base.erase(id);
  const i = DATA.findIndex(d => d.rec && d.rec.id === id);
  if (i >= 0) { DATA.splice(i, 1); talks.splice(i, 1); }
  Object.assign(S, { cur: 0, segs: talks[0] || [], del: null, sheet: null, screen: 'home' });
  draw();
}

// ---------- Intelligence artificielle ----------
function stopJob(note) {
  trace('');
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
  stopJob(); Reel.warn = ''; crashed = '';
  // Ouverte comme un simple fichier, la page n’a pas le droit de lancer le moteur de calcul (« The operation is insecure »).
  if (location.protocol === 'file:') { Reel.warn = 'La transcription et l’analyse ne marchent pas quand la page est ouverte comme un simple fichier. Fermez-la, puis double-cliquez sur « Ouvrir le prototype.command ».'; return draw(); }
  let worker;
  try { worker = Reel.worker || (Reel.worker = new Worker('moteur/ia.worker.js', { type: 'module' })); }
  catch (e) { Reel.warn = 'Le moteur de calcul n’a pas pu démarrer : ' + e.message; return draw(); }
  const job = Reel.job = { kind, id: rec.id, task: payload.task, worker, step: 'Préparation…', start: Date.now(), text: '' };
  job.timer = setInterval(showStep, 1000);
  if (navigator.wakeLock) navigator.wakeLock.request('screen').then(l => { if (Reel.job === job) job.lock = l; else l.release().catch(() => {}); }).catch(() => {});
  let queue = Promise.resolve();
  const redraw = () => { if (!S.sheet) draw(); };
  worker.onmessage = ({ data }) => {
    queue = queue.then(async () => {
      if (Reel.job !== job) return;
      if (data.step) { job.step = data.step; trace(`${kind === 'transcribe' ? 'Transcription' : kind === 'translate' ? 'Traduction' : 'Analyse'} — ${data.step}`); showStep(); }
      if (data.computing) job.computing = job.computing || Date.now();
      if (data.block) { job.total = data.total; job.first = job.first || data.block; job.blockAt = job.blockAt || Date.now(); job.block = data.block; }
      if (data.error) { stopJob('Le calcul a échoué : ' + data.error); return redraw(); }
      if (data.done) {
        const now = Date.now(), load = job.computing ? job.computing - job.start : 0;
        await end();
        job.keep = true; stopJob();
        const timing = Reel.timing = { id: rec.id, kind, text: `Dernier calcul : ${mmss((now - job.start) / 1000)}, dont ${mmss(load / 1000)} de préparation du modèle.` };
        rec.timing = timing.text; await Base.save(rec).catch(() => {});
        return redraw();
      }
      await receive(data, job);
    }).catch(e => { stopJob('Une erreur est survenue : ' + e.message); redraw(); });
  };
  worker.onerror = e => { stopJob('Le moteur n’a pas démarré. ' + (e.message || '')); redraw(); };
  trace(`${kind} — démarrage du moteur`);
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
// Aucun des moteurs ne dit qui parle. Proposition simple, À VÉRIFIER : un passage qui se termine par une question est
// attribué à la première voix (celle qui interroge), les autres à la deuxième. La page le dit sous la transcription.
function guessVoices(segs, combien) { for (const g of segs) g.s = combien === 1 ? 0 : /\?[\s»"”']*$/.test(g.x) ? 0 : 1; }
const enoughNames = rec => { while (rec.names.length < (rec.combien || 0)) rec.names.push(`Interlocuteur ${rec.names.length + 1}`); };
// Ce que l'on sait déjà de l'interview (sujet, lieu, noms des voix) aide Whisper à bien écrire les noms propres.
// Rien d'autre n'est ajouté ; sans information, aucune consigne n'est envoyée.
function groqHint(rec) {
  const known = v => v && !/^(À préciser|Interview du |Enregistrement importé)/.test(v) && !/^interview-\d{4}/i.test(v);
  const names = (rec.names || []).filter(n => n && !/^(Interlocuteur( \d+)?|Vous|Voix \d+)$/.test(n));
  const bits = [known(rec.meta[1]) ? rec.meta[1] : '', known(rec.meta[2]) ? rec.meta[2] : '', names.join(', ')].filter(Boolean);
  return bits.length ? `${bits.join('. ')}.`.slice(0, 600) : '';
}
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
async function transcribeOnline(rec, svc) {
  stopJob(); Reel.warn = '';
  const S0 = ONLINE[svc], key = keyOf(svc);
  if (!key) { Reel.warn = `Pour transcrire via ${S0.name}, ajoutez votre clé ${S0.name} dans Réglages. Sinon, choisissez un autre choix.`; return draw(); }
  if (!rec.parts.length) { Reel.warn = 'Aucun son à transcrire.'; return draw(); }
  const same = rec.partial && rec.partial.v === 2 && rec.partial.model === svc && rec.partial.lang === rec.lang;
  if (!same) rec.partial = { v: 2, model: svc, lang: rec.lang, part: 0, done: 0, segs: [] };
  const P = rec.partial, found = P.segs, n = rec.parts.length;
  const offset = k => rec.parts.slice(0, k).reduce((sum, p) => sum + (p.ms || 0), 0) / 1000;
  let detected = '';
  const job = Reel.job = { kind: 'transcribe', id: rec.id, step: `Envoi à ${S0.name}…`, start: Date.now(), text: '', abort: new AbortController(), online: S0.name };
  job.timer = setInterval(showStep, 1000);
  draw();
  try {
    for (let k = P.part; k < n; k++) {
      const blob = await Base.audio(rec, k);
      if (Reel.job !== job) return;
      if (blob) {
        if (S0.max && blob.size > S0.max) throw new Error(`la partie ${k + 1} pèse ${Math.round(blob.size / 1e6)} Mo et ${S0.name} n’accepte que 25 Mo par envoi. Les nouveaux enregistrements sont découpés tout seuls ; pour celui-ci, choisissez un autre choix.`);
        job.step = `Envoi à ${S0.name}${n > 1 ? ` : partie ${k + 1} sur ${n}` : ''}`; showStep();
        const type = (rec.parts[k].type || blob.type || 'audio/mp4').split(';')[0];
        const ext = type.includes('webm') ? 'webm' : type.includes('wav') ? 'wav' : type.includes('mpeg') ? 'mp3' : type.includes('ogg') ? 'ogg' : 'm4a';
        const file = new File([blob], `partie-${k + 1}.${ext}`, { type });
        const send = async extra => {
          const form = new FormData();
          form.append('file', file);
          for (const [name, value] of extra) form.append(name, value);
          return fetch(S0.url, { method: 'POST', headers: S0.auth(key), body: form, signal: job.abort.signal });
        };
        let r;
        if (svc === 'groq') {
          const hint = groqHint(rec);
          // L'heure de chaque mot est demandée : elle sert à garder les heures justes quand une phrase change de passage.
          r = await send([['model', 'whisper-large-v3'], ['response_format', 'verbose_json'], ['temperature', '0'],
            ['timestamp_granularities[]', 'word'], ['timestamp_granularities[]', 'segment'], ...(hint ? [['prompt', hint]] : [])]);
        } else {
          // Le modèle le plus récent d'abord ; s'il est refusé (422), le précédent, cité en exemple dans leur documentation.
          const fields = model => [['model_id', model], ['diarize', 'true'], ['tag_audio_events', 'false'], ['timestamps_granularity', 'word'], ...(rec.combien ? [['num_speakers', String(rec.combien)]] : [])];
          r = await send(fields('scribe_v3'));
          if (r.status === 422 || r.status === 400) r = await send(fields('scribe_v2'));
        }
        if (!r.ok) {
          let detail = '';
          try { const j = await r.json(), d = j.detail; detail = (j.error && j.error.message) || (Array.isArray(d) ? (d[0] && d[0].msg) : d && (d.message || (typeof d === 'string' ? d : ''))) || ''; } catch (e) { /* réponse sans détail */ }
          throw new Error(r.status === 401 || r.status === 403 ? `${S0.name} refuse la clé : vérifiez-la dans Réglages. ${detail}`.trim()
            : r.status === 429 ? `la limite de ${S0.name} est atteinte. Réessayez plus tard : la transcription reprendra à la partie ${k + 1}.`
            : r.status === 413 ? `la partie ${k + 1} est trop lourde pour ${S0.name}.`
            : `${S0.name} a répondu ${r.status}. ${detail}`.trim());
        }
        const data = await r.json();
        // langue reconnue par le service (sert à l'étiquette FR / EN et à proposer la traduction)
        const heard = String(data.language || data.language_code || '').toLowerCase();
        if (heard) detected = /^en/.test(heard) ? 'english' : 'french';
        if (svc === 'groq') {
          const segs = data.segments && data.segments.length ? data.segments : data.text ? [{ start: 0, text: data.text }] : [];
          const words = Array.isArray(data.words) ? data.words : [];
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
      }
      P.part = k + 1; P.done = 0;
      await Base.save(rec);
    }
    if (Reel.job !== job) return;
    const took = (Date.now() - job.start) / 1000;
    delete rec.partial;
    stopJob();
    rec.timing = `Dernier calcul : ${mmss(took)}, en ligne (${S0.name}).`;
    if (detected) rec.lang = detected;
    if (!found.length) { Reel.warn = 'Aucune parole reconnue.'; await Base.save(rec); return draw(); }
    // Groq ne dit pas qui parle : proposition d'après les questions. ElevenLabs le dit : ses voix sont gardées.
    if (rec.combien === 1) { guessVoices(found, 1); rec.guessed = false; }
    else if (svc === 'groq') { guessVoices(found); rec.guessed = true; }
    else {
      rec.guessed = n > 1 ? 'parts' : false;
      const most = found.reduce((m, g) => Math.max(m, g.s), 0);
      while (rec.names.length <= most) rec.names.push(`Interlocuteur ${rec.names.length + 1}`);
    }
    enoughNames(rec);
    rec.segs = found; rec.ready = false;
    chapters(rec);
    await Base.save(rec);
    refreshRow(rec);
    const i = DATA.findIndex(d => d.rec === rec);
    if (current() === rec) Object.assign(S, { cur: i, segs: rec.segs, names: [...rec.names], screen: S.screen === 'process' ? 'text' : S.screen, sel: null, find: '' });
    if (svc === 'groq' && window.Voix) Voix.apres(rec);
  } catch (e) {
    if (e.name === 'AbortError') return;
    const offline = e instanceof TypeError;   // fetch : pas de réseau, ou appel bloqué
    if (Reel.job === job) stopJob();
    Reel.warn = offline ? `${S0.name} est injoignable : vérifiez la connexion Internet (le mode Avion coupe l’envoi). Ce qui est déjà transcrit est gardé.` : `La transcription via ${S0.name} s’est arrêtée : ` + e.message;
  }
  draw();
}
async function transcribe(rec) {
  if (ONLINE[voiceFor(rec)]) return transcribeOnline(rec, voiceFor(rec));
  stopJob(); Reel.warn = '';
  if (!rec.parts.length) { Reel.warn = 'Aucun son à transcrire.'; return draw(); }
  // Garde-fou : chaque bloc transcrit est écrit aussitôt. Si la page est fermée, le calcul reprend au bloc suivant
  // de la partie en cours. Le son n'est lu qu'une partie à la fois (10 minutes au plus pour un nouvel enregistrement).
  const voice = voiceFor(rec);
  const same = rec.partial && rec.partial.v === 2 && rec.partial.model === voice && rec.partial.lang === rec.lang;
  if (!same) rec.partial = { v: 2, model: voice, lang: rec.lang, part: 0, done: 0, segs: [] };
  const P = rec.partial, found = P.segs;
  const offset = k => rec.parts.slice(0, k).reduce((sum, p) => sum + (p.ms || 0), 0) / 1000;
  startJob('transcribe', rec, { count: rec.parts.length, first: P.part, model: voice, language: rec.lang, skip: P.done }, async (data, job) => {
    if (data.need !== undefined) {
      let samples = null;
      try {
        const blob = await Base.audio(rec, data.need);
        if (blob) {
          samples = (await pcm(blob)).slice();
          if (!rec.parts[data.need].ms) { rec.parts[data.need].ms = Math.round(samples.length / 16); rec.ms = rec.parts.reduce((sum, p) => sum + (p.ms || 0), 0); }
        }
      } catch (e) { Reel.warn = `Le son de la partie ${data.need + 1} n’a pas pu être lu : elle manque dans la transcription.`; }
      return job.worker.postMessage({ type: 'part', samples }, samples ? [samples.buffer] : []);
    }
    if (data.partDone !== undefined) { P.part = data.partDone + 1; P.done = 0; return Base.save(rec); }
    if (!data.segments) return;
    found.push(...data.segments.map(g => ({ s: 1, t: mmss(offset(g.part) + g.start), x: g.text, part: g.part, start: g.start })));
    P.done++;
    await Base.save(rec);
  }, async () => {
    // L'ancienne transcription n'est remplacée qu'une fois la nouvelle complète.
    delete rec.partial;
    if (!found.length) { Reel.warn = 'Aucune parole reconnue.'; await Base.save(rec); return; }
    guessVoices(found, rec.combien); rec.guessed = rec.combien !== 1; enoughNames(rec);
    rec.segs = found; rec.ready = false;
    chapters(rec);
    await Base.save(rec);
    refreshRow(rec);
    const i = DATA.findIndex(d => d.rec === rec);
    if (current() === rec) Object.assign(S, { cur: i, segs: rec.segs, names: [...rec.names], screen: S.screen === 'process' ? 'text' : S.screen, sel: null, find: '' });
    if (window.Voix) Voix.apres(rec);
  });
}
function translate(rec) {
  const list = rec.segs.filter(g => !g.fr);
  if (!list.length) return;
  startJob('translate', rec, { texts: list.map(g => g.x) }, async data => {
    if (!data.translation) return;
    list[data.translation.k].fr = data.translation.text;
    await Base.save(rec);
  }, async () => {});
}
// Les longues interviews sont découpées, car ces petits modèles ne lisent que quelques pages à la fois.
function slices(rec, size = 5000) {
  const out = [''];
  for (const g of rec.segs) {
    const line = `${rec.names[g.s]} : ${g.x}\n`;
    if (out[out.length - 1].length + line.length > size && out[out.length - 1]) out.push('');
    out[out.length - 1] += line.slice(0, size);
  }
  return out;
}
function analyse(rec, task) {
  const question = Reel.question.trim();
  if (task === 'question' && !question) { Reel.warn = 'Écrivez d’abord votre question.'; return draw(); }
  const instruction = task === 'question' ? `Réponds à cette question : ${question} Si l’extrait ne permet pas de répondre, dis-le.` : TASKS[task][1];
  const parts = slices(rec);
  const used = task === 'titre' ? parts.slice(0, 1) : parts;
  startJob('ask', rec, { task, model: Reel.settings.text, prompts: used.map(p => `Transcription :\n${p}\n\n${instruction}`) }, (data, job) => {
    if (data.piece === undefined) return;
    job.text += data.piece;
    const el = document.getElementById('ia-live');
    if (el) el.textContent = job.text;
  }, async () => {
    rec.ai[task] = { text: Reel.job.text.trim(), model: modelName('text', Reel.settings.text)[1] };
    await Base.save(rec);
  });
}
// Vérifie si chaque citation proposée existe vraiment dans la transcription.
function checkQuotes(text, rec) {
  const flat = v => norm(v).replace(/[^a-z0-9]+/g, ' ').trim();
  const all = flat(rec.segs.map(g => g.x).join(' '));
  return text.split('\n').filter(l => flat(l)).map(l => {
    const quoted = l.match(/[«"“]([^»"”]+)[»"”]/);
    const found = all.includes(flat(quoted ? quoted[1] : l.replace(/^\s*[-•\d.)]+/, '')));
    return `<p>${esc(l)}<br><span class="check ${found ? 'ok' : 'ko'}">${found ? '✓ retrouvée dans la transcription' : '⚠ introuvable mot pour mot : ne pas citer'}</span></p>`;
  }).join('');
}

// ---------- Chapitres automatiques ----------
// Calcul immédiat, sans modèle : un chapitre toutes les 3 minutes environ, nommé d'après les mots
// qui reviennent dans ce passage plus que dans le reste de l'interview.
const COMMON = new Set('alors aussi autre autres avant avec avoir avait avons avez beaucoup comme dans depuis donc elle elles encore entre etait etaient etre faire fait leur leurs mais meme notre nous parce pendant plus pour pourquoi quand quel quelle quelque quelques sans sera sont tous tout toute toutes tres votre vous cela cette ceux chez comment dont vraiment toujours jamais aujourd apres peut peux veux voila chose choses about after because before being could every from have their there these they this those were what when where which with would your really think thing things'.split(' '));
function chapters(rec) {
  const segs = rec.segs, sec = g => { const [m, s] = g.t.split(':').map(Number); return m * 60 + s; };
  segs.forEach(g => { delete g.ch; });
  const total = segs.length ? sec(segs[segs.length - 1]) : 0, count = Math.min(12, Math.round(total / 180));
  if (segs.length < 8 || count < 2) return 0;
  const starts = [0];
  for (let k = 1; k < count; k++) {
    const target = total * k / count;
    let best = -1;
    segs.forEach((g, i) => { if (i > starts[starts.length - 1] + 1 && (best < 0 || Math.abs(sec(g) - target) < Math.abs(sec(segs[best]) - target))) best = i; });
    if (best > 0) starts.push(best);
  }
  const groups = starts.map((from, k) => segs.slice(from, starts[k + 1] ?? segs.length));
  const words = groups.map(group => {
    const seen = new Map();
    for (const w of group.map(g => g.x).join(' ').match(/\p{L}{5,}/gu) || []) {
      const key = norm(w);
      if (!COMMON.has(key)) seen.set(key, { n: (seen.get(key)?.n || 0) + 1, w: seen.get(key)?.w || w.toLowerCase() });
    }
    return seen;
  });
  groups.forEach((group, k) => {
    const title = [...words[k]].map(([key, v]) => [v.w, v.n * Math.log(1 + groups.length / words.filter(m => m.has(key)).length)])
      .sort((x, y) => y[1] - x[1]).slice(0, 2).map(x => x[0]).join(', ');
    group[0].ch = title ? title[0].toUpperCase() + title.slice(1) : `Partie ${k + 1}`;
  });
  return groups.length;
}

// ---------- Lecture vocale : l’état de l’enregistrement est annoncé à chaque changement ----------
let spoken = '';
const plainDraw = draw;
draw = () => {
  if (!S.sheet) Reel.audioReady = null;   // libère la mémoire dès que la fiche est refermée
  plainDraw();
  const state = S.live ? (S.stopped ? 'Enregistrement arrêté.' : S.paused ? 'Enregistrement en pause.' : 'Enregistrement en cours.') : (spoken ? 'Enregistrement terminé.' : '');
  const text = [state, S.live ? Reel.warn : ''].filter(Boolean).join(' '), zone = document.getElementById('announce');
  if (text !== spoken && zone) zone.textContent = text;
  spoken = S.live ? text : '';
};

// ---------- Écrans remplacés ----------
const demo = { process: V.process, settings: V.settings, home: V.home };
const SLEEPY = PHONE ? 'Cet iPhone peut éteindre l’écran, ce qui couperait le micro. Dans ses réglages : Luminosité et affichage > Verrouillage automatique > Jamais.' : 'L’écran peut s’éteindre, ce qui peut couper le micro : réglez la mise en veille de l’appareil.';
const AVION = 'Un appel, un message ou une alarme peut couper le micro et interrompre l’enregistrement.';
// 3 déc. 2026 (demandes) : plus de fenêtre « Avant d'enregistrer ». « Enregistrer une interview » mène ici, prêt ; rien ne démarre
// avant le bouton rouge.
V.record = () => !S.ready && !S.live ? `${nav(S.back && S.back !== 'record' ? S.back : 'welcome')}${message()}
 <div class="center" style="flex:1;display:flex;flex-direction:column;justify-content:center;gap:14px"><b style="color:#c9c6e0;letter-spacing:1px;font-size:13px">PRÊT</b><div class="time">${clock(0)}</div><div class="meter">${'<i></i>'.repeat(30)}</div><p class="mut small" style="padding:0 24px">${AVION}</p>${Reel.beforeStart()}</div>
 <div class="ctl"><button class="main" data-act="start" aria-label="Démarrer l’enregistrement"><span>${ic.play}</span>Démarrer</button></div>`
 : S.ready && !S.live ? `${nav('home')}${message()}
 <div class="center" style="flex:1;display:flex;flex-direction:column;justify-content:center;gap:14px"><b style="color:#c9c6e0;letter-spacing:1px;font-size:13px">OUVERTURE DU MICRO…</b><div class="time">${clock(0)}</div><p class="mut small" style="padding:0 24px">Rien n’est encore enregistré. Si l’iPhone demande le micro, touchez « Autoriser ».</p></div>`
 : `${nav('home', '<button class="delbig" data-act="discard">Supprimer</button>')}${S.agreed ? '' : '<div class="consent"><span style="flex:1">Avez-vous demandé l’accord de vos interlocuteurs ?</span><button data-act="agree">Accord reçu</button></div>'}${message()}
 <div class="center" style="flex:1;display:flex;flex-direction:column;justify-content:center;gap:14px"><b style="color:${S.stopped || S.paused ? '#ffc46b' : '#ff8173'};letter-spacing:1px;font-size:13px">${S.stopped ? 'ARRÊTÉ' : S.paused ? 'EN PAUSE' : '● ENREGISTREMENT'}</b><div class="time" data-time>${clock(S.sec)}</div><div class="meter">${'<i></i>'.repeat(30)}</div><p class="mut small" id="saved" style="padding:0 24px">${S.stopped ? 'Reprenez : la suite s’ajoute à la fin.' : AVION}</p><p class="mut small" id="sound">${S.marks ? `${S.marks} repère${S.marks > 1 ? 's' : ''} posé${S.marks > 1 ? 's' : ''}` : ''}</p>${Micro.sleepy && !S.stopped ? `<p class="small" style="color:#ffc46b;padding:0 24px">${SLEEPY}</p>` : ''}</div>
 ${S.stopped ? `<div class="bottom" style="display:flex;flex-direction:column;gap:10px"><button class="btn red" data-act="resume">● Reprendre l’enregistrement</button><button class="btn" style="background:#2a2745" data-act="finish">Terminer</button></div>`
 : `<div class="ctl"><button data-act="mark"><span>${ic.flag}</span>Repère</button><button class="main" data-act="pause"><span>${S.paused ? ic.play : ic.pause}</span>${S.paused ? 'Reprendre' : 'Pause'}</button><button data-act="finish"><span>${ic.stop}</span>Terminer</button></div>`}`;

const jobBox = () => `<div class="card pad"><b id="job-step">${esc(Reel.job.step)}</b><div class="progress"><i></i></div><p class="small mut">${Reel.job.abort ? `Le son est envoyé à ${Reel.job.online}. Gardez cette page ouverte.` : 'Calcul sur cet appareil. Gardez cette page ouverte.'}</p><button class="btn soft" data-act="jobStop">Arrêter</button></div>`;
const choose = (kind) => { const m = modelName(kind, Reel.settings[kind]); return `<p class="small mut">${m[1]} : ${m[2]}. <button class="textlink" data-go="settings">Changer</button></p>`; };

// Ligne ajoutée au menu d’une interview enregistrée : le modèle de transcription utilisé.
Reel.menuExtra = () => { if (!current()) return ''; const m = modelName('voice', Reel.settings.voice);
  return `<button class="row" data-act="again"><span style="text-align:left">Reprendre l’enregistrement<br><span class="small mut">La suite s’ajoute à la fin de cette interview</span></span>›</button><button class="row" data-go="settings"><span style="text-align:left">Modèle de transcription<br><span class="small mut">${m[1]} : ${m[2]}.</span></span>›</button>${Sauve.menuRow(current())}`; };
// 3 déc. 2026 (demande) : un seul choix visible ; un appui l'ouvre, et chaque mode touché montre sa description.
const choices = rec => { const on = whereFor(rec), open = Reel.whereOpen === rec.id, list = open ? MODELS.voice : MODELS.voice.filter(m => m[0] === on);
  return `<div class="card">${list.map(m => `<button class="row" data-act="${open && m[0] !== on ? 'where' : 'whereOpen'}" data-v="${m[0]}" aria-expanded="${open && m[0] === on}"><span style="text-align:left"><b>${m[1]}</b>${open && m[0] === on ? `<br><span class="small mut">${m[2]}</span>` : ''}</span><span>${open ? (m[0] === on ? '✓' : '') : '›'}</span></button>`).join('')}</div>`; };
V.process = () => {
  const rec = current();
  if (!rec) return demo.process();
  const busy = Reel.job && Reel.job.id === rec.id && Reel.job.kind === 'transcribe';
  const redo = rec.segs.length > 0;
  return `${nav(redo ? 'text' : 'home', `<button class="sift" data-act="menu" aria-label="Menu de l’interview" style="margin:0">${ic.gear}</button>`)}<div class="scroll"><div style="display:flex;align-items:center;gap:10px"><button class="headcard" data-act="meta" aria-label="Infos de l’interview" style="flex:1;min-width:0"><span class="pic"><img src="${esc(DATA[S.cur][9])}" alt=""></span><span class="txt"><span class="subject">${esc(DATA[S.cur][1])}</span>${DATA[S.cur][0].startsWith('À préciser') ? '' : `<span class="who">${esc(DATA[S.cur][0])}</span>`}<span class="meta">${DATA[S.cur][3]} · ${DATA[S.cur][4]}</span></span></button>${redo ? '' : `<button class="round" data-act="delHere" aria-label="Supprimer cette interview" style="flex:none;color:var(--rec)">${ic.trash}</button>`}</div>
  ${redo ? '' : player(rec)}${message()}
  ${busy ? jobBox() : `<h3 style="margin-top:28px">Choix de la transcription</h3>${choices(rec)}
  <button class="btn" data-act="transcribe" style="margin-top:16px">${whereFor(rec) === 'computer' ? 'Envoyer la bande audio' : rec.partial && (rec.partial.done || rec.partial.part) ? 'Reprendre la transcription là où elle s’est arrêtée' : rec.segs.length ? 'Retranscrire' : 'Transcrire'}</button>
  ${rec.segs.length && whereFor(rec) !== 'computer' ? '<p class="small mut" style="margin-top:6px">La transcription actuelle et vos corrections seront remplacées.</p>' : ''}`}</div>${tabs('home')}`;
};

function player(rec) {
  const part = Reel.part && Reel.part.id === rec.id ? Reel.part.k : 0;
  const total = (rec.parts[part] ? rec.parts[part].ms : 0) / 1000;
  const a = Lecteur.key === rec.id + '/' + part ? Lecteur.audio : null;
  const at = a ? a.currentTime : 0;
  return `${rec.parts.length > 1 ? `<div class="chips parts">${rec.parts.map((p, k) => `<button class="${k === part ? 'on' : ''}" data-act="part" data-i="${k}">Partie ${k + 1}</button>`).join('')}</div>` : ''}
  <div class="player real"><button data-act="play" aria-label="${a && !a.paused ? 'Pause' : 'Écouter'}">${a && !a.paused ? ic.pause : ic.play}</button><input id="seek" type="range" min="0" max="${total.toFixed(1)}" step="0.1" value="${at}" aria-label="Position"><span class="small mut" id="pos">${mmss(at)} / ${mmss(total)}</span></div>`;
}
Reel.beforeStart = () => `${Sauve.spaceWarn() ? `<p class="small" style="color:var(--warn);margin:12px 2px 0">${esc(Sauve.spaceWarn())}</p>` : ''}${Micro.sleepy ? `<p class="small" style="color:var(--warn);margin:12px 2px 0">${SLEEPY}</p>` : ''}`;
Reel.player = player;
Reel.delNote = d => d && d.rec && d.rec.parts.length ? Sauve.delNote(d.rec) : '';
Reel.trio = rec => Reel.job && Reel.job.id === rec.id ? '' : trio(rec.ready, true);
Reel.tools = rec => {
  const busy = Reel.job && Reel.job.id === rec.id;
  const marks = rec.marks.length ? `<div class="chips tools2">${rec.marks.map((m, k) => `<button data-act="markPlay" data-i="${k}" aria-label="Écouter le repère ${k + 1}">⚑ ${mmss(m / 1000)}</button>`).join('')}</div>` : '';
  const timing = rec.timing && Reel.timingOpen === rec.id ? `<p class="small mut" style="margin-top:6px">${esc(rec.timing)}</p>` : '';
  return `${message()}${Sauve.chip(rec)}${marks}${timing}${busy ? jobBox() : `${rec.lang === 'english' && rec.segs.some(g => !g.fr) ? '<div class="chips tools2"><button data-act="translate">Traduire en français (≈ 80 Mo)</button></div>' : ''}`}`;
};
Lecteur.onChange = () => {
  const a = Lecteur.audio, seek = document.getElementById('seek'), pos = document.getElementById('pos');
  const button = document.querySelector('[data-act="play"]');
  if (!a || !seek || !pos) return;
  seek.value = a.currentTime;
  pos.textContent = `${mmss(a.currentTime)} / ${mmss(+seek.max)}`;
  if (button) button.innerHTML = a.paused ? ic.play : ic.pause;
};

V.ia = () => {
  const rec = current();
  if (!rec || !rec.segs.length) return `${nav('home')}<div class="scroll"><p>Choisissez d’abord une interview transcrite.</p></div>`;
  const busy = Reel.job && Reel.job.id === rec.id && Reel.job.kind === 'ask';
  return `${nav('text', '<b class="small">Analyse</b>')}<div class="scroll">${choose('text')}<div class="warn soft">Un petit modèle de langage se trompe et peut inventer. Vérifiez tout avant de publier.</div>${message()}
  ${busy ? `<h3>${TASKS[Reel.job.task][0]}</h3><div class="card pad"><p class="answer" id="ia-live">${esc(Reel.job.text)}</p></div>${jobBox()}`
    : `<div class="stack">${['resume', 'titre', 'citations'].map(k => `<button class="btn soft" data-act="ai" data-v="${k}">${TASKS[k][0]}</button>`).join('')}</div>
    <label class="search"><input id="question" placeholder="Votre question sur l’interview" value="${esc(Reel.question)}"></label><button class="btn soft" data-act="ai" data-v="question">Poser la question</button>`}
  ${Object.entries(rec.ai).filter(([k]) => TASKS[k]).map(([k, r]) => `<h3>${TASKS[k][0]} · ${esc(r.model)}</h3><div class="card pad"><div class="answer">${k === 'citations' ? checkQuotes(r.text, rec) : esc(r.text)}</div>${k === 'titre' ? '<button class="textlink" data-act="useTitle">Utiliser ce titre</button>' : ''}</div>`).join('')}</div>`;
};

// Clés des services en ligne, dans Réglages : une ligne par service (activée ou non) ; un clic la déplie pour coller,
// tester ou supprimer la clé. Les deux services peuvent être activés en même temps.
const keyRows = () => `<h3 class="section">Clés des services en ligne</h3><div class="card">${Object.keys(ONLINE).map(svc => { const o = ONLINE[svc], k = keyOf(svc), open = Reel.keyOpen === svc, tab = open ? Reel.keyTab : null, t = Reel.keyTest && Reel.keyTest[svc], ask = Reel.keyAsk === svc;
  return `<button class="row" data-act="keyOpen" data-svc="${svc}" aria-expanded="${open}"><span style="text-align:left"><b>${o.name}</b><br><span class="small" style="color:${k ? 'var(--ok)' : 'var(--mut)'}">${k ? `✓ Activée · ${esc(k.slice(0, 4))}…${esc(k.slice(-4))}` : 'Non activée'}</span></span><span>${open ? '⌄' : '›'}</span></button>${open ? `<div class="row" style="display:block"><div class="chips" style="margin:0 0 10px">${[['info', 'Informations'], ['steps', 'Instructions']].map(([id, label]) => `<button class="${tab === id ? 'on' : ''}" data-act="keyTab" data-v="${id}" aria-expanded="${tab === id}">${label}</button>`).join('')}</div>${tab === 'info' ? `<p class="small mut" style="margin:0 0 12px">${o.info}</p>` : tab === 'steps' ? `<ol class="small mut" style="margin:0 0 12px;padding-left:20px;line-height:1.5">${o.steps.map(t => `<li>${t}</li>`).join('')}</ol>` : ''}
  ${k ? (ask
      ? `<span class="small" style="display:block">Supprimer cette clé de l’appareil ?</span><span style="display:flex;gap:8px;margin-top:8px"><button class="btn red" data-act="keyDel" data-svc="${svc}" data-sure="1" style="flex:1">Supprimer</button><button class="btn soft" data-act="keyKeep" style="flex:1">Garder</button></span>`
      : `<button class="btn soft" data-act="keyTest" data-svc="${svc}">Tester la clé</button>${t ? `<span class="small" style="display:block;margin-top:6px;color:${t.ok === true ? 'var(--ok)' : t.ok === false ? 'var(--warn)' : 'var(--mut)'}">${esc(t.text)}</span>` : ''}<button class="btn soft" data-act="keyDel" data-svc="${svc}" style="margin-top:8px;color:var(--rec)">Supprimer la clé</button>`)
    : `<input id="key-${svc}" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Collez la clé ici (${o.hint})" value="${esc(Reel.keyDraft || '')}" aria-label="Clé ${o.name}" style="display:block;width:100%;box-sizing:border-box;padding:10px;border:1px solid var(--line);border-radius:8px;background:var(--bg);color:var(--ink)"><button class="btn" data-act="keySave" data-svc="${svc}" style="margin-top:10px">Enregistrer la clé</button>`}</div>` : ''}`; }).join('')}</div>`;
V.settings = () => {
  // Le nom technique du modèle reste dans le « i » ; la ligne dit seulement sa taille et ce qu'on peut en attendre.
  const unused = (kind, title) => `<h3 class="section">${title}</h3><div class="card">${MODELS[kind].map(m => `<button class="row" data-act="model" data-kind="${kind}" data-v="${m[0]}"><span style="text-align:left"><b>${m[1]}</b><br><span class="small mut">${m[2].split(' · ').slice(1).join(' · ')}</span></span><span>${Reel.settings[kind] === m[0] ? '✓' : ''}</span></button>`).join('')}</div>`;
  const sw = (on, act, label) => `<button class="sw ${on ? 'on' : ''}" data-act="${act}" aria-label="${label}"></button>`;
  return `<div class="news"><div class="scroll"><h1 style="margin-top:10px">Réglages<button class="infobtn" data-act="info" aria-label="À propos des calculs" aria-expanded="${!!Reel.info}">i</button></h1>
  ${Reel.info ? '<p class="small mut" style="margin-top:6px">Le choix fait ici s’applique par défaut ; vous pouvez le changer pour chaque interview, sur sa page, avant de la transcrire.</p>' : ''}
  <h3 class="section">Transcription par défaut</h3><p class="small mut" style="margin:0 2px 8px">Choisissez le mode selon la qualité attendue, le nombre de voix à reconnaître et la confidentialité de vos données.</p><div class="card">${(Reel.voiceOpen ? MODELS.voice : [MODELS.voice.find(m => m[0] === Reel.settings.voice) || MODELS.voice[0]]).map(m => Reel.voiceOpen
    ? `<button class="row" data-act="model" data-kind="voice" data-v="${m[0]}"><span style="text-align:left"><b>${m[1]}</b><br><span class="small mut">${m[2]}</span></span><span>${Reel.settings.voice === m[0] ? '✓' : ''}</span></button>`
    : `<button class="row" data-act="voiceOpen" aria-expanded="false"><span style="text-align:left"><b>${m[1]}</b></span><span>›</span></button>`).join('')}</div>
  ${window.Voix && Reel.settings.voice === 'groq' ? Voix.reglage() : ''}${keyRows()}
  ${Sauve.settings()}${Sauve.qualityRow()}
  <h3 class="section">Importer un son<button class="infobtn" data-act="importInfo" aria-label="À quoi sert l’import" aria-expanded="${!!Reel.importInfo}">i</button></h3>${Reel.importInfo ? '<p class="small mut" style="margin:0 2px 8px">Pour faire entrer dans l’application un son enregistré ailleurs. C’est aussi l’étape 3 de « Via mon ordinateur » : sur l’ordinateur, on importe ici les fichiers envoyés depuis l’iPhone. Plusieurs fichiers choisis ensemble forment une seule interview.</p>' : ''}<div class="card"><label class="row" style="cursor:pointer"><span>Importer une interview déjà enregistrée</span><span>↑</span><input id="import" type="file" multiple accept="audio/*,.m4a,.mp4,.webm,.wav,.mp3" hidden></label></div>
  ${HorsLigne.row()}
  <h3 class="section">Affichage</h3><div class="card"><div class="row"><span>Mode sombre</span>${sw(document.body.classList.contains('dark'), 'dark', 'Mode sombre')}</div></div></div>${tabs('settings')}</div>`;
};

const demoSheet = sheet;
sheet = () => {
  const k = S.sheet, rec = current();
  const wrap = h => `<div class="sheet" data-act="close"><div data-act="none"><div class="grab"></div><button class="xclose" data-act="close2" aria-label="Fermer">✕</button>${h}</div></div>`;
  if (k && k.t === 'error') return wrap(`<h2>${esc(k.title || 'Enregistrement impossible')}</h2><p class="mut" style="margin:8px 0 16px">${esc(k.text)}</p><button class="btn" data-act="close2">Compris</button>`);
  if (k && k.t === 'combien' && rec) return wrap(`<h2>Combien de personnes ont parlé ?</h2><p class="mut small" style="margin:6px 0 14px">Vous compris.</p><div class="combien">${[1, 2, 3, 4, 5, 6].map(n => `<button data-act="combien" data-v="${n}" class="${rec.combien === n ? 'on' : ''}">${n}</button>`).join('')}</div><button class="textlink" data-act="combien" data-v="0" style="display:block;margin:16px auto 0">Je ne sais pas</button>`);
  if (k && k.t === 'bk' && rec) return wrap(Sauve.sheet(rec));
  if (k && k.t === 'ways' && rec) { Sauve.warm(rec); return wrap(Sauve.ways('bkOne').replace('<h3>', '<h2 style="margin-bottom:12px">').replace('</h3>', '</h2>')); }
  if (k && k.t === 'meta' && rec) Sauve.warm(rec);
  if (k && k.t === 'later') return wrap(`<h2>Via mon ordinateur</h2><div style="display:flex;gap:12px;align-items:flex-start;margin:12px 0"><span style="font-size:22px;line-height:1.2">📤</span><span><b>1. Envoyez le son</b><br><span class="small mut">Bouton ci-dessous, puis AirDrop vers votre ordinateur.</span></span></div><div style="display:flex;gap:12px;align-items:flex-start;margin:12px 0"><span style="font-size:22px;line-height:1.2">💻</span><span><b>2. Ouvrez l’appli sur l’ordinateur</b><br><span class="small mut">Dans Chrome : <b style="word-break:break-all">${esc(location.host + location.pathname)}</b></span></span></div><div style="display:flex;gap:12px;align-items:flex-start;margin:12px 0"><span style="font-size:22px;line-height:1.2">📥</span><span><b>3. Importez</b><br><span class="small mut">Réglages → Importer une interview déjà enregistrée → les fichiers reçus.</span></span></div><div style="display:flex;gap:12px;align-items:flex-start;margin:12px 0"><span style="font-size:22px;line-height:1.2">✍️</span><span><b>4. Transcrivez</b><br><span class="small mut">« Via cet ordinateur », puis Transcrire. Modèle Whisper « small », téléchargé une fois. Le texte reste sur l’ordinateur.</span></span></div>${rec ? `<button class="btn" data-act="file" data-v="audio" style="margin-top:6px">${Reel.audioReady ? 'Le son est prêt : touchez pour l’envoyer' : 'Envoyer la bande audio'}</button>` : '<p class="small mut">Le bouton d’envoi se trouve sur la page de chaque interview.</p>'}`);
  if (k && k.t === 'export' && !rec) {
    const row = (v, label) => `<button class="row" data-act="file" data-v="${v}"><span>${label}</span>↓</button>`;
    return wrap(`<h2>Exporter</h2><div class="card" style="margin-top:12px"><button class="row" data-go="word"><span>Aperçu du document Word</span>›</button></div><div class="card" style="margin-top:12px">${row('docx', 'Document Word (.docx)')}${row('txt', 'Texte simple (.txt)')}</div><p class="small mut center">Démonstration : texte inventé, sans enregistrement audio.</p>`);
  }
  if (k && k.t === 'export' && rec) {
    const row = (attributes, label, sign) => `<button class="row" ${attributes}><span>${label}</span>${sign}</button>`;
    return wrap(`<h2>Exporter</h2>${rec.segs.length ? `<div class="card" style="margin-top:12px">${row('data-go="word"', 'Aperçu du document Word', '›')}</div>` : ''}
    <div class="card" style="margin-top:12px">${rec.segs.length ? row('data-act="file" data-v="docx"', 'Document Word (.docx)', '↓') + row('data-act="file" data-v="txt"', 'Texte simple (.txt)', '↓') : ''}${row('data-act="file" data-v="audio"', Reel.audioReady ? 'Le son est prêt : touchez pour l’envoyer' : `Audio (${rec.parts.length} fichier${rec.parts.length > 1 ? 's' : ''})`, '↓')}</div><p class="small mut center">Word et texte : le fichier arrive dans Téléchargements. Audio : l’iPhone demande où l’envoyer. Une fois sortis, ces fichiers ne sont plus protégés par l’application.</p>`);
  }
  return demoSheet();
};

async function exportFile(rec, kind) {
  const stem = (rec.meta[1].replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || 'interview').slice(0, 60);
  const { intro, segs } = Voix.export(rec, `${rec.meta[0]} · ${rec.meta[2]} · ${new Date(rec.id).toLocaleString('fr-FR')} · ${short(rec.ms)}`);
  if (kind === 'audio') {
    const kept = Reel.audioReady && Reel.audioReady.id === rec.id ? Reel.audioReady.files : null, files = kept || [];
    for (let k = 0; !kept && k < rec.parts.length; k++) {
      const blob = await Base.audio(rec, k);
      if (blob) files.push(new File([blob], `${stem}-partie-${k + 1}.${blob.type.includes('webm') ? 'webm' : blob.type.includes('wav') ? 'wav' : blob.type.includes('mpeg') ? 'mp3' : 'm4a'}`, { type: blob.type }));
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
  } else if (kind === 'docx') Fichiers.download(Fichiers.docx(rec.meta[1], intro, segs, rec.names), stem + '.docx');
  else Fichiers.download(new Blob([Fichiers.text(rec.meta[1], intro, segs, rec.names)], { type: 'text/plain;charset=utf-8' }), `${stem}.${kind}`);
}

// Importe un fichier audio (par exemple enregistré sur le téléphone) comme une nouvelle interview.
async function importAudio(files) {
  files = [].concat(files).sort((x, y) => x.name.localeCompare(y.name, 'fr', { numeric: true }));
  const id = Date.now(), first = files[0];
  const rec = { id, meta: ['À préciser : interlocuteur', first.name.replace(/\.[^.]+$/, '').replace(/-partie-\d+$/, '').slice(0, 80) || 'Enregistrement importé', 'À préciser : lieu'],
    names: ['Interlocuteur 1', 'Interlocuteur 2', 'Interlocuteur 3'], parts: [], ms: 0, segs: [], marks: [], lang: 'french', ai: {}, done: true };
  for (const [k, file] of files.entries()) {
    const part = { type: file.type || 'audio/mp4', ms: 0 };
    try {
      const a = new Audio(URL.createObjectURL(file));
      await new Promise(ok => { a.onloadedmetadata = a.onerror = ok; setTimeout(ok, 3000); });
      if (isFinite(a.duration) && a.duration > 0) part.ms = Math.round(a.duration * 1000);
    } catch (e) { /* durée inconnue : elle sera mesurée à la transcription */ }
    rec.parts.push(part);
    part.bytes = file.size;
    await Base.chunk({ id, part: k, n: 0, data: await file.arrayBuffer() });
  }
  rec.ms = rec.parts.reduce((sum, p) => sum + p.ms, 0);
  await Base.save(rec);
  DATA.unshift(row(rec)); talks.unshift(rec.segs);
  Object.assign(S, { cur: 0, segs: talks[0], names: [...rec.names], screen: 'process', sheet: null });
  Reel.warn = ''; draw();
}
document.addEventListener('change', e => { if (e.target.id === 'import' && e.target.files.length) importAudio([...e.target.files]).catch(fail); });

// ---------- Gestes : renvoie « vrai » quand le geste est entièrement traité ici ----------
const hidden = [];
function showExamples(show) {
  Reel.examples = show;
  if (!show) for (let i = DATA.length - 1; i >= 0; i--) { if (!DATA[i].rec) hidden.unshift([DATA.splice(i, 1)[0], talks.splice(i, 1)[0]]); }
  else hidden.splice(0).forEach(([d, t]) => { DATA.push(d); talks.push(t); });
  S.cur = 0; S.segs = talks[0] || [];
}
const fail = e => { Reel.warn = 'Une erreur est survenue : ' + (e && e.message); draw(); };
Reel.action = (a, el, i) => {
  if (Reel.busy && a !== 'jobStop') return true;   // « Arrêter » doit marcher pendant un envoi
  const rec = current(), done = p => { Reel.busy = true; Promise.resolve(p).catch(fail).finally(() => { Reel.busy = false; }); return true; };
  if (Sauve.action(a, el, rec)) return true;
  // Le bouton rouge « Démarrer » démarre vraiment : une fois touché, on peut poser le téléphone.
  if (a === 'start' || a === 'go') return done(record(null, true));
  if (a === 'quick') return done(record(null, false));
  if (a === 'again' && rec) { S.sheet = null; return done(record(rec, true)); }
  if (a === 'back') { S.screen = 'record'; draw(); return true; }
  if (a === 'pause') { if (S.paused) Micro.resume(); else Micro.pause(); S.paused = !S.paused; draw(); return true; }
  if (a === 'stop') return done(Micro.close().then(() => { S.stopped = true; draw(); }));
  if (a === 'resume') { stopRetry(); return done(record(Micro.r.interview, S.agreed)); }
  if (a === 'finish') return done(finish());
  if (a === 'mark') { Micro.r.interview.marks.push(Micro.r.before + Micro.elapsed(Micro.r)); }
  if (a === 'discardYes') {
    // « live » : la demande vient de l’enregistrement en cours (son écran ou son bandeau), pas d’une interview ouverte.
    if (S.sheet && S.sheet.live && Micro.r) { stopRetry(); Micro.cancel(); starting = null; const id = Micro.r.interview.id; return done(Micro.close().then(() => { Micro.r = null; S.live = false; S.stopped = false; return remove(id); })); }
    if (rec) return done(remove(rec.id));
  }
  if (a === 'delYes' && DATA[i] && DATA[i].rec) {
    if (Micro.r && Micro.r.interview.id === DATA[i].rec.id) { stopRetry(); Micro.cancel(); starting = null; return done(Micro.close().then(() => { Micro.r = null; S.live = false; return remove(DATA[i].rec.id); })); }
    return done(remove(DATA[i].rec.id));
  }
  if (a === 'open' && DATA[i].rec) {
    const r = DATA[i].rec;
    Object.assign(S, { cur: i, segs: talks[i], names: [...r.names], sel: null, hit: 0, sheet: null, find: norm(S.q.trim()).length > 2 ? S.q.trim() : '', screen: r.segs.length ? 'text' : 'process' });
    Reel.warn = ''; draw(); return true;
  }
  if (a === 'appUpdate') { HorsLigne.update(); return true; }
  if (a === 'info') { Reel.info = !Reel.info; draw(); return true; }
  if (a === 'places') { Reel.settings.places = !Reel.settings.places; remember(); draw(); return true; }
  if (a === 'examples') { showExamples(!Reel.examples); Reel.settings.demo = Reel.examples; remember(); draw(); return true; }
  if (a === 'model') { Reel.settings[el.dataset.kind] = el.dataset.v; remember(); Reel.voiceOpen = false; if (el.dataset.v === 'computer') S.sheet = { t: 'later' }; draw(); return true; }
  if (a === 'keySave') { Reel.keyDraft = ''; const svc = el.dataset.svc, f = document.getElementById('key-' + svc), v = f ? f.value.trim() : ''; if (v) { try { localStorage.setItem(ONLINE[svc].store, v); } catch (x) { /* sans mémoire */ } } draw(); return true; }
  if (a === 'keyDel') { const svc = el.dataset.svc; if (el.dataset.sure) { try { localStorage.removeItem(ONLINE[svc].store); } catch (x) { /* sans mémoire */ } Reel.keyAsk = null; if (Reel.keyTest) delete Reel.keyTest[svc]; } else Reel.keyAsk = svc; draw(); return true; }
  if (a === 'keyOpen') { Reel.keyOpen = Reel.keyOpen === el.dataset.svc ? null : el.dataset.svc; Reel.keyAsk = null; Reel.keyTab = null; Reel.keyDraft = ''; draw(); return true; }
  if (a === 'keyTab') { const f = document.querySelector('[id^="key-"]'); Reel.keyDraft = f ? f.value : ''; Reel.keyTab = Reel.keyTab === el.dataset.v ? null : el.dataset.v; draw(); return true; }
  if (a === 'keyInfo') { Reel.keyInfo = Reel.keyInfo === el.dataset.svc ? null : el.dataset.svc; draw(); return true; }
  if (a === 'voiceOpen') { Reel.voiceOpen = !Reel.voiceOpen; draw(); return true; }
  if (a === 'importInfo') { Reel.importInfo = !Reel.importInfo; draw(); return true; }
  if (a === 'keyKeep') { Reel.keyAsk = null; draw(); return true; }
  if (a === 'keyTest') {
    // Question gratuite au service (aucun son n'est envoyé).
    const svc = el.dataset.svc, o = ONLINE[svc], set = v => { (Reel.keyTest = Reel.keyTest || {})[svc] = v; };
    set({ text: 'Test en cours…' }); draw();
    fetch(o.check, { headers: o.auth(keyOf(svc)) })
      .then(r => set(r.ok ? { ok: true, text: `✓ ${o.name} accepte cette clé.` } : r.status === 401 || r.status === 403 ? { ok: false, text: `${o.name} refuse cette clé (ou elle est limitée à certaines fonctions) : supprimez-la et collez-la de nouveau, en entier.` } : { ok: false, text: `${o.name} a répondu ${r.status} : réessayez dans un moment.` }))
      .catch(() => set({ ok: false, text: `${o.name} est injoignable : vérifiez la connexion Internet (le mode Avion la coupe).` }))
      .then(() => draw());
    return true;
  }
  if (a === 'jobStop') { stopJob('Calcul arrêté.'); draw(); return true; }
  if (a === 'file' && !rec) {
    const d = DATA[S.cur], stem = d[1].replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '').slice(0, 60), intro = `${d[0]} · ${d[2]} · ${d[3]} · ${d[4]}`;
    Fichiers.download(el.dataset.v === 'docx' ? Fichiers.docx(d[1], intro, S.segs, S.names) : new Blob([Fichiers.text(d[1], intro, S.segs, S.names)], { type: 'text/plain;charset=utf-8' }), `${stem}.${el.dataset.v}`);
    return true;
  }
  if (!rec) return false;
  // 3 déc. 2026 (demande) : d'abord combien de personnes ont parlé. ElevenLabs reçoit ce nombre ; Whisper (Groq, ordinateur) n'a pas
  // ce réglage : il sert à l'écoute des voix qui suit, sur l'appareil.
  if (a === 'transcribe') { S.sheet = { t: whereFor(rec) === 'computer' ? 'later' : 'combien' }; draw(); return true; }
  if (a === 'combien') { rec.combien = +el.dataset.v || 0; S.sheet = null; draw(); return done(Base.save(rec).then(() => transcribe(rec))); }
  if (a === 'later') { S.sheet = { t: 'later' }; draw(); return true; }
  if (a === 'translate') { translate(rec); return true; }
  if (a === 'ai') { analyse(rec, el.dataset.v); return true; }
  if (a === 'timing') { Reel.timingOpen = Reel.timingOpen === rec.id ? null : rec.id; draw(); return true; }
  if (a === 'whereOpen' && rec) { Reel.whereOpen = Reel.whereOpen === rec.id ? null : rec.id; draw(); return true; }
  if (a === 'where') { rec.where = el.dataset.v; return done(Base.save(rec).then(() => draw())); }
  if (a === 'lang') { rec.lang = el.dataset.v; return done(Base.save(rec).then(() => { refreshRow(rec); draw(); })); }
  if (a === 'autoChap') {
    S.sheet = null;
    if (!chapters(rec)) Reel.warn = 'Interview trop courte pour être découpée en chapitres (moins de 5 minutes environ).';
    return done(Base.save(rec).then(() => { refreshRow(rec); draw(); }));
  }
  if (a === 'fav') { rec.fav = !rec.fav; S.sheet = null; return done(Base.save(rec).then(() => { refreshRow(rec); draw(); })); }
  if (a === 'markPlay') {
    let t = rec.marks[i], k = 0;
    while (k < rec.parts.length - 1 && t > rec.parts[k].ms) t -= rec.parts[k++].ms;
    Reel.part = { id: rec.id, k }; Lecteur.stop(); draw();
    return done(Lecteur.play(rec, k, t / 1000));
  }
  if (a === 'ready') { rec.ready = !rec.ready; return done(Base.save(rec).then(() => { refreshRow(rec); draw(); })); }
  if (a === 'useTitle') { rec.meta[1] = rec.ai.titre.text.split('\n')[0].replace(/^["«\s]+|["»\s.]+$/g, '').slice(0, 120); return done(Base.save(rec).then(() => { refreshRow(rec); draw(); })); }
  if (a === 'file') return done(exportFile(rec, el.dataset.v));
  if (a === 'part') { Lecteur.stop(); Reel.part = { id: rec.id, k: i }; draw(); return true; }
  if (a === 'play') {
    const k = Reel.part && Reel.part.id === rec.id ? Reel.part.k : 0;
    if (Micro.r && !Micro.r.closed) { Reel.warn = 'Terminez l’enregistrement en cours avant d’écouter.'; draw(); return true; }
    if (Lecteur.key === rec.id + '/' + k && !Lecteur.audio.paused) { Lecteur.audio.pause(); return true; }
    return done(Lecteur.play(rec, k));
  }
  if (a === 'listen2') { S.sheet = null; a = 'listen'; }
  if (a === 'listen') {
    const g = S.segs[S.sel];
    Reel.part = { id: rec.id, k: g.part }; Lecteur.stop(); draw();
    return done(Lecteur.play(rec, g.part, g.start));
  }
  return false;
};
document.addEventListener('input', e => {
  if (e.target.id === 'question') Reel.question = e.target.value;
  if (e.target.id === 'seek') {
    const rec = current(), k = Reel.part && Reel.part.id === rec.id ? Reel.part.k : 0, value = +e.target.value;
    Lecteur.load(rec, k).then(a => { if (a) { a.currentTime = value; Lecteur.onChange(); } }).catch(fail);
  }
});

// Chronomètre, niveau sonore et alertes pendant l'enregistrement.
let heard = Date.now();
setInterval(() => {
  const r = Micro.r;
  if (!S.live || !r) return;
  if (!r.closed) S.sec = r.interview.parts.length ? (r.before + Micro.elapsed(r)) / 1000 : 0;
  document.querySelectorAll('[data-time]').forEach(t => t.textContent = clock(S.sec));
  const running = !r.closed && r.recorder.state === 'recording';
  const level = running && r.measure ? r.measure() : 0;
  document.querySelectorAll('.meter i').forEach((b, k) => b.style.height = 6 + Math.min(110, level * 2) * Math.abs(Math.sin((k + 1) * 1.7 + Date.now() / 200)) + 'px');
  if (!running || level > 2 || !r.measure) heard = Date.now();
  const saved = document.getElementById('saved'), sound = document.getElementById('sound');
  if (running && saved) {
    // Le son est écrit toutes les 3 secondes ; on n'en parle que si cela tarde (3 déc. 2026, demande : la phrase du micro à la place).
    const late = r.saved ? Math.round((Date.now() - r.saved) / 1000) : 0;
    saved.textContent = late > 12 ? `Dernière sauvegarde il y a ${late} s` : AVION;
  }
  if (sound && Date.now() - heard > 5000) sound.textContent = 'Aucun son détecté : vérifiez le micro.';
}, 150);

document.addEventListener('visibilitychange', () => {
  if (Micro.r && !Micro.r.closed && document.visibilityState === 'hidden') { if (Micro.r.recorder.state === 'recording') Micro.r.recorder.requestData(); }
  else if (Micro.r && !Micro.r.closed) Micro.awake();
});
addEventListener('beforeunload', e => { if ((Micro.r && !Micro.r.closed) || Micro.lost.length || Reel.job) { e.preventDefault(); e.returnValue = ''; } });

// ---------- Appli gardée sur le téléphone (sw.js) : elle s'ouvre sans réseau ----------
// La page n'est JAMAIS rechargée d'elle-même : une nouvelle version attend la fermeture de l'appli ou un appui sur « Mettre à jour ».
const HorsLigne = {
  state: 'none', reg: null,
  async start() {
    try {
      const reg = HorsLigne.reg = await navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' });
      const look = () => { HorsLigne.state = reg.waiting && reg.active ? 'update' : reg.active ? 'ready' : 'loading'; if (S.screen === 'settings' && !S.sheet) draw(); };
      const follow = w => w && w.addEventListener('statechange', () => { if (w.state === 'redundant' && !reg.active) { HorsLigne.state = 'none'; if (S.screen === 'settings' && !S.sheet) draw(); } else look(); });
      follow(reg.installing); reg.addEventListener('updatefound', () => follow(reg.installing)); look();
    } catch (e) { HorsLigne.state = 'none'; }   // ordinateur, page ouverte comme un fichier : sans importance
  },
  busy: () => !!(Micro.r || starting || Micro.lost.length || Reel.job || Sauve.working),
  update() {
    if (HorsLigne.busy() || !HorsLigne.reg || !HorsLigne.reg.waiting) return draw();
    const w = HorsLigne.reg.waiting;
    w.addEventListener('statechange', () => { if (w.state === 'activated' && !HorsLigne.busy()) location.reload(); });
    w.postMessage('mettre-a-jour');
  },
  row() {
    const k = HorsLigne.state;
    return `<h3 class="section">Sans réseau</h3><div class="card pad"><p style="margin:0">${k === 'ready' || k === 'update' ? '✓ L’appli est gardée sur ce téléphone : elle s’ouvre et enregistre en mode Avion.' : k === 'loading' ? 'L’appli se range sur ce téléphone… Gardez le réseau quelques secondes.' : 'L’appli n’est pas encore gardée sur ce téléphone. Ouvrez-la avec du réseau avant de passer en mode Avion.'}</p>
    ${k === 'update' ? `<p class="small mut" style="margin:8px 0">Une nouvelle version est prête. ${HorsLigne.busy() ? 'Terminez d’abord l’enregistrement ou le calcul en cours.' : 'Vos interviews ne changent pas.'}</p><button class="btn soft" data-act="appUpdate" ${HorsLigne.busy() ? 'disabled' : ''}>Mettre à jour</button>` : ''}</div>`;
  }
};

// Au démarrage : retrouver les interviews enregistrées, y compris après une fermeture brutale.
Reel.ready = (async () => {
  try {
    await Base.open();
    await Base.recover();
    const saved = (await Base.all()).sort((a, b) => a.id - b.id);
    const OLD = { 0: ['Vous'], 1: ['Interlocuteur', 'Voix 2'], 2: ['Voix 3'] };
    for (const rec of saved) {
      const before = (rec.names || []).join('|');
      rec.names = (rec.names || []).map((n, k) => OLD[k] && OLD[k].includes(n) ? `Interlocuteur ${k + 1}` : n);
      if (rec.names.join('|') !== before) Base.save(rec).catch(() => {});
      DATA.unshift(row(rec)); talks.unshift(rec.segs);
    }
    showExamples(!!Reel.settings.demo);
    Sauve.init();   // demande le stockage persistant, mesure la place
  } catch (e) {
    S.sheet = { t: 'error', title: 'N’enregistrez rien ici', text: 'La mémoire de l’appli ne s’ouvre pas : rien ne serait gardé. Fermez l’appli et rouvrez-la. Si le message revient, n’utilisez pas ce navigateur (la navigation privée empêche aussi de garder les interviews).' };
  }
  draw();
})();
