import type { Account, AccountType } from './types';

/**
 * Упрощённый план счетов (по мотивам плана счетов РФ).
 * Упрощения ради игры:
 *  - 20, 26, 44 считаются расходами периода (сразу уменьшают прибыль);
 *  - 90.1 — выручка с НДС, 90.3 — НДС с выручки (расход), как в РФ.
 */
export const ACCOUNTS: Account[] = [
  // Активы
  { id: '01', name: 'Основные средства', type: 'asset' },
  { id: '02', name: 'Амортизация ОС', type: 'contra_asset' },
  { id: '08', name: 'Вложения во внеоборотные активы', type: 'asset' },
  { id: '10', name: 'Материалы', type: 'asset' },
  { id: '19', name: 'НДС по приобретённым ценностям', type: 'asset' },
  { id: '41', name: 'Товары', type: 'asset' },
  { id: '50', name: 'Касса', type: 'asset' },
  { id: '51', name: 'Расчётный счёт', type: 'asset' },
  { id: '62', name: 'Расчёты с покупателями', type: 'asset' },
  { id: '71', name: 'Расчёты с подотчётными лицами', type: 'asset' },
  { id: '75.1', name: 'Расчёты по вкладам в уставный капитал', type: 'asset' },
  { id: '76.АВ', name: 'НДС с авансов полученных', type: 'asset' },
  // Обязательства
  { id: '60', name: 'Расчёты с поставщиками', type: 'liability' },
  { id: '66', name: 'Краткосрочные кредиты и займы', type: 'liability' },
  { id: '68.НДС', name: 'Расчёты по НДС', type: 'liability' },
  { id: '68.НДФЛ', name: 'Расчёты по НДФЛ', type: 'liability' },
  { id: '69', name: 'Расчёты по страховым взносам', type: 'liability' },
  { id: '70', name: 'Расчёты с персоналом по оплате труда', type: 'liability' },
  { id: '75.2', name: 'Расчёты с учредителями по доходам', type: 'liability' },
  // Капитал
  { id: '80', name: 'Уставный капитал', type: 'equity' },
  { id: '84', name: 'Нераспределённая прибыль', type: 'equity' },
  // Доходы
  { id: '90.1', name: 'Выручка', type: 'revenue' },
  { id: '91.1', name: 'Прочие доходы', type: 'revenue' },
  // Расходы
  { id: '20', name: 'Основное производство', type: 'expense' },
  { id: '26', name: 'Общехозяйственные расходы', type: 'expense' },
  { id: '44', name: 'Расходы на продажу', type: 'expense' },
  { id: '90.2', name: 'Себестоимость продаж', type: 'expense' },
  { id: '90.3', name: 'НДС с выручки', type: 'expense' },
  { id: '91.2', name: 'Прочие расходы', type: 'expense' },
];

const ACCOUNT_MAP = new Map(ACCOUNTS.map((a) => [a.id, a]));

export function getAccount(id: string): Account | undefined {
  return ACCOUNT_MAP.get(id);
}

export function isKnownAccount(id: string): boolean {
  return ACCOUNT_MAP.has(id);
}

/** Тип счёта из ACCOUNTS. Для неизвестного счёта — undefined. */
export function getAccountType(account: string): AccountType | undefined {
  return ACCOUNT_MAP.get(account)?.type;
}

export function accountLabel(id: string): string {
  const acc = ACCOUNT_MAP.get(id);
  return acc ? `${acc.id} · ${acc.name}` : id;
}

/** Группы для выпадающего списка счетов. */
export const ACCOUNT_GROUPS: { key: string; label: string; types: AccountType[] }[] = [
  { key: 'assets', label: 'Активы', types: ['asset', 'contra_asset'] },
  { key: 'liabilities', label: 'Обязательства', types: ['liability'] },
  { key: 'equity', label: 'Капитал', types: ['equity'] },
  { key: 'revenue', label: 'Доходы', types: ['revenue'] },
  { key: 'expenses', label: 'Расходы', types: ['expense'] },
];
