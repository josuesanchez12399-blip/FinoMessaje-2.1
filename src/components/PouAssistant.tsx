import React, { useEffect, useRef, useState } from 'react';
import type { TransportMode } from '../types';
import olaYPasaImg from '../assets/images/ola_y_pasa_1798215272676.jpg';

const POU_OLA_PASA_STORAGE_KEY = 'finomessage_pou_ola_pasa_v1';
const OLA_PASA_PHRASE = 'ola ola pasa pasa';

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
  const [olaPasaMode, setOlaPasaMode] = useState<boolean>(() => {
    try {
      return localStorage.getItem(POU_OLA_PASA_STORAGE_KEY) === '1';
    } catch {
      return false;
    }
  });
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
  const olaPasaRef = useRef(olaPasaMode);
  const mouthIntervalRef = useRef<number | null>(null);
  const mouthStopTimerRef = useRef<number | null>(null);
  const tipTimerRef = useRef<number | null>(null);

  useEffect(() => {
    olaPasaRef.current = olaPasaMode;
  }, [olaPasaMode]);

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
    return () => {
      if (mouthIntervalRef.current !== null) window.clearInterval(mouthIntervalRef.current);
      if (mouthStopTimerRef.current !== null) window.clearTimeout(mouthStopTimerRef.current);
      if (tipTimerRef.current !== null) window.clearTimeout(tipTimerRef.current);
    };
  }, []);

  const activateOlaPasa = () => {
    olaPasaRef.current = true;
    setOlaPasaMode(true);
    try {
      localStorage.setItem(POU_OLA_PASA_STORAGE_KEY, '1');
    } catch {
      // ignore
    }
    setGuideOpen(false);
    setMoodTitle(OLA_PASA_PHRASE);
    setAnswerText(OLA_PASA_PHRASE);
    pouSay(OLA_PASA_PHRASE, 5000, false);
  };

  const registerPouTap = (): boolean => {
    if (olaPasaRef.current) {
      pouSay(OLA_PASA_PHRASE, 3800, false);
      return true;
    }
    const next = tapCountRef.current + 1;
    if (next >= 20) {
      tapCountRef.current = 0;
      activateOlaPasa();
      return true;
    }
    tapCountRef.current = next;
    return false;
  };

  const tellDarkJokeInBubble = () => {
    if (registerPouTap()) return;
    const joke = getNextDarkJoke();
    pouSay(joke, 7500, true);
  };

  const openGuide = () => {
    if (olaPasaRef.current) {
      pouSay(OLA_PASA_PHRASE, 3800, false);
      return;
    }
    setBubbleVisible(false);
    setAnswerText('');
    setGuideOpen(true);
    animateMouth(1200);
  };

  if (hidden) return null;

  const showOfflineShortcut = inChatOffline && selectedTransport !== 'internet';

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
        </div>

        <button
          className={`pou-orb-btn${olaPasaMode ? ' ola-pasa-mode' : ''}${talkingActive ? ' talking' : ''}${
            mouthFrameOpen ? ' pou-talking' : ''
          }`}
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
          {olaPasaMode ? (
            <img
              className="pou-ola-pasa-img"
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
                mouthFrameOpen ? ' pou-talking' : ''
              }`}
              title="Tócame"
              onClick={() => {
                if (registerPouTap()) {
                  setMoodTitle(OLA_PASA_PHRASE);
                  setAnswerText(OLA_PASA_PHRASE);
                  animateMouth(1400);
                  return;
                }
                setMoodTitle('Humor negro de Pou');
                setAnswerText(getNextDarkJoke());
                animateMouth(1600);
              }}
            >
              {olaPasaMode ? (
                <img
                  className="pou-ola-pasa-img"
                  src={olaYPasaImg}
                  alt="La ola y la pasa con el plato"
                  referrerPolicy="no-referrer"
                />
              ) : (
                <>
                  <img className="pou-char-img idle-frame" src="/pou_idle.png" alt="Pou" />
                  <img className="pou-char-img talk-frame" src="/pou_talk.png" alt="" aria-hidden="true" />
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
