import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import {
  ArrowDown, ArrowLeft, ArrowRight, BookOpen, Bookmark, Check,
  Clock3, Headphones, ListMusic, Minus, Moon, Pause, Play, Plus, Search,
  Settings2, SkipBack, SkipForward, Sun, Volume2, X,
} from 'lucide-react';
import bookData from './data/book.json';
import { calculateProgress, countWords, formatDuration } from './lib/reader';

type Chapter = { id: string; title: string; paragraphs: string[] };
type VoiceChoice = { name: string; lang: string; voiceURI: string };
const chapters = bookData.chapters as Chapter[];
const PROGRESS_KEY = 'ens-audiolivro-progress-v1';
const SETTINGS_KEY = 'ens-audiolivro-settings-v1';
const mainChapters = chapters.filter((chapter) => chapter.id !== 'indice');
const defaultChapter = Math.max(0, chapters.findIndex((chapter) => chapter.id === 'introducao'));

function IconButton({ label, onClick, children, className = '', disabled = false }: {
  label: string; onClick: () => void; children: ReactNode; className?: string; disabled?: boolean;
}) {
  return <button type="button" className={`icon-button ${className}`} onClick={onClick} aria-label={label} title={label} disabled={disabled}>{children}</button>;
}

function Highlight({ text, query }: { text: string; query: string }) {
  if (!query.trim()) return <>{text}</>;
  const escaped = query.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const chunks = text.split(new RegExp(`(${escaped})`, 'ig'));
  return <>{chunks.map((chunk, index) => chunk.toLowerCase() === query.trim().toLowerCase()
    ? <mark key={`${index}-${chunk}`}>{chunk}</mark> : chunk)}</>;
}

function App() {
  const restored = useMemo(() => {
    try { return JSON.parse(localStorage.getItem(PROGRESS_KEY) ?? '{}') as { chapterId?: string; paragraph?: number }; }
    catch { return {}; }
  }, []);
  const restoredSettings = useMemo(() => {
    try { return JSON.parse(localStorage.getItem(SETTINGS_KEY) ?? '{}') as { rate?: number; dark?: boolean; textScale?: number; voiceURI?: string }; }
    catch { return {}; }
  }, []);
  const [chapterIndex, setChapterIndex] = useState(() => {
    const index = chapters.findIndex((chapter) => chapter.id === restored.chapterId);
    return index >= 0 ? index : defaultChapter;
  });
  const [activeParagraph, setActiveParagraph] = useState(restored.paragraph ?? 0);
  const [rate, setRate] = useState(restoredSettings.rate ?? 0.9);
  const [dark, setDark] = useState(restoredSettings.dark ?? false);
  const [textScale, setTextScale] = useState(restoredSettings.textScale ?? 1);
  const [voices, setVoices] = useState<VoiceChoice[]>([]);
  const [voiceURI, setVoiceURI] = useState(restoredSettings.voiceURI ?? '');
  const [playing, setPlaying] = useState(false);
  const [paused, setPaused] = useState(false);
  const [search, setSearch] = useState('');
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [message, setMessage] = useState('');
  const [leftOpen, setLeftOpen] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);
  const introAudioRef = useRef<HTMLAudioElement>(null);
  const sessionRef = useRef(0);
  const playingRef = useRef(false);
  const currentChapter = chapters[chapterIndex] ?? chapters[defaultChapter];

  const loadVoices = useCallback(() => {
    if (!('speechSynthesis' in window)) return;
    const options = window.speechSynthesis.getVoices().map((voice) => ({ name: voice.name, lang: voice.lang, voiceURI: voice.voiceURI }))
      .sort((a, b) => Number(b.lang.toLowerCase() === 'pt-br') - Number(a.lang.toLowerCase() === 'pt-br'));
    setVoices(options);
    setVoiceURI((selected) => selected && options.some((voice) => voice.voiceURI === selected)
      ? selected
      : (options.find((voice) => voice.lang.toLowerCase() === 'pt-br') ?? options.find((voice) => voice.lang.toLowerCase().startsWith('pt')))?.voiceURI ?? '');
  }, []);

  useEffect(() => {
    localStorage.setItem(PROGRESS_KEY, JSON.stringify({ chapterId: currentChapter.id, paragraph: activeParagraph }));
  }, [currentChapter.id, activeParagraph]);
  useEffect(() => {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify({ rate, dark, textScale, voiceURI }));
  }, [rate, dark, textScale, voiceURI]);

  useEffect(() => {
    if (!('speechSynthesis' in window)) return;
    loadVoices();
    window.speechSynthesis.addEventListener('voiceschanged', loadVoices);
    return () => {
      window.speechSynthesis.removeEventListener('voiceschanged', loadVoices);
      window.speechSynthesis.cancel();
    };
  }, [loadVoices]);

  const speakAtRef = useRef<(chapter: number, paragraph: number, session: number) => void>(() => undefined);
  const speakAt = useCallback((targetChapter: number, targetParagraph: number, session: number) => {
    const chapter = chapters[targetChapter];
    if (session !== sessionRef.current || !playingRef.current) return;
    if (!chapter) {
      playingRef.current = false;
      setPlaying(false);
      setPaused(false);
      setMessage('Fim do documento. Você pode escolher outro capítulo.');
      return;
    }
    if (targetParagraph >= chapter.paragraphs.length) {
      let nextChapter = targetChapter + 1;
      while (nextChapter < chapters.length && chapters[nextChapter].paragraphs.length === 0) nextChapter += 1;
      if (nextChapter < chapters.length) {
        setChapterIndex(nextChapter);
        setActiveParagraph(0);
        speakAtRef.current(nextChapter, 0, session);
      } else {
        playingRef.current = false;
        setPlaying(false);
        setPaused(false);
        setMessage('Fim do documento. Você pode escolher outro capítulo.');
      }
      return;
    }
    const text = chapter.paragraphs[targetParagraph];
    setChapterIndex(targetChapter);
    setActiveParagraph(targetParagraph);
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = 'pt-BR';
    utterance.rate = rate;
    const voice = voices.find((item) => item.voiceURI === voiceURI)
      ?? voices.find((item) => item.lang.toLowerCase() === 'pt-br')
      ?? voices.find((item) => item.lang.toLowerCase().startsWith('pt'));
    const nativeVoice = window.speechSynthesis.getVoices().find((item) => item.voiceURI === voice?.voiceURI);
    if (nativeVoice) utterance.voice = nativeVoice;
    utterance.onend = () => {
      if (session !== sessionRef.current || !playingRef.current) return;
      const last = targetParagraph + 1 >= chapter.paragraphs.length;
      speakAtRef.current(last ? targetChapter + 1 : targetChapter, last ? 0 : targetParagraph + 1, session);
    };
    utterance.onerror = (event) => {
      if (session !== sessionRef.current || event.error === 'canceled' || event.error === 'interrupted') return;
      playingRef.current = false;
      setPlaying(false);
      setPaused(false);
      setMessage('Não foi possível iniciar a voz selecionada. Tente outra voz disponível no dispositivo.');
    };
    window.speechSynthesis.speak(utterance);
  }, [rate, voiceURI, voices]);
  useEffect(() => { speakAtRef.current = speakAt; }, [speakAt]);

  const stopSpeech = useCallback((reset = false) => {
    sessionRef.current += 1;
    playingRef.current = false;
    if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    introAudioRef.current?.pause();
    setPlaying(false);
    setPaused(false);
    if (reset) setActiveParagraph(0);
  }, []);

  const startReading = useCallback((targetChapter = chapterIndex, targetParagraph = activeParagraph) => {
    if (targetChapter === defaultChapter) {
      const audio = introAudioRef.current;
      if (!audio) return;
      window.speechSynthesis?.cancel();
      const session = ++sessionRef.current;
      playingRef.current = true;
      setPlaying(true); setPaused(false); setMessage(''); setChapterIndex(targetChapter);
      if (targetParagraph === 0) audio.currentTime = 0;
      else if (audio.duration) audio.currentTime = audio.duration * targetParagraph / Math.max(1, chapters[targetChapter].paragraphs.length);
      audio.playbackRate = rate;
      audio.play().catch(() => { if (session === sessionRef.current) { playingRef.current = false; setPlaying(false); setMessage('Não foi possível reproduzir a faixa neural. Confira o áudio do dispositivo.'); } });
      return;
    }
    if (!('speechSynthesis' in window)) {
      setMessage('Este navegador não oferece leitura em voz alta para este capítulo. Experimente Chrome, Edge ou Safari.');
      return;
    }
    if (introAudioRef.current) introAudioRef.current.pause();
    if (!chapters[targetChapter]?.paragraphs.length) {
      const nextChapter = chapters.findIndex((chapter, index) => index > targetChapter && chapter.paragraphs.length > 0);
      if (nextChapter === -1) return;
      targetChapter = nextChapter;
      targetParagraph = 0;
    }
    window.speechSynthesis.cancel();
    const session = ++sessionRef.current;
    playingRef.current = true;
    setPlaying(true);
    setPaused(false);
    setMessage('');
    setChapterIndex(targetChapter);
    setActiveParagraph(targetParagraph);
    // Speech synthesis can be delayed until the current UI event completes.
    window.setTimeout(() => speakAtRef.current(targetChapter, targetParagraph, session), 40);
  }, [activeParagraph, chapterIndex]);

  const togglePlayback = () => {
    if (playing && !paused) {
      if (currentChapter.id === 'introducao') introAudioRef.current?.pause(); else window.speechSynthesis.pause();
      setPaused(true);
    } else if (playing && paused) {
      if (currentChapter.id === 'introducao') void introAudioRef.current?.play(); else window.speechSynthesis.resume();
      setPaused(false);
    } else {
      startReading(chapterIndex, activeParagraph);
    }
  };

  const selectChapter = (index: number, paragraph = 0) => {
    stopSpeech();
    setChapterIndex(index);
    setActiveParagraph(paragraph);
    setLeftOpen(false);
    setMessage('');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const jumpParagraph = (direction: -1 | 1) => {
    const nextParagraph = activeParagraph + direction;
    if (nextParagraph >= 0 && nextParagraph < currentChapter.paragraphs.length) {
      if (playing) startReading(chapterIndex, nextParagraph);
      else setActiveParagraph(nextParagraph);
      document.getElementById(`paragraph-${nextParagraph}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    const nextIndex = chapterIndex + direction;
    if (nextIndex >= 0 && nextIndex < chapters.length) {
      selectChapter(nextIndex, direction > 0 ? 0 : Math.max(0, chapters[nextIndex].paragraphs.length - 1));
      if (playing) startReading(nextIndex, direction > 0 ? 0 : Math.max(0, chapters[nextIndex].paragraphs.length - 1));
    }
  };

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement;
      if (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;
      if (event.code === 'Space') { event.preventDefault(); togglePlayback(); }
      if (event.key === 'ArrowRight') { event.preventDefault(); jumpParagraph(1); }
      if (event.key === 'ArrowLeft') { event.preventDefault(); jumpParagraph(-1); }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  const allWords = useMemo(() => chapters.map((chapter) => chapter.paragraphs.map(countWords).reduce((a, b) => a + b, 0)), []);
  const chapterWords = allWords[chapterIndex] ?? 0;
  const totalWords = allWords.reduce((a, b) => a + b, 0);
  const progress = calculateProgress(chapters.map((chapter) => chapter.paragraphs.length), chapterIndex, activeParagraph);
  const searchResults = useMemo(() => {
    const term = search.trim().toLocaleLowerCase('pt-BR');
    if (term.length < 2) return [];
    const hits: { chapterIndex: number; paragraphIndex: number; chapter: string; text: string }[] = [];
    chapters.forEach((chapter, ci) => chapter.paragraphs.forEach((text, pi) => {
      if (text.toLocaleLowerCase('pt-BR').includes(term)) hits.push({ chapterIndex: ci, paragraphIndex: pi, chapter: chapter.title, text });
    }));
    return hits.slice(0, 12);
  }, [search]);
  const chapterContents = useMemo(() => currentChapter.paragraphs, [currentChapter]);

  useEffect(() => {
    if (!('IntersectionObserver' in window)) return;
    const targets = document.querySelectorAll('.chapter-heading, .reader-text p, .chapter-endnote, .chapter-pagination, .right-rail .rail-card');
    const observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-visible');
          observer.unobserve(entry.target);
        }
      });
    }, { threshold: 0.08, rootMargin: '0px 0px -36px 0px' });
    targets.forEach((target) => { target.classList.add('scroll-reveal'); observer.observe(target); });
    return () => observer.disconnect();
  }, [chapterIndex]);

  const markSaved = () => {
    setSavedNotice(true);
    window.setTimeout(() => setSavedNotice(false), 1800);
  };

  return (
    <div className={`site-shell ${dark ? 'theme-dark' : ''}`} style={{ '--reader-scale': textScale } as CSSProperties}>
      <a className="skip-link" href="#conteudo">Pular para o texto</a>
      <header className="topbar">
        <button className="brand" type="button" onClick={() => selectChapter(defaultChapter)} aria-label="Voltar ao início do audiolivro">
          <span className="brand-seal"><span>ENS</span></span>
          <span className="brand-copy"><strong>Biblioteca de escuta</strong><small>LEITURA EM SEU PRÓPRIO RITMO</small></span>
        </button>
        <div className="topbar-right">
          <span className="private-label"><span className="status-dot" /> Seu espaço de leitura</span>
          <button className="top-action" type="button" onClick={() => setDark(!dark)} aria-label={dark ? 'Ativar tema claro' : 'Ativar tema noturno'}>
            {dark ? <Sun size={17} /> : <Moon size={17} />} <span>{dark ? 'Tema claro' : 'Modo noturno'}</span>
          </button>
        </div>
      </header>

      <section className="book-hero" aria-labelledby="book-title">
        <div className="hero-orbit orbit-one" /><div className="hero-orbit orbit-two" />
        <div className="hero-content">
          <div className="eyebrow"><span className="eyebrow-line" /> UMA LEITURA PARA O CAMINHO</div>
          <h1 id="book-title">Carisma, Mística<br /><em>e Espiritualidade</em></h1>
          <p className="book-subtitle">Documento das Equipes de Nossa Senhora</p>
          <div className="hero-meta"><span><BookOpen size={15} /> 6 capítulos e referências</span><i /> <span><Clock3 size={15} /> {formatDuration(totalWords)} de leitura</span></div>
          <div className="hero-cta-row">
            <button className="primary-button" onClick={() => startReading(chapterIndex, activeParagraph)} type="button">
              <Play size={16} fill="currentColor" /> {playing ? 'Continuar ouvindo' : 'Começar a ouvir'}
            </button>
            <button className="text-button" onClick={() => document.getElementById('conteudo')?.scrollIntoView({ behavior: 'smooth' })} type="button">
              Ler o texto <ArrowDown size={15} />
            </button>
          </div>
          <div className="voice-sample">
            <span>INTRODUÇÃO · LOCUÇÃO NATURAL</span>
            <audio ref={introAudioRef} controls preload="metadata" src="/audio/introducao.wav" aria-label="Narração natural da Introdução em português brasileiro" onPlay={() => { playingRef.current = true; setPlaying(true); setPaused(false); }} onPause={() => { if (introAudioRef.current && !introAudioRef.current.ended) { playingRef.current = false; setPlaying(false); setPaused(false); } }} onTimeUpdate={(event) => { const audio = event.currentTarget; if (audio.duration) setActiveParagraph(Math.min(currentChapter.paragraphs.length - 1, Math.floor(audio.currentTime / audio.duration * currentChapter.paragraphs.length))); }} onEnded={() => { playingRef.current = false; setPlaying(false); setPaused(false); setActiveParagraph(currentChapter.paragraphs.length - 1); setMessage('Fim da Introdução.'); }} onRateChange={(event) => { event.currentTarget.playbackRate = rate; }}>
              Seu navegador não oferece suporte à reprodução de áudio.
            </audio>
          </div>
          <div className="hero-cta-row" aria-label="Nota sobre a narração">
            <small>A Introdução usa uma faixa de voz neural; nos demais capítulos, a voz ainda depende do navegador.</small>
          </div>
        </div>
        <div className="hero-art" aria-hidden="true">
          <div className="book-aura" /><div className="book-halo" />
          <div className="book-object"><div className="book-cover"><span className="cover-rule" /><span className="cover-mark">✳</span><span className="cover-title">Carisma,<br />Mística &amp;<br />Espiritualidade</span><span className="cover-edition">EQUIPES DE NOSSA SENHORA</span></div><div className="book-pages" /></div>
          <div className="art-caption"><span>01 — 06</span><span>um tempo de presença</span></div>
        </div>
      </section>

      <main className="workspace" id="conteudo">
        <aside className={`chapter-sidebar ${leftOpen ? 'sidebar-open' : ''}`} aria-label="Navegação do documento">
          <div className="sidebar-title-row"><p className="side-heading">NO LIVRO</p><button type="button" className="mobile-close" onClick={() => setLeftOpen(false)} aria-label="Fechar capítulos"><X size={18} /></button></div>
          <div className="chapter-list">
            {chapters.map((chapter, index) => (
              <button type="button" key={chapter.id} className={`chapter-link ${chapterIndex === index ? 'active' : ''}`} onClick={() => selectChapter(index)}>
                <span className="chapter-number">{String(mainChapters.indexOf(chapter) + 1).padStart(2, '0')}</span>
                <span className="chapter-label">{chapter.title}<small>{formatDuration(allWords[index] ?? 0)}</small></span>
                {chapterIndex === index && <span className="active-mark" />}
              </button>
            ))}
          </div>
          <div className="sidebar-progress">
            <div className="progress-top"><span>SEU PROGRESSO</span><strong>{progress}%</strong></div>
            <div className="progress-track"><span style={{ width: `${progress}%` }} /></div>
            <p>{chapterIndex === defaultChapter && activeParagraph === 0 ? 'Uma nova jornada começa aqui.' : `Você está em “${currentChapter.title}”.`}</p>
            <button className="save-position" type="button" onClick={markSaved}><Bookmark size={14} /> {savedNotice ? <><Check size={14} /> Posição salva</> : 'Retomar depois'}</button>
          </div>
        </aside>
        {leftOpen && <button type="button" className="sidebar-scrim" aria-label="Fechar navegação" onClick={() => setLeftOpen(false)} />}

        <section className="reader-column">
          <div className="reader-toolbar">
            <div className="breadcrumb"><button className="mobile-menu" type="button" onClick={() => setLeftOpen(true)} aria-label="Abrir capítulos"><ListMusic size={18} /></button><span>O DOCUMENTO</span><span className="crumb-slash">/</span><strong>{currentChapter.title.toLocaleUpperCase('pt-BR')}</strong></div>
            <div className="reader-actions">
              <button className="reader-icon" type="button" onClick={() => setTextScale(Math.max(.88, +(textScale - .06).toFixed(2)))} aria-label="Diminuir fonte"><Minus size={16} /></button>
              <span className="font-size-label">A</span>
              <button className="reader-icon" type="button" onClick={() => setTextScale(Math.min(1.24, +(textScale + .06).toFixed(2)))} aria-label="Aumentar fonte"><Plus size={16} /></button>
              <span className="toolbar-divider" />
              <button className={`reader-icon ${settingsOpen ? 'selected' : ''}`} type="button" onClick={() => setSettingsOpen(!settingsOpen)} aria-label="Configurações de leitura"><Settings2 size={17} /></button>
            </div>
          </div>

          {settingsOpen && <div className="settings-popover">
            <div className="setting-row"><div><strong>Velocidade</strong><small>Ritmo da narração</small></div><select aria-label="Velocidade da narração" value={rate} onChange={(event) => { setRate(Number(event.target.value)); if (playing) startReading(chapterIndex, activeParagraph); }}><option value="0.75">0,75×</option><option value="0.9">0,9×</option><option value="1">Normal</option><option value="1.1">1,1×</option><option value="1.25">1,25×</option><option value="1.5">1,5×</option></select></div>
            <div className="setting-row"><div><strong>Voz</strong><small>{voices.length ? 'Disponível no dispositivo' : 'Carregando vozes…'}</small></div><select aria-label="Voz para leitura" value={voiceURI} onChange={(event) => { setVoiceURI(event.target.value); if (playing) startReading(chapterIndex, activeParagraph); }}><option value="">Português disponível</option>{voices.map((voice) => <option key={voice.voiceURI} value={voice.voiceURI}>{voice.name} · {voice.lang}</option>)}</select></div>
            <p className="settings-note"><Volume2 size={14} /> Voz sintetizada no aparelho; o timbre depende do navegador e do sistema.</p>
          </div>}

          <div className="chapter-heading">
            <div className="chapter-kicker"><span>{currentChapter.id === 'referencias' ? 'REFERÊNCIAS' : `CAPÍTULO ${String(mainChapters.indexOf(currentChapter) + 1).padStart(2, '0')}`}</span><span className="heading-rule" /></div>
            <h2>{currentChapter.title}</h2>
            <div className="chapter-stats"><span><Clock3 size={14} /> {formatDuration(chapterWords)} de leitura</span><span><BookOpen size={14} /> {chapterContents.length} parágrafos</span></div>
          </div>

          {search.trim().length > 1 && <div className="search-panel" role="region" aria-label="Resultados da busca">
            <div className="search-panel-header"><span>{searchResults.length ? `${searchResults.length}${searchResults.length === 12 ? '+' : ''} resultado(s) para “${search}”` : `Nenhum resultado para “${search}”`}</span><button type="button" onClick={() => setSearch('')} aria-label="Limpar busca"><X size={16} /></button></div>
            {searchResults.map((hit, index) => <button className="search-result" type="button" key={`${hit.chapterIndex}-${hit.paragraphIndex}-${index}`} onClick={() => { selectChapter(hit.chapterIndex, hit.paragraphIndex); setSearch(''); document.getElementById(`paragraph-${hit.paragraphIndex}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }); }}><small>{hit.chapter}</small><span><Highlight text={hit.text.length > 170 ? `${hit.text.slice(0, 170)}…` : hit.text} query={search} /></span></button>)}
          </div>}

          <article className="reader-text" aria-label={`Texto: ${currentChapter.title}`}>
            {chapterContents.length === 0 ? <p className="empty-copy">Este capítulo não possui conteúdo de leitura.</p> : chapterContents.map((paragraph, index) => (
              <p id={`paragraph-${index}`} key={`${currentChapter.id}-${index}`} role="button" tabIndex={0} aria-label={`Selecionar parágrafo ${index + 1} para acompanhar a leitura`} className={`${activeParagraph === index && (playing || activeParagraph > 0) ? 'reading-now' : ''} ${paragraph.startsWith('•') ? 'source-bullet' : ''}`} onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); if (playing) startReading(chapterIndex, index); else setActiveParagraph(index); } }} onClick={() => { if (playing) startReading(chapterIndex, index); else setActiveParagraph(index); }}>
                <Highlight text={paragraph} query={search} />
              </p>
            ))}
          </article>

          <div className="chapter-endnote"><span className="endnote-symbol">✳</span><span>Permita-se um instante de silêncio antes de seguir.</span></div>
          <div className="chapter-pagination"><button type="button" onClick={() => selectChapter(Math.max(0, chapterIndex - 1))} disabled={chapterIndex === 0}><ArrowLeft size={16} /><span>Capítulo anterior</span></button><button className="next-chapter" type="button" onClick={() => selectChapter(Math.min(chapters.length - 1, chapterIndex + 1))} disabled={chapterIndex >= chapters.length - 1}><span>Próximo capítulo</span><ArrowRight size={16} /></button></div>
        </section>

        <aside className="right-rail" aria-label="Ferramentas de leitura">
          <div className="search-box"><Search size={17} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Buscar no documento" aria-label="Buscar no documento" />{search && <button type="button" onClick={() => setSearch('')} aria-label="Limpar busca"><X size={14} /></button>}<kbd>/</kbd></div>
          <div className="rail-card rail-now-playing">
            <div className="rail-card-title"><span className="tiny-wave"><i /><i /><i /></span> EM ESCUTA</div>
            <h3>{currentChapter.title}</h3>
            <p>{playing ? (paused ? 'Leitura pausada' : 'A voz acompanha o texto') : 'Sua próxima pausa começa aqui'}</p>
            <div className="mini-progress"><span style={{ width: `${currentChapter.paragraphs.length ? Math.round(((activeParagraph + (playing ? 1 : 0)) / currentChapter.paragraphs.length) * 100) : 0}%` }} /></div>
            <div className="rail-progress-label"><span>Parágrafo {Math.min(activeParagraph + 1, currentChapter.paragraphs.length)} de {currentChapter.paragraphs.length}</span><span>{formatDuration(chapterWords)}</span></div>
            <button type="button" className="rail-play" onClick={togglePlayback}>{playing && !paused ? <Pause size={15} fill="currentColor" /> : <Play size={15} fill="currentColor" />}{playing && !paused ? 'Pausar leitura' : paused ? 'Retomar leitura' : 'Ouvir este capítulo'}</button>
          </div>
          <div className="rail-card listen-note"><div className="note-icon"><Headphones size={17} /></div><div><strong>Uma escuta tranquila</strong><p>Use fones, ajuste o ritmo e acompanhe cada trecho na página.</p></div></div>
          <div className="rail-card about-card"><p className="side-heading">SOBRE ESTE TEXTO</p><h3>{bookData.edition}</h3><p>Material das Equipes de Nossa Senhora. O texto é apresentado para leitura pessoal a partir do arquivo enviado.</p><button type="button" onClick={() => setMessage(bookData.sourceNote)} className="about-link">Ver nota do documento <ArrowRight size={14} /></button></div>
          <div className="keyboard-note"><span>ATALHOS</span><p><kbd>Espaço</kbd> reproduzir / pausar</p><p><kbd>←</kbd> <kbd>→</kbd> navegar trechos</p></div>
        </aside>
      </main>

      {message && <div className="toast" role="status"><span>{message}</span><button type="button" onClick={() => setMessage('')} aria-label="Fechar aviso"><X size={15} /></button></div>}

      <footer className="site-footer"><span>CARISMA, MÍSTICA E ESPIRITUALIDADE</span><span>Uma leitura no seu tempo <span className="footer-star">✳</span></span></footer>

      <div className="player-dock" role="region" aria-label="Controles de narração">
        <div className="dock-book"><div className="dock-cover">✳</div><div><strong>{currentChapter.title}</strong><span>Carisma, Mística e Espiritualidade</span></div></div>
        <div className="dock-controls">
          <div className="player-buttons"><IconButton label="Trecho anterior" onClick={() => jumpParagraph(-1)}><SkipBack size={17} /></IconButton><button type="button" className="big-play" onClick={togglePlayback} aria-label={playing && !paused ? 'Pausar narração' : 'Iniciar ou retomar narração'}>{playing && !paused ? <Pause size={17} fill="currentColor" /> : <Play size={17} fill="currentColor" />}</button><IconButton label="Próximo trecho" onClick={() => jumpParagraph(1)}><SkipForward size={17} /></IconButton></div>
          <div className="dock-timeline"><span>{String(activeParagraph + 1).padStart(2, '0')}</span><div className="timeline-track"><span style={{ width: `${currentChapter.paragraphs.length ? ((activeParagraph + 1) / currentChapter.paragraphs.length) * 100 : 0}%` }} /></div><span>{String(currentChapter.paragraphs.length).padStart(2, '0')}</span></div>
        </div>
        <div className="dock-options"><span className="dock-rate">{rate.toLocaleString('pt-BR')}×</span><button type="button" className="dock-settings" aria-label="Abrir configurações de leitura" onClick={() => { setSettingsOpen(true); document.querySelector('.reader-toolbar')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }}><Volume2 size={17} /></button></div>
      </div>
    </div>
  );
}

export default App;
