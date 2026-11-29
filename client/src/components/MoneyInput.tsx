import { forwardRef, useLayoutEffect, useRef, type KeyboardEvent } from 'react';
import { formatMoney, parseMoney } from '@debet/shared';
import { cn } from '@/lib/utils';

interface Props {
  value: number | null;
  onChange: (value: number | null) => void;
  disabled?: boolean;
  invalid?: boolean;
  onEnter?: () => void;
  'aria-label'?: string;
  className?: string;
}

/** Поле суммы с маской «1 234 567»: только цифры, разряды через пробел, курсор не прыгает. */
export const MoneyInput = forwardRef<HTMLInputElement, Props>(function MoneyInput(
  { value, onChange, disabled, invalid, onEnter, className, ...rest },
  forwardedRef,
) {
  const innerRef = useRef<HTMLInputElement | null>(null);
  const caretDigits = useRef<number | null>(null);
  const display = value === null ? '' : formatMoney(value);

  // Возвращаем курсор после того же количества цифр, что и до форматирования
  useLayoutEffect(() => {
    const el = innerRef.current;
    const digits = caretDigits.current;
    if (!el || digits === null || document.activeElement !== el) return;
    caretDigits.current = null;
    let pos = 0;
    let seen = 0;
    while (pos < display.length && seen < digits) {
      if (/\d/.test(display[pos])) seen++;
      pos++;
    }
    el.setSelectionRange(pos, pos);
  }, [display]);

  const setRefs = (el: HTMLInputElement | null) => {
    innerRef.current = el;
    if (typeof forwardedRef === 'function') forwardedRef(el);
    else if (forwardedRef) forwardedRef.current = el;
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && onEnter) {
      e.preventDefault();
      onEnter();
    }
  };

  return (
    <div className="relative">
      <input
        ref={setRefs}
        type="text"
        inputMode="numeric"
        autoComplete="off"
        placeholder="0"
        value={display}
        disabled={disabled}
        aria-label={rest['aria-label']}
        aria-invalid={invalid || undefined}
        onKeyDown={onKeyDown}
        onChange={(e) => {
          const raw = e.target.value;
          const caret = e.target.selectionStart ?? raw.length;
          caretDigits.current = raw.slice(0, caret).replace(/\D/g, '').length;
          onChange(parseMoney(raw));
        }}
        className={cn(
          'money h-10 w-full rounded-btn border bg-surface pl-3 pr-8 text-right text-money text-text',
          'transition-[border-color,box-shadow] duration-200 ease-ui placeholder:text-muted/60',
          'focus-visible:outline-none focus-visible:border-brand focus-visible:ring-2 focus-visible:ring-brand/25',
          'disabled:cursor-not-allowed disabled:opacity-70',
          invalid ? 'border-warning' : 'border-border',
          className,
        )}
      />
      <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[14px] text-muted">₽</span>
    </div>
  );
});
