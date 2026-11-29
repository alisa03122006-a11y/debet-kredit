import { cn } from '@/lib/utils';

interface ProgressProps {
  value: number; // 0..100
  className?: string;
  barClassName?: string;
  label?: string;
}

export function Progress({ value, className, barClassName, label }: ProgressProps) {
  const v = Math.max(0, Math.min(100, value));
  return (
    <div
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(v)}
      aria-label={label}
      className={cn('h-2 w-full overflow-hidden rounded-full bg-border/70', className)}
    >
      <div
        className={cn('h-full rounded-full bg-brand transition-[width] duration-300 ease-ui', barClassName)}
        style={{ width: `${v}%` }}
      />
    </div>
  );
}
