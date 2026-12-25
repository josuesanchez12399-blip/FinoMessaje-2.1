import React, { useCallback, useEffect, useMemo, useState } from 'react';
import type { ProfileData } from '../types';
import { CLIENT_ID } from '../utils/media';

type LudoColor = 0 | 1 | 2 | 3; // 0: Rojo, 1: Verde, 2: Amarillo, 3: Azul

const COLOR_META: { name: string; hex: string; soft: string; startOffset: number }[] = [
  { name: 'Rojo', hex: '#ef4444', soft: 'rgba(239,68,68,0.22)', startOffset: 0 },
  { name: 'Verde', hex: '#22c55e', soft: 'rgba(34,197,94,0.22)', startOffset: 13 },
  { name: 'Amarillo', hex: '#eab308', soft: 'rgba(234,179,8,0.22)', startOffset: 26 },
  { name: 'Azul', hex: '#3b82f6', soft: 'rgba(59,130,246,0.22)', startOffset: 39 },
];

// 52-square shared circular track mapped to (row, col) on 15x15 grid
const TRACK_COORDS: [number, number][] = [
  // Red start (0) heading right -> top -> right -> down -> left -> up
  [6, 1], [6, 2], [6, 3], [6, 4], [6, 5],
  [5, 6], [4, 6], [3, 6], [2, 6], [1, 6], [0, 6],
  [0, 7],
  [0, 8], [1, 8], [2, 8], [3, 8], [4, 8], [5, 8],
  [6, 9], [6, 10], [6, 11], [6, 12], [6, 13], [6, 14],
  [7, 14],
  [8, 14], [8, 13], [8, 12], [8, 11], [8, 10], [8, 9],
  [9, 8], [10, 8], [11, 8], [12, 8], [13, 8], [14, 8],
  [14, 7],
  [14, 6], [13, 6], [12, 6], [11, 6], [10, 6], [9, 6],
  [8, 5], [8, 4], [8, 3], [8, 2], [8, 1], [8, 0],
  [7, 0], [6, 0],
];

const HOME_LANES: [number, number][][] = [
  // Red (0)
  [[7, 1], [7, 2], [7, 3], [7, 4], [7, 5]],
  // Green (1)
  [[1, 7], [2, 7], [3, 7], [4, 7], [5, 7]],
  // Yellow (2)
  [[7, 13], [7, 12], [7, 11], [7, 10], [7, 9]],
  // Blue (3)
  [[13, 7], [12, 7], [11, 7], [10, 7], [9, 7]],
];

const YARD_COORDS: [number, number][][] = [
  [[2, 2], [2, 4], [4, 2], [4, 4]],        // Red TL
  [[2, 10], [2, 12], [4, 10], [4, 12]],    // Green TR
  [[10, 10], [10, 12], [12, 10], [12, 12]],// Yellow BR
  [[10, 2], [10, 4], [12, 2], [12, 4]],    // Blue BL
];

const SAFE_TRACK_INDICES = new Set([0, 8, 13, 21, 26, 34, 39, 47]);
const DIE_FACES = ['', '⚀', '⚁', '⚂', '⚃', '⚄', '⚅'];

// Token position encoding: -1 = yard, 0..50 = steps along personal path, 51..55 = home lane, 56 = finished
function tokenToCoord(color: LudoColor, pos: number, tokenIdx: number): [number, number] {
  if (pos === -1) return YARD_COORDS[color][tokenIdx];
  if (pos >= 56) return [7, 7];
  if (pos >= 51) return HOME_LANES[color][pos - 51];
  const trackIdx = (COLOR_META[color].startOffset + pos) % 52;
  return TRACK_COORDS[trackIdx];
}

function tokenToGlobalTrack(color: LudoColor, pos: number): number | null {
  if (pos < 0 || pos >= 51) return null;
  return (COLOR_META[color].startOffset + pos) % 52;
}

export interface LudoSyncEvent {
  type: 'state' | 'reset';
  tokens?: number[][];
  turn?: LudoColor;
  dice?: number | null;
  rolled?: boolean;
  winner?: LudoColor | null;
  senderId?: string;
}

interface LudoGameProps {
  myName: string;
  roomPeers: ProfileData[];
  incomingEvent: { payload: LudoSyncEvent; seq: number } | null;
  onSendSync: (payload: LudoSyncEvent) => void;
}

const initTokens = (): number[][] => [
  [-1, -1, -1, -1],
  [-1, -1, -1, -1],
  [-1, -1, -1, -1],
  [-1, -1, -1, -1],
];

export const LudoGame: React.FC<LudoGameProps> = ({
  roomPeers,
  incomingEvent,
  onSendSync,
}) => {
  const [playerCount, setPlayerCount] = useState<number>(() =>
    Math.min(4, Math.max(2, roomPeers.length + 1))
  );
  const [useBots, setUseBots] = useState<boolean>(true);
  const [tokens, setTokens] = useState<number[][]>(initTokens);
  const [turn, setTurn] = useState<LudoColor>(0);
  const [dice, setDice] = useState<number | null>(null);
  const [rolled, setRolled] = useState<boolean>(false);
  const [winner, setWinner] = useState<LudoColor | null>(null);
  const [rolling, setRolling] = useState<boolean>(false);

  const canMoveToken = useCallback((color: LudoColor, tokenIdx: number, d: number | null): boolean => {
    if (d === null) return false;
    const pos = tokens[color][tokenIdx];
    if (pos === -1) return d === 6;
    if (pos === 56) return false;
    return pos + d <= 56;
  }, [tokens]);

  const movableIndices = useMemo(() => {
    if (!rolled || dice === null || winner !== null) return [];
    return [0, 1, 2, 3].filter((ti) => canMoveToken(turn, ti, dice));
  }, [rolled, dice, turn, winner, canMoveToken]);

  const nextActiveColor = useCallback((cur: LudoColor): LudoColor => {
    return ((cur + 1) % playerCount) as LudoColor;
  }, [playerCount]);

  const broadcastState = useCallback((
    nextTokens: number[][],
    nextTurn: LudoColor,
    nextDice: number | null,
    nextRolled: boolean,
    nextWinner: LudoColor | null
  ) => {
    onSendSync({
      type: 'state',
      tokens: nextTokens,
      turn: nextTurn,
      dice: nextDice,
      rolled: nextRolled,
      winner: nextWinner,
      senderId: CLIENT_ID,
    });
  }, [onSendSync]);

  const resetGame = useCallback((broadcast: boolean) => {
    const fresh = initTokens();
    setTokens(fresh);
    setTurn(0);
    setDice(null);
    setRolled(false);
    setWinner(null);
    if (broadcast) {
      onSendSync({ type: 'reset', senderId: CLIENT_ID });
    }
  }, [onSendSync]);

  const performMove = useCallback((color: LudoColor, tokenIdx: number, d: number) => {
    const nextTokens = tokens.map((arr) => arr.slice());
    const curPos = nextTokens[color][tokenIdx];
    const newPos = curPos === -1 ? 0 : curPos + d;
    nextTokens[color][tokenIdx] = newPos;

    // Check capture on shared track (non-safe square)
    let capturedAny = false;
    const gIdx = tokenToGlobalTrack(color, newPos);
    if (gIdx !== null && !SAFE_TRACK_INDICES.has(gIdx)) {
      for (let oc = 0; oc < playerCount; oc++) {
        if (oc === color) continue;
        for (let ot = 0; ot < 4; ot++) {
          const og = tokenToGlobalTrack(oc as LudoColor, nextTokens[oc][ot]);
          if (og === gIdx) {
            nextTokens[oc][ot] = -1;
            capturedAny = true;
          }
        }
      }
    }

    const won = nextTokens[color].every((p) => p === 56) ? color : null;
    const extraTurn = d === 6 || capturedAny || newPos === 56;
    const nextTurn = won !== null ? color : extraTurn ? color : nextActiveColor(color);

    setTokens(nextTokens);
    setWinner(won);
    setTurn(nextTurn);
    setRolled(false);
    broadcastState(nextTokens, nextTurn, d, false, won);
  }, [tokens, playerCount, nextActiveColor, broadcastState]);

  const rollDice = useCallback(() => {
    if (rolled || rolling || winner !== null) return;
    setRolling(true);
    window.setTimeout(() => {
      const val = Math.floor(Math.random() * 6) + 1;
      setRolling(false);
      setDice(val);
      const anyCanMove = [0, 1, 2, 3].some((ti) => {
        const pos = tokens[turn][ti];
        if (pos === -1) return val === 6;
        if (pos === 56) return false;
        return pos + val <= 56;
      });
      if (!anyCanMove) {
        const nt = nextActiveColor(turn);
        setTurn(nt);
        setRolled(false);
        broadcastState(tokens, nt, val, false, null);
      } else {
        setRolled(true);
        broadcastState(tokens, turn, val, true, null);
      }
    }, 280);
  }, [rolled, rolling, winner, tokens, turn, nextActiveColor, broadcastState]);

  // Remote sync
  useEffect(() => {
    if (!incomingEvent || incomingEvent.seq === 0) return;
    const ev = incomingEvent.payload;
    if (ev.senderId === CLIENT_ID) return;
    if (ev.type === 'reset') {
      resetGame(false);
    } else if (ev.type === 'state' && ev.tokens) {
      setTokens(ev.tokens);
      if (typeof ev.turn === 'number') setTurn(ev.turn as LudoColor);
      if (ev.dice !== undefined) setDice(ev.dice);
      if (typeof ev.rolled === 'boolean') setRolled(ev.rolled);
      if (ev.winner !== undefined) setWinner(ev.winner as LudoColor | null);
    }
  }, [incomingEvent, resetGame]);

  // Bot automation for players >= 1 when useBots is enabled and no roomPeers
  const isBotTurn = useBots && roomPeers.length === 0 && turn !== 0 && winner === null;
  useEffect(() => {
    if (!isBotTurn) return;
    const t = window.setTimeout(() => {
      if (!rolled && !rolling) {
        rollDice();
      } else if (rolled && dice !== null && movableIndices.length > 0) {
        // Pick best move: exit yard > capture > furthest along
        const choice = movableIndices.reduce((best, ti) => {
          const pos = tokens[turn][ti];
          const bPos = tokens[turn][best];
          if (pos === -1 && dice === 6) return ti;
          return pos > bPos ? ti : best;
        }, movableIndices[0]);
        performMove(turn, choice, dice);
      }
    }, 520);
    return () => window.clearTimeout(t);
  }, [isBotTurn, rolled, rolling, dice, movableIndices, tokens, turn, rollDice, performMove]);

  // Map board cells to tokens
  const tokensAtCell = useMemo(() => {
    const map = new Map<string, { color: LudoColor; idx: number; movable: boolean }[]>();
    for (let c = 0; c < playerCount; c++) {
      const col = c as LudoColor;
      for (let ti = 0; ti < 4; ti++) {
        const [r, k] = tokenToCoord(col, tokens[col][ti], ti);
        const key = `${r}_${k}`;
        const list = map.get(key) || [];
        list.push({
          color: col,
          idx: ti,
          movable: col === turn && movableIndices.includes(ti),
        });
        map.set(key, list);
      }
    }
    return map;
  }, [tokens, playerCount, turn, movableIndices]);

  const trackLookup = useMemo(() => {
    const m = new Map<string, number>();
    TRACK_COORDS.forEach(([r, c], i) => m.set(`${r}_${c}`, i));
    return m;
  }, []);

  const homeLookup = useMemo(() => {
    const m = new Map<string, LudoColor>();
    HOME_LANES.forEach((lane, ci) => lane.forEach(([r, c]) => m.set(`${r}_${c}`, ci as LudoColor)));
    return m;
  }, []);

  return (
    <div className="boardgame-stage">
      <div className="wordle-toolbar">
        <div className="wordle-mode-chips">
          {[2, 3, 4].map((n) => (
            <button
              key={n}
              type="button"
              className={`mini-chip${playerCount === n ? ' active' : ''}`}
              onClick={() => { setPlayerCount(n); resetGame(true); }}
            >
              {n}J
            </button>
          ))}
          <button
            type="button"
            className={`mini-chip${useBots ? ' active' : ''}`}
            onClick={() => setUseBots((b) => !b)}
          >
            {useBots ? 'Bots ON' : 'Bots OFF'}
          </button>
        </div>
        <button type="button" className="mini-chip" onClick={() => resetGame(true)}>
          ↻ Reiniciar
        </button>
      </div>

      <div
        className="boardgame-status"
        style={{ borderColor: COLOR_META[winner ?? turn].hex, color: '#fff' }}
      >
        {winner !== null
          ? `🏆 ¡Ganó ${COLOR_META[winner].name}!`
          : `Turno: ${COLOR_META[turn].name}${isBotTurn ? ' (Bot)' : ''} · ${rolled ? 'Elige una ficha' : 'Tira el dado'}`}
      </div>

      <div className="ludo-board" role="grid" aria-label="Tablero de Ludo">
        {Array.from({ length: 225 }).map((_, cellIdx) => {
          const r = Math.floor(cellIdx / 15);
          const c = cellIdx % 15;
          const key = `${r}_${c}`;
          const tIdx = trackLookup.get(key);
          const hCol = homeLookup.get(key);
          const cellTokens = tokensAtCell.get(key) || [];

          let bg = 'rgba(255,255,255,0.03)';
          if (r < 6 && c < 6) bg = COLOR_META[0].soft;
          else if (r < 6 && c > 8) bg = COLOR_META[1].soft;
          else if (r > 8 && c > 8) bg = COLOR_META[2].soft;
          else if (r > 8 && c < 6) bg = COLOR_META[3].soft;
          else if (r >= 6 && r <= 8 && c >= 6 && c <= 8) bg = 'linear-gradient(135deg, #ef4444, #22c55e, #eab308, #3b82f6)';
          else if (hCol !== undefined) bg = COLOR_META[hCol].soft;
          else if (tIdx !== undefined) {
            if (tIdx === 0) bg = COLOR_META[0].soft;
            else if (tIdx === 13) bg = COLOR_META[1].soft;
            else if (tIdx === 26) bg = COLOR_META[2].soft;
            else if (tIdx === 39) bg = COLOR_META[3].soft;
            else bg = 'rgba(255,255,255,0.09)';
          }

          const isSafe = tIdx !== undefined && SAFE_TRACK_INDICES.has(tIdx);
          const playableToken = cellTokens.find((tk) => tk.movable);

          return (
            <div
              key={key}
              className={`ludo-cell${tIdx !== undefined || hCol !== undefined ? ' path' : ''}`}
              style={{ background: bg }}
              onClick={() => {
                if (playableToken && dice !== null && !isBotTurn) {
                  performMove(playableToken.color, playableToken.idx, dice);
                }
              }}
            >
              {isSafe && cellTokens.length === 0 && <span className="ludo-star">★</span>}
              {cellTokens.length > 0 && (
                <div className={`ludo-tokens-stack count-${Math.min(cellTokens.length, 4)}`}>
                  {cellTokens.map((tk) => (
                    <span
                      key={`${tk.color}_${tk.idx}`}
                      className={`ludo-token${tk.movable ? ' movable' : ''}`}
                      style={{ background: COLOR_META[tk.color].hex }}
                    />
                  ))}
                </div>
              )}
            </div>
          );
        })}
      </div>

      <div className="ludo-controls">
        <button
          type="button"
          className={`ludo-dice-btn${rolling ? ' rolling' : ''}`}
          disabled={rolled || rolling || winner !== null || isBotTurn}
          style={{ borderColor: COLOR_META[turn].hex }}
          onClick={rollDice}
        >
          <span className="ludo-die-glyph">{dice ? DIE_FACES[dice] : '🎲'}</span>
          <span>{rolled ? `Sacaste ${dice}` : rolling ? 'Tirando…' : 'Tirar dado'}</span>
        </button>

        <div className="ludo-legend">
          {COLOR_META.slice(0, playerCount).map((cm, ci) => {
            const doneCount = tokens[ci].filter((p) => p === 56).length;
            return (
              <span
                key={cm.name}
                className={`ludo-leg-pill${turn === ci ? ' active' : ''}`}
                style={{ borderColor: cm.hex }}
              >
                <i style={{ background: cm.hex }} />
                {cm.name}: {doneCount}/4
              </span>
            );
          })}
        </div>
      </div>
    </div>
  );
};
