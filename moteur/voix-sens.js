// VOIX D'APRÈS LE SENS — 13 déc. 2026 (lot « Corriger qui parle d'après le sens »).
// Le constat (interview test de 90 min, ElevenLabs, une seule partie) : les 1 421 répliques alternent parfaitement d'une voix à l'autre,
// mais sur un long passage (répliques ~189 à ~738) les deux étiquettes sont inversées : la personne interviewée y est marquée journaliste.
// Ce module PROPOSE des corrections ; il ne change jamais rien seul. L'écran (moteur/p16-resultat.js) montre chaque proposition avec
// « Corriger » / « Garder », et « Tout annuler » remet les voix d'origine (gardées dans g.s0).
//
// Comment il décide, sans Internet ni quota : chaque réplique reçoit un indice « journaliste » d'après des signes du sens qui ne
// dépendent pas du sujet : les questions (« ? »), « vous », la brièveté (le journaliste relance), contre le récit à la première personne
// (« je », « j'ai », « moi », « mon »…) et la longueur (la personne interviewée raconte). Puis on cherche les PASSAGES où l'étiquetage
// contredit ces signes sur la durée (découpage en deux états « normal » / « inversé », chaque changement d'état coûtant une pénalité) :
// une réplique isolée ne suffit pas à faire un passage. Une réplique courte (« Oui. », « D'accord. ») ne pèse presque rien et n'est
// jamais proposée seule ; dans un passage inversé, elle suit le passage (l'inversion vient d'un décalage de toute l'alternance).
// S'y ajoutent, réplique par réplique, les lettres que le résumé Groq a jugées fausses d'après le sens (moteur/resume-long.js, étape
// « lecture », champ « voix ») : gardées dans rec.ai.voixSens au moment du résumé (moteur/resume.js), sans demande de plus.
// Seulement pour une interview à deux voix dont le journaliste est connu ou deviné.
(function (racine) {
  const VS = {};
  VS.PENALITE = 10;      // coût d'un changement « normal » ↔ « inversé » (mesuré sur l'interview test : 6 à 15 donnent le même passage)
  VS.MIN = 4;            // un passage compte au moins 4 répliques
  VS.SEULE = -4.5;       // indice en dessous duquel une réplique marquée journaliste est proposée seule (long récit à la 1re personne)

  const compte = (x, re) => (x.match(re) || []).length;
  // > 0 : ressemble au journaliste ; < 0 : à la personne qui raconte. Une réplique courte et neutre vaut presque 0.
  VS.indice = x => {
    x = String(x || '');
    const q = compte(x, /\?/g), v = compte(x, /\b(?:vous|votre|vos)\b/gi),
      je = compte(x, /\b(?:je|moi|mon|ma|mes|me)\b|\b[jm]['’]/gi), L = x.length;
    return Math.min(3, q) * 1.5 + Math.min(3, v) * 0.4 - Math.min(8, je) * 0.35 - Math.min(4, L / 150);
  };

  // Les répliques visibles : passages consécutifs de la même voix réunis (comme Resume.tours), avec les numéros de leurs morceaux.
  VS.tours = segs => { const T = [];
    (segs || []).forEach((g, i) => { if (!g || g.hors || typeof g.x !== 'string' || !g.x.trim()) return;
      const t = T[T.length - 1]; if (t && t.s === g.s) { t.i.push(i); t.x += ' ' + g.x.trim(); } else T.push({ s: g.s, i: [i], x: g.x.trim() }); });
    return T; };
  const voixDe = T => [...new Set(T.map(t => t.s))];
  const debut = x => String(x || '').replace(/\s+/g, ' ').trim().slice(0, 40);

  // segs : les morceaux de l'interview ; o : { j (voix du journaliste), resume (rec.ai.voixSens : [{ d, s }]) }.
  // Rend { passages: [{ t0, t1, i0, i1, n, vers }], seules: [{ t, i0, i1, vers, source }] } (t = numéro de réplique, i = numéro de morceau).
  VS.propose = (segs, o = {}) => {
    const T = VS.tours(segs), V = voixDe(T), vide = { passages: [], seules: [] };
    if (V.length !== 2 || !Number.isInteger(o.j) || !V.includes(o.j)) return vide;
    const j = o.j, autre = V.find(s => s !== j), garde = t => t.i.some(i => segs[i].vg);
    const ind = T.map(t => VS.indice(t.x));
    const e = T.map((t, k) => garde(t) ? 0 : t.s === j ? ind[k] : -ind[k]);   // > 0 : l'étiquette va dans le sens des signes
    // Découpage en deux états (programmation dynamique) : 0 = étiquettes justes, 1 = inversées.
    const P = VS.PENALITE, retour = []; let c = [0, P];
    for (let k = 0; k < T.length; k++) {
      const de0 = c[0] <= c[1] + P ? 0 : 1, de1 = c[1] <= c[0] + P ? 1 : 0;
      retour.push([de0, de1]);
      c = [Math.min(c[0], c[1] + P) + Math.max(0, -e[k]), Math.min(c[1], c[0] + P) + Math.max(0, e[k])];
    }
    const etat = []; let st = c[0] <= c[1] ? 0 : 1;
    for (let k = T.length - 1; k >= 0; k--) { etat[k] = st; st = retour[k][st]; }
    const passages = [];
    for (let k = 0; k < T.length; k++) if (etat[k] === 1 && (k === 0 || etat[k - 1] === 0)) {
      let f = k; while (f + 1 < T.length && etat[f + 1] === 1) f++;
      if (f - k + 1 >= VS.MIN) passages.push({ t0: k, t1: f, i0: T[k].i[0], i1: T[f].i[T[f].i.length - 1], n: f - k + 1 });
      k = f; }
    const dans = k => passages.some(p => k >= p.t0 && k <= p.t1), seules = [], vues = new Set();
    // Réplique seule : un long récit à la première personne marqué journaliste.
    T.forEach((t, k) => { if (!dans(k) && !garde(t) && t.s === j && t.x.length >= 150 && ind[k] <= VS.SEULE) { seules.push({ t: k, i0: t.i[0], i1: t.i[t.i.length - 1], vers: autre, source: 'sens' }); vues.add(k); } });
    // Les lettres jugées fausses par le résumé : seulement une réplique assez longue, hors passage, que les signes ne contredisent pas.
    for (const r of Array.isArray(o.resume) ? o.resume : []) {
      const k = T.findIndex((t, n) => !vues.has(n) && debut(t.x) === r.d);
      if (k < 0 || dans(k) || garde(T[k]) || T[k].s === r.s || !V.includes(r.s) || T[k].x.length < 60) continue;
      // Vers le journaliste : pas un récit ; vers la personne interviewée : un vrai récit, sans question à la fin (mesuré : le résumé
      // a parfois donné à la personne interviewée une longue question de la journaliste).
      if (r.s === j ? ind[k] < 0 : ind[k] > -3 || /\?[^?]{0,80}$/.test(T[k].x)) continue;
      vues.add(k); seules.push({ t: k, i0: T[k].i[0], i1: T[k].i[T[k].i.length - 1], vers: r.s, source: 'resume' }); }
    seules.sort((a, b) => a.t - b.t);
    passages.forEach(p => { p.vers = null; });   // un passage : les deux voix s'échangent
    return { passages, seules, j, autre };
  };

  // Ce que le résumé Groq a déjà jugé (rien n'est redemandé) : r = résultat de ResumeLong.fait, tours = Resume.tours(rec).tours.
  // Une étape de lecture qui change plus de 20 lettres est écartée (mesuré le 13 déc. : une lecture a « corrigé » 38 répliques à la suite,
  // une sur deux, à tort pour une partie).
  VS.duResume = (r, tours) => { const out = [];
    const et = r && r.chantier && r.chantier.etapes || {}, L2s = r && r.voix || {};
    for (const [cle, d] of Object.entries(et)) { if (!/^lecture/.test(cle) || !d || !Array.isArray(d.voix) || d.voix.length > 20) continue;
      for (const x of d.voix) { const t = tours[(x && x.l) - 1], s = L2s[String(x && x.qui || '').toUpperCase().slice(0, 1)];
        if (t && Number.isInteger(s) && s !== t.s && !out.some(o => o.d === debut(t.x))) out.push({ d: debut(t.x), s }); } }
    return out.slice(0, 60); };

  // ---------- Les gestes (appelés par l'écran, après un clic) ----------
  // Corriger : la voix d'origine est gardée (g.s0) pour « Annuler » ; vc = numéro de la correction (annulée d'un coup).
  const pose = (segs, i0, i1, vers, j, autre, vc) => { for (let i = i0; i <= i1; i++) { const g = segs[i]; if (!g || g.hors) continue;
    const neuf = vers === null ? (g.s === j ? autre : g.s === autre ? j : g.s) : vers; if (neuf === g.s) continue;
    if (g.s0 === undefined) g.s0 = g.s; g.s = neuf; g.vc = vc; if (g.s === g.s0) { delete g.s0; delete g.vc; } } };
  VS.corrige = (segs, prop, x) => { const vc = Date.now() % 1e9 + Math.floor(Math.random() * 1000);
    pose(segs, x.i0, x.i1, x.vers === undefined ? null : x.vers, prop.j, prop.autre, vc); return vc; };
  VS.corrigeTout = (segs, prop) => { const vc = Date.now() % 1e9;
    for (const x of [...prop.passages, ...prop.seules]) pose(segs, x.i0, x.i1, x.vers === undefined ? null : x.vers, prop.j, prop.autre, vc); };
  VS.garde = (segs, x) => { for (let i = x.i0; i <= x.i1; i++) if (segs[i]) segs[i].vg = 1; };
  VS.annule = (segs, vc) => { for (const g of segs) if (g && g.s0 !== undefined && (vc === undefined || g.vc === vc)) { g.s = g.s0; delete g.s0; delete g.vc; } };
  // ---------- Pour le résumé (13 déc. 2026, après le vrai essai « La journaliste possède environ douze maisons ») ----------
  // Les voix telles que le résumé Groq doit les lire. Rien n'est changé dans segs ni à l'écran : on travaille sur une COPIE.
  // - les corrections déjà validées par l'utilisateur (« Corriger ») sont dans segs : gardées telles quelles ; « Garder » (vg) est respecté ;
  // - s'y ajoutent les PASSAGES proposés mais pas encore validés : jugés sûrs. Mesuré sur Hubert (90 min) : 546 répliques justes, 1 fausse ;
  //   et sur la même interview remise d'aplomb, aucun passage proposé (il en apparaît un faux seulement en baissant PENALITE à 6) ;
  // - PAS les répliques seules (« sens » : jamais rencontrées dans la mesure ; « résumé » : jugements de Groq, mesurés en partie faux).
  // Rend { segs (copie), passages (pris), n (répliques changées), verifiee (faux : pas deux voix ou journaliste inconnu, rien vérifié) } ; sans proposition, segs est une simple copie.
  VS.pourResume = (segs, j) => {
    const copie = (segs || []).map(g => g && typeof g === 'object' ? { ...g } : g), p = VS.propose(copie, { j });
    for (const x of p.passages) pose(copie, x.i0, x.i1, null, p.j, p.autre, 0);
    return { segs: copie, passages: p.passages, n: p.passages.reduce((t, x) => t + x.n, 0), verifiee: Number.isInteger(p.j) }; };
  VS.nbCorrigees = segs => VS.tours(segs).filter(t => t.i.some(i => segs[i].s0 !== undefined)).length;   // en répliques

  if (typeof module !== 'undefined' && module.exports) module.exports = VS; else racine.VoixSens = VS;
})(typeof window !== 'undefined' ? window : this);
