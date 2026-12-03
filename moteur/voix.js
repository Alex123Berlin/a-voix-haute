'use strict';
// QUI PARLE ? Deux rôles dans ce seul fichier :
//  1. dans la page : montrer qu'une voix devinée est une PROPOSITION, la faire valider, le dire dans les exports ;
//  2. dans un « worker » (un calcul à l'écart de l'écran) : écouter les voix SUR L'APPAREIL, en plus du texte de Groq.
// Le son n'est envoyé nulle part. Deux fichiers sont téléchargés une seule fois, au premier clic, puis gardés :
//  - ONNX Runtime Web 1.22.0 (Microsoft, licence MIT) : fait tourner le modèle, 11 Mo ;
//  - WeSpeaker ResNet34-LM (licence CC BY 4.0 ; WeSpeaker, données VoxCeleb ; conversion onnx-community) : 6,7 Mo.
(() => {
const ROOT = typeof self !== 'undefined' ? self : globalThis;
const PAGE = typeof document !== 'undefined';
const RATE = 16000;

// ---------- Calculs (aucun écran, aucun réseau) ----------
// Banc de filtres attendu par WeSpeaker : 80 bandes, fenêtre de Hamming de 25 ms tous les 10 ms.
const N = 512, L = 400, H = 160, M = 80;
let T80 = null;
function tables() {
  if (T80) return T80;
  const mel = f => 1127 * Math.log(1 + f / 700), lo = mel(20), d = (mel(8000) - lo) / (M + 1), bank = [];
  for (let m = 0; m < M; m++) {
    const a = lo + m * d, b = a + d, c = b + d, w = []; let first = -1;
    for (let k = 0; k < N / 2; k++) { const f = mel(k * RATE / N); if (f > a && f < c) { if (first < 0) first = k; w.push(f <= b ? (f - a) / d : (c - f) / d); } }
    bank.push([first, Float32Array.from(w)]);
  }
  const rev = new Uint16Array(N);
  for (let i = 0, j = 0; i < N; i++) { rev[i] = j; let b = N >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; }
  return T80 = { bank, rev, win: Float32Array.from({ length: L }, (_, i) => 0.54 - 0.46 * Math.cos(2 * Math.PI * i / (L - 1))),
    cos: Float32Array.from({ length: N / 2 }, (_, i) => Math.cos(2 * Math.PI * i / N)), sin: Float32Array.from({ length: N / 2 }, (_, i) => -Math.sin(2 * Math.PI * i / N)) };
}
function fbank(x) {
  const { bank, rev, win, cos, sin } = tables(), T = Math.max(0, 1 + Math.floor((x.length - L) / H));
  const out = new Float32Array(T * M), re = new Float32Array(N), im = new Float32Array(N), fr = new Float32Array(L);
  for (let t = 0; t < T; t++) {
    let m = 0; for (let i = 0; i < L; i++) m += x[t * H + i]; m /= L;
    for (let i = 0; i < L; i++) fr[i] = (x[t * H + i] - m) * 32768;
    for (let i = L - 1; i > 0; i--) fr[i] -= 0.97 * fr[i - 1];
    fr[0] -= 0.97 * fr[0];
    re.fill(0); im.fill(0); for (let i = 0; i < L; i++) re[rev[i]] = fr[i] * win[i];
    for (let s = 2; s <= N; s <<= 1) for (let i = 0, h = s >> 1, q = N / s; i < N; i += s) for (let k = 0; k < h; k++) {
      const c = cos[k * q], d = sin[k * q], a = i + k, b = a + h, u = re[b] * c - im[b] * d, v = re[b] * d + im[b] * c;
      re[b] = re[a] - u; im[b] = im[a] - v; re[a] += u; im[a] += v;
    }
    for (let b = 0; b < M; b++) { const [f, w] = bank[b]; let e = 0; for (let k = 0; k < w.length; k++) e += w[k] * (re[f + k] ** 2 + im[f + k] ** 2); out[t * M + b] = Math.log(Math.max(e, 1.1920929e-7)); }
  }
  for (let b = 0; b < M; b++) { let m = 0; for (let t = 0; t < T; t++) m += out[t * M + b]; m /= T || 1; for (let t = 0; t < T; t++) out[t * M + b] -= m; }
  return { T, data: out };
}
const dot = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; };
const unit = v => { let n = 0; for (const q of v) n += q * q; n = Math.sqrt(n) || 1; return v.map(q => q / n); };

// ---------- Heure de chaque mot ----------
// Groq ne rend pas toujours autant de mots que le texte en contient (« aujourd’hui », traits d’union). On suit les lettres,
// pas les mots. Sans heures utilisables : rien (l'heure sera estimée d'après la longueur du texte).
const flat = v => String(v).normalize('NFD').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
function heures(text, words) {
  const list = text.trim().split(/\s+/), at = [];
  for (const w of words || []) { const n = flat(w.word || '').length; for (let k = 0; k < n; k++) at.push(w.start + (Math.max(w.end || 0, w.start) - w.start) * k / n); }
  const total = list.reduce((s, w) => s + flat(w).length, 0);
  if (!total || Math.abs(at.length - total) > Math.max(2, total * 0.06)) return undefined;
  let n = 0;
  return list.map(w => { const t = at[Math.min(at.length - 1, Math.round(n * at.length / total))]; n += flat(w).length; return Math.round(t * 100) / 100; });
}
// Met bout à bout les mots d'une partie : { i : passage, k : rang du mot, t : heure, e : fin estimée, fin : fin de phrase }.
function mots(segs, part, length) {
  const out = [];
  segs.forEach((g, i) => {
    if ((g.part || 0) !== part || g.start === undefined || !g.x.trim()) return;
    const list = g.x.trim().split(/\s+/), next = segs.slice(i + 1, i + 4).find(n => n.part === g.part && n.start > g.start);
    const end = Math.min(length, g.e > g.start ? g.e : next ? next.start : g.start + list.length * 0.4);
    const exact = g.w && g.w.length === list.length ? g.w : null, total = list.reduce((s, w) => s + w.length + 1, 0);
    let n = 0;
    list.forEach((w, k) => {
      out.push({ i, k, tiret: /^[-–—]($|\p{Lu})/u.test(w), t: exact ? g.w[k] : g.start + (end - g.start) * n / total, fin: k === list.length - 1 || /[.!?…]["»”’')\]]*$/.test(w), max: end });
      n += w.length + 1;
    });
  });
  out.forEach((w, k) => { const nx = out[k + 1]; w.e = nx && nx.t > w.t ? Math.min(nx.t, w.fin ? Math.max(w.t + 0.2, w.max) : nx.t) : Math.min(length, w.t + 0.5); });
  return out;
}
// Groupe les mots en « souffles » : on coupe à la fin d'une phrase, à un silence, et au plus tard toutes les 3 secondes.
const SOUFFLE = 3;
function souffles(words) {
  const out = []; let cur = null;
  words.forEach((w, k) => {
    if (cur && (w.t - words[k - 1].e > 0.35 || words[k - 1].fin || w.tiret || w.e - cur.a > SOUFFLE)) cur = null;
    // « tiret » : Whisper écrit parfois « - » devant une nouvelle réplique.
    // « milieu » : coupé seulement parce que trop long ; un changement de voix y est peu probable.
    if (!cur) { const p = words[k - 1]; out.push(cur = { a: w.t, b: w.e, from: k, to: k, tiret: w.tiret, milieu: !!p && !p.fin && !w.tiret && w.t - p.e <= 0.35 }); }
    cur.b = Math.max(cur.a + 0.1, w.e); cur.to = k;
  });
  return out;
}
// ---------- Deux groupes de voix ----------
// E : une empreinte (256 nombres) par souffle ; D : sa durée. Les souffles courts sont trop flous pour former les groupes,
// ils sont seulement rangés ensuite. Regroupement de proche en proche, puis resserrement sur les exemples les plus nets.
function deuxVoix(E, D, cap = 400) {
  let idx = E.map((_, i) => i).filter(i => D[i] >= 1.2);
  if (idx.length < 8) idx = E.map((_, i) => i).filter(i => D[i] >= 0.6);
  if (idx.length < 4) return null;
  const mean = list => { const m = new Float32Array(E[0].length); for (const i of list) for (let k = 0; k < m.length; k++) m[k] += E[i][k] * D[i]; return unit(m); };
  const step = Math.max(1, idx.length / cap), I = []; for (let a = 0; a < idx.length; a += step) I.push(idx[Math.floor(a)]);
  const n = I.length, S = I.map(i => Float32Array.from(I, j => dot(E[i], E[j]))), mem = I.map(i => [i]), on = I.map(() => true), min = Math.max(2, 0.03 * n);
  let pair = null;
  for (let left = n; left > 1; left--) {
    let b = -2, p = 0, q = 0;
    for (let i = 0; i < n; i++) if (on[i]) for (let j = i + 1; j < n; j++) if (on[j] && S[i][j] > b) { b = S[i][j]; p = i; q = j; }
    const big = mem.filter((m, i) => on[i] && m.length >= min);
    if (big.length >= 2) pair = big.sort((x, y) => y.length - x.length).slice(0, 2).map(m => [...m]);
    for (let k = 0; k < n; k++) if (on[k] && k !== p && k !== q) S[p][k] = S[k][p] = (S[p][k] * mem[p].length + S[q][k] * mem[q].length) / (mem[p].length + mem[q].length);
    mem[p] = mem[p].concat(mem[q]); on[q] = false;
  }
  if (!pair) return null;
  let c = pair.map(mean);
  for (let it = 0; it < 8; it++) {
    const d = idx.map(i => dot(c[0], E[i]) - dot(c[1], E[i]));
    c = [0, 1].map(j => { const a = idx.map((i, k) => [j ? -d[k] : d[k], i]).filter(v => v[0] > 0).sort((x, y) => y[0] - x[0]); return a.length < 3 ? c[j] : mean(a.slice(0, Math.max(3, Math.ceil(a.length * 0.6))).map(v => v[1])); });
  }
  return { c, ecart: 1 - dot(c[0], c[1]) };
}
// Range chaque souffle dans l'une des deux voix ; changer de voix « coûte » un peu, surtout pour un souffle très court.
const COUT = 0.12;
// En dessous de cet écart, on n'entend sans doute qu'une seule voix. Mesuré le 3 déc. 2026 sur 11 interviews : deux
// personnes, même de hauteur proche, 0,66 à 1,02 ; l'invité seul 0,23 à 0,41 (moins net sur très peu de paroles).
const ECART = 0.5;
function ranger(E, D, c, part, milieu = [], tiret = []) {
  const n = E.length, cost = [], back = [];
  for (let i = 0; i < n; i++) {
    const s = (dot(c[0], E[i]) - dot(c[1], E[i])) * Math.min(1.5, Math.max(0.3, D[i])), own = [-s / 2, s / 2], free = i === 0 || part[i] !== part[i - 1];
    back.push([0, 0]); cost.push([0, 1].map(j => { if (free && i === 0) return own[j]; const stay = cost[i - 1][j], move = cost[i - 1][1 - j] + (free ? 0 : tiret[i] ? 0 : milieu[i] ? COUT * 3 : COUT); back[i][j] = stay <= move ? j : 1 - j; return Math.min(stay, move) + own[j]; }));
  }
  const lab = new Array(n); let j = n && cost[n - 1][0] <= cost[n - 1][1] ? 0 : 1;
  for (let i = n - 1; i >= 0; i--) { lab[i] = j; j = back[i][j]; }
  return lab;
}
// ---------- Du calcul aux passages ----------
// parts : pour chaque partie écoutée { part, words, units, E }. Rend les nouveaux passages, ou null si deux voix ne se
// distinguent pas. Un passage déjà validé par la personne n'est jamais touché.
function proposer(segs, parts) {
  const E = [], D = [], P = [], W = [], Q = [], Z = [];
  for (const p of parts) p.units.forEach((u, k) => { E.push(p.E[k]); D.push(u.b - u.a); P.push(p.part); Q.push(u.milieu); Z.push(u.tiret); W.push(p.words.slice(u.from, u.to + 1)); });
  const two = deuxVoix(E, D);
  if (!two || two.ecart < ECART) return null;
  const lab = ranger(E, D, two.c, P, Q, Z);
  // Voix n° 1 = celle qui pose, en proportion, le plus de questions ; à égalité, celle qui parle le moins.
  const ask = [0, 0], time = [0, 0];
  lab.forEach((v, i) => { const w = W[i][W[i].length - 1], word = segs[w.i].x.trim().split(/\s+/)[w.k]; time[v] += D[i]; if (w.fin && /\?/.test(word)) ask[v]++; });
  const rate = [0, 1].map(v => ask[v] / Math.max(1, time[v])), first = rate[0] === rate[1] ? (time[0] <= time[1] ? 0 : 1) : rate[0] > rate[1] ? 0 : 1;
  const voice = new Map(); lab.forEach((v, i) => W[i].forEach(w => voice.set(w.i + ':' + w.k, v === first ? 0 : 1)));
  const out = [];
  segs.forEach((g, i) => {
    const list = g.x.trim().split(/\s+/), v = list.map((_, k) => voice.get(i + ':' + k));
    if (g.ok || v[0] === undefined) return void out.push(g);
    const runs = []; v.forEach((s, k) => { if (s === undefined) s = runs.length ? runs[runs.length - 1].s : v[0]; if (!runs.length || runs[runs.length - 1].s !== s) runs.push({ s, from: k, to: k }); else runs[runs.length - 1].to = k; });
    const all = parts.find(p => p.part === (g.part || 0)).words.filter(w => w.i === i);
    // Une seule voix, ou un texte corrigé pendant l'écoute (les heures ne collent plus) : pas de découpe.
    if (runs.length === 1 || all.length !== list.length) return void out.push(Object.assign(g, { s: v.filter(q => q === 0).length * 2 >= v.filter(q => q !== undefined).length ? 0 : 1 }));
    runs.forEach((r, n) => {
      const x = list.slice(r.from, r.to + 1).join(' ').replace(/^[-–—]\s*(?=\p{Lu})/u, ''), start = n ? Math.round(all[r.from].t * 100) / 100 : g.start;
      const piece = { ...g, s: r.s, x, start, e: n < runs.length - 1 ? all[r.to + 1].t : g.e, fr: undefined };
      if (g.w && g.w.length === list.length && x.split(/\s+/).length === r.to - r.from + 1) piece.w = g.w.slice(r.from, r.to + 1); else delete piece.w;
      if (n) { delete piece.ch; piece.t = null; }
      if (x && /[\p{L}\p{N}]/u.test(x)) out.push(piece);
    });
  });
  return { segs: out, ecart: two.ecart, lab, E, D };
}
const Calcul = { fbank, heures, mots, souffles, deuxVoix, ranger, proposer, dot, unit };

// ---------- Le worker : empreintes des voix, une partie à la fois ----------
const ORT = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.22.0/dist/';
const FILES = {
  outil: { url: ORT + 'ort.wasm.min.mjs', sha: '6ef726f355b791129f7ddf3f62e7877a16b9b777abe87004b8ab306e6b9cf265', mo: 0.1 },
  colle: { url: ORT + 'ort-wasm-simd-threaded.mjs', sha: '30dd851d9c00622940500f71ddd2ff8820c5cb65270816080175b958705385a8', mo: 0.1 },
  wasm: { url: ORT + 'ort-wasm-simd-threaded.wasm', sha: '71aef04959c5c1b6de461b6538e2058e306610034a85aad2742d0c7fd4533fe4', mo: 11.2 },
  modele: { url: 'https://huggingface.co/onnx-community/wespeaker-voxceleb-resnet34-LM/resolve/6a61a1833ff2583aabeba044f5c8221f00b67ceb/onnx/model_quantized.onnx', sha: 'f73f647730ae440ae411c2241290f42ff5b2106dd3176c897fe6fbb1950d5393', mo: 6.7 }
};
// Téléchargé une fois, gardé dans le cache du navigateur, et refusé si le fichier n'est pas exactement celui attendu.
async function fichier(name, say) {
  const f = FILES[name]; let store = null, r = null;
  try { store = await caches.open('avh-voix-1'); r = await store.match(f.url); } catch (e) { /* sans cache : téléchargé à chaque fois */ }
  const known = !!r;
  if (!r) { say(`Téléchargement, la première fois seulement (${Math.round(FILES.wasm.mo + FILES.modele.mo)} Mo)…`); r = await fetch(f.url); if (!r.ok) throw new Error(`fichier indisponible (${r.status})`); }
  const data = await r.arrayBuffer();
  const sha = [...new Uint8Array(await crypto.subtle.digest('SHA-256', data))].map(b => b.toString(16).padStart(2, '0')).join('');
  if (sha !== f.sha) { if (store) await store.delete(f.url); throw new Error('un fichier téléchargé n’est pas celui attendu'); }
  if (store && !known) await store.put(f.url, new Response(data)).catch(() => {});
  return data;
}
async function ouvrir(say) {
  const outil = await fichier('outil', say); await fichier('colle', say); const wasm = await fichier('wasm', say), modele = await fichier('modele', say);
  say('Préparation…');
  const ort = await import(URL.createObjectURL(new Blob([outil], { type: 'text/javascript' })));
  ort.env.wasm.numThreads = 1; ort.env.wasm.wasmBinary = wasm; 
  // « colle » doit être chargé depuis son adresse (il plante, sans message, depuis la mémoire) : le contrôle ci-dessus
  // porte sur une copie. L'adresse est à version fixe, mais ce fichier-là n'est donc pas protégé contre une altération du site.
  ort.env.wasm.wasmPaths = { mjs: FILES.colle.url };
  const session = await ort.InferenceSession.create(new Uint8Array(modele), { executionProviders: ['wasm'], enableMemPattern: false });
  return async x => {
    const f = fbank(x), r = await session.run({ input_features: new ort.Tensor('float32', f.data, [1, f.T, M]) });
    return unit(Float32Array.from(r.last_hidden_state.data));
  };
}
// Le morceau de son d'un souffle : au moins 1 seconde (un « oui » seul ne suffit pas), arrondi à la demi-seconde.
function morceau(samples, a, b) {
  const want = Math.ceil(Math.max(1, b - a) * 2) / 2, mid = (a + b) / 2, size = Math.min(samples.length, Math.round(want * RATE));
  const from = Math.max(0, Math.min(samples.length - size, Math.round((mid - want / 2) * RATE)));
  return samples.subarray(from, from + size);
}
Calcul.morceau = morceau;
if (!PAGE && typeof WorkerGlobalScope !== 'undefined') {
  let empreinte = null;
  const say = step => postMessage({ step });
  // Une erreur perdue dans l'outil laisserait l'écran sur « Préparation… » sans fin : elle est toujours signalée.
  addEventListener('unhandledrejection', e => postMessage({ error: String((e.reason && e.reason.message) || e.reason) }));
  onmessage = async ({ data }) => {
    try {
      if (data.open) { empreinte = await ouvrir(say); return postMessage({ opened: true }); }
      const { samples, units } = data, out = new Float32Array(units.length * 256);
      for (let k = 0; k < units.length; k++) {
        out.set(await empreinte(morceau(samples, units[k].a, units[k].b)), k * 256);
        if (k % 10 === 0) postMessage({ done: k, total: units.length });
      }
      postMessage({ prints: out }, [out.buffer]);
    } catch (e) { postMessage({ error: String((e && e.message) || e) }); }
  };
  return;
}
ROOT.VoixCalcul = Calcul;
if (!PAGE) return;

// ======================================================================================================================
// DANS LA PAGE
// ======================================================================================================================
const CRASH = 'avh.voix', CRASHES = 'avh.voix.n';
const Voix = window.Voix = { heures, open: null, undo: null };
// Trace d'une écoute coupée (page fermée par le téléphone). Deux fois de suite : l'écoute automatique est désactivée.
let coupe = 0; try { if (localStorage.getItem(CRASH)) { coupe = +(localStorage.getItem(CRASHES) || 0) + 1; localStorage.setItem(CRASHES, coupe); localStorage.removeItem(CRASH); } } catch (e) { /* sans mémoire */ }
const garde = v => { try { v ? localStorage.setItem(CRASH, v) : localStorage.removeItem(CRASH); } catch (e) { /* sans mémoire */ } };

// Une voix est « à vérifier » tant qu'elle a été devinée (rec.guessed) et que la personne n'a pas validé le passage (g.ok).
// Une ancienne interview n'a pas de « ok » : toutes ses voix devinées sont donc à vérifier.
const douteux = (rec, g) => !!(rec && rec.guessed && !g.ok);
const reste = rec => rec.segs.filter(g => douteux(rec, g)).length;
const passages = n => `${n} passage${n > 1 ? 's' : ''}`;
Voix.doute = g => douteux(current(), g);
Voix.reste = reste;

// ---------- Dans le texte ----------
Voix.marque = (g, i) => Voix.doute(g) ? `<button class="vok" data-act="voixOk" data-i="${i}" aria-label="Voix à vérifier. Toucher si c’est bien ${esc(S.names[g.s])}">✓ Juste</button>` : '';
const compte = n => `reste ${n}`;
const POURQUOI = {
  true: 'La transcription écrit le texte mais ne reconnaît pas les voix. L’application a deviné : un passage qui finit par « ? » va au premier interlocuteur, les autres au deuxième. C’est souvent faux.',
  voix: 'La transcription écrit le texte mais ne reconnaît pas les voix. L’application les a écoutées sur cet appareil et les a rangées en deux groupes. Elle se trompe encore : surtout sur les mots très courts, les voix proches, et s’il y a plus de deux personnes.',
  parts: 'ElevenLabs a écouté les voix, mais séparément dans chaque partie du son : leurs numéros peuvent s’inverser d’une partie à l’autre.'
};
Voix.bandeau = rec => {
  if (Reel.job && Reel.job.id === rec.id) return '';
  const left = reste(rec), undo = Voix.undo && Voix.undo.id === rec.id;
  if (!left) return undo ? '<div class="undo"><span>Toutes les voix sont validées</span><button data-act="voixUndo">↩ Annuler</button></div>' : '';
  const open = Voix.open === rec.id, can = peut(rec);
  return `<div class="vbox" role="group" aria-label="Voix à vérifier"><div class="vtop"><span><b>Voix proposées, à vérifier</b> · <span id="vleft">${compte(left)}</span></span><button class="infobtn" data-act="voixInfo" aria-label="D’où viennent ces voix" aria-expanded="${open}">i</button></div>
  ${open ? `<p class="small" style="margin:6px 0 0">${POURQUOI[rec.guessed] || POURQUOI.true}</p><p class="small" style="margin:6px 0 0">« ✓ Juste » valide un passage. Le carré de couleur change la voix. Tant qu’une voix n’est pas validée, les fichiers exportés le disent.</p>${can && rec.guessed === 'voix' ? '<button class="textlink" data-act="voixEcoute" style="padding:10px 0 2px">Réécouter les voix</button>' : ''}` : ''}
  <div class="vacts"><button data-act="voixNext">Suivant ↓</button><button data-act="voixAll">Tout est juste</button>${can && rec.guessed !== 'voix' ? '<button data-act="voixEcoute">Écouter les voix</button>' : ''}</div></div>`;
};

// ---------- Au choix de la transcription ----------
Voix.choix = () => `<div class="vchoix"><b>Qui parle ?</b><p><b>ElevenLabs</b> reconnaît les voix en les écoutant. Quelques erreurs restent possibles.</p><p><b>Groq</b> ne les reconnaît pas : l’application les propose, vous les vérifiez.</p></div>`;

// ---------- Dans les exports ----------
Voix.export = (rec, intro) => {
  const n = reste(rec);
  if (!n) return { intro, segs: rec.segs };
  return { intro: `${intro}\nAttention : les voix ont été proposées par un logiciel. ${n === rec.segs.length ? 'Aucune n’a été vérifiée' : `${passages(n)} sur ${rec.segs.length} ${n > 1 ? 'n’ont pas été vérifiés' : 'n’a pas été vérifié'}`} : « voix à vérifier » le signale. Ne citez pas sans réécouter.`,
    segs: rec.segs.map(g => douteux(rec, g) ? { ...g, t: `${g.t} · voix à vérifier` } : g) };
};

// ---------- Écoute des voix sur l'appareil ----------
// Après une transcription Groq (donc après un clic sur « Transcrire »), l'écoute suit d'elle-même ; elle s'arrête d'un geste
// et se désactive dans Réglages. Mesuré le 3 déc. 2026 sur 11 vraies interviews en français
// (corpus ESLO, 2 à 3 minutes chacune, texte de Whisper « small ») : passages justes 70 % avec la règle des questions, 92 %
// avec l'écoute ; mots justes 77 % et 97 %. Jamais essayé sur un vrai iPhone.
const auto = () => Reel.settings.ecoute !== false;
Voix.apres = rec => { if (auto() && peut(rec)) setTimeout(() => { if (!Reel.job) Voix.ecouter(rec, true).catch(fail); }, 0); };
Voix.reglage = () => `<h3 class="section">Qui parle, avec Groq<button class="infobtn" data-act="voixAide" aria-label="À quoi sert l’écoute des voix" aria-expanded="${!!Voix.aide}">i</button></h3>${Voix.aide ? '<p class="small mut" style="margin:0 2px 8px">Groq ne reconnaît pas les voix. Après le texte, l’application écoute le son ici même et propose qui parle ; rien n’est envoyé. La première fois, elle télécharge 18 Mo. Gardez la page ouverte : comptez environ un quart d’heure pour une heure de son (mesuré sur un ordinateur) ; le texte, lui, est déjà là. Désactivé : elle devine d’après les questions, avec beaucoup plus d’erreurs. Dans les deux cas, vous vérifiez.<br>Outils : modèle WeSpeaker ResNet34-LM (licence CC BY 4.0) et ONNX Runtime Web (Microsoft, licence MIT).</p>' : ''}<div class="card"><div class="row"><span>Écouter les voix sur cet appareil</span><button class="sw ${auto() ? 'on' : ''}" data-act="voixAuto" role="switch" aria-checked="${auto()}" aria-label="Écouter les voix sur cet appareil"></button></div></div>`;
const LONG = PHONE ? 15 : 60;   // minutes : au-delà, décoder une seule partie prendrait trop de mémoire
const peut = rec => rec.parts.length > 0 && rec.guessed !== 'parts' && rec.segs.some(g => g.start !== undefined) && typeof Worker === 'function' && location.protocol !== 'file:';
Voix.ecouter = async (rec, seul) => {
  const long = rec.parts.findIndex(p => (p.ms || 0) > LONG * 60000);
  if (long >= 0 && seul) return;   // la proposition d'après les questions reste
  if (long >= 0) { Reel.warn = `Écoute impossible ici : un des sons dure plus de ${LONG} minutes d’un seul bloc, trop pour la mémoire. Les voix restent à vérifier à la main.`; return draw(); }
  stopJob(); Reel.warn = ''; Lecteur.stop();
  if (Reel.worker) { Reel.worker.terminate(); Reel.worker = null; }   // libère la mémoire d'un autre modèle
  let worker;
  try { worker = new Worker('moteur/voix.js', { type: 'module' }); } catch (e) { Reel.warn = 'L’écoute des voix n’a pas pu démarrer : ' + e.message; return draw(); }
  const job = Reel.job = { kind: 'voix', id: rec.id, worker, step: 'Préparation…', start: Date.now(), text: '' };
  job.timer = setInterval(showStep, 1000);
  if (navigator.wakeLock) navigator.wakeLock.request('screen').then(l => { if (Reel.job === job) job.lock = l; else l.release().catch(() => {}); }).catch(() => {});
  garde(String(rec.id));
  draw();
  const ask = (message, transfer, until) => new Promise((ok, ko) => {
    worker.onerror = e => ko(new Error(e.message || 'le calcul s’est arrêté'));
    worker.onmessage = ({ data }) => { if (data.error) return ko(new Error(data.error)); if (data.step) { job.step = data.step; showStep(); } if (data.total) { job.step = `Écoute des voix${rec.parts.length > 1 ? ` : partie ${job.part + 1} sur ${rec.parts.length}` : ''} · ${Math.round(100 * data.done / data.total)} %`; showStep(); } if (data[until]) ok(data[until]); };
    worker.postMessage(message, transfer || []);
  });
  try {
    await ask({ open: true }, null, 'opened');
    const heard = [];
    for (let k = 0; k < rec.parts.length; k++) {
      if (Reel.job !== job) return;
      const at = rec.segs.map((g, i) => [g, i]);   // l'ordre des passages au moment de l'écoute
      const blob = await Base.audio(rec, k);
      if (!blob) continue;
      job.part = k; job.step = `Lecture du son${rec.parts.length > 1 ? ` : partie ${k + 1} sur ${rec.parts.length}` : ''}`; showStep();
      let samples = (await pcm(blob)).slice();
      const words = mots(rec.segs, k, samples.length / RATE), units = souffles(words).filter(u => u.b > u.a);
      if (!units.length) continue;
      const sent = samples.buffer, length = samples.length; samples = null;
      const flatE = await ask({ samples: new Float32Array(sent, 0, length), units: units.map(u => ({ a: u.a, b: u.b })) }, [sent], 'prints');
      heard.push({ part: k, words, units, at, E: units.map((_, n) => flatE.subarray(n * 256, n * 256 + 256)) });
    }
    // Une fiche est ouverte : on attend qu'elle soit refermée, pour ne pas effacer ce qui est en train d'être écrit.
    while (S.sheet && Reel.job === job) { job.step = 'Voix écoutées : fermez la fiche pour les afficher'; await new Promise(ok => setTimeout(ok, 400)); }
    if (Reel.job !== job) return;
    // Si le texte a été retouché pendant l'écoute, les repères ne correspondent plus : on ne change rien.
    const same = heard.every(p => p.at.length === rec.segs.length && p.at.every(([g, i]) => rec.segs[i] === g));
    const found = same && heard.length ? proposer(rec.segs, heard) : null;
    stopJob(); try { localStorage.removeItem(CRASHES); } catch (e) { /* sans mémoire */ }
    if (!same) Reel.warn = 'Le texte a été découpé autrement pendant l’écoute : les voix n’ont pas été changées. Relancez l’écoute.';
    else if (!found) Reel.warn = 'L’écoute n’a entendu qu’une seule voix, ou deux voix trop proches. La proposition précédente est gardée.';
    else {
      const offset = k => rec.parts.slice(0, k).reduce((sum, p) => sum + (p.ms || 0), 0) / 1000;
      found.segs.forEach(g => { if (g.t === null) g.t = mmss(offset(g.part || 0) + g.start); });
      const had = rec.segs.filter(g => g.fr).length, lost = had && found.segs.some(g => !g.fr);
      rec.segs.splice(0, rec.segs.length, ...found.segs);
      if (lost) Reel.warn = 'Les voix ont été écoutées. Certains passages ont été découpés : leur traduction est à refaire, avec « Traduire en français ».';
      rec.guessed = 'voix'; Voix.undo = null;
      if (current() === rec) S.sel = null;
      await Base.save(rec); refreshRow(rec);
    }
  } catch (e) {
    if (Reel.job !== job) return;
    stopJob();
    Reel.warn = /fetch|Load failed|NetworkError|indisponible/i.test(e.message) ? 'L’écoute des voix a besoin d’Internet la première fois (18 Mo). Les voix proposées n’ont pas changé.' : 'L’écoute des voix n’a pas pu se faire sur cet appareil. Les voix proposées n’ont pas changé : elles se vérifient à la main.';
    console.warn('Écoute des voix :', e);
  }
  draw();
};
if (coupe) {
  const off = coupe > 1 && auto();
  if (off) { Reel.settings.ecoute = false; remember(); }
  Reel.warn = `La dernière écoute des voix a été interrompue : l’application a été fermée, ou le téléphone a manqué de mémoire. Le texte est gardé. ${off ? 'Comme cela s’est répété, l’écoute est désactivée ; vous pouvez la remettre dans Réglages.' : '« Écouter les voix » la relance.'}`;
}
// Tout arrêt voulu (bouton « Arrêter », autre calcul, suppression) efface la trace : ce n'est pas une panne.
const plainStop = stopJob;
stopJob = note => { if (Reel.job && Reel.job.kind === 'voix') garde(''); plainStop(note); };

// ---------- Gestes ----------
const keep = rec => Base.save(rec).then(() => refreshRow(rec)).catch(fail);
const plainAction = Reel.action;
Reel.action = (a, el, i) => {
  const rec = current();
  if (a === 'voixAuto') { Reel.settings.ecoute = !auto(); remember(); draw(); return true; }
  if (a === 'voixAide') { Voix.aide = !Voix.aide; draw(); return true; }
  if (!/^voix/.test(a) || !rec || Reel.busy) return plainAction(a, el, i);
  if (a === 'voixInfo') { Voix.open = Voix.open === rec.id ? null : rec.id; draw(); return true; }
  if (a === 'voixOk') {
    const g = S.segs[i]; if (!g) return true;
    g.ok = 1; keep(rec);
    // Seuls ce passage et le compteur sont redessinés : la page ne bouge pas sous le doigt.
    const read = document.getElementById('read'), node = read && read.querySelector(`.seg[data-i="${i}"]`), left = document.getElementById('vleft'), n = reste(rec);
    if (!node || !left || !n) draw(); else { node.outerHTML = segHtml(g, i, norm(S.find.trim())); left.textContent = compte(n); }
    return true;
  }
  if (a === 'voixAll') {
    const list = S.segs.filter(g => !g.ok);
    list.forEach(g => { g.ok = 1; }); Voix.undo = { id: rec.id, list };
    keep(rec); draw(); return true;
  }
  if (a === 'voixUndo') { if (Voix.undo) Voix.undo.list.forEach(g => { delete g.ok; }); Voix.undo = null; keep(rec); draw(); return true; }
  if (a === 'voixNext') {
    const read = document.getElementById('read'), top = read.getBoundingClientRect().top, all = [...read.querySelectorAll('.seg.vdoute')];
    const z = zoom(), next = all.find(n => (n.getBoundingClientRect().top - top) / z > 40) || all[0];
    if (next) read.scrollTop += (next.getBoundingClientRect().top - top) / z - 12;
    return true;
  }
  if (a === 'voixEcoute') { Voix.ecouter(rec).catch(fail); return true; }
  return plainAction(a, el, i);
};
const plainTools = Reel.tools;
Reel.tools = rec => plainTools(rec) + Voix.bandeau(rec);

const css = document.createElement('style');
css.textContent = `.vbox{background:var(--soft);border-left:3px solid var(--warn);border-radius:4px;padding:9px 10px 9px 12px;margin-top:8px;font-size:13px}.vtop{display:flex;justify-content:space-between;align-items:center;gap:8px}.vtop .infobtn{flex:none;margin:0}
.vacts{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}.vacts button{background:var(--card);color:var(--acc);border-radius:10px;padding:0 8px;min-height:40px;font-size:13px;font-weight:600}
.seg.vdoute .av{outline:2px dashed var(--warn);outline-offset:2px}.seg .vok{float:right;background:var(--card);color:var(--warn);border:1px solid var(--line);border-radius:10px;padding:7px 11px;margin:-7px 0 -8px 8px;font-size:12.5px;font-weight:700;position:relative}.seg .vok::after{content:"";position:absolute;inset:-6px}#read{padding-top:8px}
.vchoix{margin-top:14px;border-top:1px solid var(--line);padding-top:10px;font-size:13px}.vchoix p{margin-top:4px;color:var(--mut)}.vchoix p b{color:var(--ink)}`;
document.head.appendChild(css);
})();
