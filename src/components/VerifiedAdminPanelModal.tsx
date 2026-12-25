import React, { useMemo, useState } from 'react';
import type { CloudUserRecord } from '../services/firebaseClient';
import { MiniAvatar } from './Avatar';
import { VerifiedBadge } from './VerifiedBadge';

interface VerifiedAdminPanelModalProps {
  open: boolean;
  users: CloudUserRecord[];
  isOnline: boolean;
  busyUid: string | null;
  onClose: () => void;
  onToggleVerified: (user: CloudUserRecord, nextValue: boolean) => void;
}

const VerifiedUserRow: React.FC<{
  user: CloudUserRecord;
  busy: boolean;
  onToggle: (user: CloudUserRecord, nextValue: boolean) => void;
}> = React.memo(({ user, busy, onToggle }) => {
  return (
    <div className={`fino-vadmin-row${user.isVerified || user.isCreator ? ' is-verified' : ''}`}>
      <MiniAvatar
        profile={{
          name: user.name,
          avatarData: user.avatarUrl,
          framePreset: user.framePreset,
          isVerified: user.isVerified,
          isCreator: user.isCreator,
        }}
        size={40}
      />
      <div className="fino-vadmin-info">
        <div className="fino-vadmin-name-row">
          <span className="fino-vadmin-name">{user.name}</span>
          <VerifiedBadge isVerified={user.isVerified} isCreator={user.isCreator} size={15} />
        </div>
        <span className="fino-vadmin-sub">
          {user.isCreator
            ? 'Creador Oficial'
            : user.isVerified
              ? 'Cuenta verificada'
              : user.bio || 'Usuario estándar'}
        </span>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={Boolean(user.isVerified)}
        aria-label={`${user.isVerified ? 'Quitar verificación a' : 'Verificar a'} ${user.name}`}
        disabled={busy || user.isCreator}
        className={`fino-gpu-switch${user.isVerified || user.isCreator ? ' on' : ''}`}
        onClick={() => onToggle(user, !user.isVerified)}
      >
        <span className="fino-gpu-switch-thumb" />
      </button>
    </div>
  );
});

VerifiedUserRow.displayName = 'VerifiedUserRow';

export const VerifiedAdminPanelModal: React.FC<VerifiedAdminPanelModalProps> = ({
  open,
  users,
  isOnline,
  busyUid,
  onClose,
  onToggleVerified,
}) => {
  const [search, setSearch] = useState('');

  const filteredUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    const sorted = [...users].sort((a, b) => {
      if (Boolean(a.isCreator) !== Boolean(b.isCreator)) return a.isCreator ? -1 : 1;
      if (Boolean(a.isVerified) !== Boolean(b.isVerified)) return a.isVerified ? -1 : 1;
      return (a.name || '').localeCompare(b.name || '');
    });
    if (!q) return sorted;
    return sorted.filter(
      (u) =>
        u.nameLower.includes(q) ||
        u.name.toLowerCase().includes(q) ||
        u.clientId.toLowerCase().includes(q)
    );
  }, [users, search]);

  const verifiedCount = useMemo(
    () => users.filter((u) => u.isVerified || u.isCreator).length,
    [users]
  );

  if (!open) return null;

  return (
    <div
      className="overlay-backdrop open"
      role="dialog"
      aria-modal="true"
      aria-label="Panel de Verificados"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="glass-sheet-card fino-vadmin-card">
        <div className="sheet-header">
          <div>
            <h2 className="sheet-title" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              Panel de Verificados
              <VerifiedBadge isCreator isVerified size={17} />
            </h2>
            <p className="fino-vadmin-caption">
              {users.length} usuario(s) · {verifiedCount} verificado(s) ·{' '}
              {isOnline ? 'Sincronizando en vivo' : 'Modo caché local (offline)'}
            </p>
          </div>
          <button
            type="button"
            className="icon-circle-btn glass-interactive"
            aria-label="Cerrar"
            onClick={onClose}
          >
            <svg viewBox="0 0 24 24">
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>

        <input
          type="search"
          className="glass-input"
          placeholder="Buscar usuario por nombre…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />

        <div className="fino-vadmin-list">
          {filteredUsers.length === 0 ? (
            <div className="fino-vadmin-empty">
              {search.trim()
                ? 'Sin coincidencias para esa búsqueda.'
                : 'Aún no hay usuarios sincronizados.'}
            </div>
          ) : (
            filteredUsers.map((u) => (
              <VerifiedUserRow
                key={u.uid}
                user={u}
                busy={busyUid === u.uid}
                onToggle={onToggleVerified}
              />
            ))
          )}
        </div>
      </div>
    </div>
  );
};

export default VerifiedAdminPanelModal;
