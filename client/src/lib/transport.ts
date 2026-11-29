import { api } from './api';
import { socket } from './socket';

export type GameApiClient = typeof api;

/** То, что стор использует от сокета. Реализуют socket.io-client и локальный движок одиночной игры. */
export interface SocketLike {
  readonly connected: boolean;
  connect(): unknown;
  disconnect(): unknown;
  on(event: string, fn: (...args: any[]) => void): unknown;
  off(event: string, fn: (...args: any[]) => void): unknown;
  emit(event: string, ...args: unknown[]): unknown;
}

export interface Transport {
  api: GameApiClient;
  socket: SocketLike;
  /** Забыть локальную игру (только для одиночного режима). */
  dispose?: () => void;
}

/** Сетевая игра: REST + Socket.IO. */
export const remoteTransport: Transport = { api, socket: socket as unknown as SocketLike };

let soloTransport: Promise<Transport> | null = null;

/**
 * Одиночная игра без сервера: весь движок работает в браузере.
 * Модуль грузится отдельно и только по требованию — в сетевой игре
 * эталонные ответы в браузер не попадают.
 */
export function loadSoloTransport(): Promise<Transport> {
  soloTransport ??= import('@/solo/engine').then((m) => m.soloTransport);
  return soloTransport;
}
