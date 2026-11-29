import type { Server, Socket } from 'socket.io';
import { GameError, type GameService } from './session';

type Ack = (response: { ok: boolean; error?: string; [k: string]: unknown }) => void;

interface SocketData {
  sessionId?: string;
  playerId?: string;
  code?: string;
}

export const sessionRoom = (sessionId: string) => `session:${sessionId}`;
export const playerRoom = (playerId: string) => `player:${playerId}`;

function safeAck(ack: unknown): Ack {
  return typeof ack === 'function' ? (ack as Ack) : () => {};
}

function errorText(err: unknown): string {
  if (err instanceof GameError) return err.message;
  console.error('[socket] ошибка:', err);
  return 'Внутренняя ошибка сервера';
}

/**
 * Клиент → сервер:
 *  - join:session {code, playerId}     — подписка на комнату (ack: {ok, state})
 *  - submit:entries {round, entries}   — сохранить проводки раунда (ack: {ok, saved})
 *  - round:done {round}                — «Завершить раунд досрочно»
 * Сервер → клиент: session:update, round:started, round:checking, round:results, game:finished.
 */
export function attachSocketHandlers(io: Server, game: GameService) {
  io.on('connection', (socket: Socket) => {
    const data = socket.data as SocketData;

    socket.on('join:session', (payload: { code?: string; playerId?: string }, ackRaw: unknown) => {
      const ack = safeAck(ackRaw);
      try {
        const code = String(payload?.code ?? '');
        const playerId = String(payload?.playerId ?? '');
        const sessionId = game.sessionIdByCode(code);
        // Повторный join с того же сокета — сначала отписываемся от прежней комнаты
        if (data.sessionId && data.playerId) {
          socket.leave(sessionRoom(data.sessionId));
          socket.leave(playerRoom(data.playerId));
          game.disconnect(data.sessionId, data.playerId);
        }
        const state = game.connect(code, playerId); // бросит ошибку, если игрок не из этой комнаты
        socket.join(sessionRoom(sessionId));
        socket.join(playerRoom(playerId));
        data.sessionId = sessionId;
        data.playerId = playerId;
        data.code = state.code;
        ack({ ok: true, state });
      } catch (err) {
        ack({ ok: false, error: errorText(err) });
      }
    });

    socket.on('submit:entries', (payload: { round?: number; entries?: unknown }, ackRaw: unknown) => {
      const ack = safeAck(ackRaw);
      try {
        if (!data.code || !data.playerId) throw new GameError(401, 'Сначала подключитесь к комнате');
        const result = game.saveEntries(data.code, data.playerId, payload?.round, payload?.entries);
        ack({ ok: true, ...result });
      } catch (err) {
        ack({ ok: false, error: errorText(err) });
      }
    });

    socket.on('round:done', (payload: { round?: number }, ackRaw: unknown) => {
      const ack = safeAck(ackRaw);
      try {
        if (!data.code || !data.playerId) throw new GameError(401, 'Сначала подключитесь к комнате');
        game.markDone(data.code, data.playerId, payload?.round);
        ack({ ok: true });
      } catch (err) {
        ack({ ok: false, error: errorText(err) });
      }
    });

    socket.on('disconnect', () => {
      if (data.sessionId && data.playerId) game.disconnect(data.sessionId, data.playerId);
    });
  });
}
