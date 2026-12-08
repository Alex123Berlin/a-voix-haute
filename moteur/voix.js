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
// 3 déc. 2026 (demande) : la personne dit combien de gens ont parlé. Deux : le calcul mesuré ci-dessus. Trois et plus : le même
// regroupement, arrêté à K groupes, puis resserré (essayé sur des voix fabriquées seulement, pas sur de vraies interviews).
function plusieursVoix(E, D, K, cap = 400) {
  let idx = E.map((_, i) => i).filter(i => D[i] >= 1.2);
  if (idx.length < 4 * K) idx = E.map((_, i) => i).filter(i => D[i] >= 0.6);
  if (idx.length < K) return null;
  const mean = list => { const m = new Float32Array(E[0].length); for (const i of list) for (let k = 0; k < m.length; k++) m[k] += E[i][k] * D[i]; return unit(m); };
  const step = Math.max(1, idx.length / cap), I = []; for (let a = 0; a < idx.length; a += step) I.push(idx[Math.floor(a)]);
  const n = I.length, S = I.map(i => Float32Array.from(I, j => dot(E[i], E[j]))), mem = I.map(i => [i]), on = I.map(() => true);
  // Un groupe trop petit (un mot, un bruit) ne compte pas comme une personne, sauf si l'on n'en trouve pas assez sinon.
  let best = null;
  for (let left = n; left >= 1; left--) {
    const all = mem.filter((m, i) => on[i]), big = all.filter(m => m.length >= Math.max(2, 0.02 * n));
    if (big.length === K || (!best && left === K)) best = (big.length >= K ? big : all).sort((x, y) => y.length - x.length).slice(0, K).map(m => [...m]);
    if (left === 1) break;
    let b = -2, p = 0, q = 0;
    for (let i = 0; i < n; i++) if (on[i]) for (let j = i + 1; j < n; j++) if (on[j] && S[i][j] > b) { b = S[i][j]; p = i; q = j; }
    for (let k = 0; k < n; k++) if (on[k] && k !== p && k !== q) S[p][k] = S[k][p] = (S[p][k] * mem[p].length + S[q][k] * mem[q].length) / (mem[p].length + mem[q].length);
    mem[p] = mem[p].concat(mem[q]); on[q] = false;
  }
  if (!best || best.length < K) return null;
  let c = best.map(mean);
  for (let it = 0; it < 8; it++) {
    const mine = c.map(() => []);
    for (const i of idx) { const v = c.map(q => dot(q, E[i])), j = v.indexOf(Math.max(...v)), second = Math.max(...v.filter((_, k) => k !== j)); mine[j].push([v[j] - second, i]); }
    c = c.map((old, j) => mine[j].length < 3 ? old : mean(mine[j].sort((x, y) => y[0] - x[0]).slice(0, Math.max(3, Math.ceil(mine[j].length * 0.6))).map(v => v[1])));
  }
  return { c, ecart: 1 };
}
function rangerPlusieurs(E, D, c, part, milieu = [], tiret = []) {
  const K = c.length, cost = [], back = [];
  for (let i = 0; i < E.length; i++) {
    const w = Math.min(1.5, Math.max(0.3, D[i])), own = c.map(q => -dot(q, E[i]) * w), free = i === 0 || part[i] !== part[i - 1];
    const pay = free || tiret[i] ? 0 : milieu[i] ? COUT * 3 : COUT, prev = i ? cost[i - 1] : c.map(() => 0), from = prev.indexOf(Math.min(...prev));
    back.push(c.map((_, j) => prev[j] <= prev[from] + pay ? j : from));
    cost.push(own.map((o, j) => Math.min(prev[j], prev[from] + pay) + o));
  }
  const lab = new Array(E.length); let j = E.length ? cost[E.length - 1].indexOf(Math.min(...cost[E.length - 1])) : 0;
  for (let i = E.length - 1; i >= 0; i--) { lab[i] = j; j = back[i][j]; }
  return lab;
}
// ---------- Du calcul aux passages ----------
// parts : pour chaque partie écoutée { part, words, units, E }. Rend les nouveaux passages, ou null si deux voix ne se
// distinguent pas. Un passage déjà validé par la personne n'est jamais touché.
// `combien` : nombre de personnes donné avant la transcription (vide = inconnu : deux voix, seulement si elles se distinguent).
// 3 déc. 2026 : pour une suite, les voix sont comparées à celles du texte déjà relu. `heard` : une partie d'avant, écoutée.
// Rend une empreinte par voix connue, ou null si moins de deux voix y parlent assez.
function reperes(segs, heard) {
  const by = new Map();
  for (const p of heard) p.units.forEach((u, k) => { const d = u.b - u.a, s = segs[p.words[u.from].i].s; if (d >= 0.6) by.set(s, [...(by.get(s) || []), [p.E[k], d]]); });
  const mean = list => { const m = new Float32Array(list[0][0].length); for (const [e, d] of list) for (let k = 0; k < m.length; k++) m[k] += e[k] * d; return unit(m); };
  const out = [];
  for (const [s, list] of by) {
    if (list.length < 3 || list.reduce((t, v) => t + v[1], 0) < 4) continue;
    const c = mean(list);   // les exemples les moins ressemblants (passage mal attribué, bruit) sont laissés de côté
    out.push({ s, c: mean([...list].sort((x, y) => dot(c, y[0]) - dot(c, x[0])).slice(0, Math.max(3, Math.ceil(list.length * 0.7)))) });
  }
  return out.length > 1 ? out.sort((a, b) => a.s - b.s) : null;
}
function proposer(segs, parts, combien, refs) {
  const E = [], D = [], P = [], W = [], Q = [], Z = [];
  for (const p of parts) p.units.forEach((u, k) => { E.push(p.E[k]); D.push(u.b - u.a); P.push(p.part); Q.push(u.milieu); Z.push(u.tiret); W.push(p.words.slice(u.from, u.to + 1)); });
  const K = refs ? refs.length : combien > 2 ? combien : 2, two = refs ? { c: refs.map(v => v.c), ecart: 1 } : K > 2 ? plusieursVoix(E, D, K) : deuxVoix(E, D);
  if (!two || (!combien && two.ecart < ECART)) return null;
  const lab = K > 2 ? rangerPlusieurs(E, D, two.c, P, Q, Z) : ranger(E, D, two.c, P, Q, Z);
  // Voix n° 1 = celle qui pose, en proportion, le plus de questions ; à égalité, celle qui parle le moins.
  const all0 = Array.from({ length: K }, (_, v) => v), ask = all0.map(() => 0), time = all0.map(() => 0);
  lab.forEach((v, i) => { const w = W[i][W[i].length - 1], word = segs[w.i].x.trim().split(/\s+/)[w.k]; time[v] += D[i]; if (w.fin && /\?/.test(word)) ask[v]++; });
  const rate = all0.map(v => ask[v] / Math.max(1, time[v]));
  const first = [...all0].filter(v => time[v] > 0).sort((a, b) => rate[b] - rate[a] || time[a] - time[b])[0] || 0;
  // Les autres, dans l'ordre où on les entend.
  const order = [first, ...new Set(lab.filter(v => v !== first)), ...all0].filter((v, n, l) => l.indexOf(v) === n), rank = all0.map(v => refs ? refs[v].s : order.indexOf(v));
  const voice = new Map(); lab.forEach((v, i) => W[i].forEach(w => voice.set(w.i + ':' + w.k, rank[v])));
  const out = [];
  segs.forEach((g, i) => {
    const list = g.x.trim().split(/\s+/), v = list.map((_, k) => voice.get(i + ':' + k));
    if (g.ok || v[0] === undefined) return void out.push(g);
    const runs = []; v.forEach((s, k) => { if (s === undefined) s = runs.length ? runs[runs.length - 1].s : v[0]; if (!runs.length || runs[runs.length - 1].s !== s) runs.push({ s, from: k, to: k }); else runs[runs.length - 1].to = k; });
    const all = parts.find(p => p.part === (g.part || 0)).words.filter(w => w.i === i);
    // Une seule voix, ou un texte corrigé pendant l'écoute (les heures ne collent plus) : pas de découpe.
    if (runs.length === 1 || all.length !== list.length) { const n = rank.map(k => v.filter(q => q === k).length); return void out.push(Object.assign(g, { s: rank[n.indexOf(Math.max(...n))] })); }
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
const Calcul = { fbank, heures, mots, souffles, deuxVoix, ranger, plusieursVoix, rangerPlusieurs, reperes, proposer, dot, unit };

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
const CRASH = 'avh.voix';
const Voix = window.Voix = { heures };
// Trace d'une écoute coupée (page fermée par le téléphone) : le message le dit à la réouverture.
let coupe = false; try { if (localStorage.getItem(CRASH)) { coupe = true; localStorage.removeItem(CRASH); } } catch (e) { /* sans mémoire */ }
const garde = v => { try { v ? localStorage.setItem(CRASH, v) : localStorage.removeItem(CRASH); } catch (e) { /* sans mémoire */ } };

// 3 déc. 2026 (demande) : plus de « voix à vérifier » ni de « Juste » dans le texte. L'export le dit en une phrase, en tête.
Voix.doute = () => false;
Voix.marque = () => '';
Voix.export = (rec, intro) => ({ intro: rec.guessed ? `${intro}\nLes voix ont été distinguées par un logiciel : à vérifier avant de citer.` : intro, segs: rec.segs });

// ---------- Écoute des voix sur l'appareil ----------
// Après une transcription Groq (donc après un clic sur « Transcrire »), l'écoute suit d'elle-même ; elle s'arrête d'un geste
// et n'a plus de réglage : elle est toujours essayée (demande du 3 déc. 2026). Mesuré le 3 déc. 2026 sur 11 vraies interviews en français
// (corpus ESLO, 2 à 3 minutes chacune, texte de Whisper « small ») : passages justes 70 % avec la règle des questions, 92 %
// avec l'écoute ; mots justes 77 % et 97 %. Jamais essayé sur un vrai iPhone.
Voix.apres = (rec, suite) => { if (peut(rec, suite) && (suite || rec).combien !== 1) setTimeout(() => { if (!Reel.job) Voix.ecouter(rec, true, suite).catch(fail); }, 0); };
const LONG = PHONE ? 15 : 60;   // minutes : au-delà, décoder une seule partie prendrait trop de mémoire
const peut = (rec, suite) => rec.parts.length > 0 && (suite || rec.guessed !== 'parts') && rec.segs.some(g => g.start !== undefined) && typeof Worker === 'function' && location.protocol !== 'file:';
// Pour une suite, la partie d'avant où les voix connues parlent le plus sert de repère ; les autres ne sont pas réécoutées.
const temoin = (rec, from) => { let best = -1, top = [0, 0];
  for (let k = 0; k < from; k++) { if ((rec.parts[k].ms || 0) > LONG * 60000) continue;
    const n = new Map(); rec.segs.forEach(g => { if ((g.part || 0) === k && g.start !== undefined) n.set(g.s, (n.get(g.s) || 0) + g.x.length); });
    const v = [n.size, n.size ? Math.min(...n.values()) : 0]; if (v[0] > top[0] || (v[0] === top[0] && v[1] >= top[1] && v[0])) { top = v; best = k; } }
  return best; };
Voix.ecouter = async (rec, seul, suite) => {
  const old = suite ? temoin(rec, suite.from) : -1, list = rec.parts.map((_, k) => k).filter(k => !suite || k === old || k >= suite.from);
  const long = rec.parts.findIndex((p, k) => list.includes(k) && (p.ms || 0) > LONG * 60000);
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
    worker.onmessage = ({ data }) => { if (data.error) return ko(new Error(data.error)); if (data.step) { job.step = data.step; showStep(); } if (data.total) { job.step = `Écoute des voix${list.length > 1 ? ` : partie ${list.indexOf(job.part) + 1} sur ${list.length}` : ''} · ${Math.round(100 * data.done / data.total)} %`; showStep(); } if (data[until]) ok(data[until]); };
    worker.postMessage(message, transfer || []);
  });
  try {
    await ask({ open: true }, null, 'opened');
    const heard = [];
    for (const k of list) {
      if (Reel.job !== job) return;
      const at = rec.segs.map((g, i) => [g, i]);   // l'ordre des passages au moment de l'écoute
      const blob = await Base.audio(rec, k);
      if (!blob) continue;
      job.part = k; job.step = `Lecture du son${list.length > 1 ? ` : partie ${list.indexOf(k) + 1} sur ${list.length}` : ''}`; showStep();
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
    const fresh = suite ? heard.filter(p => p.part >= suite.from) : heard;
    // Plus de monde dans la suite que de voix connues : elle est rangée à part, et l'avertissement reste dans le texte.
    const known = suite && same ? reperes(rec.segs, heard.filter(p => p.part < suite.from)) : null, refs = known && !(suite.combien > known.length) ? known : null;
    const found = same && fresh.length ? proposer(rec.segs, fresh, (suite || rec).combien, refs) : null;
    stopJob();
    if (!same) Reel.warn = 'Le texte a été découpé autrement pendant l’écoute : les voix n’ont pas été changées. ';
    else if (found) {   // rien de distinct entendu : la proposition d'après les questions reste, sans message (demande du 3 déc.)
      const offset = k => rec.parts.slice(0, k).reduce((sum, p) => sum + (p.ms || 0), 0) / 1000;
      found.segs.forEach(g => { if (g.t === null) g.t = mmss(offset(g.part || 0) + g.start); });
      const had = rec.segs.filter(g => g.fr).length, lost = had && found.segs.some(g => !g.fr);
      rec.segs.splice(0, rec.segs.length, ...found.segs); oublieVoix(rec.segs);
      if (lost) Reel.warn = 'Les voix ont été écoutées. Certains passages ont été découpés : leur traduction est à refaire, avec « Traduire en français ».';
      if (!suite) rec.guessed = 'voix';
      if (current() === rec) S.sel = null;
      await Base.save(rec); refreshRow(rec);
    }
  } catch (e) {
    if (Reel.job !== job) return;
    stopJob();
    Reel.warn = /fetch|Load failed|NetworkError|indisponible/i.test(e.message) ? `L’écoute des voix a besoin d’Internet la première fois (18 Mo). Pour changer qui parle, ${touchez} le crayon, puis le nom.` : `L’appareil n’a pas pu écouter les voix. Pour changer qui parle, ${touchez} le crayon, puis le nom.`;
    console.warn('Écoute des voix :', e);
  }
  draw();
};
// 7 déc. 2026 (demande) : sur l’ordinateur, la phrase pensée pour l’iPhone est remplacée (selon, moteur/ecrans.js). 8 déc. 2026 (relecture) : « le MacBook », « cliquez sur », « l’appli ».
if (coupe) Reel.warn = 'La dernière écoute des voix a été interrompue : l’appli a été fermée, ou ' + selon('le téléphone', le_appareil) + ` a manqué de mémoire. Le texte est gardé. Pour changer qui parle, ${touchez} le crayon, puis le nom.`;
// Tout arrêt voulu (bouton « Arrêter », autre calcul, suppression) efface la trace : ce n'est pas une panne.
const plainStop = stopJob;
stopJob = note => { if (Reel.job && Reel.job.kind === 'voix') garde(''); plainStop(note); };

const css = document.createElement('style');
css.textContent = '#read{padding-top:8px}';
document.head.appendChild(css);
})();
