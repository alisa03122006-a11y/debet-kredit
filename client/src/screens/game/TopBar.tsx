import { Avatar } from '@/components/Avatar';
import { IconClock, IconCoins } from '@/components/icons';
import { LogoMini } from '@/components/Logo';
import { ThemeToggle } from '@/components/ThemeToggle';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';

interface TopBarProps {
  round: number;
  totalRounds: number;
  levelName: string;
  remainingMs: number;
  timerActive: boolean;
  playerName: string;
  playerColor: string;
  tokens: number;
}

export function formatClock(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

export function TopBar(p: TopBarProps) {
  const seconds = Math.ceil(Math.max(0, p.remainingMs) / 1000);
  const tone = !p.timerActive ? 'muted' : seconds > 60 ? 'ok' : seconds > 15 ? 'warn' : 'danger';

  return (
    <header className="sticky top-0 z-30 h-16 border-b border-border bg-surface/95 backdrop-blur supports-[backdrop-filter]:bg-surface/85">
      <div className="mx-auto grid h-full max-w-[1600px] grid-cols-[1fr_auto_1fr] items-center gap-3 px-4 sm:px-6">
        <div className="flex items-center">
          <LogoMini />
        </div>

        <div className="flex items-center gap-2 sm:gap-3">
          <span className="whitespace-nowrap text-[15px] font-semibold sm:text-[17px]" data-testid="game-round">
            Раунд {p.round} / {p.totalRounds}
          </span>
          <Badge variant="brand" className="hidden sm:inline-flex" data-testid="level-badge">
            {p.levelName}
          </Badge>
        </div>

        <div className="flex items-center justify-end gap-2 sm:gap-4">
          <div
            data-testid="timer"
            aria-label="Оставшееся время"
            className={cn(
              'money flex items-center gap-1.5 rounded-btn px-2 py-1 text-[20px] leading-7 sm:text-[24px]',
              tone === 'ok' && 'text-success',
              tone === 'warn' && 'text-warning',
              tone === 'danger' && 'text-error animate-timer-pulse',
              tone === 'muted' && 'text-muted',
            )}
          >
            <IconClock size={18} className="hidden sm:block" />
            {formatClock(p.remainingMs)}
          </div>
          <div
            className="hidden items-center gap-1.5 rounded-full border border-border bg-bg px-2.5 py-1 sm:flex"
            title="Жетоны точности"
            data-testid="tokens"
          >
            <IconCoins className="text-warning" />
            <span className="money text-[14px]">{p.tokens}</span>
          </div>
          <Avatar name={p.playerName} color={p.playerColor} size="sm" />
          <ThemeToggle className="hidden md:inline-flex" />
        </div>
      </div>
    </header>
  );
}
