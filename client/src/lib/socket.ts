import { io, type Socket } from 'socket.io-client';
import type { SocketLike } from './transport';

/**
 * Один сокет на вкладку. Адрес — тот же origin: в разработке Vite проксирует
 * /socket.io на сервер (порт 3001), в продакшене сервер отдаёт и клиент, и сокеты.
 */
export const socket: Socket = io({ autoConnect: false, reconnection: true });

interface AckResponse {
  ok: boolean;
  error?: string;
  [key: string]: unknown;
}

/** emit с подтверждением и таймаутом. */
export function emitWithAck<T extends AckResponse>(
  sock: SocketLike,
  event: string,
  payload: unknown,
  timeoutMs = 8000,
): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Сервер не ответил вовремя')), timeoutMs);
    sock.emit(event, payload, (res: T) => {
      clearTimeout(timer);
      if (res?.ok) resolve(res);
      else reject(new Error(res?.error ?? 'Ошибка сервера'));
    });
  });
}
