import React, { useEffect, useState } from 'react';
import { setNativeSecureScreen } from '../services/permissions';

interface ViewOncePhotoModalProps {
  open: boolean;
  senderName: string;
  imageData: string;
  onClose: () => void;
}

export const ViewOncePhotoModal: React.FC<ViewOncePhotoModalProps> = ({
  open,
  senderName,
  imageData,
  onClose,
}) => {
  const [obscured, setObscured] = useState(false);
  const [warningMsg, setWarningMsg] = useState('');

  useEffect(() => {
    if (!open) return;

    setObscured(false);
    setWarningMsg('');
    // Lock screenshots & screen recording on Android APK via WindowManager.LayoutParams.FLAG_SECURE
    setNativeSecureScreen(true);

    const triggerShield = (reason: string) => {
      setObscured(true);
      setWarningMsg(reason);
    };

    const onBlur = () => {
      triggerShield('Pantalla protegida al cambiar de ventana');
    };

    const onFocus = () => {
      setObscured(false);
      setWarningMsg('');
    };

    const onVisibilityChange = () => {
      if (document.hidden) {
        triggerShield('Contenido oculto en segundo plano');
      } else {
        setObscured(false);
        setWarningMsg('');
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      const key = e.key || '';
      const lower = key.toLowerCase();
      const isPrint = key === 'PrintScreen' || e.keyCode === 44;
      const isSaveOrPrint = (e.ctrlKey || e.metaKey) && (lower === 's' || lower === 'p');
      const isSnip =
        (e.ctrlKey && e.shiftKey && lower === 's') ||
        (e.metaKey && e.shiftKey && (lower === 's' || key === '3' || key === '4' || key === '5'));

      if (isPrint || isSaveOrPrint || isSnip) {
        e.preventDefault();
        e.stopPropagation();
        triggerShield('Las capturas y descargas están bloqueadas en fotos de 1 vez');
        try {
          if (navigator.clipboard?.writeText) {
            navigator.clipboard.writeText('').catch(() => {});
          }
        } catch {
          // ignore
        }
        window.setTimeout(() => {
          setObscured(false);
          setWarningMsg('');
        }, 2200);
      } else if (key === 'Escape') {
        onClose();
      }
    };

    window.addEventListener('blur', onBlur);
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('keydown', onKeyDown, true);

    return () => {
      setNativeSecureScreen(false);
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, [open, onClose]);

  if (!open || !imageData) return null;

  return (
    <div
      className="view-once-backdrop view-once-protected"
      role="dialog"
      aria-modal="true"
      aria-label="Foto para ver una sola vez"
      onContextMenu={(e) => e.preventDefault()}
    >
      <div className="view-once-header">
        <div className="view-once-badge-wrap">
          <span className="view-once-circle-one">1</span>
          <div>
            <strong>{senderName || 'Contacto'}</strong>
            <span>Solo se verá una vez · Protegida contra capturas</span>
          </div>
        </div>
        <button
          type="button"
          className="view-once-close-btn"
          aria-label="Cerrar foto y borrarla"
          onClick={onClose}
        >
          Cerrar
        </button>
      </div>

      <div
        className="view-once-stage"
        onContextMenu={(e) => e.preventDefault()}
        onDragStart={(e) => e.preventDefault()}
      >
        {obscured ? (
          <div className="view-once-shield">
            <span className="view-once-shield-icon">🛡</span>
            <strong>Contenido protegido</strong>
            <p>{warningMsg || 'No se permiten capturas de pantalla en fotos de una sola vez.'}</p>
          </div>
        ) : (
          <img
            src={imageData}
            alt="Foto para ver una sola vez"
            className="view-once-img"
            draggable={false}
            onContextMenu={(e) => e.preventDefault()}
          />
        )}
      </div>

      <p className="view-once-footnote">
        Al cerrar esta vista, la foto desaparecerá permanentemente de este chat.
      </p>
    </div>
  );
};

export default ViewOncePhotoModal;
