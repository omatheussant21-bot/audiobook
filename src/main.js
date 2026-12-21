import './styles.css';

const state = {
  chapters: [],
  flat: [],
  current: Number(localStorage.getItem('carisma-current') || 0),
  playing: false,
  paused: false,
  speed: Number(localStorage.getItem('carisma-speed') || 1),
  volume: Number(localStorage.getItem('carisma-volume') || 1),
  reducedMotion: localStorage.getItem('carisma-reduced-motion') === 'true',
  paragraphStartedAt: 0,
  paragraphElapsed: 0,
  voices: [],
  audio: null,
  generatedNarrationAvailable: false,
  generatedTracks: [],
  neuralAvailable: false,
  neuralChunk: 0
};

const $ = (selector) => document.querySelector(selector);
const opening = $('#opening');
const appShell = $('#appShell');

function normalizeDisplay(text, chapterTitle) {
  return text.replace(/\s+/g, ' ').replace(/\bU\s+ma\b/g, 'Uma').trim();
}

function prepareNarration(text) {
  let result = text;
  // Technical section numbering stays visible in the edition, but is silent in narration.
  result = result.replace(/\b\d+(?:[.\-]\d+)+[.:;]?\s+/g, '');
  result = result.replace(/(^|\s)\d+(?:[.\-]\d+)*[.:;]?\s+(?=(?:INTRODUÇÃO|PONTOS FUNDAMENTAIS|CARISMA|MÍSTICA|ESPIRITUALIDADE|CONCLUSÕES|BIBLIOGRAFIA)\b)/gi, '$1');
  // Footnote markers attached to words, closing quotes or punctuation are editorial, not prose.
  result = result.replace(/([”’"])\s*\d{1,2}[.,;]?/g, '$1');
  result = result.replace(/([A-Za-zÀ-ÿ])\d{1,2}(?=\s*[:,.;])/g, '$1');
  result = result.replace(/(^|\s)\d{1,2}(?=(?:No Brasil|Para efeito|Malroux|Equipes de Nossa Senhora))/g, '$1');
  // Numeric values, dates, percentages and ordinal markers stay visible, but are omitted from speech.
  result = result.replace(/(?:n[.º°o]?\s*)?\d+(?:[.,/:-]\d+)*(?:\s?(?:%|º|ª|°))?/gi, ' ');
  result = result.replace(/[ºª°]/g, ' ');
  result = result.replace(/\s+([,;:])/g, ' ');
  result = result.replace(/\s+([.!?])/g, '$1');
  result = result.replace(/([([{])\s*([)\]}])/g, ' ');
  result = result.replace(/\s+/g, ' ').trim();
  return result;
}

function formatTime(seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) return '—';
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60).toString().padStart(2, '0');
  return `${mins.toString().padStart(2, '0')}:${secs}`;
}

function estimateSeconds(text) {
  return Math.max(2, Math.round(text.split(/\s+/).length / 2.35 / state.speed));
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

function buildFlatIndex() {
  state.flat = [];
  state.chapters.forEach((chapter, chapterIndex) => {
    chapter.paragraphs.forEach((rawText, paragraphIndex) => {
      const display = normalizeDisplay(rawText, chapter.title);
      if (!display) return;
      state.flat.push({ chapterIndex, paragraphIndex, chapter, rawText, display, narration: prepareNarration(display), estimate: estimateSeconds(display) });
    });
  });
  state.current = Math.min(Math.max(state.current, 0), state.flat.length - 1);
}

function renderNav() {
  $('#chapterCount').textContent = state.chapters.length;
  $('#wordCount').textContent = state.flat.reduce((total, item) => total + item.display.split(/\s+/).length, 0).toLocaleString('pt-BR');
  $('#chapterNav').innerHTML = state.chapters.map((chapter, index) => `
    <button class="chapter-link" data-chapter="${index}" type="button">
      <span class="chapter-link__number">0${index + 1}</span>
      <span class="chapter-link__copy"><strong>${chapter.title}</strong><small>${chapter.kicker}</small></span>
      <span class="chapter-link__arrow" aria-hidden="true">↗</span>
    </button>`).join('');
  document.querySelectorAll('.chapter-link').forEach((button) => button.addEventListener('click', () => {
    const chapterIndex = Number(button.dataset.chapter);
    const first = state.flat.findIndex((item) => item.chapterIndex === chapterIndex);
    setCurrent(Math.max(first, 0), true);
    document.getElementById(`chapter-${state.chapters[chapterIndex].slug}`)?.scrollIntoView({ behavior: state.reducedMotion ? 'auto' : 'smooth', block: 'start' });
  }));
}

function renderChapters() {
  $('#chapters').innerHTML = state.chapters.map((chapter, chapterIndex) => `
    <section class="chapter section-reveal" id="chapter-${chapter.slug}" data-chapter-index="${chapterIndex}">
      <div class="chapter__heading">
        <span class="chapter__number">0${chapterIndex + 1}</span>
        <div><p class="eyebrow">${chapter.kicker}</p><h3>${chapter.title}</h3></div>
        <button class="chapter__listen" data-start-chapter="${chapterIndex}" type="button"><span aria-hidden="true">▶</span> Ouvir capítulo</button>
      </div>
      <div class="chapter__body">
        ${chapter.paragraphs.map((text, paragraphIndex) => {
          const display = normalizeDisplay(text, chapter.title);
          if (!display) return '';
          const technical = /^(?:\d+(?:[.\-]\d+)*\s+)?(?:Citações|Definições|Conclusão|Relativos|Bibliograf)/i.test(display);
          const globalIndex = state.flat.findIndex((item) => item.chapterIndex === chapterIndex && item.paragraphIndex === paragraphIndex);
          return `<p class="reading-paragraph${technical ? ' reading-paragraph--subhead' : ''}" id="paragraph-${globalIndex}" data-index="${globalIndex}">${display}</p>`;
        }).join('')}
      </div>
    </section>`).join('');

  document.querySelectorAll('[data-start-chapter]').forEach((button) => button.addEventListener('click', () => {
    const chapterIndex = Number(button.dataset.startChapter);
    const first = state.flat.findIndex((item) => item.chapterIndex === chapterIndex);
    setCurrent(Math.max(first, 0), true);
    play();
  }));

  const revealObserver = new IntersectionObserver((entries) => entries.forEach((entry) => {
    if (entry.isIntersecting) entry.target.classList.add('is-visible');
  }), { threshold: 0.08 });
  document.querySelectorAll('.section-reveal').forEach((element) => revealObserver.observe(element));

  const chapterObserver = new IntersectionObserver((entries) => {
    entries.filter((entry) => entry.isIntersecting).forEach((entry) => {
      const index = Number(entry.target.dataset.chapterIndex);
      updateChapterUI(index);
    });
  }, { rootMargin: '-22% 0px -58% 0px', threshold: 0 });
  document.querySelectorAll('[data-chapter-index]').forEach((section) => chapterObserver.observe(section));
}

function updateChapterUI(chapterIndex = state.flat[state.current]?.chapterIndex || 0) {
  document.querySelectorAll('.chapter-link').forEach((link, index) => link.classList.toggle('is-active', index === chapterIndex));
  const chapter = state.chapters[chapterIndex];
  if (chapter) {
    $('#playerChapter').textContent = chapter.title;
    $('#headerStatus').textContent = `Capítulo ${String(chapterIndex + 1).padStart(2, '0')} · ${chapter.title}`;
  }
}

function setCurrent(index, scroll = false) {
  state.current = Math.min(Math.max(index, 0), state.flat.length - 1);
  const item = state.flat[state.current];
  if (!item) return;
  document.querySelectorAll('.reading-paragraph.is-reading').forEach((node) => node.classList.remove('is-reading'));
  document.getElementById(`paragraph-${state.current}`)?.classList.add('is-reading');
  updateChapterUI(item.chapterIndex);
  const progress = (state.current / Math.max(state.flat.length - 1, 1)) * 100;
  $('#audioProgress').value = progress;
  $('#readingProgressBar').style.width = `${progress}%`;
  $('#playerProgressLabel').textContent = `Trecho ${state.current + 1} de ${state.flat.length}`;
  localStorage.setItem('carisma-current', String(state.current));
  if (scroll) document.getElementById(`paragraph-${state.current}`)?.scrollIntoView({ behavior: state.reducedMotion ? 'auto' : 'smooth', block: 'center' });
  updateTimeLabels();
}

function totalSeconds() { return state.flat.reduce((sum, item) => sum + item.estimate, 0); }
function elapsedBeforeCurrent() { return state.flat.slice(0, state.current).reduce((sum, item) => sum + item.estimate, 0); }
function updateTimeLabels() {
  const total = totalSeconds();
  const elapsed = elapsedBeforeCurrent() + (state.playing ? Math.min(state.paragraphElapsed, state.flat[state.current]?.estimate || 0) : 0);
  $('#elapsedTime').textContent = formatTime(elapsed);
  $('#remainingTime').textContent = total ? `−${formatTime(Math.max(total - elapsed, 0))}` : '—';
}

function chooseVoice() {
  if (!state.voices.length) return null;
  const candidates = state.voices.filter((voice) => voice.lang.toLowerCase() === 'pt-br');
  const portugueseVoices = candidates.length ? candidates : state.voices.filter((voice) => voice.lang.toLowerCase().startsWith('pt'));
  const naturalName = /(online|neural|natural|google|microsoft|francisca|antonio|luciana|brasil)/i;
  return portugueseVoices.sort((a, b) => Number(naturalName.test(b.name)) - Number(naturalName.test(a.name)))[0] || null;
}

function updateVoiceNotice() {
  if (state.generatedNarrationAvailable) {
    $('#voiceNotice').innerHTML = '<span class="notice__icon">✦</span><span><strong>Narração brasileira ativa.</strong> Voz de narrador preparada para todos os parágrafos do livro.</span>';
    return;
  }
  if (state.neuralAvailable) {
    $('#voiceNotice').innerHTML = '<span class="notice__icon">✦</span><span><strong>Narração neural masculina ativa.</strong> Voz Algieba, com timbre suave e leitura preparada para audiobook em português brasileiro.</span>';
    return;
  }
  const hasSpeech = 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window;
  const voice = chooseVoice();
  const notice = $('#voiceNotice');
  if (!hasSpeech) {
    notice.innerHTML = '<span class="notice__icon">!</span><span><strong>Narração indisponível neste navegador.</strong> O serviço neural e a voz local não estão disponíveis.</span>';
    $('#playPause').disabled = true;
    return;
  }
  notice.innerHTML = voice
    ? '<span class="notice__icon">◌</span><span><strong>Voz local disponível.</strong> A narração neural não respondeu; esta alternativa usa a voz do navegador.</span>'
    : '<span class="notice__icon">◌</span><span><strong>Voz local encontrada.</strong> O navegador não informou uma voz pt-BR específica; a voz padrão disponível será usada.</span>';
}

function finishCurrentParagraph(item) {
  state.paragraphElapsed = item.estimate;
  if (state.current < state.flat.length - 1) {
    setCurrent(state.current + 1);
    state.neuralChunk = 0;
    window.setTimeout(() => { if (state.playing) speakCurrent(); }, 260);
  } else {
    state.playing = false; state.paused = false; updatePlayButton(); $('#playerProgressLabel').textContent = 'Leitura concluída'; updateTimeLabels();
  }
}

function playLocalCurrent() {
  const item = state.flat[state.current];
  if (!item || !('speechSynthesis' in window)) return;
  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(item.narration);
  utterance.lang = 'pt-BR';
  utterance.rate = state.speed * 0.94;
  utterance.pitch = 0.96;
  utterance.volume = state.volume;
  const voice = chooseVoice();
  if (voice) utterance.voice = voice;
  utterance.onstart = () => {
    state.playing = true; state.paused = false; state.paragraphStartedAt = performance.now(); state.paragraphElapsed = 0;
    updatePlayButton(); updateTimeLabels();
  };
  utterance.onboundary = () => { state.paragraphElapsed = (performance.now() - state.paragraphStartedAt) / 1000; updateTimeLabels(); };
  utterance.onend = () => {
    if (!state.playing) return;
    finishCurrentParagraph(item);
  };
  utterance.onerror = () => { state.playing = false; state.paused = false; updatePlayButton(); };
  window.speechSynthesis.speak(utterance);
}

function playGeneratedCurrent() {
  const item = state.flat[state.current];
  const source = state.generatedTracks[state.current];
  if (!item || !source) return playLocalCurrent();
  state.audio?.pause();
  const audio = new Audio(source);
  state.audio = audio;
  audio.playbackRate = state.speed;
  audio.volume = state.volume;
  audio.onplay = () => { state.playing = true; state.paused = false; state.paragraphStartedAt = performance.now(); state.paragraphElapsed = 0; updatePlayButton(); updateTimeLabels(); };
  audio.ontimeupdate = () => { state.paragraphElapsed = audio.currentTime; updateTimeLabels(); };
  audio.onended = () => { if (state.playing) finishCurrentParagraph(item); };
  audio.onerror = () => {
    state.generatedNarrationAvailable = false;
    state.generatedTracks = [];
    state.audio = null;
    updateVoiceNotice();
    playLocalCurrent();
  };
  audio.play().then(() => { $('#playerProgressLabel').textContent = `Trecho ${state.current + 1} de ${state.flat.length}`; }).catch((error) => {
    console.warn('Generated audiobook audio unavailable, falling back to local voice.', error);
    audio.onerror?.();
  });
}

async function playNeuralCurrent() {
  const item = state.flat[state.current];
  if (!item) return;
  const chunks = splitForSpeech(item.narration);
  const chunk = state.neuralChunk;
  $('#playerProgressLabel').textContent = `Preparando voz neural · parte ${chunk + 1} de ${chunks.length}`;
  try {
    const response = await fetch(`/api/tts/audio?lineId=${state.current}&chunk=${chunk}`);
    if (!response.ok) throw new Error('Neural speech request failed');
    const blob = await response.blob();
    if (!state.playing) return;
    const audioUrl = URL.createObjectURL(blob);
    state.audio?.pause();
    const audio = new Audio(audioUrl);
    state.audio = audio;
    audio.playbackRate = state.speed;
    audio.volume = state.volume;
    audio.onplay = () => { state.paragraphStartedAt = performance.now(); state.paragraphElapsed = 0; updatePlayButton(); updateTimeLabels(); };
    audio.ontimeupdate = () => { state.paragraphElapsed = audio.currentTime; updateTimeLabels(); };
    audio.onended = () => {
      URL.revokeObjectURL(audioUrl);
      if (!state.playing) return;
      if (state.neuralChunk < chunks.length - 1) {
        state.neuralChunk += 1;
        playNeuralCurrent();
      } else {
        finishCurrentParagraph(item);
      }
    };
    await audio.play();
    $('#playerProgressLabel').textContent = `Trecho ${state.current + 1} de ${state.flat.length}`;
  } catch (error) {
    console.warn('Neural speech unavailable, falling back to local voice.', error);
    state.neuralAvailable = false;
    state.audio = null;
    updateVoiceNotice();
    playLocalCurrent();
  }
}

function speakCurrent() {
  if (state.generatedNarrationAvailable) playGeneratedCurrent();
  else if (state.neuralAvailable) playNeuralCurrent();
  else playLocalCurrent();
}

function play() {
  if (state.paused) {
    if ((state.generatedNarrationAvailable || state.neuralAvailable) && state.audio) state.audio.play();
    else window.speechSynthesis?.resume();
    state.playing = true; state.paused = false; updatePlayButton(); return;
  }
  if (!state.generatedNarrationAvailable && !state.neuralAvailable && !('speechSynthesis' in window)) return;
  state.playing = true; speakCurrent();
}
function pause() {
  if ((state.generatedNarrationAvailable || state.neuralAvailable) && state.audio) state.audio.pause();
  else if ('speechSynthesis' in window) window.speechSynthesis.pause();
  else return;
  state.paused = true; state.playing = false; updatePlayButton();
}
function updatePlayButton() {
  const button = $('#playPause');
  button.textContent = state.playing ? 'Ⅱ' : '▶';
  button.setAttribute('aria-label', state.playing ? 'Pausar' : state.paused ? 'Continuar' : 'Reproduzir');
  button.classList.toggle('is-playing', state.playing);
}

function jump(delta) {
  const wasPlaying = state.playing || state.paused;
  window.speechSynthesis?.cancel();
  state.audio?.pause();
  state.audio = null;
  state.playing = false; state.paused = false;
  state.neuralChunk = 0;
  setCurrent(state.current + delta, true);
  updatePlayButton();
  if (wasPlaying) play();
}

function wireControls() {
  $('#playPause').addEventListener('click', () => state.playing ? pause() : play());
  $('#backParagraph').addEventListener('click', () => jump(-1));
  $('#forwardParagraph').addEventListener('click', () => jump(1));
  $('#audioProgress').addEventListener('input', (event) => {
    const index = Math.round((Number(event.target.value) / 100) * (state.flat.length - 1));
    window.speechSynthesis?.cancel(); state.audio?.pause(); state.audio = null; state.playing = false; state.paused = false; setCurrent(index, true); updatePlayButton();
  });
  $('#speedSelect').value = String(state.speed);
  $('#speedSelect').addEventListener('change', (event) => { state.speed = Number(event.target.value); localStorage.setItem('carisma-speed', String(state.speed)); if (state.audio) state.audio.playbackRate = state.speed; buildFlatIndex(); setCurrent(state.current); });
  $('#volumeRange').value = String(state.volume);
  $('#volumeRange').addEventListener('input', (event) => { state.volume = Number(event.target.value); if (state.audio) state.audio.volume = state.volume; localStorage.setItem('carisma-volume', String(state.volume)); });
  $('#resumeReading').addEventListener('click', () => { setCurrent(state.current, true); play(); });
  $('#startFromBeginning').addEventListener('click', () => { setCurrent(0, true); });
  $('#reduceMotion').addEventListener('click', () => {
    state.reducedMotion = !state.reducedMotion;
    localStorage.setItem('carisma-reduced-motion', String(state.reducedMotion));
    document.documentElement.classList.toggle('reduced-motion', state.reducedMotion);
    $('#reduceMotion').setAttribute('aria-pressed', String(state.reducedMotion));
  });
}

function enterBook() {
  opening.classList.add('is-closing');
  window.setTimeout(() => { opening.hidden = true; appShell.removeAttribute('aria-hidden'); document.body.classList.add('book-open'); }, state.reducedMotion ? 0 : 650);
}

async function init() {
  const response = await fetch('/content.json');
  const data = await response.json();
  state.chapters = data.chapters;
  buildFlatIndex();
  try {
    const audioResponse = await fetch('/audio/manifest.json');
    if (audioResponse.ok) {
      const manifest = await audioResponse.json();
      const validFiles = Array.isArray(manifest.files) && manifest.files.length === state.flat.length && manifest.files.every((file) => /^\/audio\/paragraph-\d{2}\.mp3$/.test(file));
      if (validFiles) {
        state.generatedTracks = manifest.files;
        state.generatedNarrationAvailable = true;
      }
    }
  } catch (error) {
    console.info('Generated narration manifest unavailable; browser voice fallback remains active.', error);
  }
  renderNav(); renderChapters(); wireControls(); setCurrent(state.current); updateChapterUI();
  document.documentElement.classList.toggle('reduced-motion', state.reducedMotion);
  $('#reduceMotion').setAttribute('aria-pressed', String(state.reducedMotion));
  if (state.reducedMotion) enterBook();
  $('#enterBook').addEventListener('click', enterBook);
  $('#skipOpening').addEventListener('click', enterBook);
  if ('speechSynthesis' in window) {
    state.voices = window.speechSynthesis.getVoices(); updateVoiceNotice();
    window.speechSynthesis.addEventListener('voiceschanged', () => { state.voices = window.speechSynthesis.getVoices(); updateVoiceNotice(); });
  } else updateVoiceNotice();
  try {
    const response = await fetch('/api/tts/voices');
    if (response.ok) {
      const voiceInfo = await response.json();
      state.neuralAvailable = voiceInfo.enabled === true && voiceInfo.voices?.includes('Algieba');
      updateVoiceNotice();
    }
  } catch (error) {
    console.info('Neural speech check unavailable; local fallback remains active.', error);
  }
  window.setInterval(() => { if (state.playing) { state.paragraphElapsed = (performance.now() - state.paragraphStartedAt) / 1000; updateTimeLabels(); } }, 500);
}

init().catch((error) => {
  console.error(error);
  $('#chapters').innerHTML = '<p class="load-error">Não foi possível carregar o conteúdo do documento.</p>';
});
