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

// 9 déc. 2026 (demande : « trouve-moi une solution ») : essayé pour de vrai avant d'être mis ici (Node, transformers.js 3.7.2,
// whisper-small q8, 1 fil) : 23 langues justes sur 23 (français, allemand, anglais, italien, espagnol, russe ; lecture, livres audio,
// téléphone 8 kHz) ; 7 à 10 s de calcul, une seule fois par transcription.
// Reconnaissance de la langue, comme le fait Whisper d'origine : on écoute les 30 premières secondes, on demande
// au modèle « quel est le premier mot ? » (juste après <|startoftranscript|>), et on regarde quelle étiquette de
// langue (<|fr|>, <|de|>…) il juge la plus probable. Un seul pas de calcul : environ le prix d'un bloc très court.
// (transformers.js 3.7.2 ne le fait pas lui-même : sans langue, il impose l'anglais.)
const LANGUES_WHISPER = Object.fromEntries(('en:english,zh:chinese,de:german,es:spanish,ru:russian,ko:korean,fr:french,ja:japanese,pt:portuguese,tr:turkish,pl:polish,ca:catalan,nl:dutch,ar:arabic,sv:swedish,it:italian,id:indonesian,hi:hindi,fi:finnish,vi:vietnamese,he:hebrew,uk:ukrainian,el:greek,ms:malay,cs:czech,ro:romanian,da:danish,hu:hungarian,ta:tamil,no:norwegian,th:thai,ur:urdu,hr:croatian,bg:bulgarian,lt:lithuanian,la:latin,mi:maori,ml:malayalam,cy:welsh,sk:slovak,te:telugu,fa:persian,lv:latvian,bn:bengali,sr:serbian,az:azerbaijani,sl:slovenian,kn:kannada,et:estonian,mk:macedonian,br:breton,eu:basque,is:icelandic,hy:armenian,ne:nepali,mn:mongolian,bs:bosnian,kk:kazakh,sq:albanian,sw:swahili,gl:galician,mr:marathi,pa:punjabi,si:sinhala,km:khmer,sn:shona,yo:yoruba,so:somali,af:afrikaans,oc:occitan,ka:georgian,be:belarusian,tg:tajik,sd:sindhi,gu:gujarati,am:amharic,yi:yiddish,lo:lao,uz:uzbek,fo:faroese,ht:haitian creole,ps:pashto,tk:turkmen,nn:nynorsk,mt:maltese,sa:sanskrit,lb:luxembourgish,my:myanmar,bo:tibetan,tl:tagalog,mg:malagasy,as:assamese,tt:tatar,haw:hawaiian,ln:lingala,ha:hausa,ba:bashkir,jw:javanese,su:sundanese')
  .split(',').map(p => p.split(':')));

async function detecterLangue(pipe, lib, samples) {
  const extrait = samples.subarray(0, Math.min(samples.length, 30 * 16000));   // 30 s au plus, son 16 kHz mono
  const { input_features } = await pipe.processor(extrait);
  const config = pipe.model.generation_config;                                  // lang_to_id : { '<|fr|>': 50265, … }
  const debut = new lib.Tensor('int64', BigInt64Array.from([BigInt(config.decoder_start_token_id)]), [1, 1]);
  const sortie = await pipe.model({ input_features, decoder_input_ids: debut }); // encodeur + un seul pas du décodeur
  try {
    const n = sortie.logits.dims.at(-1), notes = sortie.logits.data, base = notes.length - n;
    const langues = Object.entries(config.lang_to_id).map(([jeton, id]) => [jeton.slice(2, -2), Number(notes[base + id])]);
    const haut = Math.max(...langues.map(l => l[1]));
    let somme = 0;
    for (const l of langues) { l[1] = Math.exp(l[1] - haut); somme += l[1]; }   // probabilités, entre langues seulement
    langues.sort((a, b) => b[1] - a[1]);
    const [code, poids] = langues[0];
    return { code, nom: LANGUES_WHISPER[code] || code, proba: poids / somme };
  } finally {
    // Libère la mémoire (sur WebGPU, certains résultats restent sur la carte graphique).
    for (const t of Object.values(sortie)) if (t && t.dispose) t.dispose();
    if (input_features.dispose) input_features.dispose();
  }
}

const jobs = {
  // Le son n'est jamais chargé en entier : chaque partie est demandée à la page, transcrite, puis libérée.
  async transcribe({ count, first = 0, model, language, skip = 0 }) {
    const { lib, pipe } = await load('automatic-speech-recognition', model,
      model.includes('large') ? { encoder_model: 'q4', decoder_model_merged: 'q4' } : 'q8');
    postMessage({ computing: true });
    // Langue donnée par la page mais inconnue de Whisper : on la fait reconnaître plutôt que de laisser la bibliothèque imposer l'anglais.
    if (language && !LANGUES_WHISPER[language] && !Object.values(LANGUES_WHISPER).includes(language)) language = null;
    for (let part = first; part < count; part++) {
      say(`Lecture du son${count > 1 ? ` : partie ${part + 1} sur ${count}` : ''}`);
      let samples = await new Promise(ok => { waiting = ok; postMessage({ need: part }); });
      if (samples) {
        const todo = blocks(samples);
        if (!language) {
          say('Reconnaissance de la langue…');
          // Début du 1er bloc encore à faire (en cas de reprise, pas le début déjà transcrit).
          const debut = part === first && skip < todo.length ? todo[skip][0] : 0;
          // Relecture Fable (9 déc. 2026) : une erreur ou un extrait de moins de 2 s ne bloque pas tout : on demande la langue.
          let l;
          try { l = samples.length - debut < 2 * 16000 ? { proba: 0 } : await detecterLangue(pipe, lib, samples.subarray(debut)); } catch (e) { l = { proba: 0 }; }
          // 9 déc. 2026 (demande) : réponse trop hésitante (son court, bruit, silence) : on ne devine pas, la page demande la langue
          // à la personne, puis relance avec cette langue.
          if (l.proba < 0.5) { postMessage({ hesite: true, proba: Math.round(l.proba * 100) / 100, nom: l.nom }); return; }
          language = l.code;
          postMessage({ langue: l.nom, proba: Math.round(l.proba * 100) / 100 });
        }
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
  async translate({ texts, model = 'Xenova/opus-mt-en-fr' }) {   // 8 déc. 2026, soir : anglais ou allemand (opus-mt-de-fr)
    const { pipe } = await load('translation', model, 'q8');
    for (const [k, text] of texts.entries()) {
      say(`Traduction : passage ${k + 1} sur ${texts.length}`);
      // Phrase par phrase : le modèle de traduction oublie la fin des textes trop longs.
      const out = [];
      for (const sentence of text.match(/[^.!?]+[.!?]*/g) || [text]) out.push((await pipe(sentence.trim(), { max_new_tokens: 256 }))[0].translation_text);
      postMessage({ translation: { k, text: out.join(' ') } });
    }
  }
  // 9 déc. 2026 (demande) : plus de tâche « ask » (petit modèle de langage de l'écran « Analyse », supprimé : moteur/ecrans.js).
  ,
  // 10 déc. 2026 (demande) : « Résumer » sur cet appareil (moteur/resume.js). Même génération de texte que l'ancienne tâche « ask »
  // (Qwen 2.5 Instruct, q8) ; une réponse par demande (morceaux d'un texte long, puis synthèse).
  async resume({ model, system, prompts }) {
    const { lib, pipe } = await load('text-generation', model, 'q8');
    for (const [k, p] of prompts.entries()) {
      say(prompts.length > 1 ? `Le modèle résume : morceau ${k + 1} sur ${prompts.length}…` : 'Le modèle rédige le résumé…');
      let text = '';
      const streamer = new lib.TextStreamer(pipe.tokenizer, { skip_prompt: true, skip_special_tokens: true, callback_function: piece => { text += piece; } });
      await pipe([{ role: 'system', content: system }, { role: 'user', content: p }], { max_new_tokens: 700, do_sample: false, repetition_penalty: 1.1, streamer });
      postMessage({ reponse: { k, text } });
    }
  }
};

let waiting = null;
onmessage = async ({ data }) => {
  if (data.type === 'part') { const ok = waiting; waiting = null; return void (ok && ok(data.samples || null)); }
  try { await jobs[data.type](data); postMessage({ done: true }); }
  catch (e) { postMessage({ error: String((e && e.message) || e) }); }
};
