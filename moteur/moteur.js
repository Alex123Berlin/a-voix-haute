'use strict';
// MOTEUR : stockage sur l'appareil, enregistrement, écoute et fichiers à exporter. Aucun écran ici.

// ---------- Un seul onglet à la fois ----------
// Chaque onglet garde sa propre copie des interviews et réécrit la fiche entière : à deux, le dernier effacerait les corrections de l'autre.
// Le navigateur prête un « verrou » à un seul onglet et le rend dès que l'onglet se ferme ou se recharge. Personne n'est bloqué à tort :
// sans cette fonction dans le navigateur, ou si l'onglet qui tient le verrou ne répond plus (l'iPhone endort les onglets cachés), l'appli s'ouvre
// ici, et c'est l'autre onglet qui se ferme à son réveil (`onPerdu`).
const Onglet = {
  NOM: 'avh-un-seul-onglet', attend: true, actif: false, rendre: null, canal: null, onPerdu: () => {},
  demande(options, ms) {
    return new Promise(ok => {
      const stop = new AbortController(); let fini = false, tenu = false;
      const fin = v => { if (fini) return; fini = true; clearTimeout(timer); ok(v); };
      const timer = setTimeout(() => { fin(false); stop.abort(); }, ms);
      try {
        navigator.locks.request(Onglet.NOM, options || { signal: stop.signal }, () => {
          if (fini) return;   // réponse trop tardive : le verrou est rendu aussitôt
          tenu = Onglet.actif = true; fin(true);
          return new Promise(rendu => { Onglet.rendre = () => { tenu = Onglet.actif = false; rendu(); }; });
        }).catch(() => { if (tenu) { tenu = Onglet.actif = false; Onglet.onPerdu(); } else fin(false); });
      } catch (e) { fin(false); }
    });
  },
  // L'onglet qui tient le verrou est-il bien éveillé ? S'il l'est, il répond tout de suite.
  repond: () => new Promise(ok => {
    if (!Onglet.canal) return ok(true);
    const timer = setTimeout(() => ok(false), 1500);
    Onglet.reponse = () => { clearTimeout(timer); ok(true); };
    Onglet.canal.postMessage('qui ?');
  }),
  // Rend « faux » seulement si l'appli est ouverte, et éveillée, dans un autre onglet.
  async prendre() {
    try { if (!Onglet.canal) { Onglet.canal = new BroadcastChannel(Onglet.NOM); Onglet.canal.onmessage = e => { if (e.data === 'qui ?' && Onglet.actif) Onglet.canal.postMessage('ici'); if (e.data === 'ici' && Onglet.reponse) Onglet.reponse(); }; } } catch (e) { /* absent : le verrou seul décide */ }
    if (navigator.locks && navigator.locks.request && !await Onglet.demande(null, 1500)) {
      if (await Onglet.repond()) return false;
      await Onglet.demande({ steal: true }, 1500);
    }
    Onglet.attend = false;
    return true;
  }
};
// Page quittée : le verrou est rendu. Si Safari l'avait gardée en mémoire et la remontre, ses données peuvent être dépassées : elle est rechargée.
addEventListener('pagehide', () => { if (Onglet.rendre) Onglet.rendre(); });
addEventListener('pageshow', e => { if (e.persisted) location.reload(); });

// ---------- Stockage (IndexedDB, la base de données du navigateur) ----------
const Base = {
  db: null, again: null, ferme: false,   // ferme : un autre onglet a pris la suite, cette copie des fiches ne doit plus être écrite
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
  // L'iPhone coupe parfois la liaison avec la base après un passage en arrière-plan : elle est rouverte, une seule fois pour tous.
  reopen() {
    return Base.again || (Base.again = Promise.race([
      (async () => { try { Base.db.close(); } catch (e) { /* déjà fermée */ } await Base.open(); })(),
      new Promise((_, ko) => setTimeout(() => ko(new Error('la mémoire de l’appli ne répond pas')), 4000))
    ]).finally(() => { Base.again = null; }));
  },
  once(store, mode, action) {
    return new Promise((ok, ko) => {
      const t = Base.db.transaction(store, mode);
      const request = action(t.objectStore(store));
      t.oncomplete = () => ok(request && request.result);
      t.onerror = t.onabort = () => ko(t.error || new Error('écriture annulée par l’appareil'));
    });
  },
  // Toutes ces opérations peuvent être refaites sans dommage : en cas d'échec, la base est rouverte et l'opération retentée une fois.
  async run(store, mode, action) {
    try { return await Base.once(store, mode, action); }
    catch (e) {
      if (e && /^(QuotaExceeded|DataClone|Data)Error$/.test(e.name)) throw e;
      await Base.reopen();
      return Base.once(store, mode, action);
    }
  },
  range: id => IDBKeyRange.bound([id], [id, []]),
  save: i => Base.ferme ? Promise.reject(new Error('l’appli est ouverte dans un autre onglet')) : Base.run('interviews', 'readwrite', s => s.put(i)),
  all: () => Base.run('interviews', 'readonly', s => s.getAll()),
  chunk: c => Base.run('chunks', 'readwrite', s => s.put(c)),
  // Seule la partie demandée est lue, jamais toute l'interview.
  partRange: (id, part) => IDBKeyRange.bound([id, part], [id, part, Infinity]),
  async audio(interview, part) {
    const chunks = await Base.run('chunks', 'readonly', s => s.getAll(Base.partRange(interview.id, part)));
    const data = chunks.sort((a, b) => a.n - b.n).map(c => c.data);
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
        delete i.parts[p.part].bytes;   // sera mesuré : les derniers morceaux ont pu arriver après la fiche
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
  r: null, turn: 0, lock: null, lost: [],
  onInterrupt: () => {},
  onLock: () => {},
  elapsed: r => r.ms + (r.since ? Date.now() - r.since : 0),

  // Morceaux de son dont l'écriture a échoué : gardés en mémoire et réécrits dès que la base répond.
  async flush() {
    while (Micro.lost.length) {
      const l = Micro.lost[0], i = l.interview;
      await Base.chunk(l.chunk);
      Micro.lost.shift();
      i.parts[l.chunk.part].ms = Math.max(i.parts[l.chunk.part].ms || 0, l.ms);
      i.parts[l.chunk.part].bytes = (i.parts[l.chunk.part].bytes || 0) + l.chunk.data.byteLength;
      i.ms = i.parts.reduce((sum, p) => sum + (p.ms || 0), 0);
    }
  },
  // Un démarrage en attente du micro est abandonné (l'utilisateur a terminé ou supprimé entre-temps).
  cancel() { Micro.turn++; },
  async start(interview) {
    const turn = ++Micro.turn, still = () => { if (turn !== Micro.turn) throw Object.assign(new Error('démarrage abandonné'), { name: 'Abandon' }); };
    const mic = e => { throw Object.assign(e, { mic: true }); };
    const stream = await (async () => navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } }))().catch(mic);
    try {
      still();
      await Micro.flush();
      still();
      const type = ['audio/mp4;codecs=mp4a.40.2', 'audio/webm;codecs=opus', 'audio/mp4', 'audio/webm'].find(t => MediaRecorder.isTypeSupported(t));
      const recorder = new MediaRecorder(stream, { ...(type && { mimeType: type }), audioBitsPerSecond: Micro.bitrate() });
      const part = interview.parts.length;
      interview.parts.push({ type: recorder.mimeType || type || 'audio/mp4', ms: 0 });
      interview.done = false;
      try { await Base.save(interview); still(); } catch (e) { if (interview.parts.length === part + 1) interview.parts.pop(); throw e; }
      const r = Micro.r = { interview, begun: Date.now(), part, recorder, stream, n: 0, before: interview.ms, ms: 0, since: Date.now(), saved: null, error: false, full: false, bps: Micro.bitrate(), partMs: Micro.partMs(), closed: false, level: 0, queue: Promise.resolve() };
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
        // L'iPhone laisse parfois cette mesure endormie alors que le micro enregistre bien : elle est relancée, sans rien annoncer.
        r.measure = () => { if (r.context.state !== 'running' && Date.now() - (r.woken || 0) > 2000) { r.woken = Date.now(); r.context.resume().catch(() => {}); }
          analyser.getByteTimeDomainData(samples); r.level = samples.reduce((m, v) => Math.max(m, Math.abs(v - 128)), 0); return r.level; };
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
    const interview = r.interview, st = { part, n: 0, before: r.before, end: null, bytes: 0 };
    recorder.ondataavailable = e => {
      if (!e.data || !e.data.size) return;
      const n = st.n++, live = st.end === null, ms = live ? Micro.elapsed(r) : st.end;
      st.bytes += e.data.size;
      r.queue = r.queue.then(async () => {
        const chunk = { id: interview.id, part, n, data: await e.data.arrayBuffer() };
        try { await Base.chunk(chunk); } catch (x) { Micro.lost.push({ interview, chunk, ms }); throw x; }
        interview.parts[part].bytes = (interview.parts[part].bytes || 0) + chunk.data.byteLength;
        if (live) {
          interview.parts[part].ms = ms;
          interview.ms = st.before + ms;
          await Base.run('progress', 'readwrite', s => s.put({ id: interview.id, part, ms }));
        }
        r.saved = Date.now();
      }).catch(e => {
        // Écriture impossible (même après réouverture de la base) : l'enregistrement s'arrête au lieu de continuer dans le vide.
        // Ce qui est déjà écrit est gardé ; les morceaux non écrits attendent en mémoire (Micro.lost).
        if (r.full || r.error) return;
        r.full = !!e && e.name === 'QuotaExceededError'; r.error = !r.full;
        Micro.interrupt(r.full ? `Il n’y a plus assez de place sur ${le_appareil}. Ce qui est déjà enregistré est gardé.` : `Le son ne s’écrit plus dans la mémoire ${DU_APPAREIL}. Ce qui est déjà écrit est gardé.`);   // 7 déc. 2026 (demande) : sur l’ordinateur, la phrase pensée pour l’iPhone est remplacée (selon, moteur/ecrans.js). 8 déc. 2026 (relecture) : « le MacBook ».
      });
      if (live && (ms >= r.partMs || st.bytes >= Micro.MAX_BYTES)) Micro.rotate();
    };
    recorder.onerror = () => { if (r.recorder === recorder) Micro.interrupt('L’enregistreur a signalé une erreur.'); };
    recorder.onstop = () => { if (!r.closed && r.recorder === recorder) Micro.interrupt('L’enregistrement s’est arrêté tout seul.'); };
    return st;
  },

  // Toutes les 10 minutes, l'enregistrement continue dans une nouvelle partie, sans rien demander : une longue
  // interview est ainsi transcrite tranche par tranche, sans jamais charger tout le son en mémoire.
  // Qualité du son : toujours haute (128 kbit/s). Le réglage a été retiré le 3 déc. 2026 à la demande de l'utilisateur.
  // MAX_BYTES : une partie ne dépasse jamais 20 Mo, pour tenir sous la limite de Groq (25 Mo en offre gratuite).
  QUALITY: { haute: { bps: 128000, partMs: 10 * 60 * 1000 }, normale: { bps: 48000, partMs: 30 * 60 * 1000 } },
  MAX_BYTES: 20e6,
  quality: () => 'haute',
  bitrate: () => Micro.QUALITY[Micro.quality()].bps,
  // Avec Groq, l'appli écoute les voix elle-même, et un téléphone ne peut pas le faire au-delà de 15 minutes d'un seul bloc (voix.js).
  partMs: () => Math.min(Micro.QUALITY[Micro.quality()].partMs, typeof Reel !== 'undefined' && Reel.settings && Reel.settings.voice === 'groq' ? 14 * 60 * 1000 : Infinity),
  rotate() {
    const r = Micro.r;
    if (!r || r.closed || r.fixed || r.recorder.state !== 'recording') return;
    const old = r.recorder, interview = r.interview;
    let next;
    try { next = new MediaRecorder(r.stream, { ...(old.mimeType && { mimeType: old.mimeType }), audioBitsPerSecond: r.bps }); }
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
      await Micro.flush().catch(() => {});
      await Base.save(r.interview).catch(() => {});
      await Base.run('progress', 'readwrite', s => s.delete(r.interview.id)).catch(() => {});
      r.stream.getTracks().forEach(t => t.stop());
      if (r.context) r.context.close().catch(() => {});
      if (Micro.lock) { Micro.lock.release().catch(() => {}); Micro.lock = null; }
      r.shut = true;
    })();
  },
  async interrupt(why) {
    if (!Micro.r || Micro.r.closed) return;
    await Micro.close();
    Micro.onInterrupt(`Interrompu à ${new Date().toLocaleTimeString('fr-FR')}. ${why}`);
  },
  // Garde l'écran allumé. « sleepy » : l'appareil ne le permet pas (ou pas de façon sûre), et l'écran le dit.
  // Avant iOS 18.4, ce maintien ne marche pas depuis l'icône de l'écran d'accueil (WebKit 254545).
  noLock: (() => { const v = /(?:iPhone|iPad).* OS (\d+)_(\d+)/.exec(navigator.userAgent); return !navigator.wakeLock || !!(v && navigator.standalone && (+v[1] < 18 || (+v[1] === 18 && +v[2] < 4))); })(),
  sleepy: null,
  async awake() {
    const before = Micro.sleepy;
    try {
      const lock = await navigator.wakeLock.request('screen');
      Micro.sleepy = Micro.noLock;
      if (Micro.r && !Micro.r.closed) Micro.lock = lock; else lock.release().catch(() => {});
    } catch (e) { Micro.lock = null; if (document.visibilityState === 'visible') Micro.sleepy = true; }
    if (Micro.sleepy !== before) Micro.onLock();
  }
};

// Signal d'alerte : trois bips (et une vibration là où elle existe) quand l'enregistrement s'arrête et ne repart pas tout seul.
// Le contexte audio est ouvert pendant le geste de démarrage : l'iPhone refuse un son sans geste.
const Alerte = {
  c: null, last: 0,
  ready() { try { Alerte.c = Alerte.c || new AudioContext(); Alerte.c.resume().catch(() => {}); } catch (e) { Alerte.c = null; } },
  ring() {
    if (Date.now() - Alerte.last < 4000) return;
    Alerte.last = Date.now();
    try { if (navigator.vibrate) navigator.vibrate([300, 150, 300, 150, 300]); } catch (e) { /* pas de vibration */ }
    const c = Alerte.c; if (!c) return;
    c.resume().then(() => [0, 0.35, 0.7].forEach(t => {
      const o = c.createOscillator(), g = c.createGain(), at = c.currentTime + t;
      o.frequency.value = 880; g.gain.setValueAtTime(0.25, at); g.gain.exponentialRampToValueAtTime(0.001, at + 0.25);
      o.connect(g); g.connect(c.destination); o.start(at); o.stop(at + 0.26);
    })).catch(() => {});
  }
};

Micro.sleepy = Micro.noLock;

// ---------- Écoute ----------
const Lecteur = {
  el: null, audio: null, key: '', url: '', onChange: () => {}, onEnd: () => {},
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
    const a = Lecteur.audio = Lecteur.el = Lecteur.el || new Audio();
    a.ontimeupdate = a.onplay = a.onpause = a.onended = null;
    a.src = Lecteur.url;
    Lecteur.key = key;
    await new Promise(ok => { a.onloadedmetadata = a.onerror = ok; });
    // Les fichiers enregistrés par le navigateur n'annoncent pas leur durée : un saut au bout la fait calculer.
    if (a.duration === Infinity) await new Promise(ok => {
      const done = () => { a.ontimeupdate = null; a.currentTime = 0; ok(); };
      a.ontimeupdate = done; setTimeout(done, 1500); a.currentTime = 1e7;
    });
    a.ontimeupdate = a.onplay = a.onpause = () => Lecteur.onChange();
    a.onended = () => { if (Lecteur.key === key && a.currentTime > 0) Lecteur.onEnd(interview, part); };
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
  // Une seule voix : son nom (s'il a été donné) est écrit une fois, au premier passage ; « Interlocuteur 1 » jamais.
  who: (segs, names, i) => !segs.every(g => g.s === segs[0].s) ? names[segs[i].s] : i || /^(Interlocuteur|Voix) ?\d*$/.test(names[segs[0].s]) ? '' : names[segs[0].s],
  text: (title, intro, segs, names) => [title, intro, ''].concat(segs.map((g, i) => `[${g.t}]${Fichiers.who(segs, names, i) && ` ${Fichiers.who(segs, names, i)} :`}\n${g.x}${g.fr ? `\nTraduction : ${g.fr}` : ''}\n`)).join('\n'),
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
  // 7 déc. 2026 (demande) : un Word PROPRE. Plus aucune partie cachée (l'ancienne fiche « customXml » est retirée) : le Word contient
  // seulement le texte visible. Un 5e argument éventuel est ignoré. Les anciens Word à fiche se lisent toujours (Sauve.ficheWord).
  docx(title, intro, segs, names) {
    const run = (text, style = '') => `<w:r>${style && `<w:rPr>${style}</w:rPr>`}<w:t xml:space="preserve">${Fichiers.xml(text)}</w:t></w:r>`;
    const p = (...runs) => `<w:p><w:pPr><w:spacing w:after="120"/></w:pPr>${runs.join('')}</w:p>`;
    const body = [p(run(title, '<w:b/><w:sz w:val="36"/>')), ...intro.split('\n').map(l => p(run(l, '<w:color w:val="777777"/>'))),
      ...segs.map((g, i) => p(run(Fichiers.who(segs, names, i) && Fichiers.who(segs, names, i) + ' ', '<w:b/>'), run(`[${g.t}]`, '<w:color w:val="999999"/>'), '<w:r><w:br/></w:r>', run(g.x),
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
