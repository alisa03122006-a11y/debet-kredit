const NBSP = ' ';

/** 1234567 → «1 234 567» (неразрывные пробелы). */
export function formatMoney(value: number, opts: { sign?: boolean } = {}): string {
  if (!Number.isFinite(value)) return '—';
  const rounded = Math.round(value);
  const abs = Math.abs(rounded)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, NBSP);
  if (rounded < 0) return `−${abs}`;
  if (opts.sign && rounded > 0) return `+${abs}`;
  return abs;
}

/** Только цифры из строки ввода → число или null. */
export function parseMoney(input: string): number | null {
  const digits = input.replace(/\D/g, '');
  if (!digits) return null;
  return Number(digits.slice(0, 12));
}

export function pluralize(n: number, one: string, few: string, many: string): string {
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 === 1 && mod100 !== 11) return one;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return few;
  return many;
}
