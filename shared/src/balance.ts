import { getAccountType } from './accounts';
import type { EntryLine } from './types';

/** Сальдо по счетам: дебетовое — положительное, кредитовое — отрицательное. */
export type Balances = Record<string, number>;

export interface BalanceSheet {
  assets: number;
  liabilities: number;
  equity: number;
  revenue: number;
  expenses: number;
}

export interface BalanceStatus {
  assets: number;
  liabilities: number;
  /** Капитал по счетам 80, 84 (без прибыли текущего периода) */
  equity: number;
  /** Прибыль текущего периода: доходы − расходы */
  profit: number;
  /** Пассивы = обязательства + капитал + прибыль периода */
  passives: number;
  isBalanced: boolean;
  /** Активы − Пассивы */
  delta: number;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

/** 1. Сальдо по счетам: balances[debit] += amount; balances[credit] -= amount. */
export function calculateBalances(entries: readonly EntryLine[]): Balances {
  const balances: Balances = {};
  for (const entry of entries) {
    const amount = Number(entry.amount);
    if (!Number.isFinite(amount)) continue;
    if (entry.debit) balances[entry.debit] = round2((balances[entry.debit] ?? 0) + amount);
    if (entry.credit) balances[entry.credit] = round2((balances[entry.credit] ?? 0) - amount);
  }
  return balances;
}

export { getAccountType };

/** 3. Статьи баланса и отчёта о прибылях. */
export function buildBalanceSheet(balances: Balances): BalanceSheet {
  const sheet: BalanceSheet = { assets: 0, liabilities: 0, equity: 0, revenue: 0, expenses: 0 };
  for (const [account, balance] of Object.entries(balances)) {
    switch (getAccountType(account)) {
      case 'asset':
        sheet.assets += balance;
        break;
      case 'contra_asset':
        // Накопленная амортизация уменьшает активы. У контрактивного счёта
        // кредитовое сальдо (balance < 0), поэтому вычитаем его модуль: −(−balance).
        sheet.assets -= -balance;
        break;
      case 'liability':
        sheet.liabilities += -balance;
        break;
      case 'equity':
        sheet.equity += -balance;
        break;
      case 'revenue':
        sheet.revenue += -balance;
        break;
      case 'expense':
        sheet.expenses += balance;
        break;
      default:
        // Неизвестный счёт не попадает ни в одну статью — баланс не сойдётся.
        break;
    }
  }
  return {
    assets: round2(sheet.assets),
    liabilities: round2(sheet.liabilities),
    equity: round2(sheet.equity),
    revenue: round2(sheet.revenue),
    expenses: round2(sheet.expenses),
  };
}

/** 4. Сходится ли баланс: |Активы − (Обязательства + Капитал)| < 0.01. */
export function checkBalance(assets: number, liabilities: number, equity: number): boolean {
  return Math.abs(assets - (liabilities + equity)) < 0.01;
}

/** 5. Прибыль = доходы − расходы. */
export function calculateProfit(revenue: number, expenses: number): number {
  return round2(revenue - expenses);
}

/**
 * 6. Статус для живого мини-баланса.
 * До закрытия периода прибыль ещё не перенесена на 84 «Нераспределённая прибыль»,
 * поэтому в пассив она входит отдельной строкой: А = О + К + Прибыль.
 */
export function getBalanceStatus(balances: Balances): BalanceStatus {
  const sheet = buildBalanceSheet(balances);
  const profit = calculateProfit(sheet.revenue, sheet.expenses);
  const passives = round2(sheet.liabilities + sheet.equity + profit);
  const delta = round2(sheet.assets - passives);
  return {
    assets: sheet.assets,
    liabilities: sheet.liabilities,
    equity: sheet.equity,
    profit,
    passives,
    isBalanced: checkBalance(sheet.assets, sheet.liabilities, sheet.equity + profit),
    delta,
  };
}

/** Удобная обёртка: статус баланса сразу по списку проводок. */
export function getBalanceStatusForEntries(entries: readonly EntryLine[]): BalanceStatus {
  return getBalanceStatus(calculateBalances(entries));
}
