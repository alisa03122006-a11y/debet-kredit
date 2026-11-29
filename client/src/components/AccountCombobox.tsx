import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { ACCOUNTS, ACCOUNT_GROUPS, getAccount, type Account } from '@debet/shared';
import { IconChevronDown, IconSearch } from './icons';
import { cn } from '@/lib/utils';

interface Props {
  value: string;
  onChange: (id: string) => void;
  /** Счёт, выбранный на другой стороне проводки — его нельзя выбрать здесь */
  exclude?: string;
  side: 'debit' | 'credit';
  disabled?: boolean;
  invalid?: boolean;
  'aria-label'?: string;
  align?: 'left' | 'right';
}

/** Выбор счёта: поиск по коду или названию, счета сгруппированы по типу. */
export function AccountCombobox({ value, onChange, exclude, side, disabled, invalid, align = 'left', ...rest }: Props) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const listId = useId();
  const selected = value ? getAccount(value) : undefined;

  const groups = useMemo(() => {
    const q = query.trim().toLowerCase();
    const match = (a: Account) =>
      a.id !== exclude &&
      (!q || a.id.toLowerCase().startsWith(q) || a.name.toLowerCase().includes(q));
    return ACCOUNT_GROUPS.map((g) => ({
      ...g,
      items: ACCOUNTS.filter((a) => g.types.includes(a.type) && match(a)),
    })).filter((g) => g.items.length > 0);
  }, [query, exclude]);
  const flat = useMemo(() => groups.flatMap((g) => g.items), [groups]);

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, [open]);

  useEffect(() => {
    if (open) {
      const idx = flat.findIndex((a) => a.id === value);
      setActive(idx >= 0 ? idx : 0);
      requestAnimationFrame(() => inputRef.current?.focus());
    } else {
      setQuery('');
    }
  }, [open]); // при открытии — выделяем выбранный счёт

  useEffect(() => {
    setActive((i) => Math.min(i, Math.max(0, flat.length - 1)));
  }, [flat.length]);

  useEffect(() => {
    if (!open) return;
    const el = listRef.current?.querySelector<HTMLElement>(`[data-index="${active}"]`);
    el?.scrollIntoView({ block: 'nearest' });
  }, [active, open]);

  const choose = (a: Account) => {
    onChange(a.id);
    setOpen(false);
    triggerRef.current?.focus();
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActive((i) => Math.min(flat.length - 1, i + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((i) => Math.max(0, i - 1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const a = flat[active];
      if (a) choose(a);
    } else if (e.key === 'Escape') {
      e.preventDefault();
      setOpen(false);
      triggerRef.current?.focus();
    } else if (e.key === 'Tab') {
      setOpen(false);
    }
  };

  const sideColor = side === 'debit' ? 'text-debit' : 'text-credit';

  return (
    <div ref={rootRef} className="relative min-w-0">
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        aria-label={rest['aria-label']}
        title={selected ? `${selected.id} · ${selected.name}` : undefined}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' || (e.key.length === 1 && /[\dа-яёa-z]/i.test(e.key))) {
            e.preventDefault();
            setOpen(true);
            if (e.key.length === 1) setQuery(e.key);
          }
        }}
        className={cn(
          'flex h-10 w-full items-center gap-2 rounded-btn border bg-surface px-3 text-left text-[15px]',
          'transition-[border-color,box-shadow] duration-200 ease-ui cursor-pointer',
          'focus-visible:outline-none focus-visible:border-brand focus-visible:ring-2 focus-visible:ring-brand/25',
          'disabled:cursor-not-allowed disabled:opacity-70',
          open ? 'border-brand ring-2 ring-brand/25' : invalid ? 'border-warning' : 'border-border hover:border-muted/60',
        )}
      >
        {selected ? (
          <>
            <span className={cn('money shrink-0 text-[14px]', sideColor)}>{selected.id}</span>
            <span className="truncate text-text">{selected.name}</span>
          </>
        ) : (
          <span className="truncate text-muted">Выберите счёт</span>
        )}
        <IconChevronDown className={cn('ml-auto shrink-0 text-muted transition-transform duration-200', open && 'rotate-180')} />
      </button>

      {open && (
        <div
          className={cn(
            'absolute top-full z-40 mt-1 w-[min(340px,calc(100vw-32px))] overflow-hidden rounded-card border border-border bg-surface shadow-lg animate-fade-in',
            align === 'right' ? 'right-0' : 'left-0',
          )}
        >
          <div className="flex items-center gap-2 border-b border-border px-3">
            <IconSearch className="shrink-0 text-muted" />
            <input
              ref={inputRef}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={onKeyDown}
              placeholder="Код или название счёта"
              role="combobox"
              aria-expanded="true"
              aria-controls={listId}
              aria-activedescendant={flat[active] ? `${listId}-${flat[active].id}` : undefined}
              aria-autocomplete="list"
              className="h-10 w-full bg-transparent text-[14px] text-text outline-none placeholder:text-muted"
            />
          </div>
          <div ref={listRef} id={listId} role="listbox" className="dk-scroll max-h-[300px] overflow-y-auto py-1">
            {flat.length === 0 && <div className="px-3 py-4 text-center text-small text-muted">Ничего не найдено</div>}
            {groups.map((g) => (
              <div key={g.key} role="group" aria-label={g.label}>
                <div className="sticky top-0 bg-surface px-3 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-wider text-muted">
                  {g.label}
                </div>
                {g.items.map((a) => {
                  const index = flat.indexOf(a);
                  const isActive = index === active;
                  const isSelected = a.id === value;
                  return (
                    <div
                      key={a.id}
                      id={`${listId}-${a.id}`}
                      role="option"
                      aria-selected={isSelected}
                      data-index={index}
                      onMouseEnter={() => setActive(index)}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => choose(a)}
                      className={cn(
                        'mx-1 flex cursor-pointer items-center gap-3 rounded-[6px] px-2 py-1.5 text-[14px]',
                        isActive ? 'bg-brand/10' : '',
                        isSelected && 'font-semibold',
                      )}
                    >
                      <span className={cn('money w-[60px] shrink-0 text-[13px]', sideColor)}>{a.id}</span>
                      <span className="truncate text-text">{a.name}</span>
                      {a.type === 'contra_asset' && (
                        <span className="ml-auto shrink-0 text-[11px] text-muted">контрактив</span>
                      )}
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
