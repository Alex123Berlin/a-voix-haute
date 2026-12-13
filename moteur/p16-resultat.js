// 11 déc. 2026 (maquette validée P16, agent C) : l'écran de RÉSULTAT d'une interview (iPhone, et colonne de droite du Mac).
// Ordre (P16) : barre du haut (retour, Rechercher), cadre de l'interview, cadre « Indiquer le nom des interlocuteurs » (seulement quand
// la transcription ET le résumé sont prêts, jusqu'à « Valider les noms »), onglets Transcription | Résumé, le texte ; en bas, fixés :
// [Exporter en Word] [⋯]. « Exporter en Word » = aperçu, puis « Envoyer par » (iPhone : feuille de partage) ou « Enregistrer sous » (Mac).
// « ⋯ » = fenêtre sans titre :
// Envoyer le fichier d'interview, Retranscrire mon interview, Obtenir un nouveau résumé, [Annuler] [Supprimer].
// Rien n'est simulé : Word = Sauve.word (le même que dans la copie) ; fichier d'interview = Sauve.build ; retranscrire = la transcription de
// l'appli (S.choix + « combien ») ; nouveau résumé = moteur/resume.js (Resume.mode + « resValide ») ; supprimer = « delYes » (corbeille).
// Posé par-dessus prototype.html et moteur/ecrans.js : V.text, sheet() et segs() sont enveloppés ; l'ancien écran reste pour les démos,
// pendant « Modifier » et pendant un calcul en cours sur l'interview.
{
  const P = window.P16R = { onglet: new Map(), toast: null, refaire: null, fichier: null };
  const ICS = {
    share: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M12 15V3M7 8l5-5 5 5M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7"/></svg>',
    trois: '<svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="2.2"/><circle cx="12" cy="12" r="2.2"/><circle cx="19" cy="12" r="2.2"/></svg>',
    enreg: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12M7 10l5 5 5-5M5 15v4a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-4"/></svg>',
    ok: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="3.2" stroke-linecap="round" aria-hidden="true"><path d="m5 12 5 5L20 7"/></svg>' };

  // ---------- Ce qui est lu sur l'interview ----------
  const rec0 = () => { const d = DATA[S.cur]; return d && d.rec && S.segs === d.rec.segs ? d.rec : null; };
  const vus = rec => (rec.segs || []).filter(g => !g.hors && typeof g.x === 'string' && g.x.trim());
  // P16 : notre écran, sauf pendant un calcul (transcription) sur cette interview : l'ancien écran sait le montrer.
  // 11 déc. 2026 (décision de l'utilisateur : « je ne veux pas de l'option modifier l'interview ») : plus de « Modifier » ici ; S.modif est ignoré.
  const notre = rec => !!rec && vus(rec).length > 0 && !(Reel.job && Reel.job.id === rec.id);
  const voix = rec => { const L = []; vus(rec).forEach(g => { if (!L.includes(g.s)) L.push(g.s); }); return L; };
  // Le journaliste : celui choisi (rec.journaliste ; -1 = personne), sinon la voix devinée comme pour le Word (Fichiers.presse).
  const journaliste = rec => { if (Number.isInteger(rec.journaliste)) return rec.journaliste;
    try { const b = Fichiers.presse(vus(rec)).blocs.find(x => x.q); return b ? b.s : -1; } catch (e) { return -1; } };
  const resume = rec => rec.ai && rec.ai.resume && rec.ai.resume.text ? rec.ai.resume : null;
  const enResume = rec => !!(Resume.enCours && Resume.enCours.id === rec.id);
  const nomDe = s => (S.names[s] || '').trim() || `Interlocuteur ${s + 1}`;
  const initiales = n => n.split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0].toUpperCase()).join('') || '?';
  const tps = (g, i) => typeof g.start === 'number' ? `<button class="p16r-tps" data-act="loinEcoute" data-i="${i}" aria-label="Réécouter à ${esc(g.t)}">${esc(g.t)}</button>` : '';
  const nu = g => (Fichiers.repliques([g]).find(r => r.x) || { x: g.x.trim() }).x;   // le texte d'un morceau sans tiret de dialogue en tête
  const sansPuce = t => String(t).replace(/^\s*(?:[-•*·–—]|\d+[.)])\s+/, '');

  // ---------- Cadre « Indiquer le nom des interlocuteurs » ----------
  // P14 : seulement quand la transcription ET le résumé sont prêts ; jusqu'à « Valider les noms » (rec.quiOk). Champs de 36 px, case
  // « Journaliste » à droite (la toucher de nouveau la décoche) ; pas de « Personne n'est journaliste » ; « Valider les noms » toujours actif.
  const cadreNoms = rec => {
    // 11 déc. 2026 (décision de l'utilisateur) : le cadre vient quand le texte est prêt ET que le résumé est prêt OU a échoué (rec.resumeEchec) ;
    // pendant le calcul du résumé, rien ne change.
    if (rec.quiOk || enResume(rec) || (window.P16 && P16.attend && P16.attend(rec))) return '';   // relecture Fable (11 déc.) : aussi quand le résumé a été arrêté ou interrompu (app fermée)
    // 11 déc. 2026, soir (demandes) : iPhone = « Valider les noms » en bas du cadre, barre verte pleine largeur (44 px) ; Mac = bouton presque
    // carré, à droite des 2 premières voix (de la 1re citation au bas du 2e champ), centré entre « Journaliste » et le bord droit du cadre.
    // 11 déc. 2026 (audit navigation G4) : une ligne rappelle le geste caché du double toucher (changer le journaliste), sous le cadre.
    const astuce = '';   // 12 déc. 2026 (demande) : plus d'astuce sous les noms (le double toucher marche toujours).
    const L = lignesNoms(rec, 'p16nom', true), titre = '<b class="p16r-nt">Indiquer le nom des interlocuteurs</b>';
    if (typeof BUREAU === 'function' && BUREAU()) return `<div class="p16r-noms p16r-mac" role="group" aria-label="Indiquer le nom des interlocuteurs">${titre}<div class="p16r-duo"><div class="p16r-duo-g">${L.slice(0, 2).join('')}</div><div class="p16r-duo-d"><button class="p16r-btn sage p16r-valide" data-act="p16Noms">Valider<br>les noms</button></div></div>${L.slice(2).join('')}${astuce}</div>`;
    return `<div class="p16r-noms" role="group" aria-label="Indiquer le nom des interlocuteurs">${titre}${L.join('')}<button class="p16r-btn sage p16r-valide-bas" data-act="p16Noms">Valider les noms</button>${astuce}</div>`;
  };
  // Une ligne par voix : avatar, première phrase, nom, case « Journaliste » (aussi dans la fiche du haut, prefixe différent pour les id).
  // 11 déc. 2026 : un nom proposé par le résumé Groq (rec.ai.noms, moteur/resume.js : la personne se présente dans l'échange) pré-remplit un
  // champ encore vide, en italique ; il n'est gardé que si la personne le valide (« Valider les noms », ou en le corrigeant).
  const lignesNoms = (rec, pre, liste) => {
    const J = journaliste(rec), L = voix(rec), V = vus(rec), P0 = rec.ai && rec.ai.noms && rec.ai.noms.v || {};
    const out = L.map((s, k) => { const g = V.find(x => x.s === s), t = majuscule(nu(g)), court = t.length > 46 ? t.slice(0, 44).replace(/[\s,.;:]+\S*$/, '') + '…' : t, n = S.names[s] || '';
      const prop = !n.trim() && s !== J && typeof P0[s] === 'string' ? P0[s] : '', val = n || prop;
      return `<div class="p16r-vrow"><span class="p16r-av v${k % 4 + 1}" aria-hidden="true">${esc(initiales(val.trim() || '?'))}</span><div class="p16r-vcol"><div class="p16r-qrow"><q>${esc(court)}</q>${ecouteVoix(rec, g)}</div><div class="p16r-champj"><input id="${pre}-${s}" data-p16v="${s}" class="${prop ? 'propose' : n.trim() ? '' : 'vide'}" value="${esc(val)}" placeholder="Nom de la voix ${k + 1}" aria-label="Nom de la voix ${k + 1}${prop ? ' (proposé d’après l’interview, à vérifier)' : ''}"${prop ? ' title="Proposé d’après l’interview : à vérifier"' : ''} autocomplete="off" enterkeyhint="done" maxlength="60"><button class="p16r-jcase ${J === s ? 'on' : ''}" data-act="p16J" data-v="${s}" aria-pressed="${J === s}"><span class="bx">${J === s ? '✓' : ''}</span>Journaliste</button></div></div></div>`; });
    return liste ? out : out.join('');
  };

  // ---------- 11 déc. 2026 (demande : « Tu écris 2 fois la date par défaut ! ») : titre par défaut « Interview – <Nom> » ----------
  // <Nom> = la 1re voix nommée qui suit le journaliste dans l'ordre des voix (sans journaliste : la 1re voix nommée) ; aucun nom : « Interview ».
  // La date reste seulement sur la petite ligne. Le titre gardé sur l'appareil ne change pas (rec.meta[1] reste « Interview du … », donc
  // l'état de sauvegarde ne bouge pas) : le titre par défaut est CALCULÉ pour la fiche, la liste et le Word. Un titre écrit à la main
  // n'est jamais touché.
  const GENERIQUE = /^(Interlocuteur( \d+)?|Vous|Voix \d+)$/, ANCIEN = /^Interview du \d{1,2} \S+ à \d{1,2}[:h]\d{2}$/;
  const estDefaut = rec => { const t = String(rec && rec.meta && rec.meta[1] || '').trim(); return !t || t === titreAuto(rec.id) || ANCIEN.test(t); };
  const titreDefaut = (rec, noms) => { noms = noms || rec.names || []; const L = voix(rec), J = journaliste(rec), k = L.indexOf(J);
    const ordre = k < 0 ? L : [...L.slice(k + 1), ...L.slice(0, k)];
    const s = ordre.find(x => { const n = String(noms[x] || '').trim(); return n && !GENERIQUE.test(n); });
    return s === undefined ? 'Interview' : `Interview – ${String(noms[s]).trim()}`; };
  const titreDe = (rec, noms) => !rec || !rec.meta ? '' : estDefaut(rec) ? titreDefaut(rec, noms) : rec.meta[1];
  window.titreAffiche = rec => titreDe(rec, rec === rec0() ? S.names : undefined);   // aussi pour le Word (moteur/sauvegarde.js)
  // La ligne de la liste (row, moteur/ecrans.js) porte le titre affiché ; d.auto le marque comme « par défaut ».
  { const avant = row; row = rec => { const d = avant(rec); if (rec && rec.meta && estDefaut(rec)) d[1] = d.auto = titreDefaut(rec); return d; }; }
  // 11 déc. 2026 (audit navigation G6) : les interviews lues au démarrage peuvent l'être AVANT ce fichier (Reel.ready commence plus tôt) :
  // leur ligne gardait « Interview du … » sans le titre calculé. Elles sont reprises une fois la lecture finie.
  Promise.resolve(Reel.ready).then(() => { let n = 0; DATA.forEach(d => { if (d && d.rec && d.rec.meta && d.auto === undefined && estDefaut(d.rec)) { d[1] = d.auto = titreDefaut(d.rec); n++; } }); if (n) draw(); }).catch(() => {});
  // Reel.sync recopie d[1] dans rec.meta[1] : pour un titre par défaut, c'est le titre gardé (« Interview du … ») qui est recopié.
  { const avant = Reel.sync; Reel.sync = (...a) => { const d = DATA[S.cur], rec = d && d.rec, auto = !!rec && d.auto !== undefined && d[1] === d.auto && estDefaut(rec);
    if (auto) d[1] = rec.meta[1];
    const p = avant(...a);   // la recopie se fait tout de suite (avant le premier « await » de Reel.sync)
    if (auto && DATA[S.cur] === d) d[1] = d.auto = titreDefaut(rec, S.names);
    return p; }; }
  // Pendant la frappe d'un nom, le titre de la fiche du haut suit déjà.
  document.addEventListener('input', e => { const f = e.target; if (!f.dataset || f.dataset.p16v === undefined) return; f.classList.remove('propose'); const rec = rec0(); if (!rec || !estDefaut(rec)) return;
    const noms = [...S.names]; noms[+f.dataset.p16v] = f.value.trim() || f.dataset.p16avant || '';
    const t = titreDefaut(rec, noms); document.querySelectorAll('.p16r-head .subject').forEach(x => { x.textContent = t; }); });

  // ---------- Qui parle, d'après le sens (13 déc. 2026, moteur/voix-sens.js) ----------
  // L'appli PROPOSE (jamais de changement sans clic) : un cadre au début de chaque passage ou réplique concerné, « Corriger » / « Garder » ;
  // en haut du texte, le nombre de propositions, « Voir » et « Tout corriger » ; une correction faite garde « Annuler » à son début et
  // « Tout annuler » en haut. Le Word et le résumé suivant reprennent les voix corrigées (rec.segs).
  const propVS = rec => window.VoixSens ? VoixSens.propose(S.segs, { j: journaliste(rec), resume: rec.ai && rec.ai.voixSens }) : null;
  const VS_PAS_SUR = 'C’est une proposition de l’appli, pas une certitude.';
  const cadreVS = (x, vs) => { const fin = S.segs[x.i1] || {}, boutons = `<div><button data-act="p16VsCorriger" data-v="${x.i0}">Corriger</button><button data-act="p16VsGarder" data-v="${x.i0}">Garder</button></div>`;
    if (x.vers === null) return `<div class="joint p16r-vs"><b>Les voix ont pu s’inverser ici</b><span>D’après le sens, les voix semblent inversées sur les ${x.n} répliques suivantes${fin.t ? `, jusqu’à ${esc(fin.t)}` : ''} : les questions ne sont pas en gras, les récits le sont. ${VS_PAS_SUR}</span>${boutons}</div>`;
    return `<div class="joint p16r-vs"><b>Cette réplique semble être de l’autre voix</b><span>${x.vers === vs.j ? 'D’après le sens, c’est plutôt une question ou une relance du journaliste : elle devrait être en gras.' : 'D’après le sens (un récit à la première personne), elle semble dite par la personne interviewée : elle ne devrait pas être en gras.'}${x.source === 'resume' ? ' Repéré pendant le résumé.' : ''} ${VS_PAS_SUR}</span>${boutons}</div>`; };
  const hautVS = vs => { if (!vs || !window.VoixSens) return '';
    const n = vs.passages.length + vs.seules.length, r = vs.passages.reduce((t, p) => t + p.n, 0) + vs.seules.length, c = VoixSens.nbCorrigees(S.segs);
    return (n ? `<div class="joint p16r-vs"><b>Qui parle : ${n === 1 ? 'une correction proposée' : `${n} corrections proposées`}</b><span>D’après le sens (qui pose les questions, qui raconte sa vie), ${r === 1 ? 'une réplique semble attribuée' : `${r} répliques semblent attribuées`} à la mauvaise voix. Ce n’est pas sûr à 100 % : regardez dans le texte, puis corrigez ou gardez.</span><div><button data-act="p16VsVoir">Voir</button><button data-act="p16VsTout">Tout corriger</button></div></div>` : '')
      + (c ? `<p class="p16r-petit p16r-vsnote">Voix corrigées d’après le sens : ${c === 1 ? 'une réplique' : `${c} répliques`}. <button data-act="p16VsAnnuler">Tout annuler</button></p>` : ''); };

  // ---------- Onglet « Transcription » ----------
  // P8/P16 : le journaliste n'est jamais nommé, son texte est en gras ; 2 personnes : aucun nom ; 3 ou plus : « Nom : » devant les invités.
  // Personne n'est journaliste (-1) : chacun est nommé. Pas de puces. Passages consécutifs de la même voix réunis ; chapitres = intertitres.
  const transcription = (rec, q) => {
    const J = journaliste(rec), n = voix(rec).length, mk = x => marked(x, q);
    // 11 déc. 2026 (demande) : plus de bandeau « … en gras / Personne n'est journaliste… Changer ». À la place : un double-clic (double toucher
    // sur l'iPhone) sur un passage, à tout moment. Passage en gras → plus personne en gras ; passage d'une autre voix → cette voix devient le journaliste.
    const vs = propVS(rec), debuts = new Map(), vcVus = new Set();
    if (vs) for (const x of [...vs.passages, ...vs.seules]) debuts.set(x.i0, x);
    const verif = hautVS(vs);
    let h = '', bloc = null;
    const ferme = () => { if (!bloc) return; const gras = bloc.s === J, nom = !gras && n >= 3 && !bloc.suite;   // 11 déc. : 2 personnes = aucun nom, même sans journaliste
      h += `<p class="${gras ? 'jq' : 'ra'}" data-p16s="${bloc.s}">${nom ? `<span class="nm">${esc(nomDe(bloc.s))} : </span>` : ''}${bloc.x.join(' ')}</p>`; bloc = null; };
    // 11 déc. 2026, soir (demande) : les citations fortes (rec.ai.citations) sont soulignées en rouge là où elles sont dites (Fichiers.souligne),
    // même coupées entre deux répliques ; une citation introuvable mot pour mot n'est pas soulignée.
    const items = [];
    S.segs.forEach((g, i) => { if (g.hors || typeof g.x !== 'string' || !g.x.trim()) return;
      // 11 déc. 2026 (demande) : sans les tirets de dialogue du service ; chaque réplique qu'ils marquaient ouvre un paragraphe (Fichiers.repliques).
      Fichiers.repliques([g]).forEach((r, k) => { if (r.x) items.push({ g, i, k, ch: !k && g.ch, r, x: r.tiret || (!k && ouvreParole(S.segs, i)) ? majuscule(r.x) : r.x }); }); });
    const sous = Fichiers.souligne(items.map(it => it.x), Fichiers.citationsDe(rec.ai));
    items.forEach(({ g, i, k, ch, r, x }, n) => {
      if (ch) { ferme(); h += `<h4>${esc(ch)}</h4>`; }
      if (!k && debuts.has(i)) { ferme(); h += cadreVS(debuts.get(i), vs); }
      if (!k && g.s0 !== undefined && g.vc !== undefined && !vcVus.has(g.vc)) { vcVus.add(g.vc); ferme(); h += `<p class="p16r-petit p16r-vsnote">Voix corrigées ici d’après le sens. <button data-act="p16VsAnnuler" data-v="${g.vc}">Annuler</button></p>`; }
      let suite = false; if (bloc && (bloc.s !== g.s || r.tiret)) { suite = bloc.s === g.s; ferme(); }
      if (!bloc) bloc = { s: g.s, x: [], suite };
      bloc.x.push(Fichiers.decoupe(x, sous[n]).map(([t, u]) => u ? `<span class="p16r-cit">${mk(t)}</span>` : mk(t)).join('') + (r.fr ? ` <span class="tr">${mk(r.fr)}</span>` : '')); });
    ferme();
    return `<article class="p16r-doc">${verif}<div class="p16r-art">${h}</div></article>`;
  };

  // ---------- Onglet « Résumé » ----------
  // Les sections du résumé (moteur/resume.js) ; chaque citation forte retrouvée dans le texte porte son heure (elle relance l'écoute du
  // passage). 11 déc. 2026, soir (demande) : plus de bloc « Citations fortes » ; les citations sont soulignées dans l'onglet Transcription.
  // Sans résumé : la phrase dit où le demander.
  const ouEst = (rec, t) => { const n = norm(t).replace(/\s+/g, ' ').trim(); if (n.length < 8) return -1; return S.segs.findIndex(g => !g.hors && typeof g.x === 'string' && norm(g.x).replace(/\s+/g, ' ').includes(n)); };
  const resumeHtml = (rec, q) => {
    const R = resume(rec), mk = x => marked(Fichiers.nommer(x, S.names), q);
    if (enResume(rec)) { const E = Resume.enCours;
      return `<article class="p16r-doc" role="status"><h4>${E.mode === 'local' ? 'Résumé sur cet appareil…' : `Résumé via ${esc((ONLINE[E.mode] || {}).name || E.mode)}…`}</h4><p class="p16r-petit" id="res-etape">${esc(E.etape || '')}</p><button class="p16r-btn soft" data-act="resStop">Arrêter</button></article>`; }
    const err = R && Resume.erreur && P.errId === rec.id ? `<p class="p16r-err" role="alert">${esc(Resume.erreur)}</p>` : '';   // sans résumé, le bandeau « Réessayer » (echecResume) le dit déjà
    // 11 déc. 2026 (audit navigation F5) : un bouton à cet endroit, au lieu de « touchez ⋯, puis… » (deux gestes pour une action évidente).
    if (!R) return `<article class="p16r-doc">${echecResume(rec) ? '' : err}<p class="p16r-petit">Pas encore de résumé.</p><button class="p16r-btn p16r-faire" data-act="p16Refaire" data-v="r">Faire le résumé</button></article>`;
    const cits = Resume.citations(rec).map(c => ({ ...c, i: ouEst(rec, c.texte) }));
    let heures = false;
    const para = p => { let t = sansPuce(p), out = '', reste = t;
      for (const c of cits) { const k = c.texte && reste.indexOf(c.texte); if (!c.texte || k < 0 || c.i < 0) continue; const g = S.segs[c.i], lien = tps(g, c.i); if (!lien) continue;
        let fin = k + c.texte.length; const m = reste.slice(fin).match(/^[\s.,;!?…]*[»”"]/); if (m) fin += m[0].length;
        out += mk(reste.slice(0, fin)) + ' ' + lien; reste = reste.slice(fin); heures = true; }
      return out + mk(reste); };
    const corps = Resume.sections(R).map(x => `${x.titre ? `<h4>${mk(x.titre)}</h4>` : ''}${(x.paragraphes || []).map(p => `<p>${para(p)}</p>`).join('')}`).join('');
    const par = /gpt-oss|groq/i.test(R.model || '') ? 'Groq' : /claude/i.test(R.model || '') ? 'Claude' : 'cet appareil';
    return `<article class="p16r-doc">${err}${corps}<p class="p16r-hint">${heures ? `Les citations sont recopiées mot pour mot ; ${tchz()} l’heure pour les réécouter.` : ''}</p></article>`;
  };

  // 11 déc. 2026, soir (demande : « par défaut, après transcription et résumé, ce soit l'onglet Transcription ») : Transcription d'abord ;
  // le choix fait à la main ne vaut que tant que l'interview reste ouverte (voir « ouverte » plus bas).
  const onglet = rec => P.onglet.get(rec.id) || 't';
  // 11 déc. 2026 (audit cycles I5) : un résumé qui a échoué (délai dépassé, réseau, clé…) laisse un bandeau au-dessus des onglets, qui reste
  // tant qu’il n’y a pas de résumé : la raison, et « Réessayer » (même mode que la dernière fois). Avant : un message de 9 s seulement.
  const echecResume = rec => !resume(rec) && !enResume(rec) && (!!rec.resumeEchec || (!!Resume.erreur && P.errId === rec.id));
  // 11 déc. 2026 (audit cycles I6) : une retranscription qui n’aboutit pas (clé, réseau…) le dit dans un bandeau qui reste jusqu’à « Fermer ».
  // Avant : un message de 9 s, puis l’ancien texte sans trace de l’échec (qui ne regardait pas croyait que c’était fait).
  const bandeauRetr = rec => P.retrEchec && P.retrEchec.id === rec.id ? `<div class="p16r-echec" role="alert"><p><b>La retranscription n’a pas abouti.</b> ${esc(P.retrEchec.t)} L’ancien texte est gardé.</p><button class="p16r-btn soft" data-act="p16RetrOk">Fermer</button></div>` : '';
  const bandeauEchec = rec => echecResume(rec) ? `<div class="p16r-echec" role="alert"><p><b>Le résumé n’a pas pu être fait.</b> ${esc(Resume.erreur && P.errId === rec.id ? Resume.erreur : 'La transcription, elle, est prête.')}</p>${(() => { const m = window.P16 && P16.rSvc ? P16.rSvc(rec) : 'groq'; return ONLINE[m] && !aCle(m) ? `<button class="p16r-btn soft" data-act="resCle" data-svc="${m}">Ajouter ma clé ${ONLINE[m].name}</button>` : '<button class="p16r-btn soft" data-act="p16ResEncore">Réessayer</button>'; })()}</div>` : '';
  // Le contenu qui défile (id « read » : la recherche de l'appli, prototype.html, le redessine et y cherche ses résultats).
  const contenu = q => { const rec = rec0(); if (!rec) return ''; const o = onglet(rec);
    return `${cadreNoms(rec)}${bandeauRetr(rec)}${bandeauEchec(rec)}<div class="p16r-ongrow"><div class="p16r-onglets" role="tablist"><button class="${o === 't' ? 'on' : ''}" data-act="p16Onglet" data-v="t" role="tab" aria-selected="${o === 't'}">Transcription</button><button class="${o === 'r' ? 'on' : ''}" data-act="p16Onglet" data-v="r" role="tab" aria-selected="${o === 'r'}">Résumé</button></div>${boutonsAa()}</div>${o === 'r' ? resumeHtml(rec, q) : transcription(rec, q)}`; };

  // 11 déc. 2026 (demande) : le nom de l'interview en grand (2 lignes au plus) ; noms, date et durée sur une petite ligne dessous. Dans la
  // place libérée, le lecteur de « Prêt pour la transcription » (moteur/p16.js, P16.lecteur) : onde, ▶︎/⏸ et curseur à glisser, sur toutes
  // les parties. Il remplace l'ancienne icône ▶︎. Posé à côté du bouton de la fiche (pas dedans) : le toucher n'ouvre pas le renommage.
  // 11 déc. 2026 (demande) : sur cette petite ligne (et dans la liste, et sur l'écran « en cours »), jamais le nom du journaliste : seulement
  // les autres interlocuteurs. Aucun autre nom : la ligne ne garde que la date et la durée. Les noms par défaut (« Interlocuteur 2 »…) restent cachés.
  const autres = rec => { const J = journaliste(rec), D = /^(Interlocuteur( \d+)?|Vous|Voix \d+)$/;
    return (rec.names || []).map((n, s) => s === J ? '' : String(n || '').trim()).filter(n => n && !D.test(n)).join(' · '); };
  P.qui = d => d && d.rec ? autres(d.rec) : d && d[0] && !d[0].startsWith('À préciser') ? d[0] : '';
  // 11 déc. 2026 (demande) : sur le Mac, cette petite ligne passe à droite du titre, sur la même ligne (CSS .bureau plus bas) ; le titre
  // garde sa place à gauche (2 lignes au plus, puis « … »). Les noms se coupent avec « … » avant la date et la durée, qui restent entières.
  const tete = d => { const rec = rec0(), lec = rec && rec.parts && rec.parts.length && window.P16 && P16.lecteur ? P16.lecteur(rec) : '';
    const qui = P.qui(d), dd = [d[3], d[4]].filter(Boolean).join(' · ');
    const info = `${qui ? `<span class="n">${esc(qui)}</span><span class="dd">${dd ? ' · ' : ''}` : '<span class="dd">'}${esc(dd)}</span>`;
    return `<div class="p16r-tete${lec ? ' avec-lec' : ''}"><button class="p16r-head" data-act="meta" aria-label="Modifier les infos de l’interview"><span class="pic"><img src="${esc(d[9])}" alt=""></span><span class="txt"><span class="subject">${esc(d[1])}</span><span class="meta">${info}</span></span></button>${lec ? `<div class="p16r-lec">${lec}</div>` : ''}</div>`; };
  P.toastHtml = () => toast();   // audit I7 : aussi sur « Prêt pour la transcription » (moteur/p16.js)
  // 11 déc. 2026 (audit navigation G4) : un message peut porter un bouton « Annuler » (P.toast.annule = le geste à faire).
  const toast = () => P.toast && P.toast.until > Date.now() ? `<div class="p16r-toast" role="status">${P.toast.ok ? ICS.ok : ''}${esc(P.toast.t)}${P.toast.annule ? `<button class="p16r-annule" data-act="${P.toast.annule}">Annuler</button>` : ''}</div>` : '';
  // Audit cycles M8 (11 déc. 2026) : la minuterie d'un message n'efface que CE message (avant : celle de « Noms enregistrés » effaçait une erreur venue juste après).
  const dit = (t, ok = true, ms = 3500) => { const m = P.toast = { t, ok, until: Date.now() + ms }; draw(); setTimeout(() => { if (P.toast === m) { P.toast = null; draw(); } }, ms + 30); };

  // ---------- Page « Retranscrire mon interview » / « Obtenir un nouveau résumé » (P16, vRefaire) ----------
  // audit cycles I3 : un son trop lourd pour Groq ici (Decoupe.horsGroq, ecrans.js) fait proposer ElevenLabs, comme sur « Prêt pour la transcription ».
  const suggereT = (n, rec) => { const t = window.P16 && P16.suggereT ? P16.suggereT(n) : n === 2 ? 'groq' : 'scribe'; return t === 'groq' && rec && typeof Decoupe !== 'undefined' && Decoupe.horsGroq(rec) ? 'scribe' : t; };
  const suggereR = () => window.P16 && P16.suggereR ? P16.suggereR() : 'groq';
  // 11 déc. 2026 (demande) : la ligne verte suit le choix des Réglages (P16.pourquoiT / pourquoiR, moteur/p16.js).
  const POURQUOI_T = id => window.P16 && P16.pourquoiT ? P16.pourquoiT(id) : '', POURQUOI_R = window.P16 && P16.DEFAUT || '';
  // Les modes de résumé : ceux de moteur/resume.js (Resume.MODES, exposé par l'agent A), sans Claude ; sinon les mêmes textes, recopiés.
  const MODES_R = () => (Resume.MODES || [['groq', 'Via Groq (service tiers)', '⚡ Gratuit et rapide. Le texte est envoyé aux États-Unis.'], ['local', 'Sur cet appareil (confidentiel)', 'Rien ne sort de l’appareil. Plus lent, qualité moyenne ; un modèle d’environ 1&nbsp;Go se télécharge la première fois ; résumé plus court et plus simple.']]);   // 12 déc. 2026 : « Via Claude » revient comme option
  // 11 déc. 2026 (décision de l'utilisateur) : « Via mon ordinateur » depuis l'iPhone n'a pas encore de moteur : grisé, avec « bientôt ».
  const BIENTOT = ['computer', 'local'];   // intégration : partout, iPhone (computer) et Mac (local), comme la fenêtre des modèles (p16.js) ; seulement pour la transcription (le résumé « Sur cet appareil » reste)
  const ligne = (m, choisi, sugg, pourquoi) => MODELS.voice.includes(m) && BIENTOT.includes(m[0]) ? `<button class="row p16r-bientot" disabled aria-disabled="true"><span class="radio"></span><span style="flex:1"><b>${m[1]}</b> <span class="p16r-pastille">bientôt</span><span class="d">${m[2]}</span></span></button>` : `<button class="row ${choisi === m[0] ? 'sel' : ''}" data-act="p16Rf" data-v="${m[0]}" aria-pressed="${choisi === m[0]}"><span class="radio"></span><span style="flex:1"><b>${m[1]}</b><span class="d">${m[2]}</span>${m[0] === sugg && pourquoi ? `<span class="pourquoi">${pourquoi}</span>` : ''}</span></button>`;
  // 11 déc. 2026 (audit navigation G7) : les deux boutons sont fixes en bas (comme sur les autres écrans) : plus besoin de défiler pour les
  // trouver ; Échap = Annuler sur le Mac (moteur/navigation.js) ; « et vos corrections » retiré (le texte ne se corrige pas sur cet écran).
  const pageRefaire = (rec, d) => { const k = P.refaire, t = k.t === 't';
    const sT = suggereT(k.n, rec), choix = k.choix || (t ? sT : suggereR());
    return `<div class="nav titled p16r-rfnav"><button class="round" data-act="p16RfNon" aria-label="Retour">${ic.back}</button><span style="height:38px"></span></div><div class="scroll p16r-rf">
      <h1 class="p16r-titre">${t ? 'Retranscrire mon interview' : 'Obtenir un nouveau résumé'}</h1>
      ${t ? `<p class="q2">Combien de personnes ont parlé, vous compris ?</p><div class="p16r-combien" role="group" aria-label="Nombre de personnes">${[2, 3, 4, 5].map(n => `<button class="${k.n === n ? 'on' : ''}" data-act="p16RfN" data-v="${n}" aria-pressed="${k.n === n}">${n === 5 ? '5+' : n}</button>`).join('')}</div>
        <p class="q2">Choisissez le mode de retranscription</p><div class="alt">${MODELS.voice.map(m => ligne(m, choix, sT, POURQUOI_T(m[0]))).join('')}</div>
        <p class="p16r-petit">La transcription actuelle sera remplacée.</p>`
      : `<p class="p16r-petit" style="margin-top:8px">En utilisant d’autres modèles pour obtenir de meilleurs résultats.</p><p class="q2">Choisissez le mode de résumé</p><div class="alt">${MODES_R().map(m => ligne(m, choix, suggereR(), POURQUOI_R)).join('')}</div>
        <p class="p16r-petit">Le nouveau résumé remplace l’ancien. Le texte ne change pas.</p>`}
      </div><div class="findepage p16r-rfpied"><button class="p16r-btn" data-act="p16RfGo">${t ? 'Retranscrire mon interview' : 'Obtenir un nouveau résumé'}</button><button class="p16r-btn soft" data-act="p16RfNon">Annuler</button></div>${tabs('home')}`; };

  // ---------- Taille du texte (A− / A+) ----------
  // 11 déc. 2026 (demande : « remets des boutons pour grossir le texte de 14 à 19, avec 14 par défaut ») : transcription et résumé,
  // de 1 px en 1 px ; le choix est gardé sur l'appareil (localStorage « avh-taille-texte » ; l'ancien A− A+ du Mac ne gardait rien).
  const TXT_MIN = 14, TXT_MAX = 19, TXT_CLE = 'avh-taille-texte';
  const taille = () => { let n = 14; try { n = parseInt(localStorage.getItem(TXT_CLE), 10); } catch (e) { /* rien */ } return n >= TXT_MIN && n <= TXT_MAX ? n : 14; };
  const poseTaille = n => { document.documentElement.style.setProperty('--p16t', n + 'px'); };
  poseTaille(taille());
  const boutonsAa = () => { const n = taille(); return `<span class="p16r-aa" role="group" aria-label="Taille du texte : ${n} points"><button data-act="p16TxtMoins" aria-label="Texte plus petit" ${n > TXT_MIN ? '' : 'disabled'}>A−</button><i></i><button data-act="p16TxtPlus" aria-label="Texte plus grand" ${n < TXT_MAX ? '' : 'disabled'}>A+</button></span>`; };

  // ---------- L'écran ----------
  // 11 déc. 2026 (audit navigation G5) : la recherche dans l'interview a son compteur « 1 sur 3 », ses flèches ‹ › et « Rien trouvé » ;
  // l'écran va au premier résultat (hits(), prototype.html). Avant, le mot était surligné mais rien ne bougeait ni ne le disait.
  const trouveIci = () => `<span class="p16r-trouve" ${S.find.trim() ? '' : 'hidden'}><button type="button" data-act="prev" aria-label="Résultat précédent">‹</button><b id="count" role="status"></b><button type="button" data-act="next" aria-label="Résultat suivant">›</button></span>`;
  const ancienText = V.text;
  V.text = () => { const d = DATA[S.cur], rec = rec0();
    if (!notre(rec)) return ancienText();
    if (P.refaire && P.refaire.id === rec.id) return pageRefaire(rec, d);
    return `${toast()}<div class="nav titled"><button class="round" data-go="home" aria-label="Retour">${ic.back}</button><label class="find">${ic.search}<input id="find" placeholder="Rechercher" value="${esc(S.find)}" aria-label="Rechercher dans l’interview">${trouveIci()}</label></div>
      ${tete(d)}<div class="scroll p16r-scroll" id="read">${contenu(norm(S.find.trim()))}</div>
      <div class="p16r-pied"><button class="p16r-btn" data-act="p16Word">${ICS.share}Exporter en Word</button><button class="p16r-more" data-act="p16Plus" aria-label="Autres actions" aria-expanded="${!!(S.sheet && S.sheet.t === 'p16plus')}">${ICS.trois}</button></div>${tabs('home')}`; };
  // La recherche (prototype.html) redessine #read avec segs() : sur notre écran, notre contenu.
  { const avant = segs; segs = function () { return pageDroite() === 'text' && notre(rec0()) && !(P.refaire && P.refaire.id === rec0().id) ? contenu(norm(S.find.trim())) : avant(); }; }

  // ---------- Les fenêtres (feuille du bas sur l'iPhone, fenêtre centrée sur le Mac) ----------
  const fen = (h, label, large) => `<div class="sheet p16r-sheet" data-act="close"><div data-act="none" role="dialog" aria-modal="true" tabindex="-1" aria-label="${label}" class="${large === true ? 'large' : large || ''}"><div class="grab"></div>${h}</div></div>`;
  const apercu = rec => { // ce que contient le Word (Sauve.word, Fichiers.docx) : date, titre, en-tête, résumé, puis l'interview sans nom
    const ligneT = [rec.meta[0], rec.meta[2]].filter(v => v && !v.startsWith('À préciser')).concat(short(rec.ms)).join(' · ');
    const date = new Date(rec.id).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
    let r = ''; const R = resume(rec); if (R) r = `<p class="wt">Résumé</p>${Resume.sections(R).slice(0, 1).map(x => `${x.titre ? `<p class="wt">${esc(x.titre)}</p>` : ''}${(x.paragraphes || []).slice(0, 1).map(p => `<p>${esc(sansPuce(p))}</p>`).join('')}`).join('')}<hr>`;
    let blocs = []; try { blocs = Fichiers.presse(vus(rec), Number.isInteger(rec.journaliste) ? rec.journaliste : undefined).blocs; } catch (e) { /* aperçu sans texte */ }
    const nV = new Set(blocs.filter(b => !b.titre).map(b => b.s)).size;   // 3 personnes ou plus : « Nom : » devant les invités (comme le Word)
    const t = blocs.slice(0, 7).map(b => b.titre ? `<p class="wt">${esc(b.titre)}</p>` : `<p class="${b.q ? 'jq' : ''}">${nV >= 3 && !b.q && !b.suite ? `<span class="wnm">${esc(nomDe(b.s))} : </span>` : ''}${esc(majuscule(b.x.join(' ')))}</p>`).join('');
    return `<div class="p16r-word"><div class="wpage"><div class="wd">${esc(date)}</div><h5>${esc(titreAffiche(rec))}</h5><div class="wh">${esc(ligneT)}</div>${r}${t}${blocs.length > 7 ? '<p style="color:#777;text-align:center">…</p>' : ''}</div></div>`; };
  const fenetres = {
    // P10/P11 : pas de titre ; « Envoyer le fichier d'interview » / « pour le retravailler sur mon ordinateur » ; « Obtenir un nouveau résumé » sans texte dessous ;
    // [Annuler] [Supprimer] côte à côte.
    p16plus: () => fen(`<div style="height:6px"></div>
      <button class="p16r-choix" data-act="p16Fichier"><span><b>Envoyer le fichier d’interview</b><span class="d">pour le retravailler sur mon ordinateur</span></span><span class="chev">›</span></button>
      <div class="p16r-sep"></div>
      <button class="p16r-choix" data-act="p16Refaire" data-v="t"><span><b>Retranscrire mon interview</b></span><span class="chev">›</span></button>
      <button class="p16r-choix" data-act="p16Refaire" data-v="r"><span><b>Obtenir un nouveau résumé</b></span><span class="chev">›</span></button>
      <div class="p16r-rangee"><button class="p16r-btn soft" data-act="close2">Annuler</button><button class="p16r-choix rouge" data-act="p16Suppr"><span><b>Supprimer</b></span></button></div>`, 'Autres actions'),
    p16suppr: () => fen(`<h2>Supprimer cette interview ?</h2><div style="height:10px"></div>
      <div class="p16r-rangee"><button class="p16r-btn soft" data-act="p16Plus">Garder</button><button class="p16r-btn" data-act="delYes" data-i="${S.cur}">Supprimer</button></div>`, 'Supprimer cette interview ?'),
    // P9 : « Exporter en Word » montre d'abord l'aperçu ; pas de bouton « Aperçu », pas de « Enregistrer dans Fichiers ».
    // 11 déc. 2026 (demande) : le 2e bouton dépend de l'appareil (PHONE, moteur/ecrans.js) : « Envoyer par » sur l'iPhone (feuille de
    // partage : AirDrop, Mail…), « Enregistrer sous » sur le Mac (fenêtre de choix de l'emplacement). Si le partage de l'iPhone échoue,
    // le panneau propose « Télécharger le Word » (P.wordRepli) ; l’aperçu y est raccourci pour que les boutons restent visibles.
    // 11 déc. 2026 (audit navigation B1) : « Annuler » et « Envoyer par » / « Enregistrer sous » restent collés en bas de la fenêtre ;
    // seul l'aperçu défile au-dessus d'eux (classe p16r-fword). Avant, sur l'iPhone, ils étaient sous le bas de l'écran à l'ouverture.
    p16word: () => { const rec = rec0(); if (!rec) return ''; const n = voix(rec).length, J = journaliste(rec);
      const repli = P.wordRepli && P.wordRepli.id === rec.id ? `<p class="p16r-petit" role="alert" style="margin:8px 4px 0;color:var(--rouge,#B0432B);font-weight:600">${esc(P.wordRepli.t)}</p>` : '';
      const go = repli ? `<button class="p16r-btn" data-act="p16WordDl">${ICS.enreg}Télécharger le Word</button>` : PHONE ? `<button class="p16r-btn" data-act="p16WordGo">${ICS.share}Envoyer par</button>` : `<button class="p16r-btn" data-act="p16WordGo">${ICS.enreg}Enregistrer sous</button>`;
      return fen(`<h2>Aperçu du Word</h2>${n < 3 && J >= 0 ? '<p class="p16r-petit" style="margin:4px 4px 8px">Même mise en page que l’onglet « Transcription ».</p>' : ''}${repli ? apercu(rec).replace('class="p16r-word"', 'class="p16r-word" style="max-height:30vh;overflow:auto"') : apercu(rec)}${repli}
      <div class="p16r-rangee deux"><button class="p16r-btn soft" data-act="close2">Annuler</button>${go}</div>`, 'Aperçu du Word', 'large p16r-fword'); },
    p16jour: () => { const rec = rec0(); if (!rec) return ''; const J = journaliste(rec), V = vus(rec);
      return fen(`<h2>Qui pose les questions ?</h2><p class="p16r-petit" style="margin:0 4px 6px">Ses phrases sont en gras, dans le texte et dans le Word.</p>
      ${voix(rec).map(s => { const t = majuscule(nu(V.find(x => x.s === s))); return `<button class="p16r-choix ${J === s ? 'on' : ''}" data-act="p16J" data-v="${s}" aria-pressed="${J === s}"><span class="coche">${J === s ? ICS.ok : ''}</span><span><b>${esc(nomDe(s))}</b><span class="d">« ${esc(t.length > 60 ? t.slice(0, 58).replace(/[\s,.;:]+\S*$/, '') + '…' : t)} »</span></span></button>`; }).join('')}
      <button class="p16r-btn" data-act="close2" style="margin-top:14px">Valider</button>`, 'Qui pose les questions ?'); },
  };
  // 11 déc. 2026 (demande : « quand je clique sur la fiche de l'interview en haut, je dois pouvoir changer les noms des interlocuteurs ») :
  // la fenêtre de la fiche (titre, lieu… : prototype.html) montre aussi, au-dessus de « Terminé », les noms de chaque voix et la case
  // « Journaliste », à tout moment (même après « Valider les noms »). Mêmes champs que le cadre de la page : gardeNoms, p16J, majCitations.
  const nomsFiche = () => { const rec = rec0(); if (!rec || !notre(rec) || P.refaire) return '';
    return `<div class="p16r-noms p16r-noms-fiche" role="group" aria-label="Noms des interlocuteurs"><b class="p16r-nt">Noms des interlocuteurs</b>${lignesNoms(rec, 'p16fnom')}</div>`; };
  { const avant = sheet; sheet = function () { const k = S.sheet; if (k && fenetres[k.t]) return fenetres[k.t]();
    const h = avant(); if (!k || k.t !== 'meta') return h; const n = nomsFiche(), b = '<button class="btn" data-act="saveMeta">';
    return n && h.includes(b) ? h.replace(b, n + b) : h; }; }

  // ---------- Exports : le Word, le fichier d'interview ; le nuage de la liste ----------
  // Dès qu'un Word ou le fichier d'interview est remis, l'interview est notée « exportée » (rec.exporte) et la liste est prévenue
  // (événement « avh-exporte ») : son nuage n'est plus barré. L'icône elle-même est dessinée par la liste (agent B).
  const exporte = async (rec, how) => { rec.exporte = { at: Date.now(), how }; await Base.save(rec).catch(() => {}); refreshRow(rec);
    document.dispatchEvent(new CustomEvent('avh-exporte', { detail: { id: rec.id, how } })); };
  // 11 déc. 2026 (demande ; cause de « Le menu de partage ne s'est pas ouvert » sur le Mac) : le Word passait par navigator.share, même
  // sur le Mac. Chrome sur Mac refuse (ou n'ouvre pas) le partage d'un .docx ; ce premier essai consommait le clic, et la fenêtre
  // « Enregistrer sous » qui suivait était refusée faute de clic (SecurityError → « needs-tap » → le message). Désormais : un seul appel par
  // appareil, fait tout de suite dans le clic, avec un Word préparé dès l'ouverture de l'aperçu (P.word).
  const DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  const prepareWord = rec => { P.word = null; try { P.word = { id: rec.id, stamp: Sauve.stamp(rec), f: Sauve.word(rec) }; } catch (e) { P.word = { id: rec.id, err: e }; } };
  const wordDe = rec => { const w = P.word && P.word.id === rec.id && P.word.stamp === Sauve.stamp(rec) ? P.word : null; if (w && w.err) throw w.err; return w ? w.f : Sauve.word(rec); };
  const annule = e => e && e.name === 'AbortError';
  const remis = async (rec, f, texte) => { P.wordRepli = null; S.sheet = null;
    rec.wordBases = { at: Date.now(), nom: f.name, segs: vus(rec).map(g => ({ s: g.s, x: g.x })) }; await exporte(rec, 'word'); dit(texte, true, 6000); };
  const telecharge = (rec, f, pourquoi) => { Fichiers.download(f, f.name);
    return remis(rec, f, PHONE ? `${pourquoi}Word téléchargé : « ${f.name} ». Vérifiez qu’il est bien dans l’appli Fichiers, dossier Téléchargements.` : `${pourquoi}Le Word est enregistré dans le dossier Téléchargements, sous le nom « ${f.name} ».`); };
  const envoieWord = async rec => {
    let f; try { f = wordDe(rec); } catch (e) { S.sheet = null; return dit('Le Word n’a pas pu être fait : ' + (e && e.message), false, 6000); }
    if (PHONE) { // iPhone : « Envoyer par » = la feuille de partage d'iOS (AirDrop, Mail, Fichiers…)
      let can = false; try { can = !!(navigator.canShare && navigator.share && navigator.canShare({ files: [f] })); } catch (e) { can = false; }
      if (can) {
        try { await navigator.share({ files: [f], title: f.name }); return remis(rec, f, 'Word remis au menu de partage de l’iPhone. Vérifiez qu’il est bien arrivé : l’appli ne peut pas le voir.'); }
        catch (e) { if (annule(e)) { P.wordRepli = null; return; } }   // fermé sans choisir : rien ne se passe, l'aperçu reste ouvert
      }
      P.wordRepli = { id: rec.id, t: can ? 'Le menu de partage de l’iPhone n’a pas pu s’ouvrir. Vous pouvez télécharger le Word à la place : il ira dans l’appli Fichiers, dossier Téléchargements.' : 'Ce navigateur ne peut pas envoyer de fichier Word. Vous pouvez le télécharger à la place : il ira dans l’appli Fichiers, dossier Téléchargements.' };
      S.sheet = { t: 'p16word' }; return draw();
    }
    // Mac : « Enregistrer sous » = la fenêtre de choix de l'emplacement (Chrome). Safari ne l'a pas : téléchargement.
    if (typeof window.showSaveFilePicker !== 'function' || window.AVH_TELECHARGER) return telecharge(rec, f, 'Ce navigateur n’ouvre pas la fenêtre « Enregistrer sous ». ');
    let h;
    try { h = await window.showSaveFilePicker({ suggestedName: f.name, startIn: 'downloads', types: [{ description: 'Document Word', accept: { [DOCX]: ['.docx'] } }] }); }
    catch (e) { if (annule(e)) return; return telecharge(rec, f, 'La fenêtre « Enregistrer sous » n’a pas pu s’ouvrir. '); }   // fermée sans choisir : aucun message
    try { const w = await h.createWritable(); await w.write(f); await w.close(); }
    catch (e) { return telecharge(rec, f, `Le Word n’a pas pu être écrit à l’endroit choisi (${(e && e.message) || 'erreur'}). `); }
    return remis(rec, f, `Word enregistré : « ${h.name} ».`);
  };
  const envoieFichier = async rec => {
    S.sheet = null;
    let item = P.fichier && P.fichier.rec === rec && P.fichier.stamp === Sauve.stamp(rec) ? P.fichier : null; P.fichier = null;
    if (!item) { P.toast = { t: 'Préparation du fichier d’interview…', ok: false, until: Date.now() + 60000 }; draw();
      try { item = await Sauve.build(rec); } catch (e) { return dit('Le fichier d’interview n’a pas pu être fait : ' + (e && e.message), false, 6000); } }
    let how; try { how = await Sauve.deliver([item]); } catch (e) { return dit('L’envoi a échoué : ' + (e && e.message), false, 6000); }
    if (['shared', 'saved', 'downloaded'].includes(how)) { await Sauve.mark(item, how); await exporte(rec, 'fichier');
      return dit(how === 'shared' ? `Fichier d’interview remis au menu de partage ${DU_APPAREIL}.` : how === 'saved' ? `Fichier d’interview enregistré : « ${Sauve.ou.noms[0]} ».` : `Fichier d’interview téléchargé : « ${item.files[0].name} ».`, true, 4500); }
    if (how === 'needs-tap') { P.fichier = item; return dit(`Le fichier d’interview est prêt : ${tchz()} de nouveau « ⋯ », puis « Envoyer le fichier d’interview ».`, false, 8000); }
    if (how === 'picker-cancelled') { P.toast = null; return draw(); }
    dit(how === 'cancelled' ? 'Partage annulé : le fichier n’a pas été remis.' : 'Le menu de partage ne s’est pas ouvert.', false, 5000);
  };

  // ---------- Les gestes ----------
  // 11 déc. 2026 (décision de l'utilisateur) : les gestes qui modifient le TEXTE (Modifier, Remplacer un mot partout, chapitres, déplacer une
  // phrase, changer qui parle, annuler) sont refusés sur cet écran. Restent : le titre (crayon de la fiche), les noms, Retranscrire, nouveau résumé.
  const majCitations = rec => { try { const c = rec.ai && rec.ai.citations; if (!c || typeof c.text !== 'string' || !c.text.trim()) return; rec.names = [...S.names];
    const neuf = Resume.lignes(Resume.verifie(rec, Resume.citations(rec))); if (neuf && neuf !== c.text) { c.text = neuf; Base.save(rec).catch(() => {}); draw(); } } catch (e) { console.error(e); } };
  const MODIFIER = ['modif', 'modifFin', 'fixOpen', 'fixFind', 'fixYes', 'fixNo', 'fixAll', 'fixStop', 'poseChap', 'chap', 'chapOk', 'saveChap', 'delChap', 'reculer', 'who', 'quiPlus', 'quiNom', 'assign', 'addVoice', 'saveName', 'swapVoices', 'resOuvre', 'resPlie', 'resTout'];
  const gardeNoms = () => { let change = false;
    document.querySelectorAll('.p16r-noms input[data-p16v]').forEach(f => { const k = +f.dataset.p16v, v = (f.dataset.p16avant !== undefined && !f.value.trim() ? f.dataset.p16avant : f.value).trim();
      if (v && v !== S.names[k]) { if (!change && typeof memo === 'function') memo(); S.names[k] = v; change = true; } });
    return change; };
  { const avant = Reel.action;
    Reel.action = (a, el, i) => {
      if (MODIFIER.includes(a) && pageDroite() === 'text' && notre(rec0())) return true;   // rien ne modifie le texte sur cet écran
      if (a === 'saveMeta' && S.sheet && S.sheet.t === 'meta' && notre(rec0())) { const r = rec0(); gardeNoms();   // les noms tapés (déjà gardés si le champ a été quitté) ; les citations suivent
        const fini = avant(a, el, i); Reel.sync(true).catch(fail).then(() => majCitations(r)); return fini; }
      if (!/^p16[A-Z]/.test(a)) return avant(a, el, i);
      const rec = rec0(); if (!rec) return true;
      const v = el && el.dataset ? el.dataset.v : undefined;
      if (a === 'p16TxtMoins' || a === 'p16TxtPlus') { const n = Math.min(TXT_MAX, Math.max(TXT_MIN, taille() + (a === 'p16TxtPlus' ? 1 : -1)));
        try { localStorage.setItem(TXT_CLE, String(n)); } catch (e) { /* rien */ } poseTaille(n); draw(); return true; }
      if (a === 'p16Onglet') { P.onglet.set(rec.id, v); draw(); document.getElementById('read') && hits(); return true; }
      if (a === 'p16J') { gardeNoms(); const J = journaliste(rec); rec.journaliste = J === +v ? -1 : +v; Reel.sync().catch(fail); draw(); return true; }   // P11 : toucher la case cochée la décoche
      if (a === 'p16Noms') { gardeNoms(); rec.journaliste = journaliste(rec); rec.quiOk = true; if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
        Reel.sync().catch(fail).then(() => majCitations(rec)); dit('Noms enregistrés'); return true; }
      if (/^p16Vs/.test(a)) { const vs = propVS(rec), x = vs && [...vs.passages, ...vs.seules].find(p => p.i0 === +v);
        if (a === 'p16VsVoir') { const c = document.querySelector('.p16r-art .p16r-vs'); if (c) c.scrollIntoView({ block: 'center', behavior: 'smooth' }); return true; }
        if (a === 'p16VsCorriger' && x) { VoixSens.corrige(S.segs, vs, x); dit('Voix corrigées'); }
        else if (a === 'p16VsGarder' && x) { VoixSens.garde(S.segs, x); dit('Voix gardées'); }
        else if (a === 'p16VsTout' && vs) { VoixSens.corrigeTout(S.segs, vs); dit('Voix corrigées'); }
        else if (a === 'p16VsAnnuler') { VoixSens.annule(S.segs, v === undefined ? undefined : +v); dit('Voix d’origine remises'); }
        else return true;
        Reel.sync(true).catch(fail); draw(); return true; }
      if (a === 'p16RetrOk') { P.retrEchec = null; draw(); return true; }
      if (a === 'p16ResEncore') { if (Resume.enCours) return true; Resume.mode = (window.P16 && P16.rSvc ? P16.rSvc(rec) : suggereR()); Resume.erreur = ''; P.errId = null; return Reel.action('resValide', el, i); }
      if (a === 'p16JAnnule') { const k = P.annuleJ; P.annuleJ = null; if (k && k.id === rec.id) { rec.journaliste = k.J; Reel.sync().catch(fail); } dit('Journaliste d’avant remis'); return true; }
      if (a === 'p16Jour') { S.sheet = { t: 'p16jour' }; draw(); return true; }
      if (a === 'p16Plus') { S.sheet = { t: 'p16plus' }; draw(); return true; }
      if (a === 'p16Suppr') { S.sheet = { t: 'p16suppr' }; draw(); return true; }
      if (a === 'p16Word') { P.wordRepli = null; prepareWord(rec); S.sheet = { t: 'p16word' }; draw(); return true; }   // le Word est prêt avant le clic sur « Envoyer par » / « Enregistrer sous »
      if (a === 'p16WordGo') { envoieWord(rec).catch(fail); return true; }
      if (a === 'p16WordDl') { let f; try { f = wordDe(rec); } catch (e) { S.sheet = null; dit('Le Word n’a pas pu être fait : ' + (e && e.message), false, 6000); return true; } telecharge(rec, f, '').catch(fail); return true; }
      if (a === 'p16Fichier') { envoieFichier(rec).catch(fail); return true; }
      if (a === 'p16Refaire') { S.sheet = null; P.refaire = { id: rec.id, t: v, n: [2, 3, 4, 5].includes(rec.combien) ? rec.combien : rec.combien > 5 ? 5 : Math.min(5, Math.max(2, voix(rec).length)), choix: null }; draw(); return true; }
      if (a === 'p16RfN') { P.refaire.n = +v; P.refaire.choix = null; draw(); return true; }
      if (a === 'p16Rf') { P.refaire.choix = v; draw(); return true; }
      if (a === 'p16RfNon') { P.refaire = null; draw(); return true; }
      if (a === 'p16RfGo') { const k = P.refaire; if (!k) return true;
        if (k.t === 'r') { if (k.choix && P16.notePrefR) P16.notePrefR(k.choix); P.refaire = null; P.onglet.set(rec.id, 'r'); Resume.mode = k.choix || suggereR(); Resume.erreur = ''; return Reel.action('resValide', el, i); }
        const svc = k.choix || suggereT(k.n, rec);
        // Les cas que l'appli traite déjà par une fenêtre (« Via mon ordinateur » depuis l'iPhone, clé manquante) : la page reste là, dessous.
        S.choix = { id: rec.id, t: 'choix', suite: false, where: svc };
        if (svc === 'computer' || (ONLINE[svc] && !aCle(svc))) return Reel.action('lancer', el, i);
        P.auto = { id: rec.id, segs: rec.segs, vu: false };   // 11 déc. 2026 (décision) : le résumé est refait tout seul après la retranscription
        P.refaire = null; rec.where = svc; S.screen = 'process';   // l'attente : écran de l'agent A (V.process)
        return Reel.action('combien', { dataset: { v: String(k.n) } }, i); }
      return true;
    };
  }
  // 11 déc. 2026 (demande) : double-clic / double toucher sur un passage de la transcription = changer qui est le journaliste (en gras).
  // Deux touchers à moins de 400 ms sur le même passage (le « dblclick » n'est pas fiable sur l'iPhone). Rien d'autre ne change dans le texte.
  { let dernier = null;
    document.addEventListener('click', e => { const p = e.target.closest && e.target.closest('.p16r-art p[data-p16s]'); if (!p || e.target.closest('button')) { dernier = null; return; }
      const rec = rec0(); if (!rec || !notre(rec)) return;
      const t = Date.now(), cle = [...document.querySelectorAll('.p16r-art p[data-p16s]')].indexOf(p); if (!dernier || dernier.cle !== cle || t - dernier.t > 400) { dernier = { cle, t }; return; }
      dernier = null; const s = +p.dataset.p16s, J = journaliste(rec);
      rec.journaliste = J === s ? -1 : s; try { const sel = window.getSelection && window.getSelection(); if (sel) sel.removeAllRanges(); } catch (x) { /* rien */ }
      // 11 déc. 2026 (audit navigation G4) : le geste est caché et s'oublie vite : le message garde 6 s un « Annuler » qui remet le journaliste d'avant.
      P.annuleJ = { id: rec.id, J }; Reel.sync().catch(fail); draw(); dit(J === s ? 'Plus personne en gras' : 'Journaliste changé', true, 6000); P.toast.annule = 'p16JAnnule'; draw(); }); }
  // Les noms tapés valent partout dès que le champ est quitté ; les initiales suivent la frappe.
  document.addEventListener('input', e => { const f = e.target; if (!f.dataset || f.dataset.p16v === undefined) return; f.classList.toggle('vide', !f.value.trim());
    const av = f.closest('.p16r-vrow') && f.closest('.p16r-vrow').querySelector('.p16r-av'); if (av) av.textContent = initiales(f.value.trim() || f.dataset.p16avant || '?'); });
  document.addEventListener('change', e => { if (e.target.dataset && e.target.dataset.p16v !== undefined && gardeNoms()) Reel.sync(true).catch(fail); });
  document.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing && e.target.dataset && e.target.dataset.p16v !== undefined) { e.preventDefault(); e.target.blur(); } });
  // P11 : un champ prérempli se vide quand on y pose le curseur ; laissé vide, il reprend sa valeur.
  document.addEventListener('focusin', e => { const f = e.target; if (!f.dataset || f.dataset.p16v === undefined || f.dataset.p16avant !== undefined || !f.value) return; f.dataset.p16avant = f.value; f.value = ''; });
  document.addEventListener('focusout', e => { const f = e.target; if (!f.dataset || f.dataset.p16avant === undefined) return; const a = f.dataset.p16avant; delete f.dataset.p16avant;
    if (!f.value.trim()) { f.value = a; f.dispatchEvent(new Event('input', { bubbles: true })); } });
  // Rien ne reste d'une page « Retranscrire / nouveau résumé » quand on change d'interview ou d'écran.
  { const avant = draw; draw = (...a) => {
    if (P.refaire && (!rec0() || rec0().id !== P.refaire.id || pageDroite() !== 'text')) P.refaire = null; return avant(...a); }; }
  // Après « Retranscrire » : quand le calcul de cette interview est fini et a donné un nouveau texte, le résumé est relancé (même moteur que
  // « Obtenir un nouveau résumé », mode suggéré). Échec ou arrêt de la transcription : rien n'est relancé. Lancé quand l'interview est ouverte.
  const auto = () => { const k = P.auto; if (!k) return;
    if (Reel.job && Reel.job.id === k.id) { k.vu = true; return; }
    const rec = DATA.map(x => x.rec).find(r => r && r.id === k.id); if (!rec) { P.auto = null; return; }
    if (!k.vu && rec.segs === k.segs) return;   // pas encore parti (une question, la langue par exemple, peut précéder le calcul)
    if (rec.segs === k.segs || !rec.segs.length) { P.auto = null; return; }
    if (P.retrEchec && P.retrEchec.id === rec.id) P.retrEchec = null;   // nouveau texte : l’échec d’avant ne vaut plus
    if (rec.quiOk) { delete rec.quiOk; Base.save(rec).catch(() => {}); }   // relecture Fable (11 déc.) : nouveau texte, donc noms à revalider
    if (rec0() !== rec || Resume.enCours) return;
    P.auto = null; P.onglet.delete(rec.id); setTimeout(() => { if (rec0() !== rec || Resume.enCours) return; Resume.mode = suggereR(); Resume.erreur = ''; Reel.action('resValide', null, S.cur); }, 0); };
  // Un résumé qui échoue est noté dans l'interview (rec.resumeEchec) ; un résumé réussi efface la note.
  let enCoursId = null;
  const suitResume = () => { const id = Resume.enCours ? Resume.enCours.id : null; if (id === enCoursId) return; const fini = enCoursId; enCoursId = id; if (!fini) return;
    const rec = DATA.map(x => x.rec).find(r => r && r.id === fini); if (!rec) return;
    P.errId = Resume.erreur ? rec.id : null;   // le message d’échec ne s’affiche que pour cette interview
    const echec = !resume(rec) && !!Resume.erreur; if (!!rec.resumeEchec === echec) return;
    if (echec) { rec.resumeEchec = true; P.onglet.set(rec.id, 't'); } else delete rec.resumeEchec; Base.save(rec).catch(() => {}); };   // échec : la transcription seule
  // L'interview s'ouvre (iPhone : la page du texte ; Mac : la colonne de droite) : l'onglet revient à Transcription.
  let ouverte = null;
  const vueOuverte = () => { const rec = rec0(); return rec && (S.screen === 'text' || (typeof BUREAU === 'function' && BUREAU() && S.droite === 'text')) ? rec.id : null; };
  { const avant = draw; draw = (...a) => { suitResume(); auto(); const id = vueOuverte(); if (id !== ouverte) { ouverte = id; if (id !== null) P.onglet.delete(id); } return avant(...a); }; }

  // ---------- « Écouter la voix » (11 déc. 2026, soir, demande) ----------
  // Dans « Indiquer le nom des interlocuteurs » et dans « Noms des interlocuteurs » (fiche du haut) : un petit ▶︎ à côté de chaque passage
  // cité. Il joue le son de l'interview à partir du début de CE passage (horodatage du morceau, comme les heures des citations), pendant
  // VOIX_S secondes au plus ou jusqu'à la fin du morceau, puis s'arrête. Le toucher de nouveau arrête. Un seul lecteur (Lecteur, moteur.js) :
  // une seule lecture à la fois ; pendant l'extrait, le lecteur de la fiche du haut se montre en pause. Sans son : pas de bouton.
  const VOIX_S = 6;
  P.voix = null; P.voixTour = 0;   // P.voix : { i, key, debut, fin } pendant l'écoute d'une voix
  const voixJoue = i => { const v = P.voix, a = Lecteur.audio; return !!v && v.i === i && !!a && !a.paused && Lecteur.key === v.key; };
  const ecouteVoix = (rec, g) => { const i = S.segs.indexOf(g); if (i < 0 || typeof g.start !== 'number' || !rec.parts || !rec.parts.length) return '';
    const on = voixJoue(i); return `<button class="p16r-ecoute${on ? ' on' : ''}" data-act="p16Voix" data-i="${i}" aria-label="${on ? 'Arrêter l’écoute' : 'Écouter la voix'}" title="${on ? 'Arrêter l’écoute' : 'Écouter la voix'}">${on ? ic.pause : ic.play}<span class="p16r-ecr" aria-hidden="true">${on ? 'Écoute…' : ECR.txt}</span></button>`; };
  // 11 déc. 2026, soir (demande) : « Écouter » s'écrit lettre par lettre à côté du triangle vert, s'efface puis se réécrit, sans fin.
  const ECR = { mot: 'Écouter', n: 0, sens: 1, pause: 0, txt: '' };
  setInterval(() => { const L = document.querySelectorAll('.p16r-ecoute:not(.on) .p16r-ecr'); if (!L.length) return;
    if (ECR.pause > 0) { ECR.pause--; return; } ECR.n += ECR.sens;
    if (ECR.n >= ECR.mot.length) { ECR.n = ECR.mot.length; ECR.sens = -1; ECR.pause = 12; } else if (ECR.n <= 0) { ECR.n = 0; ECR.sens = 1; ECR.pause = 3; }
    ECR.txt = ECR.mot.slice(0, ECR.n); L.forEach(s => { s.textContent = ECR.txt; }); }, 110);
  // Sans redessiner la page (un nom peut être en cours de saisie) : les boutons ▶︎/⏸ et celui du lecteur du haut suivent.
  const majVoix = () => { document.querySelectorAll('.p16r-ecoute').forEach(b => { const on = voixJoue(+b.dataset.i), t = on ? 'Arrêter l’écoute' : 'Écouter la voix';
      if (b.classList.contains('on') === on) return; b.classList.toggle('on', on); b.innerHTML = (on ? ic.pause : ic.play) + `<span class="p16r-ecr" aria-hidden="true">${on ? 'Écoute…' : ECR.txt}</span>`; b.setAttribute('aria-label', t); b.title = t; });
    const h = document.querySelector('.p16r-tete .p16lire'); if (h && P.voix) { h.innerHTML = ic.play; h.setAttribute('aria-label', 'Écouter l’enregistrement'); } };
  const arreteVoix = () => { const v = P.voix, a = Lecteur.audio; P.voix = null; P.voixTour++; if (v && a && Lecteur.key === v.key && !a.paused) a.pause(); majVoix(); };
  P.voixJoue = () => !!P.voix && !!Lecteur.audio && !Lecteur.audio.paused && Lecteur.key === P.voix.key;   // pour le lecteur du haut (moteur/p16.js)
  const ecouteLaVoix = async i => { const rec = rec0(), g = S.segs[i];
    if (!rec || !g || typeof g.start !== 'number' || !rec.parts.length) return;
    if (voixJoue(i)) return arreteVoix();
    if (Micro.r && !Micro.r.closed) { Reel.warn = 'Terminez l’enregistrement en cours avant d’écouter.'; return draw(); }   // même garde que « Écouter »
    const k = Math.min(g.part || 0, rec.parts.length - 1), key = rec.id + '/' + k;
    const nx = S.segs.slice(i + 1).find(x => (x.part || 0) === (g.part || 0) && typeof x.start === 'number' && x.start > g.start);
    const finMorceau = g.e > g.start ? g.e : nx ? nx.start : Infinity, debut = Math.max(0, g.start - 0.2), fin = Math.min(g.start + VOIX_S, finMorceau + 0.3);
    if (typeof extrait !== 'undefined') extrait = null;   // l'écoute d'un passage de moteur/voix.js (heures des citations) laisse la place
    P.voix = null; const tour = ++P.voixTour; Reel.part = { id: rec.id, k };
    P.voixLance = true; const lance = Lecteur.play(rec, k, debut); P.voixLance = false;
    try { await lance; } catch (e) { if (tour === P.voixTour) fail(e); return; }
    if (tour !== P.voixTour) return;
    if (Lecteur.key === key && Lecteur.audio && !Lecteur.audio.paused) P.voix = { i, key, debut, fin };
    majVoix(); };
  // Toute autre lecture (heure d'une citation, lecteur du haut, curseur) reprend la main : l'extrait est oublié, sans couper le son.
  { const avant = Lecteur.play; Lecteur.play = function (...x) { if (!P.voixLance && P.voix) { P.voix = null; P.voixTour++; setTimeout(majVoix, 0); } return avant.apply(this, x); }; }
  { const avant = Lecteur.onChange; Lecteur.onChange = (...x) => { avant(...x); const v = P.voix, a = Lecteur.audio; if (!v) return;
    if (!a || Lecteur.key !== v.key || a.paused) { P.voix = null; return majVoix(); }
    if (a.currentTime >= v.fin || a.currentTime < v.debut - 1) { if (a.currentTime >= v.fin) arreteVoix(); else { P.voix = null; majVoix(); } return; }
    majVoix(); }; }
  // L'extrait va jusqu'au bout du son d'une partie : pas d'enchaînement sur la partie suivante.
  { const avant = Lecteur.onEnd; Lecteur.onEnd = (r, k) => { if (P.voix && P.voix.key === r.id + '/' + k) { P.voix = null; return majVoix(); } return avant(r, k); }; }
  { const avant = Reel.action; Reel.action = (a, el, i) => {
    if (a === 'p16Voix') { ecouteLaVoix(+el.dataset.i).catch(fail); return true; }
    // ▶︎ du haut pendant un extrait : la lecture continue, normalement (le bouton du haut repasse en ⏸).
    if (a === 'play' && P.voixJoue()) { P.voix = null; P.voixTour++; majVoix(); const h = document.querySelector('.p16r-tete .p16lire'); if (h) { h.innerHTML = ic.pause; h.setAttribute('aria-label', 'Mettre en pause'); } return true; }
    return avant(a, el, i); }; }
  document.head.insertAdjacentHTML('beforeend', `<style id="p16-voix">
/* « Écouter la voix » : 32 px au toucher, sans grandir la ligne (marges négatives) */
.p16r-qrow{display:flex;align-items:center;gap:2px;margin-bottom:3px;min-width:0}
.p16r-vrow .p16r-qrow q{margin-bottom:0;flex:0 1 auto;min-width:0}
.p16r-ecoute{flex:none;height:32px;min-width:32px;margin:-8px 0;padding:0 6px 0 4px;border-radius:16px;display:inline-flex;align-items:center;gap:4px;color:var(--sage,#2C6A4D);background:transparent;cursor:pointer;font-family:inherit;font-weight:600;font-size:13px;line-height:1}
.p16r-ecr{display:inline-block;width:4.4em;text-align:left;white-space:nowrap;overflow:hidden}
.p16r-ecoute .ic{width:15px;height:15px;fill:currentColor;stroke:currentColor}
.p16r-ecoute:hover{background:#0000000d}.p16r-ecoute.on{background:#E3EFE8}
/* 11 déc. 2026, soir (demande) : toute rangée du bas avec « ⋯ » : 3/4 pour le grand bouton, 1/4 pour « ⋯ » ; même écart (8 px) */
div.p16r-pied{display:grid;grid-template-columns:3fr 1fr;gap:8px}div.p16r-pied .p16r-more{width:auto}
.p16pied .plusrang{display:grid;grid-template-columns:3fr 1fr;gap:8px}.p16pied .plusrang .more{width:auto}
</style>`);
  // Le résumé avance (moteur/resume.js écrit l'étape dans #res-etape) ; fini, l'onglet Résumé se redessine de lui-même (resume.js appelle draw).

  document.head.insertAdjacentHTML('beforeend', `<style id="p16-resultat">
/* P16 · écran de résultat (agent C). Couleurs : variables du socle P16 (agent A), avec la valeur de la maquette si elles manquent. */
.p16r-tete{flex:none;padding:0 20px;position:relative}
.p16r-rf .alt .row.p16r-bientot{opacity:.5;cursor:default}
.p16r-pastille{display:inline-block;font-size:12px;font-weight:600;padding:1px 7px;border-radius:9px;background:var(--line,#eadfd3);color:var(--mut);vertical-align:2px;margin-left:4px}
.p16r-head{display:flex;width:100%;border:0;box-sizing:border-box;text-align:left;background:var(--card);border-radius:4px;box-shadow:0 1px 6px rgba(60,35,15,.10);overflow:hidden;margin-top:6px;min-height:90px;padding:0}
.p16r-head .pic{flex:none;width:86px;align-self:stretch;min-height:90px;display:block;position:relative;background:#e7ddd2}
.p16r-head .pic img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
.p16r-head .txt{flex:1;min-width:0;display:flex;flex-direction:column;justify-content:center;gap:3px;padding:9px 11px}
/* 11 déc. 2026 (demande) : titre en grand (2 lignes au plus), une petite ligne dessous ; le lecteur de p16.js en bas de la fiche, posé par-dessus */
.p16r-head .subject{font:800 15px/1.2 var(--ui,-apple-system,BlinkMacSystemFont,"Helvetica Neue",Arial,sans-serif);text-transform:uppercase;letter-spacing:.1px;color:var(--ink);display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;overflow-wrap:anywhere}
.p16r-head .meta{font-size:12px;line-height:1.3;color:var(--mut);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.p16r-tete.avec-lec .p16r-head .txt{justify-content:flex-start;padding-bottom:44px}
/* 11 déc. 2026 (demande) : Mac seulement, noms · date · durée à droite du titre, sur sa première ligne (même ligne de base) ; jamais dessous */
.bureau .p16r-head .txt{align-self:stretch;flex-direction:row;flex-wrap:wrap;align-items:baseline;align-content:center;gap:16px}
.bureau .p16r-tete.avec-lec .p16r-head .txt{align-content:flex-start}
.bureau .p16r-head .subject{flex:1 1 0;min-width:0}
.bureau .p16r-head .meta{flex:0 1 auto;max-width:48%;display:flex;justify-content:flex-end;min-width:0;text-align:right}
.bureau .p16r-head .meta .n{min-width:0;overflow:hidden;text-overflow:ellipsis}.bureau .p16r-head .meta .dd{flex:none;white-space:pre}
.p16r-lec{position:absolute;left:calc(20px + 86px + 11px);right:calc(20px + 11px);bottom:8px}
.p16r-lec .ondelec{display:flex;align-items:center;gap:8px}
.p16r-lec .p16lire{flex:none;width:28px;height:28px;min-height:0;padding:0;border:0;box-shadow:none;border-radius:50%;background:var(--rouge-doux,#F3E3DF);color:var(--rouge,#B0432B);display:grid;place-items:center}
.p16r-lec .p16lire svg{width:15px;height:15px}.p16r-lec .p16lire:active{background:var(--rouge-ombre,#E9CFC8)}
.p16r-lec .ondezone{position:relative;flex:1;min-width:0;height:26px;display:flex;align-items:center;touch-action:none;-webkit-user-select:none;user-select:none}
.p16r-lec .ondezone[role="slider"]{cursor:pointer}.p16r-lec .ondezone:focus-visible{outline:2px solid var(--rouge,#B0432B);outline-offset:2px;border-radius:3px}
.p16r-lec .onde{display:block;width:100%;height:24px;fill:#B9A99A}
.p16r-lec .ondezone .jouee{position:absolute;left:0;top:1px;fill:var(--rouge,#B0432B);clip-path:inset(0 calc(100% - var(--p,0%)) 0 0);pointer-events:none}
.p16r-lec .curseur{position:absolute;top:1px;bottom:1px;left:var(--p,0%);width:2px;margin-left:-1px;border-radius:1px;background:var(--rouge,#B0432B);pointer-events:none}
.p16r-lec .curseur::before{content:"";position:absolute;left:50%;top:-3px;width:8px;height:8px;margin-left:-4px;border-radius:50%;background:var(--rouge,#B0432B)}
#read.p16r-scroll,.droite .screen>#read.p16r-scroll{flex:1;overflow-y:auto;padding:0 20px 20px;min-height:0;margin:0 auto;width:100%;box-sizing:border-box}
.p16r-ongrow{display:flex;align-items:center;gap:8px;margin:14px 0}
.p16r-onglets{flex:1;min-width:0;display:flex;background:#EFE7DD;border-radius:14px;padding:4px}
.p16r-onglets button{flex:1;min-height:44px;border-radius:11px;font-size:15px;font-weight:650;color:var(--mut)}
.p16r-onglets button.on{background:#fff;color:var(--ink);box-shadow:0 1px 4px rgba(0,0,0,.08)}
.p16r-doc{background:#fff;border-radius:18px;padding:22px 18px 26px;box-shadow:0 1px 0 var(--line),0 10px 30px rgba(80,50,20,.07);color:#2b2420}
.p16r-doc h4{font:700 calc(var(--p16t,14px) + 2px)/1.3 var(--serif,"New York",ui-serif,Georgia,serif);margin:22px 0 10px;color:var(--ink)}
.p16r-doc h4:first-child{margin-top:0}
.p16r-doc p{font-family:var(--serif,"New York",ui-serif,Georgia,serif);font-size:var(--p16t,14px);line-height:1.55;margin:0 0 12px}
.p16r-art .p16r-cit{text-decoration:underline;text-decoration-color:var(--rouge);text-decoration-thickness:1.5px;text-underline-offset:3px;text-decoration-skip-ink:auto}body.dark .p16r-art .p16r-cit{text-decoration-color:var(--acc)}
.p16r-art p{margin-bottom:14px}.p16r-art p.jq{font-weight:700;color:var(--ink)}
.p16r-art .nm{font-variant:small-caps;letter-spacing:.3px;color:var(--rouge,#B0432B);margin-right:2px}
.p16r-art .tr{display:block;font-style:italic;color:var(--mut);font-size:.92em}
.p16r-art p.chapo{font-style:italic;color:var(--mut);font-size:var(--p16t,14px);border-bottom:1px solid var(--line);padding-bottom:12px;margin-bottom:16px}
.p16r-tps{font:inherit;color:var(--rouge,#B0432B);text-decoration:underline;text-underline-offset:3px;padding:0 2px;background:none;border:0;min-height:0;position:relative}
.p16r-tps::before{content:"";position:absolute;left:50%;top:50%;width:44px;height:44px;transform:translate(-50%,-50%)}
.p16r-verif{display:flex;gap:10px;align-items:center;justify-content:space-between;background:var(--bg);border-radius:14px;padding:8px 8px 8px 14px;margin-bottom:18px;font-size:14px;line-height:1.35;color:var(--mut)}
.p16r-verif b{color:var(--ink)}
.p16r-verif button{min-height:44px;padding:0 14px;border-radius:12px;background:#fff;box-shadow:inset 0 0 0 1.5px var(--line);font-weight:650;color:var(--rouge,#B0432B);flex:none}
.p16r-doc .p16r-hint,.p16r-hint{font:italic 12px/1.4 var(--ui,-apple-system,sans-serif);color:var(--mut);margin-top:18px}
.p16r-doc .p16r-petit,.p16r-petit{font:13px/1.4 var(--ui,-apple-system,sans-serif);color:var(--mut);margin:10px 2px}
.p16r-doc .joint.p16r-vs{font:13px/1.4 var(--ui,-apple-system,sans-serif);margin:6px 0 16px}.p16r-doc .joint.p16r-vs b{color:var(--ink)}
.p16r-vsnote button{padding:0;min-height:0;border:0;background:none;color:var(--acc);text-decoration:underline;font:inherit;font-weight:700;position:relative}.p16r-vsnote button::before{content:"";position:absolute;left:50%;top:50%;width:44px;height:44px;transform:translate(-50%,-50%)}
.p16r-doc .p16r-err{font:13px/1.4 var(--ui,-apple-system,sans-serif);color:var(--rouge,#B0432B)}
.p16r-echec{margin:0 0 12px;padding:12px 14px;border-radius:14px;border:1px solid color-mix(in srgb,var(--rouge,#B0432B) 45%,transparent);background:color-mix(in srgb,var(--rouge,#B0432B) 9%,var(--card,#fff));color:var(--ink);font:14px/1.4 var(--ui,-apple-system,sans-serif)}.p16r-echec p{margin:0 0 10px}.p16r-echec b{color:var(--rouge,#B0432B)}body.dark .p16r-echec b{color:var(--rec)}.p16r-echec .p16r-btn{width:auto;padding:0 22px}
.p16r-noms{background:var(--card);padding:10px 14px 12px;margin:10px 0;border-radius:16px;box-shadow:0 0 0 2px var(--gold-soft,#F8EDD3),0 8px 24px rgba(80,50,20,.06)}
.p16r-nt{font-size:15px;color:var(--ink)}
/* 11 déc. 2026, soir (demandes) : iPhone = barre verte pleine largeur en bas du cadre, 44 px ; Mac = bouton presque carré à droite des
   2 premières voix (hauteur : de la 1re citation au bas du 2e champ), centré entre « Journaliste » et le bord droit du cadre. */
.p16r-btn.sage.p16r-valide-bas{height:44px;min-height:44px;margin-top:12px;border-radius:12px}
.p16r-mac .p16r-duo{display:flex;align-items:stretch;margin-right:-14px}
.p16r-mac .p16r-duo-g{flex:none;min-width:0}
.p16r-mac .p16r-duo-d{flex:1 1 0;min-width:0;display:flex;justify-content:center;padding-top:8px}
.p16r-btn.sage.p16r-valide{flex:none;width:112px;max-width:calc(100% - 16px);height:auto;min-height:0;margin:0;padding:24px 8px;align-self:center;border-radius:12px;font-size:15px;line-height:1.25;white-space:normal;text-align:center}
/* les citations ne décident pas de la largeur : elles s'arrêtent au bout de « Journaliste » (points de suspension) */
.p16r-mac .p16r-duo .p16r-qrow{width:0;min-width:100%}
.p16r-mac .p16r-champj input{flex:0 1 230px;width:230px}
/* 11 déc. 2026 (demande « vérifie tes polices ») : champs à 14 px (le texte courant) et 34 px de haut ; l'iPhone ne zoome pas dessus
   (maximum-scale=1, ajouté seulement sur iPhone/iPad : prototype.html). */
.p16r-noms .p16r-champj input,.p16r-noms .p16r-champj input::placeholder{font-size:14px}
.p16r-noms .p16r-champj input{height:34px}
.p16r-champj input.propose{font-style:italic;color:var(--mut);border-style:dashed}
.p16r-noms-fiche{margin:4px 0 14px;box-shadow:inset 0 0 0 1.5px var(--line)}
.p16r-vrow{display:flex;gap:10px;align-items:flex-start;margin-top:8px}
.p16r-vcol{flex:1;min-width:0}
.p16r-av{width:28px;height:28px;border-radius:14px;display:flex;align-items:center;justify-content:center;font-weight:700;font-size:12px;flex:none;margin-top:1px}
.p16r-av.v1{background:var(--v1-soft,#E3EAF4);color:var(--v1,#3D5A80)}.p16r-av.v2{background:var(--rouge-doux,#F3E2DE);color:var(--rouge,#B0432B)}.p16r-av.v3{background:var(--sage-soft,#E2EFE7);color:var(--sage,#2C6A4D)}.p16r-av.v4{background:var(--gold-soft,#F8EDD3);color:var(--gold,#9A6A12)}
.p16r-vrow q{font-family:var(--serif,"New York",ui-serif,Georgia,serif);font-size:13px;color:var(--mut);display:block;margin-bottom:3px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.p16r-champj{display:flex;align-items:center;gap:10px}
.p16r-champj input{flex:1 1 auto;width:auto;min-width:0;max-width:230px;height:36px;border-radius:9px;border:1.5px solid var(--line);padding:0 10px;font-size:15px;outline:0;background:#fff;color:var(--ink)}
.p16r-champj input:focus{border-color:var(--rouge,#B0432B)}
.p16r-champj input.vide{border-color:#E3B66A;background:#FFFCF5}
.p16r-jcase{display:inline-flex;align-items:center;gap:6px;min-height:32px;font-size:13px;color:var(--mut);padding:0 2px;flex:none;position:relative}
.p16r-jcase::before{content:"";position:absolute;inset:-6px -4px}
.p16r-jcase .bx{width:16px;height:16px;border-radius:4px;box-shadow:inset 0 0 0 1.5px #b9aa9b;display:grid;place-items:center;font-size:11px;font-weight:800;color:#fff}
.p16r-jcase.on{color:var(--ink);font-weight:600}.p16r-jcase.on .bx{background:var(--ink);box-shadow:none}
.p16r-btn{display:flex;align-items:center;justify-content:center;gap:8px;width:100%;min-height:44px;border-radius:14px;background:var(--rouge,#B0432B);color:#fff;font-size:15px;font-weight:650;box-shadow:0 6px 16px color-mix(in srgb,var(--rouge,#B0432B) 28%,transparent);padding:0 12px;white-space:nowrap;border:0}
.p16r-btn:active{background:color-mix(in srgb,var(--rouge,#B0432B) 85%,#000)}
.p16r-btn.soft{background:#fff;color:var(--ink);box-shadow:inset 0 0 0 1.5px var(--line)}
.p16r-btn.sage{background:var(--sage,#2C6A4D);box-shadow:0 6px 16px rgba(44,106,77,.28);min-height:44px;border-radius:14px;font-size:15px;margin-top:10px}
.p16r-pied{flex:none;display:flex;gap:8px;padding:10px 20px 22px;position:relative;z-index:2}
.p16r-more{width:48px;min-height:44px;border-radius:14px;background:#fff;box-shadow:inset 0 0 0 1.5px var(--line);display:grid;place-items:center;flex:none;color:var(--ink)}
.p16r-toast{position:absolute;left:50%;top:-4px;transform:translateX(-50%);background:var(--sage,#2C6A4D);color:#fff;padding:12px 18px;border-radius:14px;font-weight:600;font-size:14px;display:flex;gap:10px;align-items:center;z-index:45;max-width:calc(100% - 40px);box-shadow:0 10px 24px rgba(44,106,77,.35);animation:p16rDrop .35s cubic-bezier(.2,.9,.3,1)}
.p16r-toast:not(:has(svg)){background:var(--ink);font-size:14px;font-weight:600}
.p16r-toast .p16r-annule{margin-left:6px;padding:6px 12px;min-height:32px;border-radius:10px;border:1.5px solid currentColor;background:transparent;color:inherit;font:inherit;font-weight:700}
.p16r-trouve{display:flex;align-items:center;flex:none;font-size:12.5px;color:var(--mut)}.p16r-trouve[hidden]{display:none}.p16r-trouve b{white-space:nowrap;font-weight:600;min-width:18px;text-align:center}
.p16r-trouve button{width:30px;height:34px;padding:0;margin:-6px 0;font-size:21px;line-height:1;color:var(--acc);background:none;border:0}
@media (max-width:359px){.find:has(.p16r-trouve:not([hidden])){padding-left:8px;padding-right:6px}.find:has(.p16r-trouve:not([hidden]))>svg{display:none}.p16r-trouve button{width:24px}}
.p16r-faire{margin-top:12px;width:auto;padding:0 22px}
.p16r-astuce{margin:8px 2px 0;font-size:12.5px}
.droite .p16r-toast{top:2px}.screen>.p16r-toast{width:max-content!important;max-width:calc(100% - 40px)!important;margin:0!important}
@keyframes p16rDrop{from{transform:translate(-50%,-30px);opacity:0}}
/* Fenêtres P16 : feuille du bas (iPhone), fenêtre centrée de 520 px (Mac), fond #F4F1EE */
.sheet.p16r-sheet{background:rgba(30,20,15,.35)}
.sheet.p16r-sheet>div{background:#F4F1EE;border-radius:22px 22px 0 0;padding:10px 16px 30px;max-height:92%}
.sheet.p16r-sheet .grab{width:40px;height:5px;border-radius:3px;background:#cfc6bd;margin:0 auto 12px}
.sheet.p16r-sheet h2{font:700 18px/1.25 var(--serif,"New York",ui-serif,Georgia,serif);margin:2px 4px 4px;padding:0}
.bureau .sheet.p16r-sheet{align-items:flex-start}
.bureau .sheet.p16r-sheet>div{width:520px;max-width:calc(100% - 40px);margin:60px auto 0;border-radius:22px;padding:22px 22px 20px;max-height:calc(100% - 90px);box-shadow:0 30px 80px rgba(40,25,15,.35)}
.bureau .sheet.p16r-sheet>div.large{width:600px}
.bureau .sheet.p16r-sheet .grab{display:none}
.p16r-choix{display:flex;gap:12px;align-items:flex-start;width:100%;min-height:44px;box-sizing:border-box;text-align:left;background:#fff;border-radius:14px;padding:12px 14px;margin-top:10px;box-shadow:inset 0 0 0 1.5px var(--line);color:var(--ink)}
.p16r-choix>span:first-child,.p16r-choix>span:last-child:not(.chev){flex:1;min-width:0}
.p16r-choix b{font-size:15px;display:block}
.p16r-choix .d{font-size:13px;color:var(--mut);line-height:1.38;display:block;margin-top:2px}
.p16r-choix .chev{flex:none;color:var(--mut);font-size:22px;line-height:1;margin-top:1px}
.p16r-choix.rouge{justify-content:center}.p16r-choix.rouge b{color:var(--rouge,#B0432B)}
.p16r-choix.on{box-shadow:inset 0 0 0 2px var(--rouge,#B0432B)}
.p16r-choix .coche{width:26px;height:26px;border-radius:13px;border:2px solid #cbbcae;flex:none!important;display:grid;place-items:center;margin-top:1px}
.p16r-choix.on .coche{background:var(--rouge,#B0432B);border-color:var(--rouge,#B0432B)}
.p16r-sep{height:1px;background:#e2d8cd;margin:16px 4px 6px}
.p16r-rangee{display:flex;gap:10px;margin-top:10px}.p16r-rangee>*{flex:1;margin:0!important}
.p16r-rangee>.p16r-btn.soft{min-height:44px;font-size:15px}
.p16r-rangee.deux{margin-top:14px}.p16r-rangee.deux>:last-child{flex:2}
.p16r-word{background:#E6E6E6;border-radius:14px;padding:14px 10px;margin-top:6px}
.sheet.p16r-sheet>div.p16r-fword{display:flex;flex-direction:column;overflow:hidden}.p16r-fword>*{flex:none}.p16r-fword>.p16r-word{flex:0 1 auto;min-height:72px;overflow:auto;overscroll-behavior:contain;-webkit-overflow-scrolling:touch}
.p16r-word .wpage{background:#fff;padding:26px 22px 30px;box-shadow:0 2px 10px rgba(0,0,0,.15);font-family:Georgia,serif;color:#000}
.p16r-word .wnm{font-variant:small-caps;color:#B0432B}
.p16r-word .wd{text-align:right;font-size:10px;color:#555}
.p16r-word h5{font-family:Georgia,serif;font-size:19px;text-align:center;margin:8px 0 4px}
.p16r-word .wh{text-align:center;font-size:10.5px;color:#666;margin-bottom:12px}
.p16r-word .wt{font-size:12px;font-weight:700;margin:8px 0 4px}
.p16r-word hr{border:0;border-top:1px solid #999;margin:12px 0}
.p16r-word p{font-size:11.5px;line-height:1.5;margin-bottom:8px}.p16r-word p.jq{font-weight:700}
/* Page « Retranscrire mon interview » / « Obtenir un nouveau résumé » */
.p16r-rf .p16r-titre{font:700 20px/1.2 var(--serif,"New York",ui-serif,Georgia,serif);margin:6px 0 4px;letter-spacing:-.4px;white-space:nowrap;color:var(--ink)}
.p16r-rf .q2{font:700 16px/1.3 var(--serif,"New York",ui-serif,Georgia,serif);margin:22px 0 4px;color:var(--ink)}
.p16r-combien{display:flex;gap:6px;margin:8px 0 16px}
.p16r-combien button{flex:none;min-height:30px;min-width:44px;padding:0 10px;border-radius:999px;background:#fff;box-shadow:inset 0 0 0 1.5px var(--line);font-size:14px;font-weight:700;color:var(--ink);position:relative}
.p16r-combien button::before{content:"";position:absolute;left:0;right:0;top:50%;height:44px;transform:translateY(-50%)}
.p16r-combien button.on{background:var(--ink);color:#fff;box-shadow:none}
.p16r-rf .alt{margin-top:10px;border-radius:18px;background:var(--card);box-shadow:inset 0 0 0 1.5px var(--line);overflow:hidden}
.p16r-rf .alt .row{border-radius:0;box-shadow:none;background:none;margin:0;border:0;border-top:1px solid var(--line);display:flex;gap:12px;padding:14px 16px;border-top:1px solid var(--line);width:100%;text-align:left;min-height:0;align-items:flex-start;justify-content:flex-start;color:var(--ink)}
.p16r-rf .alt .row:first-child{border-top:0}
.p16r-rf .alt .row::before,.p16r-rf .alt .row::after{display:none}
.p16r-rf .alt .row b{font-size:15px;display:inline}
.p16r-rf .alt .row .d{font-size:13px;color:var(--mut);line-height:1.38;display:block;margin-top:3px}
.p16r-rf .alt .row.sel{background:#FFFBF7}
.p16r-rf .radio{width:24px;height:24px;border-radius:12px;border:2px solid #cbbcae;flex:none;margin-top:1px;display:flex;align-items:center;justify-content:center}
.p16r-rf .row.sel .radio{border-color:var(--rouge,#B0432B)}.p16r-rf .row.sel .radio::after{content:"";width:12px;height:12px;border-radius:6px;background:var(--rouge,#B0432B)}
.p16r-rf .pourquoi{display:block;margin-top:6px;font-size:13px;line-height:1.35;color:var(--sage,#2C6A4D);font-weight:600}
.p16r-rf .findepage{margin-top:22px;padding-top:16px;border-top:1px solid var(--line)}
.scroll.p16r-rf{padding:0 20px 20px}
.droite .p16r-rfnav .round{visibility:hidden}
.p16r-rf .findepage .p16r-btn{min-height:48px;border-radius:14px;font-size:16px}
.findepage.p16r-rfpied{flex:none;display:flex;flex-direction:column;gap:8px;margin:0;padding:10px 20px 14px;border-top:1px solid var(--line)}.p16r-rfpied .p16r-btn{min-height:46px;border-radius:14px;font-size:16px}
/* 11 déc. 2026 (demande) : A− A+ discrets à droite des onglets ; 30 px dessinés, 44 px au toucher */
.p16r-aa{flex:none;display:inline-flex;align-items:center;gap:2px;background:var(--card,#fff);border-radius:999px;box-shadow:0 1px 3px #0002;padding:2px}
.p16r-aa button{position:relative;min-width:34px;height:30px;min-height:0;padding:0 6px;border:0;border-radius:999px;background:none;font:600 13px var(--ui,-apple-system,sans-serif);color:var(--rouge,#B0432B)}
.p16r-aa button+i+button{font-size:16px}.p16r-aa button:disabled{opacity:.35;cursor:default}.p16r-aa i{width:1px;height:18px;background:#0002}
.p16r-aa button::before{content:"";position:absolute;left:0;right:0;top:50%;height:44px;transform:translateY(-50%)}
</style>`);
}

// ---------- Corrections du relecteur (Fable 5.2, 11 déc. 2026, VERIF-FABLE.md) ----------
// 1. Une retranscription qui échoue (clé refusée, réseau…) laissait l'ancienne page « Photo / Titre / Lieu / Retranscrire » : on revient
//    à l'écran de résultat (l'ancien texte et l'ancien résumé sont gardés) et le message de l'app est montré en haut.  (Audit I6, 11 déc. : dans un bandeau qui reste, avec « Fermer ».)
// 2. Un résumé qui échoue ouvrait la transcription sans rien dire (le message n'était que dans l'onglet Résumé) : il est aussi dit en haut.
// 3. Fermer l'app pendant un résumé : le navigateur demande confirmation, comme pendant une transcription.
{
  const R = window.P16R, A = window.P16;
  const avant = draw;
  draw = (...a) => {
    const out = avant(...a), rec = current();
    if (!rec || !R || !A) return out;
    let encore = false;
    if (rec.segs.length && (S.screen === 'process' || S.droite === 'process') && !R.auto && !A.attend(rec) && !(Reel.job && Reel.job.id === rec.id)
      && !(S.choix && S.choix.id === rec.id) && !S.copie && !S.sheet && !(Reel.demandeLangue && Reel.demandeLangue.id === rec.id)) {
      if (S.screen === 'process') S.screen = 'text'; if (S.droite === 'process') S.droite = 'text';
      if (Reel.warn) { const t = Reel.warn; Reel.warn = ''; R.retrEchec = { id: rec.id, t }; } encore = true;   // audit I6 : bandeau qui reste (bandeauRetr), plus un message de 9 s
    }
    // (2. remplacé le 11 déc. 2026, audit cycles I5 : l'échec du résumé est dit par un bandeau qui reste, avec « Réessayer », au-dessus des onglets.)
    if (encore) avant();
    return out;
  };
  addEventListener('beforeunload', e => { if (window.Resume && Resume.enCours) { e.preventDefault(); e.returnValue = ''; } });
}
document.head.insertAdjacentHTML('beforeend', '<style>.p16r-toast:not(:has(svg)){background:#221C18;box-shadow:0 10px 24px rgba(0,0,0,.3);font-size:14px;font-weight:600;line-height:1.35;white-space:normal;text-align:left}</style>');

// ---------- 11 déc. 2026 (demande) : ce qui s'ouvre depuis la barre du bas s'affiche juste au-dessus d'elle ----------
// « ⋯ » (Autres actions, Supprimer ?), « Exporter en Word » (aperçu), le « ⋯ » des modèles et les petites fenêtres lancées par
// « Transcrire et résumer » (clé manquante, via mon ordinateur) : un panneau de la largeur de la barre, coins arrondis, posé 8 px
// au-dessus d'elle, sur l'iPhone comme dans le panneau droit du Mac. Les grandes pages (Retranscrire…) ne changent pas.
// 11 déc. 2026 (audit navigation G2) : ancré au-dessus des BOUTONS du bloc fixe, pas de la question du nombre de personnes qui y est passée.
{
  const DEPUIS_BAS = ['p16plus', 'p16suppr', 'p16word', 'p16modeles', 'nokey', 'later', 'navOccupe'], ECART = 8;
  const ancre = () => {
    const sh = document.querySelector('.sheet'); if (!sh) return;
    const scr = sh.closest('.screen'), barre = scr && scr.querySelector(':scope>.p16r-pied, :scope>.pied.p16pied');
    if (!S.sheet || !DEPUIS_BAS.includes(S.sheet.t) || !barre) { sh.classList.remove('ancre'); return; }
    const kids = [...barre.children].filter(e => !e.matches(".p16q,.msgnb")).map(e => e.getBoundingClientRect()).filter(b => b.width && b.height); if (!kids.length) return;
    const haut = Math.min(...kids.map(b => b.top)), g = Math.min(...kids.map(b => b.left)), d = Math.max(...kids.map(b => b.right));
    const s = sh.getBoundingClientRect(), plafond = Math.max(s.top, scr.getBoundingClientRect().top) + (BUREAU() ? 16 : 54);
    sh.classList.add('ancre');
    sh.style.setProperty('--ab', `${Math.round(s.bottom - haut + ECART)}px`); sh.style.setProperty('--al', `${Math.round(g - s.left)}px`);
    sh.style.setProperty('--aw', `${Math.round(d - g)}px`); sh.style.setProperty('--ah', `${Math.max(160, Math.round(haut - ECART - plafond))}px`);
  };
  const avant = draw; draw = (...a) => { const out = avant(...a); ancre(); return out; };
  addEventListener('resize', ancre);
  document.head.insertAdjacentHTML('beforeend', `<style id="p16-ancre">
.sheet.ancre>div,.bureau .sheet.ancre>div,.bureau .droite .sheet.ancre>div,.droite .sheet.ancre>div{position:absolute!important;left:var(--al)!important;width:var(--aw)!important;max-width:none!important;bottom:var(--ab)!important;top:auto!important;margin:0!important;max-height:var(--ah)!important;overflow:auto;box-sizing:border-box;border-radius:18px!important;padding:16px 14px 14px!important;box-shadow:0 12px 36px rgba(40,25,15,.28)!important}
.sheet.ancre .grab{display:none!important}
.sheet.ancre>div>.p16r-rangee:last-child,.sheet.ancre>div>.btn:last-child{margin-bottom:0}
</style>`);
}
