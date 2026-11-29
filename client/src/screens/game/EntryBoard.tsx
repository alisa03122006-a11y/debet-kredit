import { accountLabel, formatMoney, type PublicCard } from '@debet/shared';
import { AccountCombobox } from '@/components/AccountCombobox';
import { MoneyInput } from '@/components/MoneyInput';
import { IconAlert, IconCheck, IconPlus, IconTrash, IconWrench } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { rowHint, rowState, sameRows, type CardDraft, type DraftRow } from './model';

interface Props {
  card: PublicCard;
  draft: CardDraft;
  index: number;
  total: number;
  locked: boolean;
  saving: boolean;
  showErrors: boolean;
  onChangeRow: (rowId: string, patch: Partial<DraftRow>) => void;
  onAddRow: () => void;
  onRemoveRow: (rowId: string) => void;
  onPost: () => void;
}

export function EntryBoard({
  card,
  draft,
  index,
  total,
  locked,
  saving,
  showErrors,
  onChangeRow,
  onAddRow,
  onRemoveRow,
  onPost,
}: Props) {
  const isTrap = card.kind === 'trap';
  const posted = Boolean(draft.posted);
  const unchanged = posted && sameRows(draft.rows, draft.posted);
  const filledRows = draft.rows.filter((r) => rowState(r) !== 'empty');
  const hasIncomplete = draft.rows.some((r) => rowState(r) === 'incomplete');
  const sumTotal = filledRows.reduce((s, r) => s + (r.amount ?? 0), 0);
  // Незаполненные строки не блокируют кнопку: по нажатию они подсветятся с подсказкой
  const canPost = !locked && !saving && filledRows.length > 0 && !unchanged;

  const actionLabel = saving
    ? 'Сохраняем…'
    : unchanged
      ? isTrap
        ? 'Исправлено'
        : 'Проведено'
      : posted
        ? isTrap
          ? 'Исправить заново'
          : 'Провести изменения'
        : isTrap
          ? 'Исправить'
          : 'Провести';

  return (
    <section aria-labelledby="board-title" className="flex min-w-0 flex-col gap-5">
      <div className="@container rounded-card border border-border bg-surface p-5 shadow-sm sm:p-6" key={card.id}>
        <div className="mb-2 flex items-center gap-2 text-small text-muted">
          <span className="money">{card.id}</span>
          <span>·</span>
          <span>
            операция {index + 1} из {total}
          </span>
        </div>
        <h2 id="board-title" className="text-[20px] font-semibold leading-7 text-text sm:text-[22px] sm:leading-8">
          {card.text}
        </h2>

        {isTrap && (
          <div className="mt-5 rounded-card border border-error/30 bg-error/8 p-4" data-testid="trap-block">
            <p className="mb-2 flex items-center gap-2 text-small font-semibold text-error">
              <IconAlert /> Обнаружена ошибка
            </p>
            <p className="mb-2 text-[14px] text-muted">Стажёр уже провёл эту операцию так:</p>
            <ul className="flex flex-col gap-1">
              {card.givenEntries.map((g, i) => (
                <li key={i} className="flex flex-wrap items-baseline gap-x-3 gap-y-1 italic text-text">
                  <span>
                    <span className="font-semibold not-italic text-debit">Дт</span> {accountLabel(g.debit)}
                  </span>
                  <span>
                    <span className="font-semibold not-italic text-credit">Кт</span> {accountLabel(g.credit)}
                  </span>
                  <span className="money ml-auto not-italic">{formatMoney(g.amount)} ₽</span>
                </li>
              ))}
            </ul>
            <p className="mt-3 text-[13px] text-muted">
              Внесите корректирующие записи: сторно ошибки (обратная проводка) и верную запись — или одну
              дополнительную, если ошибка только в сумме.
            </p>
          </div>
        )}

        <div className="mt-6">
          <div className="mb-2 flex items-center gap-2">
            {isTrap ? <IconWrench className="text-muted" /> : null}
            <h3 className="text-small text-muted">{isTrap ? 'Корректирующие записи' : 'Проводки'}</h3>
          </div>

          <div className="hidden grid-cols-[minmax(0,1fr)_minmax(0,1fr)_150px_40px] gap-3 px-1 pb-2 text-[12px] font-semibold uppercase tracking-wider @xl:grid">
            <span className="text-debit">Дебет</span>
            <span className="text-credit">Кредит</span>
            <span className="text-right text-muted">Сумма</span>
            <span />
          </div>

          <div className="grid grid-cols-2 gap-2 px-1 pb-1.5 text-[12px] font-semibold uppercase tracking-wider @xl:hidden">
            <span className="text-debit">Дебет</span>
            <span className="text-credit">Кредит</span>
          </div>

          <div className="flex flex-col gap-2" data-testid="entry-rows">
            {draft.rows.map((row, i) => {
              const state = rowState(row);
              const hint = rowHint(row);
              const warn = state === 'incomplete' && (showErrors || (row.amount !== null && (row.debit === '' || row.credit === '')));
              return (
                <div
                  key={row.id}
                  data-testid="entry-row"
                  className={cn(
                    'rounded-btn p-1 transition-colors duration-200 ease-ui',
                    warn && 'bg-warning/10 ring-1 ring-warning/40',
                  )}
                >
                  <div className="grid grid-cols-2 gap-2 @xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_150px_40px] @xl:gap-3">
                    <AccountCombobox
                      side="debit"
                      value={row.debit}
                      exclude={row.credit}
                      onChange={(id) => onChangeRow(row.id, { debit: id })}
                      disabled={locked}
                      invalid={warn && !row.debit}
                      aria-label={`Дебет, строка ${i + 1}`}
                    />
                    <AccountCombobox
                      side="credit"
                      value={row.credit}
                      exclude={row.debit}
                      onChange={(id) => onChangeRow(row.id, { credit: id })}
                      disabled={locked}
                      invalid={warn && !row.credit}
                      align="right"
                      aria-label={`Кредит, строка ${i + 1}`}
                    />
                    <div className="col-span-2 grid grid-cols-[minmax(0,1fr)_40px] gap-2 @xl:contents">
                    <MoneyInput
                      value={row.amount}
                      onChange={(amount) => onChangeRow(row.id, { amount })}
                      disabled={locked}
                      invalid={warn && !(row.amount && row.amount > 0)}
                      onEnter={canPost && !hasIncomplete ? onPost : undefined}
                      aria-label={`Сумма, строка ${i + 1}`}
                    />
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-10 w-10 text-muted hover:text-error"
                      onClick={() => onRemoveRow(row.id)}
                      disabled={locked || (draft.rows.length === 1 && state === 'empty')}
                      aria-label={`Удалить строку ${i + 1}`}
                      title="Удалить строку"
                    >
                      <IconTrash />
                    </Button>
                    </div>
                  </div>
                  {warn && hint && (
                    <p className="px-2 pt-1.5 text-[13px] font-medium text-warning" role="status">
                      {hint}
                    </p>
                  )}
                </div>
              );
            })}
          </div>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
            <Button variant="ghost" size="sm" onClick={onAddRow} disabled={locked || draft.rows.length >= 12} data-testid="add-row">
              <IconPlus /> Добавить строку
            </Button>
            {filledRows.length > 1 && (
              <span className="text-small text-muted">
                Итого: <span className="money text-text">{formatMoney(sumTotal)} ₽</span>
              </span>
            )}
          </div>
        </div>

        <div className="mt-6 flex flex-col-reverse items-stretch gap-3 border-t border-border pt-5 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-[13px] text-muted">
            {locked
              ? 'Ввод закрыт'
              : unchanged
                ? 'Проводка учтена в балансе. Можно изменить и провести заново до конца раунда.'
                : 'Enter в поле суммы — провести'}
          </p>
          <Button
            size="lg"
            variant={unchanged ? 'success' : 'default'}
            onClick={onPost}
            disabled={!canPost}
            data-testid="post-button"
            className="sm:min-w-[200px]"
          >
            {unchanged ? <IconCheck /> : isTrap ? <IconWrench /> : null}
            {actionLabel}
          </Button>
        </div>
      </div>
    </section>
  );
}
