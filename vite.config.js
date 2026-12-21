import { defineConfig } from 'vite';
import fs from 'node:fs/promises';
import path from 'node:path';

const VOICE = 'Algieba';
const LANGUAGE = 'pt-BR';
const STYLE = 'warm, expressive male Brazilian Portuguese audiobook storyteller; mature, smooth and conversational, natural rhythm, varied intonation, clear articulation, gentle pauses, unhurried delivery';
const taskCache = new Map();

function normalizeDisplay(text, chapterTitle) {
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

async function getLines(root) {
  const data = JSON.parse(await fs.readFile(path.join(root, 'public/content.json'), 'utf8'));
  return data.chapters.flatMap((chapter, chapterIndex) => chapter.paragraphs.map((rawText, paragraphIndex) => ({
    chapterIndex,
    paragraphIndex,
    text: prepareNarration(normalizeDisplay(rawText, chapter.title)),
  }))).filter((line) => line.text);
}

async function platformFetch(endpoint, options = {}) {
  if (!process.env.MANUS_API_URL || !process.env.MANUS_API_KEY) throw new Error('Neural speech service is not configured');
  return fetch(`${process.env.MANUS_API_URL.replace(/\/$/, '')}${endpoint}`, {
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

async function getAudioPath(lineId, chunkIndex, root) {
  const key = `${lineId}:${chunkIndex}`;
  if (taskCache.has(key)) {
    const cached = taskCache.get(key);
    if (cached.audioPath) return cached.audioPath;
    if (cached.taskId) return pollTask(cached.taskId, key);
  }
  const lines = await getLines(root);
  const line = lines[Number(lineId)];
  if (!line) throw new Error('Trecho não encontrado');
  const text = splitForSpeech(line.text)[Number(chunkIndex)];
  if (!text) throw new Error('Parte do trecho não encontrada');
  const response = await platformFetch('/v1/audio/speech/tasks', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Idempotency-Key': `carisma-${VOICE}-${lineId}-${chunkIndex}` },
    body: JSON.stringify({ text, voice: VOICE, language: LANGUAGE, style: STYLE }),
  });
  if (!response.ok) throw new Error(`Speech task failed: ${response.status}`);
  const task = await response.json();
  taskCache.set(key, { taskId: task.id });
  return pollTask(task.id, key);
}

function neuralSpeechPlugin() {
  return {
    name: 'neural-speech-proxy',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        if (!req.url?.startsWith('/api/tts')) return next();
        try {
          if (req.url.startsWith('/api/tts/voices')) {
            const response = await platformFetch('/v1/audio/voices');
            const body = await response.text();
            res.statusCode = response.status;
            res.setHeader('Content-Type', 'application/json');
            res.end(body);
            return;
          }
          const url = new URL(req.url, 'http://localhost');
          const lineId = Number(url.searchParams.get('lineId'));
          const chunk = Number(url.searchParams.get('chunk') || 0);
          if (!Number.isInteger(lineId) || lineId < 0 || !Number.isInteger(chunk) || chunk < 0) {
            res.statusCode = 400; res.end('Invalid speech request'); return;
          }
          const audioPath = await getAudioPath(lineId, chunk, process.cwd());
          const audioResponse = await platformFetch(audioPath);
          if (!audioResponse.ok) throw new Error(`Audio fetch failed: ${audioResponse.status}`);
          const audio = Buffer.from(await audioResponse.arrayBuffer());
          res.statusCode = 200;
          res.setHeader('Content-Type', 'audio/wav');
          res.setHeader('Cache-Control', 'private, max-age=86400');
          res.end(audio);
        } catch (error) {
          res.statusCode = 503;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ error: 'neural_speech_unavailable', message: error.message }));
        }
      });
    },
  };
}

export default defineConfig({
  plugins: [neuralSpeechPlugin()],
  server: { host: '0.0.0.0', port: 3000, allowedHosts: true },
  build: { outDir: 'dist' },
});
