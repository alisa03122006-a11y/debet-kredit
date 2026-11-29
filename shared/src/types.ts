// Общие типы для сервера и клиента.

export type AccountType =
  | 'asset'
  | 'contra_asset'
  | 'liability'
  | 'equity'
  | 'revenue'
  | 'expense';

export interface Account {
  /** Идентификатор счёта, он же код: "51", "68.НДС" */
  id: string;
  name: string;
  type: AccountType;
}

/** Одна строка проводки: Дт — Кт — сумма. */
export interface EntryLine {
  debit: string;
  credit: string;
  amount: number;
}

/** Проводка игрока, привязанная к карточке. */
export interface PlayerEntry extends EntryLine {
  cardId: string;
  /** true — корректирующая запись к карточке-ловушке */
  isFix: boolean;
}

export type CardKind = 'normal' | 'trap';

/** Карточка в том виде, в котором её видят игроки во время раунда. */
export interface PublicCard {
  id: string;
  level: number;
  kind: CardKind;
  text: string;
  /** Для ловушек: ошибочная проводка, уже «проведённая» стажёром. */
  givenEntries: EntryLine[];
}

/** Полная карточка с эталонным ответом (хранится на сервере). */
export interface Card extends PublicCard {
  correctEntries: EntryLine[];
  /** Другие допустимые варианты ответа (например, через 75.1). */
  alternatives: EntryLine[][];
  explanation: string;
}

export type Phase = 'lobby' | 'playing' | 'checking' | 'results' | 'finished';

export interface PlayerPublic {
  id: string;
  name: string;
  color: string;
  isHost: boolean;
  connected: boolean;
  /** Нажал «Завершить раунд досрочно» */
  done: boolean;
  totalTokens: number;
}

export type CardStatus = 'correct' | 'partial' | 'wrong' | 'empty';

export interface CardResult {
  cardId: string;
  status: CardStatus;
  tokens: number;
  /** Ввод игрока. Для чужих игроков не передаётся (только статус). */
  entries?: EntryLine[];
}

export interface PlayerRoundResult {
  playerId: string;
  name: string;
  color: string;
  tokens: number;
  totalTokens: number;
  profit: number;
  balanceOk: boolean;
  cardDetails: CardResult[];
}

export interface ReferenceCard {
  id: string;
  kind: CardKind;
  text: string;
  givenEntries: EntryLine[];
  correctEntries: EntryLine[];
  explanation: string;
}

export interface RoundResultsPayload {
  round: number;
  level: number;
  levelName: string;
  results: PlayerRoundResult[];
  reference: ReferenceCard[];
  /** Прибыль по эталонным проводкам на конец раунда */
  referenceProfit: number;
  maxTokens: number;
}

export interface FinalStanding {
  place: number;
  playerId: string;
  name: string;
  color: string;
  totalTokens: number;
  maxTokens: number;
  /** Точность, % от максимума жетонов */
  accuracy: number;
  correctCards: number;
  totalCards: number;
  profit: number;
  referenceProfit: number;
  balanceOk: boolean;
}

export interface SessionState {
  sessionId: string;
  code: string;
  phase: Phase;
  round: number;
  totalRounds: number;
  level: number;
  levelName: string;
  hostId: string;
  players: PlayerPublic[];
  cards: PublicCard[];
  roundStartedAt: number | null;
  durationMs: number;
  serverNow: number;
  /** Только для запросившего игрока: его проводки текущего раунда */
  myEntries?: PlayerEntry[];
  /**
   * Только для запросившего игрока: проводки прошлых раундов
   * (свои + ошибочные проводки ловушек) — для живого мини-баланса.
   */
  carryEntries?: EntryLine[];
  lastResults?: RoundResultsPayload | null;
  finalStandings?: FinalStanding[] | null;
}

export type SessionUpdatePayload = Pick<
  SessionState,
  'phase' | 'round' | 'level' | 'levelName' | 'hostId' | 'players'
>;

export interface RoundStartedPayload {
  round: number;
  level: number;
  levelName: string;
  cards: PublicCard[];
  duration: number;
  startedAt: number;
  serverNow: number;
}

export interface GameFinishedPayload {
  finalStandings: FinalStanding[];
}
