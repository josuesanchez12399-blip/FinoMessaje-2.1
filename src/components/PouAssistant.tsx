import React, { useEffect, useRef, useState } from 'react';
import type { TransportMode } from '../types';
import olaYPasaImg from '../assets/images/ola_y_pasa_1798215272676.jpg';

const POU_FART_MODE_STORAGE_KEY = 'finomessage_pou_fart_mode_v2';
const POU_KEEP_OLA_PASA_KEY = 'finomessage_pou_keep_ola_pasa_v1';
const POU_OLA_PASA_LEGACY_KEY = 'finomessage_pou_ola_pasa_v1';
const OLA_PASA_PHRASE = 'ola ola pasa pasa';
const EXPLOSION_SFX_URL = '/assets/aistudio/minecraft-explosion-meme-sound-effect_51632501.mp3';
const OLA_PASA_SONG_URL = '/assets/aistudio/ola-ola-pasa-pasa-funk_07c4a1ad.mp3';
const OLA_PASA_INTRO_URL = '/assets/aistudio/ola-ola-pasa-pasa-intro.mp3';
const FART_SFX_URL = '/assets/aistudio/perfect-fart_2c94897d.mp3';

export const POU_DARK_JOKES = [
  'Mido 1.80, leo literatura feminista y tomo matcha ozi ozi 🍵.',
  'Se fue la luz otra vez... tranquilo, al menos tus mensajes aquí siguen vivos, no como mi batería al 1%.',
  'El doctor me dijo que me quedan 3 meses de vida. Le pregunté si podía pagarle en cuotas y me dio 6 meses más.',
  '¿Cuál es la diferencia entre tu Wi-Fi y un fantasma? El fantasma al menos aparece de vez en cuando.',
  'Mi abuelo tenía el corazón de un león... y una prohibición permanente de volver al zoológico.',
  'La vida es como una caja de chocolates: dura mucho menos si eres diabético y la comes a escondidas.',
  'Dicen que el dinero no da la felicidad, pero prefiero llorar en un aire acondicionado cuando hay apagón.',
  '¿Por qué los cementerios tienen rejas? Porque la gente se muere por entrar.',
  'Hoy me levanté con ganas de trabajar... así que me volví a acostar hasta que se me pasara el susto.',
  'Mi ex me dijo que nunca encontraría a nadie como ella. Ojalá tenga razón, no quiero repetir la experiencia.',
  'Me dijeron "persigue tus sueños", así que apagué el despertador y seguí durmiendo.',
  'En mi casa siempre jugamos a las escondidas cuando se va la luz: el que pise un mueble pierde un dedo del pie.',
  'Doctor, ¿voy a vivir hasta los 90? — Depende, ¿fuma o toma? — No. — Entonces ¿para qué quiere vivir tanto?',
  'La paciencia es una virtud, excepto cuando esperas que vuelva la luz teniendo 2% de pila.',
  'No es que sea pesimista, es que soy optimista con demasiada experiencia en lunes.',
];

interface PouAssistantProps {
  hidden?: boolean;
  noAnim: boolean;
  inChatOffline: boolean;
  selectedTransport: TransportMode;
  bubbleSpeech: { text: string; showGuideBtn: boolean; seq: number } | null;
  onOpenSettings: () => void;
  onOpenOfflineModal: () => void;
  onHidePou?: () => void;
}

export const PouAssistant: React.FC<PouAssistantProps> = ({
  hidden = false,
  noAnim,
  inChatOffline,
  selectedTransport,
  bubbleSpeech,
  onOpenSettings,
  onOpenOfflineModal,
  onHidePou,
}) => {
  const [keepOlaPasa, setKeepOlaPasa] = useState<boolean>(() => {
    try {
      return localStorage.getItem(POU_KEEP_OLA_PASA_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [olaPasaMode, setOlaPasaMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem(POU_KEEP_OLA_PASA_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [fartMode, setFartMode] = useState<boolean>(() => {
    try {
      // Clear any stale legacy flags so fart sound only unlocks after completing Ola y Pasa
      localStorage.removeItem(POU_OLA_PASA_LEGACY_KEY);
      localStorage.removeItem('finomessage_pou_fart_mode_v1');
      return localStorage.getItem(POU_FART_MODE_STORAGE_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [exploding, setExploding] = useState(false);
  const [musicPlaying, setMusicPlaying] = useState(false);
  const [analyserActive, setAnalyserActive] = useState(false);
  const [bubbleVisible, setBubbleVisible] = useState(false);
  const [bubbleText, setBubbleText] = useState(
    'Mido 1.80, leo literatura feminista y tomo matcha ozi ozi 🍵'
  );
  const [showGuideBtn, setShowGuideBtn] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [moodTitle, setMoodTitle] = useState('Siempre a tu servicio');
  const [answerText, setAnswerText] = useState('');
  const [talkingActive, setTalkingActive] = useState(false);
  const [mouthFrameOpen, setMouthFrameOpen] = useState(false);

  const lastJokeIdxRef = useRef(-1);
  const tapCountRef = useRef(0);
  const keepOlaPasaRef = useRef(keepOlaPasa);
  const olaPasaRef = useRef(olaPasaMode);
  const fartModeRef = useRef(fartMode);
  const explodingRef = useRef(false);
  const mouthIntervalRef = useRef<number | null>(null);
  const mouthStopTimerRef = useRef<number | null>(null);
  const tipTimerRef = useRef<number | null>(null);
  const explodeTimerRef = useRef<number | null>(null);

  // Audio + live beat analyser refs (zero React re-renders per frame!)
  const explosionAudioRef = useRef<HTMLAudioElement | null>(null);
  const songAudioRef = useRef<HTMLAudioElement | null>(null);
  const introAudioRef = useRef<HTMLAudioElement | null>(null);
  const fartAudioRef = useRef<HTMLAudioElement | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const sourceConnectedRef = useRef(false);
  const bopRafRef = useRef<number | null>(null);
  const orbImgRef = useRef<HTMLImageElement | null>(null);
  const heroImgRef = useRef<HTMLImageElement | null>(null);
  const bopSideRef = useRef(1);
  const bopEnergyRef = useRef(0);
  const lastKickMsRef = useRef(0);
  const prevBassRef = useRef(0);

  useEffect(() => {
    keepOlaPasaRef.current = keepOlaPasa;
  }, [keepOlaPasa]);

  useEffect(() => {
    olaPasaRef.current = olaPasaMode;
  }, [olaPasaMode]);

  useEffect(() => {
    fartModeRef.current = fartMode;
  }, [fartMode]);

  // Draggable GPU translate3d offset
  const dockRef = useRef<HTMLDivElement | null>(null);
  const dragStateRef = useRef({
    startX: 0,
    startY: 0,
    baseX: 0,
    baseY: 0,
    offsetX: 0,
    offsetY: 0,
    isDragging: false,
  });

  const getNextDarkJoke = () => {
    if (lastJokeIdxRef.current === -1) {
      lastJokeIdxRef.current = 0;
      return POU_DARK_JOKES[0];
    }
    let idx = Math.floor(Math.random() * POU_DARK_JOKES.length);
    if (idx === lastJokeIdxRef.current) idx = (idx + 1) % POU_DARK_JOKES.length;
    lastJokeIdxRef.current = idx;
    return POU_DARK_JOKES[idx];
  };

  const resetBopTransform = () => {
    if (orbImgRef.current) orbImgRef.current.style.transform = '';
    if (heroImgRef.current) heroImgRef.current.style.transform = '';
  };

  const stopBopLoop = () => {
    if (bopRafRef.current !== null) {
      cancelAnimationFrame(bopRafRef.current);
      bopRafRef.current = null;
    }
    bopEnergyRef.current = 0;
    prevBassRef.current = 0;
    setAnalyserActive(false);
    resetBopTransform();
  };

  const startBopLoop = (useAnalyser: boolean) => {
    stopBopLoop();
    if (noAnim) return;
    setAnalyserActive(useAnalyser);
    if (!useAnalyser) return;

    const analyser = analyserRef.current;
    if (!analyser) {
      setAnalyserActive(false);
      return;
    }
    const bins = new Uint8Array(analyser.frequencyBinCount);
    const startAt = performance.now();

    const tick = (now: number) => {
      const audio = songAudioRef.current;
      if (!audio || audio.paused || audio.ended) {
        stopBopLoop();
        return;
      }

      analyser.getByteFrequencyData(bins);
      // Sub-bass & kick range drives the TikTok head bop
      let bassSum = 0;
      const bassCount = 8;
      for (let i = 0; i < bassCount; i++) bassSum += bins[i] || 0;
      const bass = bassSum / (bassCount * 255);

      const elapsedSec = (now - startAt) / 1000;
      const delta = bass - prevBassRef.current;
      prevBassRef.current = bass;

      if (delta > 0.065 && bass > 0.34 && now - lastKickMsRef.current > 180) {
        lastKickMsRef.current = now;
        bopSideRef.current *= -1;
        bopEnergyRef.current = Math.min(1.15, 0.92 + bass * 0.45);
      } else {
        bopEnergyRef.current *= 0.86;
      }

      // Exaggerated TikTok-style head bop synced to live bass kicks
      const groove = Math.sin(elapsedSec * Math.PI * 4.35) * 0.32;
      const e = bopEnergyRef.current;
      const side = bopSideRef.current;
      const ty = e * 16 + groove * 7.5;
      const tx = side * (e * 6.5) + groove * 4;
      const rot = side * (e * 17.5) + groove * 6.5;
      const scaleX = 1.12 + e * 0.18;
      const scaleY = 1.12 - e * 0.16 + Math.abs(groove) * 0.06;

      const t = `translate3d(${tx.toFixed(2)}px, ${ty.toFixed(2)}px, 0) rotate(${rot.toFixed(2)}deg) scale(${scaleX.toFixed(3)}, ${scaleY.toFixed(3)})`;
      if (orbImgRef.current) orbImgRef.current.style.transform = t;
      if (heroImgRef.current) heroImgRef.current.style.transform = t;

      bopRafRef.current = requestAnimationFrame(tick);
    };

    bopRafRef.current = requestAnimationFrame(tick);
  };

  const animateMouth = (durationMs = 1500) => {
    if (noAnim) return;
    if (mouthIntervalRef.current !== null) window.clearInterval(mouthIntervalRef.current);
    if (mouthStopTimerRef.current !== null) window.clearTimeout(mouthStopTimerRef.current);
    let open = true;
    setTalkingActive(true);
    setMouthFrameOpen(true);
    mouthIntervalRef.current = window.setInterval(() => {
      open = !open;
      setMouthFrameOpen(open);
    }, 150);
    mouthStopTimerRef.current = window.setTimeout(() => {
      if (mouthIntervalRef.current !== null) {
        window.clearInterval(mouthIntervalRef.current);
        mouthIntervalRef.current = null;
      }
      setTalkingActive(false);
      setMouthFrameOpen(false);
    }, durationMs);
  };

  const pouSay = (text: string, duration = 3800, guideBtn = false) => {
    const finalText = olaPasaRef.current ? OLA_PASA_PHRASE : text;
    const finalGuideBtn = olaPasaRef.current ? false : guideBtn;
    setBubbleText(finalText);
    setShowGuideBtn(finalGuideBtn);
    setBubbleVisible(true);
    animateMouth(Math.min(2200, Math.max(900, finalText.length * 26)));
    if (tipTimerRef.current !== null) window.clearTimeout(tipTimerRef.current);
    tipTimerRef.current = window.setTimeout(() => setBubbleVisible(false), duration);
  };

  const playFartSfx = () => {
    try {
      let sfx = fartAudioRef.current;
      if (!sfx) {
        sfx = new Audio(FART_SFX_URL);
        sfx.preload = 'auto';
        sfx.volume = 0.95;
        fartAudioRef.current = sfx;
      }
      sfx.currentTime = 0;
      sfx.play().catch(() => {});
    } catch {
      // ignore
    }
  };

  const playOlaPasaIntroOnly = () => {
    if (typeof window === 'undefined') return;
    try {
      songAudioRef.current?.pause();
    } catch {
      // ignore
    }
    let intro = introAudioRef.current;
    if (!intro) {
      intro = new Audio(OLA_PASA_INTRO_URL);
      intro.preload = 'auto';
      intro.volume = 0.96;
      intro.onended = () => {
        setMusicPlaying(false);
        stopBopLoop();
      };
      intro.onpause = () => {
        if (!intro || intro.ended) return;
        setMusicPlaying(false);
        stopBopLoop();
      };
      introAudioRef.current = intro;
    }
    try {
      intro.currentTime = 0;
    } catch {
      // ignore
    }
    setMusicPlaying(true);
    pouSay(OLA_PASA_PHRASE, 2600, false);
    intro.play().catch(() => {
      setMusicPlaying(false);
      stopBopLoop();
    });
  };

  const setKeepOlaPasaEnabled = (enabled: boolean, speak = true) => {
    keepOlaPasaRef.current = enabled;
    setKeepOlaPasa(enabled);
    try {
      if (enabled) localStorage.setItem(POU_KEEP_OLA_PASA_KEY, '1');
      else localStorage.removeItem(POU_KEEP_OLA_PASA_KEY);
    } catch {
      // ignore
    }
    try {
      songAudioRef.current?.pause();
      introAudioRef.current?.pause();
    } catch {
      // ignore
    }
    setMusicPlaying(false);
    stopBopLoop();

    if (enabled) {
      olaPasaRef.current = true;
      setOlaPasaMode(true);
      setMoodTitle(OLA_PASA_PHRASE);
      setAnswerText(OLA_PASA_PHRASE);
      if (speak) playOlaPasaIntroOnly();
    } else {
      olaPasaRef.current = false;
      setOlaPasaMode(false);
      setBubbleVisible(false);
      setMoodTitle('Siempre a tu servicio');
      setAnswerText('');
    }
  };

  const revertBackToPou = () => {
    setMusicPlaying(false);
    stopBopLoop();
    if (keepOlaPasaRef.current) {
      olaPasaRef.current = true;
      setOlaPasaMode(true);
      return;
    }
    olaPasaRef.current = false;
    setOlaPasaMode(false);
    fartModeRef.current = true;
    setFartMode(true);
    try {
      localStorage.removeItem(POU_OLA_PASA_LEGACY_KEY);
      localStorage.setItem(POU_FART_MODE_STORAGE_KEY, '1');
    } catch {
      // ignore
    }
    setBubbleVisible(false);
    setMoodTitle('Siempre a tu servicio');
    setAnswerText('');
  };

  const playOlaPasaSong = () => {
    if (typeof window === 'undefined') return;
    let song = songAudioRef.current;
    if (!song) {
      song = new Audio(OLA_PASA_SONG_URL);
      song.preload = 'auto';
      song.volume = 0.94;
      song.onended = () => {
        revertBackToPou();
      };
      song.onpause = () => {
        if (!song || song.ended) return;
        setMusicPlaying(false);
        stopBopLoop();
      };
      songAudioRef.current = song;
    }

    // Wire real Web Audio API analyser once for beat-synced head bop
    let hasAnalyser = false;
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        if (!audioCtxRef.current) {
          audioCtxRef.current = new AudioCtx();
        }
        const ctx = audioCtxRef.current;
        if (ctx.state === 'suspended') {
          ctx.resume().catch(() => {});
        }
        if (!sourceConnectedRef.current) {
          const source = ctx.createMediaElementSource(song);
          const analyser = ctx.createAnalyser();
          analyser.fftSize = 256;
          analyser.smoothingTimeConstant = 0.65;
          source.connect(analyser);
          analyser.connect(ctx.destination);
          analyserRef.current = analyser;
          sourceConnectedRef.current = true;
        }
        hasAnalyser = Boolean(analyserRef.current);
      }
    } catch {
      hasAnalyser = false;
    }

    try {
      song.currentTime = 0;
    } catch {
      // ignore
    }
    setMusicPlaying(true);
    pouSay(OLA_PASA_PHRASE, 12500, false);

    song
      .play()
      .then(() => {
        startBopLoop(hasAnalyser);
      })
      .catch(() => {
        setMusicPlaying(false);
        stopBopLoop();
      });
  };

  useEffect(() => {
    if (!bubbleSpeech) return;
    if (olaPasaRef.current) {
      pouSay(OLA_PASA_PHRASE, 3600, false);
    } else {
      pouSay(bubbleSpeech.text, 4400, bubbleSpeech.showGuideBtn);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bubbleSpeech?.seq]);

  useEffect(() => {
    const onExternalToggle = (ev: Event) => {
      const enabled = Boolean((ev as CustomEvent<{ enabled?: boolean }>).detail?.enabled);
      setKeepOlaPasaEnabled(enabled, false);
    };
    window.addEventListener('fino:pou-keep-ola-pasa', onExternalToggle);
    return () => {
      window.removeEventListener('fino:pou-keep-ola-pasa', onExternalToggle);
      if (mouthIntervalRef.current !== null) window.clearInterval(mouthIntervalRef.current);
      if (mouthStopTimerRef.current !== null) window.clearTimeout(mouthStopTimerRef.current);
      if (tipTimerRef.current !== null) window.clearTimeout(tipTimerRef.current);
      if (explodeTimerRef.current !== null) window.clearTimeout(explodeTimerRef.current);
      stopBopLoop();
      try {
        explosionAudioRef.current?.pause();
        songAudioRef.current?.pause();
        introAudioRef.current?.pause();
        fartAudioRef.current?.pause();
      } catch {
        // ignore
      }
      try {
        if (audioCtxRef.current && audioCtxRef.current.state !== 'closed') {
          audioCtxRef.current.close().catch(() => {});
        }
      } catch {
        // ignore
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const triggerExplosionThenOlaPasa = () => {
    if (explodingRef.current) return;
    explodingRef.current = true;
    setExploding(true);
    setBubbleVisible(false);
    setGuideOpen(false);

    // 1. Play Minecraft explosion sound effect
    try {
      const boom = new Audio(EXPLOSION_SFX_URL);
      boom.preload = 'auto';
      boom.volume = 0.96;
      explosionAudioRef.current = boom;
      boom.play().catch(() => {});
    } catch {
      // ignore audio errors
    }

    // Brief haptic punch on Android
    try {
      navigator.vibrate?.([90, 40, 140]);
    } catch {
      // ignore
    }

    // 2. After explosion blast peaks, reveal Ola y Pasa & drop the funk track + TikTok head bop!
    if (explodeTimerRef.current !== null) window.clearTimeout(explodeTimerRef.current);
    explodeTimerRef.current = window.setTimeout(() => {
      explodeTimerRef.current = null;
      explodingRef.current = false;
      setExploding(false);
      olaPasaRef.current = true;
      setOlaPasaMode(true);
      setMoodTitle(OLA_PASA_PHRASE);
      setAnswerText(OLA_PASA_PHRASE);
      playOlaPasaSong();
    }, 950);
  };

  const registerPouTap = (): boolean => {
    if (explodingRef.current) return true;
    if (olaPasaRef.current) {
      if (keepOlaPasaRef.current) {
        playOlaPasaIntroOnly();
      } else if (
        songAudioRef.current &&
        !songAudioRef.current.paused &&
        !songAudioRef.current.ended
      ) {
        pouSay(OLA_PASA_PHRASE, 3800, false);
      } else {
        playOlaPasaSong();
      }
      return true;
    }
    const next = tapCountRef.current + 1;
    if (next >= 20) {
      tapCountRef.current = 0;
      triggerExplosionThenOlaPasa();
      return true;
    }
    tapCountRef.current = next;
    if (fartModeRef.current) {
      playFartSfx();
    }
    return false;
  };

  const tellDarkJokeInBubble = () => {
    if (registerPouTap()) return;
    const joke = getNextDarkJoke();
    pouSay(joke, 7500, true);
  };

  const openGuide = () => {
    if (olaPasaRef.current && !keepOlaPasaRef.current) {
      if (!musicPlaying) playOlaPasaSong();
      else pouSay(OLA_PASA_PHRASE, 3800, false);
      return;
    }
    setBubbleVisible(false);
    setAnswerText(keepOlaPasaRef.current ? OLA_PASA_PHRASE : '');
    setGuideOpen(true);
    animateMouth(1200);
  };

  if (hidden) return null;

  const showOfflineShortcut = inChatOffline && selectedTransport !== 'internet';
  const bopFallbackClass =
    musicPlaying && !analyserActive && !noAnim ? ' head-bop-fallback' : '';

  return (
    <>
      {/* FLOATING INTERACTIVE POU ASSISTANT */}
      <div ref={dockRef} className="pou-fab-dock">
        <div className={`pou-speech-bubble${bubbleVisible ? ' visible' : ''}`}>
          <div>{olaPasaMode ? OLA_PASA_PHRASE : bubbleText}</div>
          {!olaPasaMode && showGuideBtn && (
            <button
              className="pou-bubble-guide-btn"
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                openGuide();
              }}
            >
              Abrir guía ›
            </button>
          )}
          {keepOlaPasa && olaPasaMode && (
            <button
              className="pou-bubble-guide-btn"
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                openGuide();
              }}
            >
              Cambiar a Pou ›
            </button>
          )}
        </div>

        <button
          className={`pou-orb-btn${olaPasaMode ? ' ola-pasa-mode' : ''}${
            exploding ? ' pou-exploding' : ''
          }${musicPlaying ? ' head-bop-active' : ''}${
            talkingActive && !musicPlaying ? ' talking' : ''
          }${mouthFrameOpen ? ' pou-talking' : ''}`}
          type="button"
          aria-label={olaPasaMode ? OLA_PASA_PHRASE : 'Asistente interactivo Pou'}
          onPointerDown={(e) => {
            const st = dragStateRef.current;
            st.isDragging = false;
            st.startX = e.clientX;
            st.startY = e.clientY;
            st.baseX = st.offsetX;
            st.baseY = st.offsetY;
            e.currentTarget.setPointerCapture(e.pointerId);
          }}
          onPointerMove={(e) => {
            if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
            const st = dragStateRef.current;
            const dx = e.clientX - st.startX;
            const dy = e.clientY - st.startY;
            if (Math.abs(dx) > 6 || Math.abs(dy) > 6) {
              st.isDragging = true;
              st.offsetX = Math.max(-(window.innerWidth - 96), Math.min(8, st.baseX + dx));
              st.offsetY = Math.max(-(window.innerHeight - 160), Math.min(56, st.baseY + dy));
              if (dockRef.current) {
                dockRef.current.style.transform = `translate3d(${st.offsetX}px, ${st.offsetY}px, 0)`;
              }
            }
          }}
          onPointerUp={(e) => {
            if (e.currentTarget.hasPointerCapture(e.pointerId)) {
              e.currentTarget.releasePointerCapture(e.pointerId);
            }
            if (!dragStateRef.current.isDragging) {
              tellDarkJokeInBubble();
            }
          }}
        >
          {exploding && (
            <span className="pou-boom-fx" aria-hidden="true">
              <span className="pou-boom-flash" />
              <span className="pou-boom-ring" />
              <span className="pou-boom-ring r2" />
              <span className="pou-boom-puff p1" />
              <span className="pou-boom-puff p2" />
              <span className="pou-boom-puff p3" />
              <span className="pou-boom-puff p4" />
              <span className="pou-boom-puff p5" />
              <span className="pou-boom-puff p6" />
              <span className="pou-boom-puff p7" />
              <span className="pou-boom-puff p8" />
            </span>
          )}

          {olaPasaMode ? (
            <img
              ref={orbImgRef}
              className={`pou-ola-pasa-img${bopFallbackClass}`}
              src={olaYPasaImg}
              alt="La ola y la pasa con el plato"
              referrerPolicy="no-referrer"
            />
          ) : (
            <>
              <img className="pou-char-img idle-frame" src="/pou_idle.png" alt="Pou asistente" />
              <img
                className="pou-char-img talk-frame"
                src="/pou_talk.png"
                alt=""
                aria-hidden="true"
              />
            </>
          )}
        </button>
      </div>

      {/* POU INTERACTIVE GUIDE MODAL */}
      <div
        className={`overlay-backdrop${guideOpen ? ' open' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-label={olaPasaMode ? OLA_PASA_PHRASE : 'Guía de Pou'}
        onClick={(e) => {
          if (e.target === e.currentTarget) setGuideOpen(false);
        }}
      >
        <div className="glass-sheet-card">
          <div className="sheet-header">
            <h2 className="sheet-title">{olaPasaMode ? OLA_PASA_PHRASE : 'Pou · Tu Guía'}</h2>
            <button
              className="icon-circle-btn glass-interactive"
              type="button"
              aria-label="Cerrar"
              onClick={() => setGuideOpen(false)}
            >
              <svg viewBox="0 0 24 24">
                <line x1="18" y1="6" x2="6" y2="18" />
                <line x1="6" y1="6" x2="18" y2="18" />
              </svg>
            </button>
          </div>

          <div className="pou-hero-stage">
            <div
              className={`pou-hero-avatar${olaPasaMode ? ' ola-pasa-mode' : ''}${
                musicPlaying ? ' head-bop-active' : ''
              }${mouthFrameOpen ? ' pou-talking' : ''}`}
              title="Tócame"
              onClick={() => {
                if (registerPouTap()) {
                  setMoodTitle(OLA_PASA_PHRASE);
                  setAnswerText(OLA_PASA_PHRASE);
                  return;
                }
                setMoodTitle('Humor negro de Pou');
                setAnswerText(getNextDarkJoke());
                animateMouth(1600);
              }}
            >
              {olaPasaMode ? (
                <img
                  ref={heroImgRef}
                  className={`pou-ola-pasa-img${bopFallbackClass}`}
                  src={olaYPasaImg}
                  alt="La ola y la pasa con el plato"
                  referrerPolicy="no-referrer"
                />
              ) : (
                <>
                  <img className="pou-char-img idle-frame" src="/pou_idle.png" alt="Pou" />
                  <img
                    className="pou-char-img talk-frame"
                    src="/pou_talk.png"
                    alt=""
                    aria-hidden="true"
                  />
                </>
              )}
            </div>
            <div className="pou-hero-text">
              <h3>{olaPasaMode ? OLA_PASA_PHRASE : moodTitle}</h3>
              <p>
                {olaPasaMode
                  ? OLA_PASA_PHRASE
                  : 'Tócame para un chiste de humor negro o elige una ayuda abajo.'}
              </p>
            </div>
          </div>

          {(olaPasaMode || answerText) && (
            <div className="pou-guide-answer">{olaPasaMode ? OLA_PASA_PHRASE : answerText}</div>
          )}

          {olaPasaMode && keepOlaPasa && (
            <div className="pou-guide-chips">
              <button
                type="button"
                className="pou-guide-btn glass-interactive"
                onClick={() => playOlaPasaIntroOnly()}
              >
                <span>Reproducir "ola ola pasa pasa"</span>
                <span>▶</span>
              </button>
              <button
                type="button"
                className="pou-guide-btn glass-interactive"
                onClick={() => setKeepOlaPasaEnabled(false, false)}
              >
                <span>Volver al Pou normal</span>
                <span>›</span>
              </button>
            </div>
          )}

          {!olaPasaMode && (
            <div className="pou-guide-chips">
              <button
                type="button"
                className="pou-guide-btn glass-interactive"
                onClick={() => {
                  setMoodTitle('Datos de Pou');
                  setAnswerText('Mido 1.80, leo literatura feminista y tomo matcha ozi ozi 🍵.');
                  animateMouth(1600);
                }}
              >
                <span>Preséntate, Pou</span>
                <span>›</span>
              </button>

              <button
                type="button"
                className="pou-guide-btn glass-interactive"
                onClick={() => {
                  setMoodTitle('Humor negro de Pou');
                  setAnswerText(getNextDarkJoke());
                  animateMouth(1600);
                }}
              >
                <span>Contar chiste de humor negro</span>
                <span>›</span>
              </button>

              <button
                type="button"
                className="pou-guide-btn glass-interactive"
                onClick={() => setKeepOlaPasaEnabled(true, true)}
              >
                <span>Dejar fija a la ola y la pasa (solo "ola ola pasa pasa")</span>
                <span>›</span>
              </button>

              <button
                type="button"
                className="pou-guide-btn glass-interactive"
                onClick={() => {
                  setAnswerText(
                    'Elige Online, Bluetooth o Hotspot, pon tu nombre y un código como "sala123".'
                  );
                  animateMouth(1400);
                }}
              >
                <span>¿Cómo entrar Online o por Hotspot?</span>
                <span>›</span>
              </button>

              <button
                type="button"
                className="pou-guide-btn glass-interactive"
                onClick={() => {
                  setAnswerText(
                    'En el chat toca el ícono de carita para abrir Stickers y pulsa "+ Crear Sticker". Tu perfil (banner y foto) funciona sin internet.'
                  );
                  animateMouth(1400);
                }}
              >
                <span>Crear stickers y personalizar mi perfil</span>
                <span>›</span>
              </button>

              <button
                type="button"
                className="pou-guide-btn glass-interactive"
                onClick={() => {
                  setAnswerText(
                    'Abre Configuración (engranaje) y pulsa "Ultra Rápido" en Ajustes Gráficos para eliminar todo el lag.'
                  );
                  animateMouth(1400);
                }}
              >
                <span>Optimizar para celular gama baja</span>
                <span>›</span>
              </button>

              <button
                type="button"
                className="pou-guide-btn glass-interactive"
                onClick={() => {
                  setGuideOpen(false);
                  onOpenSettings();
                }}
              >
                <span>Abrir Configuración y Temas</span>
                <span>›</span>
              </button>

              {showOfflineShortcut && (
                <button
                  type="button"
                  className="pou-guide-btn glass-interactive"
                  onClick={() => {
                    setGuideOpen(false);
                    onOpenOfflineModal();
                  }}
                >
                  <span>Abrir conexión Bluetooth / Hotspot</span>
                  <span>›</span>
                </button>
              )}

              {onHidePou && (
                <button
                  type="button"
                  className="pou-guide-btn glass-interactive"
                  onClick={() => {
                    setGuideOpen(false);
                    onHidePou();
                  }}
                >
                  <span>Ocultar a Pou (puedes mostrarlo en el menú ⋮)</span>
                  <span>›</span>
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </>
  );
};
