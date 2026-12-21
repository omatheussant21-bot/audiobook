import content from '../../public/content.json' with { type: 'json' };

const VOICE = 'Algieba';
const LANGUAGE = 'pt-BR';
const STYLE = 'warm, expressive male Brazilian Portuguese audiobook storyteller; mature, smooth and conversational, natural rhythm, varied intonation, clear articulation, gentle pauses, unhurried delivery';
const taskCache = globalThis.__carismaSpeechTaskCache ?? (globalThis.__carismaSpeechTaskCache = new Map());

function normalizeDisplay(text) {
  return text.replace(/\s+/g, ' ').replace(/\bU\s+ma\b/g, 'Uma').trim();
}

function prepareNarration(text) {
  return text
    .replace(/\b\d+(?:[.\-]\d+)+[.:;]?\s+/g, '')
    .replace(/(^|\s)\d+(?:[.\-]\d+)*[.:;]?\s+(?=(?:INTRODUÇÃO|PONTOS FUNDAMENTAIS|CARISMA|MÍSTICA|ESPIRITUALIDADE|CONCLUSÕES|BIBLIOGRAFIA)\b)/gi, '$1')
    .replace(/([”’\"])\s*\d{1,2}[.,;]?/g, '$1')
    .replace(/([A-Za-zÀ-ÿ])\d{1,2}(?=\s*[:,.;])/g, '$1')
    .replace(/(^|\s)\d{1,2}(?=(?:No Brasil|Para efeito|Malroux|Equipes de Nossa Senhora))/g, '$1')
    .replace(/(?:n[.º°o]?\s*)?\d+(?:[.,/:-]\d+)*(?:\s?(?:%|º|ª|°))?/gi, ' ')
    .replace(/[ºª°]/g, ' ')
    .replace(/\s+([,;:])/g, ' ')
    .replace(/\s+([.!?])/g, '$1')
    .replace(/([([{])\s*([)\]}])/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function splitForSpeech(text, max = 480) {
  const chunks = [];
  let remaining = text.trim();
  while (remaining.length > max) {
    let cut = remaining.lastIndexOf('. ', max);
    if (cut < 180) cut = remaining.lastIndexOf(', ', max);
    if (cut < 180) cut = remaining.lastIndexOf(' ', max);
    if (cut < 1) cut = max;
    chunks.push(remaining.slice(0, cut + (remaining[cut] === ' ' ? 0 : 1)).trim());
    remaining = remaining.slice(cut + 1).trim();
  }
  if (remaining) chunks.push(remaining);
  return chunks;
}

function getLines() {
  return content.chapters
    .flatMap((chapter) => chapter.paragraphs.map((rawText) => prepareNarration(normalizeDisplay(rawText))))
    .filter(Boolean);
}

function serviceUrl(endpoint) {
  if (!process.env.MANUS_API_URL || !process.env.MANUS_API_KEY) {
    throw new Error('Neural speech service is not configured');
  }
  const base = process.env.MANUS_API_URL.replace(/\/$/, '');
  return endpoint.startsWith('http') ? endpoint : `${base}${endpoint.startsWith('/') ? '' : '/'}${endpoint}`;
}

async function platformFetch(endpoint, options = {}) {
  return fetch(serviceUrl(endpoint), {
    ...options,
    headers: { Authorization: `Bearer ${process.env.MANUS_API_KEY}`, ...(options.headers || {}) },
  });
}

async function pollTask(taskId, key) {
  for (let attempt = 0; attempt < 24; attempt += 1) {
    const response = await platformFetch(`/v1/audio/speech/tasks/${encodeURIComponent(taskId)}`);
    if (!response.ok) throw new Error(`Speech task status failed: ${response.status}`);
    const task = await response.json();
    if (task.status === 'succeeded' && task.audio_path) {
      taskCache.set(key, { taskId, audioPath: task.audio_path });
      return task.audio_path;
    }
    if (task.status === 'failed' || task.status === 'unknown') throw new Error(`Speech task ${task.status}`);
    await new Promise((resolve) => setTimeout(resolve, Math.min(1200 + attempt * 250, 3500)));
  }
  throw new Error('Speech task timeout');
}

async function getAudioPath(lineId, chunkIndex) {
  const key = `${lineId}:${chunkIndex}`;
  const cached = taskCache.get(key);
  if (cached?.audioPath) return cached.audioPath;
  if (cached?.taskId) return pollTask(cached.taskId, key);

  const line = getLines()[lineId];
  if (!line) throw new Error('Trecho não encontrado');
  const text = splitForSpeech(line)[chunkIndex];
  if (!text) throw new Error('Parte do trecho não encontrada');
  const response = await platformFetch('/v1/audio/speech/tasks', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Idempotency-Key': `carisma-${VOICE}-${lineId}-${chunkIndex}`,
    },
    body: JSON.stringify({ text, voice: VOICE, language: LANGUAGE, style: STYLE }),
  });
  if (!response.ok) throw new Error(`Speech task failed: ${response.status}`);
  const task = await response.json();
  taskCache.set(key, { taskId: task.id });
  return pollTask(task.id, key);
}

function routeName(req) {
  const value = req.query?.path;
  if (Array.isArray(value)) return value[0] || '';
  if (value) return value;
  const pathname = new URL(req.url || '/', 'https://vercel.local').pathname;
  return pathname.split('/').filter(Boolean).at(-1) || '';
}

export default async function handler(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    res.status(405).json({ error: 'method_not_allowed' });
    return;
  }

  try {
    const route = routeName(req);
    if (route === 'voices') {
      const response = await platformFetch('/v1/audio/voices');
      res.status(response.status).setHeader('Content-Type', 'application/json').send(await response.text());
      return;
    }
    if (route !== 'audio') {
      res.status(404).json({ error: 'not_found' });
      return;
    }

    const lineId = Number(req.query?.lineId);
    const chunk = Number(req.query?.chunk || 0);
    if (!Number.isInteger(lineId) || lineId < 0 || !Number.isInteger(chunk) || chunk < 0) {
      res.status(400).json({ error: 'invalid_speech_request' });
      return;
    }

    const audioPath = await getAudioPath(lineId, chunk);
    const audioResponse = await platformFetch(audioPath);
    if (!audioResponse.ok) throw new Error(`Audio fetch failed: ${audioResponse.status}`);
    res.status(200)
      .setHeader('Content-Type', 'audio/wav')
      .setHeader('Cache-Control', 'private, max-age=86400')
      .send(Buffer.from(await audioResponse.arrayBuffer()));
  } catch (error) {
    res.status(503).json({ error: 'neural_speech_unavailable', message: error.message });
  }
}
