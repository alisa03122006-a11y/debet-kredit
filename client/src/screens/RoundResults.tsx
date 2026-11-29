import { useState } from 'react';
import {
  accountLabel,
  formatMoney,
  type CardStatus,
  type EntryLine,
  type PlayerRoundResult,
  type ReferenceCard,
} from '@debet/shared';
import { Avatar } from '@/components/Avatar';
import {
  IconArrowRight,
  IconCheck,
  IconCircleCheck,
  IconCircleMinus,
  IconCircleX,
  IconCoins,
  IconMedal,
  IconX,
} from '@/components/icons';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { useGame } from '@/store/game';

const STATUS: Record<CardStatus, { label: string; variant: 'success' | 'warning' | 'error' | 'muted' }> = {
  correct: { label: 'Верно', variant: 'success' },
  partial: { label: 'Частично', variant: 'warning' },
  wrong: { label: 'Неверно', variant: 'error' },
  empty: { label: 'Нет ответа', variant: 'muted' },
};

function StatusIcon({ status, size = 16 }: { status: CardStatus; size?: number }) {
  if (status === 'correct') return <IconCircleCheck size={size} className="text-success" />;
  if (status === 'partial') return <IconCircleMinus size={size} className="text-warning" />;
  if (status === 'wrong') return <IconCircleX size={size} className="text-error" />;
  return <IconCircleMinus size={size} className="text-muted" />;
}

function EntryLineView({ line, tone }: { line: EntryLine; tone: 'ok' | 'bad' | 'warn' | 'neutral' | 'given' }) {
  return (
    <li
      className={cn(
        'grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 rounded-[6px] px-2.5 py-1.5 text-[14px] leading-5',
        tone === 'ok' && 'bg-success/8 text-text',
        tone === 'bad' && 'bg-error/8 text-text',
        tone === 'warn' && 'bg-warning/10 text-text',
        tone === 'neutral' && 'bg-bg text-text',
        tone === 'given' && 'bg-error/8 italic text-text',
      )}
    >
      <span className="flex min-w-0 flex-col">
        <span className="truncate" title={accountLabel(line.debit)}>
          <span className="font-semibold not-italic text-debit">Дт</span> {accountLabel(line.debit)}
        </span>
        <span className="truncate" title={accountLabel(line.credit)}>
          <span className="font-semibold not-italic text-credit">Кт</span> {accountLabel(line.credit)}
        </span>
      </span>
      <span className={cn('money not-italic', tone === 'bad' && 'text-error')}>{formatMoney(line.amount)}</span>
    </li>
  );
}

const keyOf = (l: EntryLine) => `${l.debit}|${l.credit}`;
function sumByKey(lines: EntryLine[]) {
  const m = new Map<string, number>();
  for (const l of lines) m.set(keyOf(l), (m.get(keyOf(l)) ?? 0) + l.amount);
  return m;
}

function CardReview({
  card,
  index,
  mine,
  others,
}: {
  card: ReferenceCard;
  index: number;
  mine?: PlayerRoundResult;
  others: PlayerRoundResult[];
}) {
  const my = mine?.cardDetails.find((d) => d.cardId === card.id);
  const status = my?.status ?? 'empty';
  const lines = my?.entries ?? [];
  const refSums = sumByKey(card.correctEntries);
  const mySums = sumByKey(lines);
  const toneFor = (l: EntryLine): 'ok' | 'bad' | 'warn' => {
    if (card.kind === 'trap') return status === 'correct' ? 'ok' : status === 'partial' ? 'warn' : 'bad';
    const ref = refSums.get(keyOf(l));
    if (ref === undefined) return 'bad';
    return Math.abs(ref - (mySums.get(keyOf(l)) ?? 0)) < 0.01 ? 'ok' : 'warn';
  };

  return (
    <article
      className="rounded-card border border-border p-4 animate-row-reveal"
      style={{ animationDelay: `${300 + index * 100}ms` }}
      data-testid="card-review"
    >
      <header className="mb-3 flex flex-wrap items-start gap-2">
        <span className="money pt-0.5 text-[12px] text-muted">{card.id}</span>
        <p className="min-w-0 flex-1 font-medium text-text">{card.text}</p>
        <Badge variant={STATUS[status].variant} data-testid="my-status">
          <StatusIcon status={status} size={12} />
          {STATUS[status].label}
          {my && my.tokens > 0 && <span className="money">+{my.tokens}</span>}
        </Badge>
      </header>

      {card.kind === 'trap' && (
        <div className="mb-3">
          <p className="mb-1 text-[12px] font-semibold uppercase tracking-wider text-error">Ошибка стажёра</p>
          <ul className="flex flex-col gap-1">
            {card.givenEntries.map((l, i) => (
              <EntryLineView key={i} line={l} tone="given" />
            ))}
          </ul>
        </div>
      )}

      <div className="grid gap-3 md:grid-cols-2">
        <div>
          <p className="mb-1 text-[12px] font-semibold uppercase tracking-wider text-muted">
            {card.kind === 'trap' ? 'Как должно быть' : 'Эталон'}
          </p>
          <ul className="flex flex-col gap-1">
            {card.correctEntries.map((l, i) => (
              <EntryLineView key={i} line={l} tone="neutral" />
            ))}
          </ul>
        </div>
        <div>
          <p className="mb-1 text-[12px] font-semibold uppercase tracking-wider text-muted">
            {card.kind === 'trap' ? 'Ваши исправления' : 'Ваш ответ'}
          </p>
          {lines.length > 0 ? (
            <ul className="flex flex-col gap-1">
              {lines.map((l, i) => (
                <EntryLineView key={i} line={l} tone={toneFor(l)} />
              ))}
            </ul>
          ) : (
            <p className="rounded-[6px] bg-bg px-2.5 py-1.5 text-[14px] text-muted">Не проведено</p>
          )}
        </div>
      </div>

      <p className="mt-3 text-[14px] leading-5 text-muted">{card.explanation}</p>

      {others.length > 0 && (
        <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-border pt-3">
          <span className="text-[12px] text-muted">Другие игроки:</span>
          {others.map((o) => {
            const d = o.cardDetails.find((x) => x.cardId === card.id);
            return (
              <span
                key={o.playerId}
                className="inline-flex items-center gap-1.5 rounded-full border border-border py-0.5 pl-0.5 pr-2 text-[12px]"
              >
                <Avatar name={o.name} color={o.color} size="sm" className="h-5 w-5 text-[9px] ring-0" />
                {o.name}
                <StatusIcon status={d?.status ?? 'empty'} size={13} />
              </span>
            );
          })}
        </div>
      )}
    </article>
  );
}

export function RoundResultsModal() {
  const { results, session, me, nextRound } = useGame();
  const [busy, setBusy] = useState(false);
  if (!results || !session || !me) return null;

  const isHost = session.hostId === me.playerId;
  const isLast = results.round >= session.totalRounds;
  const mine = results.results.find((r) => r.playerId === me.playerId);
  const others = results.results.filter((r) => r.playerId !== me.playerId);
  const bestTokens = Math.max(0, ...results.results.map((r) => r.tokens));

  const onNext = async () => {
    setBusy(true);
    await nextRound();
    setBusy(false);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/50 p-3 sm:items-center sm:p-6 animate-fade-in">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="results-title"
        data-testid="results-modal"
        className="my-auto flex max-h-none w-full max-w-[800px] flex-col rounded-modal border border-border bg-surface shadow-lg animate-screen-in sm:max-h-[92vh]"
      >
        <div className="flex items-center gap-3 border-b border-border px-5 py-4 sm:px-6">
          <h2 id="results-title" className="text-h2">
            Раунд {results.round} завершён
          </h2>
          <Badge variant="brand">{results.levelName}</Badge>
        </div>

        <div className="dk-scroll flex-1 overflow-y-auto px-5 py-5 sm:px-6">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[340px] border-separate border-spacing-y-1 text-left text-[14px]">
              <thead>
                <tr className="text-[12px] uppercase tracking-wider text-muted">
                  <th className="px-2 sm:px-3 py-1 font-semibold">Игрок</th>
                  <th className="px-2 sm:px-3 py-1 text-right font-semibold">Жетоны</th>
                  <th className="px-2 sm:px-3 py-1 text-right font-semibold">Прибыль</th>
                  <th className="px-2 sm:px-3 py-1 text-center font-semibold">Баланс</th>
                </tr>
              </thead>
              <tbody>
                {results.results.map((r, i) => {
                  const winner = bestTokens > 0 && r.tokens === bestTokens;
                  return (
                    <tr
                      key={r.playerId}
                      data-testid="result-row"
                      className={cn('animate-row-reveal', winner ? 'dk-winner-row' : 'bg-bg')}
                      style={{ animationDelay: `${i * 100}ms` }}
                    >
                      <td className="rounded-l-btn px-2 sm:px-3 py-2">
                        <div className="flex items-center gap-2.5">
                          <Avatar name={r.name} color={r.color} size="sm" />
                          <span className="font-medium">
                            {r.name}
                            {r.playerId === me.playerId && <span className="text-muted"> (вы)</span>}
                          </span>
                          {winner && <IconMedal size={18} className="text-warning" aria-label="Лучший в раунде" />}
                        </div>
                      </td>
                      <td className="px-2 sm:px-3 py-2 text-right">
                        <span className="inline-flex items-center gap-1.5">
                          <IconCoins size={14} className="text-warning" />
                          <span className="money" data-testid="round-tokens">
                            +{r.tokens}
                          </span>
                          <span className="text-muted">/</span>
                          <span className="money text-muted" title="Всего">
                            {r.totalTokens}
                          </span>
                        </span>
                      </td>
                      <td
                        className={cn(
                          'money px-2 sm:px-3 py-2 text-right',
                          r.profit > 0 ? 'text-success' : r.profit < 0 ? 'text-error' : '',
                        )}
                      >
                        {formatMoney(r.profit)}
                      </td>
                      <td className="rounded-r-btn px-2 sm:px-3 py-2 text-center">
                        {r.balanceOk ? (
                          <IconCheck size={18} className="inline text-success" aria-label="Баланс сходится" />
                        ) : (
                          <IconX size={18} className="inline text-error" aria-label="Баланс не сходится" />
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="mt-2 text-[12px] text-muted">
            Жетоны: верно — 2, частично — 1. Прибыль по эталонным проводкам:{' '}
            <span className="money">{formatMoney(results.referenceProfit)}</span>
          </p>

          <h3 className="mb-3 mt-6 text-[18px] font-semibold">Разбор проводок</h3>
          <div className="flex flex-col gap-3">
            {results.reference.map((card, i) => (
              <CardReview key={card.id} card={card} index={i} mine={mine} others={others} />
            ))}
          </div>
        </div>

        <div className="sticky bottom-0 flex items-center justify-end gap-3 rounded-b-modal border-t border-border bg-surface px-5 py-4 sm:static sm:px-6">
          {isHost ? (
            <Button size="lg" onClick={onNext} disabled={busy} data-testid="next-round" autoFocus>
              {isLast ? 'Итоги игры' : 'Следующий раунд'} <IconArrowRight />
            </Button>
          ) : (
            <Button size="lg" variant="secondary" disabled data-testid="wait-host">
              <span className="h-2 w-2 animate-timer-pulse rounded-full bg-brand" />
              Ждём хоста…
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
