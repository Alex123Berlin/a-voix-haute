// 10 déc. 2026 (demande, maquette validée : maquettes/options-resumer.html, parcours 3) : « Résumer » une interview transcrite.
// Bouton à droite de « ✎ Modifier » ; panneau en bas, juste au-dessus de [Options] [✓], avec trois modes : Groq (clé de la
// transcription), sur cet appareil (petit modèle Qwen 2.5 dans moteur/ia.worker.js, tâche « resume ») ou Claude (clé saisie dans
// Réglages). Résultat : rec.ai.resume = { text, model, at } et rec.ai.citations = { text, model, at } (une citation par ligne,
// « « texte » — Nom »), affiché en haut du texte dans un cadre repliable et repris dans le Word (Fichiers.docx, 7e argument).
// Tout est posé APRÈS le dessin de la page (draw est enveloppé) : ecrans.js et prototype.html n'ont que de petits branchements.
{
  // 11 déc. 2026 (maquette P16 validée) : plus de clé Claude, ni de « Via Claude » dans les choix du résumé.
  // 12 déc. 2026 (demande) : Claude revient comme OPTION du résumé (pas en secours), avec sa clé dans les Réglages. Claude ne transcrit pas
  // le son (l'API Claude ne lit pas l'audio) : seulement le résumé, en UNE demande avec toute la transcription (comme sur claude.ai).
  const GROQ = 'https://api.groq.com/openai/v1/chat/completions', GROQ_MODELE = 'openai/gpt-oss-120b';   // comme Capito (capito/index.html)
  const CLAUDE_MODELE = 'claude-opus-5-5';   // tarif lu le 12 déc. 2026 : 4 $ / 20 $ par million de jetons ; mesuré le 13 déc. : 90 min ≈ 60 000 + 14 000 jetons ≈ 0,53 $, 2 h ≈ 0,56 $
  ONLINE.claude = { name: 'Claude', store: 'a-voix-haute.claude', url: 'https://api.anthropic.com/v1/messages', max: 0,
    hint: 'sk-ant-…', faut: 'Il faut d’abord une clé Claude (compte Anthropic avec du crédit).',
    info: `Sert seulement au résumé : Claude ne transcrit pas le son. La meilleure qualité : il lit toute l’interview d’un coup. Payant : environ 50 centimes (de dollar) pour une interview de 90 min, environ 20 pour 30 min, prélevés sur votre crédit Anthropic.<br><br><b>Ce que Claude reçoit.</b> Le texte de l’interview et les noms des voix, pas le son.<br><br><b>Vos données.</b> Service tiers aux États-Unis (Anthropic). Il n’entraîne pas d’IA avec le texte envoyé par une clé.`,
    steps: ['Ouvrez <a class="textlink" href="https://console.anthropic.com" target="_blank" rel="noopener">console.anthropic.com</a> et créez un compte (il est distinct de l’abonnement claude.ai).', 'Dans « Billing », ajoutez un peu de crédit (5 $ suffisent pour une quinzaine de longues interviews).', `Dans « API Keys », ${touchez} « Create Key ». Copiez la clé : elle commence par « sk-ant- » et n’est montrée qu’une fois.`, `Collez-la ci-dessous, puis ${touchez} « Enregistrer la clé » : l’appli la vérifie aussitôt.`],
    auth: key => ({ 'x-api-key': key, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' }), check: 'https://api.anthropic.com/v1/models' };
  // Le modèle de l'ancien écran « Analyse » (supprimé le 9 déc. 2026, commit ce7623f) : Qwen 2.5 Instruct, version allégée q8.
  const APPAREIL_MODELE = PHONE ? 'onnx-community/Qwen2.5-0.5B-Instruct' : 'onnx-community/Qwen2.5-1.5B-Instruct';
  // Au-delà, le texte est résumé par morceaux, puis une synthèse est faite.
  // Groq gratuit (10 déc. 2026, console.groq.com/docs/rate-limits) : gpt-oss-120b limité à 8 000 jetons par minute, réponse comprise.
  // D’où des morceaux de 12 000 caractères (environ 3 500 jetons), envoyés un par un, avec une pause quand Groq le demande (code 429).
  const LIMITE = { groq: 13500, claude: 300000, local: 6000 };   // 12 déc. 2026 : groq 13 500 (taille des morceaux de R.faitLong)
  const MODES = [['groq', 'Via Groq (service tiers)', '🆓 Gratuit, avec une clé Groq. Bonne qualité, mais une longue interview est lue par morceaux : moins fin que Claude pour savoir qui dit quoi et pour les noms propres. Environ 10 à 15 minutes pour 90 min. Le texte est envoyé aux États-Unis.'],
    ['claude', 'Via Claude (payant)', '✨ La meilleure qualité : toute l’interview lue d’un coup. Environ 50 centimes de dollar et 2 minutes pour 90 min. Le texte est envoyé aux États-Unis (Anthropic).'],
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
  const SYSTEME = 'Tu aides un journaliste. Tu réponds en français, uniquement à partir de la transcription ou des notes fournies. Tu n’inventes rien.';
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
${noms ? PIEGES + '\n' : ''}Écris en français :
1. ${court ? `un résumé très court de 2 ou 3 phrases (environ ${mots} mots), factuel, sans rien inventer, en un seul paragraphe, sans sections : une seule section, avec un titre vide ("titre": "")` : `un résumé d’environ ${mots} mots, factuel, sans rien inventer, organisé en sections par thèmes (une même histoire dans une seule section) : chacune a un titre court et un ou plusieurs paragraphes rédigés (pas de listes à puces)`}, nettement plus court que la transcription ;
2. les 3 citations les plus fortes des personnes interviewées (pas les questions du journaliste), recopiées MOT POUR MOT depuis la transcription, sans rien changer, avec le nom de la personne.${noms ? NOMS : ""}
${FORME}`;
  };
  const SYNTHESE = mots => `Voici les résumés partiels, dans l’ordre, des morceaux successifs d’une même interview, suivis de citations candidates. Écris le résumé d’ensemble, d’environ ${mots} mots, organisé en sections (un titre court et un ou plusieurs paragraphes rédigés chacune), et choisis les 3 citations les plus fortes parmi les candidates, sans changer un mot. ${FORME}`;
  // Version texte simple (rec.ai.resume.text, compatible avec l'ancien format) : « ## Titre » puis les paragraphes ; relue par R.sections.
  R.texte = sections => sections.map(x => [x.titre ? '## ' + x.titre : '', ...x.paragraphes].filter(Boolean).join('\n\n')).join('\n\n');
  // 13 déc. 2026 (demande : « Je veux pas cette partie à vérifier ») : la section « À vérifier » n'est plus montrée ni exportée,
  // y compris dans les résumés déjà faits (filtrée à la lecture, et retirée à l'enregistrement d'un nouveau résumé).
  R.sansAV = secs => (secs || []).filter(s => !(s && /^À vérifier$/i.test(String(s.titre || '').trim())));
  R.sections = r => { if (!r) return []; if (Array.isArray(r.sections) && r.sections.length) return R.sansAV(r.sections);
    const out = []; for (const b of String(r.text || '').split(/\n\s*\n|\n(?=## )/).map(x => x.trim()).filter(Boolean)) {
      const m = b.match(/^##\s*(.*?)(?:\n([^]*))?$/); if (m) out.push({ titre: m[1].trim(), paragraphes: m[2] ? [m[2].trim()] : [] });
      else if (out.length) out[out.length - 1].paragraphes.push(b); else out.push({ titre: '', paragraphes: [b] }); }
    return R.sansAV(out); };
  const morceaux = (texte, max) => { const out = []; let cur = '';
    for (const l of texte.split('\n')) { for (let i = 0; i < l.length || (i === 0 && !l.length); i += max) { const p = l.slice(i, i + max); if (cur && cur.length + p.length + 1 > max) { out.push(cur); cur = ''; } cur += (cur ? '\n' : '') + p; if (!l.length) break; } }
    if (cur) out.push(cur); return out; };

  // ---------- Pièges de l'oral (consignes « Via Claude » et texte court via Groq) ----------
  // 13 déc. 2026 : le résumé LONG via Groq a sa propre chaîne, dans moteur/resume-long.js (voir plus bas, R.faitLong).
  const PIEGES = `Attention, c’est la transcription AUTOMATIQUE d’une conversation orale :
- hésitations, répétitions, phrases coupées, apartés sans rapport (commande, téléphone, réglage du micro) : ignore ce qui n’apporte rien au sujet ;
- les noms propres sont souvent mal écrits, ou écrits de plusieurs façons : garde la forme la plus plausible et signale le doute ; un même lieu ou une même chose peut apparaître sous deux noms à cause d’une faute de transcription : c’est la même chose ;
- le nom affiché devant une réplique peut être FAUX : déduis qui parle d’après le contenu. Le journaliste pose les questions et REFORMULE souvent les réponses, parfois à la première personne (« Donc, j’ouvre la boutique… ») : ces reformulations ne sont pas des faits nouveaux, et les faits racontés appartiennent à la personne interviewée, jamais au journaliste. Si quelqu’un appelle le journaliste par son prénom, ce prénom est celui du journaliste.`;
  const contexte = (rec, j, nom) => { const voix = [...new Set((rec.segs || []).filter(g => !g.hors).map(g => g.s))].filter(s => s !== j).map(nom), m = rec.meta || [];
    const titre = m[1] && !/^À préciser/i.test(m[1]) ? ` Titre donné à l’interview : « ${m[1]} ».` : '';
    return `Interview${j !== null ? ` menée par ${nom(j)} (journaliste)` : ''}. Personne(s) interviewée(s) : ${voix.join(', ') || 'inconnue(s)'}.${titre}`; };
  const objet = t => { t = String(t || '').trim().replace(/^```(?:json)?\s*|\s*```$/g, ''); const a = t.indexOf('{'), b = t.lastIndexOf('}'); try { return JSON.parse(a >= 0 ? t.slice(a, b + 1) : t); } catch (e) { return null; } };
  const liste = (x, f = v => String(v || '').trim()) => (Array.isArray(x) ? x : []).map(f).filter(Boolean);


  // ---------- Résumé via Claude : toute la transcription en une demande (12 déc. 2026) ----------
  const promptClaude = (rec, j, nom, mots, texte, court) => `${contexte(rec, j, nom)}
Voici la transcription complète. Écris en français le résumé qu’un excellent secrétaire de rédaction remettrait au journaliste pour écrire son article.
${PIEGES}
${court ? `Le texte est très court : 2 ou 3 phrases (environ ${mots} mots), une seule section au titre vide, pas de chapeau ni de points à vérifier.` : `- environ ${mots} mots, organisé par THÈMES (une même histoire racontée en plusieurs fois va dans une seule section), ordre logique, 5 à 9 sections aux titres courts et précis ;
- des paragraphes rédigés, clairs et vivants ; une liste seulement pour une énumération d’objets ou de pièces ;
- garde les noms, dates, chiffres, lieux, anecdotes et opinions ; rien d’inventé, aucune généralité ; un doute se dit brièvement entre parenthèses ;
- si la personne interviewée dit ce qu’elle veut ou ne veut pas voir publié, fais-en une section à part ;
- "chapeau" : 2 ou 3 phrases : qui est interviewé, par qui, et le média, le sujet, le lieu et les conditions s’ils sont dits ;
- "a_verifier" : jusqu’à 10 points courts, seulement s’il y en a : orthographes douteuses, dates ou chiffres contradictoires, mots sans doute mal transcrits.`}
"citations" : les 3 citations les plus fortes des personnes interviewées, recopiées MOT POUR MOT depuis la transcription, avec le nom de la personne.${NOMS.replace('\n3. si', '\nNoms : si')}
Réponds uniquement en JSON, sans texte autour : {"chapeau": "…", "sections": [{"titre": "…", "paragraphes": ["…"]}], "a_verifier": ["…"], "citations": [{"texte": "…", "qui": "…"}], "noms": []}

Transcription :
${texte}`;
  R.litClaude = t => { const d = objet(t);
    // 13 déc. 2026 (relecture Fable) : une réponse en JSON abîmé n'est plus relue comme du texte simple (elle donnait « chapeau:…,sections:[titre:… »).
    if (!d) { if (/^\s*(```(json)?\s*)?\{|"sections"\s*:/.test(String(t || ''))) throw Erreur('La réponse de Claude était illisible. Votre transcription est gardée : touchez « Réessayer ».');
      const r = R.lit(t); if (r.sections.length) return r; throw Erreur('La réponse de Claude était illisible. Réessayez.'); }
    const str = v => typeof v === 'string' ? v.trim() : '';
    const sections = (Array.isArray(d.sections) ? d.sections : []).map(x => ({ titre: str(x && x.titre), paragraphes: liste(Array.isArray(x && x.paragraphes) ? x.paragraphes : [x && x.paragraphes], str) })).filter(x => x.paragraphes.length);
    const out = [...(str(d.chapeau) ? [{ titre: '', paragraphes: [str(d.chapeau)] }] : []), ...sections];
    const av = liste(d.a_verifier, str); if (av.length && sections.length) out.push({ titre: 'À vérifier', paragraphes: av.map(x => '– ' + x.replace(/^[-–•]\s*/, '')) });
    return { sections: out, resume: R.texte(out), citations: liste(d.citations, c => c && (typeof c === 'string' ? { texte: c } : { texte: str(c.texte), qui: str(c.qui) })), noms: Array.isArray(d.noms) ? d.noms : [] }; };

  // ---------- Résumé long via Groq : moteur/resume-long.js (13 déc. 2026) ----------
  // Avant (12 déc.) : notes par morceau, plan, rédaction ; essai réel : la journaliste devenue fondatrice, des faits déformés
  // (docs/resume-reference-2026-12-12/comparaison.md). Maintenant (plan de Fable, réglé sur de vrais appels Groq le 13 déc.) : une chaîne
  // de preuves (faits reliés à leur réplique, contrôlés par un second modèle, plan par sujets, rédaction qui cite ses faits, relecture,
  // « À vérifier » écrit par le logiciel). Elle est dans moteur/resume-long.js, SANS affichage, pour que l'essai réel en Node
  // (outils/banc/essai-groq-node.js) tourne avec exactement le même code. Ici : l'appel à Groq avec la clé de l'utilisateur, l'attente
  // affichée, et la reprise après un échec : les étapes déjà faites sont gardées dans rec.ai.chantier et ne sont pas redemandées
  // quand on touche « Réessayer » (rien ne repart sans clic). Le chantier est effacé quand le résumé est fini.
  const montre = () => { const E = R.enCours; if (!E || !E.fin) return;
    // 12 déc. 2026, soir (choix de l'utilisateur parmi 3 : « un seul chiffre ») : pas de morceaux ni d'étapes à l'écran, seulement
    // « Le résumé se prépare… 35 %. Encore environ 9 minutes. » ; la barre suit le même pourcentage (E.pct, lu aussi par p16.js).
    const reste = E.fin - Date.now(), fait = Date.now() - E.t0, s = Math.round(reste / 1000);
    E.pct = Math.max(E.pct || 1, Math.min(99, Math.round(100 * fait / Math.max(1, fait + Math.max(0, reste)))));
    const t = s < -20 ? 'Plus long que prévu, ça continue…' : s <= 15 ? 'Presque fini…' : s < 90 ? `Encore environ ${Math.max(30, Math.round(s / 15) * 15)} secondes.` : `Encore environ ${Math.round(s / 60)} minutes.`;
    E.etape = `Le résumé se prépare… ${E.pct} %. ${t}`;
    R.maj(); const b = document.querySelector('.p16etat .bar i'); if (b) b.style.width = E.pct + '%'; };
  // Le contrat de ResumeLong : appel({ modele, systeme, texte, schema, nom, max, effort, temperature }) → { texte, coupe, usage }.
  const appelGroq = signal => q => enLigne('groq', q.texte, signal, 0, { ...q, detail: true });
  R.faitLong = async (rec, signal) => {
    // 13 déc. 2026 (vrai essai : « La journaliste possède environ douze maisons », voix inversées sur un long passage) : Groq lit les voix
    // corrigées d'après le sens (moteur/voix-sens.js : corrections validées + passages proposés, jugés sûrs), sur une COPIE ;
    // la transcription de l'utilisateur et l'écran ne changent pas. Les étiquettes sont alors dites fiables à Groq (ResumeLong, o.verifiees).
    const j0 = R.tours(rec).j, vs = window.VoixSens && Number.isInteger(j0) ? (() => { try { return VoixSens.pourResume(rec.segs, j0); } catch (e) { return null; } })() : null;
    const { tours, j, nom } = R.tours(vs ? { ...rec, segs: vs.segs, journaliste: j0 } : rec), m = rec.meta || [], E = R.enCours || {};
    Object.assign(E, { t0: Date.now(), fin: Date.now() + 12 * 60000 });
    E.pct = 0; const minuteur = setInterval(montre, 1000); montre();   // le pourcentage ne recule jamais (relecture Fable) : il part de 0 à chaque résumé
    const enBase = () => typeof DATA !== 'undefined' && DATA.some(d => d && d.rec === rec);
    try {
      const r = await ResumeLong.fait({ tours, j, nom, verifiees: !!(vs && vs.verifiee), titre: m[1] && !/^À préciser/i.test(m[1]) ? m[1] : '', mots: R.cible(rec, 'groq'), appel: appelGroq(signal), signal,
        suivi: ({ reste }) => { E.fin = Date.now() + 1000 * reste; },
        chantier: rec.ai && rec.ai.chantier,
        sauve: ch => { rec.ai = { ...(rec.ai || {}), chantier: ch }; return enBase() ? Base.save(rec).catch(() => {}) : null; } });
      if (rec.ai) delete rec.ai.chantier;
      // 13 déc. 2026 (lot « Corriger qui parle d'après le sens ») : les répliques dont la voix est fausse d'après le sens, déjà jugées
      // pendant la lecture, sont gardées pour être PROPOSÉES dans la transcription (moteur/voix-sens.js) ; rien n'est changé ici.
      try { if (window.VoixSens) { const v = VoixSens.duResume(r, tours); rec.ai = { ...(rec.ai || {}) }; if (v.length) rec.ai.voixSens = v; else delete rec.ai.voixSens; } } catch (e) { /* sans propositions */ }
      return r;
    } finally { clearInterval(minuteur); }
  };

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
  R.DELAI_CLAUDE = 420000;   // 7 min : Claude lit et écrit tout en une demande (relecture comprise)
  // 13 déc. 2026 (contrôle de production : interview de 2 h) : l'attente estimée pour 2 h (≈ 7 min 30) dépassait déjà ces 7 min, et la
  // réponse (réflexion comprise) était plafonnée à 16 000 jetons. Maintenant Claude répond « en flux » (stream) : les morceaux arrivent
  // pendant qu'il travaille, la connexion ne reste pas muette. Les 7 min ne comptent plus que tant que RIEN n'est arrivé ; ensuite, un
  // plafond total qui suit la longueur du texte (3 fois l'attente estimée, 20 min au moins), et une réponse jusqu'à 64 000 jetons.
  R.MAX_CLAUDE = 64000;
  R.totalClaude = car => Math.max(1200000, 3 * Math.round((210 + 1.5 * car / 1000) * 1000));
  // Lit la réponse en flux de Claude (événements « message_start », « content_block_delta », « message_delta »…) et rend la même forme
  // qu'une réponse en une fois : { content: [{ type: 'text', text }], stop_reason, usage }. vu() est appelé à chaque morceau reçu.
  R.litFlux = async (r, vu) => {
    const lect = r.body.getReader(), dec = new TextDecoder(), textes = [], usage = {}; let reste = '', stop = null, erreur = null;
    const evenement = bloc => { const data = bloc.split('\n').filter(l => l.startsWith('data:')).map(l => l.slice(5).trimStart()).join('\n'); if (!data) return;
      let e; try { e = JSON.parse(data); } catch (x) { return; }
      if (e.type === 'message_start' && e.message) Object.assign(usage, e.message.usage || {});
      else if (e.type === 'content_block_start' && e.content_block && e.content_block.type === 'text') textes[e.index] = (textes[e.index] || '') + (e.content_block.text || '');
      else if (e.type === 'content_block_delta' && e.delta && e.delta.type === 'text_delta') textes[e.index] = (textes[e.index] || '') + e.delta.text;
      else if (e.type === 'message_delta') { if (e.delta && e.delta.stop_reason) stop = e.delta.stop_reason; Object.assign(usage, e.usage || {}); }
      else if (e.type === 'error') erreur = e.error || { type: 'error' }; };
    for (;;) { const { done, value } = await lect.read(); if (done) break; vu();
      reste += dec.decode(value, { stream: true }).replace(/\r\n/g, '\n'); let k;
      while ((k = reste.indexOf('\n\n')) >= 0) { evenement(reste.slice(0, k)); reste = reste.slice(k + 2); } }
    if (reste.trim()) evenement(reste);
    return { content: textes.filter(t => t !== undefined).map(text => ({ type: 'text', text })), stop_reason: stop, usage, erreur }; };
  const enMots = ms => { const s = Math.round(ms / 1000), m = Math.floor(s / 60); return m ? `${m} min${s % 60 ? ' ' + String(s % 60).padStart(2, '0') : ''}` : `${s} s`; };
  // opt (12 déc. 2026, résumé long) : { max, effort } = réponse maximale (jetons) et effort de réflexion de Groq pour cette demande.
  // 13 déc. 2026 (moteur/resume-long.js) : aussi { modele, systeme, schema, nom, temperature } ; detail : rend { texte, coupe, usage }.
  // Les erreurs portent status, et modele (403 : modèle bloqué dans le projet Groq) ou quota (quota du jour) : la chaîne longue s'en sert
  // pour passer une étape d'appoint sur le modèle principal, en le disant dans « À vérifier ».
  async function enLigne(svc, prompt, signal, essai = 0, opt = null) {
    const key = keyOf(svc), n = ONLINE[svc].name;
    if (!key) throw Erreur(`Il faut une clé ${n} : ajoutez-la dans les Réglages (« Clés des services en ligne »).`, true);
    if (navigator.onLine === false) throw horsLigne();
    let r, corps = '', tropLong = false, delai = svc === 'claude' ? R.DELAI_CLAUDE : R.DELAI, minuteur = null, flux = null;
    const ctl = new AbortController(), suit = () => ctl.abort(), arme = ms => { clearTimeout(minuteur); minuteur = setTimeout(() => { tropLong = true; delai = ms; ctl.abort(); }, ms); };
    arme(delai);
    // Claude : dès le premier morceau reçu, le délai « rien reçu » laisse place au plafond total (R.totalClaude).
    let premier = true; const vu = () => { if (premier) { premier = false; arme(R.totalClaude(prompt.length)); } };
    if (signal) { if (signal.aborted) ctl.abort(); else signal.addEventListener('abort', suit, { once: true }); }
    try {
      r = svc === 'groq'
        ? await fetch(GROQ, { method: 'POST', signal: ctl.signal, headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ model: opt && opt.modele || GROQ_MODELE, temperature: opt && opt.temperature !== undefined ? opt.temperature : 0.3, max_completion_tokens: opt && opt.max || Math.max(1200, Math.min(4500, 7600 - Math.ceil((SYSTEME.length + prompt.length) / 3))), reasoning_effort: opt && opt.effort || 'low', include_reasoning: false,
            ...(opt && opt.schema ? { response_format: { type: 'json_schema', json_schema: { name: opt.nom || 'reponse', strict: true, schema: opt.schema } } } : {}),
            messages: [{ role: 'system', content: opt && opt.systeme || SYSTEME }, { role: 'user', content: prompt }] }) })
        // 12 déc. 2026 : Claude Opus 5.5, réflexion adaptative (par défaut), effort « high » (qualité d'abord) ;
        // « fallbacks » : si Claude refuse par prudence, Anthropic repasse la demande à un autre modèle (en-tête bêta).
        // 13 déc. 2026 : réponse en flux (stream), jusqu'à R.MAX_CLAUDE jetons (voir plus haut).
        : await fetch(ONLINE.claude.url, { method: 'POST', signal: ctl.signal, headers: { ...ONLINE.claude.auth(key), 'anthropic-beta': 'server-side-fallback-2026-07-01', 'content-type': 'application/json' },
          body: JSON.stringify({ model: CLAUDE_MODELE, max_tokens: R.MAX_CLAUDE, stream: true, output_config: { effort: 'high' }, fallbacks: 'default', system: SYSTEME, messages: [{ role: 'user', content: prompt }] }) });
      if (svc === 'claude' && r.ok && /event-stream/i.test(r.headers.get('content-type') || '')) { vu(); flux = await R.litFlux(r, vu); corps = JSON.stringify(flux); }
      else corps = await r.text();
    } catch (e) {
      if (tropLong && !(signal && signal.aborted)) throw Erreur(premier ? `${n} ne répond pas : rien reçu en ${enMots(delai)}. Votre transcription est prête et gardée. Vérifiez la connexion, puis touchez « Réessayer ».`
        : `${n} n’a pas fini en ${enMots(delai)}. Votre transcription est prête et gardée. Touchez « Réessayer », ou choisissez « Via Groq ».`);
      if (e && e.name === 'AbortError') throw e; throw horsLigne(); }
    finally { clearTimeout(minuteur); if (signal) signal.removeEventListener('abort', suit); }
    let d = null; try { d = JSON.parse(corps); } catch (e) { /* réponse illisible */ }
    if (r.ok && d && svc === 'claude' && d.stop_reason === 'refusal') throw Erreur('Claude a refusé de résumer ce texte. Essayez « Via Groq ».');
    // 13 déc. 2026 (contrôle de production) : une réponse coupée (plafond de jetons atteint) ou une erreur arrivée en plein flux n'est
    // jamais présentée comme un résumé fini (avant : un simple chapeau, accepté en silence).
    if (r.ok && d && svc === 'claude' && d.erreur) throw Erreur(`Claude s’est interrompu en cours de route (${d.erreur.type || 'erreur'}). Votre transcription est gardée : touchez « Réessayer » dans un moment.`);
    // 13 déc. 2026 (relecture Fable) : un flux fermé avant la fin (sans « end_turn ») n'est jamais pris pour un résumé fini.
    if (r.ok && d && svc === 'claude' && flux && d.stop_reason !== 'end_turn' && d.stop_reason !== 'max_tokens' && d.stop_reason !== 'refusal') throw Erreur('La réponse de Claude s’est arrêtée avant la fin (connexion coupée ?). Votre transcription est gardée : touchez « Réessayer ».');
    if (r.ok && d && svc === 'claude' && d.stop_reason === 'max_tokens') throw Erreur('Le résumé de Claude a été coupé avant la fin (réponse trop longue). Votre transcription est gardée : touchez « Réessayer », ou choisissez « Via Groq ».');
    // 12 déc. 2026 : les jetons consommés, notés sur la clé (Réglages › Clés : « depuis la date de renouvellement »).
    if (r.ok && d && d.usage && typeof Compte !== "undefined") Compte.jetons(svc, svc === 'groq' ? d.usage.total_tokens : (d.usage.input_tokens || 0) + (d.usage.output_tokens || 0) + (d.usage.cache_read_input_tokens || 0) + (d.usage.cache_creation_input_tokens || 0));
    if (r.ok && d) { noteCle(svc, 'ok'); const t = svc === 'groq' ? d.choices && d.choices[0] && d.choices[0].message && d.choices[0].message.content : (d.content || []).filter(b => b.type === 'text').map(b => b.text).join('');
      // 12 déc. 2026 (relecture Fable C1) : opt.detail rend aussi « coupée » (Groq a atteint la longueur maximale de réponse).
      if (t) return opt && opt.detail ? { texte: t, coupe: svc === 'groq' && d.choices[0].finish_reason === 'length', usage: d.usage } : t;
      throw Erreur(`${n} a répondu sans texte. Réessayez dans un moment.`); }
    // 11 déc. 2026 : Groq répond 403 « model_permission_blocked_project » quand le PROJET Groq n'autorise que la transcription.
    // La clé est bonne (la transcription marche) : ne pas la marquer refusée, dire où l'autoriser.
    const modele = opt && opt.modele || GROQ_MODELE, marque = e => Object.assign(e, { status: r.status, brut: corps.slice(0, 300) });
    if (r.status === 403 && svc === 'groq' && /model_permission_blocked|blocked at the (project|organization) level/i.test(corps))
      throw marque(Object.assign(Erreur(`Votre clé Groq est bonne (elle sert à la transcription), mais votre projet Groq n’autorise pas le modèle du résumé. Sur console.groq.com, dans Settings › Limits, autorisez « ${modele} » ET « whisper-large-v3 » (ou retirez les restrictions) : d’abord pour l’organisation, puis pour le projet.`), { modele: true }));
    // 13 déc. 2026 : une réponse refusée par Groq parce qu'elle ne respecte pas le schéma JSON (400) est refaite par moteur/resume-long.js.
    if (r.status === 401 || r.status === 403) { noteCle(svc, 'refus'); throw Erreur(`${n} refuse la clé : collez-la de nouveau, en entier, dans les Réglages.`, true); }
    if (r.status === 413 && svc === 'groq') throw marque(Erreur('Groq refuse une demande trop grosse pour son offre gratuite. Essayez « Sur cet appareil ».'));   // 13 déc. (relecture Fable) : status 413 reconnu par resume-long.js
    if (r.status === 413 || /context_length|too long|too many tokens|maximum context/i.test(corps)) throw Erreur(`Le texte est trop long pour ${n}, même par morceaux. Essayez « Sur cet appareil ».`);
    if (r.status === 429 && svc === 'groq' && essai < 6) {   // limite par minute : attendre ce que Groq indique, puis réessayer
      const m = corps.match(/try again in (?:(\d+)m)?([\d.]+)s/i), s = Math.min(70, Math.ceil((m ? (+m[1] || 0) * 60 + +m[2] : 20) + 1));
      if (/per day|TPD|RPD/i.test(corps)) throw marque(Object.assign(Erreur('Quota du jour de Groq atteint (offre gratuite). Réessayez demain, ou choisissez un autre mode.'), { quota: true }));
      // 12 déc. 2026 (demande) : pendant un résumé long, plus de compte à rebours par pause : l'estimation globale (Attente) l'inclut.
      const E = R.enCours, globale = !!(E && E.fin);
      if (globale) { E.pause = true; E.fin = Math.max(E.fin, Date.now() + 1000 * (s + 6)); }
      for (let k = s; k > 0; k--) { if (signal && signal.aborted) throw Object.assign(new Error('arrêt'), { name: 'AbortError' });
        if (R.enCours && !globale) { R.enCours.etape = `Pause demandée par Groq (offre gratuite limitée par minute) : reprise dans ${k} s…`; R.maj(); }
        await new Promise(ok => setTimeout(ok, 1000)); }
      if (globale) E.pause = false;
      else if (R.enCours) { R.enCours.etape = R.enCours.etape0 || 'Résumé en cours…'; R.maj(); }
      return enLigne(svc, prompt, signal, essai + 1, opt); }
    if (r.status === 429) throw marque(Erreur(svc === 'groq' ? 'Quota Groq atteint : l’offre gratuite limite le nombre de demandes par minute et par jour. Réessayez dans quelques minutes, ou choisissez un autre mode.' : 'Claude reçoit trop de demandes de votre compte : réessayez dans une minute.'));
    if (svc === 'claude' && /credit balance/i.test(corps)) throw Erreur('Le crédit de votre compte Claude est épuisé : ajoutez du crédit sur console.anthropic.com (« Billing »).');
    if (r.status === 529 || r.status >= 500) throw marque(Erreur(`${n} est surchargé ou en panne pour l’instant (code ${r.status}). Réessayez dans un moment.`));
    throw marque(Erreur(`${n} n’a pas pu faire le résumé (code ${r.status}). Réessayez dans un moment.`));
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
    // 13 déc. 2026 : « Via Claude » reçoit aussi les voix corrigées d'après le sens (comme Groq long), sur une copie : la transcription
    // de l'utilisateur ne change pas. Vrais essais : 74/74 faits clés sur Hubert avec les voix corrigées.
    const j0c = R.tours(rec).j, vsC = mode === 'claude' && window.VoixSens && Number.isInteger(j0c) ? (() => { try { return VoixSens.pourResume(rec.segs, j0c); } catch (e) { return null; } })() : null;
    const { texte, j, nom } = R.tours(vsC ? { ...rec, segs: vsC.segs, journaliste: j0c } : rec), mots = R.cible(rec, mode), tete = consigne(rec, j, nom, mode === "local" ? 120 : mode === "groq" ? 200 : Math.max(150, Math.round(mots / 2)), mode === "groq");
    if (!texte.trim()) throw Erreur('Le texte est vide : rien à résumer.');
    const bouts = morceaux(texte, LIMITE[mode]);
    let rep;
    // 12 déc. 2026 : texte long via Groq = R.faitLong (13 déc. : la chaîne de moteur/resume-long.js) ; l'ancienne méthode reste pour « Sur cet appareil ».
    // Les citations sont rendues avec la voix déduite du SENS (r.citations[].s) : une citation d'Hubert dans une réplique marquée par erreur
    // « journaliste » reste attribuée à la personne interviewée. Les noms trouvés (r.roles) deviennent des propositions pour « Interlocuteur N ».
    let voixCit = null;
    if (mode === 'groq' && bouts.length > 1) { const r = await R.faitLong(rec, signal);
      voixCit = new Map(r.citations.filter(c => Number.isInteger(c.s)).map(c => [norme(c.texte), c.s]));
      const noms = Object.entries(r.roles || {}).filter(([L]) => L !== 'J' && Number.isInteger(r.voix && r.voix[L])).map(([L, v]) => ({ voix: `Interlocuteur ${r.voix[L] + 1}`, nom: v.replace(/\s*\([^)]*\)\s*$/, '') }));
      rep = { sections: r.sections, resume: R.texte(r.sections), citations: r.citations.map(c => ({ texte: c.texte })), noms }; }
    else if (mode === 'claude') {
      // 13 déc. 2026 (demande : « Résumé en cours… » seul faisait croire à un bug) : Claude répond en une seule fois ; l'attente affichée
      // est estimée d'après la longueur du texte, mise à jour chaque seconde : « Le résumé se prépare… N %. Encore environ X minutes. »,
      // comme pour Groq. Vrais appels du 13 déc. (outils/banc/essai-claude-node.js) : 128 s pour 90 min (113 000 caractères), 100 s pour
      // 2 h (151 000) : la rédaction domine, pas la longueur → 1 min 30 + 0,4 s par millier de caractères (≈ 2 min 15 pour 90 min).
      const E = R.enCours; if (E) { E.t0 = Date.now(); E.fin = E.t0 + Math.round((90 + 0.4 * texte.length / 1000) * 1000); E.pct = 1; }
      const tic = setInterval(montre, 1000); montre();
      try { rep = R.litClaude(await enLigne('claude', promptClaude(rec, j, nom, mots, texte, R.motsTexte(rec) < R.COURT), signal)); }
      finally { clearInterval(tic); } }
    else if (bouts.length === 1) rep = R.lit((await demande(mode, [`${consigne(rec, j, nom, mots, mode === "groq", R.motsTexte(rec) < R.COURT)}\n\nTranscription :\n${texte}`], signal))[0]);
    else {
      if (R.enCours) { R.enCours.etape = `Texte long : résumé en ${bouts.length} morceaux, puis synthèse…`; R.maj(); }
      const parts = (await demande(mode, bouts.map((b, k) => `${tete}\n\nCeci est le morceau ${k + 1} sur ${bouts.length} de la transcription :\n${b}`), signal)).map(R.lit);
      const cand = parts.flatMap(p => R.verifie(rec, p.citations));
      if (R.enCours) { R.enCours.etape0 = R.enCours.etape = 'Synthèse des morceaux…'; R.maj(); }
      rep = R.lit((await demande(mode, [`${SYNTHESE(mots)}\n\nRésumés partiels :\n${parts.map((p, k) => `${k + 1}. ${p.resume.replace(/\n+/g, ' ')}`).join('\n')}\n\nCitations candidates :\n${R.lignes(cand) || '(aucune)'}`], signal))[0]);
      if (!rep.citations.length) rep.citations = cand;
      rep.noms = parts.flatMap(p => p.noms || []);
    }
    rep.sections = R.sansAV(rep.sections); rep.resume = R.texte(rep.sections);
    if (!rep.sections.length) throw Erreur('La réponse ne contenait pas de résumé. Réessayez, ou choisissez un autre mode.');
    const model = mode === 'groq' ? GROQ_MODELE : mode === 'claude' ? CLAUDE_MODELE : APPAREIL_MODELE.split('/').pop(), at = Date.now();
    const cits = R.verifie(rec, rep.citations);
    if (voixCit) for (const c of cits) for (const [k, v] of voixCit) if (k.includes(norme(c.texte))) { c.qui = R.tours(rec).nom(v); break; }
    rec.ai = { ...(rec.ai || {}), resume: { text: rep.resume, sections: rep.sections, model, at }, citations: { text: R.lignes(cits), model, at } };
    // 13 déc. 2026 (demande) : la durée de l'interview résumée est notée sur la clé (Réglages › Clés : « min d'interview résumées »).
    if ((mode === 'groq' || mode === 'claude') && typeof Compte !== 'undefined') { const s = Math.round((rec.ms || 0) / 1000); if (s > 0) Compte.note(mode, { res: s }); }
    delete rec.ai.chantier;   // 13 déc. (relecture Fable) : un résumé réussi, quel que soit le service, rend le chantier d'un essai Groq inutile
    if (mode !== "local") { const v = R.noms(rec, rep.noms); if (Object.keys(v).length) rec.ai.noms = { v, model, at }; else delete rec.ai.noms; }
    return rec;
  };

  // ---------- Les gestes ----------
  // P16 : « Transcrire et résumer » et « Obtenir un nouveau résumé » lancent le résumé avec le mode choisi (rien d’autre ne change).
  // 13 déc. 2026 (vérification de bout en bout) : deux résumés lancés en même temps sur deux interviews se gênaient (R.enCours est unique).
  // Le second attend maintenant la fin du premier, puis part tout seul (il avait été demandé d'un clic).
  R.lance = async (rec, mode) => { if (R.enCours && R.enCours.id === rec.id) return;   // déjà en cours pour cette interview : pas de 2e demande payée
    while (R.enCours && R.enCours.id !== rec.id) await new Promise(r => setTimeout(r, 1000));
    if (R.enCours && R.enCours.id === rec.id) return; R.mode = mode; return lance(rec); };
  const lance = async rec => {
    const mode = R.mode, ctl = new AbortController();
    R.erreur = ''; R.enCours = { id: rec.id, mode, etape: mode === 'local' ? 'Préparation du modèle…' : 'Résumé en cours…', arret: () => ctl.abort() };
    draw();
    // 13 déc. 2026 (contrôle de production) : l’écran reste allumé pendant tout le résumé (comme pendant la transcription) ; sinon,
    // écran éteint, le téléphone peut couper la connexion et la réponse (payée) se perd. Repris au retour sur la page (R.garde).
    R.garde();
    try { await R.fait(rec, mode, ctl.signal); await Base.save(rec); R.ouvert = null; R.mode = null; R.plie.delete(rec.id); }
    catch (e) { if (e && e.name !== 'AbortError') R.erreur = e.clair ? e.message : 'Le résumé a échoué : ' + (e && e.message); }
    R.enCours = null; R.garde(); draw();
  };
  R.garde = () => { const veut = !!R.enCours;
    if (!veut && R.verrou) { R.verrou.release().catch(() => {}); R.verrou = null; }
    if (veut && !R.verrou && navigator.wakeLock && document.visibilityState !== "hidden") navigator.wakeLock.request("screen").then(l => { if (R.enCours && !R.verrou) R.verrou = l; else l.release().catch(() => {}); }).catch(() => {}); };
  document.addEventListener("visibilitychange", () => { if (R.verrou && R.verrou.released) R.verrou = null; R.garde(); });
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
    if (E) return `<div class="respanel" role="group" aria-label="Résumé"><div class="card resattente" role="status"><b>${E.mode === 'local' ? 'Résumé sur cet appareil…' : `Résumé via ${ONLINE[E.mode].name}…`}</b><p class="small mut" id="res-etape">${esc(E.etape || '')}</p><p class="small mut">${E.mode === 'local' ? 'Gardez la page ouverte. La première fois, le modèle (environ 1 Go) se télécharge.' : E.mode === 'groq' ? 'Quelques secondes ; pour une longue interview, plusieurs minutes (Groq gratuit limite la quantité de texte par minute).' : 'Environ deux minutes pour une longue interview : Claude lit tout d’un coup.'}</p><button class="btn soft" data-act="resStop">Arrêter</button></div></div>`;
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
