import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { PartyGameId, ProfileData } from '../types';
import { CLIENT_ID } from '../utils/media';
import { ChessGame, type ChessSyncEvent } from './ChessGame';
import { LudoGame, type LudoSyncEvent } from './LudoGame';
import { VIDEO_FILTER_PRESETS, type VideoFilterId } from '../services/videoFilters';
import { VOICE_EFFECT_PRESETS, type VoiceEffectId } from '../services/voiceEffects';

const WORDLE_BY_LEN: Record<number, string[]> = {
  4: [
    'CASA', 'LUNA', 'SOLO', 'VIDA', 'AMOR', 'GATO', 'PATO', 'LAGO', 'FLOR', 'NUBE',
    'FOCO', 'RAYO', 'MAPA', 'MESA', 'SOPA', 'CAFE', 'VINO', 'AGUA', 'LOBO', 'OSOS',
    'PELO', 'MANO', 'DEDO', 'ROJO', 'AZUL', 'GRIS', 'TREN', 'AUTO', 'BOTE', 'ARCO',
    'PICO', 'PIEL', 'BESO', 'RISA', 'CAMA', 'VASO', 'TAZA', 'PESO', 'PUMA', 'RANA',
    'NIÑO', 'PISO', 'HOJA', 'RAMA', 'DADO', 'JUGO', 'MIEL', 'LEON', 'TORO', 'VACA',
  ].map((w) => w.toUpperCase()).filter((w) => w.length === 4),
  5: [
    'PLAZA', 'NOCHE', 'CIELO', 'FUEGO', 'MUNDO', 'LIBRO', 'AMIGO', 'LUCHA', 'PLAYA', 'NIEVE',
    'VERDE', 'NEGRO', 'CAMPO', 'PERRO', 'GATOS', 'TIGRE', 'NUBES', 'LLAVE', 'RELOJ', 'PIANO',
    'CANTO', 'BAILE', 'SUEÑO', 'RISAS', 'CARTA', 'TORRE', 'BARCO', 'TREN', 'VOLAR', 'SALTO',
    'MAGIA', 'PODER', 'HUEVO', 'QUESO', 'DULCE', 'FRUTA', 'MANGO', 'LIMON', 'FLORA', 'ROBLE',
    'MONTE', 'SELVA', 'BRAVO', 'SUAVE', 'CALOR', 'VIEJO', 'JOVEN', 'MODOS', 'AUDIO', 'VIDEO',
    'CLAVE', 'JUEGO', 'GRUPO', 'SALON', 'SILLA', 'MESAS', 'PORTA', 'RUEDA', 'SOLAR', 'LUNAR',
    'RADIO', 'MOTOR', 'TEXTO', 'FORMA', 'GRITO', 'SALUD', 'CLARO', 'BRISA', 'FONDO',
  ].filter((w) => w.length === 5),
  6: [
    'CAMINO', 'TIEMPO', 'MUSICA', 'PUENTE', 'BOSQUE', 'VERANO', 'PIEDRA', 'SOMBRA',
    'JARDIN', 'ESPEJO', 'CUENTO', 'FIESTA', 'REGALO', 'PELOTA', 'TIGRES', 'PATIOS', 'BAILES',
    'FRUTAS', 'FLORES', 'ARROYO', 'MONEDA', 'CIUDAD', 'PUERTO', 'BRILLO', 'VUELOS', 'CORONA',
    'ESCUDO', 'SONIDO', 'IMAGEN', 'FUENTE', 'COLINA', 'AMIGOS', 'LLUVIA', 'VIENTO', 'TRUENO',
    'COMETA', 'VOLCAN', 'PASTOR', 'ZORROS', 'GRANJA', 'SALUDO', 'TESORO', 'CUADRO', 'PERLAS',
  ].map((w) => w.toUpperCase()).filter((w) => w.length === 6),
  7: [
    'VENTANA', 'PLANETA', 'FAMILIA', 'MOMENTO', 'CAMPANA', 'CANCION', 'DESAFIO', 'TESOROS',
    'MONTAÑA', 'PALACIO', 'CORAZON', 'VOLADOR', 'CAMINAR', 'CRISTAL', 'ENIGMAS', 'GALAXIA',
    'HEROICO', 'IMPERIO', 'JUGADOR', 'LEYENDA', 'MEMORIA', 'NARANJA', 'PINTURA', 'QUIMICA',
    'RESCATE', 'SECRETO', 'VALORES', 'ZAPATOS', 'ANIMADO', 'ESTUDIO', 'MERCADO', 'SONRISA',
  ].map((w) => w.toUpperCase()).filter((w) => w.length === 7),
  8: [
    'AVENTURA', 'ELEFANTE', 'MARIPOSA', 'CARNAVAL', 'PIRAMIDE', 'ESCALERA', 'ORQUESTA', 'DIAMANTE',
    'FANTASIA', 'INVIERNO', 'JARDINES', 'MELODIAS', 'PARAGUAS', 'PINGUINO', 'VOLCANES', 'CREACION',
    'DESTELLO', 'GALAXIAS', 'HECHIZOS', 'IMAGINAR', 'JUVENTUD', 'LINTERNA', 'MONTAÑAS', 'OCEANICO',
    'PATRULLA', 'RECUERDO', 'SONRISAS', 'TORMENTA', 'VICTORIA', 'SILENCIO', 'MAESTROS', 'GUITARRA',
  ].map((w) => w.toUpperCase()).filter((w) => w.length === 8),
};

const pickWordForLen = (len: number): string => {
  const pool = WORDLE_BY_LEN[len] || WORDLE_BY_LEN[5];
  return pool[Math.floor(Math.random() * pool.length)];
};

const HANGMAN_WORDS: { word: string; hint: string }[] = [
  { word: 'GUITARRA', hint: 'Instrumento musical de cuerdas' },
  { word: 'ASTRONAUTA', hint: 'Explora el espacio exterior' },
  { word: 'CHOCOLATE', hint: 'Dulce hecho de cacao' },
  { word: 'MARIPOSA', hint: 'Insecto con alas de colores' },
  { word: 'TELEVISION', hint: 'Pantalla para ver series y noticias' },
  { word: 'DINOSAURIO', hint: 'Reptil gigante prehistórico' },
  { word: 'BIBLIOTECA', hint: 'Lugar lleno de libros' },
  { word: 'PLANETA', hint: 'Cuerpo celeste que orbita una estrella' },
  { word: 'VOLCAN', hint: 'Montaña que expulsa lava' },
  { word: 'RELAMPAGO', hint: 'Luz intensa durante una tormenta' },
  { word: 'SUBMARINO', hint: 'Nave que viaja bajo el mar' },
  { word: 'CARNAVAL', hint: 'Fiesta con disfraces y música' },
  { word: 'PIRAMIDE', hint: 'Monumento antiguo de Egipto' },
  { word: 'CAMALEON', hint: 'Lagarto que cambia de color' },
  { word: 'PINGUINO', hint: 'Ave que nada pero no vuela' },
  { word: 'LABERINTO', hint: 'Caminos confusos con salida oculta' },
  { word: 'HELICOPTERO', hint: 'Aeronave con hélices arriba' },
  { word: 'MURCIELAGO', hint: 'Único mamífero que vuela' },
  { word: 'ORQUESTA', hint: 'Grupo grande de músicos' },
  { word: 'ESCALERA', hint: 'Sirve para subir pisos' },
];

const MILLIONAIRE_QUESTIONS: { q: string; options: [string, string, string, string]; answer: number }[] = [
  { q: '¿Cuál es el planeta más grande del sistema solar?', options: ['Marte', 'Júpiter', 'Saturno', 'Venus'], answer: 1 },
  { q: '¿Qué océano es el más extenso de la Tierra?', options: ['Atlántico', 'Índico', 'Pacífico', 'Ártico'], answer: 2 },
  { q: '¿Cuántos lados tiene un hexágono?', options: ['5', '6', '7', '8'], answer: 1 },
  { q: '¿En qué continente está Egipto?', options: ['Asia', 'África', 'Europa', 'América'], answer: 1 },
  { q: '¿Qué gas respiran las plantas para la fotosíntesis?', options: ['Oxígeno', 'Helio', 'Dióxido de carbono', 'Nitrógeno'], answer: 2 },
  { q: '¿Quién pintó la Mona Lisa?', options: ['Van Gogh', 'Picasso', 'Da Vinci', 'Dalí'], answer: 2 },
  { q: '¿Cuál es el metal más ligero de estos?', options: ['Hierro', 'Plomo', 'Aluminio', 'Oro'], answer: 2 },
  { q: '¿Cuál es el río más caudaloso del mundo?', options: ['Nilo', 'Amazonas', 'Misisipi', 'Sena'], answer: 1 },
  { q: '¿Cuántos segundos hay en un minuto y medio?', options: ['60', '75', '90', '120'], answer: 2 },
  { q: '¿Qué instrumento mide la temperatura?', options: ['Barómetro', 'Termómetro', 'Altímetro', 'Velocímetro'], answer: 1 },
  { q: '¿Cuál es la capital de Japón?', options: ['Seúl', 'Pekín', 'Tokio', 'Kioto'], answer: 2 },
  { q: '¿Cuál es el animal terrestre más rápido?', options: ['León', 'Guepardo', 'Caballo', 'Lobo'], answer: 1 },
  { q: '¿En qué año llegó el ser humano a la Luna?', options: ['1965', '1969', '1972', '1975'], answer: 1 },
  { q: '¿Cuántos huesos tiene aproximadamente un adulto?', options: ['106', '206', '306', '406'], answer: 1 },
  { q: '¿Cuál es el elemento químico "O"?', options: ['Oro', 'Oxígeno', 'Osmio', 'Plata'], answer: 1 },
  { q: '¿Qué país tiene forma de bota?', options: ['España', 'Grecia', 'Italia', 'Portugal'], answer: 2 },
  { q: '¿Cuántos colores clásicos tiene el arcoíris?', options: ['5', '6', '7', '9'], answer: 2 },
  { q: '¿Qué deporte usa una red y un balón que no debe caer?', options: ['Fútbol', 'Voleibol', 'Béisbol', 'Golf'], answer: 1 },
  { q: '¿Quién escribió "Don Quijote de la Mancha"?', options: ['Cervantes', 'Shakespeare', 'Borges', 'Neruda'], answer: 0 },
  { q: '¿Cuántos continentes existen tradicionalmente?', options: ['4', '5', '6', '7'], answer: 2 },
  { q: '¿Qué órgano bombea sangre por el cuerpo?', options: ['Hígado', 'Pulmón', 'Corazón', 'Riñón'], answer: 2 },
  { q: '¿Cuál es la montaña más alta del mundo?', options: ['Aconcagua', 'Everest', 'Kilimanjaro', 'Fuji'], answer: 1 },
  { q: '¿En qué mes suele celebrarse Halloween?', options: ['Septiembre', 'Octubre', 'Noviembre', 'Diciembre'], answer: 1 },
  { q: '¿Qué planeta es conocido como el planeta rojo?', options: ['Mercurio', 'Venus', 'Marte', 'Saturno'], answer: 2 },
  { q: '¿Cuántos minutos tiene una hora y cuarto?', options: ['65', '70', '75', '85'], answer: 2 },
  { q: '¿Qué animal es el mamífero más grande del mundo?', options: ['Elefante', 'Ballena azul', 'Jirafa', 'Tiburón blanco'], answer: 1 },
  { q: '¿Cuál es el idioma con más hablantes nativos?', options: ['Inglés', 'Chino mandarín', 'Francés', 'Alemán'], answer: 1 },
  { q: '¿Qué tecla suele borrar hacia la izquierda?', options: ['Enter', 'Shift', 'Backspace', 'Alt'], answer: 2 },
];

const KEY_ROWS = [
  ['Q', 'W', 'E', 'R', 'T', 'Y', 'U', 'I', 'O', 'P'],
  ['A', 'S', 'D', 'F', 'G', 'H', 'J', 'K', 'L', 'Ñ'],
  ['ENTER', 'Z', 'X', 'C', 'V', 'B', 'N', 'M', '⌫'],
];

const HANGMAN_KEYS = 'ABCDEFGHIJKLMNÑOPQRSTUVWXYZ'.split('');

const PARTY_TITLES: Record<PartyGameId, string> = {
  wordle: 'Wordle Español',
  hangman: 'Ahorcado (Turnos)',
  millionaire: 'Adivinanzas Millonarias',
  chess: 'Ajedrez',
  ludo: 'Ludo',
};

function normalizeWord(w: string): string {
  return w.toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-ZÑ]/g, '');
}

function evalWordleRow(guess: string, target: string): ('correct' | 'present' | 'absent')[] {
  const len = target.length;
  const res: ('correct' | 'present' | 'absent')[] = Array(len).fill('absent');
  const pool = target.split('');
  for (let i = 0; i < len; i++) {
    if (guess[i] === pool[i]) {
      res[i] = 'correct';
      pool[i] = '_';
    }
  }
  for (let i = 0; i < len; i++) {
    if (res[i] === 'correct') continue;
    const idx = pool.indexOf(guess[i]);
    if (idx !== -1) {
      res[i] = 'present';
      pool[idx] = '_';
    }
  }
  return res;
}

export interface PartyEventPacket {
  gameId: PartyGameId;
  senderId: string;
  senderName: string;
  payload: Record<string, unknown>;
  seq: number;
}

interface PartyGamesModalProps {
  open: boolean;
  gameId: PartyGameId | null;
  roomCode: string;
  myName: string;
  roomPeers: ProfileData[];
  inCall?: boolean;
  isMicMuted?: boolean;
  isCamOff?: boolean;
  videoFilter?: VideoFilterId;
  voiceEffect?: VoiceEffectId;
  onToggleMic?: () => void;
  onToggleCam?: () => void;
  onChangeVideoFilter?: (filter: VideoFilterId) => void;
  onChangeVoiceEffect?: (effect: VoiceEffectId) => void;
  latestEvent: PartyEventPacket | null;
  onSendPartyEvent: (gameId: PartyGameId, payload: Record<string, unknown>) => void;
  onSwitchGame: (gameId: PartyGameId) => void;
  onClose: () => void;
}

export const PartyGamesModal: React.FC<PartyGamesModalProps> = ({
  open,
  gameId,
  roomCode,
  myName,
  roomPeers,
  inCall = false,
  isMicMuted = false,
  isCamOff = false,
  videoFilter = 'none',
  voiceEffect = 'normal',
  onToggleMic,
  onToggleCam,
  onChangeVideoFilter,
  onChangeVoiceEffect,
  latestEvent,
  onSendPartyEvent,
  onSwitchGame,
  onClose,
}) => {
  const [maxPlayers, setMaxPlayers] = useState<number>(Math.min(8, Math.max(1, roomPeers.length + 1)));
  const [callDrawer, setCallDrawer] = useState<'none' | 'filters' | 'voice'>('none');

  // ===== WORDLE STATE (CONFIGURABLE LENGTH & ATTEMPTS) =====
  const [wordleLen, setWordleLen] = useState<number>(5);
  const [wordleMaxAttempts, setWordleMaxAttempts] = useState<number>(6);
  const [wordleConfiguring, setWordleConfiguring] = useState<boolean>(false);
  const [wordleTarget, setWordleTarget] = useState<string>(() => pickWordForLen(5));
  const [wordleGuesses, setWordleGuesses] = useState<string[]>([]);
  const [wordleDraft, setWordleDraft] = useState<string>('');
  const [wordleStatus, setWordleStatus] = useState<'playing' | 'won' | 'lost'>('playing');
  const [wordleScores, setWordleScores] = useState<Record<string, { name: string; tries: number; won: boolean }>>({});
  const [wordleNotice, setWordleNotice] = useState<string>('');
  const [wordleShake, setWordleShake] = useState<boolean>(false);
  const [wordleMode, setWordleMode] = useState<'solo' | 'duo' | 'party'>(() =>
    roomPeers.length >= 2 ? 'party' : roomPeers.length === 1 ? 'duo' : 'solo'
  );
  const [wordleStreak, setWordleStreak] = useState<number>(0);

  // ===== HANGMAN STATE (TURN-BASED) =====
  const [hmIdx, setHmIdx] = useState<number>(() => Math.floor(Math.random() * HANGMAN_WORDS.length));
  const [hmGuessed, setHmGuessed] = useState<string[]>([]);
  const [hmScore, setHmScore] = useState<Record<string, { name: string; pts: number }>>({});
  const [hmTurnIdx, setHmTurnIdx] = useState<number>(0);

  // ===== CHESS / LUDO PASSTHROUGH =====
  const [chessEvent, setChessEvent] = useState<{ payload: ChessSyncEvent; seq: number } | null>(null);
  const [ludoEvent, setLudoEvent] = useState<{ payload: LudoSyncEvent; seq: number } | null>(null);

  // ===== MILLIONAIRE STATE =====
  const [milQIdx, setMilQIdx] = useState<number>(() => Math.floor(Math.random() * MILLIONAIRE_QUESTIONS.length));
  const [milRound, setMilRound] = useState<number>(1);
  const [milVotes, setMilVotes] = useState<Record<string, { name: string; opt: number }>>({});
  const [milScores, setMilScores] = useState<Record<string, { name: string; pts: number }>>({});
  const [milRevealed, setMilRevealed] = useState<boolean>(false);
  const [milTimeLeft, setMilTimeLeft] = useState<number>(15);
  const [milWinner, setMilWinner] = useState<{ id: string; name: string; pts: number } | null>(null);
  const milAutoNextRef = useRef<number | null>(null);
  const milResolvedRoundRef = useRef<number>(0);

  const [isFs, setIsFs] = useState<boolean>(
    () => typeof document !== 'undefined' && Boolean(document.fullscreenElement)
  );

  useEffect(() => {
    const onFs = () => setIsFs(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);

  const toggleFullscreen = () => {
    if (document.fullscreenElement) {
      document.exitFullscreen?.().catch(() => {});
    } else {
      document.documentElement.requestFullscreen?.().catch(() => {});
    }
  };

  const safeName = (myName || 'Tú').slice(0, 18);
  const connectedPlayersCount = Math.min(8, Math.max(1, roomPeers.length + 1));

  const startNewWordle = useCallback((broadcast: boolean, customLen?: number, customAttempts?: number) => {
    const targetLen = customLen ?? wordleLen;
    const targetMax = customAttempts ?? wordleMaxAttempts;
    const word = pickWordForLen(targetLen);
    setWordleLen(targetLen);
    setWordleMaxAttempts(targetMax);
    setWordleTarget(word);
    setWordleGuesses([]);
    setWordleDraft('');
    setWordleStatus('playing');
    setWordleScores({});
    setWordleNotice('');
    setWordleConfiguring(false);
    if (broadcast && wordleMode !== 'solo') {
      onSendPartyEvent('wordle', {
        type: 'new_round',
        word,
        wordLen: targetLen,
        maxAttempts: targetMax,
      });
    }
  }, [onSendPartyEvent, wordleMode, wordleLen, wordleMaxAttempts]);

  const startNewHangman = useCallback((broadcast: boolean) => {
    const idx = Math.floor(Math.random() * HANGMAN_WORDS.length);
    setHmIdx(idx);
    setHmGuessed([]);
    setHmTurnIdx(0);
    if (broadcast) {
      onSendPartyEvent('hangman', { type: 'new_word', idx });
    }
  }, [onSendPartyEvent]);

  const startNewMillionaireMatch = useCallback((broadcast: boolean) => {
    const qIdx = Math.floor(Math.random() * MILLIONAIRE_QUESTIONS.length);
    milResolvedRoundRef.current = 0;
    setMilQIdx(qIdx);
    setMilRound(1);
    setMilVotes({});
    setMilScores({ [CLIENT_ID]: { name: safeName, pts: 0 } });
    setMilRevealed(false);
    setMilTimeLeft(15);
    setMilWinner(null);
    if (broadcast) {
      onSendPartyEvent('millionaire', { type: 'reset', qIdx, round: 1 });
    }
  }, [onSendPartyEvent, safeName]);

  const advanceMillionaireRound = useCallback((broadcast: boolean) => {
    const nextQ = (milQIdx + 1 + Math.floor(Math.random() * 5)) % MILLIONAIRE_QUESTIONS.length;
    const nextRound = milRound + 1;
    setMilQIdx(nextQ);
    setMilRound(nextRound);
    setMilVotes({});
    setMilRevealed(false);
    setMilTimeLeft(15);
    if (broadcast) {
      onSendPartyEvent('millionaire', { type: 'next_q', qIdx: nextQ, round: nextRound });
    }
  }, [milQIdx, milRound, onSendPartyEvent]);

  // Handle incoming room party events
  useEffect(() => {
    if (!latestEvent || !open) return;
    const { gameId: evGame, senderId, senderName, payload } = latestEvent;

    if (evGame === 'wordle') {
      if (payload.type === 'new_round' && typeof payload.word === 'string') {
        const clean = normalizeWord(payload.word);
        const len = typeof payload.wordLen === 'number' ? Math.max(4, Math.min(8, payload.wordLen)) : Math.max(4, Math.min(8, clean.length));
        const maxAtt = typeof payload.maxAttempts === 'number' ? Math.max(4, Math.min(10, payload.maxAttempts)) : 6;
        setWordleLen(len);
        setWordleMaxAttempts(maxAtt);
        setWordleTarget(clean.slice(0, len));
        setWordleGuesses([]);
        setWordleDraft('');
        setWordleStatus('playing');
        setWordleScores({});
        setWordleConfiguring(false);
      } else if (payload.type === 'progress') {
        setWordleScores((prev) => ({
          ...prev,
          [senderId]: {
            name: senderName || 'Jugador',
            tries: Number(payload.tries) || 1,
            won: Boolean(payload.won),
          },
        }));
      }
      return;
    }

    if (evGame === 'chess') {
      setChessEvent({ payload: payload as unknown as ChessSyncEvent, seq: latestEvent.seq });
      return;
    }

    if (evGame === 'ludo') {
      setLudoEvent({ payload: payload as unknown as LudoSyncEvent, seq: latestEvent.seq });
      return;
    }

    if (evGame === 'hangman') {
      if (payload.type === 'new_word' && typeof payload.idx === 'number') {
        setHmIdx(Math.abs(payload.idx) % HANGMAN_WORDS.length);
        setHmGuessed([]);
        setHmTurnIdx(0);
      } else if (payload.type === 'guess' && typeof payload.letter === 'string') {
        const ch = payload.letter.toUpperCase();
        setHmGuessed((prev) => (prev.includes(ch) ? prev : [...prev, ch]));
        if (typeof payload.nextTurnIdx === 'number') {
          setHmTurnIdx(payload.nextTurnIdx);
        }
        if (payload.correct) {
          setHmScore((prev) => ({
            ...prev,
            [senderId]: {
              name: senderName || 'Jugador',
              pts: (prev[senderId]?.pts || 0) + 1,
            },
          }));
        }
      } else if (payload.type === 'win') {
        setHmScore((prev) => ({
          ...prev,
          [senderId]: {
            name: senderName || 'Jugador',
            pts: (prev[senderId]?.pts || 0) + 1,
          },
        }));
      }
      return;
    }

    if (evGame === 'millionaire') {
      if (payload.type === 'reset' && typeof payload.qIdx === 'number') {
        milResolvedRoundRef.current = 0;
        setMilQIdx(Math.abs(payload.qIdx) % MILLIONAIRE_QUESTIONS.length);
        setMilRound(1);
        setMilVotes({});
        setMilScores({});
        setMilRevealed(false);
        setMilTimeLeft(15);
        setMilWinner(null);
      } else if (payload.type === 'next_q' && typeof payload.qIdx === 'number') {
        setMilQIdx(Math.abs(payload.qIdx) % MILLIONAIRE_QUESTIONS.length);
        setMilRound(Number(payload.round) || 1);
        setMilVotes({});
        setMilRevealed(false);
        setMilTimeLeft(15);
      } else if (payload.type === 'vote' && typeof payload.opt === 'number') {
        if (Number(payload.round) === milRound) {
          setMilVotes((prev) => ({
            ...prev,
            [senderId]: { name: senderName || 'Jugador', opt: payload.opt as number },
          }));
        }
      }
    }
  }, [latestEvent, open, milRound]);

  // Millionaire countdown timer + auto-reveal + first to 10 points wins
  useEffect(() => {
    if (!open || gameId !== 'millionaire' || milWinner || milRevealed) return;
    const t = window.setInterval(() => {
      setMilTimeLeft((prev) => {
        if (prev <= 1) {
          setMilRevealed(true);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(t);
  }, [open, gameId, milWinner, milRevealed]);

  // Score calculation when round reveals
  useEffect(() => {
    if (!open || gameId !== 'millionaire' || !milRevealed || milWinner) return;
    if (milResolvedRoundRef.current === milRound) return;
    milResolvedRoundRef.current = milRound;

    const q = MILLIONAIRE_QUESTIONS[milQIdx];
    setMilScores((prev) => {
      const next = { ...prev };
      Object.entries(milVotes).forEach(([pid, v]) => {
        if (!next[pid]) next[pid] = { name: v.name, pts: 0 };
        if (v.opt === q.answer) next[pid] = { name: v.name, pts: next[pid].pts + 1 };
      });
      const winEntry = Object.entries(next)
        .sort((a, b) => b[1].pts - a[1].pts)
        .find(([, s]) => s.pts >= 10);
      if (winEntry) {
        setMilWinner({ id: winEntry[0], name: winEntry[1].name, pts: winEntry[1].pts });
      }
      return next;
    });

    if (milAutoNextRef.current) window.clearTimeout(milAutoNextRef.current);
    milAutoNextRef.current = window.setTimeout(() => {
      if (!milWinner) {
        // Only host-like lowest id or solo advances to avoid double jumps
        advanceMillionaireRound(connectedPlayersCount <= 1);
      }
    }, 3400);
    return () => {
      if (milAutoNextRef.current) window.clearTimeout(milAutoNextRef.current);
    };
  }, [open, gameId, milRevealed, milRound, milQIdx, milVotes, milWinner, advanceMillionaireRound, connectedPlayersCount]);

  // Wordle input handler
  const handleWordleKey = useCallback((key: string) => {
    if (wordleStatus !== 'playing') return;
    if (key === '⌫' || key === 'BACKSPACE') {
      setWordleDraft((d) => d.slice(0, -1));
      return;
    }
    if (key === 'ENTER') {
      if (wordleDraft.length !== wordleLen) {
        setWordleShake(true);
        setWordleNotice(`Escribe ${wordleLen} letras para enviar`);
        window.setTimeout(() => setWordleShake(false), 450);
        window.setTimeout(() => setWordleNotice(''), 1800);
        return;
      }
      const g = normalizeWord(wordleDraft);
      const nextGuesses = [...wordleGuesses, g];
      setWordleGuesses(nextGuesses);
      setWordleDraft('');
      setWordleNotice('');
      const won = g === wordleTarget;
      const lost = !won && nextGuesses.length >= wordleMaxAttempts;
      if (won) {
        setWordleStatus('won');
        setWordleStreak((s) => s + 1);
        setWordleNotice(
          nextGuesses.length === 1
            ? '¡GENIAL! ¡A la primera!'
            : nextGuesses.length <= 3
              ? '¡Excelente!'
              : '¡Bien hecho!'
        );
      } else if (lost) {
        setWordleStatus('lost');
        setWordleStreak(0);
      }
      setWordleScores((prev) => ({
        ...prev,
        [CLIENT_ID]: { name: safeName, tries: nextGuesses.length, won },
      }));
      if (wordleMode !== 'solo') {
        onSendPartyEvent('wordle', { type: 'progress', tries: nextGuesses.length, won });
      }
      return;
    }
    if (/^[A-ZÑ]$/.test(key) && wordleDraft.length < wordleLen) {
      setWordleDraft((d) => d + key);
    }
  }, [wordleDraft, wordleGuesses, wordleStatus, wordleTarget, wordleLen, wordleMaxAttempts, wordleMode, safeName, onSendPartyEvent]);

  // Physical keyboard support for Wordle
  useEffect(() => {
    if (!open || gameId !== 'wordle') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const k = e.key.toUpperCase();
      if (k === 'ENTER' || k === 'BACKSPACE' || /^[A-ZÑ]$/.test(k)) {
        handleWordleKey(k);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, gameId, handleWordleKey]);

  const wordleKeyState = useMemo(() => {
    const map: Record<string, 'correct' | 'present' | 'absent'> = {};
    for (const g of wordleGuesses) {
      const evals = evalWordleRow(g, wordleTarget);
      evals.forEach((st, i) => {
        const ch = g[i];
        const prev = map[ch];
        if (st === 'correct' || (st === 'present' && prev !== 'correct') || !prev) {
          map[ch] = st;
        }
      });
    }
    return map;
  }, [wordleGuesses, wordleTarget]);

  // Hangman derived values (deterministic player order for turns)
  const hmPlayers = useMemo(() => {
    const list = [
      { id: CLIENT_ID, name: safeName },
      ...roomPeers.map((p) => ({ id: p.clientId || p.id || '', name: p.name || 'Jugador' })),
    ].filter((p) => p.id);
    const seen = new Set<string>();
    return list
      .filter((p) => {
        if (seen.has(p.id)) return false;
        seen.add(p.id);
        return true;
      })
      .sort((a, b) => a.id.localeCompare(b.id));
  }, [roomPeers, safeName]);

  const hmActivePlayer = hmPlayers[hmTurnIdx % Math.max(1, hmPlayers.length)] || { id: CLIENT_ID, name: safeName };
  const isMyHmTurn = hmPlayers.length <= 1 || hmActivePlayer.id === CLIENT_ID;

  const hmEntry = HANGMAN_WORDS[hmIdx];
  const hmTarget = hmEntry.word;
  const hmWrong = hmGuessed.filter((l) => !hmTarget.includes(l)).length;
  const hmWon = hmTarget.split('').every((l) => hmGuessed.includes(l));
  const hmLost = hmWrong >= 6 && !hmWon;

  const handleHangmanGuess = (letter: string) => {
    if (hmWon || hmLost || hmGuessed.includes(letter) || !isMyHmTurn) return;
    const next = [...hmGuessed, letter];
    const isHit = hmTarget.includes(letter);
    const nextTurn = isHit ? hmTurnIdx : (hmTurnIdx + 1) % Math.max(1, hmPlayers.length);
    setHmGuessed(next);
    setHmTurnIdx(nextTurn);
    if (isHit) {
      setHmScore((prev) => ({
        ...prev,
        [CLIENT_ID]: { name: safeName, pts: (prev[CLIENT_ID]?.pts || 0) + 1 },
      }));
    }
    onSendPartyEvent('hangman', { type: 'guess', letter, correct: isHit, nextTurnIdx: nextTurn });
    if (hmTarget.split('').every((l) => next.includes(l))) {
      setHmScore((prev) => ({
        ...prev,
        [CLIENT_ID]: { name: safeName, pts: (prev[CLIENT_ID]?.pts || 0) + 1 },
      }));
      onSendPartyEvent('hangman', { type: 'win' });
    }
  };

  // Millionaire derived values
  const currentQ = MILLIONAIRE_QUESTIONS[milQIdx];
  const myMilVote = milVotes[CLIENT_ID]?.opt ?? null;
  const handleMillionaireVote = (opt: number) => {
    if (milRevealed || milWinner || myMilVote !== null) return;
    const updatedVotes = { ...milVotes, [CLIENT_ID]: { name: safeName, opt } };
    setMilVotes(updatedVotes);
    onSendPartyEvent('millionaire', { type: 'vote', round: milRound, opt });
    // If all connected players have voted, reveal results immediately!
    if (Object.keys(updatedVotes).length >= connectedPlayersCount) {
      setMilRevealed(true);
    }
  };

  if (!open || !gameId) return null;

  const milSortedScores = Object.entries(milScores)
    .sort((a, b) => b[1].pts - a[1].pts)
    .slice(0, 8);

  return (
    <div
      className={`overlay-backdrop open party-game-backdrop${inCall ? ' in-call-mode' : ''}`}
      role="dialog"
      aria-modal="true"
      aria-label={PARTY_TITLES[gameId]}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="glass-sheet-card party-game-card">
        <div className="sheet-header party-header">
          <div>
            <h2 className="sheet-title">{PARTY_TITLES[gameId]}</h2>
            <span className="party-subtitle">
              Sala #{roomCode} · {connectedPlayersCount}/{maxPlayers} jugadores {inCall ? '· En llamada' : ''}
            </span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <button
              className="icon-circle-btn glass-interactive"
              type="button"
              onClick={toggleFullscreen}
              aria-label={isFs ? 'Salir de pantalla completa' : 'Pantalla completa'}
              title={isFs ? 'Salir de pantalla completa' : 'Pantalla completa'}
            >
              <span style={{ fontSize: '0.95rem', fontWeight: 700 }}>{isFs ? '⤢' : '⛶'}</span>
            </button>
            <button className="icon-circle-btn glass-interactive" type="button" onClick={onClose} aria-label="Cerrar">
              <svg viewBox="0 0 24 24">
                <line x1="18" y1="6" x2="6" y2="18" />
                <line x1="6" y1="6" x2="18" y2="18" />
              </svg>
            </button>
          </div>
        </div>

        {/* Game switcher + Player count selector (1 to 8 players) */}
        <div className="party-top-bar">
          <div className="party-switch-row">
            {(['wordle', 'hangman', 'millionaire', 'chess', 'ludo'] as PartyGameId[]).map((gid) => (
              <button
                key={gid}
                type="button"
                className={`mini-chip${gameId === gid ? ' active' : ''}`}
                onClick={() => onSwitchGame(gid)}
              >
                {gid === 'wordle'
                  ? 'Wordle'
                  : gid === 'hangman'
                    ? 'Ahorcado'
                    : gid === 'millionaire'
                      ? 'Millonario'
                      : gid === 'chess'
                        ? 'Ajedrez'
                        : 'Ludo'}
              </button>
            ))}
          </div>
          <label className="party-cap-select">
            <span>Cupo:</span>
            <select value={maxPlayers} onChange={(e) => setMaxPlayers(Number(e.target.value))}>
              {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
                <option key={n} value={n}>{n} {n === 1 ? 'jugador' : 'jugadores'}</option>
              ))}
            </select>
          </label>
        </div>

        {/* ==================== IN-CALL CONTROLS BAR ==================== */}
        {inCall && (
          <div className="party-call-wrap">
            <div className="party-call-bar">
              <button
                type="button"
                className={`party-call-btn${isMicMuted ? ' muted' : ''}`}
                onClick={onToggleMic}
                title={isMicMuted ? 'Activar micrófono' : 'Silenciar micrófono'}
              >
                <span>{isMicMuted ? '🔇' : '🎤'}</span>
                <span>{isMicMuted ? 'Mute' : 'Mic'}</span>
              </button>
              <button
                type="button"
                className={`party-call-btn${isCamOff ? ' muted' : ''}`}
                onClick={onToggleCam}
                title={isCamOff ? 'Prender cámara' : 'Apagar cámara'}
              >
                <span>{isCamOff ? '🚫' : '📹'}</span>
                <span>{isCamOff ? 'Cam OFF' : 'Cam'}</span>
              </button>
              <button
                type="button"
                className={`party-call-btn${callDrawer === 'filters' ? ' active' : ''}`}
                onClick={() => setCallDrawer((d) => (d === 'filters' ? 'none' : 'filters'))}
              >
                <span>✨</span>
                <span>Filtros</span>
              </button>
              <button
                type="button"
                className={`party-call-btn${callDrawer === 'voice' ? ' active' : ''}`}
                onClick={() => setCallDrawer((d) => (d === 'voice' ? 'none' : 'voice'))}
              >
                <span>🎭</span>
                <span>Voz</span>
              </button>
            </div>
            {callDrawer === 'filters' && onChangeVideoFilter && (
              <div className="party-call-drawer">
                {VIDEO_FILTER_PRESETS.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    className={`mini-chip${videoFilter === f.id ? ' active' : ''}`}
                    onClick={() => onChangeVideoFilter(f.id)}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            )}
            {callDrawer === 'voice' && onChangeVoiceEffect && (
              <div className="party-call-drawer">
                {VOICE_EFFECT_PRESETS.map((v) => (
                  <button
                    key={v.id}
                    type="button"
                    className={`mini-chip${voiceEffect === v.id ? ' active' : ''}`}
                    onClick={() => onChangeVoiceEffect(v.id)}
                  >
                    {v.emoji} {v.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ==================== WORDLE (CONFIGURABLE) ==================== */}
        {gameId === 'wordle' && (
          <div className="wordle-stage">
            <div className="wordle-toolbar">
              <div className="wordle-mode-chips">
                <button
                  type="button"
                  className={`mini-chip${wordleMode === 'solo' ? ' active' : ''}`}
                  onClick={() => {
                    setWordleMode('solo');
                    setMaxPlayers(1);
                  }}
                >
                  Solo
                </button>
                <button
                  type="button"
                  className={`mini-chip${wordleMode === 'duo' ? ' active' : ''}`}
                  onClick={() => {
                    setWordleMode('duo');
                    setMaxPlayers(2);
                    startNewWordle(true);
                  }}
                >
                  2J
                </button>
                <button
                  type="button"
                  className={`mini-chip${wordleMode === 'party' ? ' active' : ''}`}
                  onClick={() => {
                    setWordleMode('party');
                    setMaxPlayers(8);
                    startNewWordle(true);
                  }}
                >
                  Sala
                </button>
                <button
                  type="button"
                  className={`mini-chip${wordleConfiguring ? ' active' : ''}`}
                  onClick={() => setWordleConfiguring((v) => !v)}
                >
                  ⚙ {wordleLen}L · {wordleMaxAttempts}I
                </button>
              </div>
              <div className="wordle-meta-pills">
                <span className="wordle-streak-pill">🔥 {wordleStreak}</span>
                <button type="button" className="mini-chip" onClick={() => startNewWordle(wordleMode !== 'solo')}>
                  ↻ Nueva
                </button>
              </div>
            </div>

            {wordleConfiguring && (
              <div className="wordle-config-box">
                <div className="wordle-config-row">
                  <span>Letras:</span>
                  <div className="wordle-mode-chips">
                    {[4, 5, 6, 7, 8].map((len) => (
                      <button
                        key={len}
                        type="button"
                        className={`mini-chip${wordleLen === len ? ' active' : ''}`}
                        onClick={() => setWordleLen(len)}
                      >
                        {len}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="wordle-config-row">
                  <span>Intentos:</span>
                  <div className="wordle-mode-chips">
                    {[4, 5, 6, 7, 8, 9, 10].map((att) => (
                      <button
                        key={att}
                        type="button"
                        className={`mini-chip${wordleMaxAttempts === att ? ' active' : ''}`}
                        onClick={() => setWordleMaxAttempts(att)}
                      >
                        {att}
                      </button>
                    ))}
                  </div>
                </div>
                <button
                  type="button"
                  className="btn-glass-action primary glass-interactive"
                  onClick={() => startNewWordle(wordleMode !== 'solo', wordleLen, wordleMaxAttempts)}
                >
                  Aplicar y empezar ({wordleLen} letras, {wordleMaxAttempts} intentos)
                </button>
              </div>
            )}

            {wordleNotice && <div className="wordle-notice-pill">{wordleNotice}</div>}

            <div className="wordle-grid" aria-label="Tablero de Wordle Español">
              {Array.from({ length: wordleMaxAttempts }).map((_, r) => {
                const isSubmitted = r < wordleGuesses.length;
                const isCurrent = r === wordleGuesses.length && wordleStatus === 'playing';
                const blank = ' '.repeat(wordleLen);
                const rowStr = isSubmitted ? wordleGuesses[r] : isCurrent ? wordleDraft.padEnd(wordleLen, ' ') : blank;
                const evals = isSubmitted ? evalWordleRow(wordleGuesses[r], wordleTarget) : null;
                return (
                  <div
                    key={r}
                    className={`wordle-row${isCurrent && wordleShake ? ' shake' : ''}`}
                    style={{ gridTemplateColumns: `repeat(${wordleLen}, 1fr)` }}
                  >
                    {Array.from({ length: wordleLen }).map((__, c) => {
                      const ch = rowStr[c]?.trim() || '';
                      const st = evals ? evals[c] : ch ? 'typing' : '';
                      return (
                        <div
                          key={c}
                          className={`wordle-cell ${st}`}
                          style={isSubmitted ? { animationDelay: `${c * 55}ms` } : undefined}
                        >
                          {ch}
                        </div>
                      );
                    })}
                  </div>
                );
              })}
            </div>

            {wordleStatus !== 'playing' && (
              <div className="party-result-banner">
                <strong>
                  {wordleStatus === 'won'
                    ? `¡Acertaste "${wordleTarget}" en ${wordleGuesses.length}/${wordleMaxAttempts}!`
                    : `La palabra era "${wordleTarget}"`}
                </strong>
                <button type="button" className="mini-chip active" onClick={() => startNewWordle(true)}>
                  Nueva palabra
                </button>
              </div>
            )}

            <div className="wordle-kb">
              {KEY_ROWS.map((row, ri) => (
                <div key={ri} className="wordle-kb-row">
                  {row.map((k) => (
                    <button
                      key={k}
                      type="button"
                      className={`wordle-key ${k.length > 1 ? 'wide' : ''} ${wordleKeyState[k] || ''}`}
                      onClick={() => handleWordleKey(k)}
                    >
                      {k}
                    </button>
                  ))}
                </div>
              ))}
            </div>

            {Object.keys(wordleScores).length > 0 && (
              <div className="party-scoreboard">
                {Object.entries(wordleScores).map(([id, s]) => (
                  <span key={id} className="party-score-pill">
                    {s.name}: {s.won ? `✓ ${s.tries}/6` : `${s.tries}/6`}
                  </span>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ==================== AHORCADO (POR TURNOS) ==================== */}
        {gameId === 'hangman' && (
          <div className="hangman-stage">
            {hmPlayers.length > 1 && !hmWon && !hmLost && (
              <div className={`hm-turn-banner${isMyHmTurn ? ' mine' : ''}`}>
                {isMyHmTurn
                  ? '🟢 Es TU turno de elegir una letra'
                  : `⏳ Turno de ${hmActivePlayer.name}…`}
              </div>
            )}
            <div className="hangman-top">
              <svg viewBox="0 0 140 150" className="hangman-svg" aria-hidden="true">
                <line x1="15" y1="140" x2="95" y2="140" stroke="currentColor" strokeWidth="4" />
                <line x1="40" y1="140" x2="40" y2="18" stroke="currentColor" strokeWidth="4" />
                <line x1="40" y1="18" x2="96" y2="18" stroke="currentColor" strokeWidth="4" />
                <line x1="96" y1="18" x2="96" y2="34" stroke="currentColor" strokeWidth="3" />
                {hmWrong >= 1 && <circle cx="96" cy="46" r="12" fill="none" stroke="currentColor" strokeWidth="3" />}
                {hmWrong >= 2 && <line x1="96" y1="58" x2="96" y2="96" stroke="currentColor" strokeWidth="3" />}
                {hmWrong >= 3 && <line x1="96" y1="68" x2="76" y2="82" stroke="currentColor" strokeWidth="3" />}
                {hmWrong >= 4 && <line x1="96" y1="68" x2="116" y2="82" stroke="currentColor" strokeWidth="3" />}
                {hmWrong >= 5 && <line x1="96" y1="96" x2="78" y2="122" stroke="currentColor" strokeWidth="3" />}
                {hmWrong >= 6 && <line x1="96" y1="96" x2="114" y2="122" stroke="currentColor" strokeWidth="3" />}
              </svg>
              <div className="hangman-info">
                <span className="hangman-hint">Pista: {hmEntry.hint}</span>
                <span className="hangman-errors">Errores: {hmWrong}/6</span>
                <div className="hangman-word">
                  {hmTarget.split('').map((ch, i) => (
                    <span key={i} className={`hangman-slot${hmGuessed.includes(ch) || hmLost ? ' shown' : ''}`}>
                      {hmGuessed.includes(ch) || hmLost ? ch : '_'}
                    </span>
                  ))}
                </div>
              </div>
            </div>

            {(hmWon || hmLost) && (
              <div className="party-result-banner">
                <strong>{hmWon ? `¡Ganaron! Era "${hmTarget}"` : `Perdieron. Era "${hmTarget}"`}</strong>
                <button type="button" className="mini-chip active" onClick={() => startNewHangman(true)}>
                  Siguiente palabra
                </button>
              </div>
            )}

            <div className="hangman-keys">
              {HANGMAN_KEYS.map((letter) => {
                const used = hmGuessed.includes(letter);
                const good = used && hmTarget.includes(letter);
                return (
                  <button
                    key={letter}
                    type="button"
                    disabled={used || hmWon || hmLost || !isMyHmTurn}
                    className={`hangman-key${good ? ' good' : used ? ' bad' : ''}`}
                    onClick={() => handleHangmanGuess(letter)}
                  >
                    {letter}
                  </button>
                );
              })}
            </div>

            {Object.keys(hmScore).length > 0 && (
              <div className="party-scoreboard">
                {Object.entries(hmScore).map(([id, s]) => (
                  <span key={id} className="party-score-pill">{s.name}: {s.pts} pts</span>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ==================== ADIVINANZAS MILLONARIAS (PRIMERO A 10) ==================== */}
        {gameId === 'millionaire' && (
          <div className="millionaire-stage">
            {milWinner ? (
              <div className="millionaire-winner-box">
                <div className="mil-trophy">🏆</div>
                <h3>¡{milWinner.name} ganó!</h3>
                <p>Llegó a {milWinner.pts} puntos primero en Adivinanzas Millonarias.</p>
                <button type="button" className="btn-glass-action primary glass-interactive" onClick={() => startNewMillionaireMatch(true)}>
                  Jugar otra partida
                </button>
              </div>
            ) : (
              <>
                <div className="mil-status-row">
                  <span className="mil-badge">Pregunta #{milRound} · Meta: 10 pts</span>
                  <span className={`mil-timer${milTimeLeft <= 5 ? ' urgent' : ''}`}>
                    ⏱ {milRevealed ? 'Listo' : `${milTimeLeft}s`}
                  </span>
                </div>

                <div className="mil-question-card">{currentQ.q}</div>

                <div className="mil-options-grid">
                  {currentQ.options.map((opt, idx) => {
                    const votesForOpt = Object.values(milVotes).filter((v) => v.opt === idx);
                    const totalVotes = Math.max(1, Object.keys(milVotes).length);
                    const pct = Math.round((votesForOpt.length / totalVotes) * 100);
                    const isCorrect = idx === currentQ.answer;
                    const picked = myMilVote === idx;
                    return (
                      <button
                        key={idx}
                        type="button"
                        disabled={milRevealed || myMilVote !== null}
                        className={`mil-option-btn${picked ? ' picked' : ''}${
                          milRevealed ? (isCorrect ? ' correct' : picked ? ' wrong' : '') : ''
                        }`}
                        onClick={() => handleMillionaireVote(idx)}
                      >
                        <div className="mil-opt-bar" style={{ width: `${milRevealed ? pct : 0}%` }} />
                        <div className="mil-opt-content">
                          <div className="mil-opt-top">
                            <span className="mil-opt-letter">{['A', 'B', 'C', 'D'][idx]}</span>
                            <span className="mil-opt-text">{opt}</span>
                            {milRevealed && (
                              <span className="mil-opt-votes">
                                {votesForOpt.length} {votesForOpt.length === 1 ? 'voto' : 'votos'} ({pct}%)
                              </span>
                            )}
                          </div>
                          {milRevealed && votesForOpt.length > 0 && (
                            <div className="mil-voters-names">
                              {votesForOpt.map((v) => v.name).join(', ')}
                            </div>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>

                {!milRevealed && (
                  <div className="party-scoreboard">
                    <span className="party-score-pill">
                      Votos registrados: {Object.keys(milVotes).length}/{connectedPlayersCount}
                      {myMilVote !== null ? ' · ¡Tu voto está guardado!' : ' · Elige una opción'}
                    </span>
                  </div>
                )}

                {milRevealed && (
                  <>
                    <div className="party-result-banner">
                      <span>Correcta: <strong>{currentQ.options[currentQ.answer]}</strong> (+1 pt)</span>
                      <button type="button" className="mini-chip active" onClick={() => advanceMillionaireRound(true)}>
                        Siguiente ›
                      </button>
                    </div>
                    {Object.keys(milVotes).length > 0 && (
                      <div className="mil-results-list">
                        {Object.entries(milVotes).map(([pid, v]) => {
                          const ok = v.opt === currentQ.answer;
                          return (
                            <span key={pid} className={`mil-result-chip${ok ? ' ok' : ' fail'}`}>
                              {ok ? '✅' : '❌'} {v.name} ({['A', 'B', 'C', 'D'][v.opt]})
                            </span>
                          );
                        })}
                      </div>
                    )}
                  </>
                )}

                <div className="party-scoreboard">
                  {milSortedScores.length === 0 ? (
                    <span className="party-score-pill">¡Vota tu respuesta para sumar +1 punto!</span>
                  ) : (
                    milSortedScores.map(([id, s]) => (
                      <span key={id} className="party-score-pill">
                        {s.name}: <strong>{s.pts}/10</strong>
                      </span>
                    ))
                  )}
                </div>
              </>
            )}
          </div>
        )}

        {/* ==================== AJEDREZ ==================== */}
        {gameId === 'chess' && (
          <ChessGame
            myName={safeName}
            roomPeers={roomPeers}
            incomingEvent={chessEvent}
            onSendSync={(payload) => onSendPartyEvent('chess', payload as unknown as Record<string, unknown>)}
          />
        )}

        {/* ==================== LUDO ==================== */}
        {gameId === 'ludo' && (
          <LudoGame
            myName={safeName}
            roomPeers={roomPeers}
            incomingEvent={ludoEvent}
            onSendSync={(payload) => onSendPartyEvent('ludo', payload as unknown as Record<string, unknown>)}
          />
        )}
      </div>
    </div>
  );
};
