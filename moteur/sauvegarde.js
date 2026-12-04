'use strict';
// SAUVEGARDE : un fichier par interview, que l'on range où l'on veut (Fichiers, iCloud, AirDrop…), et qui permet de la reprendre.
//
// FORMAT DU FICHIER (version 1) — c'est une archive ZIP ordinaire, SANS compression, que l'on peut aussi ouvrir sur un ordinateur :
//   LISEZ-MOI.txt        explication en français (même texte que ci-dessous)
//   interview.json       { format: "a-voix-haute-interview", version: 1, savedAt, interview: {...}, audio: [ { part, file, type, size, crc } ] }
//   transcription.txt    le texte lisible (si l'interview est transcrite)
//   son-1.m4a, son-2.m4a  un fichier par partie du son (extension selon le type : .m4a, .webm…)
// « interview » contient : id, meta (sujet, lieu…), names (noms des voix), parts ({type, ms}), ms, segs (passages), marks, lang, ai, fav, ready, photo…
// Jamais de clé ni de réglage dans ce fichier (les clés restent dans la mémoire de l'appareil, hors de l'interview).
// Le fichier est construit par morceaux (Blob) : le son n'est jamais recopié en entier en mémoire une deuxième fois.
// À la reprise, la taille et la somme de contrôle (CRC32) de chaque son sont vérifiées : un fichier coupé ou abîmé est refusé.
const Sauve = {
  FORMAT: 'a-voix-haute-interview', VERSION: 1,
  BIG: 150e6,            // au-delà (somme des fichiers), « tout sauvegarder » se fait une interview par fichier
  est: null, persisted: null, sizes: new Map(), measuredAt: 0, measuring: false,
  working: null, fromSettings: false, say: '', note: '', noteId: null, ready: null, listOpen: false, restoreNote: null,

  // ---------- Empreinte : sert à savoir si l'interview a changé depuis la dernière sauvegarde ----------
  hash(text) {
    let a = 0xdeadbeef, b = 0x41c6ce57;
    for (let i = 0; i < text.length; i++) { const c = text.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); }
    a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
    b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
    return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
  },
  stamp: rec => Sauve.hash(JSON.stringify([rec.meta, rec.names, rec.segs, rec.marks, rec.lang, rec.ai, rec.fav, rec.ready, rec.photo, rec.ms, (rec.parts || []).map(p => [p.type, p.ms])])),
  status: rec => !rec.backup ? 'none' : rec.backup.stamp === Sauve.stamp(rec) ? 'ok' : 'changed',
  // Pour le nuage de la liste : 'none', 'changed' ou 'ok'. Mettre en favori ne demande pas une nouvelle copie.
  mark4: rec => Sauve.status(rec),   // toutes les interviews ont leur nuage (3 déc. 2026, demande)
  when: ms => new Date(ms).toLocaleString('fr-FR', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }),
  label(rec) {
    const s = Sauve.status(rec);
    // L'appli remet un fichier ; elle ne peut pas savoir s'il a vraiment été rangé. Seule une reprise le prouve.
    return s === 'none' ? 'Dans l’application' : s === 'changed' ? `Modifiée depuis la sauvegarde du ${Sauve.when(rec.backup.at)}`
      : rec.backup.how === 'restored' ? `Reprise d’un fichier du ${Sauve.when(rec.backup.at)}` : `Fichier ${rec.backup.how === 'downloaded' ? 'téléchargé' : 'remis à l’iPhone'} le ${Sauve.when(rec.backup.at)} · à vérifier`;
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
    if (['settings', 'process', 'text'].includes(S.screen) && !S.sheet) draw();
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
  placeBox: () => Sauve.short() ? `<div class="placebox" role="alert"><b>L’iPhone manque de place</b><span>${Sauve.toCopy() ? 'Envoyez une copie de vos interviews, puis supprimez les plus anciennes.' : 'Supprimez les interviews les plus anciennes, après avoir vérifié leur copie.'}</span>${Sauve.toCopy() ? '<button class="btn" data-act="place">Envoyer une copie</button>' : ''}</div>` : '',
  openPlace() {
    const r = Sauve.toCopy(), i = r ? DATA.findIndex(d => d.rec === r) : -1;
    if (i >= 0) Object.assign(S, { cur: i, segs: talks[i], names: [...r.names] });
    S.sheet = { t: 'place', id: r ? r.id : null };
  },
  placeSheet() {
    const r = Sauve.toCopy(), head = '<h2>L’iPhone manque de place</h2>', why = Sauve.spaceWarn();
    if (!r) return `${head}<p class="mut" style="margin:8px 0 16px">${Sauve.mine().length ? 'Supprimez les interviews les plus anciennes, après avoir vérifié leur copie.' : 'Libérez de la place dans les réglages de l’iPhone : Général > Stockage iPhone.'} Rien de ce qui est déjà enregistré n’est perdu.</p><button class="btn" data-act="close2">Compris</button>`;
    Sauve.warm(r);
    return `${head}<p class="mut" style="margin:8px 0 12px">${why ? esc(why) + ' ' : ''}Envoyez une copie de cette interview, vérifiez qu’elle est arrivée, puis supprimez-la de l’appli.</p><p style="margin:0 0 10px"><b>${esc(r.meta[1])}</b> <span class="small mut">· ${short(r.ms)}</span></p>${Sauve.ways('bkOne').replace(/<h3>.*?<\/h3>/, '')}`;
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
  async unzip(file) {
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
      const method = cd.getUint16(p + 10, true), crc = cd.getUint32(p + 16, true), len = cd.getUint32(p + 24, true), nl = cd.getUint16(p + 28, true), xl = cd.getUint16(p + 30, true), cl = cd.getUint16(p + 32, true), off = cd.getUint32(p + 42, true);
      const name = dec.decode(new Uint8Array(cd.buffer, p + 46, nl));
      if (method !== 0) throw bad('packed');
      const lh = new DataView(await file.slice(off, off + 30).arrayBuffer());
      if (lh.byteLength < 30 || lh.getUint32(0, true) !== 0x04034b50) throw bad('damaged');
      const from = off + 30 + lh.getUint16(26, true) + lh.getUint16(28, true);
      if (from + len > file.size) throw bad('incomplete');
      out[name] = { blob: file.slice(from, from + len), crc, size: len };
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
  readme: () => `À VOIX HAUTE — sauvegarde d'une interview (format ${Sauve.FORMAT}, version ${Sauve.VERSION})

Ce fichier est une archive ZIP sans compression. Pour retrouver l'interview dans l'application :
Interviews > tout en bas, « Importer un enregistrement » > choisissez ce fichier tel quel (ne le décompressez pas).

Contenu :
- interview.json : la fiche (sujet, lieu, date), les noms des voix, la transcription par passages, les repères, les corrections.
- transcription.docx : le même texte, à ouvrir avec Word.
- transcription.txt : le texte lisible, avec les noms des voix et les heures. Si une ligne en tête dit que les voix ont
  été distinguées par un logiciel, réécoutez avant de citer.
- son-1.m4a, son-2.m4a… : le son, une partie par fichier (lisible par un lecteur audio ordinaire).
Aucune clé ni aucun mot de passe n'est enregistré dans ce fichier.
`,
  async build(rec) {
    const stamp = Sauve.stamp(rec), audio = [], entries = [];
    for (let k = 0; k < rec.parts.length; k++) {
      Sauve.progress(`Préparation du son : partie ${k + 1} sur ${rec.parts.length}…`);
      const blob = await Sauve.partBlob(rec, k);
      if (!blob) { audio.push({ part: k, file: null }); continue; }
      const file = `son-${k + 1}.${Sauve.ext(blob.type)}`;
      audio.push({ part: k, file, type: blob.type, size: blob.size, crc: await Sauve.crc(blob) });
      entries.push([file, blob]);
    }
    const copy = { ...rec }; delete copy.partial; delete copy.backup;
    const json = JSON.stringify({ format: Sauve.FORMAT, version: Sauve.VERSION, app: 'À Voix Haute', savedAt: Date.now(), interview: copy, audio });
    for (const svc of Object.keys(ONLINE)) { const k = keyOf(svc); if (k && json.includes(k)) throw new Error('une clé se trouvait dans les données : sauvegarde annulée par sécurité'); }
    const intro = entete(rec);
    const text = Voix.export(rec, intro);   // dit quelles voix n'ont pas été vérifiées
    const head = [['LISEZ-MOI.txt', new Blob([Sauve.readme()], { type: 'text/plain;charset=utf-8' })], ['interview.json', new Blob([json], { type: 'application/json' })]];
    if (rec.segs.length) head.push(['transcription.txt', new Blob([Fichiers.text(rec.meta[1], text.intro, text.segs, rec.names)], { type: 'text/plain;charset=utf-8' })], ['transcription.docx', Fichiers.docx(rec.meta[1], text.intro, text.segs, rec.names)]);   // 4 déc. 2026 : le document Word part avec la copie (le menu qui l'envoyait n'existe plus)
    Sauve.progress('Assemblage du fichier…');
    const stem = (rec.meta[1].replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '') || 'interview').slice(0, 40);
    const day = new Date(rec.id).toISOString().slice(0, 10);
    const blob = await Sauve.zip([...head, ...entries]);
    return { rec, stamp, file: new File([blob], `A-Voix-Haute_${stem}_${day}.zip`, { type: 'application/zip' }) };
  },
  progress(text) { Sauve.say = text; const el = document.getElementById('bk-say'); if (el) el.textContent = text; },
  mark(item, how) { item.rec.backup = { at: Date.now(), stamp: item.stamp, how, size: item.file.size }; return Base.save(item.rec); },

  // Donne le fichier à l'iPhone (menu de partage) ; sinon téléchargement. Un partage annulé NE compte PAS.
  // Rend 'shared' | 'downloaded' | 'cancelled' | 'needs-tap' | 'failed'
  async deliver(items) {
    const files = items.map(i => i.file);
    if (navigator.canShare && navigator.share) {
      let can = false; try { can = navigator.canShare({ files }); } catch (e) { can = false; }
      if (can) {
        try { await navigator.share({ files }); return 'shared'; }
        catch (e) {
          if (e && e.name === 'AbortError') return 'cancelled';
          if (e && e.name === 'NotAllowedError') return 'needs-tap';
          if (PHONE) return 'failed';   // revue, n° 7 : sur un téléphone, rien ne prouve qu'un « téléchargement » aboutit
        }
      }
    }
    files.forEach(f => Fichiers.download(f, f.name));
    return 'downloaded';
  },
  async finishDeliver(items, how) {
    if (how === 'cancelled') return Sauve.report(items, items.length > 1 ? 'Partage annulé : ces interviews ne sont pas sauvegardées.' : 'Partage annulé : l’interview n’est pas sauvegardée.');
    if (how === 'failed') return Sauve.report(items, 'Le menu de l’iPhone ne s’est pas ouvert : rien n’est sauvegardé. Réessayez.');
    if (how === 'needs-tap') { Sauve.ready = { items, pending: true }; return Sauve.report(items, 'Le fichier est prêt. Touchez « Choisir où le ranger » pour finir.'); }
    for (const it of items) await Sauve.mark(it, how);
    Sauve.ready = null;
    for (const it of items) refreshRow(it.rec);
    Sauve.report(items, how === 'shared' ? 'Fichier remis à l’iPhone. Vérifiez qu’il est bien arrivé : l’application ne peut pas le voir.' : 'Fichier téléchargé : vérifiez qu’il est bien dans Téléchargements (appli Fichiers).');
  },
  report(items, text) { Sauve.note = text; Sauve.noteId = items.length === 1 ? items[0].rec.id : 'all'; },
  fail(rec, e) {
    Sauve.note = e && e.code === 'big' ? 'Cette interview est trop lourde pour un seul fichier de sauvegarde.' : e && e.name === 'QuotaExceededError' ? 'Il n’y a pas assez de place sur le téléphone pour préparer le fichier.' : 'La sauvegarde a échoué : ' + (e && e.message);
    Sauve.noteId = rec ? rec.id : 'all';
  },

  // 3 déc. 2026 (demande) : trois chemins, dans cet ordre. Tous ouvrent le même menu de l'iPhone : une page web ne peut pas y choisir à
  // la place de la personne, seulement dire quoi toucher. AirDrop d'abord : aucun serveur entre le téléphone et le Mac. Les messageries
  // refusent les fichiers de plus de 20 à 25 Mo : dit avant d'ouvrir le menu.
  // Un mail grossit d'un tiers en route : 15 Mo de son (environ 15 minutes) restent sous la limite habituelle de 20 à 25 Mo.
  MAIL_MAX: 15e6,
  WAYS: [['air', 'Sur votre Mac (via AirDrop)', 'Choisissez AirDrop, puis votre Mac. Le fichier arrive dans Téléchargements.'],
    ['drive', 'Dans le cloud (via Google Drive)', 'Choisissez Drive, puis votre dossier « À Voix Haute ».'],
    ['mail', 'Par mail (max 15 min d’enregistrement)', 'Choisissez Mail ou Gmail, puis votre propre adresse.']],
  // 3 déc. 2026 (demande) : toucher un chemin le choisit. 4 déc. : « Valider la sauvegarde » est toujours
  // visible, gris tant que rien n'est choisi : en bas de la page (`valider`), ou sous la liste dans une fenêtre (`dedans`).
  pick: null,
  bouton: act => `<button class="btn valide" data-act="${act}" data-way="${Sauve.pick || ''}" ${Sauve.pick && !Sauve.working ? '' : 'disabled'}>Valider la sauvegarde</button>`,
  valider(rec) {
    const wait = !Sauve.working && Sauve.ready && Sauve.ready.pending && Sauve.ready.items[0].rec === rec;
    return wait ? `<button class="btn" data-act="bkReady">${Sauve.ready.heavy ? 'Essayer quand même' : 'Ouvrir le menu de l’iPhone'}</button>` : PHONE ? Sauve.bouton('bkOne') : '';
  },
  ways: (act, but, dedans = true) => !PHONE ? `<button class="btn" data-act="${act}">Sauvegarder cette interview</button>`
    : `<h3>${but ? 'Ou bien' : 'Sauvegarder une copie'}</h3><div class="card">${Sauve.WAYS.filter(w => w[0] !== but).map(w => `<button class="row choixrow" data-act="bkWay" data-way="${w[0]}" aria-pressed="${Sauve.pick === w[0]}"><span style="text-align:left"><b>${w[1]}</b><span class="dit">${w[2]}</span></span><span class="coche">${Sauve.pick === w[0] ? '✓' : ''}</span></button>`).join('')}</div>${dedans ? Sauve.bouton(act) : ''}`,
  async saveOne(rec, way) {
    if (Sauve.working) return;
    Sauve.way = way || 'air'; const mail = Sauve.way === 'mail';
    if (Sauve.live(rec)) { Sauve.note = 'Terminez d’abord l’enregistrement en cours.'; Sauve.noteId = rec.id; return draw(); }
    Sauve.working = rec.id; Sauve.note = ''; Sauve.ready = null; Sauve.say = 'Préparation du fichier…'; draw();
    try {
      const item = await Sauve.build(rec);
      if (mail && item.file.size > Sauve.MAIL_MAX) { Sauve.ready = { items: [item], pending: true, heavy: true }; Sauve.working = null; return draw(); }
      await Sauve.finishDeliver([item], await Sauve.deliver([item]));
    } catch (e) { Sauve.fail(rec, e); }
    Sauve.working = null; Sauve.done(rec); draw();
  },
  // Sauvegarde partie de la fiche : la petite fenêtre se ferme dès que le fichier est remis ; sinon elle dit quoi faire.
  done(rec) { if (!Sauve.ready) Sauve.pick = null; if (S.copie === rec.id && !Sauve.ready && Sauve.status(rec) === 'ok') S.copie = 0;
    if (S.sheet && S.sheet.t === 'bk' && !Sauve.ready && Sauve.status(rec) === 'ok') S.sheet = S.sheet.place ? { t: 'copied', id: rec.id } : null; },
  copiedSheet(id) {
    const d = DATA.find(x => x.rec && x.rec.id === id);
    return d ? `<h2>Copie envoyée</h2><p class="mut" style="margin:8px 0 16px">Ouvrez le fichier là où vous l’avez envoyé : l’appli ne peut pas voir s’il est arrivé. Ensuite, supprimez « ${esc(d[1])} » pour libérer ${Sauve.mo(Sauve.sizes.get(id) || 0)}. Elle sera effacée tout de suite et pour de bon.</p><button class="btn red" data-act="bkFree" data-id="${id}">J’ai vérifié la copie : supprimer</button><button class="btn soft" data-act="close2" style="margin-top:8px">Garder pour l’instant</button>` : '<h2>Copie envoyée</h2>';
  },
  sheet(rec) {
    const busy = Sauve.working === rec.id, wait = !busy && Sauve.ready && Sauve.ready.pending, heavy = wait && Sauve.ready.heavy;
    const w = Sauve.WAYS.find(x => x[0] === Sauve.way) || Sauve.WAYS[0];
    return `<h2>${PHONE ? `Sauvegarder ${w[1][0].toLowerCase()}${w[1].slice(1)}` : 'Sauvegarder cette interview'}</h2><p class="mut" style="margin:8px 0 14px" role="status">${busy ? `<span id="bk-say">${esc(Sauve.say)}</span>` : heavy ? `Ce fichier pèse ${Sauve.mo(Sauve.ready.items[0].file.size)} : c’est sans doute trop pour un mail, qui accepte environ 15 minutes d’enregistrement.` : wait ? 'Le fichier est prêt.' : esc(Sauve.note)}</p>
    ${busy ? '' : `<button class="btn ${heavy ? 'soft' : ''}" data-act="${wait ? 'bkReady' : 'bkOne'}" data-way="${w[0]}">${heavy ? 'Essayer quand même' : wait ? 'Ouvrir le menu de l’iPhone' : 'Réessayer'}</button>`}
    ${PHONE ? `<p class="small mut" style="margin-top:12px">${w[2]}</p>${busy ? '' : Sauve.ways('bkOne', w[0])}` : ''}`;
  },
  // 3 déc. 2026 (demande) : sur la page « Transcrire », les trois chemins et la suite s'affichent sous le bouton, sans fenêtre par-dessus.
  etat: rec => Sauve.status(rec) === 'none' ? '' : esc(Sauve.label(rec)),
  inline(rec) {
    const busy = Sauve.working === rec.id, wait = !busy && Sauve.ready && Sauve.ready.pending && Sauve.ready.items[0].rec === rec, heavy = wait && Sauve.ready.heavy;
    const w = Sauve.WAYS.find(x => x[0] === Sauve.way) || Sauve.WAYS[0], note = !busy && !wait && Sauve.noteId === rec.id ? Sauve.note : '';
    const say = busy ? `<span id="bk-say">${esc(Sauve.say)}</span>` : heavy ? `Ce fichier pèse ${Sauve.mo(Sauve.ready.items[0].file.size)} : c’est sans doute trop pour un mail, qui accepte environ 15 minutes d’enregistrement.` : wait ? 'Le fichier est prêt.' : esc(note);
    return `<div id="copie" style="margin-top:12px">${PHONE ? Sauve.ways('bkOne', undefined, false).replace(/<h3>.*?<\/h3>/, '') : ''}${say ? `<p class="small" style="margin:10px 2px 0" role="status">${say}</p>` : ''}</div>`;
  },
  async saveReady() {
    const r = Sauve.ready;
    if (!r || Sauve.working) return;
    try { Sauve.ready = null; await Sauve.finishDeliver(r.items, await Sauve.deliver(r.items)); } catch (e) { Sauve.fail(r.items[0].rec, e); }
    Sauve.done(r.items[0].rec);
    draw();
  },
  async saveAll() {
    if (Sauve.working) return;
    Sauve.listOpen = true; Sauve.note = ''; Sauve.noteId = 'all'; Sauve.ready = null;
    const todo = Sauve.todo().filter(r => !Sauve.sel.size || Sauve.sel.has(r.id));
    if (!todo.length) { Sauve.note = 'Toutes vos interviews sont déjà sauvegardées.'; return draw(); }
    const weight = todo.reduce((s, r) => s + (Sauve.sizes.get(r.id) || 0), 0);
    if (weight > Sauve.BIG) { Sauve.note = `Ensemble, elles pèsent ${Sauve.mo(weight)} : c’est trop pour un seul envoi. Cochez-en moins à la fois.`; return draw(); }
    Sauve.working = 'all'; Sauve.say = 'Préparation des fichiers…'; draw();
    try {
      const items = [];
      for (const [k, r] of todo.entries()) { Sauve.progress(`Interview ${k + 1} sur ${todo.length}…`); items.push(await Sauve.build(r)); }
      await Sauve.finishDeliver(items, await Sauve.deliver(items));
      if (Sauve.note.startsWith('Fichier') && items.length > 1) Sauve.note = `${items.length} fichiers remis à l’iPhone. Vérifiez qu’ils sont bien arrivés : l’application ne peut pas le voir.`;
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
      set(s, 'ch', str(g.ch, 300)); set(s, 'fr', str(g.fr, 100000)); if (g.ok) s.ok = 1; if (g.low) s.low = 1;
      return s;
    });
    while (names.length < 3 || names.length <= segs.reduce((m, g) => Math.max(m, g.s), 0)) names.push(`Interlocuteur ${names.length + 1}`);
    const rec = { id: r.id, meta: [0, 1, 2].map(k => str(r.meta[k], 500) || ['À préciser : interlocuteur', 'Interview reprise', 'À préciser : lieu'][k]), names,
      parts: r.parts.map((p, k) => ({ type: /^audio\/[\w.+-]+(;\s*codecs=[\w.,"-]+)?$/.test(p && p.type) ? p.type : 'audio/mp4', ms: num(p && p.ms) || 0, bytes: audio[k].file ? audio[k].size : 0 })),
      ms: num(r.ms) || 0, segs, marks: list(r.marks).filter(m => num(m) !== undefined), lang: r.lang === 'english' ? 'english' : 'french', ai: {}, done: true };
    for (const k of Object.keys(TASKS)) if (r.ai && r.ai[k] && typeof r.ai[k].text === 'string') rec.ai[k] = { text: r.ai[k].text, model: str(r.ai[k].model, 60) };
    if (int(r.combien) >= 1 && r.combien <= 6) rec.combien = r.combien;
    if (r.fav) rec.fav = true; if (r.ready) rec.ready = true;
    if (int(r.heard)) rec.heard = Math.min(int(r.heard), rec.parts.length);
    for (const k of ['joints', 'check']) if (Array.isArray(r[k])) rec[k] = r[k].filter(n => Number.isInteger(n) && n >= 0).slice(0, 500);
    if ([true, 'voix', 'parts'].includes(r.guessed)) rec.guessed = r.guessed;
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
      catch (e) { return stop(e.code === 'packed' ? 'Ce fichier .zip a été recompressé (souvent en l’ouvrant sur un ordinateur). Utilisez le fichier d’origine, tel que l’appli l’a envoyé.' : e.code === 'incomplete' ? 'Ce fichier est incomplet (il a peut-être été coupé pendant un transfert) ou ce n’est pas une sauvegarde de À Voix Haute.' : 'Ce fichier est abîmé : il ne se lit pas comme une sauvegarde de À Voix Haute.'); }
      const entry = zip['interview.json'];
      if (!entry || entry.size > 40e6) return stop('Ce fichier n’est pas une sauvegarde de À Voix Haute.');
      let doc;
      try { doc = JSON.parse(await entry.blob.text()); } catch (e) { return stop('Ce fichier est abîmé : la fiche de l’interview est illisible.'); }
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
      if (Corbeille.has(r.id)) { Sauve.restoreNote = { text: `« ${r.meta[1]} » vient d’être supprimée : touchez « Récupérer ».`, ok: false }; return; }
      if ((await Base.all()).some(x => x.id === r.id)) { Sauve.restoreNote = { text: `« ${r.meta[1]} » est déjà dans l’appli : rien n’a été changé.`, ok: false }; return; }
      // Écriture : le son d'abord, la fiche en dernier (sans fiche, rien n'apparaît dans la liste). En cas d'échec, tout est retiré.
      id = r.id;
      const rec = Sauve.clean(r, audio);
      for (const [part, a] of audio.entries()) {
        if (!a.file) continue;
        say('Rangement du son dans l’appli…');
        const blob = zip[a.file].blob;
        for (let o = 0, n = 0; o < blob.size; o += 2097152, n++) await Base.chunk({ id, part, n, data: await blob.slice(o, o + 2097152).arrayBuffer() });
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
      Sauve.restoreNote = { text: (e && e.name === 'QuotaExceededError' ? 'Il n’y a pas assez de place sur le téléphone pour reprendre cette interview.' : 'La reprise a échoué : ' + (e && e.message)) + ' Rien n’a été ajouté.', ok: false };
    } finally { Sauve.working = null; draw(); }
  },

  // ---------- Écrans ----------
  stateColor: s => s === 'ok' ? 'var(--ink)' : s === 'changed' ? 'var(--warn)' : 'var(--mut)',
  // 3 déc. 2026 (demande) : un seul bloc. Le bouton déplie, juste dessous, les interviews sans copie à jour : tout sauvegarder, cocher
  // celles de son choix, ou en supprimer une (récupérable 3 minutes).
  sel: new Set(), ask: null,
  todo: () => Sauve.mine().filter(r => !Sauve.live(r) && Sauve.status(r) !== 'ok'),
  // 3 déc. 2026 (demande) : la place occupée est dite dans le bouton « Sauvegarder mes interviews »
  room() {
    const n = Sauve.mine().length, e = Sauve.est;
    return !n || !Sauve.measuredAt ? '' : `${n > 1 ? `Vos ${n} interviews occupent` : 'Votre interview occupe'} ${Sauve.mo(Sauve.total())}${e ? ` sur les ${Sauve.mo(e.quota)} d’espace disponible sur l’application À Voix Haute` : ''}.`;
  },
  listCard() {
    const list = Sauve.todo(), open = Sauve.listOpen, busy = !!Sauve.working, wait = !busy && Sauve.ready && Sauve.ready.pending;
    Sauve.sel = new Set(list.map(r => r.id).filter(id => Sauve.sel.has(id)));
    const n = Sauve.sel.size, s = k => k > 1 ? 's' : '';
    const line = r => Sauve.ask === r.id
      ? `<div class="bkrow ask"><p>Supprimer cette interview ?</p><button class="yes" data-act="bkDelYes" data-id="${r.id}">Supprimer</button><button class="no" data-act="bkDelNo">Garder</button></div>`
      : `<div class="bkrow"><button class="pick" data-act="bkPick" data-id="${r.id}" role="checkbox" aria-checked="${Sauve.sel.has(r.id)}" ${busy ? 'disabled' : ''}><i>${Sauve.sel.has(r.id) ? '✓' : ''}</i><span><b>${esc(r.meta[1])}</b><span class="small" style="color:${Sauve.stateColor(Sauve.status(r))}">${Sauve.status(r) === 'none' ? 'Sans copie' : esc(Sauve.label(r))} · ${Sauve.mo(Sauve.sizes.get(r.id) || 0)}</span></span></button><button class="jeter" data-act="bkDel" data-id="${r.id}" aria-label="Supprimer ${esc(r.meta[1])}" ${busy ? 'disabled' : ''}>${ic.trash}</button></div>`;
    const note = (Sauve.noteId === 'all' || Sauve.fromSettings) && Sauve.note ? `<p class="small mut" style="margin:10px 0 0" role="status">${esc(Sauve.note)}</p>` : '';
    return `<div class="card"><button class="row" data-act="bkList" aria-expanded="${!!open}"><span style="text-align:left"><b>Sauvegarder mes interviews</b><br><span class="small mut">${list.length ? `${list.length} sans copie à jour` : Sauve.mine().length ? 'Une copie envoyée pour chacune : à vérifier' : 'Aucune interview enregistrée'}${Sauve.room() ? `<br>${esc(Sauve.room())}` : ''}</span></span><span>${open ? '⌄' : '›'}</span></button>
    ${open ? `${list.map(line).join('')}<div class="bkfoot">${busy ? `<p class="small mut" id="bk-say" style="margin:0">${esc(Sauve.say)}</p>`
      : wait ? `<button class="btn" data-act="bkReady">${Sauve.ready.items.length > 1 ? `Choisir où ranger les ${Sauve.ready.items.length} fichiers` : 'Choisir où le ranger'}</button>`
      : list.length ? `<button class="btn" data-act="bkAll">${n ? `Sauvegarder la sélection (${n})` : `Tout sauvegarder (${list.length})`}</button><p class="small mut" style="margin:8px 0 0">${n ? `${n} interview${s(n)} cochée${s(n)}.` : 'Cochez des interviews pour n’en sauvegarder que certaines.'} L’iPhone demande ensuite où les ranger : AirDrop, Google Drive ou Mail.</p>` : '<p class="small mut" style="margin:0">Rien à sauvegarder.</p>'}${note}</div>` : ''}</div>`;
  },
  // Bloc des Réglages
  settings() {
    const standalone = navigator.standalone === true || (typeof matchMedia === 'function' && matchMedia('(display-mode: standalone)').matches);
    if (!Sauve.measuredAt || Date.now() - Sauve.measuredAt > 30000) Sauve.refresh();
    return `<h3 class="section">Sauvegarde</h3><div class="card pad">
    <p style="margin:0 0 8px">Vos interviews sont sauvegardées dans la mémoire de l’app. Elles disparaissent si l’on efface les données de l’app ou si l’on supprime l’app de l’écran d’accueil.</p>
    ${standalone ? '' : '<p class="small" style="margin:0 0 8px;color:var(--warn)">Cette page est ouverte dans Safari : sans l’icône sur l’écran d’accueil, l’iPhone peut aussi effacer les données après 7 jours sans visite. Pour la mettre : Partager, puis « Sur l’écran d’accueil ». L’icône aura sa propre mémoire, vide : sauvegardez d’abord ces interviews.</p>'}
    </div>${Sauve.placeBox()}
    ${Sauve.listCard()}
    <div id="gone">${Reel.gone()}</div>`;
  },
  // Gestes. Rend « vrai » si le geste est traité ici.
  action(a, el, rec) {
    // Sans chemin choisi (menu, page du texte) : on les propose d'abord.
    if (S.copie && !ICI()) S.copie = 0;
    if (a === 'bkWay') { Sauve.pick = el.dataset.way; Sauve.ready = null; Sauve.note = ''; draw(); return true; }
    if (a === 'bkClose') { S.copie = 0; S.choix = null; Sauve.pick = null; Sauve.ready = null; Sauve.note = ''; draw(); return true; }
    if (a === 'bkOne' && !el.dataset.way) Sauve.pick = null;
    if (a === 'bkOne' && rec && ICI() && (!S.sheet || S.sheet.t === 'menu')) {
      S.sheet = null;
      Sauve.fromSettings = false;
      if (PHONE && !el.dataset.way) { if (Sauve.working) return true; S.copie = S.copie === rec.id ? 0 : rec.id; S.choix = null; Sauve.note = ''; Sauve.ready = null; if (S.copie) Sauve.warm(rec); draw(); const b = document.getElementById('copie'); if (b) b.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); return true; }
      S.copie = rec.id; Sauve.saveOne(rec, el.dataset.way); return true;
    }
    if (a === 'bkOne' && rec) { Sauve.fromSettings = false; if (PHONE && !el.dataset.way) { S.sheet = { t: 'ways' }; draw(); return true; } S.sheet = { t: 'bk', place: !!(S.sheet && (S.sheet.t === 'place' || S.sheet.place)) }; Sauve.saveOne(rec, el.dataset.way); return true; }
    if (a === 'bkList') { Sauve.listOpen = !Sauve.listOpen; Sauve.ask = null; if (!Sauve.working) Sauve.note = ''; draw(); return true; }
    if (a === 'bkPick') { const id = +el.dataset.id; if (!Sauve.sel.delete(id)) Sauve.sel.add(id); Sauve.ready = null; Sauve.note = ''; draw(); return true; }
    if (a === 'bkDel') { Sauve.ask = +el.dataset.id; draw(); return true; }
    if (a === 'bkDelNo') { Sauve.ask = null; draw(); return true; }
    if (a === 'bkDelYes') { const d = DATA.find(x => x.rec && x.rec.id === +el.dataset.id); Sauve.ask = null; Sauve.ready = null; if (d && !Sauve.live(d.rec)) remove(d, 'settings'); else draw(); return true; }
    if (a === 'bkFree') { const d = DATA.find(x => x.rec && x.rec.id === +el.dataset.id), at = S.screen === 'record' ? 'record' : 'home'; if (d && !Sauve.live(d.rec)) { remove(d, at); const g = Corbeille.list.find(x => x.d === d); if (g) Corbeille.purge(g).then(() => draw()).catch(fail); } return true; }
    if (a === 'place') { Sauve.openPlace(); draw(); return true; }
    if (a === 'bkReady') { Sauve.saveReady(); return true; }
    if (a === 'bkAll') { Sauve.fromSettings = true; Sauve.saveAll(); return true; }
    return false;
  }
};
