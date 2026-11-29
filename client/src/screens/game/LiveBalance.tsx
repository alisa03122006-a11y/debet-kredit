import { formatMoney, type BalanceStatus } from '@debet/shared';
import { IconCircleCheck, IconAlert, IconInfo } from '@/components/icons';
import { useCountUp } from '@/hooks/useCountUp';
import { cn } from '@/lib/utils';

interface Props {
  status: BalanceStatus;
  /** Статус на начало раунда — для «изменение за раунд» */
  roundStart: BalanceStatus;
  /** Увеличивается после каждой проводки — галочка пульсирует один раз */
  pulseKey: number;
}

function Money({ value, className, testId }: { value: number; className?: string; testId?: string }) {
  const shown = useCountUp(value, 300);
  return (
    <span className={cn('money', className)} data-testid={testId} data-value={Math.round(value)}>
      {formatMoney(shown)}
    </span>
  );
}

function Change({ value }: { value: number }) {
  if (Math.abs(value) < 0.5) return <span className="text-[12px] text-muted">без изменений за раунд</span>;
  return (
    <span className="text-[12px] text-muted">
      <span className={cn('money', value > 0 ? 'text-success' : 'text-error')}>{formatMoney(value, { sign: true })}</span>{' '}
      за раунд
    </span>
  );
}

export function LiveBalance({ status, roundStart, pulseKey }: Props) {
  const balanced = Math.abs(status.delta) < 0.01;
  const max = Math.max(status.assets, status.passives, 1);
  const profitTone = status.profit > 0 ? 'text-success' : status.profit < 0 ? 'text-error' : 'text-text';

  return (
    <section aria-labelledby="balance-title" className="flex flex-col gap-4">
      <h2 id="balance-title" className="text-h2">
        Баланс
      </h2>

      <div className="flex flex-col gap-3 rounded-card border border-border bg-surface p-5 shadow-sm">
        <div className="rounded-btn border-l-4 border-debit bg-debit/5 px-4 py-3">
          <div className="text-small text-muted">Активы</div>
          <Money value={status.assets} className="block text-[26px] leading-9 text-debit" testId="assets" />
          <Change value={status.assets - roundStart.assets} />
        </div>

        <div className="rounded-btn border-l-4 border-credit bg-credit/5 px-4 py-3">
          <div className="text-small text-muted">Пассивы</div>
          <Money value={status.passives} className="block text-[26px] leading-9 text-credit" testId="passives" />
          <div className="mt-1 flex flex-col gap-0.5 text-[12px] text-muted">
            <span className="flex justify-between gap-2">
              Обязательства <Money value={status.liabilities} className="text-text" />
            </span>
            <span className="flex justify-between gap-2">
              Капитал <Money value={status.equity} className="text-text" />
            </span>
            <span className="flex justify-between gap-2">
              Прибыль периода <Money value={status.profit} className="text-text" />
            </span>
          </div>
        </div>

        <div className="rounded-btn border-l-4 border-border bg-bg px-4 py-3">
          <div className="text-small text-muted">Прибыль</div>
          <Money value={status.profit} className={cn('block text-[22px] leading-8', profitTone)} testId="profit" />
          <Change value={status.profit - roundStart.profit} />
        </div>

        <div className="my-1 h-px bg-border" role="separator" />

        <div role="status" aria-live="polite" data-testid="balance-status">
          {balanced ? (
            <p className="flex items-center gap-2 font-semibold text-success">
              <IconCircleCheck key={pulseKey} size={22} className="animate-pulse-once" />
              Баланс сходится
            </p>
          ) : (
            <p className="flex items-center gap-2 font-semibold text-error">
              <IconAlert size={20} />
              Расхождение <span className="money">{formatMoney(status.delta, { sign: true })} ₽</span>
            </p>
          )}
        </div>

        <div className="flex flex-col gap-2" aria-label="Активы и пассивы">
          <div className="flex items-center gap-2">
            <span className="w-16 text-[12px] text-muted">Активы</span>
            <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-border/60">
              <div
                className="h-full rounded-full bg-debit transition-[width] duration-300 ease-ui"
                style={{ width: `${(Math.max(0, status.assets) / max) * 100}%` }}
              />
            </div>
          </div>
          <div className="flex items-center gap-2">
            <span className="w-16 text-[12px] text-muted">Пассивы</span>
            <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-border/60">
              <div
                className="h-full rounded-full bg-credit transition-[width] duration-300 ease-ui"
                style={{ width: `${(Math.max(0, status.passives) / max) * 100}%` }}
              />
            </div>
          </div>
        </div>

        <p className="flex items-start gap-1.5 text-[12px] leading-4 text-muted">
          <IconInfo size={13} className="mt-px shrink-0" />
          С учётом начального сальдо ООО «Дебет» и ваших проводок прошлых раундов. Пересчитывается после каждой проводки.
        </p>
      </div>
    </section>
  );
}
