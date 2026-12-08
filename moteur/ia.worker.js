// Calculs d'intelligence artificielle, faits sur l'appareil, à l'écart de l'écran.
// Le son et le texte ne sont envoyés nulle part ; seuls l'outil et les modèles sont téléchargés.
const OUTIL = 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.7.2/dist/transformers.min.js';
const say = step => postMessage({ step });

const loaded = {};
async function load(task, name, dtype) {
  // « #gpu » à la fin du nom : essai de calcul sur le processeur graphique (WebGPU), qui ménage la mémoire de la page.
  const gpu = name.endsWith('#gpu'), model = name.replace('#gpu', '');
  if (gpu) dtype = { encoder_model: 'fp32', decoder_model_merged: 'q4' };
  if (loaded.name === name) return loaded;
  // Un seul modèle à la fois en mémoire.
  if (loaded.pipe) await loaded.pipe.dispose();
  loaded.name = loaded.model = loaded.pipe = null;
  say('Chargement de l’outil…');
  const lib = await import(OUTIL);
  // Un seul fil de calcul : sur iPhone, plusieurs fils font grossir la mémoire jusqu'à l'arrêt de la page.
  try { lib.env.backends.onnx.wasm.numThreads = 1; } catch (e) { /* réglage absent : valeur par défaut */ }
  // 7 déc. 2026 (demande) : « X Mo sur Y Mo » pendant le téléchargement. Chaque fichier ne donne sa taille qu'au moment où il commence :
  // pour les modèles connus, le total est donné d'avance (tailles lues sur Hugging Face le 7 déc. 2026, version allégée « q8 »).
  const seen = {}, total = {}, MO = { 'Xenova/whisper-small': 252 };
  const sum = o => Math.round(Object.values(o).reduce((a, b) => a + b, 0) / 1e6);
  const pipe = await lib.pipeline(task, model, {
    device: gpu ? 'webgpu' : 'wasm', dtype,
    progress_callback: p => {
      if (p.status !== 'progress') return;
      seen[p.file] = p.loaded; if (p.total) total[p.file] = p.total;
      const done = sum(seen), all = Math.max(gpu ? 0 : MO[model] || 0, sum(total));
      say(`Chargement du modèle : ${done} Mo${all > done ? ` sur ${MO[model] && !gpu ? 'environ ' : ''}${all} Mo` : ''}`);
    }
  });
  return Object.assign(loaded, { name, model, lib, pipe });
}

// Coupe le son en blocs d'environ 30 secondes (la fenêtre de travail de Whisper), au moment le plus calme des
// 5 dernières secondes : chaque bloc terminé est aussitôt sauvegardé.
function blocks(samples, rate = 16000) {
  const out = [], size = 30 * rate, window = rate / 5;
  let from = 0;
  while (samples.length - from > size + 5 * rate) {
    let best = from + size, low = Infinity;
    for (let at = from + size - 5 * rate; at < from + size; at += window) {
      let energy = 0;
      for (let i = at; i < at + window; i++) energy += samples[i] * samples[i];
      if (energy < low) { low = energy; best = at + window / 2; }
    }
    out.push([from, Math.floor(best)]);
    from = Math.floor(best);
  }
  out.push([from, samples.length]);
  return out;
}

const jobs = {
  // Le son n'est jamais chargé en entier : chaque partie est demandée à la page, transcrite, puis libérée.
  async transcribe({ count, first = 0, model, language, skip = 0 }) {
    const { pipe } = await load('automatic-speech-recognition', model,
      model.includes('large') ? { encoder_model: 'q4', decoder_model_merged: 'q4' } : 'q8');
    postMessage({ computing: true });
    for (let part = first; part < count; part++) {
      say(`Lecture du son${count > 1 ? ` : partie ${part + 1} sur ${count}` : ''}`);
      let samples = await new Promise(ok => { waiting = ok; postMessage({ need: part }); });
      if (samples) {
        const todo = blocks(samples);
        for (const [k, [a, b]] of todo.entries()) {
          if (part === first && k < skip) continue; // déjà fait lors d'un calcul précédent
          if (count === 1) postMessage({ block: k + 1, total: todo.length });
          say(`Transcription : ${count > 1 ? `partie ${part + 1} sur ${count}, ` : ''}bloc ${k + 1} sur ${todo.length}`);
          const out = await pipe(samples.subarray(a, b), { language, task: 'transcribe', return_timestamps: true, chunk_length_s: 30, stride_length_s: 5 });
          const found = (out.chunks && out.chunks.length ? out.chunks : [{ timestamp: [0], text: out.text }])
            .filter(c => c.text.trim()).map(c => ({ part, start: a / 16000 + (c.timestamp[0] || 0), text: c.text.trim() }));
          postMessage({ segments: found, part });
        }
      }
      samples = null;
      postMessage({ partDone: part });
    }
  },
  async translate({ texts }) {
    const { pipe } = await load('translation', 'Xenova/opus-mt-en-fr', 'q8');
    for (const [k, text] of texts.entries()) {
      say(`Traduction : passage ${k + 1} sur ${texts.length}`);
      // Phrase par phrase : le modèle de traduction oublie la fin des textes trop longs.
      const out = [];
      for (const sentence of text.match(/[^.!?]+[.!?]*/g) || [text]) out.push((await pipe(sentence.trim(), { max_new_tokens: 256 }))[0].translation_text);
      postMessage({ translation: { k, text: out.join(' ') } });
    }
  },
  async ask({ model, prompts }) {
    const { lib, pipe } = await load('text-generation', model, 'q8');
    for (const [k, p] of prompts.entries()) {
      say(prompts.length > 1 ? `Analyse : partie ${k + 1} sur ${prompts.length}` : 'Le modèle rédige…');
      const streamer = new lib.TextStreamer(pipe.tokenizer, { skip_prompt: true, skip_special_tokens: true, callback_function: piece => postMessage({ piece }) });
      await pipe([{ role: 'system', content: 'Tu aides un journaliste. Réponds en français, brièvement, uniquement à partir de la transcription fournie. N’invente rien.' },
        { role: 'user', content: p }], { max_new_tokens: 350, do_sample: false, repetition_penalty: 1.15, streamer });
      if (k < prompts.length - 1) postMessage({ piece: '\n\n' });
    }
  }
};

let waiting = null;
onmessage = async ({ data }) => {
  if (data.type === 'part') { const ok = waiting; waiting = null; return void (ok && ok(data.samples || null)); }
  try { await jobs[data.type](data); postMessage({ done: true }); }
  catch (e) { postMessage({ error: String((e && e.message) || e) }); }
};
