'use strict';
// MOTEUR : stockage sur l'appareil, enregistrement, écoute et fichiers à exporter. Aucun écran ici.

// ---------- Stockage (IndexedDB, la base de données du navigateur) ----------
const Base = {
  db: null,
  open() {
    return new Promise((ok, ko) => {
      const r = indexedDB.open('a-voix-haute', 2);
      r.onupgradeneeded = () => {
        const has = name => r.result.objectStoreNames.contains(name);
        if (!has('interviews')) r.result.createObjectStore('interviews', { keyPath: 'id' });
        if (!has('chunks')) r.result.createObjectStore('chunks', { keyPath: ['id', 'part', 'n'] });
        // Petite fiche « durée en cours » : évite de réécrire toute l'interview à chaque morceau de son.
        if (!has('progress')) r.result.createObjectStore('progress', { keyPath: 'id' });
      };
      r.onsuccess = () => { Base.db = r.result; ok(); };
      r.onerror = () => ko(r.error);
    });
  },
  run(store, mode, action) {
    return new Promise((ok, ko) => {
      const t = Base.db.transaction(store, mode);
      const request = action(t.objectStore(store));
      t.oncomplete = () => ok(request && request.result);
      t.onerror = t.onabort = () => ko(t.error);
    });
  },
  range: id => IDBKeyRange.bound([id], [id, []]),
  save: i => Base.run('interviews', 'readwrite', s => s.put(i)),
  all: () => Base.run('interviews', 'readonly', s => s.getAll()),
  chunk: c => Base.run('chunks', 'readwrite', s => s.put(c)),
  async audio(interview, part) {
    const chunks = await Base.run('chunks', 'readonly', s => s.getAll(Base.range(interview.id)));
    const data = chunks.filter(c => c.part === part).sort((a, b) => a.n - b.n).map(c => c.data);
    return data.length ? new Blob(data, { type: interview.parts[part].type.split(';')[0] }) : null;
  },
  // Après une fermeture brutale : reporte la dernière durée connue dans l'interview.
  async recover() {
    const list = await Base.run('progress', 'readonly', s => s.getAll());
    if (!list.length) return;
    const all = await Base.all();
    for (const p of list) {
      const i = all.find(x => x.id === p.id);
      if (i && i.parts[p.part]) {
        i.parts[p.part].ms = Math.max(i.parts[p.part].ms || 0, p.ms);
        i.ms = i.parts.reduce((sum, x) => sum + (x.ms || 0), 0);
        await Base.save(i);
      }
      await Base.run('progress', 'readwrite', s => s.delete(p.id));
    }
  },
  async erase(id) {
    await Base.run('progress', 'readwrite', s => s.delete(id));
    await Base.run('chunks', 'readwrite', s => s.delete(Base.range(id)));
    await Base.run('interviews', 'readwrite', s => s.delete(id));
  }
};

// ---------- Enregistrement ----------
// Le son est écrit toutes les 3 secondes. Après une coupure, la reprise crée une nouvelle « partie ».
const Micro = {
  r: null,
  onInterrupt: () => {},
  elapsed: r => r.ms + (r.since ? Date.now() - r.since : 0),

  async start(interview) {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } });
    try {
      const type = ['audio/mp4;codecs=mp4a.40.2', 'audio/webm;codecs=opus', 'audio/mp4', 'audio/webm'].find(t => MediaRecorder.isTypeSupported(t));
      const recorder = new MediaRecorder(stream, { ...(type && { mimeType: type }), audioBitsPerSecond: 128000 });
      const part = interview.parts.length;
      interview.parts.push({ type: recorder.mimeType || type || 'audio/mp4', ms: 0 });
      interview.done = false;
      await Base.save(interview);
      const r = Micro.r = { interview, part, recorder, stream, n: 0, before: interview.ms, ms: 0, since: Date.now(), saved: null, error: false, closed: false, level: 0, queue: Promise.resolve() };
      r.st = Micro.bind(r, recorder, part);
      const track = stream.getAudioTracks()[0];
      track.onended = track.onmute = () => Micro.interrupt('Le micro a été coupé.');
      recorder.start(3000);
      try {
        r.context = new AudioContext();
        const analyser = r.context.createAnalyser(), samples = new Uint8Array(512);
        analyser.fftSize = 512;
        r.context.createMediaStreamSource(stream).connect(analyser);
        r.context.resume().catch(() => {});
        r.measure = () => { analyser.getByteTimeDomainData(samples); r.level = samples.reduce((m, v) => Math.max(m, Math.abs(v - 128)), 0); return r.level; };
      } catch (e) { r.measure = null; }
      Micro.awake();
      return r;
    } catch (e) {
      stream.getTracks().forEach(t => t.stop());
      throw e;
    }
  },

  // Relie un enregistreur à SA partie : chaque morceau de son (toutes les 3 secondes) est écrit aussitôt.
  bind(r, recorder, part) {
    const interview = r.interview, st = { part, n: 0, before: r.before, end: null };
    recorder.ondataavailable = e => {
      if (!e.data || !e.data.size) return;
      const n = st.n++, live = st.end === null, ms = live ? Micro.elapsed(r) : st.end;
      r.queue = r.queue.then(async () => {
        await Base.chunk({ id: interview.id, part, n, data: await e.data.arrayBuffer() });
        if (live) {
          interview.parts[part].ms = ms;
          interview.ms = st.before + ms;
          await Base.run('progress', 'readwrite', s => s.put({ id: interview.id, part, ms }));
        }
        r.saved = Date.now();
        r.error = false;
      }).catch(() => { r.error = true; });
      if (live && ms >= Micro.PART_MS) Micro.rotate();
    };
    recorder.onerror = () => { if (r.recorder === recorder) Micro.interrupt('L’enregistreur a signalé une erreur.'); };
    recorder.onstop = () => { if (!r.closed && r.recorder === recorder) Micro.interrupt('L’enregistrement s’est arrêté tout seul.'); };
    return st;
  },

  // Toutes les 10 minutes, l'enregistrement continue dans une nouvelle partie, sans rien demander : une longue
  // interview est ainsi transcrite tranche par tranche, sans jamais charger tout le son en mémoire.
  PART_MS: 10 * 60 * 1000,
  rotate() {
    const r = Micro.r;
    if (!r || r.closed || r.fixed || r.recorder.state !== 'recording') return;
    const old = r.recorder, interview = r.interview;
    let next;
    try { next = new MediaRecorder(r.stream, { ...(old.mimeType && { mimeType: old.mimeType }), audioBitsPerSecond: 128000 }); }
    catch (e) { r.fixed = true; return; }   // impossible ici : l'enregistrement continue dans la même partie
    const ms = Micro.elapsed(r);
    r.st.end = ms;
    interview.parts[r.st.part].ms = ms;
    const part = interview.parts.length;
    interview.parts.push({ type: next.mimeType || old.mimeType || 'audio/mp4', ms: 0 });
    r.before += ms; r.ms = 0; r.since = Date.now(); r.part = part;
    r.recorder = next;
    r.st = Micro.bind(r, next, part);
    old.stop();
    try { next.start(3000); } catch (e) { return void Micro.interrupt('L’enregistreur n’a pas pu continuer.'); }
    r.queue = r.queue.then(() => Base.save(interview)).catch(() => {});
  },

  pause() {
    const r = Micro.r;
    if (r.recorder.state === 'recording') { r.recorder.requestData(); r.recorder.pause(); r.ms = Micro.elapsed(r); r.since = null; }
  },
  resume() {
    const r = Micro.r;
    if (r.recorder.state === 'paused') { r.recorder.resume(); r.since = Date.now(); }
  },

  // Termine la partie en cours et attend que le dernier morceau soit écrit.
  async close() {
    const r = Micro.r;
    if (!r) return;
    if (r.closed) return r.closing;
    r.closed = true;
    r.ms = Micro.elapsed(r);
    r.since = null;
    return r.closing = (async () => {
      if (r.recorder.state !== 'inactive') await new Promise(ok => {
        const timer = setTimeout(ok, 4000);
        r.recorder.onstop = () => { clearTimeout(timer); ok(); };
        r.recorder.stop();
      });
      await r.queue;
      await Base.save(r.interview).catch(() => {});
      await Base.run('progress', 'readwrite', s => s.delete(r.interview.id)).catch(() => {});
      r.stream.getTracks().forEach(t => t.stop());
      if (r.context) r.context.close().catch(() => {});
      if (Micro.lock) { Micro.lock.release().catch(() => {}); Micro.lock = null; }
    })();
  },
  async interrupt(why) {
    if (!Micro.r || Micro.r.closed) return;
    await Micro.close();
    Micro.onInterrupt(`Interrompu à ${new Date().toLocaleTimeString('fr-FR')}. ${why}`);
  },
  async awake() {
    try { Micro.lock = await navigator.wakeLock.request('screen'); } catch (e) { Micro.lock = null; }
  }
};

// ---------- Écoute ----------
const Lecteur = {
  audio: null, key: '', url: '', onChange: () => {},
  stop() {
    if (Lecteur.audio) Lecteur.audio.pause();
    if (Lecteur.url) URL.revokeObjectURL(Lecteur.url);
    Lecteur.audio = null; Lecteur.key = ''; Lecteur.url = '';
  },
  async load(interview, part) {
    const key = interview.id + '/' + part;
    if (Lecteur.key === key) return Lecteur.audio;
    const blob = await Base.audio(interview, part);
    if (!blob) return null;
    Lecteur.stop();
    Lecteur.url = URL.createObjectURL(blob);
    const a = Lecteur.audio = new Audio(Lecteur.url);
    Lecteur.key = key;
    await new Promise(ok => { a.onloadedmetadata = a.onerror = ok; });
    // Les fichiers enregistrés par le navigateur n'annoncent pas leur durée : un saut au bout la fait calculer.
    if (a.duration === Infinity) await new Promise(ok => {
      const done = () => { a.ontimeupdate = null; a.currentTime = 0; ok(); };
      a.ontimeupdate = done; setTimeout(done, 1500); a.currentTime = 1e7;
    });
    a.ontimeupdate = a.onplay = a.onpause = () => Lecteur.onChange();
    return a;
  },
  async play(interview, part, seconds) {
    const a = await Lecteur.load(interview, part);
    if (!a) return;
    if (seconds !== undefined) a.currentTime = seconds;
    await a.play();
  }
};

// ---------- Fichiers à exporter ----------
const Fichiers = {
  xml: v => String(v).replace(/[&<>"]/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[m])).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, ''),
  text: (title, intro, segs, names) => [title, intro, ''].concat(segs.map(g => `[${g.t}] ${names[g.s]} :\n${g.x}${g.fr ? `\nTraduction : ${g.fr}` : ''}\n`)).join('\n'),
  // Un fichier Word est une archive ZIP contenant du texte XML ; elle est fabriquée ici sans compression.
  zip(entries) {
    const table = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
    const crc = b => { let c = 0xffffffff; for (const v of b) c = table[(c ^ v) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
    const bytes = (...pairs) => { const out = []; for (const [v, n] of pairs) for (let i = 0; i < n; i++) out.push((v >>> (8 * i)) & 255); return new Uint8Array(out); };
    const files = [], index = [];
    let offset = 0;
    for (const [name, content] of entries) {
      const n = new TextEncoder().encode(name), d = new TextEncoder().encode(content), sum = crc(d);
      const common = [[20, 2], [0x800, 2], [0, 2], [0, 2], [33, 2], [sum, 4], [d.length, 4], [d.length, 4], [n.length, 2], [0, 2]];
      files.push(bytes([0x04034b50, 4], ...common), n, d);
      index.push(bytes([0x02014b50, 4], [20, 2], ...common, [0, 2], [0, 2], [0, 2], [0, 4], [offset, 4]), n);
      offset += 30 + n.length + d.length;
    }
    const size = index.reduce((s, b) => s + b.length, 0);
    return [...files, ...index, bytes([0x06054b50, 4], [0, 2], [0, 2], [entries.length, 2], [entries.length, 2], [size, 4], [offset, 4], [0, 2])];
  },
  docx(title, intro, segs, names) {
    const run = (text, style = '') => `<w:r>${style && `<w:rPr>${style}</w:rPr>`}<w:t xml:space="preserve">${Fichiers.xml(text)}</w:t></w:r>`;
    const p = (...runs) => `<w:p><w:pPr><w:spacing w:after="120"/></w:pPr>${runs.join('')}</w:p>`;
    const body = [p(run(title, '<w:b/><w:sz w:val="36"/>')), p(run(intro, '<w:color w:val="777777"/>')),
      ...segs.map(g => p(run(names[g.s] + ' ', '<w:b/>'), run(`[${g.t}]`, '<w:color w:val="999999"/>'), '<w:r><w:br/></w:r>', run(g.x),
        g.fr ? '<w:r><w:br/></w:r>' + run('Traduction : ' + g.fr, '<w:i/>') : ''))].join('');
    const head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
    return new Blob(Fichiers.zip([
      ['[Content_Types].xml', `${head}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>`],
      ['_rels/.rels', `${head}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`],
      ['word/document.xml', `${head}<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${body}</w:body></w:document>`]
    ]), { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
  },
  download(blob, name) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  }
};
