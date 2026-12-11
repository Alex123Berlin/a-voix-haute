// 10 déc. 2026 (demande, maquette validée : maquettes/options-resumer.html, parcours 3) : « Résumer » une interview transcrite.
// Bouton à droite de « ✎ Modifier » ; panneau en bas, juste au-dessus de [Options] [✓], avec trois modes : Groq (clé de la
// transcription), sur cet appareil (petit modèle Qwen 2.5 dans moteur/ia.worker.js, tâche « resume ») ou Claude (clé saisie dans
// Réglages). Résultat : rec.ai.resume = { text, model, at } et rec.ai.citations = { text, model, at } (une citation par ligne,
// « « texte » — Nom »), affiché en haut du texte dans un cadre repliable et repris dans le Word (Fichiers.docx, 7e argument).
// Tout est posé APRÈS le dessin de la page (draw est enveloppé) : ecrans.js et prototype.html n'ont que de petits branchements.
{
  // 11 déc. 2026 (maquette P16 validée) : plus de clé Claude, ni de « Via Claude » dans les choix du résumé. Il reste Groq et « Sur cet appareil ».
  const GROQ = 'https://api.groq.com/openai/v1/chat/completions', GROQ_MODELE = 'openai/gpt-oss-120b';   // comme Capito (capito/index.html)
  const CLAUDE_MODELE = 'claude-sonnet-5-5';
  // Le modèle de l'ancien écran « Analyse » (supprimé le 9 déc. 2026, commit ce7623f) : Qwen 2.5 Instruct, version allégée q8.
  const APPAREIL_MODELE = PHONE ? 'onnx-community/Qwen2.5-0.5B-Instruct' : 'onnx-community/Qwen2.5-1.5B-Instruct';
  // Au-delà, le texte est résumé par morceaux, puis une synthèse est faite.
  // Groq gratuit (10 déc. 2026, console.groq.com/docs/rate-limits) : gpt-oss-120b limité à 8 000 jetons par minute, réponse comprise.
  // D’où des morceaux de 12 000 caractères (environ 3 500 jetons), envoyés un par un, avec une pause quand Groq le demande (code 429).
  const LIMITE = { groq: 12000, claude: 300000, local: 6000 };
  const MODES = [['groq', 'Via Groq (service tiers)', '⚡ Gratuit et rapide. Le texte est envoyé aux États-Unis.'],
    ['local', 'Sur cet appareil (confidentiel)', 'Rien ne sort de l’appareil. Plus lent, qualité moyenne ; un modèle d’environ 1&nbsp;Go se télécharge la première fois ; résumé plus court et plus simple.']];
  // ouvert : numéro de l'interview dont le panneau est ouvert ; mode : ligne cochée ; enCours : { mode, etape, stop } ; plie : cadres repliés.
  const R = window.Resume = { MODES, ouvert: null, mode: null, enCours: null, erreur: '', plie: new Set(), tout: new Set() };

  // ---------- Le texte envoyé ----------
  // Les tours de parole, sans les passages écartés (hors) ; le journaliste est rec.journaliste, sinon la voix devinée par Fichiers.presse.
  R.tours = rec => {
    const segs = (rec.segs || []).filter(g => g && !g.hors && typeof g.x === 'string' && g.x.trim());
    let j = Number.isInteger(rec.journaliste) ? (rec.journaliste >= 0 ? rec.journaliste : null) : null;
    if (!Number.isInteger(rec.journaliste)) { try { const b = Fichiers.presse(segs).blocs.find(x => x.q); if (b) j = b.s; } catch (e) { /* pas de journaliste deviné */ } }
    const tours = [];
    for (const g of segs) { const t = tours[tours.length - 1]; if (t && t.s === g.s) t.x += ' ' + g.x.trim(); else tours.push({ s: g.s, x: g.x.trim() }); }
    const nom = s => (rec.names && rec.names[s]) || `Interlocuteur ${s + 1}`;
    return { tours, j, nom, texte: tours.map(t => `${t.s === j ? `Journaliste (${nom(t.s)})` : nom(t.s)} : ${t.x}`).join('\n') };
  };
  const SYSTEME = 'Tu aides un journaliste. Tu réponds en français, uniquement à partir de la transcription fournie. Tu n’inventes rien.';
  // 10 déc. 2026 (demande : « une interview de 90 min, je veux 3-4 pages de résumé avec des paragraphes et des titres ») : environ une page
  // (450 mots) pour 25-30 min, 150 mots au moins. Durée = rec.ms, sinon déduite du texte (environ 130 mots parlés par minute).
  // Sur l'appareil, le petit modèle ne tient pas une telle longueur : 250 mots au plus (sa ligne de choix le dit).
  // 11 déc. 2026, soir (demande : « pour une transcription de 25 lignes, je reçois un résumé aussi de 25 lignes ») : la longueur suit aussi le
  // nombre de mots de la TRANSCRIPTION : environ le quart, 40 mots au moins (2 ou 3 phrases) ; la règle de durée ci-dessus reste le plafond.
  // Sous COURT mots de transcription : 2 ou 3 phrases, sans sections (voir consigne).
  R.COURT = 150;
  R.motsTexte = rec => R.tours(rec).tours.reduce((n, t) => n + t.x.split(/\s+/).filter(Boolean).length, 0);
  R.cible = (rec, mode) => { const n = R.motsTexte(rec), min = rec.ms > 0 ? rec.ms / 60000 : n / 130;
    const plafond = Math.max(150, Math.round(min / 25 * 450 / 50) * 50), mots = Math.min(plafond, Math.max(40, Math.round(n / 4 / 10) * 10));
    return mode === 'local' ? Math.min(mots, 250) : mots; };
  const FORME = 'Réponds uniquement en JSON, sans texte autour, sous cette forme : {"sections": [{"titre": "…", "paragraphes": ["…", "…"]}], "citations": [{"texte": "…", "qui": "…"}]}';
  // 11 déc. 2026 (demande) : dans la MÊME demande Groq (aucun appel en plus), le nom d’une personne interviewée qui se présente dans l’échange.
  // Gardé seulement s’il est écrit dans la transcription (rien d’inventé) ; il ne sert que de PROPOSITION dans le champ du nom (p16-resultat.js).
  const NOMS = `\n3. si une personne interviewée encore appelée « Interlocuteur N » dit clairement son nom dans l’échange (elle se présente, ou on l’appelle par son nom), ajoute au JSON "noms": [{"voix": "Interlocuteur N", "nom": "Prénom Nom"}], tel qu’écrit dans la transcription ; sinon "noms": [].`;
  R.noms = (rec, liste) => { const { tours, j } = R.tours(rec), v = {}, tout = norme(tours.map(t => t.x).join(" "));
    for (const x of Array.isArray(liste) ? liste : []) { const m = String(x && x.voix || "").match(/Interlocuteur (\d+)/), n = String(x && x.nom || "").replace(/\s+/g, " ").trim(), s = m ? +m[1] - 1 : -1;
      if (s < 0 || s === j || v[s] || n.length < 2 || n.length > 60 || !tours.some(t => t.s === s) || (rec.names && rec.names[s] && !/^Interlocuteur/.test(rec.names[s]))) continue;
      if (n.split(" ").every(w => tout.includes(norme(w)))) v[s] = n; }
    return v; };
  const consigne = (rec, j, nom, mots, noms, court = false) => {
    const voix = [...new Set((rec.segs || []).filter(g => !g.hors).map(g => g.s))].filter(s => s !== j).map(nom);
    return `Voici la transcription d’une interview${j !== null ? ` menée par le journaliste ${nom(j)}` : ''}. Personnes interviewées : ${voix.join(', ') || 'inconnues'}.
Écris en français :
1. ${court ? `un résumé très court de 2 ou 3 phrases (environ ${mots} mots), factuel, sans rien inventer, en un seul paragraphe, sans sections : une seule section, avec un titre vide ("titre": "")` : `un résumé d’environ ${mots} mots, factuel, sans rien inventer, organisé en sections : chacune a un titre court et un ou plusieurs paragraphes rédigés (pas de listes à puces)`}, nettement plus court que la transcription ;
2. les 3 citations les plus fortes des personnes interviewées (pas les questions du journaliste), recopiées MOT POUR MOT depuis la transcription, sans rien changer, avec le nom de la personne.${noms ? NOMS : ""}
${FORME}`;
  };
  const SYNTHESE = mots => `Voici les résumés partiels, dans l’ordre, des morceaux successifs d’une même interview, suivis de citations candidates. Écris le résumé d’ensemble, d’environ ${mots} mots, organisé en sections (un titre court et un ou plusieurs paragraphes rédigés chacune), et choisis les 3 citations les plus fortes parmi les candidates, sans changer un mot. ${FORME}`;
  // Version texte simple (rec.ai.resume.text, compatible avec l'ancien format) : « ## Titre » puis les paragraphes ; relue par R.sections.
  R.texte = sections => sections.map(x => [x.titre ? '## ' + x.titre : '', ...x.paragraphes].filter(Boolean).join('\n\n')).join('\n\n');
  R.sections = r => { if (!r) return []; if (Array.isArray(r.sections) && r.sections.length) return r.sections;
    const out = []; for (const b of String(r.text || '').split(/\n\s*\n|\n(?=## )/).map(x => x.trim()).filter(Boolean)) {
      const m = b.match(/^##\s*(.*?)(?:\n([^]*))?$/); if (m) out.push({ titre: m[1].trim(), paragraphes: m[2] ? [m[2].trim()] : [] });
      else if (out.length) out[out.length - 1].paragraphes.push(b); else out.push({ titre: '', paragraphes: [b] }); }
    return out; };
  const morceaux = (texte, max) => { const out = []; let cur = '';
    for (const l of texte.split('\n')) { for (let i = 0; i < l.length || (i === 0 && !l.length); i += max) { const p = l.slice(i, i + max); if (cur && cur.length + p.length + 1 > max) { out.push(cur); cur = ''; } cur += (cur ? '\n' : '') + p; if (!l.length) break; } }
    if (cur) out.push(cur); return out; };

  // ---------- Lecture de la réponse ----------
  R.lit = t => { t = String(t || '').trim().replace(/^```(?:json)?\s*|\s*```$/g, '');
    const a = t.indexOf('{'), b = t.lastIndexOf('}');
    try { const d = JSON.parse(a >= 0 ? t.slice(a, b + 1) : t);
      const sections = (Array.isArray(d.sections) ? d.sections : []).map(x => ({ titre: String(x && x.titre || '').trim(), paragraphes: (Array.isArray(x && x.paragraphes) ? x.paragraphes : [x && (x.paragraphes || x.texte || x.text)]).map(p => String(p || '').trim()).filter(Boolean) })).filter(x => x.paragraphes.length);
      if (!sections.length && d.resume) sections.push({ titre: '', paragraphes: [String(d.resume).trim()] });
      return { sections, resume: R.texte(sections), citations: (Array.isArray(d.citations) ? d.citations : []).map(c => typeof c === 'string' ? { texte: c } : { texte: String(c && (c.texte || c.text || c.citation) || ''), qui: String(c && (c.qui || c.who || c.nom) || '') }), noms: Array.isArray(d.noms) ? d.noms : [] }; }
    catch (e) { const x = t.replace(/[{}"]/g, '').trim(); return { sections: x ? [{ titre: '', paragraphes: [x] }] : [], resume: x, citations: [], noms: [] }; } };
  const norme = s => String(s).normalize('NFC').toLowerCase().replace(/[’‘`ʼ]/g, '\'').replace(/[«»“”"—–]/g, ' ').replace(/[  \s]+/g, ' ').trim();
  const bords = s => s.replace(/^[\s.,;:!?…—–-]+|[\s,;:…—–-]+$/g, '').trim();
  // 11 déc. 2026, soir : un tiret de dialogue (— –) compte comme une espace, comme pour le soulignement (Fichiers.souligne).
  // Chaque citation doit se trouver telle quelle dans le texte (hors passages écartés) ; sinon elle est retirée.
  R.verifie = (rec, citations) => { const { tours, j, nom } = R.tours(rec), vus = new Set(), out = [];
    for (const c of citations) { const t = bords(String(c.texte || '').replace(/^[«"“\s]+|[»"”\s]+$/g, '')), n = bords(norme(t)); if (n.length < 8 || vus.has(n)) continue;
      const tour = tours.find(x => x.s !== j && norme(x.x).includes(n)) || tours.find(x => norme(x.x).includes(n)); if (!tour) continue;
      vus.add(n); out.push({ texte: t, qui: nom(tour.s) }); if (out.length === 3) break; }
    return out; };
  R.lignes = cits => cits.map(c => `« ${c.texte} »${c.qui ? ` — ${c.qui}` : ''}`).join('\n');
  R.citations = rec => { const t = rec && rec.ai && rec.ai.citations && rec.ai.citations.text; if (typeof t !== 'string') return [];
    return t.split('\n').map(l => l.trim()).filter(Boolean).map(l => { const m = l.match(/^«\s*(.*?)\s*»(?:\s*—\s*(.*))?$/); return m ? { texte: m[1], qui: m[2] || '' } : { texte: l, qui: '' }; }); };

  // ---------- Les trois services ----------
  const Erreur = (t, cle) => Object.assign(new Error(t), { clair: true, cle });
  const horsLigne = () => Erreur(`Pas de connexion Internet${selon(' (le mode Avion la coupe)', '')} : reconnectez-vous, puis réessayez. « Sur cet appareil » marche sans Internet une fois le modèle téléchargé.`);
  // 11 déc. 2026 (audit cycles I5) : délai maximal par demande. Avant, une connexion figée laissait « Le résumé se prépare… » sans fin.
  // Passé ce délai, la demande est arrêtée ; la transcription (déjà gardée) s'affiche seule, avec un message et « Réessayer » (p16-resultat.js).
  R.DELAI = 150000;   // 2 min 30 par demande (pour un texte long, chaque morceau est une demande)
  const enMots = ms => { const s = Math.round(ms / 1000), m = Math.floor(s / 60); return m ? `${m} min${s % 60 ? ' ' + String(s % 60).padStart(2, '0') : ''}` : `${s} s`; };
  async function enLigne(svc, prompt, signal, essai = 0) {
    const key = keyOf(svc), n = ONLINE[svc].name;
    if (!key) throw Erreur(`Il faut une clé ${n} : ajoutez-la dans les Réglages (« Clés des services en ligne »).`, true);
    if (navigator.onLine === false) throw horsLigne();
    let r, corps = '', tropLong = false;
    const ctl = new AbortController(), suit = () => ctl.abort(), minuteur = setTimeout(() => { tropLong = true; ctl.abort(); }, R.DELAI);
    if (signal) { if (signal.aborted) ctl.abort(); else signal.addEventListener('abort', suit, { once: true }); }
    try {
      r = svc === 'groq'
        ? await fetch(GROQ, { method: 'POST', signal: ctl.signal, headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ model: GROQ_MODELE, temperature: 0.3, max_completion_tokens: Math.max(1200, Math.min(4500, 7600 - Math.ceil((SYSTEME.length + prompt.length) / 3))), reasoning_effort: 'low', include_reasoning: false, messages: [{ role: 'system', content: SYSTEME }, { role: 'user', content: prompt }] }) })
        : await fetch(ONLINE.claude.url, { method: 'POST', signal: ctl.signal, headers: { ...ONLINE.claude.auth(key), 'content-type': 'application/json' },
          body: JSON.stringify({ model: CLAUDE_MODELE, max_tokens: 8000, system: SYSTEME, messages: [{ role: 'user', content: prompt }] }) });
      corps = await r.text();
    } catch (e) {
      if (tropLong && !(signal && signal.aborted)) throw Erreur(`${n} ne répond pas : rien reçu en ${enMots(R.DELAI)}. Votre transcription est prête et gardée. Vérifiez la connexion, puis touchez « Réessayer ».`);
      if (e && e.name === 'AbortError') throw e; throw horsLigne(); }
    finally { clearTimeout(minuteur); if (signal) signal.removeEventListener('abort', suit); }
    let d = null; try { d = JSON.parse(corps); } catch (e) { /* réponse illisible */ }
    if (r.ok && d) { noteCle(svc, 'ok'); const t = svc === 'groq' ? d.choices && d.choices[0] && d.choices[0].message && d.choices[0].message.content : (d.content || []).filter(b => b.type === 'text').map(b => b.text).join('');
      if (t) return t; throw Erreur(`${n} a répondu sans texte. Réessayez dans un moment.`); }
    // 11 déc. 2026 : Groq répond 403 « model_permission_blocked_project » quand le PROJET Groq n'autorise que la transcription.
    // La clé est bonne (la transcription marche) : ne pas la marquer refusée, dire où l'autoriser.
    if (r.status === 403 && svc === 'groq' && /model_permission_blocked|blocked at the (project|organization) level/i.test(corps))
      throw Erreur(`Votre clé Groq est bonne (elle sert à la transcription), mais votre projet Groq n’autorise pas le modèle du résumé. Sur console.groq.com, dans Settings › Limits, autorisez « ${GROQ_MODELE} » ET « whisper-large-v3 » (ou retirez les restrictions) : d’abord pour l’organisation, puis pour le projet.`);
    if (r.status === 401 || r.status === 403) { noteCle(svc, 'refus'); throw Erreur(`${n} refuse la clé : collez-la de nouveau, en entier, dans les Réglages.`, true); }
    if (r.status === 413 && svc === 'groq') throw Erreur('Groq refuse une demande trop grosse pour son offre gratuite. Essayez « Sur cet appareil ».');
    if (r.status === 413 || /context_length|too long|too many tokens|maximum context/i.test(corps)) throw Erreur(`Le texte est trop long pour ${n}, même par morceaux. Essayez « Sur cet appareil ».`);
    if (r.status === 429 && svc === 'groq' && essai < 6) {   // limite par minute : attendre ce que Groq indique, puis réessayer
      const m = corps.match(/try again in (?:(\d+)m)?([\d.]+)s/i), s = Math.min(70, Math.ceil((m ? (+m[1] || 0) * 60 + +m[2] : 20) + 1));
      if (/per day|TPD|RPD/i.test(corps)) throw Erreur('Quota du jour de Groq atteint (offre gratuite). Réessayez demain, ou choisissez un autre mode.');
      for (let k = s; k > 0; k--) { if (signal && signal.aborted) throw Object.assign(new Error('arrêt'), { name: 'AbortError' });
        if (R.enCours) { R.enCours.etape = `Pause demandée par Groq (offre gratuite limitée par minute) : reprise dans ${k} s…`; R.maj(); }
        await new Promise(ok => setTimeout(ok, 1000)); }
      if (R.enCours) { R.enCours.etape = R.enCours.etape0 || 'Résumé en cours…'; R.maj(); }
      return enLigne(svc, prompt, signal, essai + 1); }
    if (r.status === 429) throw Erreur(svc === 'groq' ? 'Quota Groq atteint : l’offre gratuite limite le nombre de demandes par minute et par jour. Réessayez dans quelques minutes, ou choisissez un autre mode.' : 'Claude reçoit trop de demandes de votre compte : réessayez dans une minute.');
    if (svc === 'claude' && /credit balance/i.test(corps)) throw Erreur('Le crédit de votre compte Claude est épuisé : ajoutez du crédit sur console.anthropic.com (« Billing »).');
    if (r.status === 529 || r.status >= 500) throw Erreur(`${n} est surchargé ou en panne pour l’instant (code ${r.status}). Réessayez dans un moment.`);
    throw Erreur(`${n} n’a pas pu faire le résumé (code ${r.status}). Réessayez dans un moment.`);
  }
  // Sur l'appareil : le calcul (moteur/ia.worker.js), tâche « resume ». Un seul calcul à la fois.
  R.surAppareil = prompts => new Promise((ok, ko) => {
    if (location.protocol === 'file:') return ko(Erreur('Le résumé sur l’appareil ne marche pas quand la page est ouverte comme un simple fichier.'));
    if (Reel.job) return ko(Erreur('Un autre calcul est en cours (transcription ou traduction) : attendez qu’il finisse.'));
    let w; try { w = Reel.worker || (Reel.worker = new Worker('moteur/ia.worker.js', { type: 'module' })); } catch (e) { return ko(Erreur('Le moteur de calcul n’a pas pu démarrer : ' + e.message)); }
    const out = [];
    R.enCours.arret = () => { w.terminate(); if (Reel.worker === w) Reel.worker = null; ko(Object.assign(new Error('arrêt'), { name: 'AbortError' })); };
    w.onmessage = ({ data }) => { if (!R.enCours) return;
      if (data.step) { R.enCours.etape = data.step; R.maj(); }
      if (data.reponse) out[data.reponse.k] = data.reponse.text;
      if (data.error) ko(Erreur('Le calcul a échoué : ' + data.error + (navigator.onLine === false ? ' (pas de connexion Internet pour télécharger le modèle)' : '')));
      if (data.done) ok(out); };
    w.onerror = e => ko(Erreur('Le moteur n’a pas démarré. ' + (e.message || '')));
    w.postMessage({ type: 'resume', model: APPAREIL_MODELE, system: SYSTEME, prompts });
  });
  const demande = async (mode, prompts, signal) => mode === 'local' ? R.surAppareil(prompts) : mode === 'groq' ? (async () => { const out = [];   // un par un : la limite gratuite est par minute
      for (let k = 0; k < prompts.length; k++) { if (R.enCours && prompts.length > 1) { R.enCours.etape0 = R.enCours.etape = `Texte long : morceau ${k + 1} sur ${prompts.length}…`; R.maj(); }
        out.push(await enLigne(mode, prompts[k], signal)); } return out; })()
    : Promise.all(prompts.map(p => enLigne(mode, p, signal)));

  R.fait = async (rec, mode, signal) => {
    const { texte, j, nom } = R.tours(rec), mots = R.cible(rec, mode), tete = consigne(rec, j, nom, mode === "local" ? 120 : mode === "groq" ? 200 : Math.max(150, Math.round(mots / 2)), mode === "groq");
    if (!texte.trim()) throw Erreur('Le texte est vide : rien à résumer.');
    const bouts = morceaux(texte, LIMITE[mode]);
    let rep;
    if (bouts.length === 1) rep = R.lit((await demande(mode, [`${consigne(rec, j, nom, mots, mode === "groq", R.motsTexte(rec) < R.COURT)}\n\nTranscription :\n${texte}`], signal))[0]);
    else {
      if (R.enCours) { R.enCours.etape = `Texte long : résumé en ${bouts.length} morceaux, puis synthèse…`; R.maj(); }
      const parts = (await demande(mode, bouts.map((b, k) => `${tete}\n\nCeci est le morceau ${k + 1} sur ${bouts.length} de la transcription :\n${b}`), signal)).map(R.lit);
      const cand = parts.flatMap(p => R.verifie(rec, p.citations));
      if (R.enCours) { R.enCours.etape0 = R.enCours.etape = 'Synthèse des morceaux…'; R.maj(); }
      rep = R.lit((await demande(mode, [`${SYNTHESE(mots)}\n\nRésumés partiels :\n${parts.map((p, k) => `${k + 1}. ${p.resume.replace(/\n+/g, ' ')}`).join('\n')}\n\nCitations candidates :\n${R.lignes(cand) || '(aucune)'}`], signal))[0]);
      if (!rep.citations.length) rep.citations = cand;
      rep.noms = parts.flatMap(p => p.noms || []);
    }
    if (!rep.sections.length) throw Erreur('La réponse ne contenait pas de résumé. Réessayez, ou choisissez un autre mode.');
    const model = mode === 'groq' ? GROQ_MODELE : mode === 'claude' ? CLAUDE_MODELE : APPAREIL_MODELE.split('/').pop(), at = Date.now();
    rec.ai = { ...(rec.ai || {}), resume: { text: rep.resume, sections: rep.sections, model, at }, citations: { text: R.lignes(R.verifie(rec, rep.citations)), model, at } };
    if (mode === "groq") { const v = R.noms(rec, rep.noms); if (Object.keys(v).length) rec.ai.noms = { v, model, at }; else delete rec.ai.noms; }
    return rec;
  };

  // ---------- Les gestes ----------
  // P16 : « Transcrire et résumer » et « Obtenir un nouveau résumé » lancent le résumé avec le mode choisi (rien d’autre ne change).
  R.lance = (rec, mode) => { R.mode = mode; return lance(rec); };
  const lance = async rec => {
    const mode = R.mode, ctl = new AbortController();
    R.erreur = ''; R.enCours = { id: rec.id, mode, etape: mode === 'local' ? 'Préparation du modèle…' : 'Résumé en cours…', arret: () => ctl.abort() };
    draw();
    try { await R.fait(rec, mode, ctl.signal); await Base.save(rec); R.ouvert = null; R.mode = null; R.plie.delete(rec.id); }
    catch (e) { if (e && e.name !== 'AbortError') R.erreur = e.clair ? e.message : 'Le résumé a échoué : ' + (e && e.message); }
    R.enCours = null; draw();
  };
  { const avant = Reel.action;
    Reel.action = (a, el, i) => {
      if (!/^res[A-Z]/.test(a)) return avant(a, el, i);
      const rec = current(); if (!rec) return true;
      if (a === 'resOuvre') { if (R.enCours) return true; R.ouvert = R.ouvert === rec.id ? null : rec.id; R.mode = null; R.erreur = ''; S.options = false; draw(); return true; }
      if (a === 'resMode') { if (R.enCours) return true; R.mode = el.dataset.v; R.erreur = ''; draw(); return true; }
      if (a === 'resRetour') { if (R.enCours) return true; R.ouvert = null; R.mode = null; R.erreur = ''; draw(); return true; }
      if (a === 'resCle') { Object.assign(Reel, { keyOpen: el.dataset.svc, keyTab: 'steps', keyAsk: null, keyDraft: '' }); R.ouvert = null; Object.assign(S, { sheet: null, screen: 'settings' }); draw(); return true; }
      if (a === 'resValide') { if (!R.enCours && R.mode) lance(rec); return true; }
      if (a === 'resStop') { if (R.enCours && R.enCours.arret) R.enCours.arret(); return true; }
      if (a === 'resTout') { if (R.tout.has(rec.id)) R.tout.delete(rec.id); else R.tout.add(rec.id); draw(); return true; }
      if (a === 'resPlie') { if (R.plie.has(rec.id)) R.plie.delete(rec.id); else R.plie.add(rec.id); draw(); return true; }
      return true;
    };
  }

  // ---------- Ce qui est posé sur la page du texte ----------
  const phrases = t => (String(t).match(/[^.!?…]+[.!?…]+[»”"]?|[^.!?…]+$/g) || [t]).map(s => s.trim()).filter(Boolean);
  // Replié par défaut sur les premières lignes (l'écran de l'iPhone) ; « Lire tout le résumé » montre tout (11 déc. 2026, soir : plus de citations fortes ici).
  R.cadre = rec => { const r = rec.ai && rec.ai.resume; if (!r || !r.text) return '';
    const plie = R.plie.has(rec.id), secs = R.sections(r), long = r.text.length > 450 || secs.length > 1, tout = !long || R.tout.has(rec.id);
    const corps = secs.map(x => `${x.titre ? `<p class="restitsec">${esc(x.titre)}</p>` : ''}${x.paragraphes.map(p => `<p class="respar">${esc(p)}</p>`).join('')}`).join('');
    return `<div class="rescadre"><button class="restete" data-act="resPlie" aria-expanded="${!plie}"><span aria-hidden="true">${plie ? '▸' : '▾'}</span> Résumé</button>${plie ? '' : tout ? `<div class="rescorps">${corps}</div>${long ? '<button class="reslire" data-act="resTout">Réduire le résumé</button>' : ''}` : `<div class="rescorps court">${corps}</div><button class="reslire" data-act="resTout">Lire tout le résumé</button>`}</div>`; };
  R.panneau = rec => {
    const E = R.enCours && R.enCours.id === rec.id ? R.enCours : null;
    if (E) return `<div class="respanel" role="group" aria-label="Résumé"><div class="card resattente" role="status"><b>${E.mode === 'local' ? 'Résumé sur cet appareil…' : `Résumé via ${ONLINE[E.mode].name}…`}</b><p class="small mut" id="res-etape">${esc(E.etape || '')}</p><p class="small mut">${E.mode === 'local' ? 'Gardez la page ouverte. La première fois, le modèle (environ 1 Go) se télécharge.' : E.mode === 'groq' ? 'Quelques secondes ; pour une longue interview, plusieurs minutes (Groq gratuit limite la quantité de texte par minute).' : 'Quelques secondes à une minute.'}</p><button class="btn soft" data-act="resStop">Arrêter</button></div></div>`;
    const err = R.erreur ? `<p class="small reserr" role="alert">${esc(R.erreur)}</p>` : '';
    return `<div class="respanel" role="group" aria-label="Choisissez le mode de résumé"><div class="card"><p class="restitre">Choisissez le mode de résumé</p>${err}${MODES.map(([v, t, d]) => {
      const sans = v !== 'local' && !keyOf(v);
      return `<button class="row choixrow" data-act="resMode" data-v="${v}" aria-pressed="${R.mode === v}"><span style="text-align:left"><b>${t}</b><span class="dit">${d}</span>${sans ? `<span class="dit" style="color:var(--warn)">🔑 Ajoutez d’abord votre clé ${ONLINE[v].name} dans les Réglages.</span>` : ''}</span><span class="coche">${R.mode === v ? '✓' : ''}</span></button>`; }).join('')}</div>${R.mode ? (R.mode !== 'local' && !keyOf(R.mode) ? `<button class="btn" data-act="resCle" data-svc="${R.mode}">Ajouter ma clé ${ONLINE[R.mode].name}</button>` : '<button class="btn" data-act="resValide">Valider le résumé</button>') : ''}</div>`;
  };
  R.maj = () => { const e = document.getElementById('res-etape'); if (e && R.enCours) e.textContent = R.enCours.etape || ''; };
  R.pose = () => {
    const read = document.getElementById('read'), rec = current();
    if (!read || !rec || !rec.segs || !rec.segs.length || S.screen !== 'text' && pageDroite() !== 'text') { if (!R.enCours) { R.ouvert = null; R.mode = null; } return; }
    if (R.ouvert && R.ouvert !== rec.id && !R.enCours) { R.ouvert = null; R.mode = null; R.erreur = ''; }
    const zone = read.closest('.screen') || document, outils = zone.querySelector('.outils');
    if (!outils) return;
    const deja = !!(rec.ai && rec.ai.resume && rec.ai.resume.text);
    outils.insertAdjacentHTML('beforeend', `<button class="resbtn" data-act="resOuvre" aria-expanded="${R.ouvert === rec.id}">${deja ? 'Refaire le résumé' : 'Résumer'}</button>`);
    // La ligne des chapitres (▲ ▼, nom coupé par « … ») s'arrête avant le premier bouton de droite, « Résumer » compris.
    const ch = zone.querySelector('.chnav'), b0 = outils.querySelector('button');
    if (ch && b0 && ch.parentElement) { const pr = ch.parentElement.getBoundingClientRect(), z = pr.width / Math.max(1, ch.parentElement.offsetWidth); ch.style.right = Math.ceil((pr.right - b0.getBoundingClientRect().left) / z + 6) + 'px'; }
    // Sous la ligne « Modifier » (le premier .chap du texte, 44 px, porte cette ligne), avant « Journaliste : … » et le texte.
    if (deja) { const l = read.querySelector('.chap'), pa = l && l.parentElement; if (l && l === pa.firstElementChild && (pa === read || pa === read.firstElementChild)) l.insertAdjacentHTML('afterend', R.cadre(rec)); else read.insertAdjacentHTML('afterbegin', R.cadre(rec).replace('class="rescadre"', 'class="rescadre seul"')); }
    const ancre = zone.querySelector('.pied .menuancre');
    if (ancre && (R.ouvert === rec.id || (R.enCours && R.enCours.id === rec.id))) {
      ancre.insertAdjacentHTML('afterbegin', R.panneau(rec));
      if (R.mode && !R.enCours) { const o = ancre.querySelector('.btn.options'); if (o) { o.hidden = true; o.style.display = 'none'; o.insertAdjacentHTML('afterend', '<button class="btn soft" data-act="resRetour">Revenir en arrière</button>'); } }
    }
  };
  { const avant = draw; draw = (...a) => { avant(...a); try { R.pose(); } catch (e) { console.error(e); } }; }
  document.head.insertAdjacentHTML('beforeend', `<style>
.outils button.resbtn,.outils button.resbtn:last-child{height:44px;min-width:44px;padding:0 12px;margin-left:4px;isolation:isolate;background:none;color:var(--acc);font-weight:600}.outils button.resbtn::after{content:"";position:absolute;inset:6px 0;z-index:-1;border-radius:999px;background:var(--soft)}
.outils button.on:not(:last-child),.outils button.on:not(:last-child):last-of-type{padding:0 7px;margin-right:0}
#read .chap{margin-right:var(--resplace,0px)}
.respanel{position:absolute;left:0;right:0;bottom:calc(100% + 8px);z-index:30;display:flex;flex-direction:column;gap:8px}
.respanel .card{margin:0;box-shadow:0 8px 30px #0000003d,0 0 0 1px var(--line);max-height:min(60vh,430px);overflow:auto}
.respanel .restitre{margin:0;padding:12px 14px 10px;font-weight:700;border-bottom:1px solid var(--line)}
.respanel .btn{width:100%;margin:0!important}
.respanel .reserr{margin:0;padding:10px 14px;color:var(--rec);border-bottom:1px solid var(--line)}
.resattente{padding:14px}.resattente p{margin:6px 0 12px}
.rescadre.seul{margin-top:48px}.rescadre{margin:2px 0 14px;padding:10px 14px 12px;border:1px solid var(--line);border-radius:14px;background:var(--card,#fff)}
.dark .rescadre{background:var(--carte,#2a2833)}
.restete{display:flex;gap:6px;align-items:center;font-weight:700;font-size:16px;color:inherit;padding:2px 0;min-height:32px}.restete span{color:var(--acc);font-size:12px}
.restitsec{margin:10px 0 2px;font-weight:700;font-size:15px}.respar{margin:4px 0;line-height:1.5}.rescorps.court{max-height:7.5em;overflow:hidden;-webkit-mask-image:linear-gradient(#000 60%,transparent);mask-image:linear-gradient(#000 60%,transparent)}
.reslire{margin-top:6px;min-height:36px;color:var(--acc);font-weight:600;font-size:14px;padding:0}
.rescit-t{margin:10px 0 4px;color:var(--acc);font-weight:700;font-size:14px}.rescit{margin:4px 0;font-size:14px;line-height:1.4}.rescit i{font-style:italic}
</style>`);
}
