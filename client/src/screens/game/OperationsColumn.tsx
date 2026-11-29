import { useState } from 'react';
import type { PlayerPublic, PublicCard } from '@debet/shared';
import { IconAlert, IconCheck, IconFlag } from '@/components/icons';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Progress } from '@/components/ui/progress';
import { cn } from '@/lib/utils';
import type { Drafts } from './model';

interface Props {
  cards: PublicCard[];
  drafts: Drafts;
  activeId: string;
  onSelect: (id: string) => void;
  round: number;
  locked: boolean;
  meDone: boolean;
  players: PlayerPublic[];
  myId: string;
  onFinishEarly: () => void;
}

export function OperationsColumn({
  cards,
  drafts,
  activeId,
  onSelect,
  round,
  locked,
  meDone,
  players,
  myId,
  onFinishEarly,
}: Props) {
  const [confirming, setConfirming] = useState(false);
  const postedCount = cards.filter((c) => drafts[c.id]?.posted).length;
  const waitingFor = players.filter((p) => p.connected && !p.done && p.id !== myId);

  return (
    <section aria-labelledby="ops-title" className="flex flex-col gap-4">
      <h2 id="ops-title" className="text-h2">
        Операции
      </h2>

      <div className="flex flex-col gap-3" key={round}>
        {cards.map((card, i) => {
          const active = card.id === activeId;
          const posted = Boolean(drafts[card.id]?.posted);
          return (
            <button
              key={card.id}
              type="button"
              onClick={() => onSelect(card.id)}
              data-testid={`op-card-${i}`}
              aria-current={active ? 'true' : undefined}
              style={{ animationDelay: `${i * 80}ms` }}
              className={cn(
                'dk-lift animate-fade-up cursor-pointer rounded-card bg-surface p-4 text-left shadow-sm',
                'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand',
                active ? 'border-2 border-brand shadow-md' : 'border border-border opacity-60 hover:opacity-90',
                !active && 'm-px',
              )}
            >
              <div className="mb-1.5 flex items-center gap-2">
                <span className="money text-[12px] text-muted">{card.id}</span>
                {card.kind === 'trap' && (
                  <Badge variant="error" className="px-2 py-0 text-[11px]">
                    <IconAlert size={11} /> ошибка
                  </Badge>
                )}
                {posted && (
                  <Badge variant="success" className="ml-auto px-2 py-0 text-[11px]">
                    <IconCheck size={11} /> {card.kind === 'trap' ? 'исправлено' : 'проведено'}
                  </Badge>
                )}
              </div>
              <p className="text-body text-text">{card.text}</p>
            </button>
          );
        })}
      </div>

      <div className="rounded-card border border-border bg-surface p-4">
        <div className="mb-2 flex items-center justify-between text-small">
          <span className="text-muted">Проведено</span>
          <span className="money text-text" data-testid="posted-count">
            {postedCount} из {cards.length}
          </span>
        </div>
        <Progress value={(postedCount / Math.max(1, cards.length)) * 100} label="Проведено операций" />
      </div>

      {meDone ? (
        <div className="rounded-card border border-border bg-surface p-4 text-small animate-fade-in" data-testid="done-box">
          <p className="flex items-center gap-2 font-semibold text-text">
            <IconFlag className="text-brand" /> Вы завершили раунд
          </p>
          <p className="mt-1 text-muted">
            {waitingFor.length > 0
              ? `Ждём: ${waitingFor.map((p) => p.name).join(', ')}`
              : 'Подводим итоги…'}
          </p>
        </div>
      ) : confirming ? (
        <div className="flex flex-col gap-2 rounded-card border border-warning/50 bg-warning/5 p-4 text-small animate-fade-in">
          <p className="text-text">
            Не все операции проведены — они не принесут жетонов. Завершить раунд?
          </p>
          <div className="flex gap-2">
            <Button
              size="sm"
              variant="default"
              onClick={() => {
                setConfirming(false);
                onFinishEarly();
              }}
            >
              Завершить
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setConfirming(false)}>
              Отмена
            </Button>
          </div>
        </div>
      ) : (
        <Button
          variant="outline"
          disabled={locked}
          data-testid="finish-early"
          onClick={() => (postedCount < cards.length ? setConfirming(true) : onFinishEarly())}
        >
          <IconFlag /> Завершить раунд досрочно
        </Button>
      )}
    </section>
  );
}
