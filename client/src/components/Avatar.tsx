import { cn, initials } from '@/lib/utils';

interface AvatarProps {
  name: string;
  color: string;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
  dimmed?: boolean;
}

const SIZES = {
  sm: 'h-7 w-7 text-[11px]',
  md: 'h-9 w-9 text-[13px]',
  lg: 'h-12 w-12 text-[16px]',
};

export function Avatar({ name, color, size = 'md', className, dimmed }: AvatarProps) {
  return (
    <div
      title={name}
      className={cn(
        'inline-flex shrink-0 items-center justify-center rounded-full font-semibold text-white ring-2 ring-surface',
        SIZES[size],
        dimmed && 'opacity-40 grayscale',
        className,
      )}
      style={{ backgroundColor: color }}
    >
      {initials(name)}
    </div>
  );
}
