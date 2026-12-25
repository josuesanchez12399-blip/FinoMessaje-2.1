import React, { useCallback, useEffect, useState } from 'react';
import {
  APP_ICON_URL,
  type AppPermissionsState,
  getNativePermissionsBridge,
  hasPendingDefaultPermissions,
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

interface PermissionsPromptModalProps {
  open: boolean;
  mandatory?: boolean;
  onFinish: (state: AppPermissionsState) => void;
  onToast: (msg: string) => void;
}

const STATUS_LABEL: Record<SinglePermStatus, string> = {
  granted: 'Permitido',
  denied: 'Bloqueado',
  default: 'Requerido',
  unsupported: 'No compatible',
};

export const PermissionsPromptModal: React.FC<PermissionsPromptModalProps> = ({
  open,
  mandatory = false,
  onFinish,
  onToast,
}) => {
  const [perms, setPerms] = useState<AppPermissionsState>({
    camera: 'default',
    microphone: 'default',
    media: 'default',
    notifications: 'default',
  });
  const [busy, setBusy] = useState(false);
  const [attemptedAll, setAttemptedAll] = useState(false);

  const isNative = Boolean(getNativePermissionsBridge());

  const refresh = useCallback(async () => {
    try {
      const next = await queryPermissionsStatus();
      setPerms(next);
      return next;
    } catch {
      return null;
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    void refresh();
    const onFocus = () => {
      void refresh();
    };
    const onVis = () => {
      if (!document.hidden) void refresh();
    };
    window.addEventListener('focus', onFocus);
    window.addEventListener('fino:native-perms-updated', onFocus);
    document.addEventListener('visibilitychange', onVis);
    return () => {
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('fino:native-perms-updated', onFocus);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [open, refresh]);

  if (!open) return null;

  const hasPending = hasPendingDefaultPermissions(perms);
  const hasDenied =
    perms.camera === 'denied' ||
    perms.microphone === 'denied' ||
    perms.media === 'denied' ||
    perms.notifications === 'denied';
  const canDismiss = !mandatory || !hasPending || attemptedAll;

  const handleAllowAll = async () => {
    setBusy(true);
    setAttemptedAll(true);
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
      setPerms(next);

      const deniedAny =
        next.camera === 'denied' ||
        next.microphone === 'denied' ||
        next.media === 'denied' ||
        next.notifications === 'denied';

      if (deniedAny) {
        onToast('Algunos permisos fueron bloqueados. Actívalos en Ajustes de la app.');
      } else {
        onToast('Permisos y notificaciones activados correctamente');
        onFinish(next);
      }
    } finally {
      setBusy(false);
    }
  };

  const handleSingle = async (key: keyof AppPermissionsState) => {
    setBusy(true);
    try {
      let res: SinglePermStatus = 'default';
      if (key === 'camera') res = await requestCameraPermission();
      else if (key === 'microphone') res = await requestMicPermission();
      else if (key === 'media') res = await requestMediaPermission();
      else if (key === 'notifications') res = await requestNotificationPermission();

      const latest = (await queryPermissionsStatus().catch(() => null)) || { ...perms, [key]: res };
      setPerms({ ...latest, [key]: res });

      if (res === 'granted') onToast('Permiso activado');
      else if (res === 'denied') onToast('Permiso bloqueado. Puedes activarlo en Ajustes del sistema.');
    } finally {
      setBusy(false);
    }
  };

  const handleOpenSettings = () => {
    if (!openNativeAppSettings()) {
      onToast('Abre Configuración de tu navegador o celular → Apps → FinoMessage → Permisos.');
    }
  };

  const allReady = !hasPending && !hasDenied;

  const rows: {
    key: keyof AppPermissionsState;
    title: string;
    desc: string;
    icon: React.ReactNode;
  }[] = [
    {
      key: 'camera',
      title: 'Cámara',
      desc: 'Tomar fotos al instante y hacer videollamadas.',
      icon: (
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <polygon points="23 7 16 12 23 17 23 7" />
          <rect x="1" y="5" width="15" height="14" rx="3" ry="3" />
        </svg>
      ),
    },
    {
      key: 'microphone',
      title: 'Micrófono',
      desc: 'Llamadas de voz y notas de audio.',
      icon: (
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M12 1a3 3 0 0 0-3 3v8a3 3 0 0 0 6 0V4a3 3 0 0 0-3-3z" />
          <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
          <line x1="12" y1="19" x2="12" y2="23" />
        </svg>
      ),
    },
    {
      key: 'media',
      title: 'Archivos multimedia',
      desc: 'Acceso a tus fotos y videos para enviar y personalizar tu perfil.',
      icon: (
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <rect x="3" y="3" width="18" height="18" rx="3" ry="3" />
          <circle cx="8.5" cy="8.5" r="1.5" />
          <polyline points="21 15 16 10 5 21" />
        </svg>
      ),
    },
    {
      key: 'notifications',
      title: 'Notificaciones',
      desc: 'Alertas en la barra para mensajes, llamadas, videollamadas e invitaciones a juegos.',
      icon: (
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9" />
          <path d="M13.73 21a2 2 0 0 1-3.46 0" />
        </svg>
      ),
    },
  ];

  return (
    <div
      className="overlay-backdrop open onboard-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Permisos de FinoMessage"
    >
      <div className="fino-perms-card">
        <div className="fino-perms-head">
          <div className="fino-perms-mark fino-app-icon-box" aria-hidden="true">
            <img src={APP_ICON_URL} alt="" className="fino-app-icon-img" />
          </div>
          <h2>{mandatory && hasPending ? 'Permisos obligatorios' : 'Activar permisos'}</h2>
          <p>
            FinoMessage solicita cámara, micrófono, archivos y notificaciones para llamadas, mensajes y juegos.
          </p>
        </div>

        <div className="fino-perms-list">
          {rows.map((row) => {
            const st = perms[row.key];
            return (
              <div key={row.key} className="fino-perm-row">
                <div className="fino-perm-icon">{row.icon}</div>
                <div className="fino-perm-info">
                  <h4>{row.title}</h4>
                  <p>{row.desc}</p>
                </div>
                <button
                  type="button"
                  disabled={busy || st === 'granted' || st === 'unsupported'}
                  className={`fino-perm-btn${st === 'granted' ? ' granted' : ''}${st === 'denied' ? ' denied' : ''}`}
                  onClick={() => handleSingle(row.key)}
                >
                  {st === 'granted' ? 'Listo' : st === 'default' ? 'Permitir' : STATUS_LABEL[st]}
                </button>
              </div>
            );
          })}
        </div>

        <div className="fino-perms-actions">
          <button
            type="button"
            disabled={busy}
            className="btn-primary-glass glass-interactive"
            onClick={allReady ? () => onFinish(perms) : handleAllowAll}
          >
            {busy
              ? 'Solicitando permisos…'
              : allReady
                ? 'Continuar'
                : hasPending
                  ? 'Solicitar permisos'
                  : 'Reintentar permisos'}
          </button>

          {hasDenied && (
            <button
              type="button"
              disabled={busy}
              className="fino-perms-skip"
              onClick={handleOpenSettings}
            >
              {isNative ? 'Abrir ajustes de la app' : 'Cómo activar en ajustes'}
            </button>
          )}

          {canDismiss && !allReady && (
            <button
              type="button"
              disabled={busy}
              className="fino-perms-skip"
              onClick={() => onFinish(perms)}
            >
              Continuar de todos modos
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
