import { cn } from '@/lib/utils';

/** Логотип: две зеркальные половины — синяя «ДЕБЕТ» и красная «КРЕДИТ», между ними «=». */
export function Logo({ className }: { className?: string }) {
  return (
    <div className={cn('flex items-stretch select-none', className)} aria-label="ДЕБЕТ = КРЕДИТ" role="img">
      <div className="flex items-center rounded-l-[10px] bg-debit pl-4 pr-5 py-2.5 text-white">
        <span className="text-[20px] font-bold tracking-[0.14em]">ДЕБЕТ</span>
      </div>
      <div className="relative flex w-0 items-center justify-center">
        <div className="absolute inset-y-0 left-1/2 w-px -translate-x-1/2 bg-surface" />
        <div className="absolute left-1/2 top-1/2 z-10 flex h-8 w-8 shrink-0 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 border-surface bg-text text-[18px] font-bold leading-none text-surface shadow-sm">
          =
        </div>
      </div>
      <div className="flex items-center rounded-r-[10px] bg-credit pl-5 pr-4 py-2.5 text-white">
        <span className="text-[20px] font-bold tracking-[0.14em]">КРЕДИТ</span>
      </div>
    </div>
  );
}

/** Минимальный логотип для верхней панели. */
export function LogoMini({ className }: { className?: string }) {
  return (
    <div className={cn('flex items-stretch select-none', className)} aria-label="ДЕБЕТ = КРЕДИТ" role="img">
      <div className="flex h-8 w-8 items-center justify-center rounded-l-[8px] bg-debit text-[15px] font-bold text-white">Д</div>
      <div className="flex h-8 w-5 items-center justify-center border-y border-border bg-surface text-[15px] font-bold text-text">=</div>
      <div className="flex h-8 w-8 items-center justify-center rounded-r-[8px] bg-credit text-[15px] font-bold text-white">К</div>
    </div>
  );
}
