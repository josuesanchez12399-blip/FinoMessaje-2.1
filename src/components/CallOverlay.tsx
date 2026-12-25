import React, { useEffect, useRef, useState } from 'react';
import type { AppSettings } from '../types';
import {
  GREEN_SCREEN_BGS,
  type GreenScreenBgId,
  VIDEO_FILTER_PRESETS,
  type VideoFilterId,
} from '../services/videoFilters';
import {
  VOICE_EFFECT_PRESETS,
  type VoiceEffectId,
} from '../services/voiceEffects';

interface IncomingCallBannerProps {
  open: boolean;
  callerName: string;
  modeText: string;
  onDecline: () => void;
  onAccept: () => void;
}

export const IncomingCallBanner: React.FC<IncomingCallBannerProps> = ({
  open,
  callerName,
  modeText,
  onDecline,
  onAccept,
}) => (
  <div
    className={`incoming-banner discord-incoming${open ? ' open' : ''}`}
    role="alertdialog"
    aria-label="Llamada entrante"
  >
    <div className="incoming-info">
      <h4>{callerName || 'Llamada entrante'}</h4>
      <p>{modeText || 'Canal de voz'}</p>
    </div>
    <div className="incoming-btns">
      <button
        className="btn-decline-glass glass-interactive"
        type="button"
        onClick={onDecline}
      >
        Rechazar
      </button>
      <button
        className="btn-accept-glass glass-interactive"
        type="button"
        onClick={onAccept}
      >
        Responder
      </button>
    </div>
  </div>
);

interface CallOverlayProps {
  open: boolean;
  minimized: boolean;
  mode: 'audio' | 'video';
  myName?: string;
  myAvatarData?: string;
  peerName: string;
  peerAvatarData: string;
  roomLabel?: string;
  timerText: string;
  connectionStatus?: string;
  hasRemoteVideo: boolean;
  hasLocalVideo: boolean;
  isMicMuted: boolean;
  isDeafened?: boolean;
  isCamOff: boolean;
  isScreenSharing?: boolean;
  voiceEffect?: VoiceEffectId;
  voiceMonitor?: boolean;
  settings: AppSettings;
  callWallpaperVideoUrl: string;
  remoteStream: MediaStream | null;
  localStream: MediaStream | null;
  onMinimize: () => void;
  onExpand: () => void;
  onOpenCallWallpaperSettings: () => void;
  onToggleMic: () => void;
  onToggleDeafen?: () => void;
  onToggleCam: () => void;
  onToggleScreenShare?: () => void;
  onChangeVoiceEffect?: (effect: VoiceEffectId) => void;
  onToggleVoiceMonitor?: () => void;
  onOpenGames?: () => void;
  onFlipCamera?: () => void;
  videoFilter?: VideoFilterId;
  greenBg?: GreenScreenBgId;
  greenBgImageUrl?: string;
  greenSensitivity?: number;
  onChangeVideoFilter?: (filter: VideoFilterId) => void;
  onChangeGreenBg?: (bg: GreenScreenBgId) => void;
  onChangeGreenSensitivity?: (val: number) => void;
  onPickGreenBgImage?: (file: File) => void;
  onHangup: () => void;
}

function useSpeakingDetector(stream: MediaStream | null, enabled: boolean): boolean {
  const [speaking, setSpeaking] = useState(false);

  useEffect(() => {
    if (!enabled || !stream || stream.getAudioTracks().length === 0) {
      setSpeaking(false);
      return;
    }
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    let ctx: AudioContext | null = null;
    let rafId = 0;
    let lastCheck = 0;
    let lastActiveTs = 0;
    let isCurrentlySpeaking = false;
    let mounted = true;
    try {
      ctx = new AudioCtx();
      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }
      const src = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.5;
      src.connect(analyser);
      const data = new Uint8Array(analyser.frequencyBinCount);

      const tick = (ts: number) => {
        if (!mounted) return;
        if (ts - lastCheck > 55) {
          lastCheck = ts;
          analyser.getByteFrequencyData(data);
          let sum = 0;
          // Focus slightly on voice frequencies for crisp speech detection
          const endBin = Math.min(data.length, 48);
          for (let i = 1; i < endBin; i++) sum += data[i];
          const avg = sum / Math.max(1, endBin - 1);
          if (avg > 12) {
            lastActiveTs = ts;
            if (!isCurrentlySpeaking) {
              isCurrentlySpeaking = true;
              setSpeaking(true);
            }
          } else if (isCurrentlySpeaking && ts - lastActiveTs > 220) {
            isCurrentlySpeaking = false;
            setSpeaking(false);
          }
        }
        rafId = requestAnimationFrame(tick);
      };
      rafId = requestAnimationFrame(tick);
    } catch {
      // ignore analyser errors
    }

    return () => {
      mounted = false;
      if (rafId) cancelAnimationFrame(rafId);
      if (ctx) ctx.close().catch(() => {});
    };
  }, [stream, enabled]);

  return speaking;
}

const SpeakingEqualizer: React.FC = () => (
  <span className="dc-speaking-chip" aria-label="Hablando">
    <span className="dc-eq-bars" aria-hidden="true">
      <i />
      <i />
      <i />
    </span>
    Hablando
  </span>
);

export const CallOverlay: React.FC<CallOverlayProps> = ({
  open,
  minimized,
  mode,
  myName = 'Tú',
  myAvatarData = '',
  peerName,
  peerAvatarData,
  roomLabel = 'Canal de Voz',
  timerText,
  connectionStatus,
  hasRemoteVideo,
  hasLocalVideo,
  isMicMuted,
  isDeafened = false,
  isCamOff,
  isScreenSharing = false,
  voiceEffect = 'normal',
  voiceMonitor = false,
  settings,
  callWallpaperVideoUrl,
  remoteStream,
  localStream,
  onMinimize,
  onExpand,
  onOpenCallWallpaperSettings,
  onToggleMic,
  onToggleDeafen,
  onToggleCam,
  onToggleScreenShare,
  onChangeVoiceEffect,
  onToggleVoiceMonitor,
  onOpenGames,
  onFlipCamera,
  videoFilter = 'none',
  greenBg = 'aurora',
  greenBgImageUrl = '',
  greenSensitivity = 0.55,
  onChangeVideoFilter,
  onChangeGreenBg,
  onChangeGreenSensitivity,
  onPickGreenBgImage,
  onHangup,
}) => {
  const callWpVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null);
  const remoteAudioRef = useRef<HTMLAudioElement | null>(null);
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const gsFileRef = useRef<HTMLInputElement | null>(null);
  const [audioBlocked, setAudioBlocked] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [greenDrawerOpen, setGreenDrawerOpen] = useState(false);
  const [voiceTrayOpen, setVoiceTrayOpen] = useState(false);

  const remoteSpeaking = useSpeakingDetector(remoteStream, open && !isDeafened);
  const localSpeaking = useSpeakingDetector(localStream, open && !isMicMuted);

  useEffect(() => {
    if (!open || mode !== 'video') {
      setFiltersOpen(false);
      setGreenDrawerOpen(false);
    }
    if (!open) {
      setVoiceTrayOpen(false);
    }
  }, [open, mode]);

  const isCallWpVideo =
    settings.callWallpaper === 'custom' &&
    settings.customCallWallpaperIsVideo &&
    Boolean(callWallpaperVideoUrl);

  useEffect(() => {
    const v = callWpVideoRef.current;
    if (!v || !isCallWpVideo) return;
    if (open && !minimized && !settings.pauseVideos) {
      v.play().catch(() => {});
    } else {
      try {
        v.pause();
      } catch {
        // ignore
      }
    }
  }, [open, minimized, settings.pauseVideos, isCallWpVideo, callWallpaperVideoUrl]);

  // Keep dedicated remote audio always connected & alive even while minimized
  useEffect(() => {
    setAudioBlocked(false);
    const rv = remoteVideoRef.current;
    const ra = remoteAudioRef.current;

    if (rv) {
      rv.srcObject = remoteStream;
      if (remoteStream && !minimized) {
        rv.muted = true;
        rv.play().catch(() => {});
      }
    }
    if (ra) {
      ra.srcObject = remoteStream;
      ra.volume = isDeafened ? 0 : 1;
      ra.muted = isDeafened;
      if (remoteStream && open) {
        ra.play()
          .then(() => setAudioBlocked(false))
          .catch(() => setAudioBlocked(true));
      }
    }
  }, [remoteStream, open, minimized, isDeafened]);

  useEffect(() => {
    const lv = localVideoRef.current;
    if (!lv) return;
    const showLocal = (hasLocalVideo || isScreenSharing) && Boolean(localStream);
    lv.srcObject = showLocal ? localStream : null;
    if (showLocal && localStream && !minimized) {
      lv.play().catch(() => {});
    }
  }, [localStream, hasLocalVideo, isScreenSharing, minimized]);

  const handleUnlockAudio = () => {
    const ra = remoteAudioRef.current;
    const rv = remoteVideoRef.current;
    if (ra) {
      ra.muted = isDeafened;
      ra.play()
        .then(() => setAudioBlocked(false))
        .catch(() => {});
    }
    if (rv && hasRemoteVideo) {
      rv.play().catch(() => {});
    }
  };

  let cwClass = 'call-wallpaper-layer ';
  let cwStyle: React.CSSProperties = {};
  if (isCallWpVideo) {
    cwClass += 'cw-video';
  } else if (settings.callWallpaper === 'custom' && settings.customCallWallpaperData) {
    cwClass += 'cw-custom';
    cwStyle = { backgroundImage: `url("${settings.customCallWallpaperData}")` };
  } else {
    cwClass += `cw-${settings.callWallpaper || 'anim-aurora'}`;
  }

  const peerInitial = (peerName.trim()[0] || 'F').toUpperCase();
  const myInitial = (myName.trim()[0] || 'T').toUpperCase();
  const activeVoicePreset = VOICE_EFFECT_PRESETS.find((v) => v.id === voiceEffect);

  return (
    <>
      {/* Persistent audio element so voice stays alive while minimized or in background */}
      <audio ref={remoteAudioRef} autoPlay playsInline style={{ display: 'none' }} />

      {/* FLOATING DISCORD-STYLE MINI BAR WHEN MINIMIZED */}
      {open && minimized && (
        <div
          className={`dc-mini-call-bar${remoteSpeaking ? ' speaking' : ''}`}
          role="region"
          aria-label="Llamada minimizada"
        >
          <button type="button" className="dc-mini-call-info" onClick={onExpand}>
            <div className={`dc-mini-avatar${remoteSpeaking ? ' speaking' : ''}`}>
              {peerAvatarData ? <img src={peerAvatarData} alt={peerName} /> : peerInitial}
            </div>
            <div className="dc-mini-text">
              <strong>
                <span className="dc-live-dot" />
                {peerName || 'En llamada'}
              </strong>
              <span>
                {timerText || connectionStatus || 'Activa'}
                {isScreenSharing ? ' · Pantalla' : ''}
                {voiceEffect !== 'normal' ? ` · ${activeVoicePreset?.label}` : ''}
              </span>
            </div>
          </button>
          <div className="dc-mini-actions">
            <button
              type="button"
              className={`dc-mini-btn${isMicMuted ? ' muted' : ''}`}
              aria-label={isMicMuted ? 'Activar micrófono' : 'Silenciar'}
              onClick={onToggleMic}
            >
              {isMicMuted ? '🔇' : '🎙️'}
            </button>
            {onOpenGames && (
              <button
                type="button"
                className="dc-mini-btn"
                aria-label="Juegos en llamada"
                onClick={onOpenGames}
              >
                🎮
              </button>
            )}
            <button
              type="button"
              className="dc-mini-btn expand"
              aria-label="Abrir llamada"
              onClick={onExpand}
            >
              ⤢
            </button>
            <button
              type="button"
              className="dc-mini-btn hangup"
              aria-label="Colgar"
              onClick={onHangup}
            >
              ✕
            </button>
          </div>
        </div>
      )}

      {/* FULL DISCORD-STYLE VOICE / VIDEO CHANNEL STAGE */}
      <div
        className={`call-overlay discord-call-overlay${open && !minimized ? ' open' : ''}`}
        aria-label="Llamada activa estilo Discord"
        onClick={audioBlocked ? handleUnlockAudio : undefined}
      >
        <div className={cwClass} style={cwStyle} aria-hidden="true">
          {isCallWpVideo && (
            <video
              ref={callWpVideoRef}
              className="wallpaper-video"
              src={callWallpaperVideoUrl}
              autoPlay
              loop
              muted
              playsInline
            />
          )}
        </div>
        <div className="dc-call-scrim" aria-hidden="true" />

        {/* Discord Top Bar */}
        <div className="dc-call-header">
          <div className="dc-call-header-left">
            <button
              type="button"
              className="dc-header-btn"
              aria-label="Volver al chat (minimizar llamada)"
              onClick={onMinimize}
            >
              <svg viewBox="0 0 24 24">
                <polyline points="6 9 12 15 18 9" />
              </svg>
              <span>Chat</span>
            </button>
            <div className="dc-channel-title">
              <strong>
                <span className="dc-live-dot" />
                {roomLabel}
              </strong>
              <span>
                {timerText || connectionStatus || 'Conectando…'}
                {isScreenSharing ? ' · Compartiendo pantalla' : ''}
                {voiceEffect !== 'normal' ? ` · ${activeVoicePreset?.emoji} ${activeVoicePreset?.label}` : ''}
              </span>
            </div>
          </div>

          <div className="dc-call-header-right">
            {onOpenGames && (
              <button
                type="button"
                className="dc-header-btn accent"
                aria-label="Juegos en llamada"
                onClick={onOpenGames}
              >
                <span>🎮</span>
                <span>Juegos</span>
              </button>
            )}
            <button
              type="button"
              className="dc-header-btn"
              aria-label="Fondo de llamada"
              onClick={onOpenCallWallpaperSettings}
            >
              Fondo
            </button>
          </div>
        </div>

        {audioBlocked && open && !minimized && (
          <button
            type="button"
            className="call-audio-unlock-btn"
            onClick={handleUnlockAudio}
          >
            Tocar para activar audio
          </button>
        )}

        {/* Discord Participant Tiles Stage */}
        <div className={`dc-stage${hasRemoteVideo || isScreenSharing ? ' has-featured' : ''}`}>
          {/* Remote participant tile */}
          <div
            className={`dc-tile remote-tile${remoteSpeaking ? ' speaking' : ''}${
              hasRemoteVideo ? ' has-video' : ''
            }`}
          >
            <video
              ref={remoteVideoRef}
              className={`dc-tile-video${hasRemoteVideo ? ' visible' : ''}`}
              autoPlay
              playsInline
              muted
            />
            {!hasRemoteVideo && (
              <div className="dc-tile-avatar-wrap">
                <div className={`dc-tile-avatar${remoteSpeaking ? ' speaking' : ''}`}>
                  {peerAvatarData ? <img src={peerAvatarData} alt={peerName} /> : peerInitial}
                </div>
              </div>
            )}
            <div className="dc-tile-badge">
              <span className="dc-tile-name">{peerName || 'Conectando…'}</span>
              {remoteSpeaking && <SpeakingEqualizer />}
            </div>
          </div>

          {/* Local participant tile */}
          <div
            className={`dc-tile local-tile${localSpeaking ? ' speaking' : ''}${
              hasLocalVideo || isScreenSharing ? ' has-video' : ''
            }`}
          >
            <video
              ref={localVideoRef}
              className={`dc-tile-video${hasLocalVideo || isScreenSharing ? ' visible' : ''}${
                isScreenSharing ? ' screen-share' : ' mirror'
              }`}
              autoPlay
              playsInline
              muted
            />
            {!(hasLocalVideo || isScreenSharing) && (
              <div className="dc-tile-avatar-wrap">
                <div className={`dc-tile-avatar sm${localSpeaking ? ' speaking' : ''}`}>
                  {myAvatarData ? <img src={myAvatarData} alt={myName} /> : myInitial}
                </div>
              </div>
            )}
            {videoFilter === 'green_screen' && hasLocalVideo && !isScreenSharing && (
              <div className="dc-gs-live-pill">🟢 Pantalla verde</div>
            )}
            <div className="dc-tile-badge">
              <span className="dc-tile-name">
                {isScreenSharing ? 'Tu pantalla' : myName || 'Tú'}
                {isMicMuted ? ' · 🔇' : ''}
              </span>
              {localSpeaking && <SpeakingEqualizer />}
              {voiceEffect !== 'normal' && (
                <span className="dc-fx-chip">
                  {activeVoicePreset?.emoji} {activeVoicePreset?.label}
                </span>
              )}
            </div>
          </div>
        </div>

        {/* 15 Voice Modifiers Tray */}
        {voiceTrayOpen && onChangeVoiceEffect && (
          <div className="dc-voice-tray" role="region" aria-label="Modificadores de voz">
            <div className="dc-voice-tray-head">
              <div>
                <strong>Modificadores de voz (15 efectos)</strong>
                <span>Activo: {activeVoicePreset?.emoji} {activeVoicePreset?.label}</span>
              </div>
              <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                {onToggleVoiceMonitor && (
                  <button
                    type="button"
                    className={`mini-chip${voiceMonitor ? ' active' : ''}`}
                    onClick={onToggleVoiceMonitor}
                  >
                    {voiceMonitor ? 'Escucharme: ON' : 'Probar voz'}
                  </button>
                )}
                <button
                  type="button"
                  className="mini-chip"
                  onClick={() => setVoiceTrayOpen(false)}
                >
                  Listo
                </button>
              </div>
            </div>
            <div className="dc-voice-grid">
              {VOICE_EFFECT_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  className={`dc-voice-chip${voiceEffect === preset.id ? ' active' : ''}`}
                  onClick={() => onChangeVoiceEffect(preset.id)}
                >
                  <span className="dc-voice-emoji">{preset.emoji}</span>
                  <span className="dc-voice-label">{preset.label}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Hidden image picker for Green Screen custom background */}
        <input
          ref={gsFileRef}
          type="file"
          accept="image/*"
          style={{ display: 'none' }}
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f && onPickGreenBgImage) {
              onPickGreenBgImage(f);
            }
            if (gsFileRef.current) gsFileRef.current.value = '';
          }}
        />

        {/* Dedicated Green Screen (Pantalla verde) Tray */}
        {mode === 'video' && !isCamOff && greenDrawerOpen && onChangeVideoFilter && onChangeGreenBg && onChangeGreenSensitivity && (
          <div className="call-filter-tray dc-gs-tray" role="region" aria-label="Fondo de pantalla verde">
            <div className="dc-voice-tray-head">
              <div>
                <strong>🟢 Pantalla verde (Tu fondo)</strong>
                <span>Sube tu imagen o elige un fondo de estudio</span>
              </div>
              <div style={{ display: 'flex', gap: 6 }}>
                <button
                  type="button"
                  className="mini-chip"
                  onClick={() => {
                    onChangeVideoFilter('none');
                    setGreenDrawerOpen(false);
                  }}
                >
                  Desactivar
                </button>
                <button
                  type="button"
                  className="mini-chip active"
                  onClick={() => setGreenDrawerOpen(false)}
                >
                  Listo
                </button>
              </div>
            </div>

            <div className="dc-gs-upload-row">
              {greenBgImageUrl ? (
                <div className="dc-gs-thumb-preview">
                  <img src={greenBgImageUrl} alt="Fondo elegido" />
                </div>
              ) : (
                <div className="dc-gs-thumb-preview empty">🖼️</div>
              )}
              <button
                type="button"
                className="dc-gs-upload-btn"
                onClick={() => gsFileRef.current?.click()}
              >
                {greenBgImageUrl ? 'Cambiar mi imagen de fondo' : '+ Subir imagen de fondo'}
              </button>
            </div>

            <div className="call-filter-row">
              {GREEN_SCREEN_BGS.map((bg) => (
                <button
                  key={bg.id}
                  type="button"
                  className={`call-filter-chip sm${greenBg === bg.id ? ' active-green' : ''}`}
                  onClick={() => {
                    if (bg.id === 'image' && !greenBgImageUrl) {
                      gsFileRef.current?.click();
                    } else {
                      if (videoFilter !== 'green_screen') onChangeVideoFilter('green_screen');
                      onChangeGreenBg(bg.id);
                    }
                  }}
                >
                  {bg.id === 'image' ? (greenBgImageUrl ? 'Mi foto ✓' : 'Mi foto +') : bg.label}
                </button>
              ))}
            </div>

            <label className="call-gs-slider">
              <span>Sensibilidad</span>
              <input
                type="range"
                min={0.1}
                max={1}
                step={0.05}
                value={greenSensitivity}
                onChange={(e) => onChangeGreenSensitivity(Number(e.target.value))}
              />
              <b>{Math.round(greenSensitivity * 100)}%</b>
            </label>
            <p className="dc-gs-tip">Consejo: usa una pared o tela verde con buena luz para un recorte limpio.</p>
          </div>
        )}

        {/* Video Filters Tray */}
        {mode === 'video' && !isCamOff && filtersOpen && onChangeVideoFilter && (
          <div className="call-filter-tray" role="region" aria-label="Filtros de videollamada">
            <div className="dc-voice-tray-head">
              <div>
                <strong>Filtros de cámara</strong>
                <span>Toca un filtro para aplicarlo en vivo</span>
              </div>
              <button
                type="button"
                className="mini-chip"
                onClick={() => setFiltersOpen(false)}
              >
                Listo
              </button>
            </div>
            <div className="call-filter-row">
              {VIDEO_FILTER_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  className={`call-filter-chip${videoFilter === preset.id ? ' active' : ''}`}
                  onClick={() => {
                    onChangeVideoFilter(preset.id);
                    if (preset.id === 'green_screen') {
                      setFiltersOpen(false);
                      setGreenDrawerOpen(true);
                    }
                  }}
                >
                  {preset.id === 'green_screen' ? '🟢 Pantalla verde' : preset.label}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Discord-style Bottom Controls Dock */}
        <div className="dc-controls-dock">
          <button
            className={`dc-ctrl-btn${isMicMuted ? ' danger-soft' : ''}`}
            type="button"
            title={isMicMuted ? 'Activar micrófono' : 'Silenciar micrófono'}
            aria-label={isMicMuted ? 'Activar micrófono' : 'Silenciar micrófono'}
            onClick={onToggleMic}
          >
            <svg viewBox="0 0 24 24">
              <path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z" />
              <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
              <line x1="12" y1="19" x2="12" y2="23" />
              <line x1="8" y1="23" x2="16" y2="23" />
              {isMicMuted && <line x1="3" y1="3" x2="21" y2="21" />}
            </svg>
            <span>{isMicMuted ? 'Mute' : 'Micro'}</span>
          </button>

          {onToggleDeafen && (
            <button
              className={`dc-ctrl-btn${isDeafened ? ' danger-soft' : ''}`}
              type="button"
              title="Ensordecer audio"
              aria-label="Ensordecer"
              onClick={onToggleDeafen}
            >
              <svg viewBox="0 0 24 24">
                <path d="M3 18v-6a9 9 0 0 1 18 0v6" />
                <path d="M21 19a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3zM3 19a2 2 0 0 0 2 2h1a2 2 0 0 0 2-2v-3a2 2 0 0 0-2-2H3z" />
                {isDeafened && <line x1="3" y1="3" x2="21" y2="21" />}
              </svg>
              <span>Audio</span>
            </button>
          )}

          <button
            className={`dc-ctrl-btn${isCamOff && mode === 'video' ? ' danger-soft' : ''}${
              mode === 'video' && !isCamOff ? ' active-green' : ''
            }`}
            type="button"
            title="Cámara"
            aria-label={isCamOff ? 'Encender cámara' : 'Apagar cámara'}
            onClick={onToggleCam}
          >
            <svg viewBox="0 0 24 24">
              <polygon points="23 7 16 12 23 17 23 7" />
              <rect x="1" y="5" width="15" height="14" rx="3" ry="3" />
              {isCamOff && <line x1="2" y1="2" x2="22" y2="22" />}
            </svg>
            <span>Cámara</span>
          </button>

          {onToggleScreenShare && (
            <button
              className={`dc-ctrl-btn${isScreenSharing ? ' active-indigo' : ''}`}
              type="button"
              title="Compartir pantalla"
              aria-label={isScreenSharing ? 'Dejar de compartir pantalla' : 'Compartir pantalla'}
              onClick={onToggleScreenShare}
            >
              <svg viewBox="0 0 24 24">
                <rect x="2" y="3" width="20" height="14" rx="2" ry="2" />
                <line x1="8" y1="21" x2="16" y2="21" />
                <line x1="12" y1="17" x2="12" y2="21" />
                <polyline points="9 11 12 8 15 11" />
                <line x1="12" y1="8" x2="12" y2="14" />
              </svg>
              <span>{isScreenSharing ? 'Parar' : 'Pantalla'}</span>
            </button>
          )}

          {onChangeVoiceEffect && (
            <button
              className={`dc-ctrl-btn${voiceTrayOpen || voiceEffect !== 'normal' ? ' active-indigo' : ''}`}
              type="button"
              title="15 Modificadores de voz"
              aria-label="Modificadores de voz"
              onClick={() => {
                setFiltersOpen(false);
                setGreenDrawerOpen(false);
                setVoiceTrayOpen((v) => !v);
              }}
            >
              <svg viewBox="0 0 24 24">
                <path d="M9 18V5l12-2v13" />
                <circle cx="6" cy="18" r="3" />
                <circle cx="18" cy="16" r="3" />
              </svg>
              <span>Voz FX</span>
            </button>
          )}

          {mode === 'video' && onChangeVideoFilter && !isCamOff && (
            <button
              className={`dc-ctrl-btn${greenDrawerOpen || videoFilter === 'green_screen' ? ' active-green' : ''}`}
              type="button"
              title="Pantalla verde y fondo personalizado"
              aria-label="Pantalla verde"
              onClick={() => {
                setVoiceTrayOpen(false);
                setFiltersOpen(false);
                if (!greenDrawerOpen && videoFilter !== 'green_screen') {
                  onChangeVideoFilter('green_screen');
                }
                setGreenDrawerOpen((v) => !v);
              }}
            >
              <svg viewBox="0 0 24 24">
                <rect x="3" y="3" width="18" height="18" rx="3" />
                <circle cx="8.5" cy="8.5" r="1.5" />
                <polyline points="21 15 16 10 5 21" />
              </svg>
              <span>Verde</span>
            </button>
          )}

          {mode === 'video' && onChangeVideoFilter && !isCamOff && (
            <button
              className={`dc-ctrl-btn${filtersOpen || (videoFilter !== 'none' && videoFilter !== 'green_screen') ? ' active-indigo' : ''}`}
              type="button"
              title="Filtros"
              aria-label="Filtros de video"
              onClick={() => {
                setVoiceTrayOpen(false);
                setGreenDrawerOpen(false);
                setFiltersOpen((v) => !v);
              }}
            >
              <svg viewBox="0 0 24 24">
                <path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3z" />
              </svg>
              <span>Filtros</span>
            </button>
          )}

          {mode === 'video' && onFlipCamera && !isCamOff && !isScreenSharing && (
            <button
              className="dc-ctrl-btn"
              type="button"
              aria-label="Cambiar cámara"
              onClick={onFlipCamera}
            >
              <svg viewBox="0 0 24 24">
                <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z" />
                <circle cx="12" cy="13" r="3" />
              </svg>
              <span>Girar</span>
            </button>
          )}

          <button
            className="dc-ctrl-btn hangup"
            type="button"
            title="Colgar llamada"
            aria-label="Colgar"
            onClick={onHangup}
          >
            <svg viewBox="0 0 24 24">
              <path d="M10.68 13.31a16 16 0 0 0 3.41 2.6l1.27-1.27a2 2 0 0 1 2.11-.45c.907.339 1.85.573 2.81.7A2 2 0 0 1 22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.42 19.42 0 0 1-3.33-2.67m-2.67-3.34a19.79 19.79 0 0 1-3.07-8.63A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.127.96.361 1.903.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91" />
              <line x1="23" y1="1" x2="1" y2="23" />
            </svg>
            <span>Salir</span>
          </button>
        </div>
      </div>
    </>
  );
};
