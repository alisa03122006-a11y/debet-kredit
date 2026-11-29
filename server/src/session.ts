import crypto from 'node:crypto';
import {
  CARDS_PER_ROUND,
  MAX_PLAYERS,
  MAX_TOKENS_PER_ROUND,
  MIN_PLAYERS,
  OPENING_ENTRIES,
  TOKENS,
  TOTAL_ROUNDS,
  getBalanceStatusForEntries,
  isKnownAccount,
  levelForRound,
  levelName,
  type Card,
  type CardResult,
  type EntryLine,
  type FinalStanding,
  type Phase,
  type PlayerEntry,
  type PlayerPublic,
  type PlayerRoundResult,
  type PublicCard,
  type RoundResultsPayload,
  type RoundStartedPayload,
  type SessionState,
  type SessionUpdatePayload,
} from '@debet/shared';
import { config as defaultConfig } from './config';
import { transaction, type DB } from './db';
import { validateCard } from '@debet/shared/validator';

export class GameError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

export interface Emitter {
  toSession(sessionId: string, event: string, payload: unknown): void;
  toPlayer(playerId: string, event: string, payload: unknown): void;
}

type GameConfig = Pick<
  typeof defaultConfig,
  'roundDurationMs' | 'roundGraceMs' | 'checkingDelayMs' | 'hostTransferMs'
>;

interface SessionRow {
  id: string;
  code: string;
  host_player_id: string | null;
  phase: Phase;
  current_round: number;
  round_cards: string;
  round_started_at: number | null;
  round_duration_ms: number;
  created_at: number;
  updated_at: number;
}

interface PlayerRow {
  id: string;
  session_id: string;
  name: string;
  color: string;
  joined_at: number;
}

interface CardRow {
  id: string;
  level: number;
  kind: 'normal' | 'trap';
  text: string;
  given_entries: string;
  correct_entries: string;
  alternatives: string;
  explanation: string;
}

interface EntryRow {
  round: number;
  card_id: string;
  debit: string;
  credit: string;
  amount: number;
  is_fix: number;
}

interface ResultRow {
  round: number;
  player_id: string;
  tokens: number;
  profit: number;
  balance_ok: number;
  card_details: string;
}

interface Runtime {
  roundTimer?: NodeJS.Timeout;
  checkTimer?: NodeJS.Timeout;
  hostTimer?: NodeJS.Timeout;
  done: Set<string>;
  connections: Map<string, number>;
}

const PLAYER_COLORS = ['#4F46E5', '#0EA5E9', '#16A34A', '#D97706', '#DB2777', '#7C3AED', '#0D9488', '#EA580C'];
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const CODE_LENGTH = 6;
const MAX_LINES_PER_CARD = 12;
const MAX_AMOUNT = 1_000_000_000_000;
const SESSION_TTL_MS = 48 * 60 * 60 * 1000;

const round2 = (n: number) => Math.round(n * 100) / 100;

function normalizeName(raw: unknown): string {
  if (typeof raw !== 'string') throw new GameError(400, 'Введите имя');
  const name = raw.replace(/\s+/g, ' ').trim();
  if (!name) throw new GameError(400, 'Введите имя');
  if (name.length > 24) throw new GameError(400, 'Имя слишком длинное — до 24 символов');
  return name;
}

export function normalizeCode(raw: unknown): string {
  return String(raw ?? '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
}

function toPublicCard(c: Card): PublicCard {
  return { id: c.id, level: c.level, kind: c.kind, text: c.text, givenEntries: c.givenEntries };
}

export class GameService {
  private runtime = new Map<string, Runtime>();

  constructor(
    private db: DB,
    private emitter: Emitter,
    private cfg: GameConfig = defaultConfig,
  ) {}

  // ───────────────────────── вспомогательное ─────────────────────────

  private rt(sessionId: string): Runtime {
    let r = this.runtime.get(sessionId);
    if (!r) {
      r = { done: new Set(), connections: new Map() };
      this.runtime.set(sessionId, r);
    }
    return r;
  }

  private sessionByCode(code: string): SessionRow {
    const row = this.db.prepare('SELECT * FROM sessions WHERE code = ?').get(normalizeCode(code)) as
      | SessionRow
      | undefined;
    if (!row) throw new GameError(404, 'Комната с таким кодом не найдена');
    return row;
  }

  private sessionById(id: string): SessionRow | undefined {
    return this.db.prepare('SELECT * FROM sessions WHERE id = ?').get(id) as SessionRow | undefined;
  }

  private players(sessionId: string): PlayerRow[] {
    return this.db
      .prepare('SELECT * FROM players WHERE session_id = ? ORDER BY joined_at, rowid')
      .all(sessionId) as unknown as PlayerRow[];
  }

  private player(sessionId: string, playerId: unknown): PlayerRow {
    const row = this.db
      .prepare('SELECT * FROM players WHERE id = ? AND session_id = ?')
      .get(String(playerId ?? ''), sessionId) as PlayerRow | undefined;
    if (!row) throw new GameError(403, 'Игрок не найден в этой комнате');
    return row;
  }

  private rowToCard(row: CardRow): Card {
    return {
      id: row.id,
      level: row.level,
      kind: row.kind,
      text: row.text,
      givenEntries: JSON.parse(row.given_entries),
      correctEntries: JSON.parse(row.correct_entries),
      alternatives: JSON.parse(row.alternatives),
      explanation: row.explanation,
    };
  }

  private cardsByIds(ids: string[]): Card[] {
    if (ids.length === 0) return [];
    const rows = this.db
      .prepare(`SELECT * FROM cards WHERE id IN (${ids.map(() => '?').join(',')})`)
      .all(...ids) as unknown as CardRow[];
    const map = new Map(rows.map((r) => [r.id, this.rowToCard(r)]));
    return ids.map((id) => map.get(id)).filter((c): c is Card => Boolean(c));
  }

  private roundCards(sessionId: string, round: number): Card[] {
    const row = this.db
      .prepare('SELECT card_ids FROM session_rounds WHERE session_id = ? AND round = ?')
      .get(sessionId, round) as { card_ids: string } | undefined;
    return row ? this.cardsByIds(JSON.parse(row.card_ids)) : [];
  }

  /** Карточки всех раундов с 1-го по указанный включительно. */
  private cardsUpTo(sessionId: string, round: number): Card[] {
    const rows = this.db
      .prepare('SELECT card_ids FROM session_rounds WHERE session_id = ? AND round <= ? ORDER BY round')
      .all(sessionId, round) as { card_ids: string }[];
    return this.cardsByIds(rows.flatMap((r) => JSON.parse(r.card_ids) as string[]));
  }

  private entries(sessionId: string, playerId: string, fromRound: number, toRound: number): EntryRow[] {
    return this.db
      .prepare(
        `SELECT round, card_id, debit, credit, amount, is_fix FROM entries
         WHERE session_id = ? AND player_id = ? AND round BETWEEN ? AND ?
         ORDER BY round, position, id`,
      )
      .all(sessionId, playerId, fromRound, toRound) as unknown as EntryRow[];
  }

  private touch(sessionId: string) {
    this.db.prepare('UPDATE sessions SET updated_at = ? WHERE id = ?').run(Date.now(), sessionId);
  }

  private totals(sessionId: string, upToRound = TOTAL_ROUNDS): Map<string, number> {
    const rows = this.db
      .prepare(
        'SELECT player_id, SUM(tokens) AS total FROM round_results WHERE session_id = ? AND round <= ? GROUP BY player_id',
      )
      .all(sessionId, upToRound) as { player_id: string; total: number }[];
    return new Map(rows.map((r) => [r.player_id, Number(r.total)]));
  }

  private referenceProfit(sessionId: string, round: number): number {
    const ledger = [...OPENING_ENTRIES, ...this.cardsUpTo(sessionId, round).flatMap((c) => c.correctEntries)];
    return getBalanceStatusForEntries(ledger).profit;
  }

  private isConnected(sessionId: string, playerId: string): boolean {
    return (this.rt(sessionId).connections.get(playerId) ?? 0) > 0;
  }

  private publicPlayers(session: SessionRow): PlayerPublic[] {
    const r = this.rt(session.id);
    const totals = this.totals(session.id);
    return this.players(session.id).map((p) => ({
      id: p.id,
      name: p.name,
      color: p.color,
      isHost: p.id === session.host_player_id,
      connected: this.isConnected(session.id, p.id),
      done: r.done.has(p.id),
      totalTokens: totals.get(p.id) ?? 0,
    }));
  }

  private updatePayload(session: SessionRow): SessionUpdatePayload {
    const level = levelForRound(session.current_round || 1);
    return {
      phase: session.phase,
      round: session.current_round,
      level,
      levelName: levelName(level),
      hostId: session.host_player_id ?? '',
      players: this.publicPlayers(session),
    };
  }

  private broadcastUpdate(sessionId: string) {
    const s = this.sessionById(sessionId);
    if (s) this.emitter.toSession(sessionId, 'session:update', this.updatePayload(s));
  }

  private generateCode(): string {
    for (let attempt = 0; attempt < 50; attempt++) {
      let code = '';
      const bytes = crypto.randomBytes(CODE_LENGTH);
      for (let i = 0; i < CODE_LENGTH; i++) code += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
      const exists = this.db.prepare('SELECT 1 FROM sessions WHERE code = ?').get(code);
      if (!exists) return code;
    }
    throw new GameError(500, 'Не удалось создать код комнаты, попробуйте ещё раз');
  }

  private nextColor(sessionId: string): string {
    const used = new Set(this.players(sessionId).map((p) => p.color));
    return PLAYER_COLORS.find((c) => !used.has(c)) ?? PLAYER_COLORS[used.size % PLAYER_COLORS.length];
  }

  // ───────────────────────── лобби ─────────────────────────

  createSession(playerNameRaw: unknown): { sessionId: string; code: string; playerId: string } {
    const name = normalizeName(playerNameRaw);
    const sessionId = crypto.randomUUID();
    const playerId = crypto.randomUUID();
    const code = this.generateCode();
    const now = Date.now();
    transaction(this.db, () => {
      this.db
        .prepare(
          `INSERT INTO sessions (id, code, host_player_id, phase, current_round, round_cards, round_duration_ms, created_at, updated_at)
           VALUES (?, ?, ?, 'lobby', 0, '[]', ?, ?, ?)`,
        )
        .run(sessionId, code, playerId, this.cfg.roundDurationMs, now, now);
      this.db
        .prepare('INSERT INTO players (id, session_id, name, color, joined_at) VALUES (?, ?, ?, ?, ?)')
        .run(playerId, sessionId, name, PLAYER_COLORS[0], now);
    });
    return { sessionId, code, playerId };
  }

  joinSession(codeRaw: unknown, playerNameRaw: unknown): { sessionId: string; playerId: string; code: string } {
    const name = normalizeName(playerNameRaw);
    const session = this.sessionByCode(String(codeRaw ?? ''));
    const players = this.players(session.id);
    const sameName = players.find((p) => p.name.toLowerCase() === name.toLowerCase());

    // Повторный вход: игрок с таким именем отключён — возвращаем ему его место
    if (sameName) {
      if (!this.isConnected(session.id, sameName.id)) {
        return { sessionId: session.id, playerId: sameName.id, code: session.code };
      }
      throw new GameError(409, 'Игрок с таким именем уже в комнате');
    }
    if (session.phase !== 'lobby') throw new GameError(409, 'Игра уже началась — войти можно только под своим именем');
    if (players.length >= MAX_PLAYERS) throw new GameError(409, `В комнате уже ${MAX_PLAYERS} игроков`);

    const playerId = crypto.randomUUID();
    this.db
      .prepare('INSERT INTO players (id, session_id, name, color, joined_at) VALUES (?, ?, ?, ?, ?)')
      .run(playerId, session.id, name, this.nextColor(session.id), Date.now());
    this.touch(session.id);
    this.broadcastUpdate(session.id);
    return { sessionId: session.id, playerId, code: session.code };
  }

  /** Выход из лобби (до начала игры игрок удаляется из комнаты). */
  leaveSession(codeRaw: unknown, playerId: unknown) {
    const session = this.sessionByCode(String(codeRaw ?? ''));
    const player = this.player(session.id, playerId);
    if (session.phase !== 'lobby') return { ok: true };
    this.db.prepare('DELETE FROM players WHERE id = ?').run(player.id);
    this.rt(session.id).connections.delete(player.id);
    const rest = this.players(session.id);
    if (rest.length === 0) {
      this.db.prepare('DELETE FROM sessions WHERE id = ?').run(session.id);
      this.dispose(session.id);
      return { ok: true };
    }
    if (session.host_player_id === player.id) {
      const nextHost = rest.find((p) => this.isConnected(session.id, p.id)) ?? rest[0];
      this.db.prepare('UPDATE sessions SET host_player_id = ? WHERE id = ?').run(nextHost.id, session.id);
    }
    this.touch(session.id);
    this.broadcastUpdate(session.id);
    return { ok: true };
  }

  getState(codeRaw: unknown, playerId?: unknown): SessionState {
    const session = this.sessionByCode(String(codeRaw ?? ''));
    const update = this.updatePayload(session);
    const showCards = ['playing', 'checking', 'results'].includes(session.phase);
    const cards = showCards ? this.cardsByIds(JSON.parse(session.round_cards)).map(toPublicCard) : [];
    const state: SessionState = {
      sessionId: session.id,
      code: session.code,
      ...update,
      totalRounds: TOTAL_ROUNDS,
      cards,
      roundStartedAt: session.round_started_at,
      durationMs: session.round_duration_ms,
      serverNow: Date.now(),
    };

    if (playerId) {
      const me = this.player(session.id, playerId);
      const round = session.current_round;
      if (round > 0) {
        state.myEntries = this.entries(session.id, me.id, round, round).map((e) => ({
          cardId: e.card_id,
          debit: e.debit,
          credit: e.credit,
          amount: e.amount,
          isFix: Boolean(e.is_fix),
        }));
        state.carryEntries = this.carryEntries(session.id, me.id, round);
      } else {
        state.myEntries = [];
        state.carryEntries = [];
      }
      if (session.phase === 'results' || session.phase === 'finished') {
        state.lastResults = this.hasResults(session.id, round) ? this.buildResults(session, round, me.id) : null;
      }
      if (session.phase === 'finished') state.finalStandings = this.finalStandings(session);
    }
    return state;
  }

  /** Проводки прошлых раундов (свои + ошибочные проводки ловушек) — база для живого баланса. */
  private carryEntries(sessionId: string, playerId: string, round: number): EntryLine[] {
    if (round <= 1) return [];
    const givens = this.cardsUpTo(sessionId, round - 1).flatMap((c) => c.givenEntries);
    const own = this.entries(sessionId, playerId, 1, round - 1).map((e) => ({
      debit: e.debit,
      credit: e.credit,
      amount: e.amount,
    }));
    return [...givens, ...own];
  }

  startGame(codeRaw: unknown, playerId: unknown) {
    const session = this.sessionByCode(String(codeRaw ?? ''));
    const player = this.player(session.id, playerId);
    if (session.host_player_id !== player.id) throw new GameError(403, 'Запустить игру может только хост');
    if (session.phase !== 'lobby') throw new GameError(409, 'Игра уже запущена');
    const count = this.players(session.id).length;
    if (count < MIN_PLAYERS) throw new GameError(409, `Нужно минимум ${MIN_PLAYERS} игрока`);
    this.startRound(session.id, 1);
    return { ok: true };
  }

  // ───────────────────────── раунд ─────────────────────────

  private startRound(sessionId: string, round: number) {
    const level = levelForRound(round);
    const rows = this.db
      .prepare('SELECT * FROM cards WHERE level = ? ORDER BY RANDOM() LIMIT ?')
      .all(level, CARDS_PER_ROUND) as unknown as CardRow[];
    if (rows.length === 0) throw new GameError(500, `Нет карточек уровня ${level} — запустите npm run seed`);
    const cards = rows.map((r) => this.rowToCard(r)).sort((a, b) => a.id.localeCompare(b.id));
    const ids = cards.map((c) => c.id);
    const now = Date.now();
    const duration = this.cfg.roundDurationMs;

    transaction(this.db, () => {
      this.db
        .prepare(
          `UPDATE sessions SET phase = 'playing', current_round = ?, round_cards = ?, round_started_at = ?,
             round_duration_ms = ?, updated_at = ? WHERE id = ?`,
        )
        .run(round, JSON.stringify(ids), now, duration, now, sessionId);
      this.db
        .prepare('INSERT OR REPLACE INTO session_rounds (session_id, round, card_ids, started_at) VALUES (?, ?, ?, ?)')
        .run(sessionId, round, JSON.stringify(ids), now);
    });

    const r = this.rt(sessionId);
    r.done.clear();
    this.scheduleRoundEnd(sessionId, round, duration + this.cfg.roundGraceMs);

    const payload: RoundStartedPayload = {
      round,
      level,
      levelName: levelName(level),
      cards: cards.map(toPublicCard),
      duration,
      startedAt: now,
      serverNow: now,
    };
    this.emitter.toSession(sessionId, 'round:started', payload);
    this.broadcastUpdate(sessionId);
  }

  private scheduleRoundEnd(sessionId: string, round: number, delayMs: number) {
    const r = this.rt(sessionId);
    if (r.roundTimer) clearTimeout(r.roundTimer);
    r.roundTimer = setTimeout(() => this.finishRound(sessionId, round), Math.max(0, delayMs));
  }

  saveEntries(codeRaw: unknown, playerId: unknown, roundRaw: unknown, entriesRaw: unknown): { saved: number } {
    const session = this.sessionByCode(String(codeRaw ?? ''));
    const player = this.player(session.id, playerId);
    const round = Number(roundRaw);
    if (session.phase !== 'playing' || round !== session.current_round) {
      throw new GameError(409, 'Раунд уже завершён — проводки не сохранены');
    }
    if (this.rt(session.id).done.has(player.id)) throw new GameError(409, 'Вы уже завершили этот раунд');
    if (!Array.isArray(entriesRaw)) throw new GameError(400, 'Ожидается список проводок');

    const cards = new Map(this.cardsByIds(JSON.parse(session.round_cards)).map((c) => [c.id, c]));
    const perCard = new Map<string, number>();
    const clean: PlayerEntry[] = entriesRaw.map((raw, i) => {
      const e = (raw ?? {}) as Partial<PlayerEntry>;
      const where = `Строка ${i + 1}`;
      const card = cards.get(String(e.cardId));
      if (!card) throw new GameError(400, `${where}: карточка не из этого раунда`);
      const debit = String(e.debit ?? '');
      const credit = String(e.credit ?? '');
      if (!isKnownAccount(debit)) throw new GameError(400, `${where}: выберите счёт дебета`);
      if (!isKnownAccount(credit)) throw new GameError(400, `${where}: выберите счёт кредита`);
      if (debit === credit) throw new GameError(400, `${where}: дебет и кредит не могут совпадать`);
      const amount = round2(Number(e.amount));
      if (!Number.isFinite(amount) || amount <= 0 || amount > MAX_AMOUNT) {
        throw new GameError(400, `${where}: укажите сумму больше нуля`);
      }
      const n = (perCard.get(card.id) ?? 0) + 1;
      if (n > MAX_LINES_PER_CARD) throw new GameError(400, `Слишком много строк по карточке ${card.id}`);
      perCard.set(card.id, n);
      return { cardId: card.id, debit, credit, amount, isFix: card.kind === 'trap' };
    });

    transaction(this.db, () => {
      this.db
        .prepare('DELETE FROM entries WHERE session_id = ? AND player_id = ? AND round = ?')
        .run(session.id, player.id, round);
      const insert = this.db.prepare(
        `INSERT INTO entries (session_id, player_id, round, card_id, debit, credit, amount, is_fix, position)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      );
      clean.forEach((e, i) =>
        insert.run(session.id, player.id, round, e.cardId, e.debit, e.credit, e.amount, e.isFix ? 1 : 0, i),
      );
      this.db.prepare('UPDATE sessions SET updated_at = ? WHERE id = ?').run(Date.now(), session.id);
    });
    return { saved: clean.length };
  }

  /** «Завершить раунд досрочно». Когда нажали все подключённые игроки — проверяем сразу. */
  markDone(codeRaw: unknown, playerId: unknown, roundRaw: unknown) {
    const session = this.sessionByCode(String(codeRaw ?? ''));
    const player = this.player(session.id, playerId);
    if (session.phase !== 'playing' || Number(roundRaw) !== session.current_round) return { ok: true };
    this.rt(session.id).done.add(player.id);
    this.broadcastUpdate(session.id);
    this.checkAllDone(session.id);
    return { ok: true };
  }

  private checkAllDone(sessionId: string) {
    const s = this.sessionById(sessionId);
    if (!s || s.phase !== 'playing') return;
    const r = this.rt(sessionId);
    const connected = this.players(sessionId).filter((p) => this.isConnected(sessionId, p.id));
    if (connected.length > 0 && connected.every((p) => r.done.has(p.id))) {
      this.finishRound(sessionId, s.current_round);
    }
  }

  /** Таймер истёк или все завершили: фаза checking → проверка → results. */
  finishRound(sessionId: string, round: number) {
    const s = this.sessionById(sessionId);
    if (!s || s.phase !== 'playing' || s.current_round !== round) return;
    const r = this.rt(sessionId);
    if (r.roundTimer) clearTimeout(r.roundTimer);
    r.roundTimer = undefined;
    this.db.prepare("UPDATE sessions SET phase = 'checking', updated_at = ? WHERE id = ?").run(Date.now(), sessionId);
    this.emitter.toSession(sessionId, 'round:checking', { round });
    this.broadcastUpdate(sessionId);
    r.checkTimer = setTimeout(() => this.completeCheck(sessionId, round), this.cfg.checkingDelayMs);
  }

  private completeCheck(sessionId: string, round: number) {
    const s = this.sessionById(sessionId);
    if (!s || s.phase !== 'checking' || s.current_round !== round) return;
    this.rt(sessionId).checkTimer = undefined;
    transaction(this.db, () => {
      this.computeAndStoreResults(s, round);
      this.db.prepare("UPDATE sessions SET phase = 'results', updated_at = ? WHERE id = ?").run(Date.now(), sessionId);
    });
    const fresh = this.sessionById(sessionId)!;
    for (const p of this.players(sessionId)) {
      this.emitter.toPlayer(p.id, 'round:results', this.buildResults(fresh, round, p.id));
    }
    this.broadcastUpdate(sessionId);
  }

  private computeAndStoreResults(session: SessionRow, round: number) {
    const cards = this.roundCards(session.id, round);
    const givensUpTo = this.cardsUpTo(session.id, round).flatMap((c) => c.givenEntries);
    this.db.prepare('DELETE FROM round_results WHERE session_id = ? AND round = ?').run(session.id, round);
    const insert = this.db.prepare(
      `INSERT INTO round_results (session_id, round, player_id, tokens, profit, balance_ok, card_details)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    );
    for (const p of this.players(session.id)) {
      const own = this.entries(session.id, p.id, round, round);
      const details: CardResult[] = cards.map((card) => {
        const lines: EntryLine[] = own
          .filter((e) => e.card_id === card.id)
          .map((e) => ({ debit: e.debit, credit: e.credit, amount: e.amount }));
        const v = validateCard(card, lines);
        return { cardId: card.id, status: v.status, tokens: v.tokens, entries: lines };
      });
      const tokens = details.reduce((sum, d) => sum + d.tokens, 0);
      const ledger: EntryLine[] = [
        ...OPENING_ENTRIES,
        ...givensUpTo,
        ...this.entries(session.id, p.id, 1, round).map((e) => ({ debit: e.debit, credit: e.credit, amount: e.amount })),
      ];
      const status = getBalanceStatusForEntries(ledger);
      insert.run(session.id, round, p.id, tokens, status.profit, status.isBalanced ? 1 : 0, JSON.stringify(details));
    }
  }

  private hasResults(sessionId: string, round: number): boolean {
    return Boolean(
      this.db.prepare('SELECT 1 FROM round_results WHERE session_id = ? AND round = ? LIMIT 1').get(sessionId, round),
    );
  }

  /** Результаты раунда. Свои проводки — полностью, чужие — только статусы. */
  private buildResults(session: SessionRow, round: number, viewerId?: string): RoundResultsPayload {
    const rows = this.db
      .prepare('SELECT * FROM round_results WHERE session_id = ? AND round = ?')
      .all(session.id, round) as unknown as ResultRow[];
    const byPlayer = new Map(rows.map((r) => [r.player_id, r]));
    const totals = this.totals(session.id, round);
    const cards = this.roundCards(session.id, round);
    const level = levelForRound(round);

    const results: PlayerRoundResult[] = this.players(session.id)
      .filter((p) => byPlayer.has(p.id))
      .map((p) => {
        const row = byPlayer.get(p.id)!;
        const details = JSON.parse(row.card_details) as CardResult[];
        return {
          playerId: p.id,
          name: p.name,
          color: p.color,
          tokens: row.tokens,
          totalTokens: totals.get(p.id) ?? row.tokens,
          profit: row.profit,
          balanceOk: Boolean(row.balance_ok),
          cardDetails: details.map((d) =>
            p.id === viewerId ? d : { cardId: d.cardId, status: d.status, tokens: d.tokens },
          ),
        };
      })
      .sort((a, b) => b.tokens - a.tokens || b.totalTokens - a.totalTokens);

    return {
      round,
      level,
      levelName: levelName(level),
      results,
      reference: cards.map((c) => ({
        id: c.id,
        kind: c.kind,
        text: c.text,
        givenEntries: c.givenEntries,
        correctEntries: c.correctEntries,
        explanation: c.explanation,
      })),
      referenceProfit: this.referenceProfit(session.id, round),
      maxTokens: cards.length * TOKENS.correct,
    };
  }

  getRoundResults(codeRaw: unknown, roundRaw: unknown, playerId?: unknown): RoundResultsPayload {
    const session = this.sessionByCode(String(codeRaw ?? ''));
    const round = Number(roundRaw);
    if (!Number.isInteger(round) || round < 1 || round > TOTAL_ROUNDS) throw new GameError(400, 'Неверный номер раунда');
    if (!this.hasResults(session.id, round)) throw new GameError(404, 'Результаты этого раунда ещё не готовы');
    const viewer = playerId ? this.player(session.id, playerId).id : undefined;
    return this.buildResults(session, round, viewer);
  }

  nextRound(codeRaw: unknown, playerId: unknown) {
    const session = this.sessionByCode(String(codeRaw ?? ''));
    const player = this.player(session.id, playerId);
    if (session.host_player_id !== player.id) throw new GameError(403, 'Следующий раунд запускает хост');
    if (session.phase !== 'results') throw new GameError(409, 'Сейчас нельзя перейти к следующему раунду');
    if (session.current_round >= TOTAL_ROUNDS) this.finishGame(session.id);
    else this.startRound(session.id, session.current_round + 1);
    return { ok: true };
  }

  private finishGame(sessionId: string) {
    this.db.prepare("UPDATE sessions SET phase = 'finished', updated_at = ? WHERE id = ?").run(Date.now(), sessionId);
    const session = this.sessionById(sessionId)!;
    this.emitter.toSession(sessionId, 'game:finished', { finalStandings: this.finalStandings(session) });
    this.broadcastUpdate(sessionId);
  }

  private finalStandings(session: SessionRow): FinalStanding[] {
    const lastRound = session.current_round;
    const referenceProfit = this.referenceProfit(session.id, lastRound);
    const maxTokens = lastRound * MAX_TOKENS_PER_ROUND;
    const rows = this.db
      .prepare('SELECT * FROM round_results WHERE session_id = ? ORDER BY round')
      .all(session.id) as unknown as ResultRow[];

    const list = this.players(session.id).map((p, joinIndex) => {
      const mine = rows.filter((r) => r.player_id === p.id);
      const last = mine[mine.length - 1];
      const totalTokens = mine.reduce((s, r) => s + r.tokens, 0);
      const correctCards = mine.reduce(
        (s, r) => s + (JSON.parse(r.card_details) as CardResult[]).filter((d) => d.status === 'correct').length,
        0,
      );
      const profit = last ? last.profit : getBalanceStatusForEntries(OPENING_ENTRIES).profit;
      return {
        joinIndex,
        standing: {
          place: 0,
          playerId: p.id,
          name: p.name,
          color: p.color,
          totalTokens,
          maxTokens,
          accuracy: maxTokens ? Math.round((totalTokens / maxTokens) * 100) : 0,
          correctCards,
          totalCards: lastRound * CARDS_PER_ROUND,
          profit,
          referenceProfit,
          balanceOk: last ? Boolean(last.balance_ok) : true,
        } satisfies FinalStanding,
      };
    });

    const gap = (s: FinalStanding) => Math.abs(s.profit - s.referenceProfit);
    list.sort(
      (a, b) =>
        b.standing.totalTokens - a.standing.totalTokens ||
        gap(a.standing) - gap(b.standing) ||
        b.standing.correctCards - a.standing.correctCards ||
        a.joinIndex - b.joinIndex,
    );
    let place = 0;
    list.forEach((item, i) => {
      const prev = list[i - 1]?.standing;
      const s = item.standing;
      const tie = prev && prev.totalTokens === s.totalTokens && gap(prev) === gap(s) && prev.correctCards === s.correctCards;
      place = tie ? place : i + 1;
      s.place = place;
    });
    return list.map((i) => i.standing);
  }

  // ───────────────────────── присутствие ─────────────────────────

  /** Сокет игрока подключился к комнате. Возвращает состояние для него. */
  connect(codeRaw: unknown, playerId: unknown): SessionState {
    const session = this.sessionByCode(String(codeRaw ?? ''));
    const player = this.player(session.id, playerId);
    const r = this.rt(session.id);
    r.connections.set(player.id, (r.connections.get(player.id) ?? 0) + 1);
    if (session.host_player_id === player.id && r.hostTimer) {
      clearTimeout(r.hostTimer);
      r.hostTimer = undefined;
    }
    this.broadcastUpdate(session.id);
    return this.getState(session.code, player.id);
  }

  disconnect(sessionId: string, playerId: string) {
    const r = this.runtime.get(sessionId);
    if (!r) return;
    const left = Math.max(0, (r.connections.get(playerId) ?? 0) - 1);
    r.connections.set(playerId, left);
    if (left > 0) return;
    const s = this.sessionById(sessionId);
    if (!s) return;
    this.broadcastUpdate(sessionId);

    if (s.host_player_id === playerId) {
      if (r.hostTimer) clearTimeout(r.hostTimer);
      r.hostTimer = setTimeout(() => this.transferHost(sessionId, playerId), this.cfg.hostTransferMs);
    }
    if (s.phase === 'playing') this.checkAllDone(sessionId);
  }

  private transferHost(sessionId: string, oldHostId: string) {
    const r = this.rt(sessionId);
    r.hostTimer = undefined;
    const s = this.sessionById(sessionId);
    if (!s || s.host_player_id !== oldHostId || this.isConnected(sessionId, oldHostId)) return;
    const next = this.players(sessionId).find((p) => this.isConnected(sessionId, p.id));
    if (!next) return;
    this.db.prepare('UPDATE sessions SET host_player_id = ? WHERE id = ?').run(next.id, sessionId);
    this.broadcastUpdate(sessionId);
  }

  // ───────────────────────── жизненный цикл ─────────────────────────

  /** После перезапуска сервера: восстановить таймеры раундов и удалить старые комнаты. */
  resume() {
    const now = Date.now();
    this.db.prepare('DELETE FROM sessions WHERE updated_at < ?').run(now - SESSION_TTL_MS);
    const active = this.db
      .prepare("SELECT * FROM sessions WHERE phase IN ('playing', 'checking')")
      .all() as unknown as SessionRow[];
    for (const s of active) {
      if (s.phase === 'playing') {
        const endsAt = (s.round_started_at ?? now) + s.round_duration_ms + this.cfg.roundGraceMs;
        this.scheduleRoundEnd(s.id, s.current_round, endsAt - now);
      } else {
        this.rt(s.id).checkTimer = setTimeout(() => this.completeCheck(s.id, s.current_round), 0);
      }
    }
    return active.length;
  }

  private dispose(sessionId: string) {
    const r = this.runtime.get(sessionId);
    if (!r) return;
    for (const t of [r.roundTimer, r.checkTimer, r.hostTimer]) if (t) clearTimeout(t);
    this.runtime.delete(sessionId);
  }

  shutdown() {
    for (const id of [...this.runtime.keys()]) this.dispose(id);
  }

  sessionIdByCode(code: string): string {
    return this.sessionByCode(code).id;
  }
}
