import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ROUND_DURATION_MS } from '@debet/shared';

// node:sqlite в Node 22 печатает ExperimentalWarning при загрузке.
// Это не ошибка — убираем только это предупреждение, остальные оставляем.
const originalEmitWarning = process.emitWarning.bind(process);
process.emitWarning = ((warning: string | Error, ...args: unknown[]) => {
  const text = typeof warning === 'string' ? warning : warning?.message;
  const type = typeof args[0] === 'string' ? args[0] : (args[0] as { type?: string } | undefined)?.type;
  const name = typeof warning === 'object' ? warning?.name : undefined;
  if ((type === 'ExperimentalWarning' || name === 'ExperimentalWarning') && /SQLite/i.test(text ?? '')) return;
  return (originalEmitWarning as (...a: unknown[]) => void)(warning, ...args);
}) as typeof process.emitWarning;

const here = path.dirname(fileURLToPath(import.meta.url));

export const SERVER_DIR = path.resolve(here, '..');
export const CLIENT_DIST = path.resolve(SERVER_DIR, '..', 'client', 'dist');

function intEnv(name: string, fallback: number): number {
  const raw = process.env[name];
  const n = raw ? Number(raw) : NaN;
  return Number.isFinite(n) && n >= 0 ? n : fallback;
}

export const config = {
  port: intEnv('PORT', 3001),
  dbPath: process.env.DB_PATH ?? path.join(SERVER_DIR, 'data', 'game.db'),
  /** Длительность раунда: 5 минут (можно уменьшить для тестов). */
  roundDurationMs: intEnv('ROUND_DURATION_MS', ROUND_DURATION_MS),
  /** Запас на сетевую задержку: последняя проводка, отправленная на 0:00, успеет дойти. */
  roundGraceMs: intEnv('ROUND_GRACE_MS', 1500),
  /** Пауза фазы «Проверяем…», чтобы игроки увидели переход. */
  checkingDelayMs: intEnv('CHECKING_DELAY_MS', 1200),
  /** Через сколько отключившийся хост передаёт роль другому игроку. */
  hostTransferMs: intEnv('HOST_TRANSFER_MS', 15000),
};
