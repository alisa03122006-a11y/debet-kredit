import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import { Server } from 'socket.io';
import { CLIENT_DIST, config } from './config';
import { openDatabase } from './db';
import { createApiRouter } from './routes';
import { seedCards } from './seed';
import { GameService } from './session';
import { attachSocketHandlers, playerRoom, sessionRoom } from './socket';

const db = openDatabase();
const cardCount = seedCards(db);

const app = express();
app.disable('x-powered-by');
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: true, credentials: true },
});

const game = new GameService(db, {
  toSession: (sessionId, event, payload) => io.to(sessionRoom(sessionId)).emit(event, payload),
  toPlayer: (playerId, event, payload) => io.to(playerRoom(playerId)).emit(event, payload),
});

app.use('/api', createApiRouter(game));
attachSocketHandlers(io, game);

// Продакшен: если клиент собран (npm run build), сервер отдаёт его сам
const indexHtml = path.join(CLIENT_DIST, 'index.html');
if (fs.existsSync(indexHtml)) {
  app.use(express.static(CLIENT_DIST, { index: false, maxAge: '1h' }));
  app.use((req: Request, res: Response, next: NextFunction) => {
    if (req.method !== 'GET' || req.path.startsWith('/api') || req.path.startsWith('/socket.io')) return next();
    res.sendFile(indexHtml);
  });
}

const resumed = game.resume();

server.listen(config.port, () => {
  console.log(`Сервер «ДЕБЕТ = КРЕДИТ» запущен: http://localhost:${config.port}`);
  console.log(`Карточек в базе: ${cardCount}. Восстановлено активных раундов: ${resumed}.`);
  if (fs.existsSync(indexHtml)) console.log(`Клиент из client/dist доступен на http://localhost:${config.port}`);
});

function shutdown() {
  game.shutdown();
  // io.close() закрывает и HTTP-сервер
  io.close(() => {
    try {
      db.close();
    } finally {
      process.exit(0);
    }
  });
  setTimeout(() => process.exit(0), 1000).unref();
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
