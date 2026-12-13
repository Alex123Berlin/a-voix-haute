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
  const CLAUDE_MODELE = 'claude-opus-5-5';   // tarif lu le 12 déc. 2026 : 4 $ / 20 $ par million de jetons ; 90 min ≈ 30 000 + 8 000 jetons ≈ 0,30 $
  ONLINE.claude = { name: 'Claude', store: 'a-voix-haute.claude', url: 'https://api.anthropic.com/v1/messages', max: 0,
    hint: 'sk-ant-…', faut: 'Il faut d’abord une clé Claude (compte Anthropic avec du crédit).',
    info: `Sert seulement au résumé : Claude ne transcrit pas le son. La meilleure qualité : il lit toute l’interview d’un coup. Payant : environ 30 centimes (de dollar) pour une interview de 90 min, environ 10 pour 30 min, prélevés sur votre crédit Anthropic.<br><br><b>Ce que Claude reçoit.</b> Le texte de l’interview et les noms des voix, pas le son.<br><br><b>Vos données.</b> Service tiers aux États-Unis (Anthropic). Il n’entraîne pas d’IA avec le texte envoyé par une clé.`,
    steps: ['Ouvrez <a class="textlink" href="https://console.anthropic.com" target="_blank" rel="noopener">console.anthropic.com</a> et créez un compte (il est distinct de l’abonnement claude.ai).', 'Dans « Billing », ajoutez un peu de crédit (5 $ suffisent pour une quinzaine de longues interviews).', `Dans « API Keys », ${touchez} « Create Key ». Copiez la clé : elle commence par « sk-ant- » et n’est montrée qu’une fois.`, `Collez-la ci-dessous, puis ${touchez} « Enregistrer la clé » : l’appli la vérifie aussitôt.`],
    auth: key => ({ 'x-api-key': key, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' }), check: 'https://api.anthropic.com/v1/models' };
  // Le modèle de l'ancien écran « Analyse » (supprimé le 9 déc. 2026, commit ce7623f) : Qwen 2.5 Instruct, version allégée q8.
  const APPAREIL_MODELE = PHONE ? 'onnx-community/Qwen2.5-0.5B-Instruct' : 'onnx-community/Qwen2.5-1.5B-Instruct';
  // Au-delà, le texte est résumé par morceaux, puis une synthèse est faite.
  // Groq gratuit (10 déc. 2026, console.groq.com/docs/rate-limits) : gpt-oss-120b limité à 8 000 jetons par minute, réponse comprise.
  // D’où des morceaux de 12 000 caractères (environ 3 500 jetons), envoyés un par un, avec une pause quand Groq le demande (code 429).
  const LIMITE = { groq: 13500, claude: 300000, local: 6000 };   // 12 déc. 2026 : groq 13 500 (taille des morceaux de R.faitLong)
  const MODES = [['groq', 'Via Groq (service tiers)', '🆓 Gratuit, avec une clé Groq. Bonne qualité, mais une longue interview est lue par morceaux : moins fin que Claude pour savoir qui dit quoi et pour les noms propres. Environ 10 à 15 minutes pour 90 min, pauses de l’offre gratuite comprises. Le texte est envoyé aux États-Unis.'],
    ['claude', 'Via Claude (payant)', '✨ La meilleure qualité : toute l’interview lue d’un coup. Environ 30 centimes de dollar pour 90 min. Le texte est envoyé aux États-Unis (Anthropic).'],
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
  R.sections = r => { if (!r) return []; if (Array.isArray(r.sections) && r.sections.length) return r.sections;
    const out = []; for (const b of String(r.text || '').split(/\n\s*\n|\n(?=## )/).map(x => x.trim()).filter(Boolean)) {
      const m = b.match(/^##\s*(.*?)(?:\n([^]*))?$/); if (m) out.push({ titre: m[1].trim(), paragraphes: m[2] ? [m[2].trim()] : [] });
      else if (out.length) out[out.length - 1].paragraphes.push(b); else out.push({ titre: '', paragraphes: [b] }); }
    return out; };
  const morceaux = (texte, max) => { const out = []; let cur = '';
    for (const l of texte.split('\n')) { for (let i = 0; i < l.length || (i === 0 && !l.length); i += max) { const p = l.slice(i, i + max); if (cur && cur.length + p.length + 1 > max) { out.push(cur); cur = ''; } cur += (cur ? '\n' : '') + p; if (!l.length) break; } }
    if (cur) out.push(cur); return out; };

  // ---------- Résumé long via Groq : notes, plan, rédaction (12 déc. 2026) ----------
  // Avant : chaque morceau donnait un mini-résumé de 200 mots, sans savoir qui est qui, puis une « synthèse » recevait ces mini-résumés
  // aplatis et devait en tirer PLUS de mots qu'elle n'en recevait : elle remplissait, inventait (la journaliste devenue fondatrice), et
  // gardait l'ordre des morceaux (même histoire racontée deux fois). Comparaison : docs/resume-reference-2026-12-12/.
  // Maintenant : 1. NOTES détaillées et fidèles par morceau ; 2. PLAN par thèmes (toutes les notes, regroupées, doublons fusionnés,
  // qui est qui, points à vérifier) ; 3. RÉDACTION des sections, par groupes, chacune avec seulement ses notes. Chaque demande tient dans
  // la limite gratuite de Groq (8 000 jetons par minute, demande et réponse comprises).
  const jetons = s => Math.ceil(String(s).length / 3);   // estimation prudente (français : environ 3,5 caractères par jeton)
  const BUDGET = 7600;                                    // jetons par demande, réponse comprise (sous les 8 000 par minute)
  const PIEGES = `Attention, c’est la transcription AUTOMATIQUE d’une conversation orale :
- hésitations, répétitions, phrases coupées, apartés sans rapport (commande, téléphone, réglage du micro) : ignore ce qui n’apporte rien au sujet ;
- les noms propres sont souvent mal écrits, ou écrits de plusieurs façons : garde la forme la plus plausible et signale le doute ; un même lieu ou une même chose peut apparaître sous deux noms à cause d’une faute de transcription : c’est la même chose ;
- le nom affiché devant une réplique peut être FAUX : déduis qui parle d’après le contenu. Le journaliste pose les questions et REFORMULE souvent les réponses, parfois à la première personne (« Donc, j’ouvre la boutique… ») : ces reformulations ne sont pas des faits nouveaux, et les faits racontés appartiennent à la personne interviewée, jamais au journaliste. Si quelqu’un appelle le journaliste par son prénom, ce prénom est celui du journaliste.`;
  const contexte = (rec, j, nom) => { const voix = [...new Set((rec.segs || []).filter(g => !g.hors).map(g => g.s))].filter(s => s !== j).map(nom), m = rec.meta || [];
    const titre = m[1] && !/^À préciser/i.test(m[1]) ? ` Titre donné à l’interview : « ${m[1]} ».` : '';
    return `Interview${j !== null ? ` menée par ${nom(j)} (journaliste)` : ''}. Personne(s) interviewée(s) : ${voix.join(', ') || 'inconnue(s)'}.${titre}`; };
  const objet = t => { t = String(t || '').trim().replace(/^```(?:json)?\s*|\s*```$/g, ''); const a = t.indexOf('{'), b = t.lastIndexOf('}'); try { return JSON.parse(a >= 0 ? t.slice(a, b + 1) : t); } catch (e) { return null; } };
  const liste = (x, f = v => String(v || '').trim()) => (Array.isArray(x) ? x : []).map(f).filter(Boolean);

  const promptNotes = (ctx, k, n, mots, bout) => `${ctx}
Cette transcription est longue : elle est découpée en ${n} morceaux, lus un par un. Voici le morceau ${k} sur ${n}. Ton travail : prendre des NOTES complètes et fidèles sur ce morceau. Elles serviront ensuite à écrire le résumé d’ensemble : ce n’est pas encore un résumé.
${PIEGES}
Règles des notes :
- une note = un fait précis et complet, compréhensible seul : qui, quoi, quand, où, combien. Exemple (inventé) : « Marie Dupont ouvre sa boulangerie à Lyon en 2004, dans un ancien garage. » ;
- garde TOUS les noms de personnes, lieux, œuvres, marques, dates, chiffres, prix et surfaces ; les opinions, la philosophie et les anecdotes de la personne interviewée ; ce qu’elle demande de publier ou de ne pas publier ;
- note aussi le CADRE quand il est dit : média, sujet et format de l’article, lieu et conditions de l’entretien, délais ;
- écris les faits, pas le déroulé de la conversation (pas de « la journaliste demande… ») ;
- un doute ou une contradiction : ajoute-le à la note entre crochets, par exemple [orthographe incertaine] ou [dit 2015 puis 2016] ;
- vise environ ${mots} mots (${Math.round(mots * 1.3)} au plus) : d’abord les faits, les noms et les chiffres ; rien d’inventé.
Ajoute jusqu’à 3 citations fortes de la personne interviewée, recopiées MOT POUR MOT depuis le morceau, avec son nom.${NOMS.replace('\n3. si', '\nNoms : si')}
Réponds uniquement en JSON, sans texte autour : {"notes": ["…", "…"], "citations": [{"texte": "…", "qui": "…"}], "noms": []}

Morceau ${k} sur ${n} :
${bout}`;

  // L : longueur maximale de chaque note (relecture Fable B1 : pour le PLAN, le début de chaque note suffit à la classer ; la rédaction
  // reçoit les notes entières). Citations candidates : 10 au plus, 200 caractères au plus.
  const coupe = (x, L) => !L || x.length <= L ? x : x.slice(0, L).replace(/\s+\S*$/, '') + '…';
  const notesNumerotees = (notes, L) => notes.map((x, i) => `N${i + 1}. ${coupe(x, L)}`).join('\n');
  const citNumerotees = cand => cand.slice(0, 10).map((c, i) => `C${i + 1}. « ${coupe(c.texte, 200)} » — ${c.qui}`).join('\n') || '(aucune)';
  const REGLES_PLAN = mots => `Prépare le plan d’un résumé journalistique d’environ ${mots} mots, de la qualité d’un bon secrétaire de rédaction :
- regroupe par THÈMES, pas dans l’ordre des morceaux : une même histoire racontée en plusieurs fois va dans UNE seule section ; ordre logique (souvent : qui est la personne, son parcours, ses projets, aujourd’hui et demain) ;
- 5 à 9 sections, aux titres courts et précis (pas « Introduction » ni « Conclusion ») ;
- chaque note utile va dans une section, par son numéro ; laisse de côté les notes hors sujet, et fusionne les doublons ;
- si la personne interviewée dit ce qu’elle veut ou ne veut pas voir publié, fais-en une section à part (par exemple « Ce qu’il souhaite pour l’article ») ;
- "chapeau" : 2 ou 3 phrases qui disent qui est interviewé et par qui ; le média, le sujet, le lieu et les conditions seulement s’ils sont dans les notes ;
- "personnes" : chaque personne citée avec son rôle exact (le journaliste, la personne interviewée, les autres) ;
- "a_verifier" : jusqu’à 10 points courts et concrets, seulement s’il y en a (sinon []) : orthographes douteuses, dates ou chiffres contradictoires, mots sans doute mal transcrits ;
- "citations" : les numéros des 3 citations candidates les plus fortes (C1, C2…), sous forme de nombres.`;
  const FORME_PLAN = 'Réponds uniquement en JSON, sans texte autour : {"chapeau": "…", "personnes": [{"nom": "…", "role": "…"}], "sections": [{"titre": "…", "notes": [1, 2]}], "a_verifier": ["…"], "citations": [1, 2, 3]}';
  const promptPlan = (ctx, mots, notes, cand, L) => `${ctx}
Voici les notes prises sur toute l’interview, dans l’ordre (N1, N2…), parfois abrégées (…), puis des citations candidates (C1, C2…).
${PIEGES}
${REGLES_PLAN(mots)}
${FORME_PLAN}

Notes :
${notesNumerotees(notes, L)}

Citations candidates :
${citNumerotees(cand)}`;
  const REGLES_ECRITURE = `Règles d’écriture :
- des paragraphes rédigés, clairs et vivants, sans listes à puces ;
- uniquement à partir des notes fournies : rien d’inventé, aucune généralité ; garde les noms, dates, chiffres et lieux ;
- la personne interviewée est le sujet ; le journaliste n’apparaît que si c’est utile ;
- ne répète pas un même fait ; un doute signalé dans une note se dit brièvement (« orthographe à vérifier », « il cite 2015 puis 2016 »).`;
  const promptEcrit = (ctx, plan, groupe, notes) => `${ctx}
Personnes : ${plan.personnes.map(p => `${p.nom} (${p.role})`).join(' ; ') || 'voir les notes'}.
Plan complet du résumé : ${plan.sections.map((s, i) => `${i + 1}. ${s.titre}`).join(' | ')}.
Tu écris maintenant ${groupe.length > 1 ? 'les sections' : 'la section'} ${groupe.map(g => `« ${g.titre} »`).join(', ')}, et seulement ${groupe.length > 1 ? 'celles-là' : 'celle-là'} : les autres sont écrites à part, n’en reprends pas le contenu.
${REGLES_ECRITURE}
Réponds uniquement en JSON, sans texte autour : {"sections": [{"titre": "…", "paragraphes": ["…", "…"]}]}
${groupe.map(g => `\nSection « ${g.titre} » (environ ${g.mots} mots). Notes :\n${g.notes.map(i => '- ' + notes[i - 1]).join('\n')}`).join('\n')}`;
  // Plan et rédaction en une seule demande, quand les notes sont assez courtes pour tenir avec le résumé dans le budget.
  const promptUnique = (ctx, mots, notes, cand) => `${ctx}
Voici les notes prises sur toute l’interview, dans l’ordre (N1, N2…), puis des citations candidates (C1, C2…). Écris le résumé d’ensemble.
${PIEGES}
${REGLES_PLAN(mots).replace('Prépare le plan d’un résumé', 'Écris un résumé').replace('chaque note utile va dans une section, par son numéro', 'utilise toutes les notes utiles')}
${REGLES_ECRITURE}
Réponds uniquement en JSON, sans texte autour : {"chapeau": "…", "personnes": [{"nom": "…", "role": "…"}], "sections": [{"titre": "…", "paragraphes": ["…"]}], "a_verifier": ["…"], "citations": [1, 2, 3]}

Notes :
${notesNumerotees(notes)}

Citations candidates :
${citNumerotees(cand)}`;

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
    if (!d) { const r = R.lit(t); if (r.sections.length) return r; throw Erreur('La réponse de Claude était illisible. Réessayez.'); }
    const str = v => typeof v === 'string' ? v.trim() : '';
    const sections = (Array.isArray(d.sections) ? d.sections : []).map(x => ({ titre: str(x && x.titre), paragraphes: liste(Array.isArray(x && x.paragraphes) ? x.paragraphes : [x && x.paragraphes], str) })).filter(x => x.paragraphes.length);
    const out = [...(str(d.chapeau) ? [{ titre: '', paragraphes: [str(d.chapeau)] }] : []), ...sections];
    const av = liste(d.a_verifier, str); if (av.length && sections.length) out.push({ titre: 'À vérifier', paragraphes: av.map(x => '– ' + x.replace(/^[-–•]\s*/, '')) });
    return { sections: out, resume: R.texte(out), citations: liste(d.citations, c => c && (typeof c === 'string' ? { texte: c } : { texte: str(c.texte), qui: str(c.qui) })), noms: Array.isArray(d.noms) ? d.noms : [] }; };

  // ---------- L'attente : une seule estimation, pauses de Groq comprises ----------
  // Groq gratuit : 8 000 jetons par minute. Chaque demande « coûte » sa taille (demande + réponse maximale) : la file avance donc d'environ
  // 8 000 jetons par minute, la première demande partant tout de suite. L'estimation est recalée après chaque demande sur le temps réel.
  const TPM = 8000, TRAVAIL = 6;   // secondes de calcul de Groq par demande, environ
  const Attente = R.attente = {
    debut(E, couts) { Object.assign(E, { couts, i: 0, t0: Date.now(), f: 1 }); this.recalcule(E); },
    duree: (couts, premier) => couts.reduce((s, c, k) => s + TRAVAIL + (k === 0 && premier ? 0 : 60 * c / TPM), 0),
    recalcule(E) { const reste = E.couts.slice(E.i); E.fin = Date.now() + 1000 * E.f * this.duree(reste, E.i === 0); },
    prevoit(E, nouveaux) { E.couts = E.couts.slice(0, E.i).concat(nouveaux); this.recalcule(E); },
    fait(E, nouveaux) {   // une demande finie ; nouveaux : les coûts connus des demandes à venir (après le plan)
      E.i++; if (nouveaux) E.couts = E.couts.slice(0, E.i).concat(nouveaux);
      const prevu = this.duree(E.couts.slice(0, E.i), true), reel = (Date.now() - E.t0) / 1000;
      if (E.i >= 2 && prevu > 0) E.f = Math.min(2.5, Math.max(0.5, reel / prevu));
      this.recalcule(E); },
    texte(E) { const s = Math.round((E.fin - Date.now()) / 1000);
      return s < -20 ? 'Plus long que prévu, ça continue…' : s <= 15 ? 'Presque fini…' : s < 90 ? `Encore environ ${Math.max(30, Math.round(s / 15) * 15)} s` : `Encore environ ${Math.round(s / 60)} min`; },
  };
  const montre = () => { const E = R.enCours; if (!E || !E.couts) return;
    // 12 déc. 2026, soir (choix de l'utilisateur parmi 3 : « un seul chiffre ») : pas de morceaux ni d'étapes à l'écran, seulement
    // « Le résumé se prépare… 35 %. Encore environ 9 minutes. » ; la barre suit le même pourcentage (E.pct, lu aussi par p16.js).
    // E.quoi (ce qui se fait) reste pour les essais et le débogage, sans être affiché.
    const reste = E.fin - Date.now(), fait = Date.now() - E.t0;
    E.pct = Math.max(1, Math.min(99, Math.round(100 * fait / Math.max(1, fait + Math.max(0, reste)))));
    const t = Attente.texte(E).replace(/ min$/, ' minutes').replace(/ s$/, ' secondes');
    E.etape = /^Encore/.test(t) ? `Le résumé se prépare… ${E.pct} %. ${t}.` : `Le résumé se prépare… ${E.pct} %. ${t}`;
    R.maj(); const b = document.querySelector('.p16etat .bar i'); if (b) b.style.width = E.pct + '%'; };

  // Les étapes. Taille des morceaux : la demande de notes (consigne + morceau + notes rendues) tient dans le budget.
  const MORCEAU_GROQ = 13500;
  const appel = (prompt, signal, max, effort) => enLigne('groq', prompt, signal, 0, { max: Math.max(900, Math.min(max, BUDGET - jetons(SYSTEME + prompt))), effort });
  R.faitLong = async (rec, signal) => {
    const { texte, j, nom } = R.tours(rec), ctx = contexte(rec, j, nom), mots = R.cible(rec, 'groq');
    const bouts = morceaux(texte, MORCEAU_GROQ), n = bouts.length;
    // Les notes de tous les morceaux doivent tenir ensemble dans la demande du plan : environ 2 400 mots en tout.
    const motsNotes = Math.max(150, Math.min(500, Math.round(2400 / n / 10) * 10)), maxNotes = Math.round(motsNotes * 2.6) + 600;
    const ecritures = Math.max(1, Math.ceil(mots / 650)), notesTok = jetons('x'.repeat(motsNotes * n * 7));
    const unique = notesTok + 2500 + mots * 2.4 <= BUDGET;
    const E = R.enCours || {}; E.quoi = 'Lecture du texte';
    Attente.debut(E, [...bouts.map(b => jetons(SYSTEME + promptNotes(ctx, 1, n, motsNotes, b)) + maxNotes),
      ...(unique ? [BUDGET] : [notesTok + 2300 + 1800, ...Array(ecritures).fill(Math.round(notesTok / ecritures) + 1800 + 1900)])]);
    const minuteur = setInterval(montre, 1000); montre();
    try {
      // 1. Les notes, morceau par morceau.
      const notes = [], cand = [], noms = [];
      for (let k = 0; k < n; k++) {
        E.quoi = `Lecture du texte : partie ${k + 1} sur ${n}, puis plan et rédaction`; montre();
        const d = objet(await appel(promptNotes(ctx, k + 1, n, motsNotes, bouts[k]), signal, maxNotes, 'low')) || {};
        notes.push(...liste(d.notes)); noms.push(...(Array.isArray(d.noms) ? d.noms : []));
        cand.push(...R.verifie(rec, liste(d.citations, c => c && (typeof c === 'string' ? { texte: c } : c))));
        Attente.fait(E); }
      if (!notes.length) throw Erreur('La réponse ne contenait pas de notes. Réessayez dans un moment.');
      const vus = new Set(), cands = cand.filter(c => { const k = norme(c.texte); if (vus.has(k)) return false; vus.add(k); return true; });
      const citations = (idx, plan) => { const v = liste(idx, x => cands[parseInt(String(x).replace(/\D/g, ''), 10) - 1]).slice(0, 3); return v.length ? v : cands.slice(0, 3); };
      const fin = (plan, sections) => { const out = [];
        if (plan.chapeau) out.push({ titre: '', paragraphes: [String(plan.chapeau).trim()] });
        out.push(...sections);
        const av = liste(plan.a_verifier); if (av.length) out.push({ titre: 'À vérifier', paragraphes: av.map(x => '– ' + x.replace(/^[-–•]\s*/, '')) });
        return out; };
      const sectionsDe = d => (Array.isArray(d && d.sections) ? d.sections : []).map(x => ({ titre: String(x && x.titre || '').trim(), paragraphes: liste(Array.isArray(x && x.paragraphes) ? x.paragraphes : [x && (x.paragraphes || x.texte)]) })).filter(x => x.paragraphes.length);
      // 2a. Notes courtes : plan et rédaction d'un coup.
      if (jetons(SYSTEME + promptUnique(ctx, mots, notes, cands)) + mots * 2.4 <= BUDGET) {
        E.quoi = 'Rédaction du résumé'; Attente.prevoit(E, [BUDGET]); montre();
        const d = objet(await appel(promptUnique(ctx, mots, notes, cands), signal, BUDGET, 'medium')) || {};
        const sections = sectionsDe(d); Attente.fait(E);
        if (!sections.length) throw Erreur('La réponse ne contenait pas de résumé. Réessayez dans un moment.');
        return { sections: fin(d, sections), citations: citations(d.citations), noms }; }
      // 2b. Le plan.
      E.quoi = 'Plan du résumé par thèmes, puis rédaction'; montre();
      let plan = null;
      for (let essai = 0; essai < 2 && !(plan && plan.sections.length); essai++) {
        const d = objet(await appel(promptPlan(ctx, mots, notes, cands), signal, 2600, 'medium')) || {};
        plan = { chapeau: String(d.chapeau || '').trim(), personnes: liste(d.personnes, p => p && p.nom ? { nom: String(p.nom).trim(), role: String(p.role || '').trim() } : null),
          sections: (Array.isArray(d.sections) ? d.sections : []).map(s => ({ titre: String(s && s.titre || '').trim(), notes: liste(s && s.notes, x => { const v = parseInt(String(x).replace(/\D/g, ''), 10); return v >= 1 && v <= notes.length ? v : null; }) })).filter(s => s.titre && s.notes.length),
          a_verifier: d.a_verifier, citations: d.citations }; }
      if (!plan.sections.length) throw Erreur('Groq n’a pas pu organiser le résumé. Réessayez dans un moment.');
      // 3. La rédaction, par groupes de sections (environ 650 mots et 9 000 caractères de notes au plus par demande).
      const total = plan.sections.reduce((s, x) => s + x.notes.length, 0);
      plan.sections.forEach(s => { s.mots = Math.max(60, Math.round(mots * s.notes.length / total / 10) * 10); });
      const groupes = []; let g = [], gm = 0, gc = 0;
      for (const s of plan.sections) { const c = s.notes.reduce((t, i) => t + notes[i - 1].length + 3, 0);
        if (g.length && (gm + s.mots > 650 || gc + c > 9000)) { groupes.push(g); g = []; gm = 0; gc = 0; }
        g.push(s); gm += s.mots; gc += c; }
      if (g.length) groupes.push(g);
      Attente.fait(E, groupes.map(gr => jetons(SYSTEME + promptEcrit(ctx, plan, gr, notes)) + Math.round(gr.reduce((t, s) => t + s.mots, 0) * 2.4) + 600));
      const sections = [];
      for (let k = 0; k < groupes.length; k++) {
        E.quoi = groupes.length > 1 ? `Rédaction : partie ${k + 1} sur ${groupes.length}` : 'Rédaction du résumé'; montre();
        const voulu = groupes[k].reduce((t, s) => t + s.mots, 0);
        const d = objet(await appel(promptEcrit(ctx, plan, groupes[k], notes), signal, Math.round(voulu * 2.4) + 900, 'low')) || {};
        const faites = sectionsDe(d);
        // Une section oubliée par la réponse garde au moins son titre et ses notes, plutôt que de disparaître.
        for (const s of groupes[k]) { const t = faites.find(x => norme(x.titre) === norme(s.titre)); sections.push(t ? { titre: s.titre, paragraphes: t.paragraphes } : { titre: s.titre, paragraphes: [s.notes.map(i => notes[i - 1]).join(' ')] }); }
        for (const x of faites) if (!groupes[k].some(s => norme(s.titre) === norme(x.titre))) sections.push(x);
        Attente.fait(E); }
      return { sections: fin(plan, sections), citations: citations(plan.citations), noms };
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
  const enMots = ms => { const s = Math.round(ms / 1000), m = Math.floor(s / 60); return m ? `${m} min${s % 60 ? ' ' + String(s % 60).padStart(2, '0') : ''}` : `${s} s`; };
  // opt (12 déc. 2026, résumé long) : { max, effort } = réponse maximale (jetons) et effort de réflexion de Groq pour cette demande.
  async function enLigne(svc, prompt, signal, essai = 0, opt = null) {
    const key = keyOf(svc), n = ONLINE[svc].name;
    if (!key) throw Erreur(`Il faut une clé ${n} : ajoutez-la dans les Réglages (« Clés des services en ligne »).`, true);
    if (navigator.onLine === false) throw horsLigne();
    let r, corps = '', tropLong = false;
    const ctl = new AbortController(), suit = () => ctl.abort(), delai = svc === 'claude' ? R.DELAI_CLAUDE : R.DELAI, minuteur = setTimeout(() => { tropLong = true; ctl.abort(); }, delai);
    if (signal) { if (signal.aborted) ctl.abort(); else signal.addEventListener('abort', suit, { once: true }); }
    try {
      r = svc === 'groq'
        ? await fetch(GROQ, { method: 'POST', signal: ctl.signal, headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ model: GROQ_MODELE, temperature: 0.3, max_completion_tokens: opt && opt.max || Math.max(1200, Math.min(4500, 7600 - Math.ceil((SYSTEME.length + prompt.length) / 3))), reasoning_effort: opt && opt.effort || 'low', include_reasoning: false, messages: [{ role: 'system', content: SYSTEME }, { role: 'user', content: prompt }] }) })
        // 12 déc. 2026 : Claude Opus 5.5, réflexion adaptative (par défaut), effort « high » (qualité d'abord), réponse jusqu'à 16 000 jetons ;
        // « fallbacks » : si Claude refuse par prudence, Anthropic repasse la demande à un autre modèle (en-tête bêta).
        : await fetch(ONLINE.claude.url, { method: 'POST', signal: ctl.signal, headers: { ...ONLINE.claude.auth(key), 'anthropic-beta': 'server-side-fallback-2026-07-01', 'content-type': 'application/json' },
          body: JSON.stringify({ model: CLAUDE_MODELE, max_tokens: 16000, output_config: { effort: 'high' }, fallbacks: 'default', system: SYSTEME, messages: [{ role: 'user', content: prompt }] }) });
      corps = await r.text();
    } catch (e) {
      if (tropLong && !(signal && signal.aborted)) throw Erreur(`${n} ne répond pas : rien reçu en ${enMots(delai)}. Votre transcription est prête et gardée. Vérifiez la connexion, puis touchez « Réessayer ».`);
      if (e && e.name === 'AbortError') throw e; throw horsLigne(); }
    finally { clearTimeout(minuteur); if (signal) signal.removeEventListener('abort', suit); }
    let d = null; try { d = JSON.parse(corps); } catch (e) { /* réponse illisible */ }
    if (r.ok && d && svc === 'claude' && d.stop_reason === 'refusal') throw Erreur('Claude a refusé de résumer ce texte. Essayez « Via Groq ».');
    // 12 déc. 2026 : les jetons consommés, notés sur la clé (Réglages › Clés : « depuis la date de renouvellement »).
    if (r.ok && d && d.usage && typeof Compte !== "undefined") Compte.jetons(svc, svc === 'groq' ? d.usage.total_tokens : (d.usage.input_tokens || 0) + (d.usage.output_tokens || 0) + (d.usage.cache_read_input_tokens || 0) + (d.usage.cache_creation_input_tokens || 0));
    if (r.ok && d) { noteCle(svc, 'ok'); const t = svc === 'groq' ? d.choices && d.choices[0] && d.choices[0].message && d.choices[0].message.content : (d.content || []).filter(b => b.type === 'text').map(b => b.text).join('');
      // 12 déc. 2026 (relecture Fable C1) : opt.detail rend aussi « coupée » (Groq a atteint la longueur maximale de réponse).
      if (t) return opt && opt.detail ? { texte: t, coupe: svc === 'groq' && d.choices[0].finish_reason === 'length' } : t;
      throw Erreur(`${n} a répondu sans texte. Réessayez dans un moment.`); }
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
      // 12 déc. 2026 (demande) : pendant un résumé long, plus de compte à rebours par pause : l'estimation globale (Attente) l'inclut.
      const E = R.enCours, globale = !!(E && E.couts);
      if (globale) { E.pause = true; E.fin = Math.max(E.fin, Date.now() + 1000 * (s + TRAVAIL)); }
      for (let k = s; k > 0; k--) { if (signal && signal.aborted) throw Object.assign(new Error('arrêt'), { name: 'AbortError' });
        if (R.enCours && !globale) { R.enCours.etape = `Pause demandée par Groq (offre gratuite limitée par minute) : reprise dans ${k} s…`; R.maj(); }
        await new Promise(ok => setTimeout(ok, 1000)); }
      if (globale) E.pause = false;
      else if (R.enCours) { R.enCours.etape = R.enCours.etape0 || 'Résumé en cours…'; R.maj(); }
      return enLigne(svc, prompt, signal, essai + 1, opt); }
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
    // 12 déc. 2026 : texte long via Groq = notes, plan par thèmes, rédaction (R.faitLong) ; l'ancienne méthode reste pour « Sur cet appareil ».
    if (mode === 'groq' && bouts.length > 1) { const r = await R.faitLong(rec, signal); rep = { sections: r.sections, resume: R.texte(r.sections), citations: r.citations, noms: r.noms }; }
    else if (mode === 'claude') rep = R.litClaude(await enLigne('claude', promptClaude(rec, j, nom, mots, texte, R.motsTexte(rec) < R.COURT), signal));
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
    if (!rep.sections.length) throw Erreur('La réponse ne contenait pas de résumé. Réessayez, ou choisissez un autre mode.');
    const model = mode === 'groq' ? GROQ_MODELE : mode === 'claude' ? CLAUDE_MODELE : APPAREIL_MODELE.split('/').pop(), at = Date.now();
    rec.ai = { ...(rec.ai || {}), resume: { text: rep.resume, sections: rep.sections, model, at }, citations: { text: R.lignes(R.verifie(rec, rep.citations)), model, at } };
    if (mode !== "local") { const v = R.noms(rec, rep.noms); if (Object.keys(v).length) rec.ai.noms = { v, model, at }; else delete rec.ai.noms; }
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
    if (E) return `<div class="respanel" role="group" aria-label="Résumé"><div class="card resattente" role="status"><b>${E.mode === 'local' ? 'Résumé sur cet appareil…' : `Résumé via ${ONLINE[E.mode].name}…`}</b><p class="small mut" id="res-etape">${esc(E.etape || '')}</p><p class="small mut">${E.mode === 'local' ? 'Gardez la page ouverte. La première fois, le modèle (environ 1 Go) se télécharge.' : E.mode === 'groq' ? 'Quelques secondes ; pour une longue interview, plusieurs minutes (Groq gratuit limite la quantité de texte par minute).' : 'Une à trois minutes pour une longue interview : Claude lit tout d’un coup.'}</p><button class="btn soft" data-act="resStop">Arrêter</button></div></div>`;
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
