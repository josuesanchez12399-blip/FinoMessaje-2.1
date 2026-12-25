import React, { useState } from 'react';
import {
  type AvailableAppUpdate,
  downloadAndInstallUpdateInApp,
} from '../services/appUpdater';
import { APP_VERSION } from '../config/version';

interface AppUpdateModalProps {
  update: AvailableAppUpdate | null;
  onDismiss: () => void;
  onToast: (msg: string) => void;
}

export const AppUpdateModal: React.FC<AppUpdateModalProps> = ({
  update,
  onDismiss,
  onToast,
}) => {
  const [downloading, setDownloading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [statusText, setStatusText] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [doneMsg, setDoneMsg] = useState('');

  if (!update) return null;

  const handleDownload = async () => {
    setDownloading(true);
    setErrorMsg('');
    setDoneMsg('');
    setProgress(5);
    setStatusText('Preparando descarga dentro de la app…');
    const res = await downloadAndInstallUpdateInApp(update, (pct, text) => {
      setProgress(pct);
      setStatusText(text);
    });
    if (res.ok) {
      setDoneMsg(res.message);
      onToast(res.message);
      if (!res.reloaded) {
        setDownloading(false);
      }
    } else {
      setErrorMsg(res.message);
      setDownloading(false);
    }
  };

  return (
    <div
      className="overlay-backdrop open"
      role="dialog"
      aria-modal="true"
      aria-label="Nueva actualización disponible"
      style={{ zIndex: 12000 }}
    >
      <div className="glass-sheet-card update-sheet">
        <div className="sheet-header">
          <div>
            <h2 className="sheet-title" style={{ fontFamily: 'var(--font-brand)' }}>
              Nueva actualización
            </h2>
            <p className="sheet-subtitle">
              v{APP_VERSION} → v{update.version}
              {update.assetName ? ` · ${update.assetName}` : ' · Descarga integrada'}
            </p>
          </div>
          {!downloading && (
            <button
              className="icon-circle-btn glass-interactive"
              type="button"
              aria-label="Más tarde"
              onClick={onDismiss}
            >
              <svg viewBox="0 0 24 24">
                <line x1="18" y1="6" x2="6" y2="18" />
                <line x1="6" y1="6" x2="18" y2="18" />
              </svg>
            </button>
          )}
        </div>

        <div className="update-body">
          <div className="update-hero-row">
            <span className="update-badge-icon" aria-hidden="true">
              <svg viewBox="0 0 24 24">
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                <polyline points="7 10 12 15 17 10" />
                <line x1="12" y1="15" x2="12" y2="3" />
              </svg>
            </span>
            <div>
              <strong>¿Deseas descargar la actualización ahora?</strong>
              <p>Se descarga directamente dentro de FinoMessage, sin abrir sitios externos.</p>
            </div>
          </div>

          <div className="update-notes-box">
            <p>{update.notes}</p>
          </div>

          {(downloading || progress > 0) && (
            <div className="update-progress-wrap">
              <div className="update-progress-meta">
                <span>{statusText || 'Descargando…'}</span>
                <strong>{progress}%</strong>
              </div>
              <div className="update-progress-track">
                <div className="update-progress-fill" style={{ width: `${progress}%` }} />
              </div>
            </div>
          )}

          {errorMsg && <p className="update-error-text">{errorMsg}</p>}
          {doneMsg && <p className="update-done-text">{doneMsg}</p>}
        </div>

        <div className="offline-btn-row" style={{ marginTop: 14 }}>
          {!downloading && !doneMsg && (
            <button
              type="button"
              className="btn-glass-action glass-interactive"
              onClick={onDismiss}
            >
              Más tarde
            </button>
          )}
          <button
            type="button"
            className="btn-glass-action primary glass-interactive"
            disabled={downloading}
            onClick={handleDownload}
          >
            {downloading
              ? `Descargando ${progress}%…`
              : doneMsg
              ? 'Volver'
              : 'Descargar aquí'}
          </button>
        </div>
      </div>
    </div>
  );
};
