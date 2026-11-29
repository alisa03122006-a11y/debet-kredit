import { useGame } from '@/store/game';
import { GameProvider } from '@/store/game';
import { LobbyScreen } from '@/screens/Lobby';
import { GameScreen } from '@/screens/Game';
import { FinalScreen } from '@/screens/Final';
import { Logo } from '@/components/Logo';
import { Button } from '@/components/ui/button';
import { IconAlert, IconInfo, IconX } from '@/components/icons';
import { cn } from '@/lib/utils';

function Router() {
  const { me, session, connected, playAgain } = useGame();

  // Есть сохранённая сессия, но состояние ещё не получено — подключаемся
  if (me && !session) {
    return (
      <div className="dk-lobby-bg flex min-h-screen flex-col items-center justify-center gap-6 px-4">
        <Logo />
        <p className="flex items-center gap-2 text-small text-muted" role="status">
          <span className="h-2 w-2 animate-timer-pulse rounded-full bg-brand" />
          {connected ? 'Загружаем комнату…' : 'Подключаемся к серверу…'}
        </p>
        <Button variant="ghost" size="sm" onClick={playAgain}>
          Отменить и выйти
        </Button>
      </div>
    );
  }

  if (!me || !session || session.phase === 'lobby') return <LobbyScreen key="lobby" />;
  if (session.phase === 'finished') return <FinalScreen key="final" />;
  return <GameScreen key="game" />;
}

function ConnectionBanner() {
  const { me, session, connected } = useGame();
  if (!me || !session || connected) return null;
  return (
    <div
      role="status"
      className="fixed inset-x-0 top-0 z-[60] flex items-center justify-center gap-2 bg-warning px-4 py-1.5 text-[13px] font-semibold text-white"
    >
      <span className="h-2 w-2 animate-timer-pulse rounded-full bg-white" />
      Связь с сервером потеряна — переподключаемся…
    </div>
  );
}

function Toast() {
  const { notice, dismissNotice } = useGame();
  if (!notice) return null;
  const isError = notice.tone === 'error';
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-6 z-[70] flex justify-center px-4">
      <div
        key={notice.id}
        role="alert"
        className={cn(
          'pointer-events-auto flex max-w-md items-start gap-3 rounded-card border bg-surface px-4 py-3 text-small shadow-lg animate-fade-up',
          isError ? 'border-error/40' : 'border-border',
        )}
      >
        {isError ? <IconAlert className="mt-0.5 shrink-0 text-error" /> : <IconInfo className="mt-0.5 shrink-0 text-brand" />}
        <span className="flex-1 text-text">{notice.text}</span>
        <button type="button" onClick={dismissNotice} aria-label="Закрыть" className="cursor-pointer text-muted hover:text-text">
          <IconX />
        </button>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <GameProvider>
      <ConnectionBanner />
      <Router />
      <Toast />
    </GameProvider>
  );
}
