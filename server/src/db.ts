import fs from 'node:fs';
import path from 'node:path';
import type { DatabaseSync as DatabaseSyncType } from 'node:sqlite';
import { config } from './config';

// Импорт после config.ts, чтобы фильтр предупреждений уже был установлен.
const { DatabaseSync } = await import('node:sqlite');

export type DB = DatabaseSyncType;

const SCHEMA = `
CREATE TABLE IF NOT EXISTS cards (
  id              TEXT PRIMARY KEY,
  level           INTEGER NOT NULL,
  kind            TEXT NOT NULL DEFAULT 'normal' CHECK (kind IN ('normal', 'trap')),
  text            TEXT NOT NULL,
  given_entries   TEXT NOT NULL DEFAULT '[]',
  correct_entries TEXT NOT NULL,
  alternatives    TEXT NOT NULL DEFAULT '[]',
  explanation     TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS idx_cards_level ON cards(level);

CREATE TABLE IF NOT EXISTS sessions (
  id                TEXT PRIMARY KEY,
  code              TEXT NOT NULL UNIQUE,
  host_player_id    TEXT,
  phase             TEXT NOT NULL DEFAULT 'lobby'
                    CHECK (phase IN ('lobby', 'playing', 'checking', 'results', 'finished')),
  current_round     INTEGER NOT NULL DEFAULT 0,
  round_cards       TEXT NOT NULL DEFAULT '[]',
  round_started_at  INTEGER,
  round_duration_ms INTEGER NOT NULL,
  created_at        INTEGER NOT NULL,
  updated_at        INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS session_rounds (
  session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  round      INTEGER NOT NULL,
  card_ids   TEXT NOT NULL,
  started_at INTEGER NOT NULL,
  PRIMARY KEY (session_id, round)
);

CREATE TABLE IF NOT EXISTS players (
  id         TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  name       TEXT NOT NULL,
  color      TEXT NOT NULL,
  joined_at  INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_players_session ON players(session_id);

CREATE TABLE IF NOT EXISTS entries (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  player_id  TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  round      INTEGER NOT NULL,
  card_id    TEXT NOT NULL,
  debit      TEXT NOT NULL,
  credit     TEXT NOT NULL,
  amount     REAL NOT NULL CHECK (amount > 0),
  is_fix     INTEGER NOT NULL DEFAULT 0,
  position   INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_entries_player_round ON entries(session_id, player_id, round);

CREATE TABLE IF NOT EXISTS round_results (
  session_id   TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  round        INTEGER NOT NULL,
  player_id    TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  tokens       INTEGER NOT NULL,
  profit       REAL NOT NULL,
  balance_ok   INTEGER NOT NULL,
  card_details TEXT NOT NULL,
  PRIMARY KEY (session_id, round, player_id)
);
`;

export function openDatabase(file = config.dbPath): DB {
  if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec('PRAGMA foreign_keys = ON;');
  if (file !== ':memory:') db.exec('PRAGMA journal_mode = WAL;');
  db.exec(SCHEMA);
  return db;
}

/** Выполнить функцию в транзакции. */
export function transaction<T>(db: DB, fn: () => T): T {
  db.exec('BEGIN');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}
