'use strict';
// 8 déc. 2026 (essai de l'utilisateur sur le Mac) : NotReadableError (« The requested file could not be read… ») = le système ne donne pas le
// fichier choisi : déplacé ou renommé après le choix (par exemple rangé ailleurs à la main), ou pas encore entièrement là.
// Relecture Fable : un fichier déplacé donne plutôt NotFoundError ; les deux sont traités. Sur l'ordinateur, la piste de l'autorisation
// de Chrome (macOS), si l'erreur revient. (L'outil de rangement vers le Bureau a été retiré le 10 déc. 2026 : tout reste dans Téléchargements.)
const PAS_LU = e => !!e && (e.name === 'NotReadableError' || e.name === 'NotFoundError');
// 8 déc. 2026 (essai de l'utilisateur, demande) : sur le Mac, la cause trouvée était l'autorisation de Chrome sur le Bureau (import réussi depuis le
// dossier personnel, puis depuis le Bureau une fois « Fichiers et dossiers » coché) : le message donne d'abord cette marche à suivre.
const illisibleTexte = () => typeof PHONE !== 'undefined' && !PHONE
  ? 'L’appli n’a pas pu lire ce fichier. Sur le Mac, c’est souvent une autorisation qui manque à Chrome : ouvrez Préférences Système › Sécurité et confidentialité › onglet Confidentialité › Fichiers et dossiers (sur les Mac récents : Réglages Système › Confidentialité et sécurité › Fichiers et dossiers), puis sous Google Chrome, cochez le dossier où se trouve le fichier (Bureau, Téléchargements…). Quittez l’appli (Cmd + Q), rouvrez-la et importez de nouveau. Autre solution : copiez le fichier dans votre dossier personnel, puis choisissez-le là (touches Cmd + Maj + H dans la fenêtre de choix). Si le fichier a été déplacé après l’avoir choisi, choisissez-le à nouveau, là où il se trouve maintenant.'
  : 'L’appli n’a pas pu lire ce fichier : il a peut-être été déplacé après l’avoir choisi, ou il n’est pas encore entièrement arrivé. Choisissez-le à nouveau, là où il se trouve maintenant.';
// SAUVEGARDE — 7 déc. 2026 (demande) : « Sauvegarder une copie » (iPhone ET ordinateur) fabrique UN « fichier d'interview »,
// <sujet>_<date>.zip (extension : Sauve.EXT), qui voyage dans les deux sens iPhone ↔ ordinateur. 10 déc. 2026 (demande) : le Word
// mis en page presse est DEDANS, plus de LISEZ-MOI, le son s'appelle « Bande son », plus aucun bouton Word.
// (Du 7 déc. au matin jusqu'à ce changement, la copie était un Word puis le son : ces Word restent lus, voir Sauve.fromWord.)
//
// FORMAT DU FICHIER (version 2 ; la version 1 se lit toujours) — archive ZIP ordinaire, SANS compression :
//   Fiche technique.json (avant le 10 déc. 2026 : interview.json)  { format: "a-voix-haute-interview", version: 2, savedAt, hash, parent, interview: {...}, audio: [ { part, file, type, size, crc } ] }
//   <sujet>_<date>_texte.docx   le texte en Word (s'il y a du texte ; ignoré à l'import)
//   Bande son.m4a, Bande son 2.m4a…  un fichier par partie du son (extension selon le type : .m4a, .webm…). Avant le 10 déc. : LISEZ-MOI.txt en
//   premier et son-1.m4a, son-2.m4a… : ces fichiers se lisent toujours (noms des sons dans audio[].file).
// « interview » = toute l'interview (sujet, lieu, noms des voix, passages avec leurs mots `w`, chapitres, repères, résumés, photo,
// relue…), sauf `partial` (transcription en cours), `backup` (état de la copie), `wordBases` (dernier Word exporté) et `echange`
// (voir ci-dessous), propres à l’appareil. Hors empreinte (Sauve.clean ne les garde pas) ; à l’import, le `wordBases` d’ici est gardé.
// `hash`   : empreinte du contenu (Sauve.empreinte, calculée sur la fiche nettoyée par Sauve.clean) : la même sur les deux appareils.
// `parent` : empreinte de l'interview au dernier échange (gardée sur l'appareil dans rec.echange, hors empreinte). Elle dit de quelle
//            version le fichier descend : à l'import, une interview non modifiée ici et dont le fichier descend est mise à jour sans question.
// Jamais de clé ni de réglage dans ce fichier (vérifié à la fabrication).
// Le fichier est construit par morceaux (Blob) : le son n'est jamais recopié en entier en mémoire une deuxième fois.
// À la reprise, la taille et la somme de contrôle (CRC32) de chaque son sont vérifiées : un fichier coupé ou abîmé est refusé.
const Sauve = {
  FORMAT: 'a-voix-haute-interview', VERSION: 2,
  // 7 déc. 2026 (demande) : extension du fichier d'interview. Une seule ligne à changer pour passer à 'avh' ; la lecture accepte .zip et .avh.
  EXT: 'zip',
  BIG: 150e6,            // au-delà (somme des fichiers), « tout sauvegarder » se fait une interview par fichier
  est: null, persisted: null, sizes: new Map(), measuredAt: 0, measuring: false,
  working: null, fromSettings: false, say: '', note: '', noteId: null, ready: null, restoreNote: null,

  // ---------- Empreinte : sert à savoir si l'interview a changé depuis la dernière sauvegarde ----------
  hash(text) {
    let a = 0xdeadbeef, b = 0x41c6ce57;
    for (let i = 0; i < text.length; i++) { const c = text.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); }
    a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
    b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
    return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
  },
  stamp: rec => Sauve.hash(JSON.stringify([rec.meta, rec.names, rec.segs, rec.marks, rec.lang, rec.ai, rec.fav, rec.ready, rec.photo, rec.ms, (rec.parts || []).map(p => [p.type, p.ms]), ...(rec.journaliste !== undefined || rec.quiOk ? [rec.journaliste, !!rec.quiOk] : [])])),   // 10 déc. 2026 : journaliste / quiOk comptés seulement s'ils existent (anciennes marques inchangées)
  status: rec => !rec.backup ? 'none' : rec.backup.stamp === Sauve.stamp(rec) ? 'ok' : 'changed',
  // 11 déc. 2026 (demande) : plus de favoris. rec.fav reste dans stamp (ci-dessus) pour que les marques de copie déjà notées restent valables ; il n'est plus ni exporté, ni importé, ni affiché.
  mark4: rec => Sauve.status(rec),   // toutes les interviews ont leur nuage (3 déc. 2026, demande)
  when: ms => new Date(ms).toLocaleString('fr-FR', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }),
  label(rec) {
    const s = Sauve.status(rec);
    // L'appli remet un fichier ; elle ne peut pas savoir s'il a vraiment été rangé. Seule une reprise le prouve.
    return s === 'none' ? 'Dans l’application' : s === 'changed' ? `Modifiée depuis la sauvegarde du ${Sauve.when(rec.backup.at)}`
      // 7 déc. 2026 (demande) : sur l’ordinateur, la phrase pensée pour l’iPhone est remplacée (selon, moteur/ecrans.js).
      : rec.backup.how === 'restored' ? `Reprise d’un fichier du ${Sauve.when(rec.backup.at)}`
      // 9 déc. 2026 : copie automatique dans le dossier choisi (Auto, en fin de fichier) : le logiciel l'a écrite lui-même.
      : rec.backup.how === 'auto' ? `Copie automatique dans « ${rec.backup.dossier || 'votre dossier'} » le ${Sauve.when(rec.backup.at)}` : `Copie ${rec.backup.how === 'saved' ? 'enregistrée' : rec.backup.how === 'downloaded' ? 'téléchargée' : selon('remise à l’iPhone', 'partagée')} le ${Sauve.when(rec.backup.at)} · à vérifier`;
  },
  // Rappel affiché avant de supprimer une interview
  // (l'appli sait qu'un fichier a été remis à l'iPhone, jamais par quel chemin ni s'il est arrivé)
  delNote: rec => Sauve.status(rec) === 'none' ? 'Aucune copie de sauvegarde n’a été envoyée depuis l’appli.' : Sauve.status(rec) === 'changed' ? `Elle a été modifiée depuis la copie du ${Sauve.when(rec.backup.at)}.` : `Il existe une copie du ${Sauve.when(rec.backup.at)} : vérifiez que vous l’avez bien, l’appli ne peut pas le voir.`,
  mo: bytes => bytes >= 1e9 ? `${(bytes / 1e9).toFixed(1).replace('.', ',')} Go` : bytes >= 1e7 ? `${Math.round(bytes / 1e6)} Mo` : `${Math.max(0.1, bytes / 1e6).toFixed(1).replace('.', ',')} Mo`,
  live: rec => !!(Micro.r && !Micro.r.closed && Micro.r.interview.id === rec.id),
  mine: () => DATA.filter(d => d.rec && d.rec.parts.length).map(d => d.rec),

  // ---------- Place ----------
  async init() {
    try { if (navigator.storage && navigator.storage.persist) Sauve.persisted = (await navigator.storage.persisted()) || (await navigator.storage.persist()); } catch (e) { Sauve.persisted = null; }
    Sauve.refresh();
    Auto.init();   // 9 déc. 2026 : copie automatique dans un dossier (Mac), en fin de fichier
  },
  async refresh() {
    if (Sauve.measuring || !Base.db) return;
    Sauve.measuring = true;
    try {
      const sizes = new Map();
      for (const rec of DATA.map(d => d.rec).filter(Boolean)) {
        // Le poids de chaque partie est noté à l'écriture. Le son d'une ancienne interview n'est relu qu'une seule fois, pour le noter.
        let measured = false;
        for (const [k, p] of rec.parts.entries()) if (!Number.isFinite(p.bytes) && !Sauve.live(rec)) { p.bytes = await Sauve.weigh(rec.id, k); measured = true; }
        if (measured) await Base.save(rec);
        sizes.set(rec.id, rec.parts.reduce((s, p) => s + (p.bytes || 0), 0) + JSON.stringify(rec).length);
      }
      Sauve.sizes = sizes;
      Sauve.est = null;
      try { const e = navigator.storage && navigator.storage.estimate && await navigator.storage.estimate(); if (e && e.quota) Sauve.est = { usage: e.usage || 0, quota: e.quota }; } catch (e) { /* l'API ne répond pas : rien n'est écrit */ }
    } catch (e) { /* mesure impossible : rien n'est écrit */ }
    Sauve.measuring = false; Sauve.measuredAt = Date.now();
    if ((['settings', 'process', 'text'].includes(pageGauche()) || ['process', 'text'].includes(pageDroite())) && !S.sheet) draw();   // 7 déc. 2026 : les deux colonnes de l'ordinateur
  },
  weigh: (id, part) => new Promise((ok, ko) => {
    let sum = 0;
    const t = Base.db.transaction('chunks', 'readonly'), c = t.objectStore('chunks').openCursor(Base.partRange(id, part));
    c.onsuccess = () => { const cur = c.result; if (!cur) return; sum += (cur.value.data && cur.value.data.byteLength) || 0; cur.continue(); };
    t.oncomplete = () => ok(sum); t.onerror = t.onabort = () => ko(t.error);
  }),
  total: () => [...Sauve.sizes.values()].reduce((s, v) => s + v, 0),
  hour: () => (Micro.bitrate() / 8) * 3600,
  // Avertissement discret : la place accordée à l'appli (maximum) moins ce qu'elle utilise ne suffit plus pour une heure.
  spaceWarn() {
    const e = Sauve.est;
    return e && e.quota - e.usage < Sauve.hour() * 1.3 ? `Il reste peu de place pour l’appli (environ ${Sauve.mo(Math.max(0, e.quota - e.usage))}) : une heure d’enregistrement en demande ${Sauve.mo(Sauve.hour())}.` : '';
  },
  // 3 déc. 2026 (demande) : message clair quand la place manque, avec les trois chemins de copie. Une page web ne voit pas la place libre
  // de l'iPhone : elle connaît le maximum accordé à l'appli (spaceWarn) et l'échec d'une écriture (full).
  full: false,
  short: () => Sauve.full || !!Sauve.spaceWarn(),
  // La prochaine à copier : d'abord celles sans copie à jour, de la plus ancienne à la plus récente.
  toCopy: () => Sauve.mine().filter(r => !Sauve.live(r) && Sauve.status(r) !== 'ok').sort((a, b) => a.id - b.id)[0],
  // 9 déc. 2026 (relecture Fable v26, n° 2) : ou = endroit du cadre (liste, Réglages, écran d'enregistrement), pour ne déplier que le
  // bon (Corbeille.allNow) ; min = nombre de supprimées à partir duquel le bouton paraît (1 sur l'écran d'enregistrement : aucune ligne
  // de supprimée n'y offre « Effacer »).
  placeBox: (ou = 'liste', min = 2) => Sauve.short() ? `<div class="placebox" role="alert"><b>${LE_APPAREIL} manque de place</b><span>${Sauve.toCopy() ? 'Envoyez une copie de vos interviews, puis supprimez les plus anciennes.' : 'Supprimez les interviews les plus anciennes, après avoir vérifié leur copie.'}</span>${Sauve.toCopy() ? '<button class="btn" data-act="place">Envoyer une copie</button>' : ''}${Corbeille.allNow(min, ou)}</div>` : '',   // 9 déc. 2026 : + effacer les supprimées (30 min de son gardé)
  openPlace() {
    const r = Sauve.toCopy(), i = r ? DATA.findIndex(d => d.rec === r) : -1;
    if (i >= 0) Object.assign(S, { cur: i, segs: talks[i], names: [...r.names] });
    S.sheet = { t: 'place', id: r ? r.id : null };
    if (S.goneAsk === 'fenetre') S.goneAsk = null;   // 9 déc. 2026 (relecture Fable v26, n° 2) : la fenêtre s'ouvre toujours repliée
  },
  placeSheet() {
    const r = Sauve.toCopy(), head = `<h2>${LE_APPAREIL} manque de place</h2>`, why = Sauve.spaceWarn();
    // 7 déc. 2026 (demande) : sur l’ordinateur, la phrase pensée pour l’iPhone est remplacée (selon, moteur/ecrans.js).
    if (!r) return `${head}<p class="mut" style="margin:8px 0 16px">${Sauve.mine().length ? 'Supprimez les interviews les plus anciennes, après avoir vérifié leur copie.' : selon('Libérez de la place dans les réglages de l’iPhone : Général > Stockage iPhone.', 'Libérez de la place sur ' + le_appareil + '.')} Rien de ce qui est déjà enregistré n’est perdu.</p>${Corbeille.allNow(1, 'fenetre')}<button class="btn" data-act="close2">Compris</button>`;
    Sauve.warm(r);
    return `${head}<p class="mut" style="margin:8px 0 12px">${why ? esc(why) + ' ' : ''}Envoyez une copie de cette interview, vérifiez qu’elle est arrivée, puis supprimez-la de l’appli.</p><p style="margin:0 0 10px"><b>${esc(r.meta[1])}</b> <span class="small mut">· ${short(r.ms)}</span></p>${Sauve.bouton(r, 'btn')}${Corbeille.allNow(1, 'fenetre')}`;   // 9 déc. 2026 : une supprimée garde son son 30 min ; l'effacer rend la place tout de suite
  },

  // ---------- Fichier ZIP, construit par morceaux ----------
  crcTable: (() => { const t = new Int32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c; } return t; })(),
  // Le son d'une fiche ouverte est préparé d'avance : au clic, l'iPhone n'accepte d'ouvrir son menu que si le fichier vient vite.
  sums: new WeakMap(), sounds: new Map(),
  warm(rec) {
    if (!rec || !rec.parts.length || Sauve.live(rec)) return;
    const key = rec.parts.map(p => `${p.bytes || 0}-${p.ms || 0}`).join('/'), had = Sauve.sounds.get(rec.id);
    if (had && had.key === key) return;
    Sauve.sounds.clear();
    const blobs = []; Sauve.sounds.set(rec.id, { key, blobs });
    (async () => { for (let k = 0; k < rec.parts.length; k++) { const b = Sauve.readBlob(rec, k); blobs[k] = b; const v = await b; if (v) await Sauve.crc(v); } })().catch(() => Sauve.sounds.delete(rec.id));
  },
  partBlob(rec, k) {
    const had = Sauve.sounds.get(rec.id), key = rec.parts.map(p => `${p.bytes || 0}-${p.ms || 0}`).join('/');
    return had && had.key === key && had.blobs[k] ? had.blobs[k] : Sauve.readBlob(rec, k);
  },
  crc(blob) { if (!Sauve.sums.has(blob)) { const p = Sauve.crcNow(blob); p.catch(() => Sauve.sums.delete(blob)); Sauve.sums.set(blob, p); } return Sauve.sums.get(blob); },
  async crcNow(blob) {
    const T = Sauve.crcTable; let c = -1;
    for (let o = 0; o < blob.size; o += 4194304) {
      const u = new Uint8Array(await blob.slice(o, o + 4194304).arrayBuffer());
      for (let i = 0; i < u.length; i++) c = T[(c ^ u[i]) & 255] ^ (c >>> 8);
    }
    return (c ^ -1) >>> 0;
  },
  async zip(entries) {   // entries : [[nom, Blob]]
    const enc = new TextEncoder(), pieces = [], central = [];
    let offset = 0;
    for (const [name, blob] of entries) {
      if (blob.size >= 0xffffffff) throw Object.assign(new Error('trop gros'), { code: 'big' });
      const n = enc.encode(name), crc = await Sauve.crc(blob);
      const l = new DataView(new ArrayBuffer(30)), c = new DataView(new ArrayBuffer(46));
      l.setUint32(0, 0x04034b50, true); l.setUint16(4, 20, true); l.setUint16(6, 0x800, true); l.setUint16(8, 0, true); l.setUint16(10, 0, true); l.setUint16(12, 33, true);
      l.setUint32(14, crc, true); l.setUint32(18, blob.size, true); l.setUint32(22, blob.size, true); l.setUint16(26, n.length, true); l.setUint16(28, 0, true);
      c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x800, true); c.setUint16(10, 0, true); c.setUint16(12, 0, true); c.setUint16(14, 33, true);
      c.setUint32(16, crc, true); c.setUint32(20, blob.size, true); c.setUint32(24, blob.size, true); c.setUint16(28, n.length, true); c.setUint32(42, offset, true);
      pieces.push(l.buffer, n, blob);
      central.push(c.buffer, n);
      offset += 30 + n.length + blob.size;
    }
    const size = central.reduce((s, b) => s + (b.byteLength !== undefined ? b.byteLength : b.length), 0);
    const e = new DataView(new ArrayBuffer(22));
    e.setUint32(0, 0x06054b50, true); e.setUint16(8, entries.length, true); e.setUint16(10, entries.length, true); e.setUint32(12, size, true); e.setUint32(16, offset, true);
    if (offset + size + 22 >= 0xffffffff) throw Object.assign(new Error('trop gros'), { code: 'big' });
    return new Blob([...pieces, ...central, e.buffer], { type: 'application/zip' });
  },
  // Lecture d'une archive : rend { nom → { blob, crc, size } } sans charger les gros fichiers en mémoire.
  async unzip(file, inflate = false) {   // inflate : accepte les parties compressées (un Word réenregistré par Word)
    const bad = code => Object.assign(new Error(code), { code });
    if (file.size < 22) throw bad('incomplete');
    const tail = new Uint8Array(await file.slice(Math.max(0, file.size - 65557)).arrayBuffer());
    let at = -1;
    for (let i = tail.length - 22; i >= 0; i--) if (tail[i] === 0x50 && tail[i + 1] === 0x4b && tail[i + 2] === 5 && tail[i + 3] === 6) { at = i; break; }
    if (at < 0) throw bad('incomplete');
    const e = new DataView(tail.buffer, at), count = e.getUint16(10, true), size = e.getUint32(12, true), start = e.getUint32(16, true);
    if (count === 0xffff || size === 0xffffffff || start === 0xffffffff || start + size > file.size) throw bad('incomplete');
    const cd = new DataView(await file.slice(start, start + size).arrayBuffer()), dec = new TextDecoder(), out = {};
    let p = 0;
    for (let k = 0; k < count; k++) {
      if (p + 46 > cd.byteLength || cd.getUint32(p, true) !== 0x02014b50) throw bad('damaged');
      const method = cd.getUint16(p + 10, true), csz = cd.getUint32(p + 20, true), crc = cd.getUint32(p + 16, true), len = cd.getUint32(p + 24, true), nl = cd.getUint16(p + 28, true), xl = cd.getUint16(p + 30, true), cl = cd.getUint16(p + 32, true), off = cd.getUint32(p + 42, true);
      const name = dec.decode(new Uint8Array(cd.buffer, p + 46, nl));
      if (method !== 0 && !(inflate && method === 8)) throw bad('packed');
      const lh = new DataView(await file.slice(off, off + 30).arrayBuffer());
      if (lh.byteLength < 30 || lh.getUint32(0, true) !== 0x04034b50) throw bad('damaged');
      const from = off + 30 + lh.getUint16(26, true) + lh.getUint16(28, true);
      const stored = method === 0 ? len : csz;
      if (from + stored > file.size) throw bad('incomplete');
      out[name] = { blob: file.slice(from, from + stored), crc, size: len, method };
      p += 46 + nl + xl + cl;
    }
    return out;
  },

  // ---------- Fabrication du fichier d'une interview ----------
  ext: type => /webm/.test(type) ? 'webm' : /wav/.test(type) ? 'wav' : /mpeg/.test(type) ? 'mp3' : /ogg/.test(type) ? 'ogg' : 'm4a',
  async readBlob(rec, k) {
    const list = await Base.run('chunks', 'readonly', s => s.getAll(IDBKeyRange.bound([rec.id, k], [rec.id, k, Infinity])));
    list.sort((a, b) => a.n - b.n);
    return list.length ? new Blob(list.map(c => c.data), { type: ((rec.parts[k] && rec.parts[k].type) || 'audio/mp4').split(';')[0] }) : null;
  },
  // 10 déc. 2026 (demande) : plus de LISEZ-MOI dans la copie (le Word se lit, la fiche sert à l'import).
  // 10 déc. 2026 (demande) : interview.json s'appelle « Fiche technique.json » ; l'ancien nom se lit toujours (Sauve.fiche_).
  FICHE: 'Fiche technique.json',
  fiche_: zip => zip[Sauve.FICHE] || zip['interview.json'],
  // 7 déc. 2026 (demande) : le début du nom des fichiers d'une copie, <sujet>_<date>[_<heure>]. Le fichier d'interview s'appelle
  // <base>.<EXT> (Sauve.build). Sert aussi au son envoyé par « Via mon ordinateur (confidentiel) » (exportFile, moteur/ecrans.js).
  base(rec, withTime = false) {
    const stem = (rec.meta[1].replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || 'interview').slice(0, 40);
    const at = new Date(rec.id);
    return `${stem}_${Sauve.jourLocal(at)}${withTime ? `_${String(at.getHours()).padStart(2, '0')}h${String(at.getMinutes()).padStart(2, '0')}` : ''}`;
  },
  // Nom du son de la partie k : <base>_2-son.m4a, ou <base>_2-son-partie-N.m4a s'il y a plusieurs parties.
  nomSon: (base, k, n, type) => `${base}_2-son${n > 1 ? `-partie-${k + 1}` : ''}.${Sauve.ext(type)}`,
  // 7 déc. 2026 (demande) : le Word peut être envoyé à quelqu'un. Sa fiche cachée ne contient donc que le strict nécessaire pour
  // retrouver l'interview et lui remettre son texte. Liste blanche : rien d'autre n'y entre, ni le service de transcription (`where`),
  // ni modèle, photo, résumés, clés, sauvegarde (`backup`), transcription en cours (`partial`), durée du calcul (`timing`, qui nomme le service).
  // Sert aussi à lire un Word plus ancien (fiche complète) : les champs en trop y sont ignorés (Sauve.fromWord).
  // 8 déc. 2026 (relecture) : 'ok' (passage relu) et 'low' (passage douteux) sont gardés, comme dans Sauve.clean.
  // 9 déc. 2026 (demande, voix lointaines) : 'hors' (passage écarté, masqué mais gardé), 'loin' (proposé), 'garde' (gardé par la personne).
  SEG: ['s', 't', 'x', 'part', 'start', 'e', 'w', 'ch', 'fr', 'ok', 'low', 'hors', 'loin', 'garde', 'chParti', 's0', 'vc', 'vg'],   // 13 déc. 2026 : + s0, vc, vg (voix corrigée d'après le sens : voix d'origine, n° de correction, proposition gardée ; moteur/voix-sens.js)   // 10 déc. 2026 : + chParti (titre de chapitre d'un passage écarté, voix.js) ; absent des anciens fichiers : sans effet
  fiche(r) {
    const list = v => Array.isArray(v) ? v : [];
    const out = { id: r.id, meta: list(r.meta).slice(0, 3), names: list(r.names),
      segs: list(r.segs).filter(g => g && typeof g === 'object').map(g => { const s = {}; for (const k of Sauve.SEG) if (g[k] !== undefined) s[k] = g[k]; return s; }),
      marks: list(r.marks), lang: r.lang, ms: r.ms,
      parts: list(r.parts).map(p => ({ type: p && p.type, ms: p && p.ms })) };
    if (Number.isInteger(r.marksFaits)) out.marksFaits = r.marksFaits;   // repères déjà devenus chapitres (pas recréés)
    if (Number.isInteger(r.journaliste)) out.journaliste = r.journaliste; if (r.quiOk === true) out.quiOk = true;   // 10 déc. 2026 : journaliste choisi, « qui parle » validé
    if (r.guessed) out.guessed = r.guessed;   // « voix distinguées par un logiciel » : déjà écrit en tête du Word
    return out;
  },
  // Garde : aucun nom de service dans la fiche. Le texte de l'interview, les noms et la fiche (sujet, lieu…) sont écrits en clair dans le Word :
  // s'ils citent un service (« on a parlé d'OpenAI »), ce n'est pas une fuite ; ils sont donc mis de côté pour ce contrôle.
  SERVICES: /groq|eleven\s*labs|whisper|scribe|openai|qwen|wespeaker/i,
  fuite(doc) {
    const i = doc.interview, vide = { ...i, meta: [], names: [], segs: i.segs.map(g => ({ ...g, x: '', fr: '', ch: '' })) };
    return Sauve.SERVICES.test(JSON.stringify({ ...doc, interview: vide }));
  },
  // ---------- Empreinte du contenu (7 déc. 2026, demande) ----------
  // La fiche est d'abord nettoyée comme à l'import (Sauve.clean), sans le poids des sons (mesuré plus tard sur certains appareils) :
  // la même interview donne donc la même empreinte sur l'iPhone et sur l'ordinateur.
  canon(rec) {
    const c = Sauve.clean(rec, (rec.parts || []).map(() => ({ file: 'son', size: 0 })));
    c.parts.forEach(p => delete p.bytes);
    // 8 déc. 2026 (relecture) : ni l'identifiant (il diffère quand l'interview est reconnue par son son), ni `where` (service de
    // transcription : 'computer' sur l'iPhone, 'local' sur l'ordinateur, chacun effacé par Sauve.clean de l'autre côté). `auto` (photo
    // choisie par l'appli) n'y entre déjà pas : Sauve.clean ne le garde pas. Les empreintes déjà notées (rec.echange) avec l'ancienne
    // règle ne correspondent plus : au pire, une question Garder/Prendre une fois, puis tout repart avec la nouvelle règle.
    delete c.id; delete c.where;
    delete c.langSure; delete c.lointaines;   // 9 déc. 2026 : un réglage de transcription, pas du contenu (hors empreinte, comme langSure)   // 9 déc. 2026 : gardée par Sauve.clean, mais hors empreinte (les empreintes déjà notées restent valables)
    return c;
  },
  empreinte: rec => Sauve.hash(JSON.stringify(Sauve.canon(rec))),
  // 7 déc. 2026 (demande) : « Sauvegarder une copie » = UN fichier d'interview <base>.<EXT> (iPhone et ordinateur), même avec plusieurs
  // parties, qui contient toute l'interview. Les copies d'avant (Word + son) se lisent toujours. Sauve.fuite ne sert plus ici.
  // 10 déc. 2026 : le Word (mis en page presse) est de nouveau dedans quand il y a du texte ; item.word dit s'il y est vraiment.
  // 9 déc. 2026 : quiet = vrai pour la copie automatique dans un dossier (Auto, plus bas) : rien n'est écrit dans la ligne de progression
  // de la sauvegarde manuelle.
  async build(rec, withTime = false, quiet = false) {
    const stamp = Sauve.stamp(rec), hash = Sauve.empreinte(rec), audio = [], entries = [], missing = [];
    for (let k = 0; k < rec.parts.length; k++) {
      if (!quiet) Sauve.progress(`Préparation du son : partie ${k + 1} sur ${rec.parts.length}…`);
      const blob = await Sauve.partBlob(rec, k);
      if (!blob) { audio.push({ part: k, file: null }); missing.push(k + 1); continue; }
      const file = `Bande son${k ? ' ' + (k + 1) : ''}.${Sauve.ext(blob.type)}`;   // 10 déc. 2026 (demande) : « Bande son.m4a », « Bande son 2.m4a »… (avant : son-1.m4a ; l'import lit le nom dans audio[].file)
      audio.push({ part: k, file, type: blob.type, size: blob.size, crc: await Sauve.crc(blob) });
      entries.push([file, blob]);
    }
    // 1 : rien à copier -> échec dit, jamais « sauvegardée » (relecture du 7 déc.)
    if (!entries.length && !rec.segs.length) throw new Error('il n’y a ni son ni texte à copier');
    const copy = { ...rec }; delete copy.fav; /* 11 déc. 2026 : plus de favoris dans les copies */ delete copy.partial; delete copy.backup; delete copy.echange; delete copy.wordBases;   // 7 déc. 2026 (demande) : wordBases (photo du dernier Word exporté) reste sur l’appareil
    const json = JSON.stringify({ format: Sauve.FORMAT, version: Sauve.VERSION, app: 'À Voix Haute', savedAt: Date.now(), hash, parent: rec.echange || null, interview: copy, audio });
    for (const svc of Object.keys(ONLINE)) { const k = keyOf(svc); if (k && json.includes(k)) throw new Error('une clé se trouvait dans les données : sauvegarde annulée par sécurité'); }
    if (!quiet) Sauve.progress('Assemblage du fichier…');
    // 10 déc. 2026 (demande) : la copie contient aussi le Word (mis en page presse), sur iPhone et sur Mac ; « Exporter en Word » est retiré.
    // L'import l'ignore (il ne lit que la fiche et les sons). S'il ne peut pas être fait, la copie part quand même, sans lui.
    const word = [];
    if (rec.segs.some(g => !g.hors)) try { word.push([`${Sauve.base(rec, withTime)}_texte.docx`, Sauve.word(rec)]); } catch (e) { /* copie sans Word */ }
    const blob = await Sauve.zip([[Sauve.FICHE, new Blob([json], { type: 'application/json' })], ...word, ...entries]);   // la fiche en premier
    return { rec, stamp, hash, files: [new File([blob], `${Sauve.base(rec, withTime)}.${Sauve.EXT}`, { type: 'application/zip' })], missing, size: blob.size, word: word.length > 0 };
  },
  progress(text) { Sauve.say = text; const el = document.getElementById('bk-say'); if (el) el.textContent = text; },
  // 7 déc. 2026 (demande) : un fichier remis devient le « dernier échange » de l'interview (rec.echange, hors empreinte).
  // 8 déc. 2026 (relecture) : le dernier échange n'est noté que si le fichier a bien été remis (partagé ou téléchargé).
  // Relecture Fable (10 déc.) : wordDe = pour chaque interview, si sa dernière copie remise contient le Word (fenêtre « Copie envoyée »).
  wordDe: new Map(),
  mark(item, how) { Sauve.wordDe.set(item.rec.id, !!item.word); item.rec.backup = { at: Date.now(), stamp: item.stamp, how, size: item.size }; if (item.hash && (how === 'shared' || how === 'downloaded' || how === 'saved')) item.rec.echange = item.hash; return Base.save(item.rec); },

  // Donne le fichier à l'iPhone (menu de partage) ; sinon téléchargement. Un partage annulé NE compte PAS.
  // Rend 'shared' | 'downloaded' | 'saved' (Mac, lieu choisi) | 'picker-cancelled' | 'cancelled' | 'needs-tap' | 'failed'
  choixOk: () => typeof window.showSaveFilePicker === 'function' && typeof window.showDirectoryPicker === 'function' && !window.AVH_TELECHARGER,
  ou: null,
  // 10 déc. 2026 (demande) : sur le Mac, le menu de partage n'a pas pu s'ouvrir pour Drive ou Mail ; la copie a été enregistrée à la
  // place (Sauve.repli = le chemin choisi), et le message dit comment l'envoyer depuis le Finder.
  repli: null,
  // way : le chemin choisi dans la liste (Sauve.ways). Sur le Mac, 'ici' (ou aucun : « Tout sauvegarder », fenêtre « Place ») = fenêtre
  // « Enregistrer sous » ; 'drive', 'mail' = menu de partage du Mac d'abord. encore : second essai après « needs-tap » (un nouveau clic).
  // Sur l'iPhone, way ne change rien.
  async deliver(items, way, encore) {
    const files = items.flatMap(i => i.files);
    Sauve.repli = null;
    // 8 déc. 2026 (essai de l'utilisateur sur le Mac : « Ouvrir le menu du MacBook », puis rien ; Word : « le menu de partage ne s'est pas
    // ouvert ») : sur l'ordinateur, plus de menu de partage, le fichier va directement dans Téléchargements.
    // 10 déc. 2026 (demande) : sur le Mac, le menu de partage est de nouveau ESSAYÉ pour Drive et Mail. La cause de l'échec du 8 déc. n'est
    // pas connue : s'il ne s'ouvre pas (absent, refusé, en erreur), la copie est enregistrée comme pour « Sur cet ordinateur ».
    const partage = PHONE || (!!way && way !== 'ici');
    if (partage && navigator.canShare && navigator.share) {
      let can = false; try { can = navigator.canShare({ files }); } catch (e) { can = false; }
      if (can) {
        try { await navigator.share({ files }); return 'shared'; }
        catch (e) {
          if (e && e.name === 'AbortError') return 'cancelled';
          // Geste perdu (la copie a mis du temps) : un bouton pour finir. Sur le Mac, au second essai, c'est le repli.
          if (e && e.name === 'NotAllowedError' && (PHONE || !encore)) return 'needs-tap';
          if (PHONE) return 'failed';   // revue, n° 7 : sur un téléphone, rien ne prouve qu'un « téléchargement » aboutit
        }
      }
    }
    if (!PHONE && partage) Sauve.repli = way;
    // 8 déc. 2026 (demande : « proposer à l'utilisateur de choisir où il veut sauvegarder sa copie sur le Mac ») : Chrome sur ordinateur ouvre
    // la fenêtre « Enregistrer sous » (un fichier) ou « choisir un dossier » (plusieurs), Téléchargements proposé d'abord.
    // Fermée sans choisir : 'picker-cancelled', rien ne se passe. Trop tard après le clic (copie longue à préparer) : 'needs-tap', un bouton
    // « Choisir où l'enregistrer » finit le geste. Navigateur sans cette fenêtre : téléchargement comme avant.
    if (!PHONE && Sauve.choixOk()) {
      try {
        if (files.length === 1) {
          const f = files[0], ext = (f.name.match(/\.[^.]+$/) || [''])[0];
          const h = await window.showSaveFilePicker({ suggestedName: f.name, startIn: 'downloads', types: ext ? [{ description: ext === '.docx' ? 'Document Word' : 'Fichier d’interview', accept: { [f.type || 'application/octet-stream']: [ext] } }] : undefined });
          const w = await h.createWritable(); await w.write(f); await w.close();
          Sauve.ou = { noms: [h.name] }; return 'saved';
        }
        const d = await window.showDirectoryPicker({ mode: 'readwrite', startIn: 'downloads' });
        // relecture (8 déc.) : un fichier du même nom déjà dans le dossier n'est jamais remplacé : « nom (2).zip »
        const libre = async n => { const m = n.match(/^(.*?)(\.[^.]*)?$/); for (let k = 1; ; k++) { const x = k === 1 ? n : `${m[1]} (${k})${m[2] || ''}`; try { await d.getFileHandle(x); } catch (e) { if (e && e.name === 'NotFoundError') return x; throw e; } } };
        const noms = [];
        for (const f of files) { const n = await libre(f.name), h = await d.getFileHandle(n, { create: true }), w = await h.createWritable(); await w.write(f); await w.close(); noms.push(n); }
        Sauve.ou = { noms, dossier: d.name }; return 'saved';
      } catch (e) {
        if (e && e.name === 'AbortError') return 'picker-cancelled';
        if (e && (e.name === 'SecurityError' || e.name === 'NotAllowedError')) return 'needs-tap';
        throw e;
      }
    }
    for (const [k, f] of files.entries()) { if (k) await new Promise(ok => setTimeout(ok, 400)); Fichiers.download(f, f.name); }   // espacés : un navigateur bloque souvent plusieurs téléchargements d'un coup
    return 'downloaded';
  },
  // 7 déc. 2026 (demande) : dit comment reprendre le fichier d'interview sur l'autre appareil.
  // 10 déc. 2026 (demande) : le Word est dans la copie, on peut l'ouvrir pour le lire.
  // Relecture Fable (10 déc.) : la phrase sur le Word n'est dite que si toutes les copies l'ont (item.word, Sauve.build) ; une copie
  // ouverte (décompressée) ne se réimporte pas : on dit de garder le fichier .zip.
  avecWord: items => items.length > 0 && items.every(i => i.word),
  suite: items => items.length > 1
    ? (Sauve.avecWord(items) ? ' Pour lire le texte, ouvrez-les : le Word est dedans (gardez les fichiers .zip : ce sont eux qui se réimportent).' : '') + ' Pour reprendre les interviews dans l’appli, choisissez-les dans « Importer un enregistrement ».'
    : (Sauve.avecWord(items) ? ' Pour lire le texte, ouvrez-la : le Word est dedans (gardez le fichier .zip : c’est lui qui se réimporte).' : '') + ' Pour reprendre l’interview dans l’appli, choisissez-la dans « Importer un enregistrement ».',
  // Fin des messages « Sur l'iPhone, pour retrouver l'interview, choisissez-le… » (Mac, une copie)
  lireWord: items => Sauve.avecWord(items) ? ' ; pour lire le texte, ouvrez-le : le Word est dedans (gardez le fichier .zip : c’est lui qui se réimporte).' : '.',
  // 10 déc. 2026 (demande) : sur le Mac, comment envoyer depuis le Finder la copie enregistrée à la place du menu de partage.
  FINDER: { mail: 'Pour l’envoyer par mail : dans le Finder, clic droit sur le fichier › Partager › Mail.',
    drive: 'Pour la mettre dans Google Drive : dans le Finder, clic droit sur le fichier › Partager (si Google Drive y est proposé) ; sinon, ouvrez drive.google.com dans Chrome et glissez-y le fichier.' },
  // voulu : sur le Mac, le chemin d'abord demandé (Drive, Mail) quand la copie part par « Enregistrer sous » au second clic (Sauve.ready.voulu) :
  // le message final dit alors que rien n'est parti vers Drive ou Mail (relecture Fable, 10 déc.).
  async finishDeliver(items, how, way, voulu) {
    const repli = Sauve.repli || (!PHONE && voulu) || null; Sauve.repli = null;
    if (how === 'picker-cancelled') { Sauve.ready = null; Sauve.note = ''; if (repli) Sauve.report(items, 'Le menu de partage du Mac ne s’est pas ouvert, et la fenêtre « Enregistrer sous » a été fermée : rien n’est sauvegardé.'); return; }   // fenêtre fermée sans choisir : rien ne se passe
    if (how === 'cancelled') return Sauve.report(items, items.length > 1 ? 'Partage annulé : ces interviews ne sont pas sauvegardées.' : 'Partage annulé : l’interview n’est pas sauvegardée.');
    if (how === 'failed') return Sauve.report(items, `Le menu ${DU_APPAREIL} ne s’est pas ouvert : rien n’est sauvegardé. Réessayez.`);
    // 10 déc. 2026 : sur le Mac, le geste perdu après un partage raté va à « Enregistrer sous » (way 'ici') ; sinon le même chemin est réessayé.
    if (how === 'needs-tap') { const w = repli ? 'ici' : way; Sauve.ready = { items, pending: true, way: w, voulu: repli || null }; if (!PHONE && items.length === 1 && S.copie !== items[0].rec.id) S.options = true; /* relecture (8 déc.) : le bouton est dans Options */ return Sauve.report(items, PHONE ? `La copie est prête : ${touchez} le bouton pour finir.` : repli ? 'Le menu de partage du Mac ne s’est pas ouvert. La copie est prête : cliquez sur « Choisir où l’enregistrer » pour l’enregistrer sur cet ordinateur.' : `La copie est prête : cliquez sur « ${Sauve.motPret(w)} ».`); }
    if (repli && items.length === 1 && (how === 'saved' || how === 'downloaded')) {
      // 10 déc. 2026 (demande) : message honnête : le menu de partage ne s'est pas ouvert, le fichier est enregistré, le geste depuis le Finder.
      await Sauve.mark(items[0], how);
      Sauve.ready = null; refreshRow(items[0].rec);
      const nom = how === 'saved' ? (Sauve.ou && Sauve.ou.noms[0]) || items[0].files[0].name : items[0].files[0].name;
      const trou = items[0].missing && items[0].missing.length ? `Attention : il manque le son ${Reel.plages(items[0].rec, items[0].missing)} dans « ${items[0].rec.meta[1]} ». ` : '';
      const parti = { drive: ' : rien n’est parti vers Google Drive', mail: ' : rien n’est parti par mail' }[repli] || '';
      return Sauve.report(items, `${trou}Le menu de partage du Mac ne s’est pas ouvert${parti}. La copie est enregistrée ${how === 'saved' ? '' : 'dans le dossier Téléchargements '}à la place, sous le nom « ${nom} ». ${Sauve.FINDER[repli] || 'Pour l’envoyer : dans le Finder, clic droit sur le fichier › Partager.'}`);
    }
    for (const it of items) await Sauve.mark(it, how);
    Sauve.ready = null;
    for (const it of items) refreshRow(it.rec);
    const trous = items.filter(i => i.missing && i.missing.length).map(i => `il manque le son ${Reel.plages(i.rec, i.missing)} dans « ${i.rec.meta[1]} »`);   // 9 déc. 2026 (relecture Fable v26, n° 8) : l'endroit, plus « la partie N »
    Sauve.report(items, (trous.length ? `Attention : ${trous.join(' ; ')}. ` : '') + (how === 'saved' ? Sauve.ditOu(items) : how === 'shared' ? `Copie remise ${selon('à l’iPhone', 'au menu de partage ' + DU_APPAREIL)}. Vérifiez qu’elle est bien arrivée : l’appli ne peut pas le voir.` : (PHONE ? `Copie téléchargée : vérifiez qu’elle est bien dans Téléchargements (appli Fichiers).` + Sauve.suite(items)
      // 8 déc. 2026 (demande : « Envoyer vers votre iPhone ») : le nom du fichier, et le geste AirDrop depuis le Finder
      : (items.length === 1 ? `Fichier d’interview enregistré dans le dossier Téléchargements : « ${items[0].files[0].name} ». Pour le renvoyer vers votre iPhone : dans le Finder, clic droit sur le fichier › Partager › AirDrop. Sur l’iPhone, pour retrouver l’interview, choisissez-le dans « Importer un enregistrement »${Sauve.lireWord(items)}`
        : `${items.length} fichiers d’interview enregistrés dans le dossier Téléchargements. Pour les renvoyer vers votre iPhone : dans le Finder, sélectionnez-les, clic droit › Partager › AirDrop. Sur l’iPhone, ne les ouvrez pas : choisissez-les dans « Importer un enregistrement ».`))));
    // 7 déc. 2026 (demande) : sur l’ordinateur, la phrase pensée pour l’iPhone est remplacée (selon, moteur/ecrans.js).
  },
  // 8 déc. 2026 : message après « Enregistrer sous » sur le Mac (le dossier exact n'est pas connu de la page, seulement le nom du fichier)
  ditOu(items) {
    const o = Sauve.ou || { noms: [] };
    return o.noms.length === 1 ? `Copie enregistrée : « ${o.noms[0]} ». Pour l’envoyer vers votre iPhone : dans le Finder, clic droit sur le fichier › Partager › AirDrop. Sur l’iPhone, pour retrouver l’interview, choisissez-le dans « Importer un enregistrement »${Sauve.lireWord(items)}`
      : `${o.noms.length} copies enregistrées dans le dossier « ${o.dossier} ». Pour les envoyer vers votre iPhone : dans le Finder, sélectionnez-les, clic droit › Partager › AirDrop. Sur l’iPhone, ne les ouvrez pas : choisissez-les dans « Importer un enregistrement ».`;
  },
  report(items, text) { Sauve.note = text; Sauve.noteId = items.length === 1 ? items[0].rec.id : 'all'; },
  fail(rec, e) {
    // 7 déc. 2026 (demande) : sur l’ordinateur, la phrase pensée pour l’iPhone est remplacée (selon, moteur/ecrans.js).
    Sauve.note = e && e.code === 'big' ? 'Cette interview est trop lourde pour un seul fichier de sauvegarde.' : e && e.name === 'QuotaExceededError' ? 'Il n’y a pas assez de place ' + selon('sur le téléphone', 'sur ' + le_appareil) + ' pour préparer la copie.' : 'La sauvegarde a échoué : ' + (e && e.message);
    Sauve.noteId = rec ? rec.id : 'all';
  },

  // 4 déc. 2026 (demande) : un seul bouton. Les trois chemins (AirDrop, Google Drive, Mail) ouvraient tous le même menu de l'iPhone : une page
  // web ne peut pas y choisir à la place de la personne. Ce menu s'ouvre donc tout de suite, et c'est là qu'on choisit.
  attend: rec => !Sauve.working && !!(Sauve.ready && Sauve.ready.pending && Sauve.ready.items.length === 1 && Sauve.ready.items[0].rec.id === rec.id),
  // Audit cycles M12 (11 déc. 2026) : la date du nom de fichier est la date LOCALE (avant : l'heure universelle, donc la veille entre minuit et 1 h ou 2 h).
  jourLocal: d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`,
  bouton(rec, classe = 'btn soft', mot = 'Sauvegarder une copie') {
    if (Sauve.working === rec.id) return `<button class="${classe}" disabled><span id="bk-say" role="status">${esc(Sauve.say)}</span></button>`;
    return Sauve.attend(rec) ? `<button class="${classe}" data-act="bkReady">${Sauve.motPret(Sauve.ready.way)}</button>` : `<button class="${classe}" data-act="bkOne" ${rec.parts.length ? '' : 'disabled'}>${mot}</button>`;
  },
  // 4 déc. 2026, le soir (demande : « remets l'affichage d'avant ») : dans une interview, toucher « Sauvegarder une copie » montre de nouveau les
  // trois chemins, puis « Valider la sauvegarde ». L'iPhone ouvre ensuite son menu : la page ne peut pas y toucher AirDrop, Drive ou Mail.
  MAIL_MAX: 15e6,   // un mail grossit d'un tiers en route : 15 Mo de son restent sous la limite habituelle de 20 à 25 Mo
  // 7 déc. 2026 (demande) : un seul fichier d'interview, plus de Word.
  WAYS: [['air', 'Sur votre Mac (via AirDrop)', 'Choisissez AirDrop, puis votre Mac. Le fichier d’interview arrive dans Téléchargements.'],
    ['drive', 'Dans le cloud (via Google Drive)', 'Choisissez Drive, puis votre dossier « À Voix Haute ».'],
    ['mail', 'Par mail (max 15 min d’enregistrement)', 'Choisissez Mail ou Gmail, puis votre propre adresse.']],
  // 10 déc. 2026 (décision de l'utilisateur) : sur le Mac, la même liste, avec « Sur cet ordinateur » en tête (présélectionné à l'ouverture,
  // Sauve.action), puis Drive et Mail ; pas d'AirDrop. iPhone : Sauve.WAYS tel quel.
  ICI_MAC: ['ici', 'Sur cet ordinateur (accès au document Word)', 'Envoi du dossier par AirDrop possible ensuite.'],
  // 10 déc. 2026 (demande) : sauvegarde automatique activée (et accès au dossier donné) : « Sur cet ordinateur » est grisé, coché, avec
  // « Sauvegarde automatique activée dans les Réglages. » ; rien n'est présélectionné (Sauve.pick0). En pause (accès à redonner) : la ligne
  // reste choisissable, présélectionnée, et dit de redonner l'accès (dossier introuvable : d'en changer).
  // Relecture Fable (10 déc.) : grisé seulement si CETTE interview est déjà à jour dans le dossier (pas d'erreur, copie faite) ; sinon
  // (copie pas encore partie, disque plein…) la ligne reste choisissable et présélectionnée : jamais de ✓ pour une copie qui n'existe pas.
  autoOn: () => !PHONE && typeof Auto !== 'undefined' && Auto.dispo() && !!Auto.dossier,
  autoIci: rec => Sauve.autoOn() && Auto.acces === 'ok' && !!rec && !Auto.erreurs[rec.id] && !Auto.enRetard(rec),
  pick0: rec => PHONE || Sauve.autoIci(rec) ? null : 'ici',
  ways: rec => PHONE ? Sauve.WAYS : [Sauve.autoIci(rec) ? ['ici', 'Sur cet ordinateur (accès au document Word)', 'Sauvegarde automatique activée dans les Réglages.', true]
    : Sauve.autoOn() && Auto.acces === 'perdu' ? ['ici', 'Sur cet ordinateur (accès au document Word)', 'Dossier de la sauvegarde automatique introuvable : changez de dossier dans les Réglages.']
    : Sauve.autoOn() && Auto.acces !== 'ok' ? ['ici', 'Sur cet ordinateur (accès au document Word)', 'Sauvegarde automatique en pause : redonnez l’accès dans les Réglages.'] : Sauve.ICI_MAC, ...Sauve.WAYS.filter(w => w[0] !== 'air')],
  // Texte du bouton qui finit le geste quand la copie est prête : menu de partage (iPhone ; Mac pour Drive, Mail) ou « Enregistrer sous ».
  motPret: way => PHONE ? `Ouvrir le menu ${DU_APPAREIL}` : way && way !== 'ici' ? 'Ouvrir le menu de partage' : 'Choisir où l’enregistrer',
  pick: null,
  CHOISIR: 'Choisissez d’abord où envoyer la copie.',
  lourd: rec => Sauve.pick === 'mail' && Sauve.attend(rec) && Sauve.ready.items[0].size > Sauve.MAIL_MAX,
  valider(rec) {
    if (Sauve.attend(rec)) return `<button class="btn" data-act="bkReady">${Sauve.lourd(rec) ? 'Essayer quand même' : Sauve.motPret(Sauve.ready.way)}</button>`;
    // 10 déc. 2026 (demande) : bleu plein dès l'ouverture, jamais grisé faute de choix (Sauve.action le dit) ; désactivé seulement pendant la préparation.
    return `<button class="btn" data-act="bkOne" data-valider="1" data-way="${Sauve.pick || ''}" ${Sauve.working ? 'disabled' : ''}>Valider la sauvegarde</button>`;
  },
  inline(rec) {
    const busy = Sauve.working === rec.id, say = busy ? `<span id="bk-say">${esc(Sauve.say)}</span>` : Sauve.lourd(rec) ? `Cette copie pèse ${Sauve.mo(Sauve.ready.items[0].size)} : c’est sans doute trop pour un mail, qui accepte environ 15 minutes d’enregistrement.` : Sauve.noteId === rec.id && Sauve.note ? esc(Sauve.note) : Sauve.attend(rec) ? 'La copie est prête.' : '';   // relecture Fable (10 déc.) : la note d'abord (« Le menu de partage du Mac ne s’est pas ouvert… »)
    return `<div id="copie" style="margin-top:12px"><div class="card">${(Sauve.pick === 'ici' && Sauve.autoIci(rec) && !Sauve.attend(rec) ? (Sauve.pick = null, '') : '')}${Sauve.ways(rec).map(w => w[3] ? `<button class="row choixrow fait" disabled aria-disabled="true"><span style="text-align:left"><b>${w[1]}</b><span class="dit">${w[2]}</span></span><span class="coche">✓</span></button>` : `<button class="row choixrow" data-act="bkWay" data-way="${w[0]}" aria-pressed="${Sauve.pick === w[0]}" ${busy ? 'disabled' : ''}><span style="text-align:left"><b>${w[1]}</b><span class="dit">${w[2]}</span></span><span class="coche">${Sauve.pick === w[0] ? '✓' : ''}</span></button>`).join('')}</div>${say ? `<p class="small" style="margin:10px 2px 0" role="status">${say}</p>` : ''}</div>`;
  },
  // Le son est lu d'avance (au-delà de 40 Mo, non : trop pour la mémoire du téléphone) : le menu s'ouvre alors au premier appui.
  avance(rec) { if (rec.parts.reduce((n, p) => n + (p.bytes || 0), 0) < 40e6) Sauve.warm(rec); },
  async saveOne(rec) {
    if (Sauve.working) return;
    if (Sauve.live(rec)) { Sauve.note = 'Terminez d’abord l’enregistrement en cours.'; Sauve.noteId = rec.id; return draw(); }
    Sauve.working = rec.id; Sauve.note = ''; Sauve.ready = null; Sauve.say = 'Préparation de la copie…'; draw();
    let how = '';
    try {
      const item = await Sauve.build(rec);
      const way = S.copie === rec.id ? Sauve.pick : null;   // 10 déc. 2026 : le chemin choisi dans la liste (sur le Mac, il décide entre partage et « Enregistrer sous »)
      if (S.copie === rec.id && way === 'mail' && item.size > Sauve.MAIL_MAX) { Sauve.ready = { items: [item], pending: true, way }; Sauve.working = null; return draw(); }
      how = await Sauve.deliver([item], way); await Sauve.finishDeliver([item], how, way);
    } catch (e) { Sauve.fail(rec, e); }
    Sauve.working = null; if (how !== 'picker-cancelled') Sauve.done(rec); draw();   // relecture (8 déc.) : fenêtre fermée, pas de « Copie envoyée »
  },
  // Sauvegarde partie de la fiche : la petite fenêtre se ferme dès que le fichier est remis ; sinon elle dit quoi faire.
  done(rec) {
    if (S.copie === rec.id && !Sauve.ready && Sauve.status(rec) === 'ok') { S.copie = 0; Sauve.pick = null; }
    if (S.sheet && S.sheet.t === 'bk' && !Sauve.ready && Sauve.status(rec) === 'ok') S.sheet = S.sheet.place ? { t: 'copied', id: rec.id } : null; },
  copiedSheet(id) {
    const d = DATA.find(x => x.rec && x.rec.id === id);
    // 7 déc. 2026 (demande) : la copie est un fichier d'interview complet, qui se reprend tel quel.
    return d ? `<h2>Copie envoyée</h2><p class="mut" style="margin:8px 0 16px">Vérifiez que le fichier d’interview est bien arrivé là où vous l’avez envoyé : l’appli ne peut pas le voir. Il contient tout (son, texte, corrections${Sauve.wordDe.get(id) ? ', et le texte en Word' : ''}) : pour retrouver l’interview, choisissez-le dans « Importer un enregistrement ». Ensuite, supprimez « ${esc(d[1])} »${Sauve.short() ? ` pour libérer ${Sauve.mo(Sauve.sizes.get(id) || 0)}. La place manque : elle sera effacée tout de suite et pour de bon.` : ` : vous pourrez la récupérer pendant 30 minutes, puis elle sera effacée et libérera ${Sauve.mo(Sauve.sizes.get(id) || 0)}.`}</p><button class="btn red" data-act="bkFree" data-id="${id}" data-vite="${Sauve.short() ? 1 : 0}">J’ai vérifié la copie : supprimer</button><button class="btn soft" data-act="close2" style="margin-top:8px">Garder pour l’instant</button>` : '<h2>Copie envoyée</h2>';
  },
  sheet(rec) {
    const busy = Sauve.working === rec.id, note = busy || Sauve.noteId !== rec.id ? '' : Sauve.note;
    return `<h2>Sauvegarder cette interview</h2>${note ? `<p class="mut" style="margin:8px 0 0" role="status">${esc(note)}</p>` : ''}<div style="height:14px"></div>${Sauve.bouton(rec, 'btn', 'Réessayer')}`;
  },
  etat: rec => Sauve.status(rec) === 'none' ? '' : esc(Sauve.label(rec)),
  async saveReady() {
    const r = Sauve.ready;
    if (!r || Sauve.working) return;
    let how = '';
    Sauve.working = r.items.length === 1 ? r.items[0].rec.id : 'all'; draw();   // relecture (8 déc.) : pas de seconde copie pendant l'écriture
    try { Sauve.ready = null; how = await Sauve.deliver(r.items, r.way, true); await Sauve.finishDeliver(r.items, how, r.way, r.voulu); } catch (e) { Sauve.fail(r.items[0].rec, e); }
    Sauve.working = null;
    if (how === 'picker-cancelled') { Sauve.ready = r.way && r.way !== 'ici' && !PHONE ? { ...r, way: 'ici', voulu: r.way } : r; if (!PHONE && r.items.length === 1 && S.copie !== r.items[0].rec.id) S.options = true; }   // fenêtre fermée : la copie préparée reste prête
    else Sauve.done(r.items[0].rec);
    draw();
  },
  async saveAll() {
    if (Sauve.working) return;
    Sauve.note = ''; Sauve.noteId = 'all'; Sauve.ready = null;
    const todo = Sauve.todo().filter(r => !Sauve.sel.size || Sauve.sel.has(r.id));
    if (!todo.length) { Sauve.note = 'Toutes vos interviews sont déjà sauvegardées.'; return draw(); }
    const weight = todo.reduce((s, r) => s + (Sauve.sizes.get(r.id) || 0), 0);
    if (weight > Sauve.BIG) { Sauve.note = `Ensemble, elles pèsent ${Sauve.mo(weight)} : c’est trop pour un seul envoi. Cochez-en moins à la fois.`; return draw(); }
    Sauve.working = 'all'; Sauve.say = 'Préparation des copies…'; draw();
    try {
      const items = [];
      const cle = r => `${r.meta[1]}|${Sauve.jourLocal(new Date(r.id))}`, double = new Set(todo.filter((r, i) => todo.some((o, j) => j !== i && cle(o) === cle(r))).map(r => r.id));
      for (const [k, r] of todo.entries()) { Sauve.progress(`Interview ${k + 1} sur ${todo.length}…`); items.push(await Sauve.build(r, double.has(r.id))); }
      await Sauve.finishDeliver(items, await Sauve.deliver(items));
      // 7 déc. 2026 (demande) : sur l’ordinateur, la phrase pensée pour l’iPhone est remplacée (selon, moteur/ecrans.js).
      if (Sauve.note.includes('Copie remise') && items.length > 1) Sauve.note = Sauve.note.slice(0, Sauve.note.indexOf('Copie remise')) + `${items.length} copies remises ${selon('à l’iPhone', 'au menu de partage ' + DU_APPAREIL)} (un fichier d’interview pour chacune). Vérifiez qu’elles sont bien arrivées : l’appli ne peut pas le voir.${Sauve.suite(items)}`;   // 7 déc. 2026 (demande)
    } catch (e) { Sauve.fail(null, e); }
    Sauve.working = null; draw();
  },

  // ---------- Reprise d'une interview sauvegardée ----------
  // Un fichier peut venir de quelqu'un d'autre : seuls les champs connus, du type attendu, sont repris. Rien d'autre n'entre
  // dans l'appli (une « photo » ou une « heure » trafiquée pourrait sinon exécuter du code et lire les clés).
  IMG: /^(photos\/\d{1,3}\.jpg|data:image\/(png|jpe?g|webp|gif);base64,[A-Za-z0-9+/=]+|data:image\/svg\+xml,[^"'<>\s]+)$/,
  wiki: v => typeof v === 'string' && /^https:\/\/[a-z-]+(\.m)?\.wikipedia\.org\/[^\s"'<>]*$/.test(v) ? v : '',   // un lien vers Wikipédia, rien d'autre
  // Bien plus que la plus longue des interviews : au-delà, le fichier est trafiqué ou abîmé, et bloquerait l'appli.
  MAX: { segs: 20000, texte: 20000, parts: 200 },
  jour: id => Number.isInteger(id) && id >= Date.UTC(2020, 0, 1) && id <= Date.now() + 2 * 86400000,   // l'identifiant est la date de l'enregistrement
  clean(r, audio) {
    const str = (v, max = 5000) => typeof v === 'string' ? v.slice(0, max) : '', num = v => Number.isFinite(v) && v >= 0 ? v : undefined, int = v => Number.isInteger(v) && v >= 0 ? v : 0;
    const list = v => Array.isArray(v) ? v : [], set = (o, k, v) => { if (v !== undefined && v !== '') o[k] = v; };
    const img = v => typeof v === 'string' && v.length < 20e6 && Sauve.IMG.test(v) ? v : '';
    const names = list(r.names).slice(0, 200).map((n, k) => str(n, 200) || `Interlocuteur ${k + 1}`);
    const segs = list(r.segs).filter(g => g && typeof g === 'object' && typeof g.x === 'string').map(g => {
      const s = { s: Math.min(int(g.s), 199), t: /^\d{1,4}:\d\d(:\d\d)?$/.test(g.t) ? g.t : '00:00', x: g.x };
      set(s, 'part', g.part === undefined ? undefined : Math.min(int(g.part), Math.max(0, audio.length - 1))); set(s, 'start', num(g.start)); set(s, 'e', num(g.e));
      if (Array.isArray(g.w) && g.w.every(n => Number.isFinite(n))) s.w = g.w;
      set(s, 'ch', str(g.ch, 300)); set(s, 'chParti', str(g.chParti, 300)); set(s, 'fr', str(g.fr, 100000)); if (g.ok) s.ok = 1; if (g.low) s.low = 1;   // 10 déc. 2026 : + chParti (titre d'un passage écarté)
      if (g.hors) s.hors = 1; if (g.garde) s.garde = 1; if (Number.isFinite(g.loin) && g.loin > 0) s.loin = Math.min(99, Math.round(g.loin));   // 9 déc. 2026 : voix lointaines (moteur/voix.js)
      return s;
    });
    while (names.length < 3 || names.length <= segs.reduce((m, g) => Math.max(m, g.s), 0)) names.push(`Interlocuteur ${names.length + 1}`);
    const rec = { id: r.id, meta: [0, 1, 2].map(k => str(r.meta[k], 500) || ['À préciser : interlocuteur', 'Interview reprise', 'À préciser : lieu'][k]), names,
      parts: r.parts.map((p, k) => ({ type: /^audio\/[\w.+-]+(;\s*codecs=[\w.,"-]+)?$/.test(p && p.type) ? p.type : 'audio/mp4', ms: num(p && p.ms) || 0, bytes: audio[k].file ? audio[k].size : 0 })),
      ms: num(r.ms) || 0, segs, marks: list(r.marks).filter(m => num(m) !== undefined), lang: /^[a-z]{2,20}$/.test(r.lang || '') ? r.lang : 'french',   /* 8 déc. 2026, soir : allemand, italien… gardés */ ai: {}, done: true };
    for (const k of ['resume', 'titre', 'citations', 'question']) if (r.ai && r.ai[k] && typeof r.ai[k].text === 'string') rec.ai[k] = { text: r.ai[k].text, model: str(r.ai[k].model, 60), ...(num(r.ai[k].at) ? { at: r.ai[k].at } : {}) };   // 9 déc. 2026 (demande) : les clés de l'ancien TASKS (écran « Analyse » supprimé, moteur/ecrans.js) ; les résultats gardés restent lus
    if (int(r.combien) >= 1 && r.combien <= 6) rec.combien = r.combien;
    if (int(r.marksFaits)) rec.marksFaits = Math.min(r.marksFaits, rec.marks.length);   // 5 déc. 2026 : moments déjà devenus chapitres (pas recréés)
    if (r.ready) rec.ready = true;   // 11 déc. 2026 (demande) : le favori d'un fichier est ignoré
    if (int(r.heard)) rec.heard = Math.min(int(r.heard), rec.parts.length);
    for (const k of ['joints', 'check']) if (Array.isArray(r[k])) rec[k] = r[k].filter(n => Number.isInteger(n) && n >= 0).slice(0, 500);
    if ([true, 'voix', 'parts'].includes(r.guessed)) rec.guessed = r.guessed;
    if (Number.isInteger(r.journaliste) && r.journaliste >= -1 && r.journaliste < names.length) rec.journaliste = r.journaliste;   // 10 déc. 2026 : -1 = personne
    if (r.quiOk === true) rec.quiOk = true;   // 10 déc. 2026 : « qui parle » validé (dans l'empreinte : un changement refait la copie)
    if (r.langSure === true) rec.langSure = true;
    if (r.lointaines === true) rec.lointaines = true;   // 9 déc. 2026 : case « Ignorer les voix lointaines » (moteur/voix.js)   // 9 déc. 2026 (relecture Fable) : langue reconnue par le service, gardée à l'export / import (Sauve.fusion la reprend)
    if (MODELS.voice.some(m => m[0] === r.where)) rec.where = r.where;
    set(rec, 'timing', str(r.timing, 200)); set(rec, 'photo', img(r.photo));
    if (r.placeImg && typeof r.placeImg.place === 'string') rec.placeImg = { place: str(r.placeImg.place, 300), src: img(r.placeImg.src), page: Sauve.wiki(r.placeImg.page) };
    return rec;
  },
  async restore(file) {
    const say = t => { Sauve.restoreNote = { text: t, ok: null }; draw(); };
    const stop = t => { Sauve.restoreNote = { text: t + ' Rien n’a été ajouté ni changé.', ok: false }; draw(); };
    if (Sauve.working) return;
    Sauve.working = 'restore'; say('Lecture du fichier…');
    let id = null;
    try {
      let zip;
      try { zip = await Sauve.unzip(file); }
      catch (e) { return stop(PAS_LU(e) ? illisibleTexte() : e.code === 'packed' ? 'Ce fichier .zip a été recompressé (souvent en l’ouvrant sur un ordinateur). Utilisez le fichier d’origine, tel que l’appli l’a envoyé.' : e.code === 'incomplete' ? 'Ce fichier est incomplet (il a peut-être été coupé pendant un transfert) ou ce n’est pas une sauvegarde de À Voix Haute.' : 'Ce fichier est abîmé : il ne se lit pas comme une sauvegarde de À Voix Haute.'); }
      const entry = Sauve.fiche_(zip);
      if (!entry || entry.size > 40e6) return stop('Ce fichier n’est pas une sauvegarde de À Voix Haute.');
      let doc;
      try { doc = JSON.parse(await entry.blob.text()); } catch (e) { return stop(PAS_LU(e) ? illisibleTexte() : 'Ce fichier est abîmé : la fiche de l’interview est illisible.'); }
      if (!doc || doc.format !== Sauve.FORMAT) return stop('Ce fichier n’est pas une sauvegarde de À Voix Haute.');
      if (!(doc.version <= Sauve.VERSION)) return stop('Cette sauvegarde vient d’une version plus récente de l’appli. Mettez l’appli à jour, puis réessayez.');
      const r = doc.interview, audio = doc.audio;
      const ok = r && Sauve.jour(r.id) && Array.isArray(r.meta) && r.meta.length >= 3 && Array.isArray(r.names) && Array.isArray(r.parts) && Array.isArray(r.segs) && Array.isArray(audio) && audio.length === r.parts.length;
      if (!ok) return stop('Ce fichier est abîmé : la fiche de l’interview est incomplète.');
      if (r.parts.length > Sauve.MAX.parts || r.segs.length > Sauve.MAX.segs || r.segs.some(g => g && typeof g.x === 'string' && g.x.length > Sauve.MAX.texte)) return stop('Ce fichier contient bien plus de texte ou de sons qu’une interview : il est refusé.');
      for (const [k, a] of audio.entries()) {
        if (!a || typeof a !== 'object') return stop('Ce fichier est abîmé : la fiche de l’interview est incomplète.');
        if (!a.file) continue;
        const z = zip[a.file];
        if (!z || z.size !== a.size) return stop('Ce fichier est incomplet : il manque une partie du son.');
        say(`Vérification du son (${k + 1} sur ${audio.length})…`);
        if (z.crc !== a.crc || await Sauve.crc(z.blob) !== a.crc) return stop('Ce fichier est abîmé : le son ne correspond plus à ce qui a été sauvegardé.');
      }
      if (Corbeille.has(r.id)) { Sauve.restoreNote = { text: `« ${r.meta[1]} » vient d’être supprimée : ${touchez} « Récupérer »${Corbeille.ou(r.id)}.`, ok: false }; return; }   // 9 déc. 2026 (relecture Fable v26) : dit où est le bouton
      // 7 déc. 2026 (demande) : déjà dans l'appli (même identifiant, sinon même son) → règles de Sauve.compare.
      const cleaned = Sauve.clean(r, audio), hf = Sauve.empreinte(cleaned);
      say('Recherche de l’interview dans l’appli…');
      const target = await Sauve.trouve(r.id, audio);
      if (target) { Sauve.restoreNote = await Sauve.compare(target, { cleaned, hf, parent: typeof doc.parent === 'string' ? doc.parent : null, audio, zip, savedAt: doc.savedAt }); return; }
      if ((await Base.all()).some(x => x.id === r.id)) { Sauve.restoreNote = { text: `« ${r.meta[1]} » est déjà dans l’appli : rien n’a été changé.`, ok: false }; return; }
      // Écriture : le son d'abord, la fiche en dernier (sans fiche, rien n'apparaît dans la liste). En cas d'échec, tout est retiré.
      id = r.id;
      const rec = cleaned;
      rec.echange = hf;   // 7 déc. 2026 (demande) : dernier échange = ce fichier
      for (const [part, a] of audio.entries()) {
        if (!a.file) continue;
        say('Rangement du son dans l’appli…');
        await Sauve.ecrisSon(id, part, zip[a.file].blob);
      }
      rec.backup = { at: Number.isFinite(doc.savedAt) ? doc.savedAt : Date.now(), stamp: Sauve.stamp(rec), how: 'restored' };
      await Base.save(rec);
      id = null;
      let at = DATA.findIndex(d => !d.rec || d.rec.id < rec.id);
      if (at < 0) at = DATA.length;
      const open = DATA[S.cur];   // la liste se décale : l'interview ouverte reste la même (revue, n° 4)
      DATA.splice(at, 0, row(rec)); talks.splice(at, 0, rec.segs);
      S.cur = Math.max(0, DATA.indexOf(open)); S.segs = talks[S.cur] || []; S.del = null;
      Sauve.restoreNote = { text: `Interview importée : « ${rec.meta[1]} », avec le son et le texte.`, ok: true };
      Sauve.measuredAt = 0; Sauve.refresh();
    } catch (e) {
      if (id !== null) await Base.erase(id).catch(() => {});
      Sauve.restoreNote = { text: (e && e.name === 'QuotaExceededError' ? 'Il n’y a pas assez de place sur le téléphone pour reprendre cette interview.' : PAS_LU(e) ? illisibleTexte() : 'La reprise a échoué : ' + (e && e.message)) + ' Rien n’a été ajouté.', ok: false };
    } finally { Sauve.working = null; draw(); }
  },

  // ---------- Fichier d'interview d'une interview déjà là (7 déc. 2026, demande) ----------
  // Règles, dans l'ordre :
  //  - enregistrement ou transcription en cours sur l'interview → refus, rien changé ;
  //  - même contenu (même empreinte) → « déjà à jour, rien n'a été changé » ;
  //  - son différent (pas seulement une suite de parties en plus dans le fichier) → rien changé ;
  //  - pas encore de texte ici → tout est repris du fichier (le son déjà là n'est pas doublé) ; 8 déc. 2026 (relecture) : seulement si le
  //    fichier descend de celle d'ici ; sinon fusion sans question (Sauve.fusion : texte du fichier, fiche d'ici gardée) ;
  //  - le fichier descend de celle d'ici (parent du fichier = empreinte d'ici : rien n'a changé ici depuis) → mise à jour, dite ;
  //  - le fichier EST le dernier échange et celle d'ici a changé depuis → fichier plus ancien, rien changé ;
  //  - sinon (modifiée des deux côtés, ou parenté inconnue) → rien changé ; question sous le bouton d'import (Sauve.question),
  //    « Garder celle d'ici » / « Prendre celle du fichier ». Pas de fenêtre.
  // Toute mise à jour peut être annulée tant que l'interview n'a pas changé depuis (Sauve.annule, bouton sous le message).
  question: null, annule: null,
  occupe: rec => Sauve.live(rec) || !!(typeof Reel !== 'undefined' && Reel.job && Reel.job.id === rec.id),
  ecrisSon: async (id, part, blob) => { for (let o = 0, n = 0; o < blob.size; o += 2097152, n++) await Base.chunk({ id, part, n, data: await blob.slice(o, o + 2097152).arrayBuffer() }); },
  effaceSon: (id, part) => Base.run('chunks', 'readwrite', s => s.delete(Base.partRange(id, part))),
  // L'interview de l'appli qui correspond : même identifiant, sinon même son (taille et somme de contrôle de chaque partie).
  // Sert au fichier d'interview et au Word du 7 déc. (Sauve.fromWord).
  async trouve(id, audio) {
    const d = DATA.find(x => x.rec && x.rec.id === id);
    if (d) return d.rec;
    for (const x of Sauve.mine()) {
      if (x.parts.length !== audio.length || Sauve.live(x)) continue;
      if (x.parts.some((p, k) => Number.isFinite(p.bytes) && p.bytes > 0 && audio[k] && p.bytes !== audio[k].size)) continue;   // tri rapide, sans lire le son
      const blobs = []; for (let k = 0; k < x.parts.length; k++) blobs.push(await Sauve.readBlob(x, k));
      if (await Sauve.memeSon(blobs, audio)) return x;
    }
    return null;
  },
  // Rend la liste des parties du fichier à ajouter ici (suite du son), ou null si le son d'ici n'est pas le début de celui du fichier.
  async sonAccord(target, f) {
    if (target.parts.length > f.audio.length) return null;
    const ajout = [];
    for (let k = 0; k < f.audio.length; k++) {
      const a = f.audio[k];
      if (!a.file) continue;
      const b = k < target.parts.length ? await Sauve.readBlob(target, k) : null;
      if (!b) { ajout.push(k); continue; }
      if (b.size !== a.size || await Sauve.crc(b) !== a.crc) return null;
    }
    return ajout;
  },
  async compare(target, f) {
    const nom = target.meta[1];
    if (Sauve.occupe(target)) return { text: `Terminez d’abord l’enregistrement ou la transcription de « ${nom} », puis importez de nouveau le fichier. Rien n’a été changé.`, ok: false };
    const hl = Sauve.empreinte(target);
    if (hl === f.hf) {
      if (target.echange !== hl) { target.echange = hl; await Base.save(target); }
      return { text: `« ${nom} » est déjà à jour : rien n’a été changé.`, ok: true };
    }
    const ajout = await Sauve.sonAccord(target, f);
    if (!ajout) return { text: `« ${nom} » est déjà ici, mais avec un autre son que celui du fichier : rien n’a été changé.`, ok: false };
    const suite = ajout.length ? ` La suite du son a été ajoutée (${ajout.length === 1 ? 'une partie' : `${ajout.length} parties`}).` : '';
    // 8 déc. 2026 (relecture) : pas encore de texte ici. Tout n'est repris tel quel que si le fichier descend de celle d'ici (elle n'a
    // pas changé depuis). Sinon (son seul envoyé au Mac par « Via mon ordinateur », ou fiche remplie ici après l'envoi) : fusion sans
    // question (Sauve.fusion) : le texte vient du fichier, la fiche d'ici est gardée.
    if (!target.segs.length) return f.parent && f.parent === hl
      ? Sauve.applique(target, f, ajout, `« ${nom} » n’avait pas encore de texte ici : tout a été repris du fichier (texte, voix, repères…), le son déjà là est gardé.${suite}`)
      : Sauve.applique(target, f, ajout, `Texte ajouté à « ${nom} » ; la fiche d’ici est gardée.${suite}`, true);
    if (f.parent && f.parent === hl) return Sauve.applique(target, f, ajout, `« ${nom} » a été mise à jour avec le fichier, plus récent : elle n’avait pas changé ici depuis le dernier échange.${suite}`);
    if (target.echange && f.hf === target.echange) return { text: `« ${nom} » a changé ici depuis ce fichier, qui est plus ancien : rien n’a été changé.`, ok: null };
    if (Sauve.question) return { text: `« ${nom} » demande aussi un choix : importez ce fichier de nouveau après avoir répondu à la question.`, ok: null };   // une question à la fois
    const deux = !!(target.echange && f.parent === target.echange);
    Sauve.question = { id: target.id, hl, f, deux, nom, ici: target.segs.length, la: f.cleaned.segs.length };
    return null;
  },
  // Remplace l'interview d'ici par celle du fichier (identifiant d'ici gardé). Le son d'ici reste ; seules les parties en plus sont écrites.
  // 8 déc. 2026 (relecture) : fusion = vrai → Sauve.fusion (texte du fichier, fiche d'ici gardée), sans toucher à `backup`.
  async applique(target, f, ajout, texte, fusion = false) {
    const id = target.id, avant = JSON.parse(JSON.stringify(target));
    try { for (const k of ajout) await Sauve.ecrisSon(id, k, f.zip[f.audio[k].file].blob); }
    catch (e) { for (const k of ajout) await Sauve.effaceSon(id, k).catch(() => {}); throw e; }
    const neuf = fusion ? Sauve.fusion(target, f) : JSON.parse(JSON.stringify(f.cleaned));
    if (!fusion) neuf.parts = neuf.parts.map((p, k) => f.audio[k] && f.audio[k].file ? p : { ...p, bytes: (target.parts[k] && target.parts[k].bytes) || 0 });
    // propres à l’appareil : gardés (7 déc. 2026, demande ; 8 déc. 2026 (relecture) : `where` aussi)
    const auto = target.auto, wordBases = target.wordBases, where = target.where, backup = target.backup;
    for (const k of Object.keys(target)) delete target[k];
    Object.assign(target, neuf, { id, echange: f.hf });
    if (auto) target.auto = auto; if (wordBases) target.wordBases = wordBases; if (where) target.where = where;
    // Fusion : le résultat n'est dans aucun fichier ; l'état de la copie d'ici ne change pas (le nuage dit « modifiée » s'il y en avait une).
    if (fusion) { if (backup) target.backup = backup; }
    else target.backup = { at: Number.isFinite(f.savedAt) ? f.savedAt : Date.now(), stamp: Sauve.stamp(target), how: 'restored' };
    try { await Base.save(target); }
    catch (e) { for (const k of Object.keys(target)) delete target[k]; Object.assign(target, avant); for (const k of ajout) await Sauve.effaceSon(id, k).catch(() => {}); throw e; }
    Sauve.montre(target);
    Sauve.annule = { id, avant, ajout, apres: Sauve.empreinte(target), nom: target.meta[1] };
    return { text: texte, ok: true };
  },
  // 8 déc. 2026 (relecture) : fusion d'un fichier dans une interview d'ici qui n'a pas encore de texte, quand le fichier ne descend pas
  // d'elle (cas réel : l'iPhone envoie le son seul au Mac, qui le transcrit et renvoie un fichier d'interview à fiche « À préciser… »).
  // Rend la nouvelle interview, sans rien écrire. Du fichier : le texte et tout ce qui touche la transcription (passages, langue, voix
  // distinguées, parties écoutées, jonctions, repères déjà devenus chapitres, durée du calcul, résumés). D'ici : la fiche (sauf les
  // « À préciser… » que le fichier précise), les noms des voix donnés ici (même numéro de voix), les repères (plus ceux du fichier),
  // photo, relue, image du lieu, nombre de personnes ; à défaut, ceux du fichier.
  DEFAUT: /^(Interlocuteur( \d+)?|Vous|Voix \d+)$/,   // noms de voix écrits par l'appli (comme whoIn, moteur/ecrans.js)
  fusion(target, f) {
    const c = JSON.parse(JSON.stringify(f.cleaned)), ici = JSON.parse(JSON.stringify(target));
    const r = { ...ici };
    delete r.partial;   // une transcription laissée en route ici n'a plus lieu d'être : le texte arrive
    for (const k of ['segs', 'lang', 'langSure', 'guessed', 'heard', 'joints', 'check', 'marksFaits', 'timing']) { if (c[k] !== undefined) r[k] = c[k]; else delete r[k]; }
    r.ai = { ...(ici.ai || {}), ...(c.ai || {}) };
    r.meta = [0, 1, 2].map(k => /^À préciser/.test(ici.meta[k] || '') && c.meta[k] && !/^À préciser/.test(c.meta[k]) ? c.meta[k] : ici.meta[k]);
    // Noms : même numéro = même voix (les passages du fichier gardent leur numéro de voix).
    const n = Math.max((ici.names || []).length, c.names.length);
    r.names = Array.from({ length: n }, (_, k) => { const a = (ici.names || [])[k]; return a && !Sauve.DEFAUT.test(a) ? a : c.names[k] || a || `Interlocuteur ${k + 1}`; });
    // Repères : ceux du fichier en tête (pour que `marksFaits`, repris du fichier, désigne les bons), puis ceux d'ici, sans doublon (1 ms) ;
    // un repère présent des deux côtés garde la valeur d'ici.
    const pres = (l, m) => l.some(x => Math.abs(x - m) < 1), duFichier = [];
    for (const m of c.marks) if (!pres(duFichier, m)) { const a = (ici.marks || []).find(x => Math.abs(x - m) < 1); duFichier.push(a === undefined ? m : a); }
    r.marks = [...duFichier]; for (const m of ici.marks || []) if (!pres(r.marks, m)) r.marks.push(m);
    if (r.marksFaits !== undefined) r.marksFaits = Math.min(r.marksFaits, duFichier.length);
    for (const k of ['photo', 'ready', 'placeImg', 'combien', 'lointaines', 'journaliste', 'quiOk']) if (ici[k] === undefined && c[k] !== undefined) r[k] = c[k];
    // Son : les parties d'ici restent (durée prise du fichier si elle manquait ici), celles en plus viennent du fichier.
    r.parts = c.parts.map((p, k) => ici.parts[k] ? { ...ici.parts[k], ms: ici.parts[k].ms || p.ms } : p);
    r.ms = r.parts.length > ici.parts.length ? Math.max(c.ms, ici.ms || 0) : (ici.ms || c.ms);
    r.done = true;
    return r;
  },
  montre(rec) {
    refreshRow(rec);
    const i = DATA.findIndex(d => d.rec === rec);
    if (i >= 0 && i === S.cur) { S.segs = talks[i]; S.names = [...rec.names]; }
    Sauve.measuredAt = 0; Sauve.refresh();
  },
  async prendre() {
    const q = Sauve.question;
    if (!q || Sauve.working) return;
    Sauve.question = null; Sauve.working = 'restore';
    const non = t => ({ text: t + ' Rien n’a été changé.', ok: false });
    try {
      const d = DATA.find(x => x.rec && x.rec.id === q.id), rec = d && d.rec;
      Sauve.restoreNote = !rec ? non(`« ${q.nom} » n’est plus dans l’appli : importez de nouveau le fichier.`)
        : Sauve.occupe(rec) ? non(`Terminez d’abord l’enregistrement ou la transcription de « ${q.nom} ».`)
        : Sauve.empreinte(rec) !== q.hl ? non(`« ${q.nom} » a changé entre-temps : importez de nouveau le fichier pour choisir.`)
        : null;
      if (!Sauve.restoreNote) {
        const ajout = await Sauve.sonAccord(rec, q.f);
        Sauve.restoreNote = ajout ? await Sauve.applique(rec, q.f, ajout, `« ${q.nom} » a été remplacée par celle du fichier.`) : non(`Le son de « ${q.nom} » n’est plus le même que celui du fichier.`);
      }
    } catch (e) { Sauve.restoreNote = { text: (PAS_LU(e) ? illisibleTexte() : 'Le remplacement a échoué : ' + (e && e.message) + '.') + ' Rien n’a été changé.', ok: false }; }
    finally { Sauve.working = null; draw(); }
  },
  garder() {
    const q = Sauve.question; Sauve.question = null;
    if (q) Sauve.restoreNote = { text: `« ${q.nom} » : celle d’ici est gardée, rien n’a été changé.`, ok: null };
    draw();
  },
  async defaire() {
    const u = Sauve.annule;
    if (!u || Sauve.working) return;
    Sauve.annule = null; Sauve.working = 'restore';
    try {
      const d = DATA.find(x => x.rec && x.rec.id === u.id), rec = d && d.rec;
      if (!rec) Sauve.restoreNote = { text: `« ${u.nom} » n’est plus dans l’appli : rien à annuler.`, ok: null };
      else if (Sauve.occupe(rec) || Sauve.empreinte(rec) !== u.apres) Sauve.restoreNote = { text: `« ${u.nom} » a changé depuis : l’annulation n’est plus possible.`, ok: false };
      else {
        for (const k of Object.keys(rec)) delete rec[k];
        Object.assign(rec, u.avant);
        await Base.save(rec);
        for (const k of u.ajout) await Sauve.effaceSon(u.id, k);
        Sauve.montre(rec);
        Sauve.restoreNote = { text: `Changement annulé : « ${rec.meta[1]} » est revenue comme avant l’import.`, ok: true };
      }
    } catch (e) { Sauve.restoreNote = { text: PAS_LU(e) ? illisibleTexte() : 'L’annulation a échoué : ' + (e && e.message), ok: false }; }
    finally { Sauve.working = null; draw(); }
  },
  // Sous le bouton « Importer un enregistrement » : la question (même style que « Supprimer cette interview ? »), ou le bouton d'annulation.
  importQuestion() {
    const q = Sauve.question;
    if (q) {
      const pourquoi = q.deux ? 'a été modifiée ici et dans le fichier depuis le dernier échange' : 'est déjà ici, mais pas comme dans le fichier, et l’appli ne peut pas savoir laquelle est la plus récente';
      const n = k => `${k} passage${k > 1 ? 's' : ''}`;
      return `<div class="card" id="import-question" style="margin-top:8px"><div class="bkrow ask" style="border-top:0"><p>« ${esc(q.nom)} » ${pourquoi}. Rien n’a été changé pour l’instant. Laquelle garder ?<br><span class="small mut">Ici : ${n(q.ici)}. Dans le fichier : ${n(q.la)}${Number.isFinite(q.f.savedAt) ? ` (fait le ${Sauve.when(q.f.savedAt)})` : ''}.</span></p><button class="no" data-act="importGarder" ${Sauve.working ? 'disabled' : ''}>Garder celle d’ici</button><button class="yes" data-act="importPrendre" ${Sauve.working ? 'disabled' : ''}>Prendre celle du fichier</button></div></div>`;
    }
    return Sauve.annule && Sauve.restoreNote && Sauve.restoreNote.ok ? `<button class="btn soft" data-act="importDefaire" style="margin:0 4px 8px;width:auto;padding:8px 14px" ${Sauve.working ? 'disabled' : ''}>Annuler ce changement</button>` : '';
  },

  // ---------- Retour d'une interview par son Word (7 déc. 2026, demande) ----------
  // Le Word d'une copie contenait, caché, la fiche de l'interview. 7 déc. 2026 (demande) : Fichiers.docx n'écrit plus de partie cachée ;
  // ficheWord et fromWord restent pour LIRE les Word déjà envoyés (copies du 7 déc.). À l'import :
  //  1. l'interview est déjà dans l'appli (même identifiant, ou même son : taille et somme de contrôle de chaque partie)
  //     → son texte, ses noms et ses repères sont repris du Word ; le son et la fiche de l'appareil restent ;
  //     7 déc. 2026 (demande) : le texte n'est repris que si l'interview n'en a pas encore (un texte différent est gardé, jamais écrasé) ;
  //     les repères sont fusionnés (ceux de l'appareil restent) ; `where` et tout ce qui n'est pas dans la fiche minimale ne bougent pas.
  //     Le texte repris est la transcription gardée dans la fiche cachée, pas les changements faits dans Word lui-même ;
  //  2. sinon, si le son a été choisi avec le Word → l'interview est recréée en entier ;
  //  3. sinon → on dit de choisir le Word et le son ensemble.
  b64(text) { const u = new TextEncoder().encode(text); let t = ''; for (let i = 0; i < u.length; i += 32768) t += String.fromCharCode(...u.subarray(i, i + 32768)); return btoa(t); },
  unb64: b => new TextDecoder().decode(Uint8Array.from(atob(b), c => c.charCodeAt(0))),
  async entryText(e) {
    if (!e.method) return e.blob.text();
    return new Response(e.blob.stream().pipeThrough(new DecompressionStream('deflate-raw'))).text();
  },
  // Rend la fiche cachée d'un Word, ou null (Word d'ailleurs, ou d'avant le 7 déc. 2026).
  async ficheWord(file) {
    let zip; try { zip = await Sauve.unzip(file, true); } catch (e) { return null; }
    for (const [name, e] of Object.entries(zip)) {
      if (!/^customXml\/[^/]+\.xml$/i.test(name) || e.size > 80e6) continue;
      const m = (await Sauve.entryText(e).catch(() => '')).match(/<(?:\w+:)?fiche xmlns(?::\w+)?="urn:a-voix-haute:fiche">([A-Za-z0-9+/=\s]+)</);
      if (!m) continue;
      try { const doc = JSON.parse(Sauve.unb64(m[1].replace(/\s+/g, ''))); return doc && doc.format === Sauve.FORMAT ? doc : null; } catch (x) { return null; }
    }
    return null;
  },
  // Vrai si les sons (Blob) ont la taille et la somme de contrôle notées dans la fiche.
  async memeSon(blobs, audio) {
    if (blobs.length !== audio.length) return false;
    for (const [k, a] of audio.entries()) { const b = blobs[k]; if (!b || !a.size || b.size !== a.size || await Sauve.crc(b) !== a.crc) return false; }
    return true;
  },
  // Rend { note, used } : used = les sons choisis avec le Word et utilisés pour recréer l'interview.
  async fromWord(file, sounds) {
    const non = (text, ok = false) => ({ note: { text, ok }, used: [] });
    const doc = await Sauve.ficheWord(file);
    // 7 déc. 2026 (demande) : un Word ne sert plus à passer d'un appareil à l'autre ; le message renvoie au fichier d'interview.
    // 8 déc. 2026 (relecture) : les Word ne contiennent plus de fiche (aucun Word ne sert au retour) : message court et juste.
    if (!doc) return non(`« ${file.name} » : ce Word ne contient pas d’interview. Pour reprendre l’interview, choisissez plutôt le fichier .zip d’origine de sa copie (« Sauvegarder une copie »).`, null);
    if (!(doc.version <= Sauve.VERSION)) return non('Ce Word vient d’une version plus récente de l’appli. Mettez l’appli à jour, puis réessayez.');
    // 7 déc. 2026 (demande) : un Word d'avant (fiche complète : service, photo, résumés…) est ramené à la fiche minimale ; le reste est ignoré.
    const r = doc.interview && typeof doc.interview === 'object' ? Sauve.fiche(doc.interview) : null, audio = doc.audio;
    if (!(r && Sauve.jour(r.id) && Array.isArray(r.meta) && r.meta.length >= 3 && Array.isArray(r.names) && Array.isArray(r.parts) && Array.isArray(r.segs) && Array.isArray(audio) && audio.length === r.parts.length && audio.every(a => a && typeof a === 'object')))
      return non(`La fiche cachée dans « ${file.name} » est abîmée.`);
    if (r.parts.length > Sauve.MAX.parts || r.segs.length > Sauve.MAX.segs || r.segs.some(g => g && typeof g.x === 'string' && g.x.length > Sauve.MAX.texte)) return non('Ce Word contient bien plus de texte qu’une interview : il est refusé.');
    const c = Sauve.clean(r, audio.map(a => ({ ...a, file: a.size ? 'son' : null })));
    // 1. Déjà dans l'appli ?
    // 7 déc. 2026 (demande) : même recherche que pour le fichier d'interview (Sauve.trouve).
    const target = await Sauve.trouve(r.id, audio);
    if (target) {
      if (Sauve.occupe(target)) return non('Terminez d’abord l’enregistrement ou la transcription en cours.');
      // Le son renvoyé avec le Word est déjà dans l'appli : il n'est pas importé une deuxième fois.
      const used = [];
      for (const s of sounds) { if (!audio.some(a => a.size && a.size === s.size)) continue; const c = await Sauve.crc(s); if (audio.some(a => a.size === s.size && a.crc === c)) used.push(s); }
      // 7 déc. 2026 (demande) : repères fusionnés — ceux de l'appareil restent, ceux du Word s'ajoutent à la fin (sans doublon : même temps).
      // À la fin, pour que `marksFaits` (les premiers repères déjà devenus chapitres) reste juste.
      const marks = target.marks || [], plus = c.marks.filter((m, i) => !marks.some(x => Math.abs(x - m) < 1) && !c.marks.slice(0, i).some(x => Math.abs(x - m) < 1));
      const ajout = plus.length ? ` ${plus.length === 1 ? 'Un repère du Word a été ajouté' : `${plus.length} repères du Word ont été ajoutés`}.` : '';
      const texte = segs => JSON.stringify(segs.filter(g => !g.hors).map(g => [g.s, g.x]));   // 9 déc. 2026 : les passages écartés ne sont pas dans le Word
      const range = async () => { await Base.save(target); refreshRow(target); if (DATA[S.cur] && DATA[S.cur].rec === target) { S.segs = talks[S.cur]; S.names = [...target.names]; } };
      if (target.segs.length) {
        // Un texte est déjà là : il est gardé (même s'il diffère), seuls les repères manquants s'ajoutent. Pas de fenêtre de confirmation (demande).
        if (plus.length) { target.marks = [...marks, ...plus]; await range(); }
        if (texte(target.segs) === texte(c.segs)) return { note: { text: plus.length ? `« ${target.meta[1]} » a déjà ce texte : il est gardé.${ajout}` : `« ${target.meta[1]} » a déjà ce texte : rien n’a été changé.`, ok: true }, used };
        return { note: { text: `« ${target.meta[1]} » a déjà un texte sur cet appareil : il est gardé. Pour prendre celui du Word, supprimez d’abord l’interview, puis importez le Word et son son ensemble.${ajout}`, ok: null }, used };
      }
      // Pas encore de texte : celui de la fiche cachée est repris, avec les noms des voix et la langue. `where` (choix de transcription de
      // l'appareil) et tout ce qui n'est pas dans la fiche minimale restent tels quels.
      // 8 déc. 2026 (relecture) : les repères du Word passent en tête, pour que `marksFaits` (repris du Word) désigne les bons ; ceux de
      // l'appareil suivent. `heard` (parties déjà écoutées pour « qui parle ») est repris s'il est dans la fiche.
      const duWord = c.marks.filter((m, i) => !c.marks.slice(0, i).some(x => Math.abs(x - m) < 1));
      Object.assign(target, { segs: c.segs, names: c.names, lang: c.lang, marks: [...duWord, ...marks.filter(m => !duWord.some(x => Math.abs(x - m) < 1))] });
      if (c.marksFaits) target.marksFaits = Math.min(c.marksFaits, duWord.length); else delete target.marksFaits;
      for (const k of ['journaliste', 'quiOk']) if (c[k] !== undefined) target[k] = c[k]; else delete target[k];   // 10 déc. 2026 : vont avec les noms
      const heard = doc.interview.heard;
      if (Number.isInteger(heard) && heard >= 0) target.heard = Math.min(heard, (target.parts || []).length);
      if (c.guessed !== undefined) target.guessed = c.guessed;
      target.meta = target.meta.map((v, k) => /^À préciser/.test(v) && !/^À préciser/.test(c.meta[k]) ? c.meta[k] : v);
      await range();
      return { note: { text: `Texte ajouté à « ${target.meta[1]} » (les changements faits dans Word lui-même ne sont pas repris).${ajout}`, ok: true }, used };
    }
    // 2. Recréer l'interview avec le son choisi en même temps
    const pick = [];
    for (const a of audio) {
      let f = null;
      for (const s of sounds) if (!pick.includes(s) && a.size && s.size === a.size && await Sauve.crc(s) === a.crc) { f = s; break; }
      if (!f) return non(`Le son de « ${c.meta[1]} » n’est pas dans l’appli : choisissez le Word et le son ensemble.`);
      pick.push(f);
    }
    if (Corbeille.has(c.id)) return non(`« ${c.meta[1]} » vient d’être supprimée : ${touchez} « Récupérer »${Corbeille.ou(c.id)}.`);
    if ((await Base.all()).some(x => x.id === c.id)) c.id = Date.now();
    try {
      for (const [part, blob] of pick.entries())
        for (let o = 0, n = 0; o < blob.size; o += 2097152, n++) await Base.chunk({ id: c.id, part, n, data: await blob.slice(o, o + 2097152).arrayBuffer() });
      await Base.save(c);
    } catch (e) {
      await Base.erase(c.id).catch(() => {});
      return non((e && e.name === 'QuotaExceededError' ? 'Il n’y a pas assez de place pour reprendre cette interview.' : PAS_LU(e) ? illisibleTexte() : 'La reprise a échoué : ' + (e && e.message)) + ' Rien n’a été ajouté.');
    }
    let at = DATA.findIndex(d => !d.rec || d.rec.id < c.id); if (at < 0) at = DATA.length;
    const open = DATA[S.cur];
    DATA.splice(at, 0, row(c)); talks.splice(at, 0, c.segs);
    S.cur = Math.max(0, DATA.indexOf(open)); S.segs = talks[S.cur] || []; S.del = null;
    Sauve.measuredAt = 0; Sauve.refresh();
    // 7 déc. 2026 (demande) : le texte repris est celui de la fiche cachée ; le message le dit.
    return { note: { text: `Interview reprise : « ${c.meta[1]} », avec le son et le texte (les changements faits dans Word lui-même ne sont pas repris).`, ok: true }, used: pick };
  },

  // ---------- Écrans ----------
  stateColor: s => s === 'ok' ? 'var(--ink)' : s === 'changed' ? 'var(--warn)' : 'var(--mut)',
  // 4 déc. 2026, le soir (demande) : plus de flèche, la liste est toujours visible. 3 déc. : un seul bloc, les interviews sans copie à jour : tout sauvegarder, cocher
  // celles de son choix, ou en supprimer une (récupérable 30 minutes).
  sel: new Set(), ask: null,
  todo: () => Sauve.mine().filter(r => !Sauve.live(r) && Sauve.status(r) !== 'ok'),
  // 3 déc. 2026 (demande) : la place occupée est dans le bouton « Sauvegarder mes interviews ». 4 déc. : une barre, la place prise, le pourcentage, le maximum
  room() {
    const n = Sauve.mine().length, e = Sauve.est;
    if (!n || !Sauve.measuredAt) return '';
    const t = Sauve.total(), q = e && e.quota, p = q ? Math.min(100, t / q * 100) : 0, dit = p < 1 ? '< 1 %' : `${Math.round(p)} %`;
    // 4 déc. 2026, le soir (demande) : la place n'est plus dans le bouton. 5 déc. 2026 (demande) : section « Espace disque » à part, tout en bas
    // des Réglages, la barre dans un cadre comme « Affichage » (V.settings, moteur/ecrans.js) ; le titre de la section suffit.
    return q ? `<div class="espace"><div class="jauge" role="img" aria-label="${Sauve.mo(t)} utilisés, ${Sauve.mo(q - t)} disponibles"><i><b style="width:${p.toFixed(2)}%"></b></i><span>${Sauve.mo(t)} utilisés (${dit})</span><span>${Sauve.mo(q - t)} disponibles</span></div></div>`
      : `<div class="espace"><b>Utilisé par vos interviews</b><span>${Sauve.mo(t)}</span></div>`;
  },
  // 7 déc. 2026 (demande) : sur l’ordinateur, la phrase pensée pour l’iPhone est remplacée (selon, moteur/ecrans.js).
  // 9 déc. 2026 (demande) : texte de la sauvegarde sur le Mac, avec un « i » qui donne les exemples ; police 13,5 px (demande : « trop grosse par rapport au reste »).
  // 11 déc. 2026 (P16, validée) : cadre court : « Une interview qui n’est que sur ce Mac se perd si les données de Chrome sont effacées. » + le « i ».
  introMac: () => `<div style="padding:14px 16px;font-size:13.5px"><p style="margin:0 0 8px">Une interview qui n’est que sur ${APPAREIL === 'ordinateur' ? 'cet ordinateur' : 'ce Mac'} se perd si les données de Chrome sont effacées.<button class="infobtn petit" data-act="chromeInfo" aria-label="Exemples" aria-expanded="${!!Sauve.chromeInfo}">i</button></p>${Sauve.fragile()}${Sauve.chromeInfo ? '<div class="small mut" id="chrome-aide" style="margin:0 0 8px">Par exemple :<ul style="margin:4px 0 0;padding-left:18px"><li>Chrome &gt; Effacer les données de navigation, avec la case « Cookies et autres données des sites » cochée et la période « Toutes les périodes » ;</li><li>ou Réglages de Chrome &gt; Confidentialité &gt; Données des sites, puis suppression des données de alex123berlin.github.io.</li></ul></div>' : ''}${Auto.dispo() ? '' : '<p style="margin:0">Nous vous recommandons d’enregistrer vos interviews les plus importantes sur votre ordinateur.</p>'}</div>`,   // 9 déc. 2026 : Auto.bloc (sauvegarde automatique) remplace la recommandation quand Chrome sait choisir un dossier
  // 9 déc. 2026 (relecture Fable, M9) : Chrome / Safari a refusé de protéger la mémoire (navigator.storage.persist, Sauve.init) :
  // une phrase orange de plus sous la première, sans changer les autres textes. Rien quand la réponse est inconnue (null).
  fragile() {
    if (Sauve.persisted !== false) return '';
    // iPhone dans Safari : l'avertissement orange des « 7 jours » dit déjà de sauvegarder ; pas deux lignes orange à la suite.
    if (PHONE && !(navigator.standalone === true || (typeof matchMedia === 'function' && matchMedia('(display-mode: standalone)').matches))) return '';
    const t = PHONE ? 'Safari n’a pas protégé cette mémoire : sauvegardez vos interviews.' : `Chrome n’a pas protégé cette mémoire : s’il manque de place, il peut l’effacer.${Auto.dispo() && !Auto.dossier ? ' Activez la sauvegarde automatique.' : ''}`;
    return `<p class="small" id="memoire-fragile" style="margin:0 0 8px;color:var(--warn)">${t}</p>`;
  },
  // 9 déc. 2026 (demande : « les mêmes changements sur l'iPhone ») : même cadre que sur le Mac, phrases pour l'iPhone.
  // 9 déc. 2026 (demande) : pas de « i » sur l'iPhone.
  introTel: () => {
    const standalone = navigator.standalone === true || (typeof matchMedia === 'function' && matchMedia('(display-mode: standalone)').matches);
    // 11 déc. 2026 (P16, validée) : cadre court ; les avertissements orange (mémoire non protégée, Safari) restent quand ils s'appliquent.
    return `<div style="padding:14px 16px"><p style="margin:0">Une interview qui n’est que sur cet iPhone se perd si ${standalone ? 'l’appli est supprimée' : 'les données de Safari sont effacées'}.</p>${(Sauve.fragile() + (standalone ? '' : '<p class="small" style="margin:0 0 8px;color:var(--warn)">Dans Safari, l’iPhone peut effacer vos interviews après 7 jours sans visite. Sauvegardez-les, puis mettez l’appli sur l’écran d’accueil : Partager → « Sur l’écran d’accueil ».</p>')).replace(/margin:0 0 8px/g, 'margin:8px 0 0')}</div>`;
  },
  listCard() {
    const list = Sauve.todo(), busy = !!Sauve.working, wait = !busy && Sauve.ready && Sauve.ready.pending;
    Sauve.sel = new Set(list.map(r => r.id).filter(id => Sauve.sel.has(id)));
    const n = Sauve.sel.size, s = k => k > 1 ? 's' : '';
    const line = r => Sauve.ask === r.id
      ? `<div class="bkrow ask"><p>Supprimer cette interview ?</p><button class="yes" data-act="bkDelYes" data-id="${r.id}">Supprimer</button><button class="no" data-act="bkDelNo">Garder</button></div>`
      : `<div class="bkrow"><button class="pick" data-act="bkPick" data-id="${r.id}" role="checkbox" aria-label="Cocher ${esc(r.meta[1])}" aria-checked="${Sauve.sel.has(r.id)}" ${busy ? 'disabled' : ''}><i>${Sauve.sel.has(r.id) ? '✓' : ''}</i></button><button class="voir" data-act="open" data-i="${DATA.findIndex(d => d.rec === r)}" data-vient="settings" aria-label="Ouvrir ${esc(r.meta[1])}"><span><b>${esc(r.meta[1])}</b><span class="small" style="color:${Sauve.stateColor(Sauve.status(r))}">${Sauve.status(r) === 'none' ? 'Non sauvegardée' : esc(Sauve.label(r))} · ${Sauve.mo(Sauve.sizes.get(r.id) || 0)}</span></span></button><button class="jeter" data-act="bkDel" data-id="${r.id}" aria-label="Supprimer ${esc(r.meta[1])}" ${busy ? 'disabled' : ''}>${ic.trash}</button></div>`;
    const note = (Sauve.noteId === 'all' || Sauve.fromSettings) && Sauve.note ? `<p class="small mut" style="margin:10px 0 0" role="status">${esc(Sauve.note)}</p>` : '';
    // 9 déc. 2026 (demande) : sur le Mac, le texte de la sauvegarde et la liste sont dans un seul cadre ; la liste « Interviews sans copie de
    // sécurité » ne s'ouvre qu'au clic (flèche à droite). Elle reste ouverte pendant une sauvegarde ou quand un message est à lire.
    const ouvert = Sauve.ouvert || busy || wait || !!note;
      // 9 déc. 2026 (demande) : sauvegarde automatique allumée, la ligne « Interviews sans copie de sécurité » n’apparaît que s’il en reste.
    const entete = `${PHONE ? Sauve.introTel() : Sauve.introMac()}${!PHONE && Auto.dossier && !(list.length || busy || wait || note) ? '' : `<button class="row bkouvrir" data-act="bkOuvrir" aria-expanded="${ouvert}" style="width:100%;border-top:1px solid var(--line)"><span style="text-align:left;flex:1;min-width:0"><span style="font-size:13.5px">Les interviews non exportées sous forme de Word sont indiquées dans la liste des interviews avec un petit nuage barré.</span>${list.length ? '' : `<br><span class="small mut">${!Sauve.mine().length ? 'Aucune interview enregistrée' : Auto.dossier && Sauve.mine().every(r => r.backup && r.backup.how === 'auto') ? 'Chacune est copiée dans le dossier choisi' : 'Une copie envoyée pour chacune : à vérifier'}</span>`}</span><svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" style="flex:none;color:var(--acc);transform:rotate(${ouvert ? 180 : 0}deg)"><path d="M6 9l6 6 6-6"/></svg></button>`}`;
    return `<div class="card" id="bk-liste">${entete}
    ${ouvert && (list.length || wait || busy || note) ? `${list.map(line).join('')}<div class="bkfoot">${busy ? `<p class="small mut" id="bk-say" style="margin:0">${esc(Sauve.say)}</p>`
      : wait ? `<button class="btn" data-act="bkReady">${Sauve.ready.items.length > 1 ? `Choisir où ranger les ${Sauve.ready.items.length} copies` : 'Choisir où la ranger'}</button>`
      : list.length ? `<button class="btn" data-act="bkAll">${n ? `Sauvegarder la sélection (${n})` : `Tout sauvegarder (${list.length})`}</button>` : '<p class="small mut" style="margin:0">Rien à sauvegarder.</p>'}${note}</div>` : ''}</div>${!PHONE && Auto.dispo() ? `<div class="card" id="auto-carte" style="margin-top:12px;padding:14px 16px;font-size:13.5px">${Auto.bloc()}</div>` : ''}`;   // 10 déc. 2026 (demande) : la sauvegarde automatique dans son propre cadre, sous celui de la mémoire du logiciel
  },
  // Bloc des Réglages
  settings() {
    // 7 déc. 2026 (demande) : sur l’ordinateur, la phrase pensée pour l’iPhone est remplacée (selon, moteur/ecrans.js).
    // Sur l’ordinateur, l’avertissement « ouverte dans Safari » n’est pas montré : il ne parle que de l’iPhone.
    // 8 déc. 2026 (demande, ligne 5) : avertissement Safari raccourci ; « l’app » devient « l’appli » dans les phrases (relecture).
    if (!Sauve.measuredAt || Date.now() - Sauve.measuredAt > 30000) Sauve.refresh();
    return `<h3 class="section">Sauvegarde</h3>${Sauve.placeBox('reglages')}
    ${Sauve.listCard()}`;   // 9 déc. 2026 : la corbeille est dans sa propre rubrique, juste après (V.settings, moteur/ecrans.js)
  },
  // Gestes. Rend « vrai » si le geste est traité ici.
  action(a, el, rec) {
    if (S.copie && !INTERVIEW(pageDroite())) S.copie = 0;   // 7 déc. 2026 (relecture) : sur l'ordinateur, la copie ouverte sur l'interview de droite reste, même si l'on agit à gauche (iPhone : comme ICI())
    if (a === 'bkWay') { Sauve.pick = el.dataset.way; Sauve.ready = null; Sauve.note = ''; draw(); return true; }
    // 10 déc. 2026 (décision de l'utilisateur) : sur le Mac aussi, la liste s'ouvre dans l'interview (à droite), « Sur cet ordinateur » déjà choisi.
    // 10 déc. 2026 (demande) : « Valider la sauvegarde » touché sans choix : rien ne part, une phrase le dit dans la liste.
    if (a === 'bkOne' && rec && el.dataset.valider && !el.dataset.way) { Sauve.note = Sauve.CHOISIR; Sauve.noteId = rec.id; draw(); return true; }
    if (a === 'bkOne' && rec && (PHONE ? ICI() : ICI() || INTERVIEW(pageDroite())) && !S.sheet && !el.dataset.way) {
      if (Sauve.working) return true;
      S.copie = rec.id; S.choix = null; Sauve.pick = null; Sauve.ready = null;   /* 10 déc. 2026 (maquette options-resumer, validée) : rien de coché à l’ouverture ; une ligne touchée fait venir « Valider la sauvegarde » */ Sauve.note = ''; draw(); return true;
    }
    if (a === 'bkClose') { S.choix = null; S.copie = 0; Sauve.pick = null; Sauve.ready = null; Sauve.note = ''; draw(); return true; }
    if (a === 'bkOne' && rec) {
      Sauve.fromSettings = false;
      S.sheet = (ICI() || (!PHONE && INTERVIEW(pageDroite()))) && !S.sheet ? null : { t: 'bk', place: !!(S.sheet && (S.sheet.t === 'place' || S.sheet.place)) };
      Sauve.saveOne(rec); return true;
    }
    if (a === 'bkPick') { const id = +el.dataset.id; if (!Sauve.sel.delete(id)) Sauve.sel.add(id); Sauve.ready = null; Sauve.note = ''; draw(); return true; }
    if (a === 'bkDel') { Sauve.ask = +el.dataset.id; draw(); return true; }
    if (a === 'bkDelNo') { Sauve.ask = null; draw(); return true; }
    if (a === 'bkDelYes') { const d = DATA.find(x => x.rec && x.rec.id === +el.dataset.id); Sauve.ask = null; Sauve.ready = null; if (d && !Sauve.live(d.rec)) remove(d, 'settings'); else draw(); return true; }
    if (a === 'bkFree') { const d = DATA.find(x => x.rec && x.rec.id === +el.dataset.id), at = S.screen === 'record' ? 'record' : 'home'; if (d && !Sauve.live(d.rec)) { const vite = el.dataset.vite === "1"; remove(d, at); const g = vite && Corbeille.list.find(x => x.d === d); if (g) Corbeille.purge(g).then(() => draw()).catch(fail); } return true; }   // 10 déc. 2026 (relecture Fable v26) : place qui manque (choix figé dans le bouton, data-vite, comme le texte affiché) : effacée tout de suite (copie vérifiée, place nécessaire pour reprendre) ; sinon, corbeille de 30 minutes
    if (a === 'place') { Sauve.openPlace(); draw(); return true; }
    if (a === 'bkReady') { Sauve.saveReady(); return true; }
    if (a === 'bkOuvrir') { Sauve.ouvert = !Sauve.ouvert; draw(); return true; }
    if (a === 'chromeInfo') { Sauve.chromeInfo = !Sauve.chromeInfo; draw(); return true; }
    // 9 déc. 2026 (demande) : copie automatique dans un dossier (Auto, en fin de fichier). Chaque geste est un clic : Chrome l'exige.
    if (a === 'autoSw') { if (Auto.dossier) Auto.arrete(); else Auto.choisir(); return true; }
    if (a === 'autoAutre') { Auto.choisir(); return true; }
    if (a === 'autoAcces') { Auto.redonne(); return true; }
    if (a === 'bkAll') { Sauve.fromSettings = true; Sauve.saveAll(); return true; }
    // 7 déc. 2026 (demande) : question sous « Importer un enregistrement », et annulation d'une mise à jour par fichier d'interview.
    if (a === 'importGarder') { Sauve.garder(); return true; }
    if (a === 'importPrendre') { Sauve.prendre(); return true; }
    if (a === 'importDefaire') { Sauve.defaire(); return true; }
    return false;
  }
};

// ---------- Exporter en Word (7 déc. 2026 (demande)) ----------
// Sur l'ordinateur et (depuis le 10 déc. 2026, demande) sur l'iPhone, dans le menu « Options » d'une interview qui a du texte (Reel.pied, moteur/ecrans.js) : un Word PROPRE,
// <sujet>_<date>_1-texte.docx (avec l'heure si une autre interview a le même sujet le même jour, comme saveAll), remis au menu de partage
// ou téléchargé (Sauve.deliver). Ce n'est pas une copie : l'interview n'est PAS marquée « copiée » (rec.backup ne change pas).
// Préparation du retour des corrections faites dans Word (second lot, pas encore codé) : à chaque export remis, l'interview garde sur
// CET appareil une « photo » minimale du texte exporté, rec.wordBases = { at, nom, segs: [{ s, x }] }. Elle n'entre ni dans le Word, ni
// dans une copie : Sauve.fiche et Sauve.clean ne reprennent que leurs champs connus, et Sauve.stamp ne la compte pas.
Object.assign(Sauve, {
  wordBusy: null,
  // 10 déc. 2026 (demande) : plus AUCUN bouton Word (iPhone et Mac) : le Word mis en page est dans chaque copie (Sauve.build), qui
  // s’appelle « Sauvegarder une copie » partout. Sauve.word fabrique ce Word ; Sauve.exportWord n’a plus de bouton.
  boutonWord: () => '',
  boutonsTel: rec => Sauve.bouton(rec, 'btn'),
  boutonsMac: rec => Sauve.bouton(rec, 'btn'),
  word(rec) {
    const jour = r => Sauve.jourLocal(new Date(r.id));
    const double = Sauve.mine().some(o => o.id !== rec.id && o.meta[1] === rec.meta[1] && jour(o) === jour(rec));
    // 10 déc. 2026 (demande) : date en haut à droite, puis le nom de l'interview au centre ; plus la phrase « Les voix ont été distinguées
    // par un logiciel… » dans le Word. Sous le titre : interlocuteur · lieu · durée (et la ligne des passages écartés s'il y en a).
    const ligne = [rec.meta[0], rec.meta[2]].filter(v => v && !v.startsWith('À préciser')).concat(short(rec.ms)).join(' · ');
    const text = Voix.export(rec, ligne); text.intro = text.intro.replace(/\nLes voix ont été distinguées par un logiciel : à vérifier avant de citer\./, '');
    const date = new Date(rec.id).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
    // Garde : le texte ajouté par l'appli (en-tête) ne nomme aucun service ; ce que la personne a écrit (sujet, lieu, noms, texte) est mis de côté.
    let ajoute = text.intro; for (const v of rec.meta) if (v) ajoute = ajoute.split(v).join('');
    if (Sauve.SERVICES.test(ajoute)) throw new Error('l’en-tête du Word nommait un service : export annulé par sécurité');
    return new File([Fichiers.docx(typeof titreAffiche === 'function' ? titreAffiche(rec) : rec.meta[1], text.intro, text.segs, rec.names, date, rec.journaliste, rec.ai)], `${Sauve.base(rec, double)}_1-texte.docx`,
      { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
  },
  async exportWord(rec) {
    // 8 déc. 2026 (relecture) : pas pendant qu'une copie se prépare, et la copie prête (« Choisir où la ranger ») reste prête.
    if (Sauve.working || Sauve.wordBusy || !rec || !rec.segs.length) return;
    Sauve.wordBusy = rec.id;
    const dit = t => { Sauve.note = t; Sauve.noteId = rec.id; };
    try {
      const f = Sauve.word(rec), how = await Sauve.deliver([{ files: [f] }]);   // le Word est fait tout de suite : le geste vaut pour le partage
      if (how === 'picker-cancelled') { Sauve.wordBusy = null; return draw(); }   // 8 déc. 2026 : fenêtre fermée sans choisir, rien ne se passe
      if (how === 'shared' || how === 'downloaded' || how === 'saved') {
        // 8 déc. 2026 (demande, ligne 8) : « Word enregistré dans le dossier Téléchargements ».
        dit(how === 'saved' ? `Word enregistré : « ${Sauve.ou.noms[0]} ».` : how === 'shared' ? `Word remis au menu de partage ${DU_APPAREIL} : « ${f.name} ».` : PHONE ? `Word téléchargé : « ${f.name} ». Vérifiez qu’il est bien dans Fichiers, dossier Téléchargements.` : `Word enregistré dans le dossier Téléchargements : « ${f.name} ».`);   // 10 déc. (relecture Fable) : sur iPhone, rien ne prouve l'arrivée
        rec.wordBases = { at: Date.now(), nom: f.name, segs: rec.segs.filter(g => !g.hors).map(g => ({ s: g.s, x: g.x })) };   // comme le Word : sans les passages écartés
        await Base.save(rec).catch(() => {});   // la photo manque ? Le Word est déjà remis : rien d'autre ne change
      } else dit(how === 'cancelled' ? 'Partage annulé : le Word n’a pas été remis.' : how === 'needs-tap' && !PHONE ? 'Cliquez de nouveau sur « Exporter en Word » pour choisir où l’enregistrer.' : `Le menu de partage ne s’est pas ouvert : ${PHONE ? 'touchez de nouveau' : 'cliquez de nouveau sur'} « Exporter en Word ».`);   // 8 déc. 2026 (relecture)
    } catch (e) { dit('L’export en Word a échoué : ' + (e && e.message)); }
    Sauve.wordBusy = null; draw();
  }
});

// ---------- Copie automatique dans un dossier (9 déc. 2026, demande) ----------
// Sur le Mac (Chrome), dans Réglages > Sauvegarde : la personne choisit UNE fois un dossier (iCloud Drive, par exemple) ; ensuite, chaque
// interview y est recopiée toute seule quelques secondes après chaque enregistrement dans la mémoire du logiciel (Base.save). But : garder les
// interviews si quelqu'un vide les données de Chrome.
//  - Le fichier est le même « fichier d'interview » que la sauvegarde manuelle (Sauve.build) : il se reprend avec « Importer un enregistrement ».
//  - Un fichier par interview, au nom gardé (Auto.copies : identifiant → nom) : réécrit à chaque modification, jamais de doublon. Le nom est
//    choisi à la première copie. Seul un fichier écrit par ce Mac, et resté tel quel depuis, est remplacé (relecture Fable du 9 déc., B2) :
//    un fichier d'une autre interview, ou une autre version de la même (venue de l'iPhone, ou changée ailleurs), est gardé ; la copie
//    d'ici va à côté (« nom (2).zip ») et le cadre Sauvegarde le dit.
//  - Une interview supprimée dans le logiciel garde sa copie dans le dossier (rien n'y est jamais effacé).
//  - Jamais pendant un enregistrement, une transcription ou une sauvegarde manuelle (HorsLigne.busy) : la copie attend la fin.
//  - Après la copie, l'interview est marquée sauvegardée (rec.backup, how 'auto'), comme par la sauvegarde manuelle : elle sort de « Interviews
//    sans copie de sécurité ». Le « dernier échange » iPhone ↔ Mac (rec.echange) n'est PAS changé : ce fichier n'est pas parti vers l'iPhone.
//  - Le dossier (FileSystemDirectoryHandle) est gardé dans une petite base à part (« a-voix-haute-dossier »), avec la liste des copies.
//    Au lancement suivant, Chrome peut demander de redonner l'accès : une ligne et un bouton dans le cadre (le geste exige un clic), jamais
//    de fenêtre surgissante.
//  - Navigateur sans choix de dossier (ou AVH_TELECHARGER) : la ligne n'apparaît pas.
const Auto = {
  DB: 'a-voix-haute-dossier', DELAI: 30000,   // relecture Fable (9 déc.) : 30 s ; une longue interview est réécrite en entier (et renvoyée par iCloud)
  dossier: null, acces: 'ok',   // acces : 'ok' | 'redonner' (Chrome demande un clic) | 'perdu' (dossier introuvable)
  copies: {}, file: new Set(), minuteurs: new Map(), attente: 0, enCours: null, erreur: '', base: null,
  dispo: () => !PHONE && typeof window.showDirectoryPicker === 'function' && !window.AVH_TELECHARGER && typeof indexedDB !== 'undefined',
  // ---- petite base à part : 'dossier' (le dossier choisi) et 'copies' ({ id: { nom, emp } }) ----
  ouvre() {
    return Auto.base || (Auto.base = new Promise((ok, ko) => {
      const r = indexedDB.open(Auto.DB, 1);
      r.onupgradeneeded = () => r.result.createObjectStore('kv');
      r.onsuccess = () => ok(r.result); r.onerror = () => { Auto.base = null; ko(r.error); };
    }));
  },
  async kv(mode, f) {
    const db = await Auto.ouvre();
    return new Promise((ok, ko) => { const t = db.transaction('kv', mode), q = f(t.objectStore('kv')); t.oncomplete = () => ok(q && q.result); t.onerror = t.onabort = () => ko(t.error); });
  },
  lit: k => Auto.kv('readonly', s => s.get(k)),
  garde: (k, v) => Auto.kv('readwrite', s => v === undefined ? s.delete(k) : s.put(v, k)),
  async init() {
    if (!Auto.dispo()) return;
    try { Auto.dossier = (await Auto.lit('dossier')) || null; Auto.copies = (await Auto.lit('copies')) || {}; } catch (e) { Auto.dossier = null; }
    if (Auto.dossier) await Auto.verifie();
    Auto.redessine();
  },
  // Sans clic : seulement demander où en est l'accès. 'prompt' = Chrome veut un clic (« Redonner l'accès au dossier »).
  async verifie() {
    let p = 'prompt';
    try { p = await Auto.dossier.queryPermission({ mode: 'readwrite' }); } catch (e) { p = 'prompt'; }
    Auto.acces = p === 'granted' ? 'ok' : 'redonner';
    if (Auto.acces === 'ok') Auto.toutes();
  },
  emp: rec => Sauve.empreinte(rec),
  enRetard: rec => { const c = Auto.copies[rec.id]; return !c || c.emp !== Auto.emp(rec); },
  // Enregistrement ou transcription en cours (pas la copie elle-même, ni une sauvegarde manuelle).
  occupe: () => !!(Micro.r || (typeof starting !== 'undefined' && starting) || Reel.job),
  // Marque « sauvegardée » (comme la sauvegarde manuelle) : le dossier a déjà ce contenu. Le dernier échange iPhone ↔ Mac n'est pas touché.
  marque(rec, c, nomDossier) {
    const stamp = Sauve.stamp(rec);
    if (rec.backup && rec.backup.how === 'auto' && rec.backup.stamp === stamp) return;
    rec.backup = { at: c.at || Date.now(), stamp, how: 'auto', size: c.size || 0, dossier: nomDossier };
    Base.save(rec).catch(() => {});
  },
  toutes() {
    for (const r of Sauve.mine()) {
      if (Auto.enRetard(r)) Auto.file.add(r.id);
      // relecture Fable (9 déc.) : fichier identique déjà dans le dossier (retrouvé par l'inventaire) → marquée sauvegardée quand même
      else if (Auto.acces === 'ok' && !Sauve.live(r)) Auto.marque(r, Auto.copies[r.id], Auto.dossier.name);
    }
    Auto.lance();
  },
  // Appelé après chaque Base.save : la copie part DELAI ms après le dernier changement de cette interview (les changements rapprochés sont regroupés).
  // Changement fait pendant un enregistrement ou une transcription : la copie part dès que c'est fini (Auto.guette), sans attendre DELAI.
  apres: new Set(), guetteur: 0,
  vu(i) {
    if (!Auto.dossier || !i || !Number.isFinite(i.id) || !(i.parts && i.parts.length) || !Auto.enRetard(i)) return;   // déjà à jour dans le dossier (par ex. la marque « sauvegardée » posée après la copie)
    clearTimeout(Auto.minuteurs.get(i.id));
    Auto.minuteurs.set(i.id, setTimeout(() => { Auto.minuteurs.delete(i.id); Auto.file.add(i.id); Auto.lance(); }, Auto.DELAI));
    if (Auto.occupe()) { Auto.apres.add(i.id); Auto.guette(); }
  },
  guette() {
    if (Auto.guetteur) return;
    Auto.guetteur = setInterval(() => {
      if (Auto.occupe()) return;
      clearInterval(Auto.guetteur); Auto.guetteur = 0;
      for (const id of Auto.apres) { clearTimeout(Auto.minuteurs.get(id)); Auto.minuteurs.delete(id); Auto.file.add(id); }
      Auto.apres.clear(); Auto.lance();
    }, 2000);
  },
  async lance() {
    if (Auto.enCours || !Auto.dossier || Auto.acces !== 'ok' || !Auto.file.size) return;
    if (HorsLigne.busy()) { clearTimeout(Auto.attente); Auto.attente = setTimeout(Auto.lance, 3000); return; }   // enregistrement, transcription, sauvegarde : plus tard
    const id = Auto.file.values().next().value; Auto.file.delete(id);
    const d = DATA.find(x => x.rec && x.rec.id === id), rec = d && d.rec;
    if (rec && rec.parts.length && !Sauve.live(rec) && Auto.enRetard(rec)) {
      Auto.enCours = rec.meta[1]; Auto.redessine(true);
      try { await Auto.copie(rec); } finally { Auto.enCours = null; }
      Auto.redessine();
    }
    Auto.lance();
  },
  // Messages d'échec, par interview (relecture Fable : celui d'une interview n'est pas effacé par la copie réussie d'une autre).
  erreurs: {},
  async copie(rec) {
    const dossier = Auto.dossier, id = rec.id, titre = rec.meta[1];
    const dit = (t, liste) => { Auto.erreurs[id] = { titre, t, liste }; };   // liste : la raison courte, reprise dans la ligne orange de la liste (Auto.pause)
    const raison = e => e && e.name === 'QuotaExceededError' ? 'le disque est plein' : (e && e.message) || 'erreur inconnue';
    // 1. Préparer le fichier (lecture du son dans la mémoire du logiciel). Une erreur ici ne dit rien du dossier.
    let item;
    try { item = await Sauve.build(rec, false, true); }
    catch (e) { if (dossier === Auto.dossier) /ni son ni texte/.test((e && e.message) || '') ? dit(`« ${titre} » : il manque le son : la copie du dossier n’a pas été remplacée.`, 'son manquant') : dit(`La copie de « ${titre} » n’a pas pu être préparée (${raison(e)}). Elle sera réessayée à sa prochaine modification.`, raison(e)); return; }
    if (dossier !== Auto.dossier) return;
    // relecture Fable (9 déc.) : un son manquant ne remplace jamais une bonne copie, et l'interview n'est pas marquée sauvegardée.
    // M10 : sauf la DERNIÈRE partie, de moins de 3 s (micro coupé juste après un changement de partie) : copiée quand même, sans ce son, et dit.
    const n = rec.parts.length, courte = n > 1 && item.missing.length === 1 && item.missing[0] === n && ((rec.parts[n - 1] || {}).ms || 0) < 3000;
    if (item.missing.length && !courte) { Auto.erreurs[id] = { titre, t: `« ${titre} » : il manque le son ${Reel.plages(rec, item.missing)} : la copie du dossier n’a pas été remplacée.`, liste: 'son manquant' }; return; }
    // Un enregistrement ou une transcription a démarré pendant la préparation : la copie attend la fin.
    if (Auto.occupe()) { Auto.file.add(id); return; }
    // 2. Écrire dans le dossier. Chrome écrit d'abord à côté, puis remplace le fichier d'un coup à la fermeture : une copie coupée
    //    (abort) ne remplace rien. Si un enregistrement démarre pendant l'écriture, elle est abandonnée et reprise après.
    // B2 (relecture Fable, 9 déc.) : seul un fichier écrit ici, et resté tel quel, est remplacé (Auto.nom, Auto.intact) ; sinon, à côté.
    let nom, autre = '', w = null, coupe = false, guet = 0;
    const avant = Auto.copies[id];
    try {
      ({ nom, autre } = await Auto.nom(rec, dossier, item.hash));
      w = await (await dossier.getFileHandle(nom, { create: true })).createWritable();
      guet = setInterval(() => { if (Auto.occupe() && !coupe) { coupe = true; w.abort().catch(() => {}); } }, 300);
      await w.write(item.files[0]);
      if (coupe || Auto.occupe()) throw new DOMException('enregistrement démarré', 'AbortError');
      await w.close();
    } catch (e) {
      clearInterval(guet);
      if (w && !coupe) await w.abort().catch(() => {});
      if (dossier !== Auto.dossier) return;
      if (coupe || (e && e.name === 'AbortError')) { Auto.file.add(id); return; }   // reprise après l'enregistrement
      if (e && (e.name === 'NotAllowedError' || e.name === 'SecurityError')) { Auto.acces = 'redonner'; Auto.file.add(id); }
      else if (e && e.name === 'NotFoundError') { Auto.acces = 'perdu'; Auto.file.add(id); }
      else Auto.erreurs[id] = { titre, t: `La copie de « ${titre} » n’a pas pu être écrite (${raison(e)}). Elle sera réessayée à sa prochaine modification.`, liste: raison(e) };
      return;
    }
    clearInterval(guet);
    if (dossier !== Auto.dossier) return;   // dossier changé ou copie arrêtée pendant l'écriture
    // B2 : la marque de ce qu'on a écrit (empreinte, taille, date du fichier) : c'est elle qui permet de le remplacer la fois suivante.
    let mod = 0;
    try { mod = (await (await dossier.getFileHandle(nom)).getFile()).lastModified; } catch (e) { mod = 0; }
    const garde = autre || (avant && avant.autre) || '';
    Auto.copies[id] = { nom, emp: item.hash, at: Date.now(), size: item.size, mod, ecrit: true, ...(garde ? { autre: garde } : {}) };
    await Auto.garde('copies', Auto.copies).catch(() => {});
    delete Auto.erreurs[id];
    if (courte) Auto.erreurs[id] = { titre, t: `« ${titre} » a été copiée sans la fin de l’enregistrement (${Reel.plages(rec, [n])}) : moins de 3 secondes, sans son.` };   // 9 déc. 2026 (relecture Fable v26, n° 8) : plus « sa dernière partie ». M10 : dit dans Réglages, pas dans la liste
    // Marquée sauvegardée seulement si elle n'a pas changé pendant la copie (sinon une nouvelle copie suit).
    if (Sauve.stamp(rec) === item.stamp) Auto.marque(rec, Auto.copies[id], dossier.name);
  },
  // Nom du fichier : celui de la copie précédente, s'il peut être remplacé (Auto.intact) ; sinon <sujet>_<date>_<heure>.zip, ou « … (2).zip »
  // si ce nom est pris. Rend { nom, autre } : `autre` = le fichier de la même interview, gardé parce qu'il n'est pas (ou plus) celui écrit ici.
  // B2 (relecture Fable, 9 déc.) : avant, un fichier de la même interview trouvé dans le dossier était remplacé sans savoir lequel était le
  // plus récent (cas : texte corrigé sur l'iPhone, rangé dans iCloud, puis la même interview sans texte copiée depuis le Mac).
  async nom(rec, d, hash) {
    const c = Auto.copies[rec.id];
    if (c && c.nom && await Auto.intact(c, d, hash)) return { nom: c.nom, autre: '' };
    let autre = c && c.nom ? c.nom : '';
    const pris = new Set(Object.values(Auto.copies).flatMap(v => [v.nom, v.autre]).filter(Boolean)), base = Sauve.base(rec, true);
    for (let k = 1; ; k++) {
      const n = `${base}${k > 1 ? ` (${k})` : ''}.${Sauve.EXT}`;
      if (pris.has(n)) continue;
      let f;
      try { f = await (await d.getFileHandle(n)).getFile(); } catch (e) { if (e && e.name === 'NotFoundError') return { nom: n, autre }; if (e && e.name === 'TypeMismatchError') continue; throw e; }
      if (f.size === 0) return { nom: n, autre };     // 9 déc. 2026 (relecture Fable) : un fichier vide laissé par une 1re copie abandonnée est repris
      const doc = await Auto.litDoc(f);
      if (doc && doc.id === rec.id) { if (doc.hash === hash) return { nom: n, autre }; if (!autre) autre = n; }   // la même interview : identique → reprise ; différente → gardée
    }
  },
  // B2 : le fichier de la copie précédente peut-il être remplacé ? Oui s'il a disparu (recréé), s'il est vide, s'il a déjà le contenu à écrire,
  // ou s'il a été écrit ici (c.ecrit ; `size` pour les copies d'avant cette règle) et n'a pas changé depuis : même date et même taille, ou à
  // défaut même empreinte. Un fichier seulement trouvé dans le dossier, ou changé ailleurs depuis notre écriture : jamais remplacé.
  async intact(c, d, hash) {
    let f;
    try { f = await (await d.getFileHandle(c.nom)).getFile(); } catch (e) { if (e && e.name === 'NotFoundError') return true; if (e && e.name === 'TypeMismatchError') return false; throw e; }
    if (f.size === 0) return true;
    const ici = !!(c.ecrit || Number.isFinite(c.size));
    if (ici && c.mod && f.lastModified === c.mod && f.size === c.size) return true;
    const doc = await Auto.litDoc(f);
    return !!doc && (doc.hash === hash || (ici && doc.hash === c.emp));
  },
  // Identifiant, empreinte et date d'un fichier d'interview (seulement la fin du .zip et interview.json sont lus) ; null sinon.
  async litDoc(f) {
    try { const z = await Sauve.unzip(f), doc = JSON.parse(await Sauve.fiche_(z).blob.text());
      return doc && doc.format === Sauve.FORMAT && doc.interview && Number.isFinite(doc.interview.id) ? { id: doc.interview.id, hash: doc.hash, at: Number.isFinite(doc.savedAt) ? doc.savedAt : 0 } : null; } catch (e) { return null; }
  },
  // Dossier déjà utilisé (choisi de nouveau, ou après un vidage de Chrome) : ses fichiers d'interview sont repérés, pour réécrire les mêmes.
  // B2 : un fichier identique à l'interview d'ici compte comme écrit ici (il pourra être remplacé tant qu'il ne change pas ailleurs) ;
  // un fichier différent est seulement « trouvé » : il ne sera jamais remplacé.
  async inventaire(d) {
    const copies = {}, ici = new Map(Sauve.mine().map(r => [r.id, Auto.emp(r)]));
    try {
      for await (const [n, h] of d.entries()) {
        if (h.kind !== 'file' || !n.endsWith('.' + Sauve.EXT)) continue;
        try { const f = await h.getFile(), doc = await Auto.litDoc(f);
          if (!doc) continue;
          const pareil = ici.get(doc.id) === doc.hash;
          if (!copies[doc.id] || (pareil && !copies[doc.id].ecrit)) copies[doc.id] = pareil ? { nom: n, emp: doc.hash, at: doc.at, size: f.size, mod: f.lastModified, ecrit: true } : { nom: n, emp: doc.hash, at: doc.at };
        } catch (e) { /* pas un fichier d'interview */ }
      }
    } catch (e) { /* dossier illisible : tout sera copié */ }
    return copies;
  },
  // Clic sur l'interrupteur (éteint) ou « Choisir un autre dossier » : la fenêtre du Mac pour choisir un dossier.
  async choisir() {
    let d;
    try { d = await window.showDirectoryPicker({ id: 'avh-copie-auto', mode: 'readwrite', startIn: 'documents' }); }
    catch (e) { if (!(e && e.name === 'AbortError')) { Auto.erreur = 'Le dossier n’a pas pu être choisi : ' + ((e && e.message) || 'erreur inconnue') + '.'; draw(); } return; }   // fenêtre fermée : rien ne change
    for (const t of Auto.minuteurs.values()) clearTimeout(t);
    Auto.minuteurs.clear(); Auto.file.clear();
    // relecture Fable (9 déc.) : le nouveau dossier n'est posé qu'une fois ses fichiers repérés (sinon une copie partirait avec l'ancienne liste).
    const copies = await Auto.inventaire(d);
    Auto.dossier = d; Auto.acces = 'ok'; Auto.erreur = ''; Auto.erreurs = {}; Auto.refus = false; Auto.copies = copies;
    try { await Auto.garde('dossier', d); await Auto.garde('copies', Auto.copies); }
    catch (e) { Auto.erreur = 'Le logiciel n’a pas pu retenir ce dossier : il faudra le choisir de nouveau au prochain lancement.'; }
    draw();
    Auto.toutes();
  },
  async arrete() {
    for (const t of Auto.minuteurs.values()) clearTimeout(t);
    Auto.minuteurs.clear(); Auto.file.clear(); clearTimeout(Auto.attente);
    Auto.dossier = null; Auto.acces = 'ok'; Auto.erreur = ''; Auto.erreurs = {}; Auto.refus = false; Auto.copies = {};
    await Auto.garde('dossier').catch(() => {}); await Auto.garde('copies').catch(() => {});
    draw();
  },
  // Clic sur « Redonner l'accès au dossier » : Chrome montre sa propre demande d'autorisation (elle exige ce clic).
  // relecture Fable (9 déc.) : refus (par la personne, ou par Chrome sans rien demander) → message dit, au lieu de rien.
  refus: false,
  async redonne() {
    if (!Auto.dossier) return;
    let p = 'denied';
    try { p = await Auto.dossier.requestPermission({ mode: 'readwrite' }); } catch (e) { p = 'denied'; }
    Auto.acces = p === 'granted' ? 'ok' : 'redonner'; Auto.refus = p !== 'granted';
    draw();
    if (Auto.acces === 'ok') Auto.toutes();
  },
  // Redessine les Réglages s'ils sont à l'écran ; la liste des interviews seulement si la ligne « en pause » change.
  // Jamais pendant une saisie ni devant une fenêtre.
  vuPause: '',
  redessine(seul) {
    const el = document.getElementById('auto-etat');
    if (seul && el) { el.textContent = Auto.etat(); return; }
    const a = document.activeElement, libre = !S.sheet && !(a && /^(INPUT|TEXTAREA)$/.test(a.tagName)), pause = Auto.pause();
    const change = pause !== Auto.vuPause; Auto.vuPause = pause;
    if (libre && (pageGauche() === 'settings' || (change && pageGauche() === 'home'))) draw();
    else if (el) el.textContent = Auto.etat();
  },
  // « il y a 2 min » ; au-delà d'une heure, l'heure (aujourd'hui) ou la date.
  depuis(at) {
    const m = Math.floor((Date.now() - at) / 60000);
    if (m < 1) return 'il y a moins d’une minute';
    if (m < 60) return `il y a ${m} min`;
    return new Date(at).toDateString() === new Date().toDateString() ? `aujourd’hui à ${new Date(at).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}` : `le ${Sauve.when(at)}`;
  },
  etat() {
    if (Auto.enCours) return `Copie en cours : « ${Auto.enCours} »…`;
    const at = Math.max(0, ...Object.values(Auto.copies).map(c => c.at || 0));
    if (Auto.file.size || Auto.minuteurs.size) return 'Copie en attente…';
    return at ? `Dernière copie : ${Auto.depuis(at)}.` : '';
  },
  // Échecs encore valables (interviews toujours dans le logiciel), un par interview.
  echecs: () => Object.entries(Auto.erreurs).filter(([id]) => DATA.some(d => d.rec && d.rec.id === +id)).map(([, v]) => v.t),
  // B2 : une copie différente de la même interview était déjà dans le dossier : elle est gardée, celle d'ici est rangée à côté.
  gardees: () => Object.entries(Auto.copies).filter(([, v]) => v.autre).map(([id]) => DATA.find(d => d.rec && d.rec.id === +id)).filter(Boolean)
    .map(d => `Une copie différente de « ${d.rec.meta[1]} » existe déjà dans le dossier : elle est gardée ; la copie de ce Mac est rangée à côté. Pour reprendre l’autre : « Importer un enregistrement ».`),
  // 9 déc. 2026 (demande : « propose d'activer sauvegarde automatique ou pas […] avec un bouton ») : remplace, dans le cadre Sauvegarde du Mac
  // (Sauve.introMac), la phrase de recommandation. Éteinte : recommandation + bouton bleu. Allumée : phrase, état, « Changer de dossier » · « Arrêter ».
  bloc() {
    const err = Auto.erreur && !Auto.dossier ? `<p class="small" style="margin:8px 0 0;color:var(--warn)">${esc(Auto.erreur)}</p>` : '';
    if (!Auto.dossier) return `<div id="auto-dossier"><button class="btn soft" data-act="autoSw">Activer la sauvegarde automatique</button><p class="small mut" style="margin:8px 0 0">Nous vous recommandons d’activer la sauvegarde automatique : chaque interview est recopiée toute seule dans un dossier de votre Mac.</p>${err}</div>`;
    const nom = esc(Auto.dossier.name), orange = t => `<p class="small" style="margin:6px 0 0;color:var(--warn)">${esc(t)}</p>`;
    const etat = Auto.acces === 'redonner'
      ? `<p class="small" style="margin:0 0 8px;color:var(--warn)">Accès au dossier à redonner : Chrome le demande après avoir été quitté. En attendant, rien n’y est copié.</p>${Auto.refus ? orange('Chrome n’a pas donné l’accès. Cliquez de nouveau et choisissez « Autoriser » ; si Chrome ne demande rien, choisissez de nouveau le dossier avec « Changer de dossier ».') : ''}<button class="btn soft" data-act="autoAcces" style="margin-top:8px">Redonner l’accès au dossier</button>`
      : Auto.acces === 'perdu'
        ? `<p class="small" style="margin:0;color:var(--warn)">Le dossier « ${nom} » est introuvable (déplacé ou supprimé ?) : rien n’y est copié. Choisissez-en un autre avec « Changer de dossier ».</p>`
        : `<p class="small mut" id="auto-etat" role="status" style="margin:0">${esc(Auto.etat())}</p>`;
    const echecs = [...(Auto.erreur ? [Auto.erreur] : []), ...Auto.echecs(), ...Auto.gardees()].map(orange).join('');
    return `<div id="auto-dossier"><p style="margin:0 0 6px">Sauvegarde automatique activée : vos interviews sont recopiées dans le dossier « ${nom} ».</p>${etat}${echecs}<p class="small mut" style="margin:8px 0 0">Une interview supprimée ici garde sa copie dans le dossier. Pour la reprendre : « Importer un enregistrement ».</p><p class="small" style="margin:8px 0 0"><button class="textlink" data-act="autoAutre">Changer de dossier</button> · <button class="textlink" data-act="autoSw">Arrêter</button></p></div>`;
  },
  // relecture Fable (9 déc.), B3 : hors Réglages, une ligne orange en haut de la liste des interviews (Mac) quand la copie est en pause,
  // pour qu'on ne se croie pas sauvegardé. Pas de fenêtre.
  // relecture Fable (9 déc.), M10 et échec d'écriture (disque plein…) : aussi une ligne par interview non copiée, avec la raison courte.
  pause() {
    if (!Auto.dispo() || !Auto.dossier) return '';
    if (Auto.acces === 'ok') {
      const l = Object.entries(Auto.erreurs).map(([id, v]) => [DATA.find(d => d.rec && d.rec.id === +id), v]).filter(([d, v]) => d && v.liste)
        .map(([d, v]) => `<span>Sauvegarde automatique : « ${esc(d.rec.meta[1])} » n’a pas pu être copiée (${esc(v.liste)}).</span>`);
      return l.length ? `<div class="autopause" id="auto-pause" role="status">${l.join('')}<button class="textlink" data-go="settings">Ouvrir les Réglages</button></div>` : '';
    }
    return Auto.acces === 'redonner'
      ? `<div class="autopause" id="auto-pause" role="status"><span>Sauvegarde automatique en pause : accès au dossier à redonner.</span><button class="btn soft" data-act="autoAcces">Redonner l’accès au dossier</button></div>`
      : `<div class="autopause" id="auto-pause" role="status"><span>Sauvegarde automatique en pause : dossier introuvable.</span><button class="textlink" data-go="settings">Ouvrir les Réglages</button></div>`;
  }
};
// Chaque interview écrite dans la mémoire du logiciel est signalée à la copie automatique (rien ne se passe si elle est éteinte).
// Relecture Fable (9 déc.), B-1 : le 2e argument (délai maximal, Base.LIMITE) est transmis, sinon les écritures de l'enregistrement n'en avaient plus.
{ const ecrit = Base.save; Base.save = (i, ms) => { const p = ecrit(i, ms); p.then(() => Auto.vu(i), () => {}); return p; }; }
