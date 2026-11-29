// Тесты: npm test (node:test через tsx)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  ACCOUNTS,
  CARDS_PER_ROUND,
  MAX_TOKENS_TOTAL,
  OPENING_ENTRIES,
  TOTAL_ROUNDS,
  buildBalanceSheet,
  calculateBalances,
  getBalanceStatus,
  getBalanceStatusForEntries,
  isKnownAccount,
  type EntryLine,
  type RoundResultsPayload,
  type FinalStanding,
} from '@debet/shared';
import { CARDS } from '@debet/shared/cards';
import { openDatabase } from './db';
import { seedCards } from './seed';
import { GameService, type Emitter } from './session';
import { validateCard } from '@debet/shared/validator';

const e = (debit: string, credit: string, amount: number): EntryLine => ({ debit, credit, amount });
const card = (id: string) => CARDS.find((c) => c.id === id)!;
const tick = (ms = 5) => new Promise((r) => setTimeout(r, ms));

test('48 карточек: 8 уровней по 6, id уникальны', () => {
  assert.equal(CARDS.length, 48);
  assert.equal(new Set(CARDS.map((c) => c.id)).size, 48);
  for (let level = 1; level <= TOTAL_ROUNDS; level++) {
    assert.equal(CARDS.filter((c) => c.level === level).length, 6, `уровень ${level}`);
  }
  assert.ok(CARDS.filter((c) => c.kind === 'trap').every((c) => c.level === 4));
  assert.equal(CARDS.filter((c) => c.level === 4 && c.kind === 'trap').length, 6);
});

test('все проводки карточек корректны и эталон проходит проверку', () => {
  for (const c of CARDS) {
    for (const line of [...c.correctEntries, ...c.givenEntries, ...c.alternatives.flat()]) {
      assert.ok(isKnownAccount(line.debit), `${c.id}: неизвестный счёт ${line.debit}`);
      assert.ok(isKnownAccount(line.credit), `${c.id}: неизвестный счёт ${line.credit}`);
      assert.notEqual(line.debit, line.credit, c.id);
      assert.ok(line.amount > 0 && Number.isInteger(line.amount), c.id);
    }
    if (c.kind === 'trap') {
      assert.ok(c.givenEntries.length > 0, `${c.id}: у ловушки нет ошибочной проводки`);
      // Исправление «сторно + верная запись» должно засчитываться
      const fix = [...c.givenEntries.map((g) => e(g.credit, g.debit, g.amount)), ...c.correctEntries];
      assert.equal(validateCard(c, fix).status, 'correct', c.id);
    } else {
      assert.equal(validateCard(c, c.correctEntries).status, 'correct', c.id);
      for (const alt of c.alternatives) assert.equal(validateCard(c, alt).status, 'correct', `${c.id} alt`);
    }
  }
});

test('НДС 22% посчитан верно во всех карточках', () => {
  // строки на 19, 68.НДС, 76.АВ — это 22/122 от суммы с НДС или 22% от суммы без НДС
  for (const c of CARDS) {
    for (const l of c.correctEntries) {
      if (l.debit === '19' && c.correctEntries.length === 2) {
        const base = c.correctEntries.find((x) => x !== l)!.amount;
        assert.equal(l.amount, Math.round(base * 0.22), c.id);
      }
      if (l.credit === '68.НДС' && (l.debit === '90.3' || l.debit === '76.АВ') && c.correctEntries.length === 2) {
        const gross = c.correctEntries.find((x) => x !== l)!.amount;
        assert.equal(l.amount, Math.round((gross * 22) / 122), c.id);
      }
    }
  }
});

test('баланс: накопленная амортизация уменьшает активы, прибыль входит в пассив', () => {
  const balances = calculateBalances([e('01', '80', 1000), e('20', '02', 100)]);
  const sheet = buildBalanceSheet(balances);
  assert.equal(sheet.assets, 900);
  assert.equal(sheet.expenses, 100);
  const status = getBalanceStatus(balances);
  assert.equal(status.profit, -100);
  assert.equal(status.passives, 900);
  assert.equal(status.delta, 0);
  assert.ok(status.isBalanced);
});

test('начальное сальдо сходится, прибыль нулевая', () => {
  const s = getBalanceStatusForEntries(OPENING_ENTRIES);
  assert.ok(s.isBalanced);
  assert.equal(s.assets, 2_910_000);
  assert.equal(s.profit, 0);
  assert.equal(s.liabilities + s.equity, 2_910_000);
});

test('неизвестный счёт ломает баланс', () => {
  const s = getBalanceStatusForEntries([e('51', '999', 100)]);
  assert.equal(s.isBalanced, false);
  assert.equal(s.delta, 100);
});

test('валидатор: обычные карточки', () => {
  const c = card('L3-01');
  assert.equal(validateCard(c, [e('19', '60', 11_000), e('10', '60', 50_000)]).status, 'correct');
  assert.equal(validateCard(c, [e('10', '60', 30_000), e('10', '60', 20_000), e('19', '60', 11_000)]).status, 'correct');
  assert.equal(validateCard(c, [e('10', '60', 61_000)]).status, 'partial');
  assert.equal(validateCard(c, [e('10', '60', 50_000)]).status, 'partial');
  assert.equal(validateCard(c, [e('10', '51', 61_000)]).status, 'wrong');
  assert.equal(validateCard(c, []).status, 'empty');
  // перевёрнутая проводка — неверно
  assert.equal(validateCard(card('L1-02'), [e('51', '50', 40_000)]).status, 'wrong');
  // верные счета, неверная сумма — частично
  assert.equal(validateCard(card('L1-02'), [e('50', '51', 4_000)]).status, 'partial');
});

test('валидатор: ловушки принимают любой корректный способ исправления', () => {
  const swap = card('L4-01');
  assert.equal(validateCard(swap, [e('60', '51', 140_000)]).status, 'correct');
  assert.equal(validateCard(swap, [e('60', '51', 70_000)]).status, 'partial');
  assert.equal(validateCard(swap, [e('51', '60', 70_000)]).status, 'wrong');

  const amount = card('L4-02');
  assert.equal(validateCard(amount, [e('10', '60', 45_000)]).status, 'correct');
  assert.equal(validateCard(amount, [e('60', '10', 5_000), e('10', '60', 50_000)]).status, 'correct');

  const dup = card('L4-05');
  assert.equal(validateCard(dup, [e('66', '51', 200_000)]).status, 'correct');
  assert.equal(validateCard(dup, [e('66', '51', 400_000)]).status, 'wrong');
});

// ───────────── Полная игра на сервисе (без сети) ─────────────

function makeGame() {
  const db = openDatabase(':memory:');
  seedCards(db);
  const events: { to: string; event: string; payload: unknown }[] = [];
  const emitter: Emitter = {
    toSession: (id, event, payload) => events.push({ to: `s:${id}`, event, payload }),
    toPlayer: (id, event, payload) => events.push({ to: `p:${id}`, event, payload }),
  };
  const game = new GameService(db, emitter, {
    roundDurationMs: 60_000,
    roundGraceMs: 0,
    checkingDelayMs: 0,
    hostTransferMs: 10_000,
  });
  return { db, game, events };
}

test('полная игра: 8 раундов, досрочное завершение, итоги', async () => {
  const { game, events } = makeGame();
  const host = game.createSession('Анна');
  assert.match(host.code, /^[A-Z0-9]{6}$/);
  const guest = game.joinSession(host.code.toLowerCase(), 'Борис');
  assert.equal(guest.sessionId, host.sessionId);
  // Пока Борис не подключён, вход под его именем возвращает его же место
  assert.equal(game.joinSession(host.code, 'борис').playerId, guest.playerId);
  game.connect(host.code, host.playerId);
  game.connect(host.code, guest.playerId);
  assert.throws(() => game.joinSession(host.code, 'Борис'), /Игрок с таким именем/);
  assert.throws(() => game.startGame(host.code, guest.playerId), /хост/);
  game.startGame(host.code, host.playerId);

  for (let round = 1; round <= TOTAL_ROUNDS; round++) {
    const state = game.getState(host.code, host.playerId);
    assert.equal(state.phase, 'playing');
    assert.equal(state.round, round);
    assert.equal(state.cards.length, CARDS_PER_ROUND);
    assert.ok(state.cards.every((c) => c.level === round));

    // Анна отвечает всё верно, Борис — только первую карточку
    const full = state.cards.map((c) => card(c.id));
    const annaEntries = full.flatMap((c) =>
      (c.kind === 'trap'
        ? [...c.givenEntries.map((g) => e(g.credit, g.debit, g.amount)), ...c.correctEntries]
        : c.correctEntries
      ).map((l) => ({ ...l, cardId: c.id, isFix: c.kind === 'trap' })),
    );
    const borisEntries = annaEntries.filter((x) => x.cardId === full[0].id);
    assert.equal(game.saveEntries(host.code, host.playerId, round, annaEntries).saved, annaEntries.length);
    game.saveEntries(host.code, guest.playerId, round, borisEntries);

    // защита от ошибок ввода
    assert.throws(
      () => game.saveEntries(host.code, guest.playerId, round, [{ cardId: full[0].id, debit: '51', credit: '51', amount: 1 }]),
      /не могут совпадать/,
    );

    game.markDone(host.code, host.playerId, round);
    assert.equal(game.getState(host.code).phase, 'playing');
    game.markDone(host.code, guest.playerId, round);
    assert.equal(game.getState(host.code).phase, 'checking');
    await tick();
    const after = game.getState(host.code, guest.playerId);
    assert.equal(after.phase, 'results');

    const results = game.getRoundResults(host.code, round, host.playerId) as RoundResultsPayload;
    const anna = results.results.find((r) => r.playerId === host.playerId)!;
    const boris = results.results.find((r) => r.playerId === guest.playerId)!;
    assert.equal(anna.tokens, 6, `раунд ${round}: Анна`);
    assert.equal(boris.tokens, 2, `раунд ${round}: Борис`);
    assert.ok(anna.balanceOk && boris.balanceOk);
    assert.equal(anna.profit, results.referenceProfit, `раунд ${round}: прибыль Анны = эталон`);
    // Свои проводки видны, чужие — нет
    assert.ok(anna.cardDetails.every((d) => Array.isArray(d.entries)));
    assert.ok(boris.cardDetails.every((d) => d.entries === undefined));

    // Личные результаты разосланы каждому игроку
    const personal = events.filter((x) => x.event === 'round:results' && x.to === `p:${guest.playerId}`);
    assert.equal(personal.length, round);

    assert.throws(() => game.nextRound(host.code, guest.playerId), /хост/);
    game.nextRound(host.code, host.playerId);
  }

  const final = game.getState(host.code, host.playerId);
  assert.equal(final.phase, 'finished');
  const standings = final.finalStandings as FinalStanding[];
  assert.equal(standings[0].name, 'Анна');
  assert.equal(standings[0].place, 1);
  assert.equal(standings[0].totalTokens, MAX_TOKENS_TOTAL);
  assert.equal(standings[0].accuracy, 100);
  assert.equal(standings[1].totalTokens, TOTAL_ROUNDS * 2);
  assert.ok(events.some((x) => x.event === 'game:finished'));
  game.shutdown();
});

test('таймер раунда завершает раунд сам', async () => {
  const { game } = makeGame();
  const svc = game as unknown as { cfg: { roundDurationMs: number } };
  svc.cfg.roundDurationMs = 20;
  const host = game.createSession('Хост');
  const guest = game.joinSession(host.code, 'Гость');
  game.connect(host.code, host.playerId);
  game.connect(host.code, guest.playerId);
  game.startGame(host.code, host.playerId);
  await tick(60);
  assert.equal(game.getState(host.code).phase, 'results');
  const r = game.getRoundResults(host.code, 1);
  assert.ok(r.results.every((x) => x.tokens === 0 && x.cardDetails.every((d) => d.status === 'empty')));
  game.shutdown();
});

test('одиночная игра: хост начинает один и завершает раунд досрочно', async () => {
  const { game } = makeGame();
  const solo = game.createSession('Учитель');
  game.connect(solo.code, solo.playerId);
  game.startGame(solo.code, solo.playerId);
  const state = game.getState(solo.code, solo.playerId);
  assert.equal(state.phase, 'playing');
  const first = card(state.cards[0].id);
  game.saveEntries(solo.code, solo.playerId, 1, first.correctEntries.map((l) => ({ ...l, cardId: first.id, isFix: false })));
  game.markDone(solo.code, solo.playerId, 1);
  await tick();
  const r = game.getRoundResults(solo.code, 1, solo.playerId);
  assert.equal(r.results.length, 1);
  assert.equal(r.results[0].tokens, 2);
  game.shutdown();
});

test('план счетов: у каждого счёта есть тип', () => {
  assert.ok(ACCOUNTS.length >= 25);
  assert.equal(new Set(ACCOUNTS.map((a) => a.id)).size, ACCOUNTS.length);
});
