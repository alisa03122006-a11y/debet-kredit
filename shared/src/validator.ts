import { TOKENS } from './game';
import type { Card, CardStatus, EntryLine } from './types';

const EPS = 0.005;

/** Сводим строки к парам «Дт|Кт» → сумма (порядок и разбивка строк не важны). */
function aggregate(lines: readonly EntryLine[]): Map<string, number> {
  const map = new Map<string, number>();
  for (const l of lines) {
    const key = `${l.debit}|${l.credit}`;
    map.set(key, (map.get(key) ?? 0) + Number(l.amount));
  }
  return map;
}

function sameAggregate(a: Map<string, number>, b: Map<string, number>): boolean {
  if (a.size !== b.size) return false;
  for (const [key, amount] of a) {
    const other = b.get(key);
    if (other === undefined || Math.abs(other - amount) > EPS) return false;
  }
  return true;
}

/** Итоговое влияние проводок на счета: Дт +, Кт −. */
function netEffect(lines: readonly EntryLine[]): Map<string, number> {
  const map = new Map<string, number>();
  for (const l of lines) {
    map.set(l.debit, (map.get(l.debit) ?? 0) + Number(l.amount));
    map.set(l.credit, (map.get(l.credit) ?? 0) - Number(l.amount));
  }
  return map;
}

function distance(a: Map<string, number>, b: Map<string, number>): number {
  let sum = 0;
  for (const key of new Set([...a.keys(), ...b.keys()])) {
    sum += Math.abs((a.get(key) ?? 0) - (b.get(key) ?? 0));
  }
  return sum;
}

export interface CardValidation {
  status: CardStatus;
  tokens: number;
}

/**
 * Проверка ответа по карточке.
 *
 * Обычная карточка: набор пар «Дт–Кт–сумма» должен совпасть с эталоном
 * (или с одним из допустимых вариантов). Частично верно — если совпала хотя бы
 * одна строка эталона целиком или все корреспонденции игрока есть в эталоне,
 * но суммы или набор строк отличаются.
 *
 * Ловушка: важен итог. Ошибочная проводка стажёра + исправления игрока
 * должны дать тот же эффект на счета, что и верная проводка. Неважно, исправил
 * игрок сторно + верной записью или одной дополнительной.
 * Частично верно — если ошибка уменьшилась, но не исчезла.
 */
export function validateCard(card: Card, playerLines: readonly EntryLine[]): CardValidation {
  if (playerLines.length === 0) return { status: 'empty', tokens: TOKENS.empty };

  if (card.kind === 'trap') {
    const target = netEffect(card.correctEntries);
    const before = distance(netEffect(card.givenEntries), target);
    const after = distance(netEffect([...card.givenEntries, ...playerLines]), target);
    if (after < EPS) return { status: 'correct', tokens: TOKENS.correct };
    if (after < before - EPS) return { status: 'partial', tokens: TOKENS.partial };
    return { status: 'wrong', tokens: TOKENS.wrong };
  }

  const answer = aggregate(playerLines);
  const options = [card.correctEntries, ...card.alternatives].map(aggregate);
  if (options.some((opt) => sameAggregate(answer, opt))) {
    return { status: 'correct', tokens: TOKENS.correct };
  }

  const partial = options.some((opt) => {
    let exactMatches = 0;
    for (const [key, amount] of opt) {
      const got = answer.get(key);
      if (got !== undefined && Math.abs(got - amount) < EPS) exactMatches++;
    }
    // Все корреспонденции игрока есть в эталоне (ошиблись только в суммах или пропустили строку)
    const keysSubset = [...answer.keys()].every((k) => opt.has(k));
    return exactMatches > 0 || keysSubset;
  });
  return partial ? { status: 'partial', tokens: TOKENS.partial } : { status: 'wrong', tokens: TOKENS.wrong };
}
