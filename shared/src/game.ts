import type { EntryLine } from './types';

export const TOTAL_ROUNDS = 8;
export const CARDS_PER_ROUND = 3;
export const ROUND_DURATION_MS = 5 * 60 * 1000;
/** Начать можно и одному: хост запускает игру, не дожидаясь других. */
export const MIN_PLAYERS = 1;
export const MAX_PLAYERS = 8;

/** Жетоны точности за карточку */
export const TOKENS = { correct: 2, partial: 1, wrong: 0, empty: 0 } as const;
export const MAX_TOKENS_PER_ROUND = CARDS_PER_ROUND * TOKENS.correct;
export const MAX_TOKENS_TOTAL = MAX_TOKENS_PER_ROUND * TOTAL_ROUNDS;

/** Уровень раунда N = N. Названия показываются бейджем в верхней панели. */
export const LEVELS: Record<number, { name: string; description: string }> = {
  1: { name: 'Основы', description: 'Капитал, касса, расчётный счёт, кредиты' },
  2: { name: 'Расчёты', description: 'Поставщики, покупатели, подотчётные лица' },
  3: { name: 'НДС', description: 'Входящий и исходящий НДС 22%' },
  4: { name: 'Ловушки', description: 'Найдите и исправьте ошибки стажёра' },
  5: { name: 'Основные средства', description: 'Покупка, ввод в эксплуатацию, амортизация' },
  6: { name: 'Зарплата', description: 'Начисление, НДФЛ, страховые взносы, выплата' },
  7: { name: 'Продажи', description: 'Выручка, себестоимость, расходы на продажу' },
  8: { name: 'Финансы', description: 'Проценты, дивиденды, капитал' },
};

export function levelForRound(round: number): number {
  return Math.min(Math.max(round, 1), TOTAL_ROUNDS);
}

export function levelName(level: number): string {
  return LEVELS[level]?.name ?? '';
}

/**
 * Начальное сальдо компании ООО «Дебет» — одинаковое у всех игроков,
 * чтобы мини-баланс был реалистичным с первой проводки.
 */
export const OPENING_BALANCES: Record<string, number> = {
  '01': 900_000,
  '02': -150_000,
  '08': 300_000,
  '10': 120_000,
  '41': 300_000,
  '50': 30_000,
  '51': 1_200_000,
  '62': 200_000,
  '71': 10_000,
  '60': -350_000,
  '66': -450_000,
  '68.НДС': -40_000,
  '68.НДФЛ': -26_000,
  '69': -30_000,
  '70': -174_000,
  '75.2': -150_000,
  '80': -100_000,
};

/** Начальное сальдо в виде проводок (закрывающая сторона — 84). */
export const OPENING_ENTRIES: EntryLine[] = Object.entries(OPENING_BALANCES).map(
  ([account, balance]) =>
    balance >= 0
      ? { debit: account, credit: '84', amount: balance }
      : { debit: '84', credit: account, amount: -balance },
);
