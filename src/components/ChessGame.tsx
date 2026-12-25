import React, { useCallback, useEffect, useMemo, useState } from 'react';
import type { ProfileData } from '../types';
import { CLIENT_ID } from '../utils/media';

type Color = 'w' | 'b';
type PieceType = 'P' | 'N' | 'B' | 'R' | 'Q' | 'K';
type Piece = `${Color}${PieceType}`;

const PIECE_GLYPH: Record<Piece, string> = {
  wK: '♔', wQ: '♕', wR: '♖', wB: '♗', wN: '♘', wP: '♙',
  bK: '♚', bQ: '♛', bR: '♜', bB: '♝', bN: '♞', bP: '♟',
};

const PIECE_VALUE: Record<PieceType, number> = {
  P: 1, N: 3, B: 3.2, R: 5, Q: 9, K: 100,
};

function createInitialBoard(): (Piece | null)[] {
  const b: (Piece | null)[] = Array(64).fill(null);
  const back: PieceType[] = ['R', 'N', 'B', 'Q', 'K', 'B', 'N', 'R'];
  for (let c = 0; c < 8; c++) {
    b[c] = `b${back[c]}`;
    b[8 + c] = 'bP';
    b[48 + c] = 'wP';
    b[56 + c] = `w${back[c]}`;
  }
  return b;
}

const inBounds = (r: number, c: number) => r >= 0 && r < 8 && c >= 0 && c < 8;
const idxOf = (r: number, c: number) => r * 8 + c;
const rcOf = (idx: number) => [Math.floor(idx / 8), idx % 8] as const;

function getPseudoMoves(board: (Piece | null)[], from: number): number[] {
  const piece = board[from];
  if (!piece) return [];
  const color = piece[0] as Color;
  const type = piece[1] as PieceType;
  const [r, c] = rcOf(from);
  const moves: number[] = [];

  const pushIfValid = (nr: number, nc: number): boolean => {
    if (!inBounds(nr, nc)) return false;
    const target = board[idxOf(nr, nc)];
    if (!target) {
      moves.push(idxOf(nr, nc));
      return true;
    }
    if (target[0] !== color) moves.push(idxOf(nr, nc));
    return false;
  };

  if (type === 'P') {
    const dir = color === 'w' ? -1 : 1;
    const startRow = color === 'w' ? 6 : 1;
    if (inBounds(r + dir, c) && !board[idxOf(r + dir, c)]) {
      moves.push(idxOf(r + dir, c));
      if (r === startRow && !board[idxOf(r + dir * 2, c)]) {
        moves.push(idxOf(r + dir * 2, c));
      }
    }
    for (const dc of [-1, 1]) {
      const nr = r + dir;
      const nc = c + dc;
      if (inBounds(nr, nc)) {
        const target = board[idxOf(nr, nc)];
        if (target && target[0] !== color) moves.push(idxOf(nr, nc));
      }
    }
  } else if (type === 'N') {
    for (const [dr, dc] of [[-2,-1],[-2,1],[-1,-2],[-1,2],[1,-2],[1,2],[2,-1],[2,1]]) {
      pushIfValid(r + dr, c + dc);
    }
  } else if (type === 'B' || type === 'R' || type === 'Q') {
    const dirs: [number, number][] = [];
    if (type === 'B' || type === 'Q') dirs.push([-1,-1],[-1,1],[1,-1],[1,1]);
    if (type === 'R' || type === 'Q') dirs.push([-1,0],[1,0],[0,-1],[0,1]);
    for (const [dr, dc] of dirs) {
      let nr = r + dr;
      let nc = c + dc;
      while (pushIfValid(nr, nc)) {
        nr += dr;
        nc += dc;
      }
    }
  } else if (type === 'K') {
    for (const dr of [-1, 0, 1]) {
      for (const dc of [-1, 0, 1]) {
        if (dr === 0 && dc === 0) continue;
        pushIfValid(r + dr, c + dc);
      }
    }
  }
  return moves;
}

function isKingInCheck(board: (Piece | null)[], color: Color): boolean {
  const kingPiece: Piece = `${color}K`;
  const kIdx = board.indexOf(kingPiece);
  if (kIdx === -1) return false;
  const opp: Color = color === 'w' ? 'b' : 'w';
  for (let i = 0; i < 64; i++) {
    const p = board[i];
    if (p && p[0] === opp) {
      if (getPseudoMoves(board, i).includes(kIdx)) return true;
    }
  }
  return false;
}

function applyMoveToBoard(board: (Piece | null)[], from: number, to: number): (Piece | null)[] {
  const next = board.slice();
  let piece = next[from];
  if (!piece) return next;
  const [tr] = rcOf(to);
  if (piece === 'wP' && tr === 0) piece = 'wQ';
  if (piece === 'bP' && tr === 7) piece = 'bQ';
  next[to] = piece;
  next[from] = null;
  return next;
}

function getLegalMoves(board: (Piece | null)[], from: number): number[] {
  const piece = board[from];
  if (!piece) return [];
  const color = piece[0] as Color;
  return getPseudoMoves(board, from).filter((to) => {
    const next = applyMoveToBoard(board, from, to);
    return !isKingInCheck(next, color);
  });
}

function getAllLegalMoves(board: (Piece | null)[], color: Color): { from: number; to: number }[] {
  const res: { from: number; to: number }[] = [];
  for (let i = 0; i < 64; i++) {
    const p = board[i];
    if (p && p[0] === color) {
      for (const to of getLegalMoves(board, i)) {
        res.push({ from: i, to });
      }
    }
  }
  return res;
}

export interface ChessSyncEvent {
  type: 'move' | 'reset';
  from?: number;
  to?: number;
  senderId?: string;
}

interface ChessGameProps {
  myName: string;
  roomPeers: ProfileData[];
  incomingEvent: { payload: ChessSyncEvent; seq: number } | null;
  onSendSync: (payload: ChessSyncEvent) => void;
}

export const ChessGame: React.FC<ChessGameProps> = ({
  roomPeers,
  incomingEvent,
  onSendSync,
}) => {
  const [mode, setMode] = useState<'bot' | 'local' | 'online'>(() =>
    roomPeers.length > 0 ? 'online' : 'bot'
  );
  const [board, setBoard] = useState<(Piece | null)[]>(createInitialBoard);
  const [turn, setTurn] = useState<Color>('w');
  const [selected, setSelected] = useState<number | null>(null);
  const [lastMove, setLastMove] = useState<{ from: number; to: number } | null>(null);
  const [captured, setCaptured] = useState<{ w: Piece[]; b: Piece[] }>({ w: [], b: [] });

  // Assign white to lowest clientId in online mode
  const myOnlineColor: Color = useMemo(() => {
    if (!roomPeers.length) return 'w';
    const ids = [CLIENT_ID, ...roomPeers.map((p) => p.clientId || p.id || '')]
      .filter(Boolean)
      .sort();
    return ids[0] === CLIENT_ID ? 'w' : 'b';
  }, [roomPeers]);

  const legalMovesForSelected = useMemo(
    () => (selected !== null ? getLegalMoves(board, selected) : []),
    [board, selected]
  );

  const inCheckColor: Color | null = useMemo(() => {
    if (isKingInCheck(board, turn)) return turn;
    return null;
  }, [board, turn]);

  const gameOutcome = useMemo(() => {
    const all = getAllLegalMoves(board, turn);
    if (all.length > 0) return null;
    if (isKingInCheck(board, turn)) {
      return turn === 'w' ? '¡Jaque Mate! Ganan Negras' : '¡Jaque Mate! Ganan Blancas';
    }
    return 'Tablas (Ahogado)';
  }, [board, turn]);

  const executeMove = useCallback((from: number, to: number, broadcast: boolean) => {
    setBoard((prev) => {
      const target = prev[to];
      const moving = prev[from];
      if (!moving) return prev;
      if (target) {
        const capColor: Color = target[0] === 'w' ? 'b' : 'w';
        setCaptured((c) => ({ ...c, [capColor]: [...c[capColor], target] }));
      }
      return applyMoveToBoard(prev, from, to);
    });
    setLastMove({ from, to });
    setSelected(null);
    setTurn((t) => (t === 'w' ? 'b' : 'w'));
    if (broadcast) {
      onSendSync({ type: 'move', from, to, senderId: CLIENT_ID });
    }
  }, [onSendSync]);

  const resetGame = useCallback((broadcast: boolean) => {
    setBoard(createInitialBoard());
    setTurn('w');
    setSelected(null);
    setLastMove(null);
    setCaptured({ w: [], b: [] });
    if (broadcast) {
      onSendSync({ type: 'reset', senderId: CLIENT_ID });
    }
  }, [onSendSync]);

  // Handle remote sync moves
  useEffect(() => {
    if (!incomingEvent || incomingEvent.seq === 0) return;
    const ev = incomingEvent.payload;
    if (ev.senderId === CLIENT_ID) return;
    if (ev.type === 'reset') {
      resetGame(false);
    } else if (ev.type === 'move' && typeof ev.from === 'number' && typeof ev.to === 'number') {
      executeMove(ev.from, ev.to, false);
    }
  }, [incomingEvent, executeMove, resetGame]);

  // Simple smart Bot (plays Black in 'bot' mode)
  useEffect(() => {
    if (mode !== 'bot' || turn !== 'b' || gameOutcome) return;
    const timer = window.setTimeout(() => {
      const moves = getAllLegalMoves(board, 'b');
      if (!moves.length) return;
      let bestScore = -999;
      let bestList: { from: number; to: number }[] = [];
      for (const mv of moves) {
        let score = Math.random() * 0.4;
        const cap = board[mv.to];
        if (cap) score += PIECE_VALUE[cap[1] as PieceType] * 2;
        const [tr, tc] = rcOf(mv.to);
        // Encourage center control
        score += (3.5 - Math.abs(tr - 3.5)) * 0.15 + (3.5 - Math.abs(tc - 3.5)) * 0.15;
        const next = applyMoveToBoard(board, mv.from, mv.to);
        if (isKingInCheck(next, 'w')) score += 1.2;
        if (score > bestScore) {
          bestScore = score;
          bestList = [mv];
        } else if (Math.abs(score - bestScore) < 0.15) {
          bestList.push(mv);
        }
      }
      const chosen = bestList[Math.floor(Math.random() * bestList.length)] || moves[0];
      executeMove(chosen.from, chosen.to, false);
    }, 420);
    return () => window.clearTimeout(timer);
  }, [mode, turn, board, gameOutcome, executeMove]);

  const handleSquareClick = (idx: number) => {
    if (gameOutcome) return;
    if (mode === 'bot' && turn !== 'w') return;
    if (mode === 'online' && turn !== myOnlineColor) return;

    const p = board[idx];
    if (selected !== null && legalMovesForSelected.includes(idx)) {
      executeMove(selected, idx, mode === 'online');
      return;
    }
    if (p && p[0] === turn) {
      setSelected(idx);
    } else {
      setSelected(null);
    }
  };

  const displayIndices = useMemo(() => {
    const arr = Array.from({ length: 64 }, (_, i) => i);
    // Flip board when playing Black online
    if (mode === 'online' && myOnlineColor === 'b') arr.reverse();
    return arr;
  }, [mode, myOnlineColor]);

  const statusText = gameOutcome
    ? gameOutcome
    : inCheckColor
      ? `¡Jaque! Turno de ${turn === 'w' ? 'Blancas' : 'Negras'}`
      : mode === 'online'
        ? turn === myOnlineColor
          ? `Tu turno (${myOnlineColor === 'w' ? 'Blancas' : 'Negras'})`
          : `Turno del rival (${turn === 'w' ? 'Blancas' : 'Negras'})`
        : mode === 'bot'
          ? turn === 'w'
            ? 'Tu turno (Blancas)'
            : 'Bot pensando…'
          : `Turno de ${turn === 'w' ? 'Blancas' : 'Negras'}`;

  return (
    <div className="boardgame-stage">
      <div className="wordle-toolbar">
        <div className="wordle-mode-chips">
          <button
            type="button"
            className={`mini-chip${mode === 'bot' ? ' active' : ''}`}
            onClick={() => { setMode('bot'); resetGame(false); }}
          >
            vs Bot
          </button>
          <button
            type="button"
            className={`mini-chip${mode === 'local' ? ' active' : ''}`}
            onClick={() => { setMode('local'); resetGame(false); }}
          >
            Local 2J
          </button>
          <button
            type="button"
            className={`mini-chip${mode === 'online' ? ' active' : ''}`}
            onClick={() => { setMode('online'); resetGame(true); }}
          >
            Online ({myOnlineColor === 'w' ? '♙' : '♟'})
          </button>
        </div>
        <button type="button" className="mini-chip" onClick={() => resetGame(mode === 'online')}>
          ↻ Reiniciar
        </button>
      </div>

      <div className={`boardgame-status${inCheckColor ? ' check' : gameOutcome ? ' win' : ''}`}>
        {statusText}
      </div>

      <div className="chess-captured-row" aria-label="Piezas capturadas">
        <span>{captured.b.map((p, i) => <span key={i}>{PIECE_GLYPH[p]}</span>)}</span>
      </div>

      <div className="chess-board" role="grid" aria-label="Tablero de Ajedrez">
        {displayIndices.map((idx) => {
          const [r, c] = rcOf(idx);
          const isDark = (r + c) % 2 === 1;
          const piece = board[idx];
          const isSel = selected === idx;
          const isLegal = legalMovesForSelected.includes(idx);
          const isLast = lastMove && (lastMove.from === idx || lastMove.to === idx);
          const isKingCheck = inCheckColor && piece === `${inCheckColor}K`;
          return (
            <button
              key={idx}
              type="button"
              className={`chess-sq ${isDark ? 'dark' : 'light'}${isSel ? ' sel' : ''}${isLast ? ' last' : ''}${isKingCheck ? ' king-check' : ''}`}
              onClick={() => handleSquareClick(idx)}
              aria-label={`Casilla ${String.fromCharCode(97 + c)}${8 - r}`}
            >
              {isLegal && <span className={`chess-dot${piece ? ' capture' : ''}`} />}
              {piece && (
                <span className={`chess-piece ${piece[0] === 'w' ? 'white' : 'black'}`}>
                  {PIECE_GLYPH[piece]}
                </span>
              )}
            </button>
          );
        })}
      </div>

      <div className="chess-captured-row" aria-label="Piezas capturadas por blancas">
        <span>{captured.w.map((p, i) => <span key={i}>{PIECE_GLYPH[p]}</span>)}</span>
      </div>
    </div>
  );
};
