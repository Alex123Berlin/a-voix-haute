// 13 déc. 2026 : résumé « Rolls-Royce » d'une interview avec Groq GRATUIT (plan de Fable du 12 déc., réglé sur de vrais appels Groq).
// Ce fichier ne dessine rien : il reçoit les répliques et une fonction d'appel, et rend le résumé. Le MÊME code tourne dans l'appli
// (moteur/resume.js lui passe un appel fait avec la clé Groq de l'utilisateur) et dans l'essai réel en Node (outils/banc/essai-groq-node.js).
//
// La méthode, en une phrase : une chaîne de preuves. Chaque fait noté porte le numéro de la réplique d'où il vient ; un second modèle le
// contrôle contre cette réplique ; le plan range des SUJETS (pas des notes) ; chaque paragraphe rédigé dit quels faits il utilise ; un
// relecteur compare chaque phrase à ces faits ; « À vérifier » est écrit par le logiciel, pas par un modèle (il ne peut plus inventer).
//
// Étapes (modèle) :
//   0. préparation (logiciel) : « 12 J: texte » (étiquettes courtes), morceaux d'environ 14 000 caractères coupés avant une question ;
//   1. lecture d'un morceau (gpt-oss-120b) : faits numérotés reliés à la réplique, avec qui, type, sujet, poids, doute ; noms écrits de
//      plusieurs façons, corrections, citations, rôles, et les répliques dont la VOIX est fausse d'après le sens ; une FICHE de contexte
//      assemblée par le logiciel passe d'un morceau au suivant ;
//   2. contrôle des faits du morceau (qwen3.8-27b, en même temps que la lecture du morceau suivant) ;
//   3. les corrections du contrôleur dont la preuve est retrouvée mot pour mot sont appliquées (l'arbitre prévu, gpt-oss-20b, a été
//      retiré le 13 déc. : sur de vrais appels, il rendait douteux ou faux des faits justes) ;
//   4. noms et rôles (120b) ; 5. plan par sujets (120b) ; 6. rédaction par groupes de sections (120b) ;
//   7. relecture critique (qwen) ; 8. correction des sections signalées (120b) ; 9. assemblage et « À vérifier » (logiciel).
// Un modèle d'appoint refusé (403 : bloqué dans le projet Groq), à court de quota (429 du jour) ou en panne : l'étape passe sur le
// modèle principal, ou est sautée, et le résumé le dit dans « À vérifier ». Chaque demande tient dans la limite gratuite de Groq
// (8 000 jetons par minute ET par modèle : la demande est refusée d'avance si sa taille dépasse ce qui reste dans la minute).
(function (racine) {
  'use strict';
  const RL = {};
  RL.VERSION = 'rl-2026-12-13c';   // c : voix vérifiées d'avance (o.verifiees) ; l'empreinte compte aussi les voix
  // Taille des morceaux lus (caractères, étiquettes courtes comprises) : consigne + fiche + morceau + réponse ≤ 7 800 jetons (mesuré).
  RL.MORCEAU = 10000;
  // Passage sans aucun fait relevé, à relire (caractères) : mesuré sur la lecture réelle de 90 min, 2 500 donne 6 relectures pour 9 morceaux.
  RL.TROU = 2500;
  const A = 'openai/gpt-oss-120b', B = 'qwen/qwen3.8-27b';
  RL.MODELES = { A, B };
  // Caractères par jeton, mesurés le 13 déc. 2026 sur la vraie transcription (vrais appels) : gpt-oss 3,26 ; qwen 2,84. Marge de 8 %.
  const CPJ = { [A]: 3.0, [B]: 2.6 };
  const TPM = 8000;
  const jetons = (s, m) => Math.ceil(String(s).length / (CPJ[m] || 2.6));

  // ---------- Petits outils ----------
  const plat = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[’‘`ʼ]/g, '\'').replace(/œ/g, 'oe');
  const mots = s => plat(s).split(/[^a-z0-9]+/).filter(Boolean);
  const str = v => typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : '';
  const ent = v => Number.isFinite(+v) ? Math.round(+v) : 0;
  const tab = v => Array.isArray(v) ? v : [];
  const coupe = (x, L) => !L || x.length <= L ? x : x.slice(0, L).replace(/\s+\S*$/, '') + '…';
  const pause = (ms, signal) => new Promise((ok, ko) => {
    const stop = () => { clearTimeout(t); ko(Object.assign(new Error('arrêt'), { name: 'AbortError' })); };
    const t = setTimeout(() => { if (signal) signal.removeEventListener('abort', stop); ok(); }, ms);
    if (signal) { if (signal.aborted) return stop(); signal.addEventListener('abort', stop, { once: true }); } });
  const lisJSON = t => { t = String(t || '').trim().replace(/^```(?:json)?\s*|\s*```$/g, ''); const a = t.indexOf('{'), b = t.lastIndexOf('}');
    try { return JSON.parse(a >= 0 ? t.slice(a, b + 1) : t); } catch (e) { return null; } };
  const dist = (a, b) => { if (Math.abs(a.length - b.length) > 3) return 9; const d = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) { let p = d[0]; d[0] = i; for (let j = 1; j <= b.length; j++) { const t = d[j]; d[j] = Math.min(d[j] + 1, d[j - 1] + 1, p + (a[i - 1] === b[j - 1] ? 0 : 1)); p = t; } }
    return d[b.length]; };

  // ---------- Schémas JSON stricts (Groq : json_schema, strict ; tous les champs requis, rien d'autre) ----------
  const O = (props, req) => ({ type: 'object', properties: props, required: req || Object.keys(props), additionalProperties: false });
  const S = { s: { type: 'string' }, n: { type: 'integer' }, b: { type: 'boolean' } };
  const L = items => ({ type: 'array', items });
  const E = (...v) => ({ type: 'string', enum: v });
  const SCHEMAS = {
    lecture: O({ faits: L(O({ t: S.s, l: S.n, qui: S.s, type: E('fait', 'opinion', 'souhait', 'cadre'), sujet: S.s, poids: S.n, doute: S.s })),
      memes: L(O({ ecrit: S.s, cest: S.s })), corrections: L(O({ avant: S.s, apres: S.s, l: S.n })), citations: L(O({ texte: S.s, l: S.n })),
      roles: L(O({ lettre: S.s, nom: S.s, role: E('journaliste', 'interviewé', 'autre'), indice: S.s })), voix: L(O({ l: S.n, qui: S.s })), fil: S.s }),
    controle: O({ problemes: L(O({ f: S.n, genre: E('personne', 'deforme', 'invente', 'oubli'), l: S.n, preuve: S.s, correct: S.s })) }),
    noms: O({ noms: L(O({ retenu: S.s, propose: S.b, variantes: L(S.s), genre: E('personne', 'lieu', 'organisation', 'oeuvre', 'autre'), est: S.s, doute: S.s })),
      roles: L(O({ lettre: S.s, nom: S.s, role: S.s, accord: E('il', 'elle', 'inconnu') })) }),
    plan: O({ sections: L(O({ titre: S.s, sujets: L(S.n) })), ecartes: L(S.n), citations: L(S.n) }),
    redaction: O({ sections: L(O({ n: S.n, paragraphes: L(O({ texte: S.s, faits: L(S.n) })) })) }),
    relecture: O({ problemes: L(O({ p: S.s, genre: E('invente', 'deforme', 'personne', 'double', 'oubli'), extrait: S.s, f: S.n, dire: S.s })) }),
    correction: O({ n: S.n, paragraphes: L(O({ texte: S.s, faits: L(S.n) })), refuses: L(O({ k: S.n, raison: S.s })) }),
  };

  // ---------- Les consignes (exemples INVENTÉS : rien ne vient d'une vraie interview) ----------
  const SYSTEME = 'Tu es secrétaire de rédaction dans un journal. Tu travailles sur la transcription automatique d’une interview, pour le journaliste qui l’a menée. Règle absolue : tu n’écris que ce qui est dit dans le texte qu’on te donne. Quand une information manque ou n’est pas claire, tu le signales au lieu de la compléter ou de la deviner. Tu réponds en français, uniquement par le JSON demandé.';
  RL.SYSTEME = SYSTEME;
  const LIRE = `COMMENT LIRE LA TRANSCRIPTION
- Chaque réplique commence par son numéro, puis une lettre : J = le ou la journaliste ; A, B… = les personnes interviewées. Exemple : « 41 J: Et vous avez ouvert quand ? ».
- La lettre est souvent FAUSSE (erreur de la machine), parfois sur de longs passages : fie-toi au SENS. Le journaliste pose des questions courtes, relance, et REFORMULE les réponses, parfois à la première personne (« Donc j’ouvre l’atelier en 2009… ») : une reformulation n’est pas un fait nouveau. Un long récit de vie, d’achats, de projets ou d’opinions vient de la personne interviewée, même s’il porte la lettre J. Le journaliste ne parle de lui que pour son article, son média, ses délais ou l’organisation de l’entretien.
- C’est de l’oral : phrases coupées, répétitions, apartés (serveur, commande, téléphone, micro). Ignore ce qui n’apporte rien au sujet.
- La machine écrit mal les noms propres, parfois de plusieurs façons, ou met un mot courant à la place d’un nom. Exemple inventé : « Fondation Mirel », « fondation Mirelle » et « la mirabelle » sont une seule fondation. Ne fais jamais deux personnes, deux lieux ou deux objets d’un seul.
- Pour il ou elle, fie-toi aux accords dans la bouche de la personne (« je suis passionné » : il ; « je suis passionnée » : elle) ; sans indice, écris « la personne interviewée » sans pronom.
- Quand quelqu’un se reprend (« 200… non, 150 », « en hommage à X, pardon, à Y », « c’est la plus ancienne… enfin, une des plus anciennes »), seule la dernière version compte : « pardon », « non », « enfin », « je veux dire » annoncent la bonne version.
- Un chiffre ou une date dans une phrase coupée (« on l’a acheté en 19… », « en 2000-- ») ou dont on ne sait pas à quoi il se rapporte n’est pas un fait sûr : note-le avec un doute, ou laisse-le. Ne relie jamais un chiffre, une durée ou un lieu à une chose que la réplique ne nomme pas (« trois ans » dit à propos d’un chantier n’est pas l’âge d’une activité).
- Une affirmation ou une question du journaliste (« donc vous avez trois ateliers ») n’est un fait que si la personne interviewée la confirme clairement ; sinon, c’est au mieux un doute « dit par le journaliste, non confirmé ».`;
  // 13 déc. 2026 : avec o.verifiees, les voix ont été corrigées d'après le sens par le logiciel AVANT la lecture (moteur/voix-sens.js,
  // via moteur/resume.js) : le modèle s'appuie sur les lettres, et sa propre déduction par le sens ne sert plus que de contrôle (champ
  // « voix », qui ne change plus les lettres). Vrai essai du 13 déc. sans cela : « La journaliste possède environ douze maisons »
  // (étiquettes ElevenLabs inversées des répliques 189 à 736). Sans o.verifiees (voix non vérifiables : 3 voix, journaliste inconnu), rien ne change.
  const LIRE_SUR = LIRE.replace(/\n- La lettre est souvent FAUSSE[^\n]*/, `
- Les lettres ont été VÉRIFIÉES d’après le sens (qui pose les questions, qui raconte) : appuie-toi sur elles. Ce que dit J vient du journaliste, ce que disent A, B… vient de la personne interviewée. Le journaliste pose des questions courtes, relance, et REFORMULE les réponses, parfois à la première personne (« Donc j’ouvre l’atelier en 2009… ») : une reformulation n’est pas un fait nouveau. Il ne parle de lui que pour son article, son média, ses délais ou l’organisation de l’entretien. Une erreur isolée reste possible : seulement si une réplique contredit NETTEMENT sa lettre (un long récit de vie marqué J), suis le sens pour cette réplique-là.`);
  const lire = sur => sur ? LIRE_SUR : LIRE;

  const pLecture = (fiche, k, n, bout, nb, complement, sur) => `${lire(sur)}

TÂCHE : LECTURE D’UN MORCEAU
L’interview est trop longue pour être lue d’un coup : tu la lis morceau par morceau, avec une FICHE qui rappelle ce qu’on sait déjà. Tu ne résumes pas : tu relèves ce qui servira à écrire ensuite un résumé fidèle.
1. "faits" : ${nb[0]} à ${nb[1]} faits, dans l’ordre du texte. Un fait est UNE phrase complète de 30 mots au plus, compréhensible seule, avec les noms en toutes lettres (jamais « il », « elle » ou « la maison » sans dire qui ou laquelle). Pour chaque fait :
- "t" : la phrase ;
- "l" : le numéro de la réplique où c’est dit le plus clairement ;
- "qui" : la lettre de la personne dont vient l’information, d’après le SENS ("J" seulement si le journaliste parle de lui-même, de son article ou de son média) ;
- "type" : "fait" (événement, chiffre, date, description), "opinion" (ce que la personne pense), "souhait" (ce qu’elle demande d’écrire ou de ne pas écrire dans l’article), "cadre" (le média, le sujet et le format de l’article, le lieu et les conditions de l’entretien, les délais) ;
- "sujet" : le thème du fait, en 2 à 5 mots. Reprends MOT POUR MOT un des « Sujets déjà ouverts » de la fiche quand il convient ; sinon crée-en un ;
- "poids" : 3 = indispensable au résumé, 2 = utile, 1 = détail ;
- "doute" : "" si tout est clair, sinon quelques mots : « orthographe incertaine », « dit 1998 puis 1999 », « on ne sait pas qui parle », « mot sans doute mal transcrit ».
Si le nom d’une personne n’est pas connu, écris « la personne interviewée » ou « le journaliste », jamais une lettre. Garde tous les noms, dates, âges, chiffres, prix, surfaces, durées et les anecdotes (rencontres, conseils reçus, hésitations, refus). Lis le morceau JUSQU’AU BOUT : les faits couvrent le début, le milieu et la fin ; un passage de 30 répliques sans aucun fait est presque toujours un oubli. Le nom du média et le format de l’article (nombre de pages, rubrique, parution) sont des faits « cadre » de poids 3, même s’ils tiennent en un mot (exemple inventé : « 12 J: C’est pour Le Courrier de l’Ouest. ») ; rien d’autre que l’entretien et l’article n’est « cadre ». Ce que la personne demande pour l’article (un mot à ne pas employer, une chose à taire, une chose à mettre en avant) est un « souhait » de poids 3. N’écris jamais le déroulé (« le journaliste demande… »). Ne renote pas un fait déjà dans la fiche, sauf s’il est précisé ou corrigé ici.
2. "memes" : les noms écrits de plusieurs façons ou visiblement déformés : "ecrit" (tel qu’on le lit ici), "cest" (le nom auquel il correspond, dans ce morceau ou dans la fiche).
3. "corrections" : quand quelqu’un se reprend, ou corrige une chose dite plus tôt (dans ce morceau ou dans la fiche) : "avant", "apres", "l".
4. "citations" : 0 à 3 phrases fortes d’une personne interviewée, recopiées MOT POUR MOT, fautes comprises, avec "l".
5. "roles" : seulement si ce morceau apprend quelque chose sur qui parle (un nom, un prénom, un rôle ; par exemple le journaliste qui appelle la personne interviewée par son prénom) : "lettre", "nom", "role" ("journaliste", "interviewé" ou "autre"), "indice" (10 mots au plus). Sinon [].
6. "voix" : les répliques dont la lettre est FAUSSE d’après le sens (par exemple un long récit de la personne interviewée marqué J) : "l" et la bonne lettre "qui". 40 au plus ; [] si tout va bien.
7. "fil" : en 1 ou 2 phrases, de quoi on parle à la fin du morceau et ce qui reste en suspens.
Exemples inventés de deux faits :
{"t":"Marc Tessier ouvre son atelier de reliure à Nantes en 2009, dans un ancien garage de 80 m².","l":41,"qui":"A","type":"fait","sujet":"L’atelier de Nantes","poids":3,"doute":""}
{"t":"Marc Tessier ne veut pas que l’article donne le prix de ses reliures.","l":57,"qui":"A","type":"souhait","sujet":"Ses souhaits pour l’article","poids":3,"doute":""}

FICHE (ce qu’on sait d’après les morceaux précédents ; elle peut contenir des erreurs : si ce morceau la contredit, note-le dans "corrections")
${fiche}

${complement ? `PASSAGES DU MORCEAU ${k} SUR ${n} OÙ AUCUN FAIT N’A ENCORE ÉTÉ RELEVÉ (une première lecture les a sautés : relève-y tout ce qui compte ; […] sépare deux passages)` : `MORCEAU ${k} SUR ${n}`}
${bout}`;

  const pControle = (roles, faits, bout, sur) => `${lire(sur)}

TÂCHE : CONTRÔLE D’UNE PRISE DE NOTES
Un collègue a lu ce morceau d’interview et en a tiré des faits numérotés (F1, F2…). Tu es le contrôleur : tu relis le morceau, réplique par réplique, et tu cherches les erreurs de ses notes. Tu ne réécris pas ses notes.
Cherche, dans cet ordre :
1. "personne" : un fait attribué à la mauvaise personne. Le cas le plus fréquent : ce que le journaliste dit, suppose ou reformule est noté comme la vie ou l’avis de la personne interviewée, ou l’inverse ;
2. "deforme" : un chiffre, une date, un nom, un lieu, une durée ou un lien entre deux choses qui ne correspond pas au texte ; deux choses confondues en une, ou une seule chose comptée deux fois ; une chose notée comme sûre alors que la personne se corrige ensuite ;
3. "invente" : rien dans le morceau ne le dit ;
4. "oubli" : un fait important, un nom, un chiffre ou une demande de la personne (« n’écrivez pas que… ») absent des notes.
Pour chaque problème : "f" : le numéro du fait (0 pour un oubli) ; "genre" ; "l" : le numéro de la réplique qui le prouve ; "preuve" : 5 à 15 mots recopiés MOT POUR MOT de cette réplique ; "correct" : le fait tel qu’il devrait être écrit, en 30 mots au plus ("" s’il faut le supprimer).
Sois sévère mais juste : ne signale que ce que le texte prouve. Une différence de style ou un détail omis ne sont pas des erreurs. 8 problèmes au plus, les plus graves d’abord. S’il n’y a rien à signaler, réponds {"problemes": []}.
Exemple inventé : {"f":7,"genre":"deforme","l":112,"preuve":"non, c’était en 2011, pas en 2009","correct":"Marc Tessier agrandit son atelier en 2011."}

QUI EST QUI
${roles}

NOTES DU COLLÈGUE
${faits}

MORCEAU
${bout}`;

  const pNoms = (indices, corrections, groupes, autres) => `TÂCHE : LISTE DES NOMS ET DES RÔLES
Voici les noms propres relevés dans une interview transcrite par une machine, regroupés quand ils se ressemblent, avec le nombre de fois où chaque écriture apparaît et un bout de réplique. Beaucoup de noms sont mal écrits.
Rends seulement les groupes qui ont plusieurs écritures, un doute, ou une orthographe à corriger : 25 au plus, les plus importants pour l’article d’abord. Pour chacun :
- "retenu" : l’écriture à garder. D’abord celle que quelqu’un a épelée ou corrigée dans l’interview ; sinon la plus fréquente ; sinon la plus plausible. Tu peux proposer une orthographe absente de la liste seulement si tu en es certain (un nom très connu) : alors "propose": true ;
- "variantes" : les autres écritures de la MÊME personne, du même lieu ou de la même chose ;
- "genre" ; "est" : qui ou ce que c’est, en 10 mots au plus, d’après ce que le texte en dit ;
- "doute" : "" si c’est sûr, sinon ce que le journaliste doit vérifier, en quelques mots.
Deux écritures ne vont ensemble que si elles désignent la même chose. Si un groupe mélange deux choses différentes, sépare-les. Ne rapproche pas deux personnes différentes parce que leurs noms se ressemblent.
"roles" : pour chaque lettre (J, A, B…), le nom et le rôle définitifs, d’après tous les indices, et "accord" : il ou elle d’après les accords dans sa bouche (« je suis passionné » : il), sinon "inconnu". Une personne appelée par son prénom par l’autre porte ce prénom ; le journaliste est celui qui pose les questions pour son article.
Exemple inventé : {"retenu":"Fondation Mirel","propose":false,"variantes":["fondation Mirelle","la Mirèle"],"genre":"organisation","est":"fondation créée par Marc Tessier à Nantes","doute":"orthographe à vérifier"}

INDICES SUR LES RÔLES
${indices}

CORRECTIONS DITES PENDANT L’INTERVIEW
${corrections}

GROUPES DE NOMS
${groupes}

AUTRES NOMS (une seule écriture)
${autres}`;

  const pPlan = (mots, roles, sujets, citations) => `TÂCHE : PLAN DU RÉSUMÉ
Une interview a été lue en entier. Les faits relevés sont rangés par sujets (S1, S2…). Pour chaque sujet : le nombre de faits, leur poids total, les répliques concernées et les faits principaux. Les sujets ont été nommés au fil de la lecture : certains se recoupent ou désignent la même chose sous deux noms.
Construis le plan d’un résumé journalistique d’environ ${mots} mots :
- 4 à 8 sections, par THÈMES et non dans l’ordre de la conversation. Une même histoire racontée en plusieurs fois, ou une même chose appelée de deux façons, va dans UNE seule section ;
- un ordre logique pour un lecteur qui ne connaît pas la personne : qui elle est, d’où elle vient, ce qu’elle a fait, le sujet principal de l’article, ses projets ;
- des titres courts et précis, avec les noms propres utiles (pas « Introduction », « Conclusion », « Divers ») ;
- CHAQUE sujet va dans une section et une seule, par son numéro. Un sujet sans intérêt pour le résumé (commande au restaurant, réglage du micro, appel sans rapport) va dans "ecartes" ;
- pas de section pour le cadre de l’entretien ni pour les souhaits de la personne sur l’article : ils sont traités à part.
"citations" : les numéros des 3 citations candidates les plus fortes et les plus différentes entre elles (moins s’il y en a moins) : de préférence ce que la personne pense, ressent ou défend ; jamais une phrase qu’elle corrige ensuite (« pardon »), ni une simple information.
Exemple inventé : {"sections":[{"titre":"Les débuts à Nantes","sujets":[2,5]},{"titre":"L’atelier aujourd’hui","sujets":[1,3,8]}],"ecartes":[6],"citations":[4,1,9]}

QUI EST QUI
${roles}

SUJETS
${sujets}

CITATIONS CANDIDATES
${citations}`;

  const pRedaction = (roles, noms, plan, sections) => `TÂCHE : RÉDACTION D’UNE PARTIE DU RÉSUMÉ
Tu écris une partie du résumé d’une interview, à partir des faits relevés et vérifiés (F1, F2…). Les autres parties sont écrites à part : ne traite que les sections demandées.
Chaque fait indique entre crochets la personne dont il vient, son poids (3 = indispensable, 1 = détail) et parfois un doute.
Règles :
- des paragraphes rédigés, clairs et vivants, au présent, sans listes à puces, sans titre (les titres sont déjà fixés) ;
- CHAQUE phrase s’appuie sur un ou plusieurs faits fournis. Rien d’autre : ni généralité, ni explication, ni conclusion, ni lien de cause que les faits ne disent pas. Si les faits ne suffisent pas pour la longueur demandée, écris plus court ;
- garde les noms, dates, âges, chiffres et lieux exactement comme dans les faits. Utilise tous les faits de poids 3, la plupart de ceux de poids 2 ;
- la personne interviewée est le sujet. Ce qui vient d’elle est rapporté comme tel. Le journaliste n’apparaît que dans le chapeau (section 0) et dans les souhaits pour l’article ;
- appelle la personne interviewée par le nom donné dans QUI EST QUI, et accorde (il ou elle) comme QUI EST QUI l’indique, même si un fait dit autrement ;
- chaque fait ne sert qu’une fois dans toute la partie ; plusieurs faits peuvent dire la même chose : dis-le une seule fois. S’ils se contredisent, donne les deux versions (« il parle de trois semaines, son associé de dix jours ») ;
- un fait qui porte un doute s’écrit avec prudence, en quelques mots (« orthographe à vérifier », « en 2015 ou 2016 ») ;
- pas de guillemets, sauf pour reprendre un mot ou une expression qui figure entre guillemets dans un fait ;
- la section 0, quand elle est demandée, est le chapeau : 2 à 4 phrases qui disent qui interroge qui, pour quel média et quel article, où et dans quelles conditions, uniquement d’après les faits fournis ; s’ils ne disent pas tout cela, écris plus court, sans phrase creuse. Ne nomme un média, une publication ou une destination de l’article que si un fait le dit ;
- n’écris jamais une lettre (A, B, J) à la place d’un nom : si le nom n’est pas connu, écris « la personne interviewée ».
Pour chaque paragraphe, donne dans "faits" les numéros des faits utilisés.
Exemple inventé : {"sections":[{"n":2,"paragraphes":[{"texte":"Marc Tessier ouvre son atelier de reliure à Nantes en 2009, dans un ancien garage de 80 m². Il y travaille seul pendant six ans.","faits":[14,15]}]}]}

QUI EST QUI
${roles}

NOMS (écriture retenue ; entre parenthèses, un doute)
${noms}

PLAN COMPLET DU RÉSUMÉ
${plan}

À ÉCRIRE MAINTENANT
${sections}`;

  const pRelecture = (roles, faits, texte) => `TÂCHE : RELECTURE CRITIQUE
Voici une partie d’un résumé d’interview (paragraphes numérotés, par exemple P2.1 = section 2, paragraphe 1) et les faits vérifiés sur lesquels elle doit s’appuyer (F1, F2…). Tu es le relecteur : tu compares chaque phrase aux faits. Les faits sont la seule référence : ce que tu sais par ailleurs ne compte pas.
Cherche :
1. "invente" : une affirmation, un nom, un chiffre, une date, une cause ou une conclusion qui n’est dans aucun fait ;
2. "deforme" : un fait changé en route (chiffre, date, durée, lieu, lien entre deux choses, certitude là où le fait porte un doute) ;
3. "personne" : une action, un achat, une opinion attribués à quelqu’un d’autre que la personne indiquée dans le fait. En particulier : le journaliste présenté comme l’auteur de ce que raconte la personne interviewée, ou comme son proche ;
4. "double" : une même chose présentée comme deux choses différentes, ou la même histoire racontée deux fois ;
5. "oubli" : un fait de poids 3 absent du texte.
Pour chaque problème : "p" : le paragraphe (par exemple "2.1") ; "genre" ; "extrait" : les mots exacts du paragraphe qui posent problème (3 à 15 mots, recopiés tels quels ; "" pour un oubli) ; "f" : le numéro du fait concerné (0 s’il n’y en a pas) ; "dire" : ce qu’il faut écrire à la place, en une phrase ("" s’il faut supprimer).
Ne signale pas le style. 8 problèmes au plus, les plus graves d’abord. S’il n’y a rien à signaler, réponds {"problemes": []}.
Exemple inventé : {"p":"2.1","genre":"deforme","extrait":"pendant dix ans","f":15,"dire":"Il y travaille seul pendant six ans."}

QUI EST QUI
${roles}

FAITS
${faits}

TEXTE À RELIRE
${texte}`;

  const pCorrection = (roles, faits, texte, problemes) => `TÂCHE : CORRECTION D’UNE SECTION
Un relecteur a trouvé des problèmes dans une section d’un résumé d’interview. Voici la section, les problèmes (numérotés), et les faits vérifiés (F1, F2…) qui sont la seule référence.
Pour chaque problème, regarde les faits : si le relecteur a raison, corrige ; s’il a tort, ne change rien. Ne touche à aucune autre phrase. N’ajoute rien qui ne soit dans les faits. Garde le même nombre de paragraphes, sauf si un paragraphe entier doit disparaître.
Rends la section entière, corrigée, avec pour chaque paragraphe les numéros des faits utilisés, et dans "refuses" les numéros des problèmes que tu n’as pas suivis, avec la raison en quelques mots.
Exemple inventé : {"n":2,"paragraphes":[{"texte":"Marc Tessier ouvre son atelier de reliure à Nantes en 2009. Il y travaille seul pendant six ans.","faits":[14,15]}],"refuses":[{"k":2,"raison":"le fait 16 dit bien 80 m²"}]}

QUI EST QUI
${roles}

FAITS
${faits}

SECTION
${texte}

PROBLÈMES
${problemes}`;

  // ---------- 0. Préparation ----------
  // Nettoyage minimal (mesuré par Fable : le nettoyage poussé ne gagne que 4 % et peut changer le sens) : hésitations seules.
  const nettoie = x => (' ' + x + ' ').replace(/([\s,.…-])(?:euh+|heu+|hum+|mmh+|hmm+)(?=[\s,.…?!-])[,.…]?/gi, '$1').replace(/\s+/g, ' ').replace(/ ,/g, ',').replace(/^[\s,]+/, '').trim();
  // tours : [{ s, x }] (voix, texte) ; j : la voix du journaliste (ou null) ; nom(s) : le nom affiché de la voix.
  RL.prepare = (tours, j, nom) => {
    const lettres = {}; let suivante = 0;
    const lettre = s => s === j ? 'J' : (lettres[s] = lettres[s] || 'ABCDEFGHI'[Math.min(8, suivante++)]);
    const lignes = tours.map((t, i) => ({ n: i + 1, L: lettre(t.s), s: t.s, x: nettoie(t.x), brut: t.x })).filter(l => l.x && !/^(?:mmh+|hum+|ah|oh|hein|ok|okay)[\s.,!?…-]*$/i.test(l.x));
    const qui = { J: j !== null && j !== undefined ? nom(j) : '' }, voix = { J: j }; for (const [s, l] of Object.entries(lettres)) { qui[l] = nom(+s); voix[l] = +s; }
    return { lignes, qui, voix };
  };
  const ligneTexte = l => `${l.n} ${l.L}: ${l.x}`;
  // Morceaux d'environ max caractères, coupés de préférence juste avant une réplique du journaliste qui pose une question.
  RL.morceaux = (lignes, max) => {
    const total = lignes.reduce((s, l) => s + ligneTexte(l).length + 1, 0), n = Math.max(1, Math.ceil(total / max)), cible = total / n, out = [];
    let cur = [], t = 0;
    for (let i = 0; i < lignes.length; i++) { const l = lignes[i], c = ligneTexte(l).length + 1;
      const bonneCoupe = l.L === 'J' && /\?/.test(l.x);
      if (cur.length && out.length < n - 1 && (t + c > max || (t >= cible * 0.9 && bonneCoupe))) { out.push(cur); cur = []; t = 0; }
      cur.push(l); t += c; }
    if (cur.length) out.push(cur);
    return out; };
  const epele = v => /^(\p{L}[-.] ?){2,}\p{L}$/u.test(String(v).trim());
  // Noms épelés (« E-p-f-i-g ») : candidats sûrs pour l'orthographe.
  const epeles = lignes => { const v = new Set(); for (const l of lignes) for (const m of l.x.matchAll(/\b(\p{L}(?:[-.] ?\p{L}){2,})\b/gu)) { const w = m[1].replace(/[-. ]/g, ''); if (w.length >= 3) v.add(w[0].toUpperCase() + w.slice(1).toLowerCase()); } return [...v]; };

  // ---------- La file d'attente par modèle (limite gratuite : 8 000 jetons par minute ET par modèle) ----------
  // Groq refuse d'avance une demande si (jetons utilisés dans la minute) + (taille de la demande) > 8 000 ; la réponse s'ajoute ensuite.
  // Mesuré le 13 déc. 2026 : la longueur maximale de réponse demandée ne compte pas dans ce calcul d'avance, seulement la consommation réelle.
  // Mesuré le 13 déc. 2026 (vrais appels) : Groq refuse d'avance (413 si la demande seule dépasse, 429 sinon) quand
  //   jetons déjà utilisés dans la minute + taille de la demande + réponse attendue > 8 000,
  // la « réponse attendue » dépendant de la longueur maximale demandée (max_completion_tokens) : d'où, pour chaque demande,
  // demande + réponse maximale ≤ 7 800. qwen3.8-27b a en plus une limite de 1 000 jetons de RÉPONSE par minute (OTPM) : ses réponses
  // sont courtes (sans réflexion, 900 au plus). La consommation réelle (usage) est ce qui compte ensuite dans la minute.
  // Groq compte comme un réservoir qui se remplit en continu (8 000 jetons par minute, soit 133 par seconde) : mesuré, « Used 6721,
  // Requested 7379, try again in 45.75 s ». La réponse attendue est estimée d'après les réponses récentes du même modèle (pas la
  // longueur maximale) : on la prend égale à la moyenne des 3 dernières réponses, sans dépasser le maximum demandé.
  const OTPM = { [B]: 1000 };
  const Files = (tpm = TPM) => { const f = {};
    const de = m => f[m] = f[m] || { niveau: 0, sortie: 0, t: Date.now(), recentes: [], suite: Promise.resolve() };
    const vide = (q, otpm) => { const now = Date.now(), dt = (now - q.t) / 60000; q.niveau = Math.max(0, q.niveau - dt * tpm); if (otpm) q.sortie = Math.max(0, q.sortie - dt * otpm); q.t = now; };
    return {
      // Attend que le réservoir du modèle ait la place, lance fn, puis compte la consommation réelle (usage).
      passe(m, demandeJ, reponseMax, fn, signal) { const q = de(m), otpm = tpm === TPM ? OTPM[m] || 0 : 0;
        const r = q.suite.then(async () => {
          const attendue = Math.min(reponseMax, q.recentes.length ? q.recentes.reduce((s, x) => s + x, 0) / q.recentes.length : reponseMax * 0.6);
          for (;;) { vide(q, otpm);
            const manque = Math.max(q.niveau + demandeJ + attendue - (tpm - 150), otpm ? q.sortie + Math.min(reponseMax, attendue) - (otpm - 50) : 0);
            if (manque <= 0 || q.niveau === 0 && (!otpm || q.sortie === 0)) break;
            await pause(Math.max(400, Math.min(8000, 1000 * 60 * manque / (otpm && q.sortie + attendue > otpm - 50 ? otpm : tpm))), signal); }
          try { const rep = await fn(); vide(q, otpm);
            if (rep && rep.usage) { q.niveau += rep.usage.total_tokens; q.sortie += rep.usage.completion_tokens || 0; q.recentes = q.recentes.concat(rep.usage.completion_tokens || 0).slice(-3); }
            else q.niveau += demandeJ + attendue;
            return rep; }
          catch (e) { vide(q, otpm); if (e && e.status === 429) q.niveau = Math.max(q.niveau, tpm / 2); throw e; } });
        q.suite = r.catch(() => {}); return r; },
    }; };

  // ---------- Mots courants (pas des noms propres) ----------
  const COURANTS = new Set('le la les un une des du de et en il elle ils elles on ce cette ces son sa ses pour par dans sur avec sans mais ou donc car ni a au aux qui que dont apres avant pendant selon lors chez entre vers depuis ensuite puis enfin ainsi pour'.split(' '));

  const INTERPELLE = /(?:ez|ons)$|^(?:dites|voila|bon|bref|allez|tiens|ecoute|attends|regarde|merci|bravo|super|parfait|exact|exactement|pardon|desole|madame|monsieur|mademoiselle|bonjour|bonsoir|salut|alors|donc|enfin|bien|oui|non|ouais|voyons|vas-y|attention|stop|ok|okay|bah|ben|euh|ah|oh|eh|hein)$/;

  // ---------- La chaîne ----------
  // o : { tours, j, nom, titre, mots, appel, signal, suivi, chantier, sauve, journal }
  //   appel({ modele, systeme, texte, schema, nom, max, effort, temperature }) → { texte, coupe, usage } ; erreurs : e.modele (403 bloqué),
  //   e.quota (quota du jour), e.status ; suivi({ reste, fait }) : secondes restantes estimées ; chantier/sauve : reprise après échec.
  RL.fait = async o => {
    const dbg = o.debug || {}, t0 = Date.now(), files = Files(o.tpm || RL.TPM_ESSAI || TPM), journal = o.journal || [], notes = [];   // notes : ce que « À vérifier » doit dire du déroulement
    const { lignes, qui, voix: voixDe } = RL.prepare(o.tours, o.j, o.nom);
    const SUR = !!o.verifiees;   // voix déjà corrigées d'après le sens (voir LIRE_SUR)
    if (!lignes.length) throw Object.assign(new Error('Le texte est vide : rien à résumer.'), { clair: true });
    const parNum = new Map(lignes.map(l => [l.n, l]));
    const bouts = RL.morceaux(lignes, o.morceau || RL.MORCEAU), n = bouts.length;
    const emp = RL.empreinte(lignes) + (SUR ? ':v' : ''), ch = o.chantier && o.chantier.version === RL.VERSION && o.chantier.empreinte === emp ? o.chantier : { version: RL.VERSION, empreinte: emp, etapes: {} };
    const memo = async (cle, fn) => { if (ch.etapes[cle] !== undefined) return ch.etapes[cle]; const v = await fn(); if (v === null || v === undefined) return v; ch.etapes[cle] = v; if (o.sauve) try { await o.sauve(ch); } catch (e) { /* sans sauvegarde */ } return v; };
    const indispo = new Set();   // modèles refusés ou à court de quota : remplacés par l'autre
    // Option (13 déc. 2026, désactivée par défaut) : o.lecteur = 'qwen' fait lire les morceaux par qwen3.8-27b au lieu de gpt-oss-120b.
    // Mesuré sur de vrais appels (docs/resume-reference-2026-12-12/notation-groq.md, « Essais du 13 déc. ») ; elle épargne aussi le quota
    // du modèle principal (environ 60 000 jetons sur 200 000 pour 90 min), qui reste pour le plan et la rédaction.
    const LECT = o.lecteur === 'qwen' ? B : A;

    // L'estimation du temps : jetons prévus par modèle (le plus chargé fixe la durée) + 5 s de calcul par demande enchaînée.
    const prevu = { [A]: 0, [B]: 0 }, fait = { [A]: 0, [B]: 0 }; let enchaines = 0;
    const plan0 = (m, t, k = 1) => { prevu[m] += t; enchaines += k; };
    // Le réservoir de Groq est plein au départ (8 000 jetons tout de suite), puis se remplit de 8 000 par minute ; environ 4 s par demande.
    const estime = () => { const reste = Math.max(...Object.keys(prevu).map(m => Math.max(0, prevu[m] - fait[m] - (fait[m] ? 0 : 7000)) / TPM * 60)); return Math.round(reste + 4 * Math.max(0, enchaines)); };
    const suivi = () => { if (o.suivi) o.suivi({ reste: estime(), ecoule: (Date.now() - t0) / 1000 }); };

    // Un appel : file du modèle, schéma strict, réponse coupée (finish_reason « length ») = refaite une fois avec plus de place.
    const demande = async (etape, m, texte, schema, max, effort, temperature = 0.2) => {
      // Contrôle des faits sans qwen : sauté (le faire faire par le modèle principal doublerait sa part du quota et la durée ;
      // mesuré le 13 déc. sur un compte où qwen est bloqué : pauses de 429 en chaîne). Le résumé le dit dans « À vérifier ».
      if (etape === 'controle' && indispo.has(m)) return null;
      // Un modèle d'appoint hors jeu est remplacé par le principal. Le principal à court de quota n'est PAS remplacé par qwen : essayé sur un
      // vrai passage de 90 min le 13 déc. 2026 (noms, plan, rédaction par qwen) : 42 faits clés sur 74 au lieu de 45, « la journaliste possède
      // douze maisons », « elle » pour l'interviewé, paragraphes coupés. Mieux vaut s'arrêter : « Réessayer » reprend plus tard, étapes gardées.
      let modele = indispo.has(m) ? A : m, reduit = 1;
      for (let essai = 0; essai < 3; essai++) {
        const est = jetons(SYSTEME + texte, modele) + 120, h0 = Date.now();
        // Réponse maximale : demande + réponse ≤ 7 800 ; qwen : 900 au plus, sans réflexion, y compris avec l'option lecteur qwen (limite OTPM de
        // 1 000 jetons de réponse par minute ; mesuré le 13 déc. 2026 : au-delà, Groq refuse parfois la demande d'avance, « Request too large…
        // OTPM… Requested 1307 », à chaque nouvel essai). Une lecture trop longue pour 900 est recoupée en deux, comme d'habitude.
        const mx = Math.max(300, Math.round(Math.min(max, 7800 - est, modele === B ? 900 : 1e9) * reduit)), eff = modele === B ? 'none' : effort === 'none' ? 'low' : effort;
        let r;
        try { r = await files.passe(modele, est, mx, () => o.appel({ modele, systeme: SYSTEME, texte, schema: SCHEMAS[schema], nom: schema, max: mx, effort: eff, temperature }), o.signal); }
        catch (e) {
          journal.push({ etape, modele, statut: e.status || 'erreur', ms: Date.now() - h0, erreur: String(e.message).slice(0, 200) });
          if (e && e.name === 'AbortError') throw e;
          // Modèle d'appoint : une réponse refusée (400, JSON hors schéma) ne le met pas hors jeu (mesuré : un 400 isolé de qwen au 6e morceau
          // privait tous les morceaux suivants de contrôle) ; refus du compte (403), quota du jour ou panne : remplacé pour la suite.
          if (modele !== A && (e.status === 400 || e.status === 413)) { if (essai < 1) continue; if (etape === 'controle') { notes.push('Une partie des faits n’a pas été contrôlée une seconde fois (réponse du contrôleur refusée deux fois).'); return null; } modele = A; continue; }
          if (modele !== A) { indispo.add(modele);
            notes.push(`Le modèle d’appoint ${modele} n’a pas pu servir (${e.modele ? 'bloqué dans les réglages du compte Groq (console.groq.com, Settings, Limits)' : e.quota ? 'quota du jour atteint' : 'erreur ' + (e.status || '')}) : ${etape === 'controle' ? 'les faits n’ont pas été contrôlés une seconde fois' : etape === 'relecture' ? 'relecture faite par le modèle principal' : 'étape faite par le modèle principal'}.`);
            if (etape === 'controle') return null;
            modele = A; continue; }
          // Demande trop grosse (413) : un essai avec une réponse maximale réduite, puis « rien » (lecture : le morceau est recoupé ; ailleurs : repli). Relecture Fable du 13 déc.
          if (e.status === 413) { if (essai < 1) { reduit *= 0.7; continue; } return null; }
          // Réponse coupée par la longueur maximale : Groq la refuse (400, schéma strict). Lecture : le morceau sera recoupé ; sinon un essai de plus.
          if (e.status === 400 && /max(imum)? completion tokens|truncated/i.test((e.brut || '') + (e.message || ''))) { if (etape === 'lecture') return null; if (essai < 2) continue; }
          // JSON refusé par Groq (400) : un essai de plus, puis l'étape rend « rien » et la chaîne continue avec sa solution de repli
          // (noms tels quels, plan dans l'ordre de l'interview, faits mis bout à bout…) plutôt que de tout perdre.
          if (e.status === 400) { if (essai < 1) continue; return null; }
          throw e; }
        fait[modele] += (r.usage && r.usage.total_tokens) || est; enchaines--; suivi();
        const d = lisJSON(r.texte);
        journal.push({ etape, modele, statut: 200, ms: Date.now() - h0, usage: r.usage, coupe: !!r.coupe, max: mx, lu: !!d });
        if (d && !r.coupe) return d;
        if (r.coupe && etape === 'lecture') return null;   // la lecture d'un morceau coupée : le morceau est recoupé en deux (plus bas)
        enchaines++; }
      return null; };

    // ----- 1 et 2. Lecture et contrôle, morceau par morceau -----
    const faits = [], sujetsVus = new Map(), memes = [], corrections = [], citations = [], indices = [], voix = new Map(), cadre = [];
    let fil = '';
    const roleLettres = () => Object.entries(qui).filter(([L, nm]) => nm && (L === 'J' || lignes.some(l => l.L === L))).map(([L, nm]) => `${L} = ${/^Interlocuteur \d+$/.test(nm) ? `nom pas encore connu (s’il est dit dans l’interview, l’utiliser ; sinon écrire « ${L === 'J' ? 'le journaliste' : 'la personne interviewée'} »)` : nm}${L === 'J' ? ', journaliste' : ', personne interviewée'}`);
    const fiche = () => {
      const r = roleLettres().concat(indices.slice(-4).map(x => `${x.lettre} = ${x.nom} (${x.role} ; ${x.indice})`));
      const sujets = [...sujetsVus.entries()].sort((a, b) => b[1] - a[1]).slice(0, 14).map(([s, c]) => `${s} (${c})`);
      const nomsVus = [...new Set(memes.map(x => `${x.cest} (aussi : ${x.ecrit})`))].slice(-8);
      return coupe([`Qui est qui : ${r.join(' ; ') || 'inconnu'}.`, o.titre ? `Titre donné à l’interview : ${o.titre}.` : '', cadre.length ? `Cadre : ${cadre.slice(0, 4).join(' ')}` : '',
        nomsVus.length ? `Noms déjà vus : ${nomsVus.join(' ; ')}.` : '', sujets.length ? `Sujets déjà ouverts : ${sujets.join(' ; ')}.` : '',
        corrections.length ? `Corrections : ${corrections.slice(-6).map(c => `« ${c.avant} » → « ${c.apres} »`).join(' ; ')}.` : '', fil ? `Où on en est : ${fil}` : ''].filter(Boolean).join('\n'), 1500); };
    const tailles = bouts.map(b => b.reduce((s, l) => s + ligneTexte(l).length + 1, 0));
    // Ce que chaque modèle aura à faire, en jetons (mesuré le 13 déc. 2026 sur de vrais appels) : le modèle principal fixe la durée.
    // Recalé le 13 déc. 2026 : 15 min d'interview = 17 500 jetons et 1 min 23 s ; 90 min : voir README (« Le résumé »).
    const groupesPrevus = Math.ceil(o.mots / 500) + 1;
    // + 1 700 : relecture des passages sautés (G12), environ un morceau sur deux (estimé hors ligne sur les réponses du 12 déc.).
    for (let k = 0; k < n; k++) { plan0(A, 2000 + Math.round(tailles[k] / 3.26) + 1800 + 1700); plan0(B, 1300 + Math.round(tailles[k] / 2.84) + 1800, 0); }
    plan0(A, 1500 + 350 * n + 1500 + 450 * n + Math.round(o.mots * 3.5) + 2200 * groupesPrevus + 3000, 3 + groupesPrevus); plan0(B, groupesPrevus * 2500, 0); suivi();

    const controles = [];
    // Un morceau dont la lecture échoue ou est coupée est recoupé en deux (G1), et chaque moitié est lue à son tour.
    const lis = async (cle, bout, k) => {
      const t = bout.reduce((x, l) => x + ligneTexte(l).length + 1, 0), nb = [Math.max(5, Math.round(t / 500)), Math.max(8, Math.round(t / 370))];
      const d = await memo(cle, () => demande('lecture', LECT, pLecture(fiche(), k + 1, n, bout.map(ligneTexte).join('\n'), nb, false, SUR), 'lecture', 3200, 'low'));
      if (d) { traite(bout, d, k);
        // G12 (13 déc. 2026, diagnostic sur de vrais appels) : la lecture d'un morceau de 10 000 caractères ne rend souvent que 7 à 13 faits
        // et saute de longs passages (90 min : toute la première maison, le média, plusieurs souhaits n'ont jamais été notés ; le plan et la
        // rédaction n'y étaient pour rien). Les passages d'au moins TROU caractères sans aucun fait sont relus ensemble, une fois, dans une
        // lecture complémentaire (une demande de plus par morceau concerné, rien sinon).
        if (!/\+$/.test(cle)) { const notes2 = new Set(faits.filter(f => f.k === k).map(f => f.l)), trous = []; let cur = [], c = 0;
          for (const l of bout.concat([{ n: -1 }])) { if (l.n === -1 || notes2.has(l.n)) { if (c >= RL.TROU && cur.length >= 8) trous.push(cur); cur = []; c = 0; } else { cur.push(l); c += ligneTexte(l).length + 1; } }
          if (trous.length) { enchaines++; const passage = trous.flat();
            const d2 = await memo(cle + '+', () => demande('lecture', LECT, pLecture(fiche(), k + 1, n, trous.map(t => t.map(ligneTexte).join('\n')).join('\n[…]\n'),
              [Math.max(4, Math.round(passage.reduce((x, l) => x + ligneTexte(l).length + 1, 0) / 450)), Math.max(8, Math.round(passage.reduce((x, l) => x + ligneTexte(l).length + 1, 0) / 330))], true, SUR), 'lecture', 3200, 'low'));
            if (d2) traite(passage, d2, k); } }
        return; }
      if (bout.length < 12) throw Object.assign(new Error('Groq n’a pas pu lire une partie du texte. Réessayez dans un moment.'), { clair: true });
      enchaines += 2; const mi = Math.floor(bout.length / 2);
      await lis(cle + 'a', bout.slice(0, mi), k); await lis(cle + 'b', bout.slice(mi), k); };
    const traite = (bout, d, k) => {
      const nums = new Set(bout.map(l => l.n));
      const base = faits.length;
      for (const f of tab(d.faits)) { const t = str(f.t); if (t.length < 8) continue;
        let l = ent(f.l); if (!nums.has(l)) { // G2 : numéro hors du morceau → la réplique la plus proche par les mots
          const mf = new Set(mots(t).filter(w => w.length > 4)); let best = null, bs = 0; for (const x of bout) { const s = mots(x.x).filter(w => mf.has(w)).length; if (s > bs) { bs = s; best = x; } } l = best ? best.n : bout[0].n; }
        const fx = { id: faits.length + 1, t, l, qui: str(f.qui).toUpperCase().slice(0, 1) || 'A', type: ['fait', 'opinion', 'souhait', 'cadre'].includes(f.type) ? f.type : 'fait', sujet: str(f.sujet) || 'Divers', poids: Math.max(1, Math.min(3, ent(f.poids) || 2)), doute: str(f.doute), k };
        faits.push(fx); sujetsVus.set(fx.sujet, (sujetsVus.get(fx.sujet) || 0) + 1); if (fx.type === 'cadre' && cadre.length < 6) cadre.push(fx.t); }
      for (const x of tab(d.memes)) if (str(x.ecrit) && str(x.cest) && plat(x.ecrit) !== plat(x.cest)) memes.push({ ecrit: str(x.ecrit), cest: str(x.cest) });
      for (const x of tab(d.corrections)) if (str(x.avant) && str(x.apres)) corrections.push({ avant: str(x.avant), apres: str(x.apres), l: ent(x.l) });
      for (const x of tab(d.citations)) if (str(x.texte).length > 15) citations.push({ texte: str(x.texte), l: ent(x.l) });
      for (const x of tab(d.roles)) if (str(x.lettre) && str(x.nom)) indices.push({ lettre: str(x.lettre).toUpperCase().slice(0, 1), nom: str(x.nom), role: x.role, indice: str(x.indice) });
      for (const x of tab(d.voix)) { const L = str(x.qui).toUpperCase().slice(0, 1); if (nums.has(ent(x.l)) && /^[JA-I]$/.test(L)) voix.set(ent(x.l), L); }
      fil = str(d.fil);
      // Les lettres corrigées d'après le sens servent aux étapes suivantes (contrôle, arbitrage) ; l'affichage de la transcription ne change pas.
      // Voix vérifiées d'avance (o.verifiees) : le jugement du modèle est seulement gardé (l.Ls : pour les citations, et dans le chantier
      // pour les propositions de moteur/voix-sens.js) ; les lettres envoyées ensuite ne changent pas.
      for (const l of bout) if (voix.has(l.n)) { if (SUR) l.Ls = voix.get(l.n); else l.L = voix.get(l.n); }
      const mesFaits = faits.slice(base);
      // 2. Contrôle, sur le modèle d'appoint, pendant la lecture du morceau suivant.
      if (mesFaits.length) controles.push(memo(`controle${bout[0].n}`, () => demande('controle', B,
        pControle(roleLettres().join(' ; '), mesFaits.map(f => `F${f.id} [${f.qui}, réplique ${f.l}] ${f.t}`).join('\n'), bout.map(ligneTexte).join('\n'), SUR), 'controle', 900, 'none', 0.1))
        .then(r => ({ k, r })).catch(e => { if (e && e.name === 'AbortError') throw e; notes.push('Une partie des contrôles n’a pas pu se faire.'); return { k, r: null }; }));
    };
    for (let k = 0; k < n; k++) await lis(`lecture${k}`, bouts[k], k);
    const ctrl = await Promise.all(controles); dbg.controles = ctrl.map(x => x.r && x.r.problemes);

    // ----- 3. Les corrections du contrôleur -----
    // Mesuré le 13 déc. 2026 (vrais appels) : les corrections de qwen dont la preuve est recopiée mot pour mot de la réplique étaient
    // justes (« hommage à Alvar Aalto, pardon, à Tadao Ando » ; « le magazine pour lequel elle écrit » → c'est la journaliste qui écrit) ;
    // l'arbitre prévu (gpt-oss-20b) les rendait au contraire douteuses ou fausses, et les contrôles du logiciel sur les mots absents
    // signalaient surtout de bons faits (noms épelés). D'où : correction appliquée seulement si la preuve est retrouvée (G5), sans arbitre.
    const parId = new Map(faits.map(f => [f.id, f])), ajoutes = [];
    const prouve = (l, preuve) => { const p = plat(preuve).replace(/[^a-z0-9' ]+/g, ' ').replace(/\s+/g, ' ').trim(); if (p.length < 8) return false;
      for (let d = -1; d <= 1; d++) { const x = parNum.get(l + d); if (x && plat(x.x).replace(/[^a-z0-9' ]+/g, ' ').replace(/\s+/g, ' ').includes(p)) return true; } return false; };
    let changes = 0;
    for (const { r } of ctrl) for (const p of tab(r && r.problemes)) {
      if (!prouve(ent(p.l), str(p.preuve))) continue;
      const f = parId.get(ent(p.f)), t = str(p.correct);
      if (p.genre === 'oubli' || !f) { if (t.length > 10 && !faits.some(x => plat(x.t) === plat(t))) { ajoutes.push({ id: faits.length + ajoutes.length + 1, t, l: ent(p.l), qui: 'A', type: 'fait', sujet: (faits.slice().sort((a, b) => Math.abs(a.l - ent(p.l)) - Math.abs(b.l - ent(p.l)))[0] || { sujet: 'Divers' }).sujet, poids: 2, doute: '', k: -1 }); changes++; } continue; }
      if (!t) { if (p.genre === 'invente') { f.supprime = true; changes++; } continue; }
      f.avant = f.avant || f.t; f.t = t; changes++; }
    faits.push(...ajoutes);
    const vivants = faits.filter(f => !f.supprime);
    // G15 (13 déc. 2026) : « cadre » est réservé à l'entretien et à l'article. Mesuré : « la fondation a pour mission… » noté « cadre » est
    // passé dans le chapeau, qui en a fait « un article destiné à la fondation ». Un « cadre » qui ne parle ni d'article ni d'entretien
    // redevient un fait ordinaire.
    const ARTICLE = /article|magazine|revue|journal|media|numero|pages?\b|parution|publi|entretien|interview|photo|reportage|rubrique|lecteur|redaction|legende|enregistr/;
    for (const f of vivants) if (f.type === 'cadre' && !ARTICLE.test(plat(f.t))) f.type = 'fait';
    // G14 (13 déc. 2026) : une année d'un fait doit se lire dans sa réplique ou ses voisines (10 avant, 3 après) ; dite seulement dans une
    // phrase coupée (« en 2000... ») ou seulement par le journaliste, elle n'est pas sûre. Mesuré : « acquis en 2000 » (phrase interrompue),
    // « en 2019 » (date avancée par la journaliste). Le fait garde l'année mais porte un doute : la rédaction l'écrit avec prudence et
    // « À vérifier » le cite. Seulement les années : les autres nombres sont souvent écrits en lettres ou en morceaux (« entre 15 et 25 000 »).
    const chiffres = t => plat(t).match(/\b(?:19|20)\d\d\b/g) || [];
    for (const f of vivants) { if (f.doute) continue;
      const pres = Array.from({ length: 14 }, (_, i) => parNum.get(f.l - 10 + i)).filter(Boolean);
      for (const x of chiffres(f.t)) { const ou = pres.filter(l => chiffres(l.x).includes(x));
        if (!ou.length) { f.doute = `${x} ne se lit pas dans la réplique ${f.l} ni autour`; break; }
        if (ou.every(l => { const t = plat(l.x), i = t.lastIndexOf(x); return /(?:\.\.|--|…|-)\s*$/.test(t) && t.length - i - x.length < 15; })) { f.doute = `« ${x} » dit dans une phrase coupée`; break; }
        if (ou.every(l => l.L === 'J') && /^\d{4}$/.test(x)) { f.doute = `${x} : date dite par le journaliste`; break; } } }
    dbg.corriges = faits.filter(f => f.avant || f.supprime || f.k === -1).map(f => ({ l: f.l, avant: f.avant, apres: f.supprime ? '(supprimé)' : f.t }));

    // ----- 4. Noms et rôles -----
    const comptes = new Map(), exemple = new Map();
    for (const l of lignes) for (const m of l.x.matchAll(/(?<=[\p{L},;] |[\p{L}]['’])(\p{Lu}[\p{L}-]{2,}(?: (?:de |du |des |van |von |le |la )?\p{Lu}[\p{L}-]+)*)/gu)) {
      const w = m[1]; if (COURANTS.has(plat(w))) continue; comptes.set(w, (comptes.get(w) || 0) + 1); if (!exemple.has(w)) exemple.set(w, l); }
    for (const x of memes) for (const w of [x.ecrit, x.cest]) if (!comptes.has(w)) comptes.set(w, 0);
    for (const w of epeles(lignes)) comptes.set(w + ' (épelé)', 1);
    const tous = [...comptes.keys()], groupe = new Map(), racine = w => { while (groupe.get(w) !== w) w = groupe.get(w); return w; };
    tous.forEach(w => groupe.set(w, w));
    const unir = (a, b) => { const x = racine(a), y = racine(b); if (x !== y) groupe.set(y, x); };
    for (let i = 0; i < tous.length; i++) for (let k2 = i + 1; k2 < tous.length; k2++) { const a = plat(tous[i].replace(' (épelé)', '')), b = plat(tous[k2].replace(' (épelé)', ''));
      if (a === b || (a.length >= 5 && b.length >= 5 && a[0] === b[0] && dist(a, b) <= 2)) unir(tous[i], tous[k2]); }
    for (const x of memes) if (comptes.has(x.ecrit) && comptes.has(x.cest)) unir(x.ecrit, x.cest);
    const grp = new Map(); for (const w of tous) { const r = racine(w); if (!grp.has(r)) grp.set(r, []); grp.get(r).push(w); }
    const multiples = [...grp.values()].filter(g => g.length > 1 || g.some(w => / \(épelé\)$/.test(w)));
    const seuls = [...grp.values()].filter(g => g.length === 1 && !/ \(épelé\)$/.test(g[0])).map(g => g[0]).sort((a, b) => comptes.get(b) - comptes.get(a));
    const txtGroupes = multiples.slice(0, 40).map(g => g.map(w => `${w} ×${comptes.get(w)}${exemple.has(w) ? ` (${exemple.get(w).n} : « ${coupe(exemple.get(w).x.slice(Math.max(0, exemple.get(w).x.indexOf(w) - 50)), 110)} »)` : ''}`).join(' | ')).join('\n');
    // G13 (13 déc. 2026) : le prénom de la personne interviewée. Mesuré : il n'était dit qu'une fois, par la journaliste qui l'interpelle
    // (« Prénom, moi, je… »), dans une réplique dont la voix était fausse, et le résumé écrivait « la personne interviewée », puis « elle »,
    // puis « il ». Le logiciel cherche les interpellations (« Mot, » en tête de phrase, quelle que soit la voix : elle est souvent fausse) :
    // un mot à majuscule jamais écrit en minuscules ailleurs, qui n'est ni le nom du journaliste, ni un impératif (« Tenez, », « Écoutez, » :
    // finale -ez, -ons) ni une interjection courante.
    const autres = [...new Set(lignes.filter(l => l.L !== 'J').map(l => l.L))], appels = new Map();
    if (autres.length === 1) { const tout = lignes.map(l => l.x).join('\n'), nomJs = new Set(mots(qui.J || ''));
      for (const l of lignes) for (const m of l.x.matchAll(/(?:^|[.!?…]\s+)(\p{Lu}\p{Ll}{2,}(?:-\p{Lu}\p{Ll}+)?),/gu)) {
        const w = m[1]; if (COURANTS.has(plat(w)) || INTERPELLE.test(plat(w)) || nomJs.has(plat(w)) || new RegExp(`(?<![\\p{L}])${w.toLowerCase()}(?![\\p{L}])`, 'u').test(tout)) continue;
        // Vouvoiement juste après (« Prénom, je ne suis pas dans votre tête… ») : c'est à l'interlocuteur de l'entretien qu'on parle ; « Paul,
        // retrouve-moi… » (tutoiement, un tiers) ou une phrase dans une autre langue sont écartés. Essai réel du 13 déc. : la liste des noms
        // (gpt-oss-120b), à qui l'on donnait les candidats, ne tranchait pas ; cette règle trouve le bon et écarte les deux autres.
        const apres = plat(l.x.slice(l.x.indexOf(w + ',') + w.length + 1).slice(0, 90)); if (!/\b(?:vous|votre|vos)\b/.test(apres) || /\b(?:tu|te|toi|ton|ta|tes)\b/.test(apres)) continue;
        const a = appels.get(w) || { n: 0, l: l.n, x: coupe(l.x.slice(Math.max(0, l.x.indexOf(w + ',') - 40)), 110) }; a.n++; appels.set(w, a); } }
    // Un nom cité ailleurs plus souvent qu'il n'est lancé en interpellation est un sujet de conversation (un architecte, un lieu), pas un prénom.
    for (const [w, a] of appels) if ((lignes.map(l => l.x).join(' ').match(new RegExp(`(?<![\\p{L}])${w}(?![\\p{L}])`, 'gu')) || []).length > 2 * a.n) appels.delete(w);
    // Un seul candidat : imposé plus bas si la liste des noms n'en donne aucun ; plusieurs : donnés comme indices, sans rien imposer.
    const cands = [...appels.entries()].sort((a, b) => b[1].n - a[1].n).slice(0, 3), appel1 = cands.length === 1 ? cands[0] : null;
    for (const [w, a] of cands) indices.push({ lettre: '?', nom: w, role: 'à trancher', indice: `quelqu’un est interpellé « ${w} » (réplique ${a.l} : « ${a.x} ») : est-ce la personne interviewée ?` });
    const dN = await memo('noms', () => demande('noms', A, pNoms([...new Set(indices.map(x => `${x.lettre} : ${x.nom} (${x.role}) — ${x.indice}`).concat(roleLettres()))].slice(-14).join('\n') || 'aucun',
      corrections.map(c => `« ${c.avant} » → « ${c.apres} » (réplique ${c.l})`).join('\n') || 'aucune', txtGroupes || 'aucun',
      seuls.slice(0, 120).map(w => `${w} ×${comptes.get(w)}`).join(', ') || 'aucun'), 'noms', 4200, 'low', 0.1)) || { noms: [], roles: [] };
    const noms = tab(dN.noms).map(x => ({ retenu: str(x.retenu), propose: !!x.propose, variantes: [...new Set(tab(x.variantes).map(v => str(v).replace(/ \(épelé\)$/, '').replace(/[-–]+$/, '')))].filter(v => v && !epele(v) && plat(v) !== plat(str(x.retenu)) && !plat(str(x.retenu)).includes(plat(v))), est: str(x.est), doute: str(x.doute) })).filter(x => x.retenu);
    const roles = {}; for (const x of tab(dN.roles)) { const L = str(x.lettre).toUpperCase().slice(0, 1); const acc = x.accord === 'il' || x.accord === 'elle' ? `, « ${x.accord} »` : ''; if (L && str(x.nom) && !/inconnu|non précisé|non nommé|^\?$/i.test(x.nom)) roles[L] = `${str(x.nom)} (${str(x.role)}${acc})`; else if (L && acc) roles[L] = `nom inconnu, écrire « ${L === 'J' ? 'le journaliste' : 'la personne interviewée'} » (${str(x.role) || 'rôle inconnu'}${acc})`; }
    // Le prénom trouvé par G13 est imposé si la liste des noms n'en donne aucun, et signalé dans « À vérifier ».
    if (appel1 && !/^Interlocuteur \d+$|^$/.test(qui.J || '')) { const L = autres[0], v = roles[L] || ''; if (!v || /^nom inconnu|personne interview|interviewé\b.*\(/i.test(v.split('(')[0]) || /^(la personne|l.interview)/i.test(v)) {
      const acc = (v.match(/« (il|elle) »/) || [])[0]; roles[L] = `${appel1[0]} (interviewé${acc ? ', ' + acc : ''})`; }
    }
    for (const [w, a] of cands) if (autres.length === 1 && plat((roles[autres[0]] || '').split(' (')[0]) === plat(w)) notes.push(`Prénom de la personne interviewée : « ${w} », entendu ${a.n === 1 ? "une seule fois" : a.n + " fois"}, quand on l’interpelle (réplique ${a.l}) ; à vérifier.`);
    const nomA = autres.length === 1 && roles[autres[0]] && !/^nom inconnu/.test(roles[autres[0]]) ? roles[autres[0]].split(' (')[0] : '';
    const txtRoles = Object.keys(roles).length ? Object.entries(roles).map(([L, v]) => `${L} = ${v}`).join(' ; ') : roleLettres().join(' ; ');
    // Les variantes à majuscule sont remplacées par l'écriture retenue dans les faits ; les corrections dites pendant l'interview aussi.
    const remplace = t => { for (const x of noms) for (const v of x.variantes) if (/^\p{Lu}/u.test(v) && v.length >= 3 && !plat(x.retenu).includes(plat(v)) && !t.includes(x.retenu)) t = t.replace(new RegExp(`(?<![\\p{L}])${v.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}])`, 'gu'), x.retenu); return t; };
    for (const f of vivants) { f.t = remplace(f.t); f.sujet = remplace(f.sujet);
      if (nomA && !/^la personne|^l.interview/i.test(nomA)) f.t = f.t.replace(/\b([Ll])a personne interviewée\b|\b([Ll])[’']interviewée?\b/g, nomA);
      // Un fait de la personne interviewée qui commence par le mauvais pronom (mesuré : « Elle se déclare… » puis « il ») : le nom à la place.
      const accA = autres.length === 1 && ((roles[autres[0]] || '').match(/« (il|elle) »/) || [])[1];
      if (accA && f.qui === autres[0]) f.t = f.t.replace(accA === 'il' ? /^Elle /u : /^Il /u, (nomA && !/^la personne|^l.interview/i.test(nomA) ? nomA : 'La personne interviewée') + ' '); }
    for (const c of corrections) if (/\p{Lu}/u.test(c.apres) && c.avant.length >= 4) for (const f of vivants) if (f.l < c.l && f.t.includes(c.avant)) { f.t = f.t.split(c.avant).join(c.apres);
      // Essai réel du 13 déc. : « en hommage à X et Y » (les deux versions notées) devenait « à Y et Y ».
      const e = c.apres.replace(/[.*+?^${}()|[\]\\]/g, '\\if (f.l < c.l && f.t.includes(c.avant)) f.t = f.t.split(c.avant).join(c.apres);'); f.t = f.t.replace(new RegExp(`${e}(?:,| et| ou| puis) ${e}`, 'g'), c.apres); }

    // ----- 5. Plan par sujets -----
    const pourPlan = vivants.filter(f => f.type !== 'cadre' && f.type !== 'souhait');
    const sujets = []; { const m = new Map(); for (const f of pourPlan) { const key = plat(f.sujet); if (!m.has(key)) { m.set(key, { titre: f.sujet, faits: [] }); sujets.push(m.get(key)); } m.get(key).faits.push(f); } }
    // Citations : gardées seulement si elles sont MOT POUR MOT dans une réplique (G6) ; le numéro de réplique est celui où on les trouve.
    const net = x => plat(x).replace(/[«»“”"—–…]/g, ' ').replace(/[^a-z0-9' ]+/g, ' ').replace(/\s+/g, ' ').trim();
    const candCit = []; { const vus = new Set(); for (const c of citations) { const k2 = net(c.texte); if (k2.length < 15 || vus.has(k2)) continue;
      const l = parNum.get(c.l) && net(parNum.get(c.l).x).includes(k2) ? parNum.get(c.l) : lignes.find(x => net(x.x).includes(k2)); if (!l) continue;
      vus.add(k2); candCit.push({ texte: str(c.texte).replace(/^[«“"\s]+|[»”"\s]+$/g, ''), l: l.n }); } }
    const sujetsTexte = (nTop, L) => sujets.map((s, i) => { const top = s.faits.slice().sort((a, b) => b.poids - a.poids).slice(0, Math.min(nTop, s.faits.length > 6 ? 3 : 2));
      return `S${i + 1}. ${s.titre} — ${s.faits.length} faits, poids ${s.faits.reduce((t, f) => t + f.poids, 0)}, répliques ${s.faits[0].l}–${s.faits[s.faits.length - 1].l}${top.length ? ' : ' + top.map(f => coupe(f.t, L)).join(' / ') : ''}`; }).join('\n');
    // Mesuré le 13 déc. 2026 (90 min, 93 sujets) : avec 12 000 caractères de sujets et la réflexion « medium », le plan a échoué deux fois
    // (49 s chacune, JSON refusé). Liste plus courte (8 000 caractères au plus) et réflexion « low » : voir notation-groq.md.
    let txtSujets = ''; for (const [nTop, L] of [[2, 90], [1, 80], [1, 50], [0, 0]]) { txtSujets = sujetsTexte(nTop, L); if (txtSujets.length <= 8000) break; }
    let dP = await memo('plan', () => demande('plan', A, pPlan(o.mots, txtRoles, txtSujets, candCit.slice(0, 15).map((c, i) => `C${i + 1}. « ${coupe(c.texte, 180)} »`).join('\n') || '(aucune)'), 'plan', 3000, 'low', 0.2));
    // G7 : chaque sujet dans une section et une seule ; un sujet oublié rejoint la section de son voisin le plus proche (ordre de lecture).
    let sections = tab(dP && dP.sections).map(s => ({ titre: str(s.titre), sujets: [...new Set(tab(s.sujets).map(ent).filter(x => x >= 1 && x <= sujets.length))] })).filter(s => s.titre && s.sujets.length);
    // Plan impossible : les sujets, dans l'ordre de l'interview, sont réunis en 4 à 8 parties de poids égal, titrées par leur sujet le plus lourd.
    if (!sections.length) { notes.push('Le plan par thèmes n’a pas pu se faire : les parties suivent l’ordre de l’interview.');
      const poids = sujets.map(x => x.faits.reduce((t, f) => t + f.poids, 0)), total = poids.reduce((a, b) => a + b, 0) || 1, k = Math.max(1, Math.min(8, Math.max(4, Math.round(o.mots / 250)), sujets.length));
      let cur = [], acc = 0; sujets.forEach((x, i) => { cur.push(i + 1); acc += poids[i]; if (acc >= total * (sections.length + 1) / k && sections.length < k - 1 || i === sujets.length - 1) { const lourd = cur.slice().sort((a, b) => poids[b - 1] - poids[a - 1])[0]; sections.push({ titre: sujets[lourd - 1].titre, sujets: cur }); cur = []; } }); }
    const place = new Map(); sections.forEach((s, i) => s.sujets = s.sujets.filter(x => place.has(x) ? false : (place.set(x, i), true)));
    const ecartes = new Set(tab(dP && dP.ecartes).map(ent));
    sujets.forEach((s, i) => { const x = i + 1; if (place.has(x)) return; if (ecartes.has(x) && !s.faits.some(f => f.poids === 3)) return;
      let best = 0, bd = Infinity; sections.forEach((sec, si) => sec.sujets.forEach(y => { const d = Math.abs(y - x); if (d < bd) { bd = d; best = si; } })); sections[best].sujets.push(x); place.set(x, best); });
    sections = sections.filter(s => s.sujets.length);
    const choixCit = tab(dP && dP.citations).map(x => candCit[ent(x) - 1]).filter(Boolean);

    // ----- 6. Rédaction par groupes ; 7. relecture ; 8. correction -----
    const souhaits = vivants.filter(f => f.type === 'souhait'), cadres = vivants.filter(f => f.type === 'cadre');
    const tout = [{ n: 0, titre: '', faits: cadres.concat(pourPlan.filter(f => f.poids === 3).slice(0, 3)) }]
      .concat(sections.map((s, i) => ({ n: i + 1, titre: s.titre, faits: s.sujets.flatMap(x => sujets[x - 1].faits).sort((a, b) => a.l - b.l) })));
    if (souhaits.length) tout.push({ n: sections.length + 1, titre: 'Ses souhaits pour l’article', faits: souhaits });
    const poidsTotal = tout.slice(1).reduce((t, s) => t + s.faits.reduce((u, f) => u + f.poids, 0), 0) || 1;
    tout.forEach(s => { s.mots = s.n === 0 ? 70 : Math.max(50, Math.round(o.mots * s.faits.reduce((u, f) => u + f.poids, 0) / poidsTotal / 10) * 10); });
    const ligneFait = f => `F${f.id} [${f.qui}, poids ${f.poids}] ${f.t}${f.doute ? ` [doute : ${f.doute}]` : ''}`;
    const groupes = []; { let g = [], gm = 0, gc = 0;
      for (const s of tout) { const c = s.faits.reduce((t, f) => t + ligneFait(f).length + 1, 0);
        if (g.length && (gm + s.mots > 520 || gc + c > 7800)) { groupes.push(g); g = []; gm = 0; gc = 0; }
        g.push(s); gm += s.mots; gc += c; }
      if (g.length) groupes.push(g); }
    const txtNoms = noms.slice(0, 30).map(x => `${x.retenu}${x.doute ? ` (${x.doute})` : ''}`).join(' ; ') || 'voir les faits';
    const txtPlan = tout.map(s => `${s.n}. ${s.n === 0 ? 'Chapeau' : s.titre}`).join(' | ');
    enchaines += Math.max(0, groupes.length - 3); suivi();
    const ecrit = new Map(), relectures = [];
    for (let gi = 0; gi < groupes.length; gi++) { const g = groupes[gi];
      const d = await memo(`redaction${gi}`, () => demande('redaction', A, pRedaction(txtRoles, txtNoms, txtPlan, g.map(s => `Section ${s.n}${s.n === 0 ? ' (chapeau)' : ` « ${s.titre} »`} (environ ${s.mots} mots)\n${s.faits.map(ligneFait).join('\n')}`).join('\n\n')),
        'redaction', Math.round(g.reduce((t, s) => t + s.mots, 0) * 2.6) + 1500, 'low', 0.4));
      for (const s of g) { const r = tab(d && d.sections).find(x => ent(x.n) === s.n);
        const par = tab(r && r.paragraphes).map(p => ({ texte: str(p.texte), faits: tab(p.faits).map(ent) })).filter(p => p.texte);
        ecrit.set(s.n, par.length ? par : null); }
      // G10 : section vide → refaite seule une fois ; sinon ses faits importants mis bout à bout.
      for (const s of g) if (!ecrit.get(s.n)) { const d2 = await memo(`redaction${gi}-${s.n}`, () => demande('redaction', A, pRedaction(txtRoles, txtNoms, txtPlan, `Section ${s.n} « ${s.titre} » (environ ${s.mots} mots)\n${s.faits.map(ligneFait).join('\n')}`), 'redaction', s.mots * 3 + 1500, 'low', 0.4));
        const r = tab(d2 && d2.sections)[0], par = tab(r && r.paragraphes).map(p => ({ texte: str(p.texte), faits: tab(p.faits).map(ent) })).filter(p => p.texte);
        ecrit.set(s.n, par.length ? par : (notes.push(`La section « ${s.titre} » n’a pas pu être rédigée : ses faits sont donnés tels quels.`), [{ texte: s.faits.filter(f => f.poids >= 2).map(f => f.t).join(' '), faits: [] }])); }
      // 7. Relecture du groupe par le modèle d'appoint (pendant la rédaction du groupe suivant).
      const texteG = g.map(s => (ecrit.get(s.n) || []).map((p, i) => `P${s.n}.${i + 1} ${p.texte}`).join('\n')).join('\n');
      relectures.push(memo(`relecture${gi}`, () => demande('relecture', B, pRelecture(txtRoles, g.flatMap(s => s.faits).map(ligneFait).join('\n'), texteG), 'relecture', 900, 'none', 0.1)).catch(e => { if (e && e.name === 'AbortError') throw e; return null; }).then(r => ({ g, r }))); }
    const rel = await Promise.all(relectures); dbg.relectures = rel.map(x => x.r && x.r.problemes);
    // G8, G11 (logiciel) : nombres absents des faits de la section ; nom du journaliste hors du chapeau et des souhaits.
    const nomJ = plat((qui.J || '').split(' ')[0]);
    const signales = new Map(); const signale = (n, p) => { if (!signales.has(n)) signales.set(n, []); signales.get(n).push(p); };
    for (const { g, r } of rel) for (const p of tab(r && r.problemes)) { const m = str(p.p).match(/(\d+)\.(\d+)/); if (!m) continue; const s = g.find(x => x.n === +m[1]); if (!s) continue;
      const par = (ecrit.get(s.n) || [])[+m[2] - 1]; const ex = str(p.extrait);
      if (p.genre !== 'oubli' && (!par || !ex || !plat(par.texte).includes(plat(ex)))) continue;   // G5 : extrait introuvable → jeté
      signale(s.n, { p: str(p.p), genre: p.genre, extrait: ex, dire: str(p.dire), f: ent(p.f) }); }
    for (const s of tout) { const pars = ecrit.get(s.n) || [], zone = plat(s.faits.map(f => f.t).join(' ')).replace(/(\d)[\s  .](?=\d{3}\b)/g, '$1');
      pars.forEach((p, i) => { const t = plat(p.texte).replace(/(\d)[\s  .](?=\d{3}\b)/g, '$1');
        for (const x of t.match(/\d+/g) || []) if (!zone.includes(x)) signale(s.n, { p: `${s.n}.${i + 1}`, genre: 'invente', extrait: x, dire: 'ce nombre n’est dans aucun fait de la section', f: 0 });
        if (nomJ && nomJ.length > 2 && s.n !== 0 && s.titre !== 'Ses souhaits pour l’article' && new RegExp(`\\b${nomJ}\\b`).test(t)) signale(s.n, { p: `${s.n}.${i + 1}`, genre: 'personne', extrait: qui.J.split(' ')[0], dire: 'le journaliste n’apparaît que dans le chapeau : vérifier à qui revient ce fait', f: 0 }); }); }
    dbg.signales = [...signales.entries()];
    const aCorriger = [...signales.entries()].filter(([, ps]) => ps.some(p => p.genre !== 'oubli') || ps.length >= 2).sort((a, b) => b[1].length - a[1].length).slice(0, 3);
    const restants = [];
    for (const [sn, ps] of signales) if (!aCorriger.some(([x]) => x === sn)) restants.push(...ps.filter(p => p.genre !== 'oubli').map(p => ({ s: sn, ...p })));
    if (aCorriger.length) { enchaines += aCorriger.length; suivi(); }
    for (const [sn, ps] of aCorriger) { const s = tout.find(x => x.n === sn), pars = ecrit.get(sn) || [];
      const d = await memo(`correction${sn}`, () => demande('correction', A, pCorrection(txtRoles, s.faits.map(ligneFait).join('\n'), pars.map((p, i) => `P${sn}.${i + 1} ${p.texte}`).join('\n'),
        ps.map((p, i) => `${i + 1}. [${p.p}, ${p.genre}] ${p.extrait ? `« ${p.extrait} » ` : ''}→ ${p.dire || 'à supprimer'}`).join('\n')), 'correction', Math.round(s.mots * 2.8) + 1500, 'low', 0.2));
      const par = tab(d && d.paragraphes).map(p => ({ texte: str(p.texte), faits: tab(p.faits).map(ent) })).filter(p => p.texte);
      if (par.length) ecrit.set(sn, par); else restants.push(...ps.map(p => ({ s: sn, ...p }))); }

    // ----- 9. Assemblage et « À vérifier » (logiciel) -----
    const sortie = tout.map(s => ({ titre: s.n === 0 ? '' : s.titre, paragraphes: (ecrit.get(s.n) || []).map(p => p.texte.replace(/«\s*([^»]{25,}?)\s*»/g, (m, c) => lignes.some(l => plat(l.x).includes(plat(c).replace(/[.,;:!?…]+$/, ''))) ? m : c)) })).filter(s => s.paragraphes.length);
    const av = [];
    for (const x of noms) { if (x.propose) av.push(`Orthographe proposée, absente de la transcription : ${x.retenu}${x.variantes.length ? ` (entendu : ${x.variantes.slice(0, 3).join(', ')})` : ''}.`);
      else if ((x.doute && !/^(sûr|aucun|ok|confusion possible.*)?$/i.test(x.doute)) || x.variantes.length) av.push(`${x.retenu}${x.variantes.length ? ` (transcrit aussi : ${x.variantes.slice(0, 3).join(', ')})` : ''}${x.doute ? ` : ${x.doute}` : ''}.`); }
    const avN = av.splice(0, av.length); if (avN.length) av.push('Noms : ' + avN.slice(0, 10).map(x => x.replace(/\.$/, '')).join(' ; ') + '.');
    for (const c of corrections.filter(c => !epele(c.avant) && plat(c.avant) !== plat(c.apres)).slice(0, 4)) av.push(`Corrigé pendant l’interview (réplique ${c.l}) : « ${c.avant} » devient « ${c.apres} ».`);
    for (const f of vivants.filter(f => f.doute && f.poids >= 2 && f.type !== 'cadre' && !/orthographe|corrig|correction/i.test(f.doute)).slice(0, 5)) av.push(`Réplique ${f.l} : ${coupe(f.t, 120)} (${f.doute}).`);
    for (const p of restants.slice(0, 3)) av.push(`À relire dans « ${(tout.find(x => x.n === p.s) || {}).titre || 'chapeau'} » : ${p.extrait ? `« ${p.extrait} » — ` : ''}${p.dire || p.genre}.`);
    for (const x of [...new Set(notes)]) av.push(x);
    if (av.length && sortie.length) sortie.push({ titre: 'À vérifier', paragraphes: av.slice(0, 12).map(x => '– ' + x) });
    return { sections: sortie, citations: (choixCit.length ? choixCit : candCit.slice(0, 3)).map(c => { const pl = parNum.get(c.l) || {}, L = pl.Ls || pl.L; return { texte: c.texte, l: c.l, L, s: L && L !== 'J' ? voixDe[L] : null }; }), roles, voix: voixDe, noms, faits: vivants, journal, chantier: ch,
      mesures: { morceaux: n, faits: faits.length, supprimes: faits.length - vivants.length, ajoutes: ajoutes.length, changes, secondes: Math.round((Date.now() - t0) / 1000) } };
  };
  // 13 déc. 2026 : les voix comptent aussi (une voix corrigée entre deux essais : les lectures faites avec l'ancienne ne sont pas reprises).
  RL.empreinte = lignes => { let h = 5381; for (const l of lignes) { for (let i = 0; i < l.brut.length; i++) h = ((h << 5) + h + l.brut.charCodeAt(i)) | 0; h = ((h << 5) + h + (l.s + 1)) | 0; } return lignes.length + ':' + (h >>> 0).toString(36); };

  RL._pControle = pControle; RL._pLecture = pLecture; RL._SCHEMAS = SCHEMAS;   // pour les essais
  if (typeof module !== 'undefined' && module.exports) module.exports = RL; else racine.ResumeLong = RL;
})(typeof window !== 'undefined' ? window : this);
