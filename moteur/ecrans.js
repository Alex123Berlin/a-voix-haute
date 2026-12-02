'use strict';
// ÉCRANS : relie le moteur au prototype. Les interviews réelles ont une propriété « rec » ; les autres sont des exemples.

const MODELS = {
  voice: [
    ['Xenova/whisper-tiny', 'Très rapide', 'Whisper tiny · environ 40 Mo · beaucoup d’erreurs, pour les téléphones à court de mémoire'],
    ['Xenova/whisper-base', 'Rapide', 'Whisper base · environ 80 Mo · davantage d’erreurs · a fait fermer l’appli sur iPhone 13 mini'],
    ['Xenova/whisper-base#gpu', 'Rapide (essai)', 'Whisper base sur le processeur graphique · téléchargement plus lourd · à l’essai sur iPhone, peut fermer l’appli'],
    ['Xenova/whisper-small#gpu', 'Meilleure (essai)', 'Whisper small sur le processeur graphique · téléchargement plus lourd · à l’essai sur iPhone, peut fermer l’appli'],
    ['Xenova/whisper-small', 'Meilleure', 'Whisper small · environ 250 Mo · recommandé'],
    ['onnx-community/whisper-large-v3-turbo', 'Très haute', 'Whisper large-v3-turbo · environ 760 Mo · très lent, peut échouer']],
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

const Reel = window.Reel = { job: null, warn: '', question: '', examples: true, settings: { demo: true, places: true, voice: typeof matchMedia === 'function' && matchMedia('(max-width: 500px)').matches ? 'Xenova/whisper-tiny' : 'Xenova/whisper-small', text: 'onnx-community/Qwen2.5-0.5B-Instruct' } };
try { Object.assign(Reel.settings, JSON.parse(localStorage.getItem('a-voix-haute') || '{}')); } catch (e) {}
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
const message = () => crashNote() + (Reel.warn ? `<div class="warn" role="alert">${esc(Reel.warn)}</div>` : '');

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
  const d = [rec.meta[0], rec.meta[1], rec.meta[2],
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
async function record(interview, agreed) {
  if (Micro.r && !Micro.r.closed) { S.screen = 'record'; return draw(); }
  stopJob(); Lecteur.stop(); Reel.warn = '';
  const fresh = !interview;
  if (fresh) {
    const id = Date.now(), day = new Date(id);
    interview = { id, meta: ['À préciser : interlocuteur', `Interview du ${day.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })} à ${day.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}`, 'À préciser : lieu'],
      names: ['Vous', 'Interlocuteur', 'Voix 3'], parts: [], ms: 0, segs: [], marks: [], lang: 'french', ai: {}, done: false };
  }
  S.sheet = null;
  try {
    await Micro.start(interview);
  } catch (e) {
    if (fresh) await Base.erase(interview.id).catch(() => {});
    S.sheet = { t: 'error', text: 'Impossible d’utiliser le micro. Autorisez-le pour cette page dans Chrome, puis réessayez.' };
    return draw();
  }
  Object.assign(S, { screen: 'record', live: true, stopped: false, paused: false, sec: interview.ms / 1000, marks: interview.marks.length, agreed });
  draw();
}
Micro.onInterrupt = text => {
  const brief = Micro.r && Micro.r.ms < 5000;
  Reel.warn = text + ' Touchez « Reprendre ».'; S.stopped = true; S.screen = 'record'; S.sheet = null; draw();
  // Garde-fou : reprise automatique, sauf si la partie coupée a duré moins de 5 secondes (coupures en rafale).
  if (brief) return;
  const retry = () => {
    if (!Micro.r || !Micro.r.closed || !S.stopped) return;
    if (document.visibilityState === 'hidden') return void document.addEventListener('visibilitychange', retry, { once: true });
    record(Micro.r.interview, S.agreed).then(() => { if (Micro.r && !Micro.r.closed) { Reel.warn = text + ' Reprise automatique : il peut manquer quelques secondes.'; draw(); } }).catch(() => {});
  };
  setTimeout(retry, 100);
};

async function finish() {
  await Micro.close();
  const rec = Micro.r.interview;
  rec.done = true;
  await Base.save(rec);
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
async function transcribe(rec) {
  stopJob(); Reel.warn = '';
  if (!rec.parts.length) { Reel.warn = 'Aucun son à transcrire.'; return draw(); }
  // Garde-fou : chaque bloc transcrit est écrit aussitôt. Si la page est fermée, le calcul reprend au bloc suivant
  // de la partie en cours. Le son n'est lu qu'une partie à la fois (10 minutes au plus pour un nouvel enregistrement).
  const voice = Reel.settings.voice;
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
    rec.segs = found; rec.ready = false;
    chapters(rec);
    await Base.save(rec);
    refreshRow(rec);
    const i = DATA.findIndex(d => d.rec === rec);
    if (current() === rec) Object.assign(S, { cur: i, segs: rec.segs, names: [...rec.names], screen: S.screen === 'process' ? 'text' : S.screen, sel: null, find: '' });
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
  plainDraw();
  const state = S.live ? (S.stopped ? 'Enregistrement arrêté.' : S.paused ? 'Enregistrement en pause.' : 'Enregistrement en cours.') : (spoken ? 'Enregistrement terminé.' : '');
  const text = [state, S.live ? Reel.warn : ''].filter(Boolean).join(' '), zone = document.getElementById('announce');
  if (text !== spoken && zone) zone.textContent = text;
  spoken = S.live ? text : '';
};

// ---------- Écrans remplacés ----------
const demo = { process: V.process, settings: V.settings, home: V.home };
V.record = () => `${nav('home', '<button class="delbig" data-act="discard">Supprimer</button>')}${S.agreed ? '' : '<div class="consent"><span style="flex:1">Avez-vous demandé l’accord de vos interlocuteurs ?</span><button data-act="agree">Accord reçu</button></div>'}${message()}
 <div class="center" style="flex:1;display:flex;flex-direction:column;justify-content:center;gap:14px"><b style="color:${S.stopped || S.paused ? '#ffc46b' : '#ff8173'};letter-spacing:1px;font-size:13px">${S.stopped ? 'ARRÊTÉ' : S.paused ? 'EN PAUSE' : '● ENREGISTREMENT'}</b><div class="time" data-time>${clock(S.sec)}</div><div class="meter">${'<i></i>'.repeat(30)}</div><p class="mut small" id="saved">${S.stopped ? 'Reprenez : la suite s’ajoute à la fin.' : 'Sauvegarde sur cet appareil toutes les 3 secondes'}</p><p class="mut small" id="sound">${S.marks ? `${S.marks} repère${S.marks > 1 ? 's' : ''} posé${S.marks > 1 ? 's' : ''}` : ''}</p></div>
 ${S.stopped ? `<div class="bottom" style="display:flex;flex-direction:column;gap:10px"><button class="btn red" data-act="resume">● Reprendre l’enregistrement</button><button class="btn" style="background:#2a2745" data-act="finish">Terminer</button></div>`
 : `<div class="ctl"><button data-act="mark"><span>${ic.flag}</span>Repère</button><button class="main" data-act="pause"><span>${S.paused ? ic.play : ic.pause}</span>${S.paused ? 'Reprendre' : 'Pause'}</button><button data-act="finish"><span>${ic.stop}</span>Terminer</button></div>`}`;

const jobBox = () => `<div class="card pad"><b id="job-step">${esc(Reel.job.step)}</b><div class="progress"><i></i></div><p class="small mut">Calcul sur cet appareil. Gardez cette page ouverte.</p><button class="btn soft" data-act="jobStop">Arrêter</button></div>`;
const choose = (kind) => { const m = modelName(kind, Reel.settings[kind]); return `<p class="small mut">${m[1]} : ${m[2]}. <button class="textlink" data-go="settings">Changer</button></p>`; };

// Ligne ajoutée au menu d’une interview enregistrée : le modèle de transcription utilisé.
Reel.menuExtra = () => { if (!current()) return ''; const m = modelName('voice', Reel.settings.voice);
  return `<button class="row" data-go="settings"><span style="text-align:left">Modèle de transcription<br><span class="small mut">${m[1]} : ${m[2]}.<br>Téléchargé depuis Internet la première fois. Le son reste sur cet appareil.</span></span>›</button>`; };
V.process = () => {
  const rec = current();
  if (!rec) return demo.process();
  const busy = Reel.job && Reel.job.id === rec.id && Reel.job.kind === 'transcribe';
  return `${nav('home', `<button class="sift" data-act="menu" aria-label="Menu de l’interview" style="margin:0">${ic.gear}</button>`)}<div class="scroll"><div style="display:flex;align-items:center;gap:10px"><button class="headcard" data-act="meta" aria-label="Infos de l’interview" style="flex:1;min-width:0"><span class="pic"><img src="${DATA[S.cur][9]}" alt=""></span><span class="txt"><span class="subject">${esc(DATA[S.cur][1])}</span><span class="who">${esc(DATA[S.cur][0])}</span><span class="meta">${DATA[S.cur][3]} · ${DATA[S.cur][4]}</span></span></button><button class="round" data-act="delHere" aria-label="Supprimer cette interview" style="flex:none;color:var(--rec)">${ic.trash}</button></div>
  ${player(rec)}${message()}
  ${busy ? jobBox() : `<h3>Langue parlée</h3><div class="chips"><button class="${rec.lang === 'french' ? 'on' : ''}" data-act="lang" data-v="french">Français</button><button class="${rec.lang === 'english' ? 'on' : ''}" data-act="lang" data-v="english">Anglais</button></div>
  <button class="btn" data-act="transcribe" style="margin-top:16px">${rec.partial && (rec.partial.done || rec.partial.part) ? 'Reprendre la transcription là où elle s’est arrêtée' : rec.segs.length ? 'Retranscrire' : 'Transcrire'}</button>
  <button class="btn soft" data-act="later" style="margin-top:8px">Transcrire plus tard sur l’ordinateur</button>
  ${rec.segs.length ? '<p class="small mut">Les corrections actuelles seront remplacées à la fin du calcul.</p><button class="btn soft" data-go="text">Voir la transcription</button>' : ''}`}
  <button class="btn soft" data-act="again" style="margin-top:8px">Reprendre l’enregistrement</button></div>`;
};

function player(rec) {
  const part = Reel.part && Reel.part.id === rec.id ? Reel.part.k : 0;
  const total = (rec.parts[part] ? rec.parts[part].ms : 0) / 1000;
  const a = Lecteur.key === rec.id + '/' + part ? Lecteur.audio : null;
  const at = a ? a.currentTime : 0;
  return `${rec.parts.length > 1 ? `<div class="chips parts">${rec.parts.map((p, k) => `<button class="${k === part ? 'on' : ''}" data-act="part" data-i="${k}">Partie ${k + 1}</button>`).join('')}</div>` : ''}
  <div class="player real"><button data-act="play" aria-label="${a && !a.paused ? 'Pause' : 'Écouter'}">${a && !a.paused ? ic.pause : ic.play}</button><input id="seek" type="range" min="0" max="${total.toFixed(1)}" step="0.1" value="${at}" aria-label="Position"><span class="small mut" id="pos">${mmss(at)} / ${mmss(total)}</span></div>`;
}
Reel.player = player;
Reel.trio = rec => Reel.job && Reel.job.id === rec.id ? '' : trio(rec.ready, true);
Reel.tools = rec => {
  const busy = Reel.job && Reel.job.id === rec.id;
  const marks = rec.marks.length ? `<div class="chips tools2">${rec.marks.map((m, k) => `<button data-act="markPlay" data-i="${k}" aria-label="Écouter le repère ${k + 1}">⚑ ${mmss(m / 1000)}</button>`).join('')}</div>` : '';
  const timing = rec.timing ? `<p class="small mut">${esc(rec.timing)}</p>` : '';
  return `${message()}${marks}${timing}${busy ? jobBox() : `${rec.lang === 'english' && rec.segs.some(g => !g.fr) ? '<div class="chips tools2"><button data-act="translate">Traduire en français (≈ 80 Mo)</button></div>' : ''}`}`;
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
  ${Object.entries(rec.ai).map(([k, r]) => `<h3>${TASKS[k][0]} · ${r.model}</h3><div class="card pad"><div class="answer">${k === 'citations' ? checkQuotes(r.text, rec) : esc(r.text)}</div>${k === 'titre' ? '<button class="textlink" data-act="useTitle">Utiliser ce titre</button>' : ''}</div>`).join('')}</div>`;
};

V.settings = () => {
  // Le nom technique du modèle reste dans le « i » ; la ligne dit seulement sa taille et ce qu'on peut en attendre.
  const group = (kind, title) => `<h3 class="section">${title}</h3><div class="card">${MODELS[kind].map(m => `<button class="row" data-act="model" data-kind="${kind}" data-v="${m[0]}"><span style="text-align:left"><b>${m[1]}</b><br><span class="small mut">${m[2].split(' · ').slice(1).join(' · ')}</span></span><span>${Reel.settings[kind] === m[0] ? '✓' : ''}</span></button>`).join('')}</div>`;
  const sw = (on, act, label) => `<button class="sw ${on ? 'on' : ''}" data-act="${act}" aria-label="${label}"></button>`;
  return `<div class="news"><div class="scroll"><h1 style="margin-top:10px">Réglages<button class="infobtn" data-act="info" aria-label="À propos des calculs" aria-expanded="${!!Reel.info}">i</button></h1>
  ${Reel.info ? '<p class="small mut" style="margin-top:6px">Tout est calculé sur cet appareil. Les modèles, gratuits et open source, sont téléchargés à la première utilisation : Whisper (base, small ou large-v3-turbo) pour la transcription, Qwen 2.5 (0,5B ou 1,5B) pour l’analyse.</p>' : ''}
  ${group('voice', 'Transcription')}${group('text', 'Analyse du texte')}
  <h3 class="section">Enregistrements</h3><div class="card"><label class="row" style="cursor:pointer"><span>Importer un enregistrement<br><span class="small mut">Un fichier audio fait ailleurs</span></span><span>↑</span><input id="import" type="file" accept="audio/*,.m4a,.mp4,.webm,.wav,.mp3" hidden></label></div>
  <h3 class="section">Affichage</h3><div class="card"><div class="row"><span>Photo du lieu depuis Wikipédia<br><span class="small mut">Envoie seulement le nom du lieu</span></span>${sw(Reel.settings.places, 'places', 'Photo du lieu')}</div><div class="row"><span>Interviews de démonstration<br><span class="small mut">Textes inventés</span></span>${sw(Reel.examples, 'examples', 'Exemples')}</div><div class="row"><span>Mode sombre</span>${sw(document.body.classList.contains('dark'), 'dark', 'Mode sombre')}</div></div></div>${tabs('settings')}</div>`;
};

const demoSheet = sheet;
sheet = () => {
  const k = S.sheet, rec = current();
  const wrap = h => `<div class="sheet" data-act="close"><div data-act="none"><div class="grab"></div><button class="xclose" data-act="close2" aria-label="Fermer">✕</button>${h}</div></div>`;
  if (k && k.t === 'error') return wrap(`<h2>Micro indisponible</h2><p class="mut" style="margin:8px 0 16px">${esc(k.text)}</p><button class="btn" data-act="close2">Compris</button>`);
  if (k && k.t === 'later' && rec) return wrap(`<h2>Transcrire sur l’ordinateur</h2><p class="mut" style="margin:8px 0 14px">1. Exportez l’audio vers l’ordinateur (AirDrop, Mail ou Fichiers).<br>2. Sur l’ordinateur, ouvrez À Voix Haute, puis Réglages → « Importer un enregistrement ».<br>3. Lancez la transcription là-bas : elle y est plus rapide et plus sûre.</p><button class="btn" data-act="file" data-v="audio">Exporter l’audio</button>`);
  if (k && k.t === 'export' && !rec) {
    const row = (v, label) => `<button class="row" data-act="file" data-v="${v}"><span>${label}</span>↓</button>`;
    return wrap(`<h2>Exporter</h2><div class="card" style="margin-top:12px"><button class="row" data-go="word"><span>Aperçu du document Word</span>›</button></div><div class="card" style="margin-top:12px">${row('docx', 'Document Word (.docx)')}${row('txt', 'Texte simple (.txt)')}</div><p class="small mut center">Démonstration : texte inventé, sans enregistrement audio.</p>`);
  }
  if (k && k.t === 'export' && rec) {
    const row = (attributes, label, sign) => `<button class="row" ${attributes}><span>${label}</span>${sign}</button>`;
    return wrap(`<h2>Exporter</h2>${rec.segs.length ? `<div class="card" style="margin-top:12px">${row('data-go="word"', 'Aperçu du document Word', '›')}</div>` : ''}
    <div class="card" style="margin-top:12px">${rec.segs.length ? row('data-act="file" data-v="docx"', 'Document Word (.docx)', '↓') + row('data-act="file" data-v="txt"', 'Texte simple (.txt)', '↓') : ''}${row('data-act="file" data-v="audio"', `Audio (${rec.parts.length} fichier${rec.parts.length > 1 ? 's' : ''})`, '↓')}</div><p class="small mut center">Les fichiers arrivent dans Téléchargements. Ils ne sont plus protégés par l’application.</p>`);
  }
  return demoSheet();
};

async function exportFile(rec, kind) {
  const stem = (rec.meta[1].replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || 'interview').slice(0, 60);
  const intro = `${rec.meta[0]} · ${rec.meta[2]} · ${new Date(rec.id).toLocaleString('fr-FR')} · ${short(rec.ms)}`;
  if (kind === 'audio') {
    const files = [];
    for (let k = 0; k < rec.parts.length; k++) {
      const blob = await Base.audio(rec, k);
      if (blob) files.push(new File([blob], `${stem}-partie-${k + 1}.${blob.type.includes('webm') ? 'webm' : blob.type.includes('wav') ? 'wav' : blob.type.includes('mpeg') ? 'mp3' : 'm4a'}`, { type: blob.type }));
    }
    if (navigator.canShare && navigator.canShare({ files })) {
      try { await navigator.share({ files }); return; } catch (e) { if (e.name === 'AbortError') return; }
    }
    files.forEach(f => Fichiers.download(f, f.name));
  } else if (kind === 'docx') Fichiers.download(Fichiers.docx(rec.meta[1], intro, rec.segs, rec.names), stem + '.docx');
  else Fichiers.download(new Blob([Fichiers.text(rec.meta[1], intro, rec.segs, rec.names)], { type: 'text/plain;charset=utf-8' }), `${stem}.${kind}`);
}

// Importe un fichier audio (par exemple enregistré sur le téléphone) comme une nouvelle interview.
async function importAudio(file) {
  const id = Date.now();
  const rec = { id, meta: ['À préciser : interlocuteur', file.name.replace(/\.[^.]+$/, '').slice(0, 80) || 'Enregistrement importé', 'À préciser : lieu'],
    names: ['Vous', 'Interlocuteur', 'Voix 3'], parts: [{ type: file.type || 'audio/mp4', ms: 0 }], ms: 0, segs: [], marks: [], lang: 'french', ai: {}, done: true };
  try {
    const a = new Audio(URL.createObjectURL(file));
    await new Promise(ok => { a.onloadedmetadata = a.onerror = ok; setTimeout(ok, 3000); });
    if (isFinite(a.duration) && a.duration > 0) rec.ms = rec.parts[0].ms = Math.round(a.duration * 1000);
  } catch (e) { /* durée inconnue : elle sera mesurée à la transcription */ }
  await Base.chunk({ id, part: 0, n: 0, data: await file.arrayBuffer() });
  await Base.save(rec);
  DATA.unshift(row(rec)); talks.unshift(rec.segs);
  Object.assign(S, { cur: 0, segs: talks[0], names: [...rec.names], screen: 'process', sheet: null });
  Reel.warn = ''; draw();
}
document.addEventListener('change', e => { if (e.target.id === 'import' && e.target.files[0]) importAudio(e.target.files[0]).catch(fail); });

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
  if (Reel.busy) return true;
  const rec = current(), done = p => { Reel.busy = true; Promise.resolve(p).catch(fail).finally(() => { Reel.busy = false; }); return true; };
  if (a === 'start') return done(record(null, true));
  if (a === 'quick') return done(record(null, false));
  if (a === 'again' && rec) return done(record(rec, true));
  if (a === 'back') { S.screen = 'record'; draw(); return true; }
  if (a === 'pause') { if (S.paused) Micro.resume(); else Micro.pause(); S.paused = !S.paused; draw(); return true; }
  if (a === 'stop') return done(Micro.close().then(() => { S.stopped = true; draw(); }));
  if (a === 'resume') return done(record(Micro.r.interview, S.agreed));
  if (a === 'finish') return done(finish());
  if (a === 'mark') { Micro.r.interview.marks.push(Micro.r.before + Micro.elapsed(Micro.r)); }
  if (a === 'discardYes') {
    // « live » : la demande vient de l’enregistrement en cours (son écran ou son bandeau), pas d’une interview ouverte.
    if (S.sheet && S.sheet.live && Micro.r) { const id = Micro.r.interview.id; return done(Micro.close().then(() => { Micro.r = null; S.live = false; S.stopped = false; return remove(id); })); }
    if (rec) return done(remove(rec.id));
  }
  if (a === 'delYes' && DATA[i] && DATA[i].rec) {
    if (Micro.r && Micro.r.interview.id === DATA[i].rec.id) return done(Micro.close().then(() => { Micro.r = null; S.live = false; return remove(DATA[i].rec.id); }));
    return done(remove(DATA[i].rec.id));
  }
  if (a === 'open' && DATA[i].rec) {
    const r = DATA[i].rec;
    Object.assign(S, { cur: i, segs: talks[i], names: [...r.names], sel: null, hit: 0, sheet: null, find: norm(S.q.trim()).length > 2 ? S.q.trim() : '', screen: r.segs.length ? 'text' : 'process' });
    Reel.warn = ''; draw(); return true;
  }
  if (a === 'info') { Reel.info = !Reel.info; draw(); return true; }
  if (a === 'places') { Reel.settings.places = !Reel.settings.places; remember(); draw(); return true; }
  if (a === 'examples') { showExamples(!Reel.examples); Reel.settings.demo = Reel.examples; remember(); draw(); return true; }
  if (a === 'model') { Reel.settings[el.dataset.kind] = el.dataset.v; remember(); draw(); return true; }
  if (a === 'jobStop') { stopJob('Calcul arrêté.'); draw(); return true; }
  if (a === 'file' && !rec) {
    const d = DATA[S.cur], stem = d[1].replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '').slice(0, 60), intro = `${d[0]} · ${d[2]} · ${d[3]} · ${d[4]}`;
    Fichiers.download(el.dataset.v === 'docx' ? Fichiers.docx(d[1], intro, S.segs, S.names) : new Blob([Fichiers.text(d[1], intro, S.segs, S.names)], { type: 'text/plain;charset=utf-8' }), `${stem}.${el.dataset.v}`);
    return true;
  }
  if (!rec) return false;
  if (a === 'transcribe') return done(transcribe(rec));
  if (a === 'later') { S.sheet = { t: 'later' }; draw(); return true; }
  if (a === 'translate') { translate(rec); return true; }
  if (a === 'ai') { analyse(rec, el.dataset.v); return true; }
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
    if (r.error) saved.textContent = 'Attention : la sauvegarde a échoué (stockage plein ?).';
    else if (r.saved) saved.textContent = `Sauvegardé il y a ${Math.round((Date.now() - r.saved) / 1000)} s`;
  }
  if (sound && Date.now() - heard > 5000) sound.textContent = 'Aucun son détecté : vérifiez le micro.';
}, 150);

document.addEventListener('visibilitychange', () => {
  if (Micro.r && !Micro.r.closed && document.visibilityState === 'hidden') { if (Micro.r.recorder.state === 'recording') Micro.r.recorder.requestData(); }
  else if (Micro.r && !Micro.r.closed) Micro.awake();
});
addEventListener('beforeunload', e => { if ((Micro.r && !Micro.r.closed) || Reel.job) { e.preventDefault(); e.returnValue = ''; } });

// Au démarrage : retrouver les interviews enregistrées, y compris après une fermeture brutale.
Reel.ready = (async () => {
  try {
    await Base.open();
    await Base.recover();
    const saved = (await Base.all()).sort((a, b) => a.id - b.id);
    for (const rec of saved) { DATA.unshift(row(rec)); talks.unshift(rec.segs); }
    showExamples(!!Reel.settings.demo);
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  } catch (e) {
    S.sheet = { t: 'error', text: 'Ce navigateur ne permet pas de sauvegarder. N’enregistrez rien ici.' };
  }
  draw();
})();
