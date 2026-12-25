import React, { useMemo, useState } from 'react';
import type { ChatMeta, UserStatusItem, WorkshopItem } from '../types';
import type { CloudUserRecord } from '../services/firebaseClient';
import { MiniAvatar } from './Avatar';
import { VerifiedBadge } from './VerifiedBadge';

type AdminTab = 'users' | 'chats' | 'community' | 'statuses';
type CommunityFilter = 'all' | 'sticker_pack' | 'theme' | 'font_pack' | 'other';

interface VerifiedAdminPanelModalProps {
  open: boolean;
  users: CloudUserRecord[];
  chats: ChatMeta[];
  workshopItems: WorkshopItem[];
  statuses: UserStatusItem[];
  isOnline: boolean;
  busyUid: string | null;
  onClose: () => void;
  onToggleVerified: (user: CloudUserRecord, nextValue: boolean) => void;
  onToggleBanned: (user: CloudUserRecord, nextBanned: boolean) => void;
  onDeleteUserAccount: (user: CloudUserRecord) => void;
  onDeleteChat: (roomCode: string) => void;
  onDeleteWorkshopItem: (item: WorkshopItem) => void;
  onDeleteStatus: (statusId: string, authorId?: string) => void;
}

const COMMUNITY_KIND_LABEL: Record<WorkshopItem['kind'], string> = {
  sticker_pack: 'Paquete de stickers',
  theme: 'Tema',
  font_pack: 'Fuente',
  icon_pack: 'Iconos',
  game: 'Juego',
};

const VerifiedUserRow: React.FC<{
  user: CloudUserRecord;
  busy: boolean;
  confirmDelete: boolean;
  onToggleVerified: (user: CloudUserRecord, nextValue: boolean) => void;
  onToggleBanned: (user: CloudUserRecord, nextBanned: boolean) => void;
  onRequestDelete: (uid: string | null) => void;
  onConfirmDelete: (user: CloudUserRecord) => void;
}> = React.memo(
  ({
    user,
    busy,
    confirmDelete,
    onToggleVerified,
    onToggleBanned,
    onRequestDelete,
    onConfirmDelete,
  }) => {
    const isCreator = Boolean(user.isCreator);
    const isBanned = Boolean(user.isBanned);

    return (
      <div
        className={`fino-vadmin-row fino-vadmin-row-col${
          user.isVerified || isCreator ? ' is-verified' : ''
        }${isBanned ? ' is-banned' : ''}`}
      >
        <div className="fino-vadmin-top">
          <MiniAvatar
            profile={{
              name: user.name,
              avatarData: user.avatarUrl,
              framePreset: user.framePreset,
              isVerified: user.isVerified,
              isCreator: user.isCreator,
            }}
            size={38}
          />
          <div className="fino-vadmin-info">
            <div className="fino-vadmin-name-row">
              <span className="fino-vadmin-name">{user.name}</span>
              <VerifiedBadge isVerified={user.isVerified} isCreator={user.isCreator} size={14} />
              {isBanned && <span className="fino-admin-tag danger">Baneado</span>}
            </div>
            <span className="fino-vadmin-sub">
              {isCreator
                ? 'Creador Oficial'
                : isBanned
                  ? user.banReason || 'Acceso suspendido'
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
            disabled={busy || isCreator}
            className={`fino-gpu-switch${user.isVerified || isCreator ? ' on' : ''}`}
            onClick={() => onToggleVerified(user, !user.isVerified)}
          >
            <span className="fino-gpu-switch-thumb" />
          </button>
        </div>

        {!isCreator && (
          <div className="fino-vadmin-actions">
            {confirmDelete ? (
              <>
                <span className="fino-vadmin-confirm-txt">¿Borrar cuenta?</span>
                <button
                  type="button"
                  className="fino-admin-act-btn"
                  disabled={busy}
                  onClick={() => onRequestDelete(null)}
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  className="fino-admin-act-btn danger"
                  disabled={busy}
                  onClick={() => {
                    onRequestDelete(null);
                    onConfirmDelete(user);
                  }}
                >
                  Sí, borrar
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  className={`fino-admin-act-btn${isBanned ? ' ok' : ' warn'}`}
                  disabled={busy}
                  onClick={() => onToggleBanned(user, !isBanned)}
                >
                  {isBanned ? 'Desbanear' : 'Banear'}
                </button>
                <button
                  type="button"
                  className="fino-admin-act-btn danger"
                  disabled={busy}
                  onClick={() => onRequestDelete(user.uid)}
                >
                  Borrar cuenta
                </button>
              </>
            )}
          </div>
        )}
      </div>
    );
  }
);

VerifiedUserRow.displayName = 'VerifiedUserRow';

export const VerifiedAdminPanelModal: React.FC<VerifiedAdminPanelModalProps> = ({
  open,
  users,
  chats,
  workshopItems,
  statuses,
  isOnline,
  busyUid,
  onClose,
  onToggleVerified,
  onToggleBanned,
  onDeleteUserAccount,
  onDeleteChat,
  onDeleteWorkshopItem,
  onDeleteStatus,
}) => {
  const [tab, setTab] = useState<AdminTab>('users');
  const [search, setSearch] = useState('');
  const [communityFilter, setCommunityFilter] = useState<CommunityFilter>('all');
  const [confirmUserUid, setConfirmUserUid] = useState<string | null>(null);
  const [confirmChatRoom, setConfirmChatRoom] = useState<string | null>(null);
  const [confirmWorkshopId, setConfirmWorkshopId] = useState<string | null>(null);
  const [confirmStatusId, setConfirmStatusId] = useState<string | null>(null);

  const q = search.trim().toLowerCase();

  const filteredUsers = useMemo(() => {
    const sorted = [...users].sort((a, b) => {
      if (Boolean(a.isCreator) !== Boolean(b.isCreator)) return a.isCreator ? -1 : 1;
      if (Boolean(a.isBanned) !== Boolean(b.isBanned)) return a.isBanned ? -1 : 1;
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
  }, [users, q]);

  const filteredChats = useMemo(() => {
    const sorted = [...chats].sort((a, b) => (b.lastTs || 0) - (a.lastTs || 0));
    if (!q) return sorted;
    return sorted.filter(
      (c) =>
        c.roomCode.toLowerCase().includes(q) ||
        (c.title || '').toLowerCase().includes(q) ||
        (c.lastText || '').toLowerCase().includes(q)
    );
  }, [chats, q]);

  const communityItems = useMemo(() => {
    const nonBuiltin = workshopItems.filter((item) => !item.builtin);
    return nonBuiltin
      .filter((item) => {
        if (communityFilter === 'all') return true;
        if (communityFilter === 'other') {
          return item.kind === 'icon_pack' || item.kind === 'game';
        }
        return item.kind === communityFilter;
      })
      .filter((item) => {
        if (!q) return true;
        return (
          item.title.toLowerCase().includes(q) ||
          item.authorName.toLowerCase().includes(q) ||
          COMMUNITY_KIND_LABEL[item.kind].toLowerCase().includes(q)
        );
      })
      .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  }, [workshopItems, communityFilter, q]);

  const filteredStatuses = useMemo(() => {
    const now = Date.now();
    const active = statuses.filter((s) => s.expiresAt > now);
    if (!q) return [...active].sort((a, b) => b.createdAt - a.createdAt);
    return active
      .filter(
        (s) =>
          s.authorName.toLowerCase().includes(q) ||
          (s.text || '').toLowerCase().includes(q)
      )
      .sort((a, b) => b.createdAt - a.createdAt);
  }, [statuses, q]);

  const verifiedCount = useMemo(
    () => users.filter((u) => u.isVerified || u.isCreator).length,
    [users]
  );
  const bannedCount = useMemo(() => users.filter((u) => u.isBanned).length, [users]);

  if (!open) return null;

  return (
    <div
      className="overlay-backdrop open"
      role="dialog"
      aria-modal="true"
      aria-label="Panel de Creador y Moderación"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="glass-sheet-card fino-vadmin-card">
        <div className="sheet-header">
          <div>
            <h2 className="sheet-title" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              Panel del Creador
              <VerifiedBadge isCreator isVerified size={17} />
            </h2>
            <p className="fino-vadmin-caption">
              {users.length} usuarios · {verifiedCount} verif. · {bannedCount} baneados ·{' '}
              {isOnline ? 'En vivo' : 'Offline'}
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

        <div className="fino-admin-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'users'}
            className={`fino-admin-tab${tab === 'users' ? ' active' : ''}`}
            onClick={() => setTab('users')}
          >
            Usuarios ({users.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'chats'}
            className={`fino-admin-tab${tab === 'chats' ? ' active' : ''}`}
            onClick={() => setTab('chats')}
          >
            Chats ({chats.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'community'}
            className={`fino-admin-tab${tab === 'community' ? ' active' : ''}`}
            onClick={() => setTab('community')}
          >
            Comunidad ({workshopItems.filter((i) => !i.builtin).length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'statuses'}
            className={`fino-admin-tab${tab === 'statuses' ? ' active' : ''}`}
            onClick={() => setTab('statuses')}
          >
            Estados ({statuses.filter((s) => s.expiresAt > Date.now()).length})
          </button>
        </div>

        <input
          type="search"
          className="glass-input"
          placeholder={
            tab === 'users'
              ? 'Buscar usuario…'
              : tab === 'chats'
                ? 'Buscar chat o código…'
                : tab === 'community'
                  ? 'Buscar sticker, tema o fuente…'
                  : 'Buscar estado o autor…'
          }
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />

        {tab === 'community' && (
          <div className="fino-admin-subfilters">
            {(
              [
                ['all', 'Todo'],
                ['sticker_pack', 'Stickers'],
                ['theme', 'Temas'],
                ['font_pack', 'Fuentes'],
                ['other', 'Otros'],
              ] as [CommunityFilter, string][]
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                className={`mini-chip${communityFilter === id ? ' active' : ''}`}
                onClick={() => setCommunityFilter(id)}
              >
                {label}
              </button>
            ))}
          </div>
        )}

        <div className="fino-vadmin-list">
          {tab === 'users' &&
            (filteredUsers.length === 0 ? (
              <div className="fino-vadmin-empty">
                {q ? 'Sin coincidencias para esa búsqueda.' : 'Aún no hay usuarios sincronizados.'}
              </div>
            ) : (
              filteredUsers.map((u) => (
                <VerifiedUserRow
                  key={u.uid}
                  user={u}
                  busy={busyUid === u.uid}
                  confirmDelete={confirmUserUid === u.uid}
                  onToggleVerified={onToggleVerified}
                  onToggleBanned={onToggleBanned}
                  onRequestDelete={setConfirmUserUid}
                  onConfirmDelete={onDeleteUserAccount}
                />
              ))
            ))}

          {tab === 'chats' &&
            (filteredChats.length === 0 ? (
              <div className="fino-vadmin-empty">
                {q ? 'No se encontraron chats.' : 'No hay chats guardados.'}
              </div>
            ) : (
              filteredChats.map((c) => {
                const isConfirm = confirmChatRoom === c.roomCode;
                return (
                  <div key={c.roomCode} className="fino-vadmin-row">
                    <div className="fino-vadmin-info">
                      <div className="fino-vadmin-name-row">
                        <span className="fino-vadmin-name">{c.title || c.roomCode}</span>
                        <span className="fino-admin-tag">{c.isGroup ? 'Grupo' : 'Sala'}</span>
                      </div>
                      <span className="fino-vadmin-sub">
                        {c.roomCode}
                        {c.lastText ? ` · ${c.lastText.slice(0, 42)}` : ''}
                      </span>
                    </div>
                    {isConfirm ? (
                      <div className="fino-admin-inline-btns">
                        <button
                          type="button"
                          className="fino-admin-act-btn"
                          onClick={() => setConfirmChatRoom(null)}
                        >
                          No
                        </button>
                        <button
                          type="button"
                          className="fino-admin-act-btn danger"
                          onClick={() => {
                            setConfirmChatRoom(null);
                            onDeleteChat(c.roomCode);
                          }}
                        >
                          Borrar
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        className="fino-admin-act-btn danger"
                        onClick={() => setConfirmChatRoom(c.roomCode)}
                      >
                        Eliminar
                      </button>
                    )}
                  </div>
                );
              })
            ))}

          {tab === 'community' &&
            (communityItems.length === 0 ? (
              <div className="fino-vadmin-empty">
                {q
                  ? 'No se encontraron aportes de la comunidad.'
                  : 'No hay paquetes de stickers, temas o fuentes creados por la comunidad.'}
              </div>
            ) : (
              communityItems.map((item) => {
                const isConfirm = confirmWorkshopId === item.id;
                return (
                  <div key={item.id} className="fino-vadmin-row">
                    <div className="fino-vadmin-info">
                      <div className="fino-vadmin-name-row">
                        <span className="fino-vadmin-name">{item.title}</span>
                        <span className="fino-admin-tag">{COMMUNITY_KIND_LABEL[item.kind]}</span>
                      </div>
                      <span className="fino-vadmin-sub">
                        Por {item.authorName || 'Usuario'}
                        {item.kind === 'sticker_pack' ? ` · ${item.stickers.length} stickers` : ''}
                      </span>
                    </div>
                    {isConfirm ? (
                      <div className="fino-admin-inline-btns">
                        <button
                          type="button"
                          className="fino-admin-act-btn"
                          onClick={() => setConfirmWorkshopId(null)}
                        >
                          No
                        </button>
                        <button
                          type="button"
                          className="fino-admin-act-btn danger"
                          onClick={() => {
                            setConfirmWorkshopId(null);
                            onDeleteWorkshopItem(item);
                          }}
                        >
                          Borrar
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        className="fino-admin-act-btn danger"
                        onClick={() => setConfirmWorkshopId(item.id)}
                      >
                        Eliminar
                      </button>
                    )}
                  </div>
                );
              })
            ))}

          {tab === 'statuses' &&
            (filteredStatuses.length === 0 ? (
              <div className="fino-vadmin-empty">
                {q ? 'No se encontraron estados.' : 'No hay estados activos en este momento.'}
              </div>
            ) : (
              filteredStatuses.map((st) => {
                const isConfirm = confirmStatusId === st.id;
                return (
                  <div key={st.id} className="fino-vadmin-row">
                    <div className="fino-vadmin-info">
                      <div className="fino-vadmin-name-row">
                        <span className="fino-vadmin-name">{st.authorName || 'Usuario'}</span>
                        <span className="fino-admin-tag">
                          {st.kind === 'image' ? 'Foto' : st.kind === 'video' ? 'Video' : 'Texto'}
                        </span>
                      </div>
                      <span className="fino-vadmin-sub">
                        {st.text ? st.text.slice(0, 52) : 'Estado multimedia'}
                      </span>
                    </div>
                    {isConfirm ? (
                      <div className="fino-admin-inline-btns">
                        <button
                          type="button"
                          className="fino-admin-act-btn"
                          onClick={() => setConfirmStatusId(null)}
                        >
                          No
                        </button>
                        <button
                          type="button"
                          className="fino-admin-act-btn danger"
                          onClick={() => {
                            setConfirmStatusId(null);
                            onDeleteStatus(st.id, st.authorId);
                          }}
                        >
                          Borrar
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        className="fino-admin-act-btn danger"
                        onClick={() => setConfirmStatusId(st.id)}
                      >
                        Borrar
                      </button>
                    )}
                  </div>
                );
              })
            ))}
        </div>
      </div>
    </div>
  );
};

export default VerifiedAdminPanelModal;
