import express, { type NextFunction, type Request, type Response } from 'express';
import { GameError, type GameService } from './session';

type Handler = (req: Request, res: Response) => unknown;

/** Оборачивает обработчик: GameError → JSON с нужным статусом. */
const wrap =
  (fn: Handler) =>
  (req: Request, res: Response, next: NextFunction): void => {
    try {
      const result = fn(req, res);
      if (result !== undefined && !res.headersSent) res.json(result);
    } catch (err) {
      next(err);
    }
  };

const param = (req: Request, name: string) => String((req.params as Record<string, string>)[name] ?? '');
const query = (req: Request, name: string) => {
  const v = (req.query as Record<string, unknown>)[name];
  return typeof v === 'string' ? v : undefined;
};
const body = (req: Request) => (req.body ?? {}) as Record<string, unknown>;

export function createApiRouter(game: GameService) {
  const router = express.Router();
  router.use(express.json({ limit: '200kb' }));

  router.get('/health', (_req: Request, res: Response) => {
    res.json({ ok: true });
  });

  // Создать сессию → {sessionId, code, playerId}
  router.post(
    '/sessions',
    wrap((req, res) => {
      const created = game.createSession(body(req).playerName);
      res.status(201).json(created);
    }),
  );

  // Присоединиться → {sessionId, playerId}
  router.post(
    '/sessions/:code/join',
    wrap((req) => game.joinSession(param(req, 'code'), body(req).playerName)),
  );

  // Выйти из лобби
  router.post(
    '/sessions/:code/leave',
    wrap((req) => game.leaveSession(param(req, 'code'), body(req).playerId)),
  );

  // Состояние сессии (с ?playerId= — плюс личные данные игрока)
  router.get(
    '/sessions/:code',
    wrap((req) => game.getState(param(req, 'code'), query(req, 'playerId'))),
  );

  // Хост запускает игру: lobby → playing
  router.post(
    '/sessions/:code/start',
    wrap((req) => game.startGame(param(req, 'code'), body(req).playerId)),
  );

  // Сохранить проводки игрока за раунд (полная замена набора)
  router.post(
    '/sessions/:code/entries',
    wrap((req) => {
      const b = body(req);
      return { ok: true, ...game.saveEntries(param(req, 'code'), b.playerId, b.round, b.entries) };
    }),
  );

  // «Завершить раунд досрочно»
  router.post(
    '/sessions/:code/done',
    wrap((req) => {
      const b = body(req);
      return game.markDone(param(req, 'code'), b.playerId, b.round);
    }),
  );

  // Хост запускает следующий раунд (только из фазы results)
  router.post(
    '/sessions/:code/next-round',
    wrap((req) => game.nextRound(param(req, 'code'), body(req).playerId)),
  );

  // Результаты раунда
  router.get(
    '/sessions/:code/results/:round',
    wrap((req) => game.getRoundResults(param(req, 'code'), param(req, 'round'), query(req, 'playerId'))),
  );

  router.use((_req: Request, res: Response) => {
    res.status(404).json({ error: 'Не найдено' });
  });

  // Обработчик ошибок API
  router.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof GameError) {
      res.status(err.status).json({ error: err.message });
      return;
    }
    if (err && typeof err === 'object' && 'type' in err && (err as { type: string }).type === 'entity.parse.failed') {
      res.status(400).json({ error: 'Некорректный JSON' });
      return;
    }
    console.error('[api] ошибка:', err);
    res.status(500).json({ error: 'Внутренняя ошибка сервера' });
  });

  return router;
}
