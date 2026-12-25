import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  AppSettings,
  ChatMessage,
  CustomSticker,
  FavoriteMessage,
  GiftBoxPayload,
  MiniGameMatch,
  PinnedMsgInfo,
  ProfileData,
  ReplyInfo,
  StickerTextOverlay,
  TransportMode,
} from '../types';
import {
  CLIENT_ID,
  captureVideoPoster,
  compressImageFile,
  dataUrlToBlobUrl,
  formatSecondsMmSs,
  formatTime,
  myKnownIds,
  readFileAsDataUrl,
} from '../utils/media';
import { playGiftUnwrapSound } from '../utils/gameAudio';
import { isVideoStickerSrc, playStickerSound } from '../utils/stickerAudio';
import { MiniAvatar } from './Avatar';
import { VerifiedBadge } from './VerifiedBadge';
import { getMiniGameTitle } from './MiniGamesModal';

interface ChatScreenProps {
  active: boolean;
  currentRoom: string;
  roomTitle: string;
  selectedTransport: TransportMode;
  peerStatusOnline: boolean;
  peerStatusText: string;
  settings: AppSettings;
  wallpaperVideoUrl: string;
  myProfile: ProfileData;
  myAvatarVideoUrl: string;
  messages: ChatMessage[];
  pinnedMsg: PinnedMsgInfo | null;
  favoriteMsgs: FavoriteMessage[];
  peerProfiles: Map<string, ProfileData>;
  customStickers: CustomSticker[];
  replyTarget: ReplyInfo | null;
  isAudioRecording: boolean;
  audioRecSeconds: number;
  openedGifts: Set<string>;
  scheduledCount: number;
  mediaProgress: { ratio: number; direction: 'in' | 'out' } | null;
  onLeaveRoom: () => void;
  onOpenOfflineModal: () => void;
  onOpenChatMenu: () => void;
  onOpenGiftComposer: () => void;
  onOpenScheduleModal: (prefillText?: string) => void;
  onUnwrapGift: (msgId: string) => void;
  onOpenMyProfile: () => void;
  onOpenPeerProfile: (profile: Partial<ProfileData>) => void;
  onOpenMiniGames: () => void;
  activeGameMatch: MiniGameMatch | null;
  onStartVoiceCall: () => void;
  onStartVideoCall: () => void;
  onUnpinMessage: () => void;
  onCancelReply: () => void;
  onSetReplyTarget: (msg: ChatMessage) => void;
  onOpenMessageActions: (msg: ChatMessage) => void;
  onOpenStickerActions: (msg: ChatMessage) => void;
  onOpenStickerStudio: () => void;
  onDeleteSticker: (id: string) => void;
  onSendSticker: (
    src: string,
    stickerAudio?: string,
    stickerAudioDuration?: number,
    stickerMeta?: {
      isVideo?: boolean;
      muted?: boolean;
      textOverlay?: StickerTextOverlay;
    }
  ) => void;
  onSendMessage: (payload: {
    text?: string;
    image?: string;
    video?: string;
    videoPoster?: string;
    videoDuration?: number;
    sticker?: string;
    stickerAudio?: string;
    stickerAudioDuration?: number;
    stickerIsVideo?: boolean;
    stickerMuted?: boolean;
    stickerTextOverlay?: StickerTextOverlay;
    audio?: string;
    audioDuration?: number;
    gift?: GiftBoxPayload | null;
    viewOnce?: boolean;
  }) => void;
  onStartAudioRecording: () => void;
  onStopAudioRecording: () => void;
  onCancelAudioRecording: () => void;
  onOpenLightbox: (src: string) => void;
  onOpenViewOnce: (msg: ChatMessage) => void;
  onVoicePlayFocusChange: (playing: boolean) => void;
  onToast: (msg: string) => void;
}

const VoiceNotePlayer: React.FC<{
  msg: ChatMessage;
  onPlayStateRequest: (msg: ChatMessage) => void;
  progress: number;
  currentTimeSec: number;
  durationSec: number;
  isPlaying: boolean;
  onSeek: (msgId: string, pct: number) => void;
}> = ({
  msg,
  progress,
  currentTimeSec,
  durationSec,
  isPlaying,
  onPlayStateRequest,
  onSeek,
}) => {
  return (
    <div
      className="msg-audio-player"
      onTouchStart={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
    >
      <button
        type="button"
        className="msg-audio-play-btn"
        aria-label={isPlaying ? 'Pausar audio' : 'Reproducir audio'}
        onClick={(e) => {
          e.stopPropagation();
          onPlayStateRequest(msg);
        }}
      >
        {isPlaying ? (
          <svg viewBox="0 0 24 24">
            <rect x="6" y="4" width="4" height="16" />
            <rect x="14" y="4" width="4" height="16" />
          </svg>
        ) : (
          <svg viewBox="0 0 24 24">
            <polygon points="6 4 20 12 6 20 6 4" />
          </svg>
        )}
      </button>
      <div className="msg-audio-track">
        <input
          type="range"
          className="msg-audio-range"
          min={0}
          max={100}
          value={progress}
          aria-label="Progreso del audio"
          onClick={(e) => e.stopPropagation()}
          onTouchStart={(e) => e.stopPropagation()}
          onChange={(e) => {
            e.stopPropagation();
            onSeek(msg.id, Number(e.target.value));
          }}
        />
        <div className="msg-audio-meta">
          <span>{formatSecondsMmSs(currentTimeSec)}</span>
          <span>{formatSecondsMmSs(durationSec)}</span>
        </div>
      </div>
    </div>
  );
};

const VideoBubblePlayer: React.FC<{
  src: string;
  poster?: string;
  duration?: number;
}> = ({ src, poster, duration }) => {
  const playableSrc = useMemo(() => dataUrlToBlobUrl(src), [src]);
  return (
    <div
      className="msg-video-wrap"
      onTouchStart={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
    >
      <video
        className="msg-video-el"
        src={playableSrc}
        poster={poster || undefined}
        controls
        playsInline
        preload="metadata"
      />
      {duration && duration > 0 ? (
        <span className="msg-video-dur">{formatSecondsMmSs(duration)}</span>
      ) : null}
    </div>
  );
};

const GiftBubbleCard: React.FC<{
  msg: ChatMessage;
  isOpened: boolean;
  onUnwrap: (msgId: string) => void;
}> = ({ msg, isOpened, onUnwrap }) => {
  const gift = msg.gift;
  const [justBurst, setJustBurst] = useState(false);
  if (!gift) return null;

  const handleOpen = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!isOpened) {
      setJustBurst(true);
      playGiftUnwrapSound();
      try {
        navigator.vibrate?.([22, 40, 28]);
      } catch {
        // ignore
      }
      onUnwrap(msg.id);
      window.setTimeout(() => setJustBurst(false), 950);
    }
  };

  return (
    <div
      className={`gift-bubble gift-theme-${gift.style || 'gold'}${isOpened ? ' opened' : ''}${justBurst ? ' bursting' : ''}`}
      onClick={handleOpen}
      role="button"
      tabIndex={0}
      aria-label={isOpened ? 'Regalo abierto' : 'Toca para abrir regalo'}
    >
      {!isOpened ? (
        <div className="gift-wrapped-content">
          <div className="gift-box-art sm">
            <div className="gift-box-lid">
              <span className="gift-bow-left" />
              <span className="gift-bow-right" />
            </div>
            <div className="gift-box-body">
              <span className="gift-ribbon-v" />
              <span className="gift-ribbon-h" />
            </div>
          </div>
          <div className="gift-wrapped-text">
            <strong>{gift.title || 'Una sorpresa para ti'}</strong>
            <span>Toca para abrir la caja 🎁</span>
          </div>
        </div>
      ) : (
        <div className="gift-opened-content">
          {justBurst && (
            <div className="gift-confetti-burst" aria-hidden="true">
              {Array.from({ length: 10 }).map((_, i) => (
                <span key={i} className={`gift-spark s${i}`} />
              ))}
            </div>
          )}
          <div className="gift-opened-header">
            <span>🎁</span>
            <strong>{gift.title || 'Regalo abierto'}</strong>
          </div>
          <p className="gift-opened-message">{gift.message}</p>
        </div>
      )}
    </div>
  );
};

export const ChatScreen: React.FC<ChatScreenProps> = ({
  active,
  currentRoom,
  roomTitle,
  selectedTransport,
  peerStatusOnline,
  peerStatusText,
  settings,
  wallpaperVideoUrl,
  myProfile,
  myAvatarVideoUrl,
  messages,
  pinnedMsg,
  favoriteMsgs,
  peerProfiles,
  customStickers,
  replyTarget,
  isAudioRecording,
  audioRecSeconds,
  openedGifts,
  scheduledCount,
  mediaProgress,
  onLeaveRoom,
  onOpenOfflineModal,
  onOpenChatMenu,
  onOpenGiftComposer,
  onOpenScheduleModal,
  onUnwrapGift,
  onOpenMyProfile,
  onOpenPeerProfile,
  onOpenMiniGames,
  activeGameMatch,
  onStartVoiceCall,
  onStartVideoCall,
  onUnpinMessage,
  onCancelReply,
  onSetReplyTarget,
  onOpenMessageActions,
  onOpenStickerActions,
  onOpenStickerStudio,
  onDeleteSticker,
  onSendSticker,
  onSendMessage,
  onStartAudioRecording,
  onStopAudioRecording,
  onCancelAudioRecording,
  onOpenLightbox,
  onOpenViewOnce,
  onVoicePlayFocusChange,
  onToast,
}) => {
  const [textInput, setTextInput] = useState('');
  const [stickerTrayOpen, setStickerTrayOpen] = useState(false);
  const [attachTrayOpen, setAttachTrayOpen] = useState(false);
  const [quickRepliesOpen, setQuickRepliesOpen] = useState(false);
  const [showScrollDown, setShowScrollDown] = useState(false);
  const [highlightedId, setHighlightedId] = useState('');

  // Voice playback state
  const activeAudioRef = useRef<HTMLAudioElement | null>(null);
  const [activeVoiceId, setActiveVoiceId] = useState('');
  const [voicePlaying, setVoicePlaying] = useState(false);
  const [voiceProgress, setVoiceProgress] = useState(0);
  const [voiceCurSec, setVoiceCurSec] = useState(0);
  const [voiceDurMap, setVoiceDurMap] = useState<Record<string, number>>({});

  const messagesScrollRef = useRef<HTMLDivElement | null>(null);
  const wpVideoRef = useRef<HTMLVideoElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const viewOnceInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const videoInputRef = useRef<HTMLInputElement | null>(null);
  const audioInputRef = useRef<HTMLInputElement | null>(null);
  const activeVoiceIdRef = useRef('');
  const voiceDurMapRef = useRef<Record<string, number>>({});
  const resizeRafRef = useRef<number | null>(null);

  useEffect(() => {
    activeVoiceIdRef.current = activeVoiceId;
  }, [activeVoiceId]);
  useEffect(() => {
    voiceDurMapRef.current = voiceDurMap;
  }, [voiceDurMap]);
  useEffect(() => {
    return () => {
      if (resizeRafRef.current !== null) cancelAnimationFrame(resizeRafRef.current);
    };
  }, []);

  const favIds = useMemo(() => new Set(favoriteMsgs.map((f) => f.id)), [favoriteMsgs]);

  const visibleMessages = useMemo(() => {
    if (settings.limitDom && messages.length > 35) {
      return messages.slice(-35);
    }
    return messages;
  }, [messages, settings.limitDom]);

  const isWallpaperVideo =
    settings.wallpaper === 'custom' && settings.customWallpaperIsVideo && Boolean(wallpaperVideoUrl);

  useEffect(() => {
    const v = wpVideoRef.current;
    if (!v || !isWallpaperVideo) return;
    if (settings.pauseVideos) {
      try {
        v.pause();
      } catch {
        // ignore
      }
    } else {
      v.play().catch(() => {});
    }
  }, [settings.pauseVideos, isWallpaperVideo, wallpaperVideoUrl]);

  useEffect(() => {
    const el = messagesScrollRef.current;
    if (!el) return;
    const gap = el.scrollHeight - el.scrollTop - el.clientHeight;
    if (gap < 180 || messages.length <= 2) {
      requestAnimationFrame(() => {
        if (messagesScrollRef.current) {
          messagesScrollRef.current.scrollTop = messagesScrollRef.current.scrollHeight;
        }
      });
    }
  }, [messages.length, currentRoom]);

  // Reset voice player and trays on room leave / room change
  useEffect(() => {
    if (activeAudioRef.current) {
      try {
        activeAudioRef.current.pause();
      } catch {
        // ignore
      }
      activeAudioRef.current = null;
    }
    setActiveVoiceId('');
    setVoicePlaying(false);
    setVoiceProgress(0);
    setVoiceCurSec(0);
    onVoicePlayFocusChange(false);
    setStickerTrayOpen(false);
    setAttachTrayOpen(false);
    if (!currentRoom) setTextInput('');
  }, [currentRoom, onVoicePlayFocusChange]);

  const scrollToMessageById = useCallback(
    (msgId: string) => {
      const container = messagesScrollRef.current;
      if (!container || !msgId) return;
      const target = container.querySelector(
        `[data-msg-id="${CSS.escape(msgId)}"]`
      ) as HTMLElement | null;
      if (!target) {
        onToast('Mensaje no visible en este historial');
        return;
      }
      target.scrollIntoView({ behavior: 'smooth', block: 'center' });
      setHighlightedId('');
      requestAnimationFrame(() => setHighlightedId(msgId));
      window.setTimeout(() => setHighlightedId(''), 1250);
    },
    [onToast]
  );

  const handleVoiceToggle = useCallback(
    (msg: ChatMessage) => {
      if (activeVoiceIdRef.current === msg.id && activeAudioRef.current) {
        if (activeAudioRef.current.paused) {
          onVoicePlayFocusChange(true);
          activeAudioRef.current
            .play()
            .then(() => setVoicePlaying(true))
            .catch(() => {
              onVoicePlayFocusChange(false);
              setVoicePlaying(false);
            });
        } else {
          activeAudioRef.current.pause();
          setVoicePlaying(false);
          onVoicePlayFocusChange(false);
        }
        return;
      }

      if (activeAudioRef.current) {
        try {
          activeAudioRef.current.pause();
        } catch {
          // ignore
        }
        activeAudioRef.current = null;
      }

      onVoicePlayFocusChange(true);
      const playableUrl = dataUrlToBlobUrl(msg.audio);
      const audio = new Audio(playableUrl);
      audio.preload = 'auto';
      activeAudioRef.current = audio;
      activeVoiceIdRef.current = msg.id;
      setActiveVoiceId(msg.id);
      setVoicePlaying(true);
      setVoiceProgress(0);
      setVoiceCurSec(0);

      const updateDuration = () => {
        if (audio.duration && isFinite(audio.duration) && audio.duration > 0) {
          setVoiceDurMap((prev) => ({ ...prev, [msg.id]: audio.duration }));
        }
      };
      audio.addEventListener('loadedmetadata', updateDuration);
      audio.addEventListener('durationchange', updateDuration);
      audio.addEventListener('timeupdate', () => {
        if (activeAudioRef.current !== audio) return;
        const d =
          audio.duration && isFinite(audio.duration) && audio.duration > 0
            ? audio.duration
            : msg.audioDuration || 1;
        const pct = Math.min(100, Math.round((audio.currentTime / d) * 100));
        setVoiceProgress((prev) => (prev === pct ? prev : pct));
        setVoiceCurSec(audio.currentTime);
      });
      audio.addEventListener('ended', () => {
        if (activeAudioRef.current === audio) {
          activeAudioRef.current = null;
          activeVoiceIdRef.current = '';
          setActiveVoiceId('');
          setVoicePlaying(false);
          setVoiceProgress(0);
          setVoiceCurSec(0);
          onVoicePlayFocusChange(false);
        }
      });
      audio.addEventListener('error', () => {
        onToast('No se pudo reproducir este audio en este dispositivo');
        activeAudioRef.current = null;
        activeVoiceIdRef.current = '';
        setActiveVoiceId('');
        setVoicePlaying(false);
        onVoicePlayFocusChange(false);
      });
      audio.play().catch(() => {
        onToast('Toca de nuevo para reproducir');
        activeAudioRef.current = null;
        activeVoiceIdRef.current = '';
        setActiveVoiceId('');
        setVoicePlaying(false);
        onVoicePlayFocusChange(false);
      });
    },
    [onToast, onVoicePlayFocusChange]
  );

  const handleVoiceSeek = useCallback((msgId: string, pct: number) => {
    const audio = activeAudioRef.current;
    if (activeVoiceIdRef.current === msgId && audio) {
      const dur =
        audio.duration && isFinite(audio.duration) && audio.duration > 0
          ? audio.duration
          : voiceDurMapRef.current[msgId] || 0;
      if (dur > 0) {
        audio.currentTime = (pct / 100) * dur;
        setVoiceProgress(pct);
      }
    }
  }, []);

  const handleCopyInvite = async () => {
    const inviteText = `Entra a FinoMessage con el código de sala: ${currentRoom}`;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(currentRoom);
        onToast(`Código "${currentRoom}" copiado`);
      } else {
        onToast(`Comparte el código: ${currentRoom}`);
      }
    } catch {
      onToast(`Código de sala: ${currentRoom}`);
    }
    if (navigator.share) {
      try {
        await navigator.share({ title: 'FinoMessage', text: inviteText });
      } catch {
        // ignore cancel
      }
    }
  };

  const handleComposerSubmit = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const text = textInput.trim();
    if (!text) return;
    onSendMessage({ text });
    setTextInput('');
    if (textareaRef.current) textareaRef.current.style.height = 'auto';
  };

  const handleImageFile = async (e: React.ChangeEvent<HTMLInputElement>, isCamera: boolean) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setAttachTrayOpen(false);
    try {
      onToast(isCamera ? 'Procesando foto…' : 'Comprimiendo imagen…');
      const maxDim = settings.liteMedia || selectedTransport === 'bluetooth' ? 620 : 960;
      const limit = settings.liteMedia || selectedTransport === 'bluetooth' ? 95000 : 280000;
      const compressed = await compressImageFile(file, maxDim, isCamera ? 0.72 : 0.7, limit);
      onSendMessage({ image: compressed });
      onToast(isCamera ? 'Foto enviada' : 'Imagen enviada');
    } catch {
      onToast(isCamera ? 'Error al procesar foto' : 'Error al procesar imagen');
    }
  };

  const handleViewOnceFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setAttachTrayOpen(false);
    try {
      const maxDim = settings.liteMedia || selectedTransport === 'bluetooth' ? 720 : 1200;
      const limit = settings.liteMedia || selectedTransport === 'bluetooth' ? 95000 : 280000;
      const compressed = await compressImageFile(file, maxDim, 0.72, limit);
      onSendMessage({ image: compressed, viewOnce: true });
      onToast('Foto para ver una sola vez enviada');
    } catch {
      onToast('Error al procesar foto de una vez');
    }
  };

  const handleVideoFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setAttachTrayOpen(false);
    if (file.size > 3800000) {
      onToast('Usa un video menor a 3.8 MB para enviarlo rápido');
      return;
    }
    try {
      onToast('Preparando video…');
      const tempUrl = URL.createObjectURL(file);
      const poster = await captureVideoPoster(tempUrl);
      const duration = await new Promise<number>((resolve) => {
        const v = document.createElement('video');
        v.preload = 'metadata';
        v.onloadedmetadata = () => resolve(Math.max(1, Math.round(v.duration || 1)));
        v.onerror = () => resolve(1);
        window.setTimeout(() => resolve(1), 1500);
        v.src = tempUrl;
      });
      URL.revokeObjectURL(tempUrl);
      const dataUrl = await readFileAsDataUrl(file);
      onSendMessage({
        video: dataUrl,
        videoPoster: poster,
        videoDuration: duration,
      });
      onToast('Video enviándose…');
    } catch {
      onToast('Error al procesar el video');
    }
  };

  const handleAudioFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setAttachTrayOpen(false);
    if (file.size > 2800000) {
      onToast('Usa un audio menor a 2.8 MB para enviarlo');
      return;
    }
    const url = URL.createObjectURL(file);
    const probe = new Audio(url);
    let sent = false;
    const finish = (durSec: number) => {
      if (sent) return;
      sent = true;
      URL.revokeObjectURL(url);
      readFileAsDataUrl(file)
        .then((res) => {
          onSendMessage({ audio: res, audioDuration: Math.max(1, Math.round(durSec || 1)) });
          onToast('Audio enviado');
        })
        .catch(() => onToast('Error al leer audio'));
    };
    probe.addEventListener('loadedmetadata', () => finish(probe.duration), { once: true });
    probe.addEventListener('error', () => finish(1), { once: true });
    window.setTimeout(() => finish(1), 1200);
  };

  const transportLabel =
    selectedTransport === 'bluetooth'
      ? 'Bluetooth'
      : selectedTransport === 'hotspot'
        ? 'Hotspot'
        : 'Online';

  let wpClass = 'chat-wallpaper-layer ';
  let wpStyle: React.CSSProperties = {};
  if (isWallpaperVideo) {
    wpClass += 'wp-video';
  } else if (settings.wallpaper === 'custom' && settings.customWallpaperData) {
    wpClass += 'wp-custom';
    wpStyle = { backgroundImage: `url("${settings.customWallpaperData}")` };
  } else {
    wpClass += `wp-${settings.wallpaper || 'default'}`;
  }

  const allTrayStickers = customStickers;

  return (
    <section
      id="chatScreen"
      className={`screen chat-screen${active ? ' active' : ''}`}
      aria-label="Sala de chat"
    >
      {!currentRoom ? (
        <div className="desktop-empty-stage fino-empty-desktop">
          <div className="empty-chat-state liquid-glass fino-desktop-card">
            <div className="fino-empty-badge lg fino-app-icon-box" aria-hidden="true">
              <img
                src="/assets/aistudio/.trashed-1800746653-image_324342df_c84958b9.jpg"
                alt=""
                className="fino-app-icon-img"
              />
            </div>
            <h2 className="brand-title" style={{ fontSize: '2rem' }}>
              FinoMessage
            </h2>
            <p>
              Selecciona un chat, un contacto o entra a una sala por código desde el panel izquierdo para chatear, mandar fotos, videos, regalos o jugar Turbo Kart 3D.
            </p>
          </div>
        </div>
      ) : (
        <>
          <div className={wpClass} style={wpStyle} aria-hidden="true">
            {isWallpaperVideo && (
              <video
                ref={wpVideoRef}
                className="wallpaper-video"
                src={wallpaperVideoUrl}
                autoPlay
                loop
                muted
                playsInline
              />
            )}
          </div>

          <header className="chat-header wa-chat-header fino-chat-header">
            <div className="header-left">
              <button
                className="wa-ghost-icon-btn chat-back-btn"
                type="button"
                aria-label="Volver"
                onClick={onLeaveRoom}
              >
                <svg viewBox="0 0 24 24">
                  <path d="M19 12H5" />
                  <path d="M12 19l-7-7 7-7" />
                </svg>
              </button>
              <div
                className="room-meta"
                onClick={() => {
                  if (selectedTransport !== 'internet') onOpenOfflineModal();
                }}
              >
                <div className="room-title-row" style={{ minWidth: 0, maxWidth: '100%' }}>
                  <h2
                    className="room-name"
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 5,
                      minWidth: 0,
                      maxWidth: '100%',
                    }}
                  >
                    <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {roomTitle || `#${currentRoom}`}
                    </span>
                    {(() => {
                      const titleLow = (roomTitle || '').trim().toLowerCase();
                      const match = Array.from(peerProfiles.values()).find(
                        (p) => (p.name || '').trim().toLowerCase() === titleLow
                      );
                      return match && (match.isVerified || match.isCreator) ? (
                        <VerifiedBadge
                          isVerified={match.isVerified}
                          isCreator={match.isCreator}
                          size={16}
                        />
                      ) : null;
                    })()}
                  </h2>
                </div>
                <div className="room-status">
                  <span className={`status-dot${peerStatusOnline ? ' online' : ''}`} />
                  <span>
                    {peerStatusText}
                    {selectedTransport !== 'internet' ? ` · ${transportLabel}` : ''}
                  </span>
                </div>
              </div>
            </div>

            <div className="header-actions compact-clean">
              <button
                className="wa-ghost-icon-btn"
                type="button"
                aria-label="Videollamada"
                onClick={onStartVideoCall}
              >
                <svg viewBox="0 0 24 24">
                  <polygon points="23 7 16 12 23 17 23 7" />
                  <rect x="1" y="5" width="15" height="14" rx="3" ry="3" />
                </svg>
              </button>
              <button
                className="wa-ghost-icon-btn"
                type="button"
                aria-label="Llamada de voz"
                onClick={onStartVoiceCall}
              >
                <svg viewBox="0 0 24 24">
                  <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.127.96.361 1.903.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.907.339 1.85.573 2.81.7A2 2 0 0 1 22 16.92z" />
                </svg>
              </button>
              <button
                className="wa-ghost-icon-btn"
                type="button"
                aria-label="Minijuegos para 2"
                title="Minijuegos y Turbo Kart 3D"
                onClick={onOpenMiniGames}
              >
                <svg viewBox="0 0 24 24">
                  <rect x="2" y="6" width="20" height="12" rx="5" />
                  <line x1="6" y1="12" x2="10" y2="12" />
                  <line x1="8" y1="10" x2="8" y2="14" />
                  <circle cx="15" cy="11" r="1" fill="currentColor" stroke="none" />
                  <circle cx="18" cy="13" r="1" fill="currentColor" stroke="none" />
                </svg>
              </button>
              <button
                className="wa-ghost-icon-btn"
                type="button"
                aria-label="Opciones del chat"
                onClick={onOpenChatMenu}
              >
                <svg viewBox="0 0 24 24">
                  <circle cx="12" cy="5" r="1.6" fill="currentColor" stroke="none" />
                  <circle cx="12" cy="12" r="1.6" fill="currentColor" stroke="none" />
                  <circle cx="12" cy="19" r="1.6" fill="currentColor" stroke="none" />
                </svg>
              </button>
            </div>
          </header>

          {/* MEDIA TRANSFER PROGRESS BAR */}
          {mediaProgress && mediaProgress.ratio < 1 && (
            <div className="media-transfer-bar">
              <span>
                {mediaProgress.direction === 'out' ? 'Enviando archivo…' : 'Recibiendo archivo…'}{' '}
                {Math.round(mediaProgress.ratio * 100)}%
              </span>
              <div className="media-transfer-track">
                <div
                  className="media-transfer-fill"
                  style={{ width: `${Math.round(mediaProgress.ratio * 100)}%` }}
                />
              </div>
            </div>
          )}

          {/* ACTIVE 2P MINIGAME BAR */}
          {activeGameMatch && activeGameMatch.status !== 'LEFT' && (
            <div
              className="pinned-msg-bar minigame-live-bar"
              role="button"
              tabIndex={0}
              aria-label="Abrir partida activa"
              onClick={onOpenMiniGames}
            >
              <div className="pinned-msg-left">
                <span className="pinned-msg-icon" aria-hidden="true">
                  🎮
                </span>
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div className="pinned-eyebrow">
                    {getMiniGameTitle(activeGameMatch.gameId)} · Ronda {activeGameMatch.round}
                  </div>
                  <div className="pinned-msg-text">
                    {activeGameMatch.status === 'INVITED'
                      ? activeGameMatch.hostId === CLIENT_ID
                        ? `Esperando a ${activeGameMatch.guestName}…`
                        : `${activeGameMatch.hostName} te retó — toca para aceptar`
                      : activeGameMatch.status === 'GAME_OVER'
                        ? `Partida terminada (${activeGameMatch.scores.host} - ${activeGameMatch.scores.guest}) · Revancha`
                        : `En curso (${activeGameMatch.scores.host} - ${activeGameMatch.scores.guest}) · Toca para abrir`}
                  </div>
                </div>
              </div>
              <span className="mini-chip active" style={{ flexShrink: 0 }}>
                Abrir
              </span>
            </div>
          )}

          {/* PINNED MESSAGE BANNER */}
          {pinnedMsg && pinnedMsg.id && (
            <div
              className="pinned-msg-bar"
              role="button"
              tabIndex={0}
              aria-label="Mensaje fijado"
              onClick={() => scrollToMessageById(pinnedMsg.id)}
            >
              <div className="pinned-msg-left">
                <span className="pinned-msg-icon">📌</span>
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div className="pinned-eyebrow">Mensaje fijado</div>
                  <div className="pinned-msg-text">
                    {pinnedMsg.senderName ? `${pinnedMsg.senderName}: ` : ''}
                    {pinnedMsg.preview || 'Mensaje fijado'}
                  </div>
                </div>
              </div>
              <button
                className="pinned-msg-close"
                type="button"
                aria-label="Desfijar mensaje"
                onClick={(e) => {
                  e.stopPropagation();
                  onUnpinMessage();
                }}
              >
                ×
              </button>
            </div>
          )}

          {/* MESSAGES LIST */}
          <div
            ref={messagesScrollRef}
            className="messages-scroll"
            role="log"
            aria-live="polite"
            onScroll={(e) => {
              const el = e.currentTarget;
              const gap = el.scrollHeight - el.scrollTop - el.clientHeight;
              setShowScrollDown(gap > 220);
            }}
          >
            {visibleMessages.length === 0 ? (
              <div className="empty-chat-state liquid-glass">
                <h3>Sala preparada</h3>
                <p>
                  Comparte el código <strong>{currentRoom}</strong> para enviar mensajes, fotos, videos, audios, regalos o jugar Turbo Kart 3D.
                </p>
                <button type="button" className="mini-chip active" onClick={handleCopyInvite}>
                  Copiar código de sala
                </button>
              </div>
            ) : (
              visibleMessages.map((msg) => {
                const isActiveVoiceRow = activeVoiceId === msg.id;
                return (
                  <MessageRow
                    key={msg.id}
                    msg={msg}
                    isMine={myKnownIds.has(String(msg.senderId || ''))}
                    isPinned={Boolean(pinnedMsg && pinnedMsg.id === msg.id)}
                    isFav={favIds.has(msg.id)}
                    isHighlighted={highlightedId === msg.id}
                    isGiftOpened={openedGifts.has(msg.id)}
                    senderProfile={peerProfiles.get(msg.senderId)}
                    activeVoiceId={isActiveVoiceRow ? activeVoiceId : ''}
                    voicePlaying={isActiveVoiceRow ? voicePlaying : false}
                    voiceProgress={isActiveVoiceRow ? voiceProgress : 0}
                    voiceCurSec={isActiveVoiceRow ? voiceCurSec : 0}
                    voiceDurSec={voiceDurMap[msg.id] ?? msg.audioDuration ?? 0}
                    onJumpToMessage={scrollToMessageById}
                    onOpenPeerProfile={onOpenPeerProfile}
                    onOpenActions={onOpenMessageActions}
                    onSwipeReply={onSetReplyTarget}
                    onOpenSticker={onOpenStickerActions}
                    onOpenImage={onOpenLightbox}
                    onOpenViewOnce={onOpenViewOnce}
                    onToggleVoice={handleVoiceToggle}
                    onSeekVoice={handleVoiceSeek}
                    onUnwrapGift={onUnwrapGift}
                  />
                );
              })
            )}
          </div>

          {showScrollDown && !stickerTrayOpen && !attachTrayOpen && !quickRepliesOpen && (
            <button
              type="button"
              className="fino-scroll-bottom-btn"
              aria-label="Ir al último mensaje"
              onClick={() => {
                if (messagesScrollRef.current) {
                  messagesScrollRef.current.scrollTo({
                    top: messagesScrollRef.current.scrollHeight,
                    behavior: settings.noAnim ? 'auto' : 'smooth',
                  });
                }
              }}
            >
              <svg viewBox="0 0 24 24">
                <polyline points="6 9 12 15 18 9" />
              </svg>
            </button>
          )}

          {/* COMPOSER & TRAYS */}
          <div className="composer-wrap">
            {scheduledCount > 0 && (
              <button
                type="button"
                className="scheduled-pending-banner"
                onClick={() => onOpenScheduleModal('')}
              >
                <span>⏰ {scheduledCount} mensaje{scheduledCount === 1 ? '' : 's'} programado{scheduledCount === 1 ? '' : 's'}</span>
                <span>Ver ›</span>
              </button>
            )}

            {replyTarget && (
              <div className="reply-preview-bar">
                <div className="reply-preview-meta">
                  <div className="reply-preview-title">
                    Respondiendo a {replyTarget.senderName}
                  </div>
                  <div className="reply-preview-body">{replyTarget.snippet}</div>
                </div>
                <button
                  className="pinned-msg-close"
                  type="button"
                  aria-label="Cancelar respuesta"
                  onClick={onCancelReply}
                >
                  ×
                </button>
              </div>
            )}

            {attachTrayOpen && (
              <div className="attach-tray liquid-glass">
                <button
                  type="button"
                  className="attach-tile glass-interactive"
                  onClick={() => {
                    if (cameraInputRef.current) {
                      cameraInputRef.current.value = '';
                      cameraInputRef.current.click();
                    }
                  }}
                >
                  <span className="attach-tile-icon">📸</span>
                  <span>Cámara</span>
                </button>
                <button
                  type="button"
                  className="attach-tile glass-interactive"
                  onClick={() => {
                    if (imageInputRef.current) {
                      imageInputRef.current.value = '';
                      imageInputRef.current.click();
                    }
                  }}
                >
                  <span className="attach-tile-icon">🖼</span>
                  <span>Foto</span>
                </button>
                <button
                  type="button"
                  className="attach-tile glass-interactive"
                  onClick={() => {
                    if (viewOnceInputRef.current) {
                      viewOnceInputRef.current.value = '';
                      viewOnceInputRef.current.click();
                    }
                  }}
                >
                  <span className="attach-tile-icon view-once-tile-icon">1</span>
                  <span>Ver 1 vez</span>
                </button>
                <button
                  type="button"
                  className="attach-tile glass-interactive"
                  onClick={() => {
                    if (videoInputRef.current) {
                      videoInputRef.current.value = '';
                      videoInputRef.current.click();
                    }
                  }}
                >
                  <span className="attach-tile-icon">🎥</span>
                  <span>Video</span>
                </button>
                <button
                  type="button"
                  className="attach-tile glass-interactive"
                  onClick={() => {
                    if (audioInputRef.current) {
                      audioInputRef.current.value = '';
                      audioInputRef.current.click();
                    }
                  }}
                >
                  <span className="attach-tile-icon">🎵</span>
                  <span>Audio</span>
                </button>
                <button
                  type="button"
                  className="attach-tile glass-interactive"
                  onClick={() => {
                    setAttachTrayOpen(false);
                    onOpenGiftComposer();
                  }}
                >
                  <span className="attach-tile-icon">🎁</span>
                  <span>Regalo</span>
                </button>
                <button
                  type="button"
                  className="attach-tile glass-interactive"
                  onClick={() => {
                    const draft = textInput.trim();
                    setAttachTrayOpen(false);
                    onOpenScheduleModal(draft);
                    if (draft) setTextInput('');
                  }}
                >
                  <span className="attach-tile-icon">⏰</span>
                  <span>Programar</span>
                </button>
              </div>
            )}

            {stickerTrayOpen && (
              <div className="sticker-tray">
                <div className="sticker-tray-head">
                  <span className="sticker-tray-title">Stickers (Online y Sin Wi-Fi)</span>
                  <button
                    className="mini-chip active"
                    type="button"
                    onClick={() => {
                      setStickerTrayOpen(false);
                      onOpenStickerStudio();
                    }}
                  >
                    + Crear Sticker
                  </button>
                </div>
                <div className="sticker-grid">
                  {allTrayStickers.length === 0 ? (
                    <div className="sticker-empty-hint">
                      No tienes stickers aún. Crea uno (incluso con sonido) o descarga paquetes en la Workshop.
                    </div>
                  ) : (
                    allTrayStickers.map((st) => {
                      const isVid = Boolean(st.isVideo) || isVideoStickerSrc(st.data);
                      return (
                        <div
                          key={st.id}
                          className="sticker-cell glass-interactive"
                          onClick={() => {
                            onSendSticker(st.data, st.audio, st.audioDuration, {
                              isVideo: isVid,
                              muted: st.muted,
                              textOverlay: st.textOverlay,
                            });
                            setStickerTrayOpen(false);
                          }}
                        >
                          {isVid ? (
                            <video
                              src={st.data}
                              autoPlay
                              loop
                              muted
                              playsInline
                              className="sticker-tray-video"
                            />
                          ) : (
                            <img src={st.data} alt="Sticker" loading="lazy" />
                          )}
                          {(st.audio || (isVid && !st.muted)) && (
                            <span className="sticker-audio-badge" title="Sticker con sonido">
                              🔊
                            </span>
                          )}
                          {isVid && (
                            <span className="sticker-video-badge" title="Video sticker 120 FPS">
                              ▶
                            </span>
                          )}
                          <button
                            type="button"
                            className="sticker-del-badge"
                            aria-label="Eliminar sticker"
                            onClick={(ev) => {
                              ev.stopPropagation();
                              onDeleteSticker(st.id);
                            }}
                          >
                            ×
                          </button>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            )}

            {quickRepliesOpen && !isAudioRecording && (
              <div className="fino-quick-replies" role="region" aria-label="Respuestas rápidas">
                {['👋 Hola', '👍 Ok', '😂 Jaja', '🔥 ¡Genial!', '🎮 ¿Jugamos?', '⏳ Voy'].map((reply) => (
                  <button
                    key={reply}
                    type="button"
                    className="fino-quick-reply-chip"
                    onClick={() => {
                      onSendMessage({ text: reply });
                      setQuickRepliesOpen(false);
                    }}
                  >
                    {reply}
                  </button>
                ))}
              </div>
            )}

            <form className="composer-bar liquid-glass" onSubmit={handleComposerSubmit}>
              <input
                ref={imageInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => handleImageFile(e, false)}
              />
              <input
                ref={viewOnceInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={handleViewOnceFile}
              />
              <input
                ref={cameraInputRef}
                type="file"
                accept="image/*"
                capture="environment"
                className="hidden"
                onChange={(e) => handleImageFile(e, true)}
              />
              <input
                ref={videoInputRef}
                type="file"
                accept="video/*"
                className="hidden"
                onChange={handleVideoFile}
              />
              <input
                ref={audioInputRef}
                type="file"
                accept="audio/*"
                className="hidden"
                onChange={handleAudioFile}
              />

              {!isAudioRecording ? (
                <div className="composer-row-inner fino-composer-tray">
                  <div className="wa-composer-pill fino-composer-pill">
                    <button
                      className={`wa-composer-icon-btn${stickerTrayOpen ? ' active-accent' : ''}`}
                      type="button"
                      aria-label="Stickers"
                      onClick={() => {
                        setAttachTrayOpen(false);
                        setQuickRepliesOpen(false);
                        setStickerTrayOpen((v) => !v);
                      }}
                    >
                      <svg viewBox="0 0 24 24">
                        <circle cx="12" cy="12" r="9" />
                        <path d="M8.5 14.5a4 4 0 0 0 7 0" />
                        <circle cx="9" cy="10" r="1" fill="currentColor" stroke="none" />
                        <circle cx="15" cy="10" r="1" fill="currentColor" stroke="none" />
                      </svg>
                    </button>

                    <button
                      className={`wa-composer-icon-btn${quickRepliesOpen ? ' active-accent' : ''}`}
                      type="button"
                      aria-label="Respuestas rápidas"
                      title="Respuestas rápidas"
                      onClick={() => {
                        setStickerTrayOpen(false);
                        setAttachTrayOpen(false);
                        setQuickRepliesOpen((v) => !v);
                      }}
                    >
                      <svg viewBox="0 0 24 24">
                        <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" />
                      </svg>
                    </button>

                    <textarea
                      ref={textareaRef}
                      className="composer-input"
                      rows={1}
                      placeholder="Mensaje"
                      value={textInput}
                      onChange={(e) => {
                        setTextInput(e.target.value);
                        const el = e.currentTarget;
                        if (resizeRafRef.current !== null) cancelAnimationFrame(resizeRafRef.current);
                        resizeRafRef.current = requestAnimationFrame(() => {
                          resizeRafRef.current = null;
                          el.style.height = 'auto';
                          el.style.height = `${Math.min(el.scrollHeight, 110)}px`;
                        });
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && !e.shiftKey) {
                          e.preventDefault();
                          handleComposerSubmit();
                        }
                      }}
                    />

                    <button
                      className={`wa-composer-icon-btn${attachTrayOpen ? ' active-accent' : ''}`}
                      type="button"
                      aria-label="Adjuntar archivo, regalo o programar"
                      onClick={() => {
                        setStickerTrayOpen(false);
                        setAttachTrayOpen((v) => !v);
                      }}
                    >
                      <svg viewBox="0 0 24 24">
                        <path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48" />
                      </svg>
                    </button>

                    {!textInput.trim() && (
                      <button
                        className="wa-composer-icon-btn"
                        type="button"
                        aria-label="Cámara rápida"
                        onClick={() => {
                          if (cameraInputRef.current) {
                            cameraInputRef.current.value = '';
                            cameraInputRef.current.click();
                          }
                        }}
                      >
                        <svg viewBox="0 0 24 24">
                          <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
                          <circle cx="12" cy="13" r="4" />
                        </svg>
                      </button>
                    )}
                  </div>

                  {textInput.trim().length > 0 ? (
                    <button
                      className="send-circle-btn wa-send-btn fino-send-jewel glass-interactive"
                      type="submit"
                      aria-label="Enviar"
                    >
                      <svg viewBox="0 0 24 24">
                        <line x1="22" y1="2" x2="11" y2="13" />
                        <polygon points="22 2 15 22 11 13 2 9 22 2" />
                      </svg>
                    </button>
                  ) : (
                    <button
                      className="send-circle-btn wa-send-btn fino-send-jewel voice glass-interactive"
                      type="button"
                      aria-label="Grabar nota de voz"
                      onClick={onStartAudioRecording}
                    >
                      <svg viewBox="0 0 24 24">
                        <path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z" />
                        <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
                        <line x1="12" y1="19" x2="12" y2="23" />
                      </svg>
                    </button>
                  )}
                </div>
              ) : (
                <div className="recording-bar">
                  <button
                    className="icon-circle-btn glass-interactive"
                    type="button"
                    aria-label="Cancelar grabación"
                    onClick={onCancelAudioRecording}
                  >
                    <svg viewBox="0 0 24 24">
                      <line x1="18" y1="6" x2="6" y2="18" />
                      <line x1="6" y1="6" x2="18" y2="18" />
                    </svg>
                  </button>
                  <div className="recording-status">
                    <span className="rec-pulse-dot" />
                    <span>
                      {String(Math.floor(audioRecSeconds / 60)).padStart(2, '0')}:
                      {String(audioRecSeconds % 60).padStart(2, '0')}
                    </span>
                    <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', fontWeight: 500 }}>
                      Grabando audio…
                    </span>
                  </div>
                  <button
                    className="send-circle-btn glass-interactive"
                    type="button"
                    aria-label="Enviar nota de voz"
                    onClick={onStopAudioRecording}
                  >
                    <svg viewBox="0 0 24 24">
                      <path d="M12 19V5" />
                      <path d="M5 12l7-7 7 7" />
                    </svg>
                  </button>
                </div>
              )}
            </form>
          </div>
        </>
      )}
    </section>
  );
};

interface MessageRowProps {
  msg: ChatMessage;
  isMine: boolean;
  isPinned: boolean;
  isFav: boolean;
  isHighlighted: boolean;
  isGiftOpened: boolean;
  senderProfile?: ProfileData;
  activeVoiceId: string;
  voicePlaying: boolean;
  voiceProgress: number;
  voiceCurSec: number;
  voiceDurSec: number;
  onJumpToMessage: (msgId: string) => void;
  onOpenPeerProfile: (profile: Partial<ProfileData>) => void;
  onOpenActions: (msg: ChatMessage) => void;
  onSwipeReply: (msg: ChatMessage) => void;
  onOpenSticker: (msg: ChatMessage) => void;
  onOpenImage: (src: string) => void;
  onOpenViewOnce: (msg: ChatMessage) => void;
  onToggleVoice: (msg: ChatMessage) => void;
  onSeekVoice: (msgId: string, pct: number) => void;
  onUnwrapGift: (msgId: string) => void;
}

const MessageRow: React.FC<MessageRowProps> = React.memo(
  ({
    msg,
    isMine,
    isPinned,
    isFav,
    isHighlighted,
    isGiftOpened,
    senderProfile,
    activeVoiceId,
    voicePlaying,
    voiceProgress,
    voiceCurSec,
    voiceDurSec,
    onJumpToMessage,
    onOpenPeerProfile,
    onOpenActions,
    onSwipeReply,
    onOpenSticker,
    onOpenImage,
    onOpenViewOnce,
    onToggleVoice,
    onSeekVoice,
    onUnwrapGift,
  }) => {
    const innerRef = useRef<HTMLDivElement | null>(null);
    const badgeRef = useRef<HTMLSpanElement | null>(null);
    const touchState = useRef({
      startX: 0,
      startY: 0,
      swiping: false,
      aborted: false,
      triggeredReply: false,
      suppressTap: false,
      longPressTimer: null as number | null,
    });

    if (msg.isSystem) {
      return (
        <div className="msg-system-pill" data-msg-id={msg.id}>
          <span>{msg.text}</span>
        </div>
      );
    }

    const isDel = Boolean(msg.deletedForAll);
    const isActiveVoice = activeVoiceId === msg.id;

    const clearLongPress = () => {
      if (touchState.current.longPressTimer !== null) {
        window.clearTimeout(touchState.current.longPressTimer);
        touchState.current.longPressTimer = null;
      }
    };

    const handleTouchStart = (e: React.TouchEvent) => {
      if (e.touches.length !== 1) return;
      const t = e.touches[0];
      touchState.current.startX = t.clientX;
      touchState.current.startY = t.clientY;
      touchState.current.swiping = false;
      touchState.current.aborted = false;
      touchState.current.triggeredReply = false;
      touchState.current.suppressTap = false;
      clearLongPress();
      touchState.current.longPressTimer = window.setTimeout(() => {
        touchState.current.longPressTimer = null;
        touchState.current.suppressTap = true;
        try {
          navigator.vibrate?.(16);
        } catch {
          // ignore
        }
        onOpenActions(msg);
      }, 420);
    };

    const handleTouchMove = (e: React.TouchEvent) => {
      if (e.touches.length !== 1 || touchState.current.aborted) return;
      const t = e.touches[0];
      const dx = t.clientX - touchState.current.startX;
      const dy = t.clientY - touchState.current.startY;
      if (Math.abs(dx) > 9 || Math.abs(dy) > 9) clearLongPress();

      if (!touchState.current.swiping) {
        if (Math.abs(dy) > 12 && Math.abs(dy) >= Math.abs(dx)) {
          touchState.current.aborted = true;
          return;
        }
        if (dx > 12 && Math.abs(dx) > Math.abs(dy) * 1.3 && !isDel) {
          touchState.current.swiping = true;
        }
      }

      if (touchState.current.swiping && innerRef.current && badgeRef.current) {
        const latestDx = Math.min(76, Math.max(0, dx));
        if (latestDx >= 52 && !touchState.current.triggeredReply) {
          touchState.current.triggeredReply = true;
          try {
            navigator.vibrate?.(14);
          } catch {
            // ignore
          }
        }
        innerRef.current.style.transform = `translate3d(${latestDx}px, 0, 0)`;
        const prog = Math.min(1, latestDx / 52);
        badgeRef.current.style.opacity = String(prog);
        badgeRef.current.style.transform = `translate3d(0, -50%, 0) scale(${(0.6 + 0.4 * prog).toFixed(2)})`;
      }
    };

    const finishTouch = () => {
      clearLongPress();
      if (touchState.current.swiping && innerRef.current && badgeRef.current) {
        touchState.current.swiping = false;
        innerRef.current.style.transition = 'transform 0.18s ease';
        innerRef.current.style.transform = 'translate3d(0, 0, 0)';
        badgeRef.current.style.opacity = '0';
        window.setTimeout(() => {
          if (innerRef.current) innerRef.current.style.transition = '';
        }, 190);
        if (touchState.current.triggeredReply && !isDel) {
          touchState.current.suppressTap = true;
          onSwipeReply(msg);
        }
      }
      if (touchState.current.suppressTap) {
        window.setTimeout(() => {
          touchState.current.suppressTap = false;
        }, 260);
      }
    };

    return (
      <div
        className={`msg-row ${isMine ? 'mine' : 'theirs'}${isHighlighted ? ' highlight-flash' : ''}`}
        data-msg-id={msg.id}
        data-ts={msg.ts || 0}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={finishTouch}
        onTouchCancel={finishTouch}
        onContextMenu={(e) => {
          e.preventDefault();
          onOpenActions(msg);
        }}
      >
        <span ref={badgeRef} className="msg-swipe-reply-badge" aria-hidden="true">
          <svg viewBox="0 0 24 24">
            <polyline points="9 17 4 12 9 7" />
            <path d="M20 18v-2a4 4 0 0 0-4-4H4" />
          </svg>
        </span>

        <div ref={innerRef} className="msg-swipe-inner">
          {!isMine && msg.senderName && (
            <div
              className="msg-sender-row"
              onClick={() => {
                if (touchState.current.suppressTap) return;
                onOpenPeerProfile(
                  senderProfile || {
                    clientId: msg.senderId,
                    name: msg.senderName,
                    bio: 'Participante de sala',
                  }
                );
              }}
            >
              <span className="msg-sender-avatar">
                {senderProfile?.avatarData ? (
                  <img src={senderProfile.avatarData} alt="" loading="lazy" decoding="async" />
                ) : (
                  msg.senderName.trim()[0]?.toUpperCase() || 'U'
                )}
              </span>
              <span
                className="msg-sender"
                style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}
              >
                <span>{msg.senderName}</span>
                <VerifiedBadge
                  isVerified={senderProfile?.isVerified}
                  isCreator={senderProfile?.isCreator}
                  size={13}
                />
              </span>
            </div>
          )}

          <div
            className={`msg-bubble${!isDel && !msg.viewOnce && (msg.image || msg.video) ? ' has-image' : ''}${
              !isDel && msg.sticker ? ' is-sticker' : ''
            }${!isDel && msg.gift ? ' is-gift' : ''}${!isDel && msg.viewOnce ? ' is-view-once' : ''}${isDel ? ' is-deleted' : ''}`}
          >
            {isDel ? (
              <div className="msg-text">
                {isMine ? '🚫 Eliminaste este mensaje' : '🚫 Este mensaje fue eliminado'}
              </div>
            ) : (
              <>
                {msg.replyTo && msg.replyTo.id && (
                  <div
                    className="msg-reply-quote"
                    onClick={(e) => {
                      e.stopPropagation();
                      if (!touchState.current.suppressTap && msg.replyTo?.id) {
                        onJumpToMessage(msg.replyTo.id);
                      }
                    }}
                  >
                    <span className="msg-reply-author">
                      {msg.replyTo.senderName || 'Respuesta'}
                    </span>
                    <span className="msg-reply-snippet">
                      {msg.replyTo.snippet || ''}
                    </span>
                  </div>
                )}

                {msg.gift && (
                  <GiftBubbleCard
                    msg={msg}
                    isOpened={isGiftOpened}
                    onUnwrap={onUnwrapGift}
                  />
                )}

                {msg.sticker && (() => {
                  const isVid = Boolean(msg.stickerIsVideo) || isVideoStickerSrc(msg.sticker);
                  const ov = msg.stickerTextOverlay;
                  return (
                    <div className="msg-sticker-wrap">
                      {isVid ? (
                        <video
                          className="msg-sticker-img msg-sticker-video"
                          src={msg.sticker}
                          autoPlay
                          loop
                          playsInline
                          muted={Boolean(msg.stickerMuted)}
                          onClick={(e) => {
                            if (touchState.current.suppressTap) return;
                            const v = e.currentTarget;
                            if (!msg.stickerMuted) {
                              v.muted = !v.muted;
                              v.play().catch(() => {});
                            } else if (msg.stickerAudio) {
                              void playStickerSound(msg.stickerAudio);
                            } else {
                              onOpenSticker(msg);
                            }
                          }}
                        />
                      ) : (
                        <img
                          className="msg-sticker-img"
                          src={msg.sticker}
                          alt={msg.stickerAudio ? 'Sticker sonoro' : 'Sticker'}
                          decoding="async"
                          onClick={() => {
                            if (touchState.current.suppressTap) return;
                            if (msg.stickerAudio) {
                              void playStickerSound(msg.stickerAudio);
                            } else {
                              onOpenSticker(msg);
                            }
                          }}
                        />
                      )}
                      {ov?.text && (
                        <span
                          className="msg-sticker-overlay-text"
                          style={{
                            left: `${ov.x}%`,
                            top: `${ov.y}%`,
                            fontFamily: ov.font,
                            fontSize: `${Math.max(11, Math.round(ov.size * 0.62))}px`,
                            color: ov.color,
                            WebkitTextStroke: ov.color === '#111113' ? '1px #fff' : '1px #111',
                          }}
                        >
                          {ov.text}
                        </span>
                      )}
                      {(msg.stickerAudio || (isVid && !msg.stickerMuted)) && (
                        <button
                          type="button"
                          className="msg-sticker-sound-btn"
                          aria-label="Reproducir sonido del sticker"
                          onClick={(e) => {
                            e.stopPropagation();
                            if (msg.stickerAudio) {
                              void playStickerSound(msg.stickerAudio);
                            } else {
                              const parent = e.currentTarget.parentElement;
                              const v = parent?.querySelector('video');
                              if (v) {
                                v.currentTime = 0;
                                v.muted = false;
                                v.play().catch(() => {});
                              }
                            }
                          }}
                        >
                          🔊 {msg.stickerAudioDuration ? `${msg.stickerAudioDuration}s` : ''}
                        </button>
                      )}
                      {(msg.stickerAudio || isVid) && (
                        <button
                          type="button"
                          className="msg-sticker-info-btn"
                          aria-label="Opciones del sticker"
                          onClick={(e) => {
                            e.stopPropagation();
                            onOpenSticker(msg);
                          }}
                        >
                          +
                        </button>
                      )}
                    </div>
                  );
                })()}

                {msg.viewOnce ? (
                  msg.viewOnceOpened || (!isMine && !msg.image) ? (
                    <div className="view-once-pill opened">
                      <span className="view-once-pill-dot opened">1</span>
                      <span>Foto abierta · Ya no está disponible</span>
                    </div>
                  ) : isMine ? (
                    <div className="view-once-pill sent">
                      <span className="view-once-pill-dot">1</span>
                      <span>Foto para ver una vez enviada</span>
                    </div>
                  ) : (
                    <button
                      type="button"
                      className="view-once-pill unread"
                      onClick={() => {
                        if (!touchState.current.suppressTap) onOpenViewOnce(msg);
                      }}
                    >
                      <span className="view-once-pill-dot">1</span>
                      <span>Foto para ver una sola vez</span>
                      <span className="view-once-pill-shield">🛡</span>
                    </button>
                  )
                ) : (
                  msg.image && (
                    <img
                      className="msg-image"
                      src={msg.image}
                      alt="Imagen"
                      loading="lazy"
                      decoding="async"
                      onClick={() => {
                        if (!touchState.current.suppressTap) onOpenImage(msg.image);
                      }}
                    />
                  )
                )}

                {msg.video && (
                  <VideoBubblePlayer
                    src={msg.video}
                    poster={msg.videoPoster}
                    duration={msg.videoDuration}
                  />
                )}

                {msg.audio && (
                  <VoiceNotePlayer
                    msg={msg}
                    isPlaying={isActiveVoice && voicePlaying}
                    progress={isActiveVoice ? voiceProgress : 0}
                    currentTimeSec={isActiveVoice ? voiceCurSec : 0}
                    durationSec={voiceDurSec}
                    onPlayStateRequest={onToggleVoice}
                    onSeek={onSeekVoice}
                  />
                )}

                {msg.text && (
                  <div
                    className="msg-text"
                    style={msg.image || msg.video ? { padding: '8px 8px 4px' } : undefined}
                  >
                    {msg.text}
                  </div>
                )}
              </>
            )}
          </div>

          <div className="msg-time">
            {(isPinned || isFav) && (
              <span className="msg-meta-badge">
                {[isPinned ? '📌' : '', isFav ? '★' : ''].filter(Boolean).join(' ')}
              </span>
            )}
            <span>{formatTime(msg.ts)}</span>
            {isMine && !isDel && (
              <span
                className={`msg-delivery-tick fino-tick-wrap${msg.deliveryStatus === 'pending' ? ' pending' : ' read'}`}
                title={msg.deliveryStatus === 'pending' ? 'Enviando…' : 'Entregado'}
                aria-label={msg.deliveryStatus === 'pending' ? 'Enviando' : 'Entregado'}
              >
                <span className={`fino-tick-dot${msg.deliveryStatus === 'pending' ? ' pending' : ' read'}`} />
              </span>
            )}
            <button
              type="button"
              className="msg-desktop-menu-btn"
              aria-label="Opciones del mensaje"
              onClick={() => onOpenActions(msg)}
            >
              •••
            </button>
          </div>
        </div>
      </div>
    );
  }
);
