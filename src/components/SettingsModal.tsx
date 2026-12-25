import React, { useEffect, useRef, useState } from 'react';
import type {
  AppSettings,
  BgmMode,
  CallWallpaperMode,
  ChatWallpaperMode,
  TransportMode,
  WorkshopFontId,
} from '../types';
import { APP_VERSION } from '../config/version';
import { WORKSHOP_FONT_LABELS, WORKSHOP_FONT_STACKS } from '../utils/workshopDefaults';
import { FinoDB } from '../services/finoDb';
import {
  type AppPermissionsState,
  countGrantedPermissions,
  getNativePermissionsBridge,
  openNativeAppSettings,
  queryPermissionsStatus,
  requestAllNativePermissions,
  requestCameraPermission,
  requestMediaPermission,
  requestMicAndCameraPermission,
  requestMicPermission,
  requestNotificationPermission,
  type SinglePermStatus,
} from '../services/permissions';
import { compressImageFile } from '../utils/media';

interface SettingsModalProps {
  open: boolean;
  openedFromCall: boolean;
  focusTarget: false | 'bgm' | 'callwp';
  settings: AppSettings;
  selectedTransport: TransportMode;
  customBgmUrl: string;
  bgmPaused: boolean;
  onClose: () => void;
  onUpdateSettings: (patch: Partial<AppSettings>, toastMsg?: string) => void;
  onSetWallpaperVideo: (url: string) => void;
  onSetCallWallpaperVideo: (url: string) => void;
  onSetMenuWallpaperVideo: (url: string) => void;
  onSetCustomBgm: (url: string, name: string) => void;
  onClearCustomBgm: () => void;
  onToggleBgmPause: () => void;
  onSwitchTransportMode: (mode: TransportMode) => void;
  onOpenSocialHub: () => void;
  onOpenCredits: () => void;
  onOpenPermissions?: () => void;
  onDeleteAccount?: () => void;
  onCheckForUpdates?: () => void;
  updateChecking?: boolean;
  onToast: (msg: string) => void;
}

const BGM_LABELS: Record<BgmMode, string> = {
  off: 'Melodías instrumentales elegantes o importa tu propia canción offline.',
  chess: 'Sonando: Ajedrez Nocturno (Piano suave instrumental)',
  bistro: 'Sonando: Restaurante Fino (Jazz lounge elegante)',
  lounge: 'Sonando: Cristal Zen (Ambiente relajante)',
  rain_piano: 'Sonando: Café con Lluvia (Piano y lluvia tenue)',
  custom: 'Mi Canción personalizada',
};

export const SettingsModal: React.FC<SettingsModalProps> = ({
  open,
  openedFromCall,
  focusTarget,
  settings,
  selectedTransport,
  customBgmUrl,
  bgmPaused,
  onClose,
  onUpdateSettings,
  onSetWallpaperVideo,
  onSetCallWallpaperVideo,
  onSetMenuWallpaperVideo,
  onSetCustomBgm,
  onClearCustomBgm,
  onToggleBgmPause,
  onSwitchTransportMode,
  onOpenSocialHub,
  onOpenCredits,
  onOpenPermissions,
  onDeleteAccount,
  onCheckForUpdates,
  updateChecking = false,
  onToast,
}) => {
  const [confirmDeleteAccount, setConfirmDeleteAccount] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(
    () => typeof document !== 'undefined' && Boolean(document.fullscreenElement)
  );
  const [permState, setPermState] = useState<AppPermissionsState>({
    camera: 'default',
    microphone: 'default',
    media: 'default',
    notifications: 'default',
  });
  const [permBusy, setPermBusy] = useState(false);

  useEffect(() => {
    const onFs = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);

  const handleToggleFullscreen = () => {
    if (document.fullscreenElement) {
      document.exitFullscreen?.().then(() => onToast('Pantalla completa desactivada')).catch(() => {});
    } else {
      document.documentElement
        .requestFullscreen?.()
        .then(() => onToast('Pantalla completa activada'))
        .catch(() => onToast('Tu navegador no permite pantalla completa aquí'));
    }
  };
  const wallpaperFileRef = useRef<HTMLInputElement | null>(null);
  const callWpFileRef = useRef<HTMLInputElement | null>(null);
  const menuWpFileRef = useRef<HTMLInputElement | null>(null);
  const bgmFileRef = useRef<HTMLInputElement | null>(null);
  const bgmCardRef = useRef<HTMLDivElement | null>(null);
  const callWpCardRef = useRef<HTMLDivElement | null>(null);

  const refreshPerms = () => {
    queryPermissionsStatus()
      .then((st) => setPermState(st))
      .catch(() => {});
  };

  useEffect(() => {
    if (!open) {
      setConfirmDeleteAccount(false);
      return;
    }
    refreshPerms();
    const onRefresh = () => refreshPerms();
    const onVis = () => {
      if (!document.hidden) refreshPerms();
    };
    window.addEventListener('focus', onRefresh);
    window.addEventListener('fino:native-perms-updated', onRefresh);
    document.addEventListener('visibilitychange', onVis);
    if (focusTarget === 'bgm' && bgmCardRef.current) {
      requestAnimationFrame(() => bgmCardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }));
    } else if (focusTarget === 'callwp' && callWpCardRef.current) {
      requestAnimationFrame(() => callWpCardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }));
    }
    return () => {
      window.removeEventListener('focus', onRefresh);
      window.removeEventListener('fino:native-perms-updated', onRefresh);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [open, focusTarget]);

  const handleRequestSinglePerm = async (key: keyof AppPermissionsState) => {
    setPermBusy(true);
    try {
      let res: SinglePermStatus = 'default';
      if (key === 'camera') res = await requestCameraPermission();
      else if (key === 'microphone') res = await requestMicPermission();
      else if (key === 'media') res = await requestMediaPermission();
      else if (key === 'notifications') res = await requestNotificationPermission();

      const latest = await queryPermissionsStatus().catch(() => ({ ...permState, [key]: res }));
      setPermState({ ...latest, [key]: res });
      if (res === 'granted') onToast('Permiso activado');
      else if (res === 'denied') onToast('Permiso bloqueado. Actívalo en Ajustes de la app.');
    } finally {
      setPermBusy(false);
    }
  };

  const handleRequestAllPerms = async () => {
    setPermBusy(true);
    try {
      const nativeAll = await requestAllNativePermissions();
      let next: AppPermissionsState;
      if (nativeAll) {
        const notifications =
          nativeAll.notifications === 'granted'
            ? 'granted'
            : await requestNotificationPermission();
        next = { ...nativeAll, notifications };
      } else {
        const { camera, microphone } = await requestMicAndCameraPermission();
        const media = await requestMediaPermission();
        const notifications = await requestNotificationPermission();
        next = { camera, microphone, media, notifications };
      }
      setPermState(next);
      const counts = countGrantedPermissions(next);
      if (counts.denied > 0) {
        onToast(`${counts.granted}/${counts.total} permitidos · ${counts.denied} bloqueado(s)`);
      } else {
        onToast('Todos los permisos solicitados y listos');
      }
    } finally {
      setPermBusy(false);
    }
  };

  const permCounts = countGrantedPermissions(permState);
  const permSummary =
    permCounts.granted === permCounts.total
      ? `${permCounts.granted}/${permCounts.total} permitidos`
      : permCounts.denied > 0
        ? `${permCounts.granted}/${permCounts.total} activos · ${permCounts.denied} bloqueado(s)`
        : `${permCounts.granted}/${permCounts.total} activos · ${permCounts.pending} pendiente(s)`;
  const isNativeAndroid = Boolean(getNativePermissionsBridge());

  const handleChatWallpaperFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      if (file.type && file.type.startsWith('video/')) {
        if (file.size > 40000000) {
          onToast('Usa un video menor a 40 MB');
          return;
        }
        onToast('Guardando video de fondo…');
        const url = await FinoDB.saveMediaBlob('wallpaper_video', file);
        onSetWallpaperVideo(url);
        onUpdateSettings(
          { customWallpaperIsVideo: true, customWallpaperData: '', wallpaper: 'custom' },
          'Video de fondo guardado offline'
        );
      } else {
        const maxDim = settings.liteMedia ? 720 : 1080;
        const data = await compressImageFile(file, maxDim, 0.72, 420000);
        await FinoDB.deleteMedia('wallpaper_video');
        onSetWallpaperVideo('');
        onUpdateSettings(
          { customWallpaperData: data, customWallpaperIsVideo: false, wallpaper: 'custom' },
          'Fondo guardado offline'
        );
      }
    } catch {
      onToast('No se pudo cargar el archivo');
    }
  };

  const handleMenuWallpaperFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      if (file.type && file.type.startsWith('video/')) {
        if (file.size > 40000000) {
          onToast('Usa un video menor a 40 MB');
          return;
        }
        onToast('Guardando video de fondo del menú…');
        const url = await FinoDB.saveMediaBlob('menu_wallpaper_video', file);
        onSetMenuWallpaperVideo(url);
        onUpdateSettings(
          {
            customMenuWallpaperIsVideo: true,
            customMenuWallpaperData: '',
            menuWallpaper: 'custom',
          },
          'Video de fondo del menú guardado offline'
        );
      } else {
        const maxDim = settings.liteMedia ? 720 : 1080;
        const data = await compressImageFile(file, maxDim, 0.74, 420000);
        await FinoDB.deleteMedia('menu_wallpaper_video');
        onSetMenuWallpaperVideo('');
        onUpdateSettings(
          {
            customMenuWallpaperData: data,
            customMenuWallpaperIsVideo: false,
            menuWallpaper: 'custom',
          },
          'Fondo del menú guardado offline'
        );
      }
    } catch {
      onToast('No se pudo cargar el fondo del menú');
    }
  };

  const handleCallWallpaperFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      if (file.type && file.type.startsWith('video/')) {
        if (file.size > 40000000) {
          onToast('Usa un video menor a 40 MB');
          return;
        }
        onToast('Guardando video de llamada…');
        const url = await FinoDB.saveMediaBlob('call_wallpaper_video', file);
        onSetCallWallpaperVideo(url);
        onUpdateSettings(
          { customCallWallpaperIsVideo: true, customCallWallpaperData: '', callWallpaper: 'custom' },
          'Video de llamada guardado'
        );
      } else {
        const maxDim = settings.liteMedia ? 720 : 1080;
        const data = await compressImageFile(file, maxDim, 0.74, 420000);
        await FinoDB.deleteMedia('call_wallpaper_video');
        onSetCallWallpaperVideo('');
        onUpdateSettings(
          { customCallWallpaperData: data, customCallWallpaperIsVideo: false, callWallpaper: 'custom' },
          'Fondo de llamada guardado'
        );
      }
    } catch {
      onToast('No se pudo cargar el fondo de llamada');
    }
  };

  const handleBgmFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 45000000) {
      onToast('Usa un archivo de audio menor a 45 MB');
      return;
    }
    try {
      onToast('Importando canción offline…');
      const url = await FinoDB.saveMediaBlob('bgm_audio', file);
      const cleanName = file.name.replace(/\.[^.]+$/, '');
      onSetCustomBgm(url, cleanName);
      onToast(`Reproduciendo: ${cleanName}`);
    } catch {
      onToast('No se pudo importar el audio');
    }
  };

  const bgmMode = settings.bgmMode || 'off';
  const bgmStatusText =
    bgmMode !== 'off' && bgmPaused
      ? 'Música en pausa'
      : bgmMode === 'custom' && settings.customBgmName
      ? `Sonando: ${settings.customBgmName}`
      : BGM_LABELS[bgmMode] || BGM_LABELS.off;

  const customBgmLabel = settings.customBgmName
    ? settings.customBgmName.length > 14
      ? `${settings.customBgmName.slice(0, 13)}…`
      : settings.customBgmName
    : 'Mi Canción';

  return (
    <div
      className={`overlay-backdrop${open ? ' open' : ''}`}
      style={openedFromCall ? { zIndex: 65 } : undefined}
      role="dialog"
      aria-modal="true"
      aria-label="Configuración"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="glass-sheet-card">
        <div className="sheet-header">
          <h2 className="sheet-title">Configuración</h2>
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

        {/* Theme Switch */}
        <div className="section-card">
          <div className="setting-row">
            <div className="setting-row-text">
              <h4>Tema Claro / Oscuro</h4>
              <p>Cambia la apariencia completa de FinoMessage.</p>
            </div>
            <div className="chip-row">
              <button
                type="button"
                className={`mini-chip${settings.theme === 'dark' ? ' active' : ''}`}
                onClick={() => onUpdateSettings({ theme: 'dark' })}
              >
                Oscuro
              </button>
              <button
                type="button"
                className={`mini-chip${settings.theme === 'light' ? ' active' : ''}`}
                onClick={() => onUpdateSettings({ theme: 'light' })}
              >
                Claro
              </button>
            </div>
          </div>
        </div>

        {/* Fullscreen Mode */}
        <div className="section-card">
          <div className="setting-row">
            <div className="setting-row-text">
              <h4>Pantalla completa</h4>
              <p>Oculta la barra del navegador para disfrutar la app y los juegos en grande.</p>
            </div>
            <button
              type="button"
              className={`mini-chip${isFullscreen ? ' active' : ''}`}
              onClick={handleToggleFullscreen}
            >
              {isFullscreen ? 'Salir ⤢' : 'Activar ⛶'}
            </button>
          </div>
        </div>

        {/* Title Font Selector */}
        <div className="section-card">
          <div className="setting-row-text" style={{ marginBottom: 8 }}>
            <h4>Fuente de los títulos</h4>
            <p>Personaliza la tipografía de encabezados y títulos de forma independiente.</p>
          </div>
          <div className="chip-row">
            <button
              type="button"
              className={`mini-chip${!settings.titleFont ? ' active' : ''}`}
              onClick={() => onUpdateSettings({ titleFont: '' }, 'Fuente de títulos: Predeterminada')}
            >
              Auto
            </button>
            {(Object.keys(WORKSHOP_FONT_LABELS) as WorkshopFontId[]).map((fid) => (
              <button
                key={fid}
                type="button"
                className={`mini-chip${settings.titleFont === fid ? ' active' : ''}`}
                style={{ fontFamily: WORKSHOP_FONT_STACKS[fid] }}
                onClick={() =>
                  onUpdateSettings(
                    { titleFont: fid },
                    `Fuente de títulos: ${WORKSHOP_FONT_LABELS[fid].split(' ')[0]}`
                  )
                }
              >
                {WORKSHOP_FONT_LABELS[fid].split(' ')[0]}
              </button>
            ))}
          </div>
        </div>

        {/* Menu Wallpaper */}
        <div className="section-card">
          <div className="setting-row">
            <div className="setting-row-text">
              <h4>Fondo del Menú (Foto / Video vertical)</h4>
              <p>Cambia el fondo detrás de la pantalla principal y menús.</p>
            </div>
            <button
              type="button"
              className="mini-chip"
              onClick={() => {
                if (menuWpFileRef.current) {
                  menuWpFileRef.current.value = '';
                  menuWpFileRef.current.click();
                }
              }}
            >
              + Foto / Video
            </button>
            <input
              ref={menuWpFileRef}
              type="file"
              accept="image/*,video/*"
              className="hidden"
              onChange={handleMenuWallpaperFile}
            />
          </div>
          <div className="wallpaper-grid">
            {(
              [
                ['default', 'Tema', { background: '#050505', borderColor: 'rgba(255,255,255,0.2)' }],
                ['obsidian', 'Obsidiana', { background: 'radial-gradient(#2c2c32,#060608)' }],
                ['silvergrid', 'Rejilla', { background: '#141418' }],
                ['silk', 'Seda', { background: 'linear-gradient(135deg,#25272d,#09090b)' }],
                ['ivory', 'Marfil', { background: 'linear-gradient(135deg,#f4f5f7,#cfd4de)', color: '#141416' }],
              ] as [ChatWallpaperMode, string, React.CSSProperties][]
            ).map(([wp, label, style]) => (
              <button
                key={wp}
                type="button"
                className={`wp-swatch${(settings.menuWallpaper || 'default') === wp ? ' active' : ''}`}
                style={style}
                onClick={() => onUpdateSettings({ menuWallpaper: wp }, 'Fondo del menú actualizado')}
              >
                {label}
              </button>
            ))}
            <button
              type="button"
              className={`wp-swatch${settings.menuWallpaper === 'custom' ? ' active' : ''}`}
              style={{
                background: '#2c2c2e',
                backgroundImage:
                  !settings.customMenuWallpaperIsVideo && settings.customMenuWallpaperData
                    ? `url("${settings.customMenuWallpaperData}")`
                    : undefined,
                backgroundSize: 'cover',
                backgroundPosition: 'center',
              }}
              onClick={() => {
                if (!settings.customMenuWallpaperData && !settings.customMenuWallpaperIsVideo) {
                  menuWpFileRef.current?.click();
                  return;
                }
                onUpdateSettings({ menuWallpaper: 'custom' }, 'Fondo del menú actualizado');
              }}
            >
              {settings.customMenuWallpaperIsVideo
                ? 'Video 9:16'
                : settings.customMenuWallpaperData
                ? 'Foto'
                : 'Foto/Video'}
            </button>
          </div>
        </div>

        {/* Chat Wallpaper */}
        <div className="section-card">
          <div className="setting-row">
            <div className="setting-row-text">
              <h4>Fondo del Chat (Foto / Video)</h4>
              <p>Elige un preset, carga una foto o pon un video de fondo offline.</p>
            </div>
            <button
              type="button"
              className="mini-chip"
              onClick={() => {
                if (wallpaperFileRef.current) {
                  wallpaperFileRef.current.value = '';
                  wallpaperFileRef.current.click();
                }
              }}
            >
              + Foto / Video
            </button>
            <input
              ref={wallpaperFileRef}
              type="file"
              accept="image/*,video/*"
              className="hidden"
              onChange={handleChatWallpaperFile}
            />
          </div>
          <div className="wallpaper-grid">
            {(
              [
                ['default', 'Base', { background: '#050505', borderColor: 'rgba(255,255,255,0.2)' }],
                ['obsidian', 'Obsidiana', { background: 'radial-gradient(#2c2c32,#060608)' }],
                ['silvergrid', 'Rejilla', { background: '#141418' }],
                ['silk', 'Seda', { background: 'linear-gradient(135deg,#25272d,#09090b)' }],
                ['ivory', 'Marfil', { background: 'linear-gradient(135deg,#f4f5f7,#cfd4de)', color: '#141416' }],
              ] as [ChatWallpaperMode, string, React.CSSProperties][]
            ).map(([wp, label, style]) => (
              <button
                key={wp}
                type="button"
                className={`wp-swatch${settings.wallpaper === wp ? ' active' : ''}`}
                style={style}
                onClick={() => onUpdateSettings({ wallpaper: wp }, 'Fondo del chat actualizado')}
              >
                {label}
              </button>
            ))}
            <button
              type="button"
              className={`wp-swatch${settings.wallpaper === 'custom' ? ' active' : ''}`}
              style={{
                background: '#2c2c2e',
                backgroundImage:
                  !settings.customWallpaperIsVideo && settings.customWallpaperData
                    ? `url("${settings.customWallpaperData}")`
                    : undefined,
              }}
              onClick={() => {
                if (!settings.customWallpaperData && !settings.customWallpaperIsVideo) {
                  wallpaperFileRef.current?.click();
                  return;
                }
                onUpdateSettings({ wallpaper: 'custom' }, 'Fondo del chat actualizado');
              }}
            >
              {settings.customWallpaperIsVideo ? 'Video' : settings.customWallpaperData ? 'Foto' : 'Foto/Video'}
            </button>
          </div>
        </div>

        {/* Call Wallpaper */}
        <div ref={callWpCardRef} className="section-card">
          <div className="setting-row">
            <div className="setting-row-text">
              <h4>Fondo de Llamadas (Estático / Animado)</h4>
              <p>Personaliza el fondo de tus llamadas de voz o videollamadas.</p>
            </div>
            <button
              type="button"
              className="mini-chip"
              onClick={() => {
                if (callWpFileRef.current) {
                  callWpFileRef.current.value = '';
                  callWpFileRef.current.click();
                }
              }}
            >
              + Foto / Video
            </button>
            <input
              ref={callWpFileRef}
              type="file"
              accept="image/*,video/*"
              className="hidden"
              onChange={handleCallWallpaperFile}
            />
          </div>

          <div className="field-label" style={{ marginTop: '2px' }}>
            Estáticos
          </div>
          <div className="wallpaper-grid">
            {(
              [
                ['default', 'Obsidiana', { background: 'radial-gradient(#232328,#050507)' }],
                ['midnight', 'Noche', { background: 'linear-gradient(165deg,#0d1321,#1d2d44)' }],
                ['monolith', 'Monolito', { background: 'linear-gradient(155deg,#2e2f36,#040405)' }],
                ['starlight', 'Estelar', { background: '#050508' }],
              ] as [CallWallpaperMode, string, React.CSSProperties][]
            ).map(([cwp, label, style]) => (
              <button
                key={cwp}
                type="button"
                className={`wp-swatch${settings.callWallpaper === cwp ? ' active' : ''}`}
                style={style}
                onClick={() => onUpdateSettings({ callWallpaper: cwp }, 'Fondo de llamadas actualizado')}
              >
                {label}
              </button>
            ))}
            <button
              type="button"
              className={`wp-swatch${settings.callWallpaper === 'custom' ? ' active' : ''}`}
              style={{
                background: '#2c2c2e',
                backgroundImage:
                  !settings.customCallWallpaperIsVideo && settings.customCallWallpaperData
                    ? `url("${settings.customCallWallpaperData}")`
                    : undefined,
              }}
              onClick={() => {
                if (!settings.customCallWallpaperData && !settings.customCallWallpaperIsVideo) {
                  callWpFileRef.current?.click();
                  return;
                }
                onUpdateSettings({ callWallpaper: 'custom' }, 'Fondo de llamadas actualizado');
              }}
            >
              {settings.customCallWallpaperIsVideo ? 'Video' : settings.customCallWallpaperData ? 'Foto' : 'Mi Fondo'}
            </button>
          </div>

          <div className="field-label" style={{ marginTop: '4px' }}>
            Animados (60Hz)
          </div>
          <div className="wallpaper-grid">
            {(
              [
                ['anim-aurora', 'Aurora ✦', { background: 'radial-gradient(circle at 30% 30%,#38bdf844,#0b0c10)' }],
                ['anim-pulse', 'Ondas ✦', { background: 'radial-gradient(circle,#3f3f46,#050507)' }],
                ['anim-nebula', 'Nebulosa ✦', { background: 'conic-gradient(#27272a,#09090b,#52525b,#09090b)' }],
                ['anim-prism', 'Prisma ✦', { background: 'linear-gradient(115deg,#08080b,#3f3f46,#08080b)' }],
              ] as [CallWallpaperMode, string, React.CSSProperties][]
            ).map(([cwp, label, style]) => (
              <button
                key={cwp}
                type="button"
                className={`wp-swatch${settings.callWallpaper === cwp ? ' active' : ''}`}
                style={style}
                onClick={() => onUpdateSettings({ callWallpaper: cwp }, 'Fondo de llamadas actualizado')}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {/* Ambient & Custom BGM */}
        <div ref={bgmCardRef} className="section-card">
          <div className="setting-row">
            <div className="setting-row-text">
              <h4>Música de Fondo · Relajante</h4>
              <p>{bgmStatusText}</p>
            </div>
            <button
              type="button"
              className="mini-chip"
              onClick={() => {
                if (bgmFileRef.current) {
                  bgmFileRef.current.value = '';
                  bgmFileRef.current.click();
                }
              }}
            >
              + Importar Audio
            </button>
            <input
              ref={bgmFileRef}
              type="file"
              accept="audio/*"
              className="hidden"
              onChange={handleBgmFile}
            />
          </div>

          <div className="chip-row">
            {(
              [
                ['off', 'Apagada'],
                ['chess', 'Ajedrez'],
                ['bistro', 'Restaurante Fino'],
                ['lounge', 'Cristal Zen'],
                ['rain_piano', 'Café Lluvia'],
              ] as [BgmMode, string][]
            ).map(([mode, label]) => (
              <button
                key={mode}
                type="button"
                className={`mini-chip${bgmMode === mode ? ' active' : ''}`}
                onClick={() =>
                  onUpdateSettings(
                    { bgmMode: mode },
                    mode === 'off' ? 'Música de fondo apagada' : `Música: ${label}`
                  )
                }
              >
                {label}
              </button>
            ))}
            <button
              type="button"
              className={`mini-chip${bgmMode === 'custom' ? ' active' : ''}`}
              onClick={() => {
                if (!customBgmUrl) {
                  bgmFileRef.current?.click();
                  return;
                }
                onUpdateSettings({ bgmMode: 'custom' }, `Música: ${customBgmLabel}`);
              }}
            >
              {customBgmLabel}
            </button>
          </div>

          <div className="setting-row">
            <div className="setting-row-text">
              <h4>Volumen ambiente ({settings.bgmVolume ?? 38}%)</h4>
            </div>
            <div className="chip-row">
              {bgmMode !== 'off' && (
                <button type="button" className="mini-pill-btn" onClick={onToggleBgmPause}>
                  {bgmPaused ? 'Reanudar' : 'Pausar'}
                </button>
              )}
              {Boolean(customBgmUrl) && (
                <button type="button" className="mini-pill-btn" onClick={onClearCustomBgm}>
                  Quitar audio
                </button>
              )}
            </div>
          </div>

          <input
            type="range"
            min="5"
            max="100"
            value={settings.bgmVolume ?? 38}
            style={{ width: '100%' }}
            aria-label="Volumen de música de fondo"
            onChange={(e) => onUpdateSettings({ bgmVolume: Number(e.target.value) })}
          />
        </div>

        {/* Graphics / Low-End Optimizations */}
        <div className="section-card">
          <div className="setting-row">
            <div className="setting-row-text">
              <h4>Ajustes Gráficos · Gama Baja</h4>
              <p>Optimiza GPU, RAM, videos y fluidez para celulares lentos.</p>
            </div>
            <div className="chip-row">
              <button
                type="button"
                className="mini-chip active"
                onClick={() => {
                  const nav = navigator as Navigator & { deviceMemory?: number };
                  const mem = typeof nav.deviceMemory === 'number' ? nav.deviceMemory : 4;
                  const cores = typeof nav.hardwareConcurrency === 'number' ? nav.hardwareConcurrency : 6;
                  const reduced =
                    typeof window.matchMedia === 'function' &&
                    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
                  const isLowEnd = mem <= 3 || cores <= 4 || reduced;

                  if (isLowEnd) {
                    onUpdateSettings(
                      {
                        smooth60Hz: true,
                        noBlur: true,
                        noAnim: reduced,
                        noShadows: true,
                        pauseVideos: true,
                        limitDom: true,
                        solidSurface: mem <= 2,
                        noFx: true,
                        compactStickers: true,
                        liteMedia: true,
                      },
                      `Perfil gama baja aplicado (${mem} GB · ${cores} núcleos)`
                    );
                  } else {
                    onUpdateSettings(
                      {
                        smooth60Hz: true,
                        noBlur: false,
                        noAnim: false,
                        noShadows: false,
                        pauseVideos: false,
                        limitDom: false,
                        solidSurface: false,
                        noFx: false,
                        compactStickers: false,
                        liteMedia: false,
                      },
                      `Tu equipo soporta efectos fluidos (${cores} núcleos)`
                    );
                  }
                }}
              >
                Auto
              </button>
              <button
                type="button"
                className="mini-chip"
                onClick={() =>
                  onUpdateSettings(
                    {
                      smooth60Hz: true,
                      noBlur: true,
                      noAnim: true,
                      noShadows: true,
                      pauseVideos: true,
                      limitDom: true,
                      solidSurface: true,
                      noFx: true,
                      compactStickers: true,
                      liteMedia: true,
                    },
                    'Modo Cero Lag 60Hz (Máximo) activado'
                  )
                }
              >
                Ultra Rápido
              </button>
              <button
                type="button"
                className="mini-chip"
                onClick={() =>
                  onUpdateSettings(
                    {
                      smooth60Hz: true,
                      noBlur: false,
                      noAnim: false,
                      noShadows: false,
                      pauseVideos: false,
                      limitDom: false,
                      solidSurface: false,
                      noFx: false,
                      compactStickers: false,
                      liteMedia: false,
                      hidePou: false,
                    },
                    'Gráficos 60Hz normales restaurados'
                  )
                }
              >
                Normal
              </button>
            </div>
          </div>

          {(
            [
              ['smooth60Hz', 'Optimización 60Hz (Fluidez GPU)', 'Aceleración por capas, virtualización de scroll y blur ligero a 60 FPS.'],
              ['noBlur', 'Quitar desenfoque (Blur)', 'Ahorra mucha GPU y evita tirones al deslizar.'],
              ['noAnim', 'Reducir animaciones', 'Transiciones instantáneas y banners estáticos.'],
              ['noShadows', 'Quitar sombras y brillos', 'Elimina sombras pesadas para renderizado ultra ligero.'],
              ['pauseVideos', 'Pausar videos de fondo / perfil', 'Detiene reproducción automática para ahorrar batería y RAM.'],
              ['limitDom', 'Limitar mensajes visibles (35)', 'Mantiene ligera la memoria en chats largos.'],
              ['solidSurface', 'Modo Súper Sólido (Cero Overdraw)', 'Quita transparencias y fondo ambiental para máxima fluidez en gama baja.'],
              ['noFx', 'Desactivar filtros y marcos animados', 'Elimina sombras filtradas y rotaciones continuas de GPU.'],
              ['compactStickers', 'Stickers compactos y carga rápida', 'Reduce el tamaño de stickers en pantalla y suavizado pesado.'],
              ['liteMedia', 'Modo ahorro de RAM / Fotos', 'Comprime fotos y stickers al mínimo tamaño y oculta mini-avatares.'],
              ['hidePou', 'Ocultar asistente Pou flotante', 'Despeja la pantalla y ahorra memoria extra.'],
            ] as [keyof AppSettings, string, string][]
          ).map(([key, title, desc]) => {
            const isOn = Boolean(settings[key]);
            return (
              <div key={key} className="setting-row">
                <div className="setting-row-text">
                  <h4>{title}</h4>
                  <p>{desc}</p>
                </div>
                <button
                  type="button"
                  className={`switch-pill${isOn ? ' on' : ''}`}
                  aria-label={title}
                  onClick={() => onUpdateSettings({ [key]: !isOn })}
                />
              </div>
            );
          })}
          <div className="setting-row">
            <div className="setting-row-text">
              <h4>Dejar fija a la ola y la pasa</h4>
              <p>Se quedan en pantalla y al tocarlos solo suena "ola ola pasa pasa" (sin el funk).</p>
            </div>
            <button
              type="button"
              className={`switch-pill${
                (() => {
                  try {
                    return localStorage.getItem('finomessage_pou_keep_ola_pasa_v1') === '1';
                  } catch {
                    return false;
                  }
                })()
                  ? ' on'
                  : ''
              }`}
              aria-label="Dejar fija a la ola y la pasa"
              onClick={(e) => {
                const btn = e.currentTarget;
                let cur = false;
                try {
                  cur = localStorage.getItem('finomessage_pou_keep_ola_pasa_v1') === '1';
                } catch {
                  cur = false;
                }
                const next = !cur;
                try {
                  if (next) localStorage.setItem('finomessage_pou_keep_ola_pasa_v1', '1');
                  else localStorage.removeItem('finomessage_pou_keep_ola_pasa_v1');
                } catch {
                  // ignore
                }
                btn.classList.toggle('on', next);
                window.dispatchEvent(
                  new CustomEvent('fino:pou-keep-ola-pasa', { detail: { enabled: next } })
                );
              }}
            />
          </div>
        </div>

        {/* Connection Mode Switch */}
        <div className="section-card">
          <div className="setting-row-text">
            <h4>Modo de Conexión de Sala</h4>
            <p>Usa Online Global para otro país o red distinta, o Bluetooth / Hotspot entre celulares cercanos.</p>
          </div>
          <div className="chip-row">
            {(
              [
                ['internet', 'Online Global'],
                ['bluetooth', 'Bluetooth'],
                ['hotspot', 'Hotspot'],
              ] as [TransportMode, string][]
            ).map(([mode, label]) => (
              <button
                key={mode}
                type="button"
                className={`mini-chip${selectedTransport === mode ? ' active' : ''}`}
                onClick={() => onSwitchTransportMode(mode)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {/* Social Hub Shortcut */}
        <div className="section-card">
          <div className="setting-row">
            <div className="setting-row-text">
              <h4>Personas, Amigos y Grupos</h4>
              <p>Busca usuarios con FinoMessage, agrega amigos y crea salas grupales.</p>
            </div>
            <button type="button" className="mini-chip active" onClick={onOpenSocialHub}>
              Abrir
            </button>
          </div>
        </div>

        {/* Direct App Permissions Controls */}
        <div className="section-card">
          <div className="setting-row">
            <div className="setting-row-text">
              <h4>Permisos de la app</h4>
              <p>Estado: {permSummary}. Solicítalos aquí directamente.</p>
            </div>
            <button
              type="button"
              disabled={permBusy}
              className="mini-chip active"
              onClick={handleRequestAllPerms}
            >
              {permBusy ? 'Pidiendo…' : 'Pedir todos'}
            </button>
          </div>

          <div className="fino-perms-list" style={{ marginTop: 10 }}>
            {(
              [
                {
                  key: 'camera',
                  label: 'Cámara',
                  desc: 'Tomar fotos al instante y videollamadas.',
                },
                {
                  key: 'microphone',
                  label: 'Micrófono',
                  desc: 'Llamadas de voz y notas de audio.',
                },
                {
                  key: 'media',
                  label: 'Archivos multimedia',
                  desc: 'Acceso a fotos y videos para enviar en chats y perfil.',
                },
                {
                  key: 'notifications',
                  label: 'Notificaciones',
                  desc: 'Avisos en la barra para mensajes, llamadas, videollamadas y juegos.',
                },
              ] as { key: keyof AppPermissionsState; label: string; desc: string }[]
            ).map((item) => {
              const st = permState[item.key];
              const btnLabel =
                st === 'granted'
                  ? 'Permitido'
                  : st === 'denied'
                    ? 'Bloqueado'
                    : st === 'unsupported'
                      ? 'No disp.'
                      : 'Permitir';
              return (
                <div key={item.key} className="fino-perm-row">
                  <div className="fino-perm-info">
                    <h4>{item.label}</h4>
                    <p>{item.desc}</p>
                  </div>
                  <button
                    type="button"
                    disabled={permBusy || st === 'granted' || st === 'unsupported'}
                    className={`fino-perm-btn${st === 'granted' ? ' granted' : ''}${st === 'denied' ? ' denied' : ''}`}
                    onClick={() => handleRequestSinglePerm(item.key)}
                  >
                    {btnLabel}
                  </button>
                </div>
              );
            })}
          </div>

          <div style={{ display: 'flex', gap: 8, marginTop: 10, flexWrap: 'wrap' }}>
            {isNativeAndroid ? (
              <button
                type="button"
                className="mini-chip"
                onClick={() => {
                  if (!openNativeAppSettings()) {
                    onToast('Abre Ajustes → Apps → FinoMessage → Permisos.');
                  }
                }}
              >
                Ajustes de Android
              </button>
            ) : (
              permCounts.denied > 0 && (
                <button
                  type="button"
                  className="mini-chip"
                  onClick={() => onToast('Abre Configuración del navegador o celular → Permisos del sitio/app.')}
                >
                  Ver cómo desbloquear
                </button>
              )
            )}
            {onOpenPermissions && (
              <button type="button" className="mini-chip" onClick={onOpenPermissions}>
                Pantalla completa
              </button>
            )}
          </div>
        </div>

        {/* In-App GitHub Updates */}
        <div className="section-card">
          <div className="setting-row">
            <div className="setting-row-text">
              <h4>Actualizaciones (v{APP_VERSION})</h4>
              <p>Busca nuevas versiones en segundo plano al iniciar la app y solo avisa si hay una disponible.</p>
            </div>
            <button
              type="button"
              disabled={updateChecking || !onCheckForUpdates}
              className="mini-chip active"
              onClick={() => onCheckForUpdates?.()}
            >
              {updateChecking ? 'Buscando…' : 'Buscar'}
            </button>
          </div>
        </div>

        {/* Credits Shortcut */}
        <div className="section-card">
          <div className="setting-row">
            <div className="setting-row-text">
              <h4>Créditos de FinoMessage</h4>
              <p>Creado por Pou_Fino_BS · Contribuidor: r3d_eye2.</p>
            </div>
            <button type="button" className="mini-chip active" onClick={onOpenCredits}>
              Ver Créditos
            </button>
          </div>
        </div>

        {/* Account Deletion Danger Section */}
        {onDeleteAccount && (
          <div className="fino-danger-card">
            <div className="fino-danger-text">
              <h4>Cuenta</h4>
              <p>
                {confirmDeleteAccount
                  ? '¿Eliminar tu cuenta y todos tus datos?'
                  : 'Elimina tu perfil, estados, chats y archivos locales de FinoMessage.'}
              </p>
            </div>
            {!confirmDeleteAccount ? (
              <button
                type="button"
                className="fino-danger-btn"
                onClick={() => setConfirmDeleteAccount(true)}
              >
                Borrar cuenta
              </button>
            ) : (
              <div className="fino-danger-confirm">
                <button
                  type="button"
                  className="fino-danger-cancel"
                  onClick={() => setConfirmDeleteAccount(false)}
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  className="fino-danger-btn solid"
                  onClick={() => {
                    setConfirmDeleteAccount(false);
                    onDeleteAccount();
                  }}
                >
                  Sí, borrar
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
