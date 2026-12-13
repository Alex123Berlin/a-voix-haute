'use strict';
// P16 (11 déc. 2026, maquette validée : a-voix-haute-revue-2026-12-11/prototypes/p16) — partie A :
//  - la règle de service par défaut : ElevenLabs pour la transcription (12 déc. 2026 ; avant : 2 personnes → Groq) ; le résumé toujours par Groq ;
//  - « Prêt pour la transcription » (page d'après l'enregistrement) : carte du nom + forme d'onde, « Vous allez obtenir : »,
//    nombre de personnes obligatoire (message de 3,5 s), [Transcrire et résumer] [Plus tard] [⋯] fixés en bas ;
//  - la fenêtre « ⋯ » des modèles, en accordéon (Mode de transcription / Mode de résumé) ;
//  - l'écran d'attente : « Le texte s'écrit… » puis « Le résumé se prépare… », avec les vraies étapes du moteur.
// Les moteurs ne changent pas : transcribe() (ecrans.js), Resume.lance() (resume.js), Base.save, la fenêtre « Via mon ordinateur ».
{
  const P = window.P16 = { msg: {}, msgT: 0, acc: null, enchaine: {}, attente: {}, onde: {}, ondeEnCours: {} };
  // ---------- La règle et les choix gardés sur l'interview ----------
  // rec.combien : nombre de personnes ; rec.p16t / rec.p16r : un choix fait à la main dans « ⋯ » (absent = la règle).
  // 11 déc. 2026 (demande) : le choix par défaut se fait dans les Réglages (Reel.settings.voice : scribe, groq ou auto ;
  // Reel.settings.resume : groq ou local). « auto » = l'ancienne règle (2 personnes : Groq ; 3 et plus : ElevenLabs).
  // 11 déc. 2026, soir (décision de l'utilisateur) : plus de « Transcription par défaut » dans les Réglages : la règle s'applique toujours
  // (2 personnes : Groq ; 3 et plus : ElevenLabs). Un ancien choix gardé (localStorage) ne compte plus ; le « ⋯ » force encore un service pour une interview.
  // 12 déc. 2026 (décision de l'utilisateur) : la transcription se fait TOUJOURS par ElevenLabs, quel que soit le nombre de personnes
  // (avant : 2 personnes → Groq). Groq reste au choix dans le « ⋯ » d'une interview.
  Reel.settings.voice = 'scribe';
  P.defT = () => 'scribe';
  // 11 déc. 2026, soir (décision de l'utilisateur) : plus de « Résumé par défaut » non plus : toujours Groq, sauf choix dans le « ⋯ » ou sur
  // « Obtenir un nouveau résumé ». Un ancien réglage gardé ne compte plus.
  Reel.settings.resume = 'groq';
  // 12 déc. 2026, soir (demande : « quand je change le service du résumé, je veux qu'il reste ma préférence jusqu'à ce que je change ») :
  // le dernier service choisi à la main pour un résumé (« ⋯ » ou « Obtenir un nouveau résumé ») devient le choix par défaut, gardé sur
  // cet appareil (Reel.settings.resumePref) ; sans choix : Groq.
  // 13 déc. 2026 (contrôle de production) : « local » est grisé pour la TRANSCRIPTION seulement ; le résumé « Sur cet appareil » marche,
  // son choix doit donc rester la préférence (avant, P.bientot('local') le faisait retomber sur Groq).
  P.defR = () => { const v = Reel.settings.resumePref; return v && v !== 'computer' && window.Resume && Resume.MODES.some(m => m[0] === v) ? v : 'groq'; };
  P.notePrefR = v => { if (v && Reel.settings.resumePref !== v) { Reel.settings.resumePref = v; remember(); } };
  P.suggereT = n => P.defT() === 'auto' ? ((n || 2) <= 2 ? 'groq' : 'scribe') : P.defT();
  P.suggereR = () => P.defR();
  // 11 déc. 2026 (décision) : « Via mon ordinateur » est grisé, avec « bientôt », partout où il apparaît (iPhone : computer ; Mac : local).
  P.bientot = id => id === 'computer' || id === 'local';
  P.BIENTOT = '<span class="bientot-tag">bientôt</span>';
  const T_IDS = () => MODELS.voice.map(m => m[0]).filter(id => !P.bientot(id));
  // 11 déc. 2026 (audit cycles I3) : un son de plus de 24 Mo trop long pour être découpé sur cet appareil (Decoupe, ecrans.js) : Groq ne
  // pourrait pas le prendre ; la règle propose alors ElevenLabs (pas de limite de poids), avec sa raison dans « ⋯ ».
  const horsGroq = rec => typeof Decoupe !== 'undefined' && Decoupe.horsGroq(rec);
  P.suggereRec = rec => { const t = P.suggereT(rec.combien); return t === 'groq' && horsGroq(rec) ? 'scribe' : t; };
  P.tSvc = rec => rec.p16t && T_IDS().includes(rec.p16t) ? rec.p16t : P.suggereRec(rec);
  P.rSvc = rec => rec.p16r && Resume.MODES.some(m => m[0] === rec.p16r) ? rec.p16r : P.suggereR();
  const COURT_T = { groq: 'Groq', scribe: 'ElevenLabs', computer: 'Mon ordinateur', local: 'Mon ordinateur' }, COURT_R = { groq: 'Groq', claude: 'Claude', local: 'Sur cet appareil' };
  const NOM_T = { groq: 'Groq', scribe: 'ElevenLabs', computer: 'sur votre Mac', local: 'sur cet ordinateur' }, NOM_R = { groq: 'Groq', claude: 'Claude', local: 'sur cet appareil' };
  // Lignes vertes de P16 (sous le choix suggéré)
  // 11 déc. 2026 (demande) : la ligne verte suit le réglage ; en mode Automatique, les phrases de la règle restent.
  const POURQUOI_AUTO = { groq: 'Suggéré avec 2 personnes : gratuit.', scribe: 'ElevenLabs reconnaît mieux qui parle quand vous êtes nombreux.' };
  P.DEFAUT = 'Suggéré : gratuit.';   // 12 déc. 2026, soir (demande : Groq n'est pas « rapide » pour un résumé long)   // 11 déc. 2026, soir : plus de choix par défaut dans les Réglages
  P.pourquoiT = id => P.defT() === 'auto' ? POURQUOI_AUTO[id] || '' : id === 'scribe' ? 'Suggéré : distingue le mieux qui parle.' : P.DEFAUT;
  P.pourquoiR = id => id && id !== 'groq' ? 'Votre dernier choix.' : P.DEFAUT;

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
  // 90 barres. Tant que le calcul n'est pas fini (ou s'il échoue), une ligne plate. Seule exception : l'illustration des sons trop longs (plus bas).
  const N_BARRES = 90;
  // 11 déc. 2026 (audit cycles I4) : décoder un long son prend beaucoup de mémoire (Safari peut fermer la page, à chaque ouverture).
  // Au-delà de ONDE_MIN minutes ou ONDE_MO Mo d'un seul bloc (souvent un fichier importé), rien n'est décodé.
  // 12 déc. 2026 (demande de l'utilisateur) : pas de ligne plate pour ces parties, mais une onde d'ILLUSTRATION, même dessin et même couleur que
  // la vraie : des barres de hauteurs variées, toujours les mêmes pour une interview (tirées de son numéro), sans lire le son. Le curseur et le
  // toucher dans l'onde marchent comme avant, sur toute la durée. Les enregistrements de l'app (parties de 10 min) ne sont pas touchés.
  const ONDE_MIN = 15, ONDE_MO = 25;
  // Hauteurs d'illustration : un tirage fixe (mulberry32) à partir du numéro de l'interview et de la partie, adouci d'une barre à l'autre.
  P.ondeIllustration = (id, k, n) => { let t = (Number(id) % 2147483647 + k * 7919) >>> 0; const r = () => { t = (t + 0x6D2B79F5) >>> 0; let x = Math.imul(t ^ (t >>> 15), 1 | t); x ^= x + Math.imul(x ^ (x >>> 7), 61 | x); return ((x ^ (x >>> 14)) >>> 0) / 4294967296; };
    let v = 0.5; return Array.from({ length: n }, () => (v = Math.min(0.95, Math.max(0.2, v * 0.45 + (0.2 + r() * 0.75) * 0.55)))); };
  P.ondeTropLourde = (part, taille) => ((part && part.ms) || 0) > ONDE_MIN * 60000 || (taille || (part && part.bytes) || 0) > ONDE_MO * 1e6;
  async function calculeOnde(rec) {
    if (P.onde[rec.id] || P.ondeEnCours[rec.id] || !rec.parts || !rec.parts.length) return;
    P.ondeEnCours[rec.id] = true;
    try {
      const total = rec.parts.reduce((n, p) => n + (p.ms || 0), 0) || rec.parts.length, pics = new Array(N_BARRES).fill(0);
      let avant = 0;
      const illustre = k => { const part = rec.parts[k].ms || 0, d0 = avant / total, d1 = (avant + (part || total / rec.parts.length)) / total, b0 = Math.floor(d0 * N_BARRES), b1 = Math.min(N_BARRES, Math.ceil(d1 * N_BARRES)), h = P.ondeIllustration(rec.id, k, Math.max(0, b1 - b0));
        for (let b = b0; b < b1; b++) faux[b] = Math.max(faux[b] || 0, h[b - b0]); avant += part; };
      const faux = [];
      for (let k = 0; k < rec.parts.length; k++) {
        if (P.ondeTropLourde(rec.parts[k])) { illustre(k); continue; }
        const blob = await Base.audio(rec, k); if (!blob) continue;
        if (P.ondeTropLourde(rec.parts[k], blob.size)) { illustre(k); continue; }
        const x = await pcm(blob), part = rec.parts[k].ms || (x.length / 16), d0 = avant / total, d1 = (avant + part) / total;
        for (let b = Math.floor(d0 * N_BARRES); b < Math.min(N_BARRES, Math.ceil(d1 * N_BARRES)); b++) {
          const a = Math.max(0, Math.floor(((b / N_BARRES) - d0) / (d1 - d0) * x.length)), z = Math.min(x.length, Math.floor((((b + 1) / N_BARRES) - d0) / (d1 - d0) * x.length));
          let s = 0, n = 0; for (let i = a; i < z; i += 8) { s += x[i] * x[i]; n++; }
          pics[b] = Math.max(pics[b], n ? Math.sqrt(s / n) : 0);
        }
        avant += part;
      }
      const max = Math.max(...pics) || 1;   // les vraies parties à leur échelle ; l'illustration (entre 0,2 et 0,95) telle quelle
      P.onde[rec.id] = pics.map((v, b) => faux[b] !== undefined ? Math.max(faux[b], v / max) : v / max);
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
    const a = Lecteur.key === rec.id + '/' + part ? Lecteur.audio : null, at = Math.min(tot, (a ? a.currentTime : 0) + off), joue = !!a && !a.paused && !(window.P16R && P16R.voixJoue && P16R.voixJoue());   // pendant « Écouter la voix » (p16-resultat.js) : montré en pause
    const pc = tot ? at / tot * 100 : 0, lit = rec.parts && rec.parts.length;
    return `<div class="ondelec" data-id="${rec.id}" style="--p:${pc.toFixed(2)}%">${lit ? `<button class="p16lire" data-act="play" aria-label="${joue ? 'Mettre en pause' : 'Écouter l’enregistrement'}">${joue ? ic.pause : ic.play}</button>` : ''}<div class="ondezone"${lit ? ` role="slider" tabindex="0" aria-label="Position dans l’enregistrement" aria-valuemin="0" aria-valuemax="${Math.round(tot)}" aria-valuenow="${Math.round(at)}" aria-valuetext="${mmss(at)} sur ${mmss(tot)}"` : ''}><svg class="onde" viewBox="0 0 360 24" preserveAspectRatio="none" role="img" aria-label="Variations sonores de l’interview">${b}</svg><svg class="onde jouee" viewBox="0 0 360 24" preserveAspectRatio="none" aria-hidden="true">${b}</svg>${lit ? '<i class="curseur" aria-hidden="true"></i>' : ''}</div>${lit ? `<input id="seek" type="range" hidden min="0" max="${tot.toFixed(1)}" step="0.1" value="${at}" data-off="${off}" tabindex="-1" aria-hidden="true"><span id="pos" hidden></span>` : ''}</div>`; };
  // Pendant la lecture : la partie jouée, le curseur et le bouton suivent (Lecteur.onChange, appelé par le son).
  const majOnde = () => { const z = document.querySelector(':is(.p16apres,.p16r-tete) .ondelec'), seek = document.getElementById('seek'); if (!z || !seek) return;
    const tot = +seek.max, at = Math.min(tot, +seek.value), b = z.querySelector('.p16lire'), r = z.querySelector('.ondezone'), a = Lecteur.audio, joue = !!a && !a.paused && Lecteur.key.startsWith(z.dataset.id + '/') && !(window.P16R && P16R.voixJoue && P16R.voixJoue());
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
  // 11 déc. 2026 (audit navigation G2) : la question « Combien de personnes… » et ses chiffres sont dans le bloc fixe du bas, juste au-dessus de
  // « Transcrire et résumer » : toujours visibles, même sur un petit iPhone (avant, en 320×568, ils étaient cachés sous les boutons).
  const titreDe = rec => (DATA[S.cur] && DATA[S.cur][1]) || titreAuto(rec.id);
  // Audit cycles M4 (11 déc. 2026) : une transcription interrompue (app fermée en route) le dit ; « Transcrire et résumer » la reprend là où
  // elle s'est arrêtée, sans renvoyer ce qui est déjà fait (rec.partial, moteur/ecrans.js).
  const reprise = rec => { const p = rec.partial; if (!p || !(p.part > 0 || p.done > 0 || (p.segs && p.segs.length))) return '';
    const morceau = ONLINE[p.model] && typeof Decoupe !== 'undefined' ? (p.done || 0) * Decoupe.MORCEAU : 0, a0 = Reel.debut(rec, Math.min(p.part || 0, rec.parts.length - 1)) + morceau, a = rec.ms > 0 ? Math.min(a0, rec.ms / 1000) : a0;
    return `<p class="small p16reprise" role="status">Transcription interrompue : « Transcrire et résumer » la reprendra à ${mmss(a)}. Ce qui est déjà transcrit est gardé.</p>`; };
  // Audit cycles M16 (11 déc. 2026) : un enregistrement coupé par la fermeture de l'app (Base.recover, moteur.js) le dit.
  const coupe = rec => rec.interrompu && !rec.segs.length ? `<p class="small p16reprise" role="status">Enregistrement interrompu : l’app a été fermée pendant l’enregistrement. Le son est gardé jusqu’à ${mmss((rec.ms || 0) / 1000)} ; les toutes dernières secondes peuvent manquer.</p>` : '';
  // 12 déc. 2026, soir (demande) : « Vous allez obtenir » dit quel service fera la transcription et le résumé ; le nom se touche pour
  // en changer (ouvre la fenêtre « ⋯ » sur la bonne partie). Le choix du résumé reste la préférence (P.notePrefR).
  const AVEC_T = { scribe: 'avec ElevenLabs', groq: 'avec Groq', computer: 'sur votre Mac', local: 'sur cet ordinateur' }, AVEC_R = { groq: 'avec Groq', claude: 'avec Claude', local: 'sur cet appareil' };
  const avecSvc = (k, id) => { const t = (k === 't' ? AVEC_T : AVEC_R)[id] || '', m = t.match(/^(avec|sur) (.*)$/);
    return m ? `${m[1]} <button class="p16svc" data-act="p16choisir" data-v="${k}" aria-label="Changer : ${esc(t)}">${esc(m[2])}</button>` : ''; };
  const pageApres = rec => {
    const n = rec.combien, msg = P.msg[rec.id];
    if (!P.onde[rec.id]) setTimeout(() => calculeOnde(rec), 0);
    return `${window.P16R && P16R.toastHtml ? P16R.toastHtml() : ''}${nav('home', '')}<div class="scroll apres p16apres">
    <h1 class="pagetitre">Prêt pour la transcription</h1>
    <div class="card compact"><span class="illuc">${ILLU}</span><div class="nomonde"><label class="nomligne">${CRAYON}<input id="m1" class="p16nom" value="${esc(titreDe(rec))}" aria-label="Nom de l’interview" maxlength="120" enterkeyhint="done" autocomplete="off"></label>${onde(rec)}</div></div>
    ${coupe(rec)}${reprise(rec)}<i class="ressort"></i>
    <h2 class="pagetitre generer">Vous allez obtenir :</h2>
    <div class="what obtenir">
      <div>${IC_TEXTE}<span>Une transcription de l’interview ${avecSvc('t', P.tSvc(rec))}</span></div>
      <div>${IC_RESUME}<span>Un résumé, de quelques lignes à 4 pages ${avecSvc('r', P.rSvc(rec))}</span></div>
      <div>${IC_WORD}<span>Un Word prêt à télécharger</span></div>
    </div>
    <i class="ressort bas"></i>
    ${message()}
  </div>
  <div class="pied p16pied">${msg ? '<p class="msgnb" role="status">Indiquez d’abord combien de personnes ont parlé</p>' : ''}
    <div class="p16q"><p class="q3">Combien de personnes ont parlé, vous compris ?</p>
    <div class="combien p16combien" role="group" aria-label="Nombre de personnes">${[2, 3, 4, 5].map(k => `<button class="${n === k ? 'on' : ''}" data-act="p16nb" data-v="${k}" aria-pressed="${n === k}">${k === 5 ? '5+' : k}</button>`).join('')}</div></div>
    <button class="btn" data-act="p16go">Transcrire et résumer</button>
    <div class="plusrang"><button class="btn soft" data-go="home">Plus tard</button><button class="more" data-act="p16modeles" aria-label="Choix des modèles">${TROIS}</button></div></div>${tabs('home')}`;
  };

  // ---------- L'attente : le texte, puis le résumé ----------
  const enCoursT = rec => !!(Reel.job && Reel.job.id === rec.id && Reel.job.kind === 'transcribe');
  const enCoursR = rec => !!(Resume.enCours && Resume.enCours.id === rec.id);
  P.attend = rec => enCoursT(rec) || enCoursR(rec) || !!P.enchaine[rec.id];
  const pageAttente = rec => {
    const d = DATA[S.cur], e2 = !enCoursT(rec) && rec.segs.length > 0, t = enCoursT(rec) && rec.partial && NOM_T[rec.partial.model] ? rec.partial.model : P.tSvc(rec), r = P.enchaine[rec.id] || (Resume.enCours && Resume.enCours.mode) || P.rSvc(rec);
    const nomT = ONLINE[t] ? NOM_T[t] : NOM_T[t], nomR = NOM_R[r] || r;
    const etape = e2 ? (Resume.enCours && Resume.enCours.etape) || 'Résumé en cours…' : Reel.job ? Reel.job.step : '';
    const fait = rec.partial && rec.parts.length ? Math.min(1, (rec.partial.part || 0) / rec.parts.length) : 0, pc = e2 ? (Resume.enCours && Resume.enCours.pct > 0 ? Resume.enCours.pct : 2) : Math.round(8 + fait * 42);   // 12 déc. 2026 : la barre du résumé suit son pourcentage (resume.js)
    return `${nav('home', '')}<div class="tete p16tete"><div class="headcard"><span class="pic">${ILLU}</span><span class="txt"><span class="subject">${esc(d[1])}</span>${(() => { const q = window.P16R && P16R.qui ? P16R.qui(d) : d[0].startsWith('À préciser') ? '' : d[0]; return q ? `<span class="who">${esc(q)}</span>` : ''; })()}<span class="meta">${d[3]} · ${d[4]}</span></span></div></div>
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

  // ---------- Réglages ----------
  // 11 déc. 2026, soir (décision de l'utilisateur) : « Transcription par défaut » et « Résumé par défaut » sont retirés des Réglages.
  // La règle s'applique d'office (transcription : ElevenLabs ; résumé : Groq) ; le « ⋯ » change pour une interview.
  P.reglages = () => '';

  // ---------- La fenêtre « ⋯ » des modèles, en accordéon ----------
  const ligne = (kind, id, titre, desc, choisi, suggere, rec) => {
    if (kind === 't' && P.bientot(id)) return `<button class="row bientot" disabled aria-disabled="true"><span class="radio"></span><span style="flex:1"><b>${titre}</b>${P.BIENTOT}<span class="d">${desc}</span></span></button>`;
    const cle = ONLINE[id] && !aCle(id) ? `<span class="d" style="color:var(--warn)">🔑 ${ONLINE[id].faut}</span>` : '';
    const why = id === suggere ? (kind === 't' ? (rec && id === 'scribe' && horsGroq(rec) ? 'Suggéré : ce son est trop lourd pour Groq (25 Mo au plus par envoi).' : P.pourquoiT(id)) : P.pourquoiR(id)) : '';
    return `<button class="row ${choisi === id ? 'sel' : ''}" data-act="p16${kind}" data-v="${id}" aria-pressed="${choisi === id}"><span class="radio"></span><span style="flex:1"><b>${titre}</b><span class="d">${desc}</span>${cle}${why ? `<span class="pourquoi">${why}</span>` : ''}</span></button>`;
  };
  // 11 déc. 2026 (audit cycles I7) : avant la transcription (souvent sur le terrain, sans réseau), le son n'est que dans la mémoire du
  // navigateur. Le « ⋯ » de cette page propose donc aussi « Envoyer le fichier d’interview » : le même geste que dans le « ⋯ » de l'écran de
  // résultat (P16R, « p16Fichier » : AirDrop, Fichiers, Drive… sur l'iPhone ; « Enregistrer sous » sur le Mac). Il compte comme copie de sécurité.
  const copie = rec => rec.parts && rec.parts.length && window.P16R ? `<button class="row p16copie" data-act="p16Fichier"><span style="flex:1"><b>Envoyer le fichier d’interview</b><span class="d">Une copie de sécurité du son, hors de l’app${selon(' (AirDrop, Fichiers…), même sans réseau', '')}.</span></span><span class="chev" aria-hidden="true">›</span></button>` : '';
  const fenetreModeles = rec => {
    const t = P.tSvc(rec), r = P.rSvc(rec);
    const tete = (k, titre, choix) => `<button class="acc-tete ${P.acc === k ? 'ouvert' : ''}" data-act="p16acc" data-v="${k}" aria-expanded="${P.acc === k}"><span><b>${titre}</b><small>${choix}</small></span><span class="chev" aria-hidden="true">›</span></button>`;
    return `<div class="sheet p16sheet" data-act="close"><div data-act="none" role="dialog" aria-modal="true" aria-label="Choix des modèles" tabindex="-1"><div class="grab"></div><div class="acc">
      ${tete('t', 'Mode de transcription', COURT_T[t])}
      ${P.acc === 't' ? `<div class="alt">${MODELS.voice.map(m => ligne('t', m[0], m[1], m[2], t, P.suggereRec(rec), rec)).join('')}</div>` : ''}
      ${tete('r', 'Mode de résumé', COURT_R[r])}
      ${P.acc === 'r' ? `<div class="alt">${Resume.MODES.map(m => ligne('r', m[0], m[1], m[2], r, P.suggereR())).join('')}</div>` : ''}
      </div>${copie(rec)}<button class="btn" data-act="close2" style="margin-top:14px">Valider</button>
      <button class="btn soft p16suppr" data-act="delHere" style="margin-top:8px;color:var(--rec)">Supprimer l’interview</button></div></div>`;   // 11 déc. 2026 (audit navigation G8) : supprimer sans passer par le glissé de la liste
  };
  const avantSheet = sheet;
  sheet = () => { const rec = current(); if (S.sheet && S.sheet.t === 'p16modeles' && rec) return fenetreModeles(rec); return avantSheet(); };

  // ---------- Lancer : transcription, puis résumé tout de suite après (un seul clic de la personne) ----------
  P.lancer = async rec => {
    const t = P.tSvc(rec), r = P.rSvc(rec);
    rec.where = t;
    if (t === 'computer') { await Base.save(rec).catch(fail); S.sheet = { t: 'later' }; return draw(); }   // iPhone : la marche à suivre existante (AirDrop vers le Mac)
    // 11 déc. 2026 (audit cycles I2) : seule la clé de la TRANSCRIPTION bloque le départ. Sans clé du résumé (Groq), le texte est fait quand même ;
    // le résumé échoue ensuite avec « Il faut une clé Groq… » et l’écran de résultat propose « Ajouter ma clé Groq » (p16-resultat.js).
    if (ONLINE[t] && !aCle(t)) { S.sheet = { t: 'nokey', svc: t }; return draw(); }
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
    if (current() === rec && (S.screen === 'process' || S.droite === 'process')) { if (S.screen === 'process') S.screen = 'text'; if (S.droite === 'process') S.droite = 'text'; if (window.P16R && P16R.onglet) P16R.onglet.delete(rec.id); }   // 11 déc. 2026, soir (demande) : fini, l'onglet Transcription s'affiche d'abord
    draw(); };
  { const avant = draw; draw = (...a) => {
    // Pendant « Transcrire et résumer », l’interview reste sur l’écran d’attente jusqu’au résumé (le moteur rouvre sinon la page du texte).
    // 11 déc. 2026 (demande) : de même pendant TOUTE transcription ou tout résumé de l'interview ouverte (Retranscrire, Résumer, reprise…),
    // sur l'iPhone comme sur le Mac : l'écran d'attente P16, jamais l'ancienne page du texte avec son cadre « Envoi à … ».
    const rec = current(); if (rec && (P.attente[rec.id] || enCoursT(rec) || enCoursR(rec))) { if (S.screen === 'text') S.screen = 'process'; if (S.droite === 'text') S.droite = 'process'; }
    avant(...a); if (Object.keys(P.enchaine).length) setTimeout(suite, 0); }; }
  setInterval(() => { if (Object.keys(P.enchaine).length) suite(); }, 1000);

  // ---------- Les gestes ----------
  { const avant = Reel.action;
    Reel.action = (a, el, i) => {
      if ((a === 'where' || a === 'model' || a === 'p16t' || a === 'p16defT') && el && el.dataset && P.bientot(el.dataset.v)) return true;   // « bientôt » : rien ne se passe
      if (a === 'p16defT' || a === 'p16defR') return true;   // plus de choix par défaut dans les Réglages (11 déc. 2026, soir)
      if (!/^p16[a-z]/.test(a)) return avant(a, el, i);
      const rec = current(); if (!rec) return true;
      const v = el.dataset.v;
      if (a === 'p16nb') { rec.combien = +v; delete rec.p16t; P.msg[rec.id] = false; Base.save(rec).catch(fail); draw(); return true; }   // la règle s'applique dès la réponse
      if (a === 'p16go') {
        if (!rec.combien) { P.msg[rec.id] = true; draw(); clearTimeout(P.msgT); P.msgT = setTimeout(() => { P.msg[rec.id] = false; draw(); }, 3500); return true; }
        P.msg[rec.id] = false; P.lancer(rec); return true; }
      if (a === 'p16modeles') { P.acc = null; S.sheet = { t: 'p16modeles' }; draw(); return true; }
      if (a === 'p16choisir') { P.acc = v; S.sheet = { t: 'p16modeles' }; draw(); return true; }
      if (a === 'p16acc') { P.acc = P.acc === v ? null : v; draw(); return true; }
      if (a === 'p16t') { if (v === P.suggereRec(rec)) delete rec.p16t; else rec.p16t = v; P.acc = null; Base.save(rec).catch(fail); draw(); return true; }
      if (a === 'p16r') { P.notePrefR(v); delete rec.p16r;   // 12 déc. 2026 : le choix devient la préférence (P.defR), plus besoin de le garder sur l'interview
 P.acc = null; Base.save(rec).catch(fail); draw(); return true; }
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

// 12 déc. 2026, soir : le nom du service, touchable, dans « Vous allez obtenir ».
document.head.insertAdjacentHTML('beforeend', '<style>.p16svc{font:inherit;font-weight:650;color:var(--rouge,#B0432B);background:none;border:0;padding:0 2px;min-height:0;text-decoration:underline;text-underline-offset:3px;cursor:pointer;position:relative}.p16svc::before{content:"";position:absolute;left:50%;top:50%;width:max(100%,44px);height:44px;transform:translate(-50%,-50%)}</style>');
