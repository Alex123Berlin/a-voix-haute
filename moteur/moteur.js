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

// 9 déc. 2026 (analyse Fable B3) : attente avec délai maximal. Passé ce délai, l'opération est tenue pour bloquée, et l'écran le dit au
// lieu de rester figé.
// Relecture Fable (9 déc.), M-3 : le délai est compté en temps où la page est éveillée. Si la page a été gelée (arrière-plan, écran
// verrouillé), la minuterie sonne en retard : l'opération reçoit encore 2 s au lieu d'être tenue pour bloquée (pas de fausse alerte au retour).
const Minuterie = (ms, f) => {
  let id = 0;
  let n = 0;   // 3 prolongations au plus (relecture Fable, ceinture de sécurité)
  const go = d => { const t0 = Date.now(); id = setTimeout(() => { if (Date.now() - t0 - d > 1000 && n++ < 3) go(2000); else f(); }, d); };
  go(ms);
  return () => clearTimeout(id);
};
const Delai = (promesse, ms) => { let fin = () => {}; return Promise.race([promesse, new Promise((_, ko) => { fin = Minuterie(ms, () => ko(Object.assign(new Error('la mémoire de l’appli ne répond pas. Fermez l’appli et rouvrez-la'), { name: 'TimeoutError' }))); })]).finally(() => fin()); };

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
  // 9 déc. 2026 (demande, analyse Fable T5) : « ms » = délai maximal. Sans lui, une écriture qui ne répond jamais bloquait toute la file
  // du son, et « Sauvegarder » aussi. Seules les écritures de l'enregistrement en ont un (une grosse lecture peut être lente sans être bloquée).
  once(store, mode, action, ms) {
    return new Promise((ok, ko) => {
      const t = Base.db.transaction(store, mode);
      const request = action(t.objectStore(store));
      const fin = ms ? Minuterie(ms, () => { ko(Object.assign(new Error('la mémoire de l’appli ne répond pas'), { name: 'TimeoutError' })); try { t.abort(); } catch (e) { /* déjà finie */ } }) : () => {};
      t.oncomplete = () => { fin(); ok(request && request.result); };
      t.onerror = t.onabort = () => { fin(); ko(t.error || new Error('écriture annulée par l’appareil')); };
    });
  },
  // Toutes ces opérations peuvent être refaites sans dommage : en cas d'échec, la base est rouverte et l'opération retentée une fois.
  async run(store, mode, action, ms) {
    try { return await Base.once(store, mode, action, ms); }
    catch (e) {
      // Délai dépassé : la mémoire est bloquée, une 2e tentative ne ferait que doubler l'attente.
      if (e && /^(QuotaExceeded|DataClone|Data|Timeout)Error$/.test(e.name)) throw e;
      await Base.reopen();
      return Base.once(store, mode, action, ms);
    }
  },
  LIMITE: 8000,   // délai maximal d'une écriture pendant l'enregistrement
  range: id => IDBKeyRange.bound([id], [id, []]),
  save: (i, ms) => Base.ferme ? Promise.reject(new Error('l’appli est ouverte dans un autre onglet')) : Base.run('interviews', 'readwrite', s => s.put(i), ms),
  all: () => Base.run('interviews', 'readonly', s => s.getAll()),
  chunk: c => Base.run('chunks', 'readwrite', s => s.put(c), Base.LIMITE),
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
        i.interrompu = Date.now();   // audit cycles M16 (11 déc. 2026) : l'app a été fermée en plein enregistrement ; dit sur « Prêt pour la transcription » (p16.js)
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
  onCut: () => {},
  elapsed: r => r.ms + (r.since ? Date.now() - r.since : 0),

  // Morceaux de son dont l'écriture a échoué : gardés en mémoire et réécrits dès que la base répond.
  async flush() {
    while (Micro.lost.length) {
      const l = Micro.lost[0], i = l.interview;
      // Relecture Fable (9 déc.), M-1 : partie retirée entre-temps (essai de reprise de moins d'1 s, suite supprimée) : son morceau n'a plus
      // de place ; il n'est pas écrit (il se mêlerait à une future partie du même numéro).
      if (!i.parts || !i.parts[l.chunk.part]) { Micro.lost.shift(); continue; }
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
    Alerte.session('play-and-record');   // 9 déc. 2026 : avant le micro, comme le conseille la documentation (Alerte.session)
    const stream = await (async () => navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } }))().catch(mic);
    try {
      still();
      Alerte.session('play-and-record');   // N-1 (relecture Fable) : redit après l'obtention du micro, au cas où un bip l'aurait changé pendant l'attente
      await Micro.flush();
      still();
      const type = ['audio/mp4;codecs=mp4a.40.2', 'audio/webm;codecs=opus', 'audio/mp4', 'audio/webm'].find(t => MediaRecorder.isTypeSupported(t));
      const recorder = new MediaRecorder(stream, { ...(type && { mimeType: type }), audioBitsPerSecond: Micro.bitrate() });
      const part = interview.parts.length;
      interview.parts.push({ type: recorder.mimeType || type || 'audio/mp4', ms: 0 });
      interview.done = false;
      try { await Base.save(interview, Base.LIMITE); still(); } catch (e) { if (interview.parts.length === part + 1) interview.parts.pop(); throw e; }
      const r = Micro.r = { interview, begun: Date.now(), part, recorder, stream, n: 0, before: interview.ms, ms: 0, since: Date.now(), saved: null, error: false, full: false, bps: Micro.bitrate(), partMs: Micro.partMs(), closed: false, level: 0, queue: Promise.resolve(),
        veille: 0, muet: 0, nul: 0, ecrit: false, attente: 0, recu: 0, nRecu: 0, vides: 0 };   // surveillance (Micro.surveille)
      r.st = Micro.bind(r, recorder, part);
      const track = stream.getAudioTracks()[0];
      track.onended = track.onmute = () => Micro.interrupt('Le micro a été coupé.');
      recorder.start(3000);
      r.parti = Date.now();   // 9 déc. 2026 (demande) : heure où le son recommence vraiment (calcul du trou après une reprise, Micro.trou)
      try {
        r.context = new AudioContext();
        const analyser = r.context.createAnalyser(), samples = new Uint8Array(512);
        analyser.fftSize = 512;
        r.context.createMediaStreamSource(stream).connect(analyser);
        r.context.resume().catch(() => {});
        // L'iPhone laisse parfois cette mesure endormie alors que le micro enregistre bien : elle est relancée, sans rien annoncer.
        r.measure = () => { if (r.context.state !== 'running' && Date.now() - (r.woken || 0) > 2000) { r.woken = Date.now(); r.context.resume().catch(() => {}); }
          analyser.getByteTimeDomainData(samples); r.level = samples.reduce((m, v) => Math.max(m, Math.abs(v - 128)), 0); return r.level; };
        // 9 déc. 2026 (demande) : silence total (Micro.surveille). Mesure fine (nombres à virgule : la mesure des barres, de 0 à 128, ne
        // distingue pas une pièce calme d'un zéro parfait). « null » = on ne peut pas savoir (mesure endormie ou arrêtée) : rien n'est compté.
        const fin = analyser.getFloatTimeDomainData ? new Float32Array(analyser.fftSize) : null;
        r.zero = () => { const t = r.context.currentTime; if (!fin || r.context.state !== 'running' || t === r.tZero) return null; r.tZero = t;
          analyser.getFloatTimeDomainData(fin); let s = 0; for (let k = 0; k < fin.length; k++) s += fin[k] * fin[k]; return Math.sqrt(s / fin.length) < Micro.ZERO; };
      } catch (e) { r.measure = null; r.zero = null; }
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
      // 9 déc. 2026 (analyse Fable T4) : un morceau vide n'est plus ignoré en silence : il ne compte pas comme du son reçu (Micro.surveille).
      if (!e.data || !e.data.size) { r.vides++; return; }
      r.veille = 0; r.vides = 0; r.recu = Date.now(); r.nRecu++;
      // 9 déc. 2026 (demande : « j'ai verrouillé 30 s, il manquait environ 45 s ») : « r.son » = heure jusqu'à laquelle le son est vraiment
      // enregistré. Au rythme normal (un morceau toutes les 3 s), c'est l'heure d'arrivée. Un morceau qui arrive bien en retard (plus de
      // 4,5 s : page gelée par l'écran verrouillé, puis réveillée) ne couvre que 4 s au plus après le son d'avant, et ceux qui le suivent
      // aussitôt (arrivés en rafale au réveil, ou à l'arrêt) n'ajoutent que le temps écoulé depuis lui. L'heure d'arrivée seule serait celle
      // du déverrouillage. Le rythme normal revenu (morceau 2 à 4,5 s après le précédent), l'heure d'arrivée refait foi.
      const ecart = r.recu - (r.arrive || r.parti || r.begun);
      // 9 déc. 2026 (relecture Fable v26, n° 3, mineur) : des morceaux qui arrivent DURABLEMENT à plus de 4,5 s d'écart (rythme lent, pas
      // une page gelée) n'ajoutaient chacun que 4 s : r.son prenait du retard sans limite. Deux retards de suite de 10 s au plus = rythme
      // lent : l'heure d'arrivée refait foi. Le retard possible est ainsi borné à un seul morceau. Un gel (plus de 10 s) reste un gel.
      if (ecart > 4500) { r.lents = ecart <= 10000 ? (r.lents || 0) + 1 : 0; r.gele = r.lents < 2; }
      else if (ecart >= 2000) { r.gele = false; r.lents = 0; }
      r.son = r.gele ? Math.min(r.recu, (r.son || r.parti || r.begun) + Math.min(4000, ecart)) : r.recu;
      r.arrive = r.recu;
      const n = st.n++, live = st.end === null, ms = live ? Micro.elapsed(r) : st.end;
      st.bytes += e.data.size;
      r.queue = r.queue.then(async () => {
        const chunk = { id: interview.id, part, n, data: await e.data.arrayBuffer() };
        // L'écriture a déjà échoué : les morceaux suivants vont droit en mémoire, sans attendre chacun un nouveau délai.
        if (r.full || r.error) { Micro.lost.push({ interview, chunk, ms }); return; }
        r.ecrit = true; r.attente = 0;
        try { await Base.chunk(chunk); } catch (x) { Micro.lost.push({ interview, chunk, ms }); throw x; } finally { r.ecrit = false; }
        interview.parts[part].bytes = (interview.parts[part].bytes || 0) + chunk.data.byteLength;
        if (live) {
          const fin = st.end === null ? ms : Math.min(ms, st.end);   // partie fermée entre-temps (veille, Micro.saute) : sa fin fait foi
          interview.parts[part].ms = fin;
          interview.ms = st.before + fin;
          await Base.run('progress', 'readwrite', s => s.put({ id: interview.id, part, ms: fin }), Base.LIMITE);
        }
        r.saved = Date.now();
      }).catch(e => {
        // Écriture impossible (même après réouverture de la base) : l'enregistrement s'arrête au lieu de continuer dans le vide.
        // Ce qui est déjà écrit est gardé ; les morceaux non écrits attendent en mémoire (Micro.lost).
        if (r.full || r.error) return;
        r.full = !!e && e.name === 'QuotaExceededError'; r.error = !r.full;
        Micro.interrupt(r.full ? `Il n’y a plus assez de place sur ${le_appareil}. Ce qui est déjà enregistré est gardé.` : `Le son ne s’écrit plus dans la mémoire ${DU_APPAREIL}. Ce qui est déjà écrit est gardé. Ne fermez pas l’appli : le son pas encore écrit est gardé en attendant.`);   // 7 déc. 2026 (demande) : sur l’ordinateur, la phrase pensée pour l’iPhone est remplacée (selon, moteur/ecrans.js). 8 déc. 2026 (relecture) : « le MacBook ».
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
    r.before += ms; r.ms = 0; r.since = Date.now(); r.part = part; r.veille = 0;
    r.recorder = next;
    r.st = Micro.bind(r, next, part);
    old.stop();
    try { next.start(3000); } catch (e) { return void Micro.interrupt('L’enregistreur n’a pas pu continuer.'); }
    r.queue = r.queue.then(() => Base.save(interview, Base.LIMITE)).catch(() => {});
  },

  pause() {
    const r = Micro.r;
    if (r.recorder.state === 'recording') { r.recorder.requestData(); r.recorder.pause(); r.ms = Micro.elapsed(r); r.since = null; }
  },
  resume() {
    const r = Micro.r;
    if (r.recorder.state === 'paused') { r.recorder.resume(); r.since = Date.now(); r.veille = r.muet = r.nul = 0; r.vuSon = r.alerteNul = false; r.son = r.arrive = Date.now(); r.gele = false; }   // 9 déc. 2026 : le son reprend ici (Micro.trou)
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
      // B3 (analyse Fable) : jamais d'attente sans fin. Chaque écriture a son délai ; dès que l'une le dépasse, la mémoire est bloquée et
      // les écritures suivantes ne sont pas tentées ici (le son non écrit reste dans Micro.lost ; « Sauvegarder » réessaie et le dit).
      let bloque = false;
      const essai = async f => { if (bloque) return; try { await f(); } catch (e) { if (e && e.name === 'TimeoutError') bloque = true; } };
      await essai(() => Delai(r.queue, 10000));
      await essai(() => Micro.flush());
      // B1 (analyse Fable) : un essai de reprise coupé aussitôt ne laisse pas une partie de moins d'1 s (rien d'utile à transcrire).
      // Relecture Fable (9 déc.), M-1 : jugé sur la vraie durée de la partie (r.ms, posée ci-dessus), pas sur la durée déjà écrite, et
      // jamais si la mémoire est bloquée (des morceaux de cette partie peuvent être encore en route).
      const i = r.interview;
      if (!bloque && r.coupe && r.part === i.parts.length - 1 && i.parts.length > 1 && r.ms < 1000 && !Micro.lost.some(l => l.interview === i && l.chunk.part === r.part)) {
        i.parts.pop(); i.ms = i.parts.reduce((sum, x) => sum + (x.ms || 0), 0);
        r.retire = true;   // 9 déc. 2026 (relecture Fable v26, n° 3) : son retiré, il compte dans le trou (Micro.trou)
        await essai(() => Base.run('chunks', 'readwrite', s => s.delete(IDBKeyRange.bound([i.id, r.part], [i.id, r.part, Infinity])), Base.LIMITE));
      }
      await essai(() => Base.save(r.interview, Base.LIMITE));
      await essai(() => Base.run('progress', 'readwrite', s => s.delete(r.interview.id), Base.LIMITE));
      r.stream.getTracks().forEach(t => t.stop());
      if (r.context) r.context.close().catch(() => {});
      if (Micro.r === r) Alerte.session(Alerte.alarme ? 'playback' : 'auto');   // M-2 : alarme en cours, le signal doit rester audible
      if (Micro.lock) { Micro.lock.release().catch(() => {}); Micro.lock = null; }
      r.shut = true;
    })();
  },
  async interrupt(why) {
    if (!Micro.r || Micro.r.closed) return;
    const r = Micro.r;
    r.coupe = true;
    // 9 déc. 2026 (demande) : « Interrompu à » donne l'heure de la vraie coupure (fin du son reçu, r.son), pas celle du retour : écran
    // verrouillé, la page est gelée et la coupure n'est vue qu'au déverrouillage. En pause, ou sans aucun son reçu, l'heure de maintenant.
    const duSon = r.since !== null && !!r.son;
    r.coupeA = duSon ? r.son : Date.now();
    Micro.onCut(why);   // l'écran d'alerte et le signal sonore partent tout de suite, sans attendre la fin de l'arrêt
    await Micro.close();
    // 9 déc. 2026 (relecture Fable v26, n° 3, mineur) : le dernier morceau arrive pendant la fermeture et fait avancer r.son ; « Interrompu
    // à » est relu ici, pour venir de la même mesure que le trou (Micro.trou, lu lui aussi après la fermeture). Plus d'écart entre les deux.
    if (duSon && r.son > r.coupeA) r.coupeA = r.son;
    Micro.onInterrupt(`Interrompu à ${new Date(r.coupeA).toLocaleTimeString('fr-FR')}. ${why}`, why);
  },
  // 9 déc. 2026 (demande) : durée du trou entre deux enregistrements (en ms), du dernier son vraiment reçu de l'ancien (r.son, lu après sa
  // fermeture : le dernier morceau compte) au vrai démarrage du nouveau (r.parti). « null » si l'une des deux heures manque.
  // 9 déc. 2026 (relecture Fable v26, n° 3) : coupures en rafale. Écran verrouillé 45 s, reprise, nouvelle coupure 1 s après (partie
  // retirée), reprise 3 s plus tard : le trou n'est pas 3 s mais 48 s. Tant qu'une reprise automatique n'a pas tenu 5 s (Micro.TENU) de
  // son, l'heure du premier son perdu (apres.perdu) passe à la suivante ; le son gardé entre-temps (reprise de 1 à 5 s, gardée) est
  // retiré du compte (apres.garde). Le message final donne ainsi le trou total. avant.perdu n'existe que pour une reprise automatique
  // (posé ici, à son démarrage).
  TENU: 5000,
  trou(avant, apres) {
    if (!avant || !apres || !apres.parti) return null;
    const rafale = 'perdu' in avant && !(avant.son - avant.parti >= Micro.TENU);
    const perdu = rafale ? avant.perdu : avant.son || null;
    const garde = rafale ? (avant.garde || 0) + (avant.retire ? 0 : Math.max(0, (avant.son || avant.parti) - avant.parti)) : 0;
    Object.assign(apres, { perdu, garde });
    return perdu ? Math.max(0, apres.parti - perdu - garde) : null;
  },
  // 9 déc. 2026 (demande + analyse Fable T1-T6) : surveillance de l'enregistrement, appelée par l'écran plusieurs fois par seconde.
  // « dt » : temps écoulé depuis l'appel précédent, plafonné à 1 s, pour ne compter que le temps où la page est éveillée (au retour d'un
  // écran verrouillé ou d'un ordinateur en veille, l'attente n'a pas grandi d'un coup : pas de fausse alerte). Rien n'est compté en pause.
  // Pas d'alerte « silence » : un blanc dans la conversation donne quand même des morceaux de son, et la mesure du niveau peut dormir sur l'iPhone.
  // 9 déc. 2026 (demande) : sauf le silence TOTAL. Un vrai micro, même dans une pièce calme, laisse toujours un léger souffle ; un son à
  // zéro parfait (sous -90 dB, Micro.ZERO) pendant 10 s d'affilée veut dire que le micro n'envoie plus rien : écran rouge et signal,
  // mais l'enregistrement continue. Seulement quand la mesure tourne vraiment (Micro.start, r.zero) ; le moindre souffle remet le compte à zéro.
  SANS_SON: 10000, BLOQUE: 8000, MUET: 3000, ZERO: Math.pow(10, -90 / 20),
  surveille(dt) {
    const r = Micro.r;
    if (!r || r.closed || r.recorder.state !== 'recording') return;
    const gel = dt || 0;
    dt = Math.min(Math.max(dt || 0, 0), 1000);
    const track = r.stream.getAudioTracks()[0];
    if (track && track.readyState === 'ended') return void Micro.interrupt('Le micro a été coupé.');
    // Micro déjà muet au départ (ou à la reprise) : l'appareil ne le signale pas une seconde fois, il faut le relire.
    r.muet = track && track.muted ? r.muet + dt : 0;
    if (r.muet >= Micro.MUET) return void Micro.interrupt('Le micro a été coupé.');
    // Écriture qui ne répond pas : la mémoire est bloquée. Le son non écrit reste en mémoire (Micro.lost) tant que l'appli est ouverte.
    if (r.ecrit && (r.attente += dt) >= Micro.BLOQUE) { r.error = true; return void Micro.interrupt(`Le son ne s’écrit plus dans la mémoire ${DU_APPAREIL}. Ne fermez pas l’appli : le son pas encore écrit est gardé en attendant.`); }
    // Silence total (zéro parfait) depuis 10 s : alarme (Micro.onNul), SANS arrêter l'enregistrement (relecture Fable v26 : une fausse
    // alarme ne fait rien perdre). Le son revenu (mesure non nulle), l'alarme s'arrête d'elle-même.
    // Garde-fou : seulement si la mesure a déjà vu un vrai son depuis le démarrage (ou la sortie de pause), et pas depuis une mesure
    // endormie ou un gel de la page (verrouillage) : sinon elle n'est peut-être pas fiable sur cet appareil (iPhone : mesure à zéro alors
    // que le son s'enregistre). « null » (mesure pas encore renouvelée) ne change rien au compte.
    if (gel > 5000 || (r.context && r.context.state !== 'running')) { r.vuSon = false; r.nul = 0; }
    const z = r.zero ? r.zero() : null;
    if (z === false) { r.vuSon = true; r.nul = 0; if (r.alerteNul) { r.alerteNul = false; if (Micro.onNul) Micro.onNul(false); } }
    else if (z && r.vuSon) r.nul += dt;
    if (r.nul >= Micro.SANS_SON && !r.alerteNul) { r.alerteNul = true; if (Micro.onNul) Micro.onNul(true); }
    // Plus aucun morceau de son depuis 10 s (depuis le démarrage, la sortie de pause, le changement de partie ou le dernier morceau).
    if ((r.veille += dt) >= Micro.SANS_SON) Micro.interrupt(r.vides ? 'L’enregistreur ne livre plus que du vide.' : 'L’enregistreur ne livre plus de son.');
  },
  // 9 déc. 2026 (analyse Fable M1) : l'appareil s'est mis en veille et aucun son n'est arrivé pendant « ms » : ce temps ne compte pas dans
  // la durée, et la suite part dans une nouvelle partie (les heures de la transcription restent justes après le trou).
  saute(ms) {
    const r = Micro.r;
    if (!r || r.closed || r.since === null || r.recorder.state !== 'recording') return;
    r.since = Math.min(r.since + ms, Date.now());
    Micro.rotate();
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
// 9 déc. 2026 (demande) : sur l'iPhone en mode silencieux, le son d'une page web est coupé par défaut (WebKit, bug 237322 : la page est
// en « ambient »). Depuis iOS 17, `navigator.audioSession.type` permet de dire à Safari quel genre de son joue la page : « play-and-record »
// pendant l'enregistrement (documentation MDN : « quand le micro est utilisé ») et « playback » pour l'essai du signal, hors enregistrement
// (bug 237322, ingénieur WebKit : avec « playback », le son n'est plus coupé). Ailleurs (Chrome), cette fonction n'existe pas : rien ne change.
const Alerte = {
  c: null, last: 0, alarme: false,   // alarme : posé par l'écran (Alarme, moteur/ecrans.js) tant que le signal d'une coupure est en cours
  session(type) { try { if (navigator.audioSession && navigator.audioSession.type !== type) navigator.audioSession.type = type; } catch (e) { /* refusé : le son reste comme avant */ } },
  ready() { try { Alerte.c = Alerte.c || new AudioContext(); Alerte.c.resume().catch(() => {}); } catch (e) { Alerte.c = null; } },
  // Bouton « Émettre un bip sonore de test » (écran « Prêt pour l’enregistrement », sous le bouton Démarrer) : le même signal, tout de suite.
  // 9 déc. 2026 (demande) : nouveau libellé (avant : « Tester le signal sonore »), sans phrase d'explication, placé sous la rangée des boutons.
  // Relecture Fable (9 déc.), M-2 : « ouvre » = un démarrage du micro est en cours ; ni lui ni un micro déjà ouvert (« play-and-record »)
  // ne voient leur session changée par l'essai.
  essai(ouvre) {
    const s = navigator.audioSession && navigator.audioSession.type;
    if (!(Micro.r && !Micro.r.closed) && !ouvre && s !== 'play-and-record') { Alerte.session('playback'); setTimeout(() => { if (navigator.audioSession && navigator.audioSession.type === 'playback' && !Alerte.alarme) Alerte.session('auto'); }, 2500); }
    Alerte.ready(); Alerte.last = 0; Alerte.ring();
  },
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
// 9 déc. 2026 (relecture Fable v26, n° 5) : glisser la barre d'une partie à l'autre lançait plusieurs chargements à la fois ; le dernier
// écrasait l'attente des autres, qui finissaient 10 s plus tard sur « la mémoire de l'appli ne répond pas » (et coupaient le son chargé).
// Désormais un seul chargement compte : le plus récent (`tour`). Un chargement dépassé rend null, sans message ; une demande de la même
// partie pendant son chargement attend ce chargement-là (`encours`) ; stop() abandonne aussi un chargement en cours.
const Lecteur = {
  el: null, audio: null, key: '', url: '', onChange: () => {}, onEnd: () => {},
  tour: 0, encours: null, attente: null,
  abandonne() { Lecteur.tour++; Lecteur.encours = null; if (Lecteur.attente) { const ok = Lecteur.attente; Lecteur.attente = null; ok(); } },
  vide() {
    if (Lecteur.audio) Lecteur.audio.pause();
    if (Lecteur.url) URL.revokeObjectURL(Lecteur.url);
    Lecteur.audio = null; Lecteur.key = ''; Lecteur.url = '';
  },
  stop() { Lecteur.abandonne(); Lecteur.vide(); },
  load(interview, part) {
    const key = interview.id + '/' + part;
    if (Lecteur.encours && Lecteur.encours.key === key) return Lecteur.encours.p;
    if (Lecteur.key === key) { if (Lecteur.encours) Lecteur.abandonne(); return Promise.resolve(Lecteur.audio); }
    Lecteur.abandonne();
    const tour = Lecteur.tour, vieux = () => tour !== Lecteur.tour;
    const attends = (p, ms) => Delai(new Promise((ok, ko) => { Lecteur.attente = ok; Promise.resolve(p).then(ok, ko); }), ms);
    const p = (async () => {
      const blob = await attends(Base.audio(interview, part), 10000).catch(e => { if (vieux()) return null; throw e; });
      if (vieux() || !blob) return null;
      Lecteur.vide();
      Lecteur.url = URL.createObjectURL(blob);
      const a = Lecteur.audio = Lecteur.el = Lecteur.el || new Audio();
      a.ontimeupdate = a.onplay = a.onpause = a.onended = null;
      a.src = Lecteur.url;
      Lecteur.key = key;
      await attends(new Promise(ok => { a.onloadedmetadata = a.onerror = ok; }), 10000).catch(e => { if (vieux()) return; Lecteur.vide(); throw e; });
      if (vieux()) return null;
      // Les fichiers enregistrés par le navigateur n'annoncent pas leur durée : un saut au bout la fait calculer.
      if (a.duration === Infinity) await attends(new Promise(ok => {
        const done = () => { if (vieux()) return ok(); a.ontimeupdate = null; a.currentTime = 0; ok(); };
        a.ontimeupdate = done; setTimeout(done, 1500); a.currentTime = 1e7;
      }), 10000).catch(() => {});
      if (vieux()) return null;
      a.ontimeupdate = a.onplay = a.onpause = () => Lecteur.onChange();
      a.onended = () => { if (Lecteur.key === key && a.currentTime > 0) Lecteur.onEnd(interview, part); };
      return a;
    })();
    Lecteur.encours = { key, p };
    p.then(() => { if (Lecteur.encours && Lecteur.encours.p === p) { Lecteur.encours = null; Lecteur.attente = null; } }, () => { if (Lecteur.encours && Lecteur.encours.p === p) { Lecteur.encours = null; Lecteur.attente = null; } });
    return p;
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
  // 12 déc. 2026 (demande) : dans le résumé, « l'Interlocuteur 2 » devient le vrai nom dès qu'il est indiqué (sinon rien ne change).
  nommer(t, names) { if (typeof t !== 'string' || !Array.isArray(names)) return t;
    return t.replace(/\b([lL]['’]\s?)?Interlocut(?:eur|rice) (\d{1,2})\b/g, (m, art, k) => { const n = String(names[k - 1] || '').trim();
      return n && !/^Interlocut(?:eur|rice) \d+$/.test(n) ? n : m; }); },
  xml: v => String(v).replace(/[&<>"]/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[m])).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, ''),   // audit cycles M9 : U+FFFE et U+FFFF sont interdits en XML (Word illisible)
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
  // 10 déc. 2026 (demande) : un Word mis en page comme une interview de presse. Titre, puis l'en-tête en gris (lieu, date, durée,
  // avertissement éventuel), puis les questions en gras et les réponses en texte normal, sans heures. Le journaliste et les paragraphes :
  // voir la relecture Fable ci-dessous. Plusieurs personnes répondent : leur nom en gras en tête de chaque réponse.
  // Un chapitre nommé par la personne devient un intertitre ; « Chapitre 3 » ou « Suite » (noms donnés par l'appli) n'en font pas.
  // 10 déc. 2026 (relecture Fable) : le journaliste est la voix qui a le PLUS de prises de parole finissant par « ? » (une prise de
  // parole = les morceaux qui se suivent d'une même voix), au moins 2, et au moins un tiers de ses prises de parole ; à égalité, personne.
  // Ainsi un « Pourquoi pas ? » de l'interviewé ou un « Ah bon ? » d'un tiers ne retourne pas le document. Personne : aucun gras.
  // Une prise de parole longue est coupée en paragraphes (~700 signes) et à chaque nouvelle partie d'enregistrement ; les textes vides
  // sont ignorés ; la traduction suit le paragraphe, « […] » à la place d'un morceau non traduit.
  // 10 déc. 2026 (demande) : 2e argument = le journaliste choisi par la personne (rec.journaliste) : un numéro de voix ≥ 0 = cette voix ;
  // -1 = personne ; absent = la voix devinée ci-dessous. Toutes les réponses portent le nom (nommer est toujours vrai).
  // 11 déc. 2026 (demande : « pourquoi y a des tirets partout ? ») : le service de transcription (Whisper, via Groq) écrit souvent un tiret
  // de dialogue « — » devant chaque réplique, au début d'un morceau ou au milieu (« Bonsoir. — Bonsoir. »). Pour l'écran et le Word
  // seulement (le texte gardé ne change pas) : le tiret est retiré et chaque réplique ainsi marquée devient un morceau à part (tiret: true),
  // qui ouvre un nouveau paragraphe même si la séparation des voix l'a laissé à la même voix. Un tiret d'incise (« il a dit — et c'est vrai — que »)
  // reste : seul compte un tiret en tête du morceau, ou juste après une fin de phrase (. ! ? … ou guillemet fermant).
  repliques(segs) {
    const out = [];
    for (const g of segs) {
      if (!g || typeof g.x !== 'string') { out.push(g); continue; }
      const tete = /^\s*(?:[—–]|-(?=\s))\s*/u.test(g.x);
      const bouts = g.x.replace(/^\s*(?:[—–]|-(?=\s))\s*/u, '').split(/(?<=[.!?…»"”])\s+(?:[—–]|-(?=\s))\s*/u).map(x => x.trim()).filter(Boolean);
      if (!bouts.length) { out.push({ ...g, x: '' }); continue; }
      bouts.forEach((x, k) => out.push({ ...g, x, fr: k ? '' : g.fr, tiret: k > 0 || tete }));
    }
    return out;
  },
  // 11 déc. 2026, soir (demande : « autant mettre les citations fortes en rouge ou soulignées dans la transcription ») : où se trouvent les
  // citations (rec.ai.citations, déjà vérifiées mot pour mot par Resume.verifie) dans une suite de morceaux de texte affichés. Comparaison
  // sans majuscules, apostrophes ’/' et guillemets égalisés, espaces réunis, tirets de dialogue (— – ou « - » isolé) comptés comme espaces ;
  // les morceaux se suivent (séparés par un espace), donc une citation coupée entre deux répliques est retrouvée sur les deux.
  // Rendu : pour chaque morceau, la liste des [début, fin] à souligner. Une citation introuvable n'est pas soulignée.
  citationsDe(ai) { const t = ai && ai.citations && typeof ai.citations.text === 'string' ? ai.citations.text : '';
    return t.split('\n').map(l => l.trim()).filter(Boolean).map(l => { const m = l.match(/^«\s*(.*?)\s*»(?:\s*—\s*.*)?$/); return m ? m[1] : l; }); },
  souligne(morceaux, cits) {
    const flux = [], ou = [];   // le texte comparable, et pour chaque caractère : [morceau, position]
    const pousse = (c, k, i) => { if (c === ' ') { if (!flux.length || flux[flux.length - 1] === ' ') return; } flux.push(c); ou.push([k, i]); };
    const comparable = (x, k) => { x = String(x || ''); for (let i = 0; i < x.length; i++) { let c = x[i]; const l = c.toLowerCase();
      if (l.length === 1) c = l;
      if (/[’‘`ʼ]/.test(c)) c = '\''; else if (/[«»“”"—–\s  ]/.test(c) || (c === '-' && (!flux.length || flux[flux.length - 1] === ' ') && /^\s/.test(x[i + 1] || ' '))) c = ' ';
      pousse(c, k, i); } };
    morceaux.forEach((x, k) => { comparable(x, k); pousse(' ', k, -1); });
    const texte = flux.join(''), res = morceaux.map(() => []);
    for (const cit of cits || []) {
      const garde = flux.length; comparable(cit, -1); let n = flux.splice(garde).join('').replace(/^[\s.,;:!?…-]+|[\s,;:…-]+$/g, ''); ou.splice(garde);
      if (n.length < 8) continue; const a = texte.indexOf(n); if (a < 0) continue;
      for (let i = a; i < a + n.length; i++) { const [k, p] = ou[i]; if (p < 0) continue; const r = res[k], d = r[r.length - 1];
        if (d && d[1] >= p) d[1] = Math.max(d[1], p + 1); else r.push([p, p + 1]); }
    }
    // Pas d'espace souligné en bord de passage ; passages qui se chevauchent réunis.
    return res.map((r, k) => { const x = String(morceaux[k] || ''); return r.map(([d, f]) => { while (d < f && /\s/.test(x[d])) d++; while (f > d && /\s/.test(x[f - 1])) f--; return [d, f]; }).filter(([d, f]) => f > d)
      .sort((u, v) => u[0] - v[0]).reduce((o, z) => { const d = o[o.length - 1]; if (d && z[0] <= d[1]) d[1] = Math.max(d[1], z[1]); else o.push(z); return o; }, []); });
  },
  // Découpe un texte selon ces passages : [[texte, souligné ?], …].
  decoupe(x, r) { const out = []; let i = 0; for (const [d, f] of r || []) { if (d > i) out.push([x.slice(i, d), false]); out.push([x.slice(d, f), true]); i = f; } if (i < x.length || !out.length) out.push([x.slice(i), false]); return out; },
  presse(segs, journaliste) {
    segs = Fichiers.repliques(segs.filter(g => g && typeof g.x === 'string' && g.x.trim())).filter(g => g.x).map(g => ({ ...g, x: g.x.trim(), fr: typeof g.fr === 'string' ? g.fr.trim() : g.fr }));
    const tours = new Map(), asks = new Map(), q = x => /\?[\s»"”')!?.…]*$/.test(x);   // « ? », « ?! », « ?… »
    for (let i = 0; i < segs.length;) {   // une prise de parole à la fois
      const s0 = segs[i].s; let pose = false;
      for (; i < segs.length && segs[i].s === s0; i++) pose = q(segs[i].x);   // le DERNIER morceau finit par « ? »
      tours.set(s0, (tours.get(s0) || 0) + 1); if (pose) asks.set(s0, (asks.get(s0) || 0) + 1);
    }
    // Relecture Fable (10 déc., 2e) : d'abord la voix qui a le plus de « ? » (égalité : personne), PUIS les seuils ; sinon un tiers qui
    // dit deux fois « Ah bon ? » passerait devant un journaliste aux longues prises de parole.
    const rang = [...asks.keys()].sort((a, b) => asks.get(b) - asks.get(a)), top = rang[0];
    const ask = Number.isInteger(journaliste) ? (journaliste >= 0 ? journaliste : null) : rang.length > 0 && tours.size > 1 && (rang.length < 2 || asks.get(top) > asks.get(rang[1])) && asks.get(top) >= 2 && asks.get(top) * 3 >= tours.get(top) ? top : null;   // la voix 0 n’est pas journaliste par défaut
    const generique = /^(Chapitre \d+|Suite)$/;
    const blocs = [];
    for (const g of segs) {
      const titre = g.ch ? String(g.ch).split(' · ').filter(t => t.trim() && !generique.test(t.trim())).join(' · ') : '';
      const last = blocs[blocs.length - 1];
      if (titre) blocs.push({ titre });
      const suite = !titre && last && !last.titre && last.s === g.s;
      if (suite && !g.tiret && last.part === (g.part || 0) && last.x.join(' ').length < 700) { last.x.push(g.x); last.fr.push(g.fr || ''); continue; }
      blocs.push({ s: g.s, q: g.s === ask, part: g.part || 0, suite, tiret: !!g.tiret, x: [g.x], fr: [g.fr || ''] });
    }
    const repondent = new Set(segs.filter(g => g.s !== ask).map(g => g.s)).size;
    return { blocs, nommer: true, plusieurs: repondent > 1 };
  },
  // 10 déc. 2026 (demande) : 5e argument = la date, en haut à droite ; le titre et l'en-tête sont centrés.
  // 10 déc. 2026 (demande, écran validé maquettes/affichage-presse-4.html) : 6e argument = rec.journaliste (voir presse) ; chaque nouveau
  // bloc de réponse commençait par le nom en gras ; depuis la demande du 10 déc. (v28), plus aucun nom : voir ci-dessous.
  // 10 déc. 2026 (demande, maquettes/options-resumer.html) : 7e argument facultatif = rec.ai ; s'il a un résumé (moteur/resume.js), il vient
  // en italique sous le titre, puis un trait, puis l'interview. 11 déc. 2026, soir (demande) : plus de bloc « Citations fortes » ; les citations
  // sont soulignées en rouge dans l'interview (Fichiers.souligne).
  docx(title, intro, segs, names, date = '', journaliste, ai) {
    const font = '<w:rFonts w:ascii="Georgia" w:hAnsi="Georgia" w:cs="Georgia"/>';
    const run = (text, style = '') => `<w:r><w:rPr>${font}${style}</w:rPr><w:t xml:space="preserve">${Fichiers.xml(text)}</w:t></w:r>`;
    const p = (avant, apres, ...runs) => `<w:p><w:pPr><w:spacing w:before="${avant}" w:after="${apres}" w:line="300" w:lineRule="auto"/></w:pPr>${runs.join('')}</w:p>`;
    const pa = (jc, avant, apres, ...runs) => p(avant, apres, ...runs).replace('<w:pPr>', `<w:pPr><w:jc w:val="${jc}"/>`).replace(/<w:jc w:val="(\w+)"\/>(<w:spacing[^>]*\/>)/, '$2<w:jc w:val="$1"/>');
    const { blocs } = Fichiers.presse(segs, journaliste);
    // 11 déc. 2026 (décision de l'utilisateur) : avec 3 personnes ou plus, « Nom : » devant chaque prise de parole d'un invité, comme à l'écran ;
    // avec 2 personnes, aucun nom. Le journaliste n'est jamais nommé (il reste en gras).
    const nVoix = new Set(blocs.filter(b => !b.titre).map(b => b.s)).size, nomDe = s => ((names && names[s]) || '').trim() || `Interlocuteur ${s + 1}`;
    const texteDe = (b, n) => { const av = blocs.slice(0, n).reverse().find(x => !x.titre), x = b.x.join(' ');
      return (!av || av.s !== b.s || b.tiret) && typeof majuscule === 'function' ? majuscule(x) : x; };
    const textes = blocs.map((b, n) => b.titre ? '' : texteDe(b, n)), sous = Fichiers.souligne(textes, Fichiers.citationsDe(ai));
    const runs = (n, style) => Fichiers.decoupe(textes[n], sous[n]).map(([t, u]) => run(t, style + (u ? '<w:u w:val="single" w:color="B0432B"/>' : ''))).join('');
    const body = [...(date ? [pa('right', 0, 240, run(date, '<w:color w:val="777777"/><w:sz w:val="20"/>'))] : []), pa('center', 0, 120, run(title, '<w:b/><w:sz w:val="40"/>')),
      ...intro.split('\n').filter(l => l.trim()).map(l => pa('center', 0, 60, run(l, '<w:color w:val="777777"/><w:sz w:val="20"/>'))),
      ...Fichiers.resumeWord(ai, run, p, names),
      ...blocs.map((b, n) => { if (b.titre) return p(360, 120, run(b.titre, '<w:b/><w:sz w:val="26"/>'));
        // 10 déc. 2026 (demande) : plus de nom devant les réponses (il ne se voit qu'à l'écran, en mode Modifier, pour vérifier). Une majuscule
        // à chaque prise de parole (premier bloc, ou voix différente du bloc d'avant, chapitre ou non) ; une ligne vide (paragraphe vide)
        // quand une AUTRE voix prend la parole à la suite d'une réponse, sans question ni chapitre entre les deux (sans journaliste : à
        // chaque changement de voix).
        const av = blocs.slice(0, n).reverse().find(x => !x.titre), colle = blocs[n - 1] && !blocs[n - 1].titre;
        const vide = colle && !b.q && !av.q && av.s !== b.s;
        return (vide ? p(0, 160) : '') + p(b.q && !b.suite ? 280 : 0, 160,
          ...(nVoix >= 3 && !b.q && !b.suite ? [run(nomDe(b.s) + ' : ', '<w:smallCaps/><w:color w:val="B0432B"/><w:sz w:val="22"/>')] : []),
          runs(n, (b.q ? '<w:b/>' : '') + '<w:sz w:val="22"/>'),
          b.fr.some(Boolean) ? '<w:r><w:br/></w:r>' + run('Traduction : ' + b.fr.map(t => t || '[…]').join(' '), '<w:i/><w:color w:val="555555"/><w:sz w:val="22"/>') : ''); })].join('');
    const head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
    return new Blob(Fichiers.zip([
      ['[Content_Types].xml', `${head}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>`],
      ['_rels/.rels', `${head}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`],
      ['word/document.xml', `${head}<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${body}</w:body></w:document>`]
    ]), { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
  },
  // Le résumé (rec.ai, moteur/resume.js) en tête du Word : un titre « Résumé », les titres de section en gras, les paragraphes
  // (11 déc. 2026, soir : plus les citations fortes, soulignées dans l'interview), puis, sur une nouvelle page, le titre « Transcription »
  // avant l'interview (demande du 10 déc. 2026). Rien sans résumé.
  resumeWord(ai, run, p, names) { const nm = t => Fichiers.nommer(String(t), names);
    const r = ai && ai.resume && typeof ai.resume.text === 'string' && ai.resume.text.trim(); if (!r) return [];
    // Sections gardées, sinon relues dans le texte simple (« ## Titre » puis paragraphes ; ancien format = un seul paragraphe).
    const secs0 = typeof Resume === 'object' && Resume.sansAV && Array.isArray(ai.resume.sections) && ai.resume.sections.length ? Resume.sansAV(ai.resume.sections) : Array.isArray(ai.resume.sections) && ai.resume.sections.length ? ai.resume.sections : typeof Resume === 'object' && Resume.sections ? Resume.sections(ai.resume) : [{ titre: '', paragraphes: [r] }];
    // Audit cycles M11 (11 déc. 2026) : un résumé mal formé (fichier importé, ancien format) ne bloque plus le Word : sections et paragraphes
    // sont relus prudemment (un paragraphe seul devient une liste ; le reste est ignoré).
    const secs = (Array.isArray(secs0) ? secs0 : []).filter(x => x && typeof x === 'object').map(x => ({ titre: typeof x.titre === 'string' ? x.titre : '', paragraphes: [].concat(x.paragraphes == null ? [] : x.paragraphes).filter(t => typeof t === 'string' || typeof t === 'number') }));
    return [p(240, 120, run('Résumé', '<w:b/><w:sz w:val="30"/>')),
      ...secs.flatMap(x => [...(x.titre ? [p(200, 80, run(nm(x.titre), '<w:b/><w:sz w:val="24"/>'))] : []), ...(x.paragraphes || []).map(t => p(0, 120, run(nm(t),'<w:sz w:val="22"/>')))]),
      // 11 déc. 2026, soir (demande) : la transcription commence sur une nouvelle page, sous un titre « Transcription » du même style que « Résumé ».
      p(0, 120, run('Transcription', '<w:b/><w:sz w:val="30"/>')).replace('<w:pPr>', '<w:pPr><w:pageBreakBefore/>')];
  },
  download(blob, name) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  }
};
