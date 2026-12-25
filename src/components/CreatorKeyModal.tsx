import React, { useState } from 'react';
import { verifyCreatorMasterKey } from '../config/creator';

interface CreatorKeyModalProps {
  open: boolean;
  onClose: () => void;
  onUnlock: (masterKey: string) => Promise<void>;
}

export const CreatorKeyModal: React.FC<CreatorKeyModalProps> = ({
  open,
  onClose,
  onUnlock,
}) => {
  const [keyInput, setKeyInput] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = keyInput.trim();
    if (!cleaned) {
      setError('Introduce la clave maestra.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const valid = await verifyCreatorMasterKey(cleaned);
      if (!valid) {
        setError('Clave incorrecta.');
        return;
      }
      await onUnlock(cleaned);
      setKeyInput('');
      setError('');
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="overlay-backdrop open onboard-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Clave Maestra de Creador"
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) {
          setKeyInput('');
          setError('');
          onClose();
        }
      }}
    >
      <form className="glass-sheet-card fino-creator-key-card" onSubmit={handleSubmit}>
        <div className="sheet-header">
          <h2 className="sheet-title">Acceso de Creador</h2>
          <button
            type="button"
            className="icon-circle-btn glass-interactive"
            aria-label="Cerrar"
            disabled={busy}
            onClick={() => {
              setKeyInput('');
              setError('');
              onClose();
            }}
          >
            <svg viewBox="0 0 24 24">
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>

        <p className="fino-creator-key-sub">
          Ingresa tu <strong>Clave Maestra de Creador</strong> para desbloquear el rango de Creador Oficial y el Panel de Verificados.
        </p>

        <div className="field-group">
          <label className="field-label" htmlFor="creatorMasterKeyInput">
            Clave Maestra de Creador
          </label>
          <input
            id="creatorMasterKeyInput"
            type="password"
            autoComplete="off"
            autoFocus
            className="glass-input"
            placeholder="CLAVE-MAESTRA-…"
            value={keyInput}
            onChange={(e) => {
              setKeyInput(e.target.value);
              if (error) setError('');
            }}
          />
        </div>

        {error && <p className="onboard-error">{error}</p>}

        <button
          type="submit"
          className="btn-primary-glass glass-interactive"
          disabled={busy || !keyInput.trim()}
        >
          {busy ? 'Verificando…' : 'Validar y Activar'}
        </button>
      </form>
    </div>
  );
};

export default CreatorKeyModal;
