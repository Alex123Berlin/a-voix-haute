'use strict';
// P16 (11 déc. 2026, maquette validée : a-voix-haute-revue-2026-12-11/prototypes/p16) — partie A :
//  - la règle de service par défaut : 2 personnes → Groq pour la transcription, plus de 2 → ElevenLabs ; le résumé toujours par Groq ;
//  - « Prêt pour la transcription » (page d'après l'enregistrement) : carte du nom + forme d'onde, « Vous allez obtenir : »,
//    nombre de personnes obligatoire (message de 3,5 s), [Transcrire et résumer] [Plus tard] [⋯] fixés en bas ;
//  - la fenêtre « ⋯ » des modèles, en accordéon (Mode de retranscription / Mode de résumé) ;
//  - l'écran d'attente : « Le texte s'écrit… » puis « Le résumé se prépare… », avec les vraies étapes du moteur.
// Les moteurs ne changent pas : transcribe() (ecrans.js), Resume.lance() (resume.js), Base.save, la fenêtre « Via mon ordinateur ».
{
  const P = window.P16 = { msg: {}, msgT: 0, acc: null, enchaine: {}, attente: {}, onde: {}, ondeEnCours: {} };
  // ---------- La règle et les choix gardés sur l'interview ----------
  // rec.combien : nombre de personnes ; rec.p16t / rec.p16r : un choix fait à la main dans « ⋯ » (absent = la règle).
  // 11 déc. 2026 (demande) : le choix par défaut se fait dans les Réglages (Reel.settings.voice : scribe, groq ou auto ;
  // Reel.settings.resume : groq ou local). « auto » = l'ancienne règle (2 personnes : Groq ; 3 et plus : ElevenLabs).
  P.defT = () => Reel.settings.voice === 'auto' || (MODELS.voice.some(m => m[0] === Reel.settings.voice) && !P.bientot(Reel.settings.voice)) ? Reel.settings.voice : 'scribe';
  P.defR = () => Resume.MODES.some(m => m[0] === Reel.settings.resume) ? Reel.settings.resume : 'groq';
  P.suggereT = n => P.defT() === 'auto' ? ((n || 2) <= 2 ? 'groq' : 'scribe') : P.defT();
  P.suggereR = () => P.defR();
  // 11 déc. 2026 (décision) : « Via mon ordinateur » est grisé, avec « bientôt », partout où il apparaît (iPhone : computer ; Mac : local).
  P.bientot = id => id === 'computer' || id === 'local';
  P.BIENTOT = '<span class="bientot-tag">bientôt</span>';
  const T_IDS = () => MODELS.voice.map(m => m[0]).filter(id => !P.bientot(id));
  P.tSvc = rec => rec.p16t && T_IDS().includes(rec.p16t) ? rec.p16t : P.suggereT(rec.combien);
  P.rSvc = rec => rec.p16r && Resume.MODES.some(m => m[0] === rec.p16r) ? rec.p16r : P.suggereR();
  const COURT_T = { groq: 'Groq', scribe: 'ElevenLabs', computer: 'Mon ordinateur', local: 'Mon ordinateur' }, COURT_R = { groq: 'Groq', local: 'Sur cet appareil' };
  const NOM_T = { groq: 'Groq', scribe: 'ElevenLabs', computer: 'sur votre Mac', local: 'sur cet ordinateur' }, NOM_R = { groq: 'Groq', local: 'sur cet appareil' };
  // Lignes vertes de P16 (sous le choix suggéré)
  // 11 déc. 2026 (demande) : la ligne verte suit le réglage ; en mode Automatique, les phrases de la règle restent.
  const POURQUOI_AUTO = { groq: 'Suggéré avec 2 personnes : gratuit et rapide.', scribe: 'ElevenLabs reconnaît mieux qui parle quand vous êtes nombreux.' };
  P.DEFAUT = 'Votre choix par défaut (Réglages).';
  P.pourquoiT = id => P.defT() === 'auto' ? POURQUOI_AUTO[id] || '' : P.DEFAUT;
  P.pourquoiR = () => P.DEFAUT;

  // ---------- Petits dessins de P16 ----------
  const ILLU = '<span class="illu" aria-hidden="true"><span class="page"><i></i><i></i><i></i><i></i></span></span>';
  P.ILLU = ILLU;
  const ICO = d => `<svg class="ico" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const IC_TEXTE = ICO('<path d="M9 18V5l11-2v13"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="17.5" cy="16" r="2.5"/>');
  const IC_RESUME = ICO('<path d="M6 3h9l4 4v14H6z"/><path d="M9 11h7M9 14.5h7M9 18h4"/>');
  const IC_WORD = ICO('<path d="M6 3h9l4 4v14H6z"/><path d="M14.5 3v4.5H19"/><path d="m8.5 11 1.3 6 1.7-4.5 1.7 4.5 1.3-6"/>');
  const CRAYON = '<svg class="crayon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16z"/></svg>';
  const TROIS = '<svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="2.2"/><circle cx="12" cy="12" r="2.2"/><circle cx="19" cy="12" r="2.2"/></svg>';
  const CHECK = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="3.2" stroke-linecap="round"><path d="m5 12 5 5L20 7"/></svg>';

  // ---------- La forme d'onde : calculée sur le vrai son de l'interview (sur l'appareil, rien n'est envoyé) ----------
  // 90 barres. Tant que le calcul n'est pas fini (ou s'il échoue), une ligne plate : jamais une onde inventée.
  const N_BARRES = 90;
  async function calculeOnde(rec) {
    if (P.onde[rec.id] || P.ondeEnCours[rec.id] || !rec.parts || !rec.parts.length) return;
    P.ondeEnCours[rec.id] = true;
    try {
      const total = rec.parts.reduce((n, p) => n + (p.ms || 0), 0) || rec.parts.length, pics = new Array(N_BARRES).fill(0);
      let avant = 0;
      for (let k = 0; k < rec.parts.length; k++) {
        const blob = await Base.audio(rec, k); if (!blob) continue;
        const x = await pcm(blob), part = rec.parts[k].ms || (x.length / 16), d0 = avant / total, d1 = (avant + part) / total;
        for (let b = Math.floor(d0 * N_BARRES); b < Math.min(N_BARRES, Math.ceil(d1 * N_BARRES)); b++) {
          const a = Math.max(0, Math.floor(((b / N_BARRES) - d0) / (d1 - d0) * x.length)), z = Math.min(x.length, Math.floor((((b + 1) / N_BARRES) - d0) / (d1 - d0) * x.length));
          let s = 0, n = 0; for (let i = a; i < z; i += 8) { s += x[i] * x[i]; n++; }
          pics[b] = Math.max(pics[b], n ? Math.sqrt(s / n) : 0);
        }
        avant += part;
      }
      const max = Math.max(...pics) || 1;
      P.onde[rec.id] = pics.map(v => v / max);
    } catch (e) { P.onde[rec.id] = null; }
    P.ondeEnCours[rec.id] = false;
    const z = document.querySelector(`:is(.p16apres,.p16r-tete) .ondelec[data-id="${rec.id}"]`); if (z) z.outerHTML = onde(rec);
  }
  // 11 déc. 2026 (demande) : la forme d'onde reste telle quelle ; s'y ajoutent un bouton ▶︎/⏸ (le geste « play » de l'appli, Lecteur)
  // et un curseur posé sur l'onde : toucher ou glisser place la lecture, sur toute la durée (toutes les parties). La partie déjà jouée
  // est en rouge. La position passe par la barre cachée #seek de l'appli (moteur/ecrans.js), qui sait changer de partie.
  const barres = h => Array.from({ length: N_BARRES }, (_, k) => { const v = h ? 2 + Math.round(h[k] * 20) : 2; return `<rect x="${k * 4}" y="${12 - v / 2}" width="2.2" height="${v}" rx="1"/>`; }).join('');
  const totalDe = rec => rec.parts.reduce((s, p) => s + (p.ms || 0), 0) / 1000;
  const onde = rec => { const b = barres(P.onde[rec.id]);
    const part = Reel.part && Reel.part.id === rec.id ? Reel.part.k : 0, off = Reel.debut(rec, part), tot = totalDe(rec);
    const a = Lecteur.key === rec.id + '/' + part ? Lecteur.audio : null, at = Math.min(tot, (a ? a.currentTime : 0) + off), joue = !!a && !a.paused;
    const pc = tot ? at / tot * 100 : 0, lit = rec.parts && rec.parts.length;
    return `<div class="ondelec" data-id="${rec.id}" style="--p:${pc.toFixed(2)}%">${lit ? `<button class="p16lire" data-act="play" aria-label="${joue ? 'Mettre en pause' : 'Écouter l’enregistrement'}">${joue ? ic.pause : ic.play}</button>` : ''}<div class="ondezone"${lit ? ` role="slider" tabindex="0" aria-label="Position dans l’enregistrement" aria-valuemin="0" aria-valuemax="${Math.round(tot)}" aria-valuenow="${Math.round(at)}" aria-valuetext="${mmss(at)} sur ${mmss(tot)}"` : ''}><svg class="onde" viewBox="0 0 360 24" preserveAspectRatio="none" role="img" aria-label="Variations sonores de l’interview">${b}</svg><svg class="onde jouee" viewBox="0 0 360 24" preserveAspectRatio="none" aria-hidden="true">${b}</svg>${lit ? '<i class="curseur" aria-hidden="true"></i>' : ''}</div>${lit ? `<input id="seek" type="range" hidden min="0" max="${tot.toFixed(1)}" step="0.1" value="${at}" data-off="${off}" tabindex="-1" aria-hidden="true"><span id="pos" hidden></span>` : ''}</div>`; };
  // Pendant la lecture : la partie jouée, le curseur et le bouton suivent (Lecteur.onChange, appelé par le son).
  const majOnde = () => { const z = document.querySelector(':is(.p16apres,.p16r-tete) .ondelec'), seek = document.getElementById('seek'); if (!z || !seek) return;
    const tot = +seek.max, at = Math.min(tot, +seek.value), b = z.querySelector('.p16lire'), r = z.querySelector('.ondezone'), a = Lecteur.audio, joue = !!a && !a.paused && Lecteur.key.startsWith(z.dataset.id + '/');
    z.style.setProperty('--p', (tot ? at / tot * 100 : 0).toFixed(2) + '%');
    if (r) { r.setAttribute('aria-valuenow', Math.round(at)); r.setAttribute('aria-valuetext', `${mmss(at)} sur ${mmss(tot)}`); }
    if (b) b.setAttribute('aria-label', joue ? 'Mettre en pause' : 'Écouter l’enregistrement'); };
  { const avant = Lecteur.onChange; Lecteur.onChange = (...x) => { avant(...x); majOnde(); }; }
  // Toucher / glisser (doigt ou souris) sur l'onde : la valeur est posée dans #seek, puis l'appli fait le reste (événement « input »).
  const place = (z, t) => { const seek = document.getElementById('seek'); if (!seek) return; seek.value = Math.max(0, Math.min(+seek.max, t)); majOnde(); seek.dispatchEvent(new Event('input', { bubbles: true })); };
  const placeX = (z, x) => { const r = z.getBoundingClientRect(), seek = document.getElementById('seek'); if (!seek || !r.width) return; place(z, Math.max(0, Math.min(1, (x - r.left) / r.width)) * +seek.max); };
  let glisse = null;
  document.addEventListener('pointerdown', e => { const z = e.target.closest && e.target.closest(':is(.p16apres,.p16r-tete) .ondezone[role="slider"]'); if (!z || e.button > 0) return;
    e.preventDefault(); glisse = { z, id: e.pointerId }; try { z.setPointerCapture(e.pointerId); } catch (_) {} placeX(z, e.clientX); });
  document.addEventListener('pointermove', e => { if (glisse && e.pointerId === glisse.id && glisse.z.isConnected) placeX(glisse.z, e.clientX); });
  for (const t of ['pointerup', 'pointercancel']) document.addEventListener(t, e => { if (glisse && e.pointerId === glisse.id) glisse = null; });
  document.addEventListener('keydown', e => { const z = e.target.closest && e.target.closest(':is(.p16apres,.p16r-tete) .ondezone[role="slider"]'), seek = document.getElementById('seek'); if (!z || !seek) return;
    const d = { ArrowRight: 5, ArrowUp: 5, ArrowLeft: -5, ArrowDown: -5 }[e.key]; if (d === undefined && e.key !== 'Home' && e.key !== 'End') return;
    e.preventDefault(); place(z, e.key === 'Home' ? 0 : e.key === 'End' ? +seek.max : +seek.value + d); });

  // 11 déc. 2026 (demande) : le même lecteur (onde, ▶︎/⏸, curseur) sert aussi dans la fiche du haut de l'écran de résultat (moteur/p16-resultat.js).
  P.lecteur = rec => { if (!P.onde[rec.id]) setTimeout(() => calculeOnde(rec), 0); return onde(rec); };

  // ---------- « Prêt pour la transcription » ----------
  const titreDe = rec => (DATA[S.cur] && DATA[S.cur][1]) || titreAuto(rec.id);
  const pageApres = rec => {
    const n = rec.combien, msg = P.msg[rec.id];
    if (!P.onde[rec.id]) setTimeout(() => calculeOnde(rec), 0);
    return `${nav('home', '')}<div class="scroll apres p16apres">
    <h1 class="pagetitre">Prêt pour la transcription</h1>
    <div class="card compact"><span class="illuc">${ILLU}</span><div class="nomonde"><label class="nomligne">${CRAYON}<input id="m1" class="p16nom" value="${esc(titreDe(rec))}" aria-label="Nom de l’interview" maxlength="120" enterkeyhint="done" autocomplete="off"></label>${onde(rec)}</div></div>
    <i class="ressort"></i>
    <h2 class="pagetitre generer">Vous allez obtenir :</h2>
    <div class="what obtenir">
      <div>${IC_TEXTE}<span>Une transcription de l’interview</span></div>
      <div>${IC_RESUME}<span>Un résumé de 3 à 4 pages</span></div>
      <div>${IC_WORD}<span>Un Word prêt à télécharger</span></div>
    </div>
    <i class="ressort"></i>
    <p class="q3">Combien de personnes ont parlé, vous compris ?</p>
    <div class="combien p16combien" role="group" aria-label="Nombre de personnes">${[2, 3, 4, 5].map(k => `<button class="${n === k ? 'on' : ''}" data-act="p16nb" data-v="${k}" aria-pressed="${n === k}">${k === 5 ? '5+' : k}</button>`).join('')}</div>
    <i class="ressort bas"></i>
    ${message()}
  </div>
  <div class="pied p16pied">${msg ? '<p class="msgnb" role="status">Indiquez d’abord combien de personnes ont parlé</p>' : ''}
    <button class="btn" data-act="p16go">Transcrire et résumer</button>
    <div class="plusrang"><button class="btn soft" data-go="home">Plus tard</button><button class="more" data-act="p16modeles" aria-label="Choix des modèles">${TROIS}</button></div></div>${tabs('home')}`;
  };

  // ---------- L'attente : le texte, puis le résumé ----------
  const enCoursT = rec => !!(Reel.job && Reel.job.id === rec.id && Reel.job.kind === 'transcribe');
  const enCoursR = rec => !!(Resume.enCours && Resume.enCours.id === rec.id);
  P.attend = rec => enCoursT(rec) || enCoursR(rec) || !!P.enchaine[rec.id];
  const pageAttente = rec => {
    const d = DATA[S.cur], e2 = !enCoursT(rec) && rec.segs.length > 0, t = P.tSvc(rec), r = P.enchaine[rec.id] || (Resume.enCours && Resume.enCours.mode) || P.rSvc(rec);
    const nomT = ONLINE[t] ? NOM_T[t] : NOM_T[t], nomR = NOM_R[r] || r;
    const etape = e2 ? (Resume.enCours && Resume.enCours.etape) || 'Résumé en cours…' : Reel.job ? Reel.job.step : '';
    const fait = rec.partial && rec.parts.length ? Math.min(1, (rec.partial.part || 0) / rec.parts.length) : 0, pc = e2 ? 75 : Math.round(8 + fait * 42);
    return `${nav('home', '')}<div class="tete p16tete"><div class="headcard"><span class="pic">${ILLU}</span><span class="txt"><span class="subject">${esc(d[1])}</span>${d[0].startsWith('À préciser') ? '' : `<span class="who">${esc(d[0])}</span>`}<span class="meta">${d[3]} · ${d[4]}</span></span></div></div>
    <div class="scroll p16attente"><div class="card p16etat">
      <p class="etat">${e2 ? 'Le résumé se prépare…' : 'Le texte s’écrit…'}</p>
      <div class="steps">
        <div class="step ${e2 ? 'done' : 'now'}"><span class="dot">${e2 ? CHECK : '1'}</span><b>Écrire le texte (${esc(ONLINE[t] ? nomT : nomT)})</b></div>
        <div class="step ${e2 ? 'now' : ''}"><span class="dot">2</span><b>Faire le résumé (${esc(nomR)})</b></div>
      </div>
      <div class="bar"><i style="width:${pc}%"></i></div>
      <p class="small mut" id="${e2 ? 'res-etape' : 'job-step'}">${esc(etape)}</p>
      <p class="small mut p16ouverte">Laissez l’app ouverte jusqu’à la fin.</p>
    </div>${message()}
    <button class="btn soft p16arret" data-act="p16stop">Arrêter</button></div>${tabs('home')}`;
  };

  // ---------- V.process : nos deux pages pour une vraie interview pas encore transcrite ----------
  const avantProcess = V.process;
  V.process = () => {
    const rec = current();
    if (!rec) return avantProcess();
    if (P.attend(rec)) return pageAttente(rec);
    if (!rec.segs.length && !S.copie && !(S.choix && S.choix.id === rec.id)) return pageApres(rec);
    return avantProcess();   // interview déjà transcrite (Retranscrire) ou copie en cours : pages de l'app, inchangées
  };

  // ---------- Réglages : « Transcription par défaut » et « Résumé par défaut » (11 déc. 2026, demande) ----------
  // Même dessin que la fenêtre « ⋯ » (rond rouge = choisi). Le « ⋯ » d'une interview peut toujours changer pour elle seule.
  P.reglages = () => {
    const rang = (act, id, titre, desc, choisi) => act === 'p16defT' && P.bientot(id)
      ? `<button class="row bientot" disabled aria-disabled="true"><span class="radio"></span><span style="flex:1"><b>${titre}</b>${P.BIENTOT}<span class="d">${desc}</span></span></button>`
      : `<button class="row ${choisi === id ? 'sel' : ''}" data-act="${act}" data-v="${id}" aria-pressed="${choisi === id}"><span class="radio"></span><span style="flex:1"><b>${titre}</b><span class="d">${desc}</span></span></button>`;
    const T = [['scribe', 'ElevenLabs', 'Plus précis, reconnaît qui parle. 4 h 30 par mois.'], ['groq', 'Groq', 'Gratuit et rapide, distingue mal les voix.'],
      ['auto', 'Automatique (2 personnes : Groq ; 3 et plus : ElevenLabs)', 'L’appli choisit selon le nombre de personnes.'],
      [PHONE ? 'computer' : 'local', 'Via mon ordinateur (confidentiel)', 'Rien ne part sur Internet.']];
    const R = [['groq', 'Groq', 'Gratuit et rapide, avec la même clé Groq.'], ['local', 'Sur cet appareil (confidentiel)', 'Rien ne sort de l’appareil ; plus lent, résumé plus simple.']];
    return `<h3 class="section">Transcription par défaut</h3><div class="acc p16defaut"><div class="alt">${T.map(m => rang('p16defT', m[0], m[1], m[2], P.defT())).join('')}</div></div>
  <h3 class="section">Résumé par défaut</h3><div class="acc p16defaut"><div class="alt">${R.map(m => rang('p16defR', m[0], m[1], m[2], P.defR())).join('')}</div></div>
  <p class="small mut" style="margin:6px 20px 0">Proposé pour chaque nouvelle interview ; le bouton « ⋯ » permet de changer pour une seule.</p>`;
  };

  // ---------- La fenêtre « ⋯ » des modèles, en accordéon ----------
  const ligne = (kind, id, titre, desc, choisi, suggere) => {
    if (kind === 't' && P.bientot(id)) return `<button class="row bientot" disabled aria-disabled="true"><span class="radio"></span><span style="flex:1"><b>${titre}</b>${P.BIENTOT}<span class="d">${desc}</span></span></button>`;
    const cle = ONLINE[id] && !keyOf(id) ? `<span class="d" style="color:var(--warn)">🔑 ${ONLINE[id].faut}</span>` : '';
    const why = id === suggere ? (kind === 't' ? P.pourquoiT(id) : P.pourquoiR()) : '';
    return `<button class="row ${choisi === id ? 'sel' : ''}" data-act="p16${kind}" data-v="${id}" aria-pressed="${choisi === id}"><span class="radio"></span><span style="flex:1"><b>${titre}</b><span class="d">${desc}</span>${cle}${why ? `<span class="pourquoi">${why}</span>` : ''}</span></button>`;
  };
  const fenetreModeles = rec => {
    const t = P.tSvc(rec), r = P.rSvc(rec);
    const tete = (k, titre, choix) => `<button class="acc-tete ${P.acc === k ? 'ouvert' : ''}" data-act="p16acc" data-v="${k}" aria-expanded="${P.acc === k}"><span><b>${titre}</b><small>${choix}</small></span><span class="chev" aria-hidden="true">›</span></button>`;
    return `<div class="sheet p16sheet" data-act="close"><div data-act="none" role="dialog" aria-modal="true" aria-label="Choix des modèles" tabindex="-1"><div class="grab"></div><div class="acc">
      ${tete('t', 'Mode de retranscription', COURT_T[t])}
      ${P.acc === 't' ? `<div class="alt">${MODELS.voice.map(m => ligne('t', m[0], m[1], m[2], t, P.suggereT(rec.combien))).join('')}</div>` : ''}
      ${tete('r', 'Mode de résumé', COURT_R[r])}
      ${P.acc === 'r' ? `<div class="alt">${Resume.MODES.map(m => ligne('r', m[0], m[1], m[2], r, P.suggereR())).join('')}</div>` : ''}
      </div><button class="btn" data-act="close2" style="margin-top:14px">Valider</button></div></div>`;
  };
  const avantSheet = sheet;
  sheet = () => { const rec = current(); if (S.sheet && S.sheet.t === 'p16modeles' && rec) return fenetreModeles(rec); return avantSheet(); };

  // ---------- Lancer : transcription, puis résumé tout de suite après (un seul clic de la personne) ----------
  P.lancer = async rec => {
    const t = P.tSvc(rec), r = P.rSvc(rec);
    rec.where = t;
    if (t === 'computer') { await Base.save(rec).catch(fail); S.sheet = { t: 'later' }; return draw(); }   // iPhone : la marche à suivre existante (AirDrop vers le Mac)
    for (const svc of [t, r]) if (ONLINE[svc] && !keyOf(svc)) { S.sheet = { t: 'nokey', svc }; return draw(); }
    P.enchaine[rec.id] = r; P.attente[rec.id] = true; S.choix = null; S.copie = 0; S.sheet = null;
    draw();
    P.part = P.part || {}; P.part[rec.id] = true;   // tant que transcribe() n’a pas rendu la main, le texte n’est pas encore posé
    try { await Base.save(rec); await transcribe(rec); } catch (e) { fail(e); }
    delete P.part[rec.id]; draw();
  };
  // Après chaque dessin (et chaque seconde) : texte prêt → résumé ; résumé fini → la page du résultat.
  const suite = () => {
    for (const id of Object.keys(P.enchaine)) {
      const d = DATA.find(x => x.rec && String(x.rec.id) === id), rec = d && d.rec;
      if (!rec) { delete P.enchaine[id]; continue; }
      if (enCoursT(rec) || enCoursR(rec) || (P.part && P.part[id])) continue;
      if (rec.segs.length && !rec.partial) { const mode = P.enchaine[id]; delete P.enchaine[id]; Resume.lance(rec, mode).then(() => fini(rec)); }
      else if (!Reel.demandeLangue || Reel.demandeLangue.id !== rec.id) { delete P.enchaine[id]; delete P.attente[id]; setTimeout(draw, 0); }   // la transcription n'a pas abouti : le message de l'app reste sur la page ; relecture Fable (11 déc.) : la page est redessinée, sinon l'écran restait sur « Le texte s'écrit… »
    }
  };
  const fini = rec => { if (!P.attente[rec.id]) return; delete P.attente[rec.id];
    if (current() === rec && (S.screen === 'process' || S.droite === 'process')) { if (S.screen === 'process') S.screen = 'text'; if (S.droite === 'process') S.droite = 'text'; if (window.P16C && P16C.onglet) P16C.onglet('r'); }
    draw(); };
  { const avant = draw; draw = (...a) => {
    // Pendant « Transcrire et résumer », l’interview reste sur l’écran d’attente jusqu’au résumé (le moteur rouvre sinon la page du texte).
    const rec = current(); if (rec && P.attente[rec.id]) { if (S.screen === 'text') S.screen = 'process'; if (S.droite === 'text') S.droite = 'process'; }
    avant(...a); if (Object.keys(P.enchaine).length) setTimeout(suite, 0); }; }
  setInterval(() => { if (Object.keys(P.enchaine).length) suite(); }, 1000);

  // ---------- Les gestes ----------
  { const avant = Reel.action;
    Reel.action = (a, el, i) => {
      if ((a === 'where' || a === 'model' || a === 'p16t' || a === 'p16defT') && el && el.dataset && P.bientot(el.dataset.v)) return true;   // « bientôt » : rien ne se passe
      if (a === 'p16defT' || a === 'p16defR') { Reel.settings[a === 'p16defT' ? 'voice' : 'resume'] = el.dataset.v; remember(); draw(); return true; }   // Réglages : gardé dans localStorage
      if (!/^p16[a-z]/.test(a)) return avant(a, el, i);
      const rec = current(); if (!rec) return true;
      const v = el.dataset.v;
      if (a === 'p16nb') { rec.combien = +v; delete rec.p16t; P.msg[rec.id] = false; Base.save(rec).catch(fail); draw(); return true; }   // la règle s'applique dès la réponse
      if (a === 'p16go') {
        if (!rec.combien) { P.msg[rec.id] = true; draw(); clearTimeout(P.msgT); P.msgT = setTimeout(() => { P.msg[rec.id] = false; draw(); }, 3500); return true; }
        P.msg[rec.id] = false; P.lancer(rec); return true; }
      if (a === 'p16modeles') { P.acc = null; S.sheet = { t: 'p16modeles' }; draw(); return true; }
      if (a === 'p16acc') { P.acc = P.acc === v ? null : v; draw(); return true; }
      if (a === 'p16t') { if (v === P.suggereT(rec.combien)) delete rec.p16t; else rec.p16t = v; P.acc = null; Base.save(rec).catch(fail); draw(); return true; }
      if (a === 'p16r') { if (v === P.suggereR()) delete rec.p16r; else rec.p16r = v; P.acc = null; Base.save(rec).catch(fail); draw(); return true; }
      if (a === 'p16stop') { delete P.enchaine[rec.id]; delete P.attente[rec.id];
        if (enCoursT(rec)) stopJob('Calcul arrêté.'); if (enCoursR(rec) && Resume.enCours.arret) Resume.enCours.arret();
        S.screen = rec.segs.length ? 'text' : 'process'; draw(); return true; }
      return true;
    };
  }
  // Le nom prérempli s'efface quand on y pose le curseur ; si l'on repart sans rien taper, il revient (P11). L'enregistrement du nom reste
  // celui de la fiche de l'app (champ « m1 », moteur/ecrans.js) : un nom vide redonne « Interview du … ».
  document.addEventListener('focusin', e => { const t = e.target; if (!t.classList || !t.classList.contains('p16nom')) return; t.dataset.avant = t.value; t.value = ''; });
  document.addEventListener('focusout', e => { const t = e.target; if (!t.classList || !t.classList.contains('p16nom') || t.dataset.avant == null) return;
    if (!t.value.trim()) t.value = t.dataset.avant; delete t.dataset.avant; });
  document.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.classList && e.target.classList.contains('p16nom')) { e.preventDefault(); e.target.blur(); } });
}
