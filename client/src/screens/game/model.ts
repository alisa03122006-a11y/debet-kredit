import type { EntryLine, PlayerEntry, PublicCard } from '@debet/shared';

export interface DraftRow {
  id: string;
  debit: string;
  credit: string;
  amount: number | null;
}

export interface CardDraft {
  /** Строки, которые игрок редактирует сейчас */
  rows: DraftRow[];
  /** Последний проведённый вариант (null — карточка ещё не проведена) */
  posted: DraftRow[] | null;
}

export type Drafts = Record<string, CardDraft>;

let rowCounter = 0;
export function newRow(init?: Partial<DraftRow>): DraftRow {
  rowCounter += 1;
  return { id: `r${rowCounter}`, debit: '', credit: '', amount: null, ...init };
}

export type RowState = 'empty' | 'complete' | 'incomplete';

export function rowState(row: DraftRow): RowState {
  const filled = [row.debit !== '', row.credit !== '', row.amount !== null && row.amount > 0];
  if (filled.every(Boolean)) return row.debit === row.credit ? 'incomplete' : 'complete';
  if (filled.some(Boolean) || row.amount === 0) return 'incomplete';
  return 'empty';
}

/** Подсказка для незаполненной строки. */
export function rowHint(row: DraftRow): string | null {
  if (rowState(row) !== 'incomplete') return null;
  const hasAmount = row.amount !== null && row.amount > 0;
  if (row.debit && row.credit && row.debit === row.credit) return 'Дебет и кредит не могут совпадать';
  if (hasAmount && !row.debit && !row.credit) return 'Суммы не сходятся — выберите счета дебета и кредита';
  if (hasAmount && !row.credit) return 'Суммы не сходятся — нет счёта кредита';
  if (hasAmount && !row.debit) return 'Суммы не сходятся — нет счёта дебета';
  if (!row.debit) return 'Выберите счёт дебета';
  if (!row.credit) return 'Выберите счёт кредита';
  return 'Укажите сумму больше нуля';
}

export function sameRows(a: DraftRow[] | null, b: DraftRow[] | null): boolean {
  if (!a || !b) return a === b;
  const clean = (rows: DraftRow[]) => rows.filter((r) => rowState(r) !== 'empty');
  const x = clean(a);
  const y = clean(b);
  return (
    x.length === y.length &&
    x.every((r, i) => r.debit === y[i].debit && r.credit === y[i].credit && r.amount === y[i].amount)
  );
}

export function initDrafts(cards: PublicCard[], myEntries: PlayerEntry[] = []): Drafts {
  const drafts: Drafts = {};
  for (const c of cards) {
    const mine = myEntries.filter((e) => e.cardId === c.id);
    if (mine.length > 0) {
      const rows = mine.map((e) => newRow({ debit: e.debit, credit: e.credit, amount: e.amount }));
      drafts[c.id] = { rows, posted: rows.map((r) => ({ ...r })) };
    } else {
      drafts[c.id] = { rows: [newRow()], posted: null };
    }
  }
  return drafts;
}

export function toLines(rows: DraftRow[]): EntryLine[] {
  return rows
    .filter((r) => rowState(r) === 'complete')
    .map((r) => ({ debit: r.debit, credit: r.credit, amount: r.amount as number }));
}

/** Все проведённые проводки раунда — то, что уходит на сервер и в мини-баланс. */
export function postedEntries(cards: PublicCard[], drafts: Drafts): PlayerEntry[] {
  return cards.flatMap((c) => {
    const d = drafts[c.id];
    if (!d?.posted) return [];
    return toLines(d.posted).map((l) => ({ ...l, cardId: c.id, isFix: c.kind === 'trap' }));
  });
}
