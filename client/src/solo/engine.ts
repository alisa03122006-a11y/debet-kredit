// Одиночная игра без сервера: тот же ход игры, что и в server/src/session.ts,
// но целиком в браузере. Карточки и проверка — общие с сервером (@debet/shared).
import { CARDS } from '@debet/shared/cards';
import { validateCard } from '@debet/shared/validator';
import {
  CARDS_PER_ROUND,
  MAX_TOKENS_PER_ROUND,
  OPENING_ENTRIES,
  ROUND_DURATION_MS,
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
  type PublicCard,
  type RoundResultsPayload,
  type RoundStartedPayload,
  type SessionState,
  type SessionUpdatePayload,
} from '@debet/shared';
import { ApiError } from '@/lib/api';
import type { GameApiClient, SocketLike, Transport } from '@/lib/transport';

const STORAGE_KEY = 'dk-solo-game';
const CODE = 'SOLO';
const COLOR = '#4F46E5';
const GRACE_MS = 500;
const CHECKING_MS = 900;
const MAX_LINES_PER_CARD = 12;

interface RoundRecord {
  tokens: number;
  profit: number;
  balanceOk: boolean;
  details: CardResult[];
}

interface SoloData {
  v: 1;
  sessionId: string;
  playerId: string;
  name: string;
  phase: Phase;
  round: number;
  startedAt: number | null;
  durationMs: number;
  /** rounds[r - 1] — id карточек раунда r */
  rounds: string[][];
  entries: Record<number, PlayerEntry[]>;
  results: Record<number, RoundRecord>;
  done: boolean;
}

type Listener = (event: string, payload: unknown) => void;

const cardMap = new Map(CARDS.map((c) => [c.id, c]));
const cardsOf = (ids: string[] = []): Card[] =>
  ids.map((id) => cardMap.get(id)).filter((c): c is Card => Boolean(c));
const toPublic = (c: Card): PublicCard => ({
  id: c.id,
  level: c.level,
  kind: c.kind,
  text: c.text,
  givenEntries: c.givenEntries,
});
const lineOf = ({ debit, credit, amount }: EntryLine): EntryLine => ({ debit, credit, amount });
const round2 = (n: number) => Math.round(n * 100) / 100;

function uid(): string {
  try {
    if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID();
  } catch {
    /* не защищённый контекст — ниже запасной вариант */
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

class SoloEngine {
  private data: SoloData | null;
  private timer?: ReturnType<typeof setTimeout>;
  private listeners = new Set<Listener>();

  constructor() {
    this.data = this.load();
    this.schedule();
  }

  // ───────── события и хранение ─────────

  onEvent(fn: Listener): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private emit(event: string, payload: unknown) {
    // Асинхронно, как настоящий сервер
    for (const fn of this.listeners) setTimeout(() => fn(event, payload), 0);
  }

  private load(): SoloData | null {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      const d = raw ? (JSON.parse(raw) as SoloData) : null;
      return d && d.v === 1 && d.playerId ? d : null;
    } catch {
      return null;
    }
  }

  private save() {
    try {
      if (this.data) localStorage.setItem(STORAGE_KEY, JSON.stringify(this.data));
    } catch {
      /* без хранилища игра просто не переживёт перезагрузку */
    }
  }

  private need(playerId?: unknown): SoloData {
    if (!this.data || (playerId && playerId !== this.data.playerId)) {
      throw new ApiError(404, 'Игра не найдена — начните новую');
    }
    return this.data;
  }

  get playerId(): string | undefined {
    return this.data?.playerId;
  }

  dispose() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = undefined;
    this.data = null;
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      /* нечего чистить */
    }
  }

  // ───────── ход игры ─────────

  create(nameRaw: unknown) {
    const name = String(nameRaw ?? '').replace(/\s+/g, ' ').trim();
    if (!name) throw new ApiError(400, 'Введите имя');
    if (name.length > 24) throw new ApiError(400, 'Имя слишком длинное — до 24 символов');
    this.dispose();
    this.data = {
      v: 1,
      sessionId: uid(),
      playerId: uid(),
      name,
      phase: 'lobby',
      round: 0,
      startedAt: null,
      durationMs: ROUND_DURATION_MS,
      rounds: [],
      entries: {},
      results: {},
      done: false,
    };
    this.save();
    return { sessionId: this.data.sessionId, playerId: this.data.playerId, code: CODE };
  }

  start(playerId: unknown) {
    const d = this.need(playerId);
    if (d.phase !== 'lobby') throw new ApiError(409, 'Игра уже запущена');
    this.startRound(1);
  }

  private startRound(round: number) {
    const d = this.data!;
    const level = levelForRound(round);
    const pool = CARDS.filter((c) => c.level === level);
    for (let i = pool.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }
    const ids = pool
      .slice(0, CARDS_PER_ROUND)
      .map((c) => c.id)
      .sort();
    d.phase = 'playing';
    d.round = round;
    d.startedAt = Date.now();
    d.durationMs = ROUND_DURATION_MS;
    d.rounds[round - 1] = ids;
    d.entries[round] = [];
    d.done = false;
    this.save();
    this.schedule();
    const payload: RoundStartedPayload = {
      round,
      level,
      levelName: levelName(level),
      cards: cardsOf(ids).map(toPublic),
      duration: d.durationMs,
      startedAt: d.startedAt,
      serverNow: Date.now(),
    };
    this.emit('round:started', payload);
    this.emit('session:update', this.update());
  }

  /** Таймер раунда и пауза «Проверяем…»; после перезагрузки страницы продолжаются с того же места. */
  private schedule() {
    if (this.timer) clearTimeout(this.timer);
    this.timer = undefined;
    const d = this.data;
    if (!d) return;
    if (d.phase === 'playing') {
      const left = (d.startedAt ?? Date.now()) + d.durationMs + GRACE_MS - Date.now();
      this.timer = setTimeout(() => this.finishRound(), Math.max(0, left));
    } else if (d.phase === 'checking') {
      this.timer = setTimeout(() => this.completeCheck(), CHECKING_MS);
    }
  }

  saveEntries(playerId: unknown, roundRaw: unknown, entriesRaw: unknown) {
    const d = this.need(playerId);
    const round = Number(roundRaw);
    if (d.phase !== 'playing' || round !== d.round) throw new ApiError(409, 'Раунд уже завершён — проводки не сохранены');
    if (d.done) throw new ApiError(409, 'Вы уже завершили этот раунд');
    if (!Array.isArray(entriesRaw)) throw new ApiError(400, 'Ожидается список проводок');

    const cards = new Map(cardsOf(d.rounds[round - 1]).map((c) => [c.id, c]));
    const perCard = new Map<string, number>();
    const clean: PlayerEntry[] = entriesRaw.map((raw, i) => {
      const e = (raw ?? {}) as Partial<PlayerEntry>;
      const where = `Строка ${i + 1}`;
      const card = cards.get(String(e.cardId));
      if (!card) throw new ApiError(400, `${where}: карточка не из этого раунда`);
      const debit = String(e.debit ?? '');
      const credit = String(e.credit ?? '');
      if (!isKnownAccount(debit)) throw new ApiError(400, `${where}: выберите счёт дебета`);
      if (!isKnownAccount(credit)) throw new ApiError(400, `${where}: выберите счёт кредита`);
      if (debit === credit) throw new ApiError(400, `${where}: дебет и кредит не могут совпадать`);
      const amount = round2(Number(e.amount));
      if (!Number.isFinite(amount) || amount <= 0) throw new ApiError(400, `${where}: укажите сумму больше нуля`);
      const n = (perCard.get(card.id) ?? 0) + 1;
      if (n > MAX_LINES_PER_CARD) throw new ApiError(400, `Слишком много строк по карточке ${card.id}`);
      perCard.set(card.id, n);
      return { cardId: card.id, debit, credit, amount, isFix: card.kind === 'trap' };
    });
    d.entries[round] = clean;
    this.save();
    return { ok: true as const, saved: clean.length };
  }

  markDone(playerId: unknown, roundRaw: unknown) {
    const d = this.need(playerId);
    if (d.phase !== 'playing' || Number(roundRaw) !== d.round) return;
    d.done = true;
    this.save();
    this.emit('session:update', this.update());
    this.finishRound();
  }

  private finishRound() {
    const d = this.data;
    if (!d || d.phase !== 'playing') return;
    d.phase = 'checking';
    this.save();
    this.schedule();
    this.emit('round:checking', { round: d.round });
    this.emit('session:update', this.update());
  }

  private completeCheck() {
    const d = this.data;
    if (!d || d.phase !== 'checking') return;
    const round = d.round;
    const own = d.entries[round] ?? [];
    const details: CardResult[] = cardsOf(d.rounds[round - 1]).map((card) => {
      const lines = own.filter((e) => e.cardId === card.id).map(lineOf);
      const v = validateCard(card, lines);
      return { cardId: card.id, status: v.status, tokens: v.tokens, entries: lines };
    });
    const status = getBalanceStatusForEntries(this.ledger(round));
    d.results[round] = {
      tokens: details.reduce((s, x) => s + x.tokens, 0),
      profit: status.profit,
      balanceOk: status.isBalanced,
      details,
    };
    d.phase = 'results';
    this.save();
    this.schedule();
    this.emit('round:results', this.buildResults(round));
    this.emit('session:update', this.update());
  }

  nextRound(playerId: unknown) {
    const d = this.need(playerId);
    if (d.phase !== 'results') throw new ApiError(409, 'Сейчас нельзя перейти к следующему раунду');
    if (d.round >= TOTAL_ROUNDS) {
      d.phase = 'finished';
      this.save();
      this.schedule();
      this.emit('game:finished', { finalStandings: this.standings() });
      this.emit('session:update', this.update());
    } else {
      this.startRound(d.round + 1);
    }
  }

  // ───────── подсчёты ─────────

  private roundsUpTo(round: number): Card[] {
    return this.data!.rounds.slice(0, round).flatMap((ids) => cardsOf(ids));
  }

  /** Все проводки игрока по раунд включительно: начальное сальдо + ошибки ловушек + свои. */
  private ledger(round: number): EntryLine[] {
    const d = this.data!;
    const own: EntryLine[] = [];
    for (let r = 1; r <= round; r++) own.push(...(d.entries[r] ?? []).map(lineOf));
    return [...OPENING_ENTRIES, ...this.roundsUpTo(round).flatMap((c) => c.givenEntries), ...own];
  }

  private carry(round: number): EntryLine[] {
    if (round <= 1) return [];
    const d = this.data!;
    const own: EntryLine[] = [];
    for (let r = 1; r < round; r++) own.push(...(d.entries[r] ?? []).map(lineOf));
    return [...this.roundsUpTo(round - 1).flatMap((c) => c.givenEntries), ...own];
  }

  private referenceProfit(round: number): number {
    return getBalanceStatusForEntries([
      ...OPENING_ENTRIES,
      ...this.roundsUpTo(round).flatMap((c) => c.correctEntries),
    ]).profit;
  }

  private totalTokens(upTo = TOTAL_ROUNDS): number {
    const d = this.data!;
    let sum = 0;
    for (let r = 1; r <= upTo; r++) sum += d.results[r]?.tokens ?? 0;
    return sum;
  }

  private buildResults(round: number): RoundResultsPayload {
    const d = this.need();
    const rec = d.results[round];
    if (!rec) throw new ApiError(404, 'Результаты этого раунда ещё не готовы');
    const cards = cardsOf(d.rounds[round - 1]);
    const level = levelForRound(round);
    return {
      round,
      level,
      levelName: levelName(level),
      results: [
        {
          playerId: d.playerId,
          name: d.name,
          color: COLOR,
          tokens: rec.tokens,
          totalTokens: this.totalTokens(round),
          profit: rec.profit,
          balanceOk: rec.balanceOk,
          cardDetails: rec.details,
        },
      ],
      reference: cards.map((c) => ({
        id: c.id,
        kind: c.kind,
        text: c.text,
        givenEntries: c.givenEntries,
        correctEntries: c.correctEntries,
        explanation: c.explanation,
      })),
      referenceProfit: this.referenceProfit(round),
      maxTokens: cards.length * TOKENS.correct,
    };
  }

  results(round: unknown): RoundResultsPayload {
    return this.buildResults(Number(round));
  }

  private standings(): FinalStanding[] {
    const d = this.need();
    const last = d.round;
    const maxTokens = last * MAX_TOKENS_PER_ROUND;
    const totalTokens = this.totalTokens(last);
    let correctCards = 0;
    for (let r = 1; r <= last; r++) {
      correctCards += (d.results[r]?.details ?? []).filter((x) => x.status === 'correct').length;
    }
    const lastRec = d.results[last];
    return [
      {
        place: 1,
        playerId: d.playerId,
        name: d.name,
        color: COLOR,
        totalTokens,
        maxTokens,
        accuracy: maxTokens ? Math.round((totalTokens / maxTokens) * 100) : 0,
        correctCards,
        totalCards: last * CARDS_PER_ROUND,
        profit: lastRec?.profit ?? 0,
        referenceProfit: this.referenceProfit(last),
        balanceOk: lastRec?.balanceOk ?? true,
      },
    ];
  }

  private me(): PlayerPublic {
    const d = this.need();
    return {
      id: d.playerId,
      name: d.name,
      color: COLOR,
      isHost: true,
      connected: true,
      done: d.done,
      totalTokens: this.totalTokens(),
    };
  }

  private update(): SessionUpdatePayload {
    const d = this.need();
    const level = levelForRound(d.round || 1);
    return { phase: d.phase, round: d.round, level, levelName: levelName(level), hostId: d.playerId, players: [this.me()] };
  }

  getState(playerId?: unknown): SessionState {
    const d = this.need(playerId);
    const round = d.round;
    const showCards = d.phase === 'playing' || d.phase === 'checking' || d.phase === 'results';
    const finished = d.phase === 'finished';
    return {
      sessionId: d.sessionId,
      code: CODE,
      ...this.update(),
      totalRounds: TOTAL_ROUNDS,
      cards: showCards ? cardsOf(d.rounds[round - 1]).map(toPublic) : [],
      roundStartedAt: d.startedAt,
      durationMs: d.durationMs,
      serverNow: Date.now(),
      myEntries: round > 0 ? [...(d.entries[round] ?? [])] : [],
      carryEntries: this.carry(round),
      lastResults: (d.phase === 'results' || finished) && d.results[round] ? this.buildResults(round) : null,
      finalStandings: finished ? this.standings() : null,
    };
  }
}

/** «Сокет» одиночной игры: те же события и ответы, что у Socket.IO-сервера. */
class SoloSocket implements SocketLike {
  connected = false;
  private handlers = new Map<string, Set<(...args: any[]) => void>>();

  constructor(private engine: SoloEngine) {
    engine.onEvent((event, payload) => this.fire(event, payload));
  }

  connect() {
    if (!this.connected) {
      this.connected = true;
      setTimeout(() => this.fire('connect'), 0);
    }
    return this;
  }

  disconnect() {
    this.connected = false;
    return this;
  }

  on(event: string, fn: (...args: any[]) => void) {
    if (!this.handlers.has(event)) this.handlers.set(event, new Set());
    this.handlers.get(event)!.add(fn);
    return this;
  }

  off(event: string, fn: (...args: any[]) => void) {
    this.handlers.get(event)?.delete(fn);
    return this;
  }

  emit(event: string, ...args: unknown[]) {
    const payload = (args[0] ?? {}) as { playerId?: string; round?: number; entries?: unknown };
    const ack = typeof args[args.length - 1] === 'function' ? (args[args.length - 1] as (r: unknown) => void) : () => {};
    setTimeout(() => {
      try {
        const pid = this.engine.playerId;
        if (event === 'join:session') ack({ ok: true, state: this.engine.getState(payload.playerId) });
        else if (event === 'submit:entries') ack(this.engine.saveEntries(pid, payload.round, payload.entries));
        else if (event === 'round:done') {
          this.engine.markDone(pid, payload.round);
          ack({ ok: true });
        } else ack({ ok: false, error: `Неизвестное событие ${event}` });
      } catch (err) {
        ack({ ok: false, error: err instanceof Error ? err.message : 'Ошибка' });
      }
    }, 0);
    return this;
  }

  private fire(event: string, ...args: unknown[]) {
    if (!this.connected && event !== 'connect') return;
    for (const fn of [...(this.handlers.get(event) ?? [])]) fn(...args);
  }
}

const engine = new SoloEngine();

/** Обёртка: ответ «приходит» асинхронно, ошибки — отклонённым промисом, как у fetch. */
function later<T>(fn: () => T): Promise<T> {
  return new Promise((resolve, reject) =>
    setTimeout(() => {
      try {
        resolve(fn());
      } catch (err) {
        reject(err);
      }
    }, 0),
  );
}

const soloApi: GameApiClient = {
  createSession: (playerName) => later(() => engine.create(playerName)),
  joinSession: () => Promise.reject(new ApiError(400, 'В одиночной игре нельзя войти по коду')),
  leave: () =>
    later(() => {
      engine.dispose();
      return { ok: true as const };
    }),
  getState: (_code, playerId) => later(() => engine.getState(playerId)),
  start: (_code, playerId) =>
    later(() => {
      engine.start(playerId);
      return { ok: true as const };
    }),
  saveEntries: (_code, playerId, round, entries) => later(() => engine.saveEntries(playerId, round, entries)),
  done: (_code, playerId, round) =>
    later(() => {
      engine.markDone(playerId, round);
      return { ok: true as const };
    }),
  nextRound: (_code, playerId) =>
    later(() => {
      engine.nextRound(playerId);
      return { ok: true as const };
    }),
  results: (_code, round) => later(() => engine.results(round)),
};

export const soloTransport: Transport = {
  api: soloApi,
  socket: new SoloSocket(engine),
  dispose: () => engine.dispose(),
};
