import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { CustomSticker, StickerTextOverlay } from '../types';
import { FinoDB } from '../services/finoDb';
import { getSupportedAudioMime, readFileAsDataUrl } from '../utils/media';
import { playStickerSound, stopStickerSound } from '../utils/stickerAudio';

type StudioShape = 'rounded' | 'circle' | 'heart' | 'full';

const STICKER_FONTS: { id: string; label: string; css: string }[] = [
  { id: 'inter', label: 'Moderna', css: '"Inter", sans-serif' },
  { id: 'impact', label: 'Impacto', css: 'Impact, "Arial Black", sans-serif' },
  { id: 'playfair', label: 'Elegante', css: '"Playfair Display", Georgia, serif' },
  { id: 'space', label: 'Tech', css: '"Space Grotesk", sans-serif' },
  { id: 'rounded', label: 'Redonda', css: '"Nunito", sans-serif' },
  { id: 'mono', label: 'Mono', css: '"JetBrains Mono", monospace' },
];

const TEXT_COLORS = ['#ffffff', '#111113', '#facc15', '#38bdf8', '#f87171', '#4ade80'];

interface StickerStudioModalProps {
  open: boolean;
  liteMedia: boolean;
  editSourceSrc: string;
  onClose: () => void;
  onStickerSaved: (sticker: CustomSticker) => void;
  onSendSticker: (
    dataUrl: string,
    stickerAudio?: string,
    stickerAudioDuration?: number,
    stickerMeta?: {
      isVideo?: boolean;
      muted?: boolean;
      textOverlay?: StickerTextOverlay;
    }
  ) => void;
  onToast: (msg: string) => void;
}

function buildShapePath(ctx: CanvasRenderingContext2D, size: number, pad: number, shape: StudioShape) {
  const s = size - pad * 2;
  ctx.beginPath();
  if (shape === 'circle') {
    ctx.arc(size / 2, size / 2, s / 2, 0, Math.PI * 2);
  } else if (shape === 'heart') {
    const cx = size / 2;
    const topY = pad + s * 0.25;
    ctx.moveTo(cx, pad + s * 0.92);
    ctx.bezierCurveTo(pad - s * 0.05, pad + s * 0.62, pad, topY - s * 0.2, cx, pad + s * 0.3);
    ctx.bezierCurveTo(size - pad, topY - s * 0.2, size - pad + s * 0.05, pad + s * 0.62, cx, pad + s * 0.92);
  } else if (shape === 'rounded') {
    const r = 34;
    ctx.moveTo(pad + r, pad);
    ctx.lineTo(size - pad - r, pad);
    ctx.quadraticCurveTo(size - pad, pad, size - pad, pad + r);
    ctx.lineTo(size - pad, size - pad - r);
    ctx.quadraticCurveTo(size - pad, size - pad, size - pad - r, size - pad);
    ctx.lineTo(pad + r, size - pad);
    ctx.quadraticCurveTo(pad, size - pad, pad, size - pad - r);
    ctx.lineTo(pad, pad + r);
    ctx.quadraticCurveTo(pad, pad, pad + r, pad);
  } else {
    ctx.rect(pad, pad, s, s);
  }
  ctx.closePath();
}

export const StickerStudioModal: React.FC<StickerStudioModalProps> = ({
  open,
  liteMedia,
  editSourceSrc,
  onClose,
  onStickerSaved,
  onSendSticker,
  onToast,
}) => {
  const [mediaMode, setMediaMode] = useState<'image' | 'video'>('image');
  const [shape, setShape] = useState<StudioShape>('rounded');
  const [removeBg, setRemoveBg] = useState(false);
  const [tolerance, setTolerance] = useState(38);
  const [outline, setOutline] = useState(true);

  // Text customization (size, font, position, color)
  const [labelText, setLabelText] = useState('');
  const [textSize, setTextSize] = useState(28);
  const [textFont, setTextFont] = useState(STICKER_FONTS[0].css);
  const [textColor, setTextColor] = useState('#ffffff');
  const [textX, setTextX] = useState(50);
  const [textY, setTextY] = useState(84);

  const [hasImage, setHasImage] = useState(false);
  const [videoDataUrl, setVideoDataUrl] = useState('');
  const [videoKeepSound, setVideoKeepSound] = useState(true);
  const [videoTargetFps] = useState<120>(120);

  const [stickerAudio, setStickerAudio] = useState('');
  const [stickerAudioDur, setStickerAudioDur] = useState(0);
  const [isRecording, setIsRecording] = useState(false);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const draggingTextRef = useRef(false);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const videoInputRef = useRef<HTMLInputElement | null>(null);
  const audioFileRef = useRef<HTMLInputElement | null>(null);
  const sourceImgRef = useRef<HTMLImageElement | null>(null);
  const previewVideoRef = useRef<HTMLVideoElement | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const recStreamRef = useRef<MediaStream | null>(null);
  const recChunksRef = useRef<Blob[]>([]);
  const recStartedAtRef = useRef(0);
  const recTimeoutRef = useRef<number | null>(null);

  const drawPreview = useCallback(() => {
    if (mediaMode === 'video') return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const S = 256;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, S, S);

    const img = sourceImgRef.current;
    if (!img) {
      ctx.fillStyle = 'rgba(255,255,255,0.28)';
      ctx.font = '600 14px Inter, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('Elige una foto o video', S / 2, S / 2);
      return;
    }

    const off = document.createElement('canvas');
    off.width = S;
    off.height = S;
    const octx = off.getContext('2d');
    if (!octx) return;

    const pad = 16;
    const inner = S - pad * 2;

    octx.save();
    buildShapePath(octx, S, pad, shape);
    octx.clip();

    const ratio = Math.max(inner / img.width, inner / img.height);
    const dw = img.width * ratio;
    const dh = img.height * ratio;
    octx.drawImage(img, (S - dw) / 2, (S - dh) / 2, dw, dh);
    octx.restore();

    if (removeBg) {
      const imgData = octx.getImageData(0, 0, S, S);
      const d = imgData.data;
      const sx = Math.min(S - 1, pad + 8);
      const sy = Math.min(S - 1, pad + 8);
      const idx0 = (sy * S + sx) * 4;
      const br = d[idx0];
      const bg = d[idx0 + 1];
      const bb = d[idx0 + 2];
      const tol = tolerance * 2.2;
      for (let i = 0; i < d.length; i += 4) {
        if (d[i + 3] === 0) continue;
        const dist = Math.abs(d[i] - br) + Math.abs(d[i + 1] - bg) + Math.abs(d[i + 2] - bb);
        if (dist < tol) d[i + 3] = 0;
      }
      octx.putImageData(imgData, 0, 0);
    }

    if (outline) {
      ctx.save();
      ctx.shadowColor = '#ffffff';
      ctx.shadowBlur = 0;
      const offsets: [number, number][] = [
        [-4, 0], [4, 0], [0, -4], [0, 4], [-3, -3], [3, -3], [-3, 3], [3, 3],
      ];
      offsets.forEach(([ox, oy]) => ctx.drawImage(off, ox, oy));
      ctx.globalCompositeOperation = 'source-in';
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, S, S);
      ctx.restore();
    }
    ctx.drawImage(off, 0, 0);

    const trimmed = labelText.trim();
    if (trimmed) {
      const px = (textX / 100) * S;
      const py = (textY / 100) * S;
      ctx.save();
      ctx.font = `800 ${textSize}px ${textFont}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = Math.max(3, Math.round(textSize * 0.22));
      ctx.lineJoin = 'round';
      ctx.strokeStyle = textColor === '#111113' ? '#ffffff' : '#111113';
      ctx.strokeText(trimmed, px, py);
      ctx.fillStyle = textColor;
      ctx.fillText(trimmed, px, py);
      ctx.restore();
    }
  }, [mediaMode, shape, removeBg, tolerance, outline, labelText, textSize, textFont, textColor, textX, textY]);

  useEffect(() => {
    if (open) {
      drawPreview();
    } else {
      stopStickerSound();
      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        try {
          recorderRef.current.stop();
        } catch {
          // ignore
        }
      }
      if (recTimeoutRef.current !== null) {
        window.clearTimeout(recTimeoutRef.current);
        recTimeoutRef.current = null;
      }
      setIsRecording(false);
    }
  }, [open, drawPreview]);

  useEffect(() => {
    if (!open || !editSourceSrc) return;
    setMediaMode('image');
    setVideoDataUrl('');
    const img = new Image();
    img.onload = () => {
      sourceImgRef.current = img;
      setHasImage(true);
      drawPreview();
    };
    img.src = editSourceSrc;
  }, [open, editSourceSrc, drawPreview]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setMediaMode('image');
    setVideoDataUrl('');
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      sourceImgRef.current = img;
      setHasImage(true);
      URL.revokeObjectURL(url);
      drawPreview();
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      onToast('No se pudo cargar la foto');
    };
    img.src = url;
  };

  const handleVideoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('video/')) {
      onToast('Selecciona un archivo de video válido');
      return;
    }
    if (file.size > 4_800_000) {
      onToast('Usa un clip corto menor a 4.8 MB para que se envíe fluido');
      return;
    }
    try {
      const dataUrl = await readFileAsDataUrl(file);
      setMediaMode('video');
      setVideoDataUrl(dataUrl);
      setHasImage(false);
      onToast(`Video sticker listo (modo ultra fluido ${videoTargetFps} FPS)`);
    } catch {
      onToast('No se pudo cargar el video');
    }
  };

  const updateTextPosFromPointer = (clientX: number, clientY: number) => {
    const rect = stageRef.current?.getBoundingClientRect();
    if (!rect || !rect.width || !rect.height) return;
    const x = Math.max(10, Math.min(90, Math.round(((clientX - rect.left) / rect.width) * 100)));
    const y = Math.max(10, Math.min(92, Math.round(((clientY - rect.top) / rect.height) * 100)));
    setTextX(x);
    setTextY(y);
  };

  const stopSoundRecording = () => {
    if (recTimeoutRef.current !== null) {
      window.clearTimeout(recTimeoutRef.current);
      recTimeoutRef.current = null;
    }
    setIsRecording(false);
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      try {
        recorderRef.current.stop();
        return;
      } catch {
        // ignore
      }
    }
    if (recStreamRef.current) {
      recStreamRef.current.getTracks().forEach((t) => t.stop());
      recStreamRef.current = null;
    }
  };

  const startSoundRecording = async () => {
    if (isRecording) {
      stopSoundRecording();
      return;
    }
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      onToast('El micrófono no está disponible; sube un archivo de audio');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      recStreamRef.current = stream;
      recChunksRef.current = [];
      recStartedAtRef.current = Date.now();
      const mime = getSupportedAudioMime();
      let rec: MediaRecorder;
      try {
        rec = mime
          ? new MediaRecorder(stream, { mimeType: mime, audioBitsPerSecond: 24000 })
          : new MediaRecorder(stream, { audioBitsPerSecond: 24000 });
      } catch {
        rec = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
      }
      recorderRef.current = rec;
      rec.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) recChunksRef.current.push(ev.data);
      };
      rec.onstop = () => {
        if (recStreamRef.current) {
          recStreamRef.current.getTracks().forEach((t) => t.stop());
          recStreamRef.current = null;
        }
        if (!recChunksRef.current.length) return;
        const dur = Math.max(1, Math.min(6, Math.round((Date.now() - recStartedAtRef.current) / 1000)));
        const blob = new Blob(recChunksRef.current, { type: rec.mimeType || mime || 'audio/webm' });
        if (blob.size > 520000) {
          onToast('Audio muy pesado para sticker (máx 6s)');
          return;
        }
        readFileAsDataUrl(blob)
          .then((d) => {
            setStickerAudio(d);
            setStickerAudioDur(dur);
            onToast(`Audio adjuntado (${dur}s)`);
          })
          .catch(() => onToast('No se pudo guardar el audio'));
      };
      setIsRecording(true);
      rec.start(200);
      recTimeoutRef.current = window.setTimeout(() => stopSoundRecording(), 6000);
    } catch {
      onToast('Permite el micrófono para grabar el sonido del sticker');
    }
  };

  const handleAudioFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 520000) {
      onToast('El audio del sticker debe pesar menos de 500 KB');
      return;
    }
    try {
      const dataUrl = await readFileAsDataUrl(file);
      setStickerAudio(dataUrl);
      setStickerAudioDur(3);
      onToast('Sonido adjuntado al sticker');
    } catch {
      onToast('No se pudo leer el archivo de audio');
    }
  };

  const playPreviewSound = async () => {
    if (!stickerAudio) return;
    const ok = await playStickerSound(stickerAudio);
    if (!ok) onToast('No se pudo reproducir el sonido');
  };

  const exportCurrentSticker = async (): Promise<CustomSticker | null> => {
    const overlay: StickerTextOverlay | undefined = labelText.trim()
      ? {
          text: labelText.trim(),
          font: textFont,
          size: textSize,
          x: textX,
          y: textY,
          color: textColor,
        }
      : undefined;

    if (mediaMode === 'video') {
      if (!videoDataUrl) {
        onToast('Elige un video primero');
        return null;
      }
      const obj: CustomSticker = {
        id: `stv_${Date.now()}`,
        data: videoDataUrl,
        isVideo: true,
        muted: !videoKeepSound,
        textOverlay: overlay,
        audio: stickerAudio || undefined,
        audioDuration: stickerAudio ? stickerAudioDur || 2 : undefined,
        ts: Date.now(),
      };
      await FinoDB.saveSticker(obj);
      onStickerSaved(obj);
      return obj;
    }

    if (!sourceImgRef.current || !hasImage) {
      onToast('Elige una foto o un video primero');
      return null;
    }
    drawPreview();
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const data = canvas.toDataURL('image/webp', liteMedia ? 0.65 : 0.82);
    const obj: CustomSticker = {
      id: `st_${Date.now()}`,
      data,
      audio: stickerAudio || undefined,
      audioDuration: stickerAudio ? stickerAudioDur || 2 : undefined,
      ts: Date.now(),
    };
    await FinoDB.saveSticker(obj);
    onStickerSaved(obj);
    return obj;
  };

  const shapeRadiusStyle: React.CSSProperties['borderRadius'] =
    shape === 'circle' ? '50%' : shape === 'rounded' ? '28px' : '8px';

  return (
    <div
      className={`overlay-backdrop${open ? ' open' : ''}`}
      role="dialog"
      aria-modal="true"
      aria-label="Creador de Stickers"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="glass-sheet-card">
        <div className="sheet-header">
          <h2 className="sheet-title">Crear Sticker</h2>
          <button
            className="icon-circle-btn glass-interactive"
            type="button"
            aria-label="Cerrar"
            onClick={onClose}
          >
            <svg viewBox="0 0 24 24">
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>

        {/* Interactive Preview Stage (supports drag-to-position text!) */}
        <div
          ref={stageRef}
          className="sticker-canvas-wrap sticker-drag-stage"
          onPointerDown={(e) => {
            if (!labelText.trim()) return;
            draggingTextRef.current = true;
            updateTextPosFromPointer(e.clientX, e.clientY);
          }}
          onPointerMove={(e) => {
            if (!draggingTextRef.current) return;
            updateTextPosFromPointer(e.clientX, e.clientY);
          }}
          onPointerUp={() => { draggingTextRef.current = false; }}
          onPointerLeave={() => { draggingTextRef.current = false; }}
        >
          {mediaMode === 'video' && videoDataUrl ? (
            <div
              className="sticker-video-preview-box"
              style={{
                borderRadius: shapeRadiusStyle,
                border: outline ? '4px solid #ffffff' : '1px solid rgba(255,255,255,0.2)',
              }}
            >
              <video
                ref={previewVideoRef}
                src={videoDataUrl}
                autoPlay
                loop
                playsInline
                muted={!videoKeepSound}
                className="sticker-video-preview"
              />
              {labelText.trim() && (
                <span
                  className="sticker-live-overlay-text"
                  style={{
                    left: `${textX}%`,
                    top: `${textY}%`,
                    fontFamily: textFont,
                    fontSize: `${Math.round(textSize * 0.85)}px`,
                    color: textColor,
                    WebkitTextStroke: textColor === '#111113' ? '1.5px #fff' : '1.5px #111',
                  }}
                >
                  {labelText}
                </span>
              )}
            </div>
          ) : (
            <canvas
              ref={canvasRef}
              width={256}
              height={256}
              className="sticker-preview-canvas"
            />
          )}

          {mediaMode === 'video' && (
            <span className="sticker-fps-badge">⚡ 120 FPS</span>
          )}
          {(stickerAudio || (mediaMode === 'video' && videoKeepSound)) && (
            <span className="sticker-sound-pill">🔊 Con sonido</span>
          )}
          {labelText.trim() && (
            <span className="sticker-drag-hint">Arrastra para mover el texto</span>
          )}
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={handleFileChange}
        />
        <input
          ref={videoInputRef}
          type="file"
          accept="video/*"
          className="hidden"
          onChange={handleVideoChange}
        />
        <input
          ref={audioFileRef}
          type="file"
          accept="audio/*"
          className="hidden"
          onChange={handleAudioFile}
        />

        <div className="offline-btn-row">
          <button
            type="button"
            className={`btn-glass-action${mediaMode === 'image' ? ' primary' : ''} glass-interactive`}
            onClick={() => {
              if (fileInputRef.current) {
                fileInputRef.current.value = '';
                fileInputRef.current.click();
              }
            }}
          >
            Elegir Foto
          </button>
          <button
            type="button"
            className={`btn-glass-action${mediaMode === 'video' ? ' primary' : ''} glass-interactive`}
            onClick={() => {
              if (videoInputRef.current) {
                videoInputRef.current.value = '';
                videoInputRef.current.click();
              }
            }}
          >
            Elegir Video 120 FPS
          </button>
        </div>

        <div className="section-card">
          {mediaMode === 'video' && (
            <div className="setting-row">
              <div className="setting-row-text">
                <h4>Mantener sonido original del video</h4>
                <p>Si lo apagas, el video sticker se enviará en silencio.</p>
              </div>
              <button
                type="button"
                className={`switch-pill${videoKeepSound ? ' on' : ''}`}
                aria-label="Mantener sonido del video"
                onClick={() => setVideoKeepSound((v) => !v)}
              />
            </div>
          )}

          {mediaMode === 'image' && (
            <>
              <div className="setting-row">
                <div className="setting-row-text">
                  <h4>Quitar fondo automático</h4>
                </div>
                <button
                  type="button"
                  className={`switch-pill${removeBg ? ' on' : ''}`}
                  aria-label="Quitar fondo"
                  onClick={() => setRemoveBg((v) => !v)}
                />
              </div>
              {removeBg && (
                <div className="field-group">
                  <label className="field-label" htmlFor="stickerToleranceRange">
                    Tolerancia borrado ({tolerance})
                  </label>
                  <input
                    id="stickerToleranceRange"
                    type="range"
                    min={10}
                    max={95}
                    value={tolerance}
                    style={{ width: '100%' }}
                    onChange={(e) => setTolerance(Number(e.target.value))}
                  />
                </div>
              )}
            </>
          )}

          <div className="field-group">
            <span className="field-label">Audio extra del Sticker (Opcional · máx 6s)</span>
            <div className="chip-row">
              <button
                type="button"
                className={`mini-chip${isRecording ? ' danger' : ' active'}`}
                onClick={startSoundRecording}
              >
                {isRecording ? '⏹ Detener' : '🎙 Grabar sonido'}
              </button>
              <button
                type="button"
                className="mini-chip"
                onClick={() => {
                  if (audioFileRef.current) {
                    audioFileRef.current.value = '';
                    audioFileRef.current.click();
                  }
                }}
              >
                🎵 Subir audio
              </button>
              {stickerAudio && (
                <>
                  <button type="button" className="mini-chip" onClick={playPreviewSound}>
                    ▶ Probar
                  </button>
                  <button
                    type="button"
                    className="mini-chip danger"
                    onClick={() => {
                      stopStickerSound();
                      setStickerAudio('');
                      setStickerAudioDur(0);
                    }}
                  >
                    Quitar
                  </button>
                </>
              )}
            </div>
          </div>

          <div className="field-group">
            <span className="field-label">Forma y borde</span>
            <div className="chip-row">
              {(
                [
                  ['rounded', 'Cuadrado'],
                  ['circle', 'Círculo'],
                  ['heart', 'Corazón'],
                  ['full', 'Completo'],
                ] as [StudioShape, string][]
              ).map(([sh, label]) => (
                <button
                  key={sh}
                  type="button"
                  className={`mini-chip${shape === sh ? ' active' : ''}`}
                  onClick={() => setShape(sh)}
                >
                  {label}
                </button>
              ))}
              <button
                type="button"
                className={`mini-chip${outline ? ' active' : ''}`}
                onClick={() => setOutline((v) => !v)}
              >
                Borde: {outline ? 'Sí' : 'No'}
              </button>
            </div>
          </div>

          {/* Text customization controls */}
          <div className="field-group">
            <label className="field-label" htmlFor="stickerTextInput">
              Texto del sticker (tamaño, fuente y posición)
            </label>
            <input
              id="stickerTextInput"
              className="glass-input"
              type="text"
              maxLength={40}
              placeholder="Ej. ¡Hola!"
              value={labelText}
              onChange={(e) => setLabelText(e.target.value)}
            />
          </div>

          {labelText.trim() && (
            <>
              <div className="field-group">
                <span className="field-label">Fuente de las letras</span>
                <div className="chip-row">
                  {STICKER_FONTS.map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      className={`mini-chip${textFont === f.css ? ' active' : ''}`}
                      style={{ fontFamily: f.css }}
                      onClick={() => setTextFont(f.css)}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="field-group">
                <span className="field-label">Color</span>
                <div className="chip-row">
                  {TEXT_COLORS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      className={`sticker-color-dot${textColor === c ? ' active' : ''}`}
                      style={{ background: c }}
                      aria-label={`Color ${c}`}
                      onClick={() => setTextColor(c)}
                    />
                  ))}
                </div>
              </div>

              <div className="field-group">
                <label className="field-label" htmlFor="stickerTextSize">
                  Tamaño ({textSize}px)
                </label>
                <input
                  id="stickerTextSize"
                  type="range"
                  min={14}
                  max={68}
                  value={textSize}
                  style={{ width: '100%' }}
                  onChange={(e) => setTextSize(Number(e.target.value))}
                />
              </div>

              <div className="field-group">
                <span className="field-label">Posición (arrastra arriba o ajusta)</span>
                <div className="chip-row" style={{ marginBottom: 6 }}>
                  <button type="button" className="mini-chip" onClick={() => { setTextX(50); setTextY(18); }}>Arriba</button>
                  <button type="button" className="mini-chip" onClick={() => { setTextX(50); setTextY(50); }}>Centro</button>
                  <button type="button" className="mini-chip" onClick={() => { setTextX(50); setTextY(84); }}>Abajo</button>
                </div>
                <div className="sticker-pos-sliders">
                  <label>
                    <span>X: {textX}%</span>
                    <input type="range" min={10} max={90} value={textX} onChange={(e) => setTextX(Number(e.target.value))} />
                  </label>
                  <label>
                    <span>Y: {textY}%</span>
                    <input type="range" min={10} max={92} value={textY} onChange={(e) => setTextY(Number(e.target.value))} />
                  </label>
                </div>
              </div>
            </>
          )}
        </div>

        <div className="offline-btn-row">
          <button
            type="button"
            className="btn-glass-action glass-interactive"
            onClick={async () => {
              const obj = await exportCurrentSticker();
              if (obj) {
                setStickerAudio('');
                setStickerAudioDur(0);
                onClose();
                onToast(
                  obj.isVideo
                    ? 'Video sticker 120 FPS guardado'
                    : obj.audio
                      ? 'Sticker sonoro guardado'
                      : 'Sticker guardado en tu pack'
                );
              }
            }}
          >
            Guardar en Pack
          </button>
          <button
            type="button"
            className="btn-glass-action primary glass-interactive"
            onClick={async () => {
              const obj = await exportCurrentSticker();
              if (obj) {
                setStickerAudio('');
                setStickerAudioDur(0);
                onClose();
                onSendSticker(obj.data, obj.audio, obj.audioDuration, {
                  isVideo: obj.isVideo,
                  muted: obj.muted,
                  textOverlay: obj.textOverlay,
                });
              }
            }}
          >
            Guardar y Enviar
          </button>
        </div>
      </div>
    </div>
  );
};
