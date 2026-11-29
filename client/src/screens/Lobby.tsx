import { useState, type FormEvent } from 'react';
import { MAX_PLAYERS, MIN_PLAYERS, ROUND_DURATION_MS, TOTAL_ROUNDS, pluralize } from '@debet/shared';
import { Avatar } from '@/components/Avatar';
import { IconCheck, IconCopy, IconLogOut, IconUsers } from '@/components/icons';
import { Logo } from '@/components/Logo';
import { ThemeToggle } from '@/components/ThemeToggle';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input, Label } from '@/components/ui/input';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { SOLO_ONLY } from '@/lib/mode';
import { codeFromUrl, storage } from '@/lib/storage';
import { cn } from '@/lib/utils';
import { useGame } from '@/store/game';

export function LobbyScreen() {
  const { me, session } = useGame();
  return (
    <div className="dk-lobby-bg flex min-h-screen items-center justify-center px-4 py-10">
      <div className="w-full max-w-[480px] animate-screen-in">
        <div className="rounded-modal border border-border bg-surface p-6 shadow-lg sm:p-8">
          <div className="-mt-2 -mr-2 flex justify-end sm:-mt-4 sm:-mr-4">
            <ThemeToggle />
          </div>
          <div className="flex flex-col items-center gap-3 pb-6 text-center">
            <Logo />
            <p className="text-small text-muted">Онлайн-игра по бухгалтерскому учёту</p>
          </div>
          {me && session ? <WaitingRoom /> : SOLO_ONLY ? <SoloEntry /> : <EntryForms />}
        </div>
        <p className="mt-4 text-center text-[13px] text-muted">
          {TOTAL_ROUNDS} раундов · {ROUND_DURATION_MS / 60000} минут на раунд · 3 операции в каждом
        </p>
      </div>
    </div>
  );
}

/** Сборка «только одиночная игра»: имя и кнопка старта, плюс коротко о правилах. */
function SoloEntry() {
  const { playSolo } = useGame();
  const [name, setName] = useState(() => storage.loadName());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return setError('Введите имя');
    setBusy(true);
    setError('');
    try {
      await playSolo(name.trim());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не получилось');
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-6">
      <form className="flex flex-col gap-4" onSubmit={onSubmit}>
        <div>
          <Label htmlFor="solo-name">Ваше имя</Label>
          <Input
            id="solo-name"
            value={name}
            maxLength={24}
            autoComplete="nickname"
            placeholder="Например, Анна"
            onChange={(e) => setName(e.target.value)}
            autoFocus
          />
        </div>
        <Button type="submit" size="lg" disabled={busy} data-testid="solo-start">
          {busy ? 'Начинаем…' : 'Начать игру'}
        </Button>
        {error && (
          <p role="alert" className="-mt-1 text-small text-error">
            {error}
          </p>
        )}
      </form>
      <div className="rounded-card border border-border bg-bg p-4 text-[14px] leading-5 text-muted">
        <p className="mb-2 font-semibold text-text">Как играть</p>
        <ol className="flex list-decimal flex-col gap-1.5 pl-5">
          <li>В каждом раунде три хозяйственные операции и 5 минут.</li>
          <li>Для каждой выберите счёт дебета, счёт кредита, введите сумму и нажмите «Провести».</li>
          <li>Справа живой баланс: активы всегда равны пассивам.</li>
          <li>В 4-м раунде ловушки: исправьте ошибку стажёра.</li>
          <li>За верную операцию 2 жетона, за частично верную 1. Максимум 48.</li>
        </ol>
      </div>
    </div>
  );
}

function EntryForms() {
  const { createRoom, joinRoom, playSolo } = useGame();
  const initialCode = codeFromUrl();
  const [tab, setTab] = useState(initialCode ? 'join' : 'create');
  const [name, setName] = useState(() => storage.loadName());
  const [code, setCode] = useState(initialCode);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError('');
    try {
      await fn();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не получилось');
    } finally {
      setBusy(false);
    }
  };

  const onCreate = (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return setError('Введите имя');
    void run(() => createRoom(name.trim()));
  };
  const onJoin = (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return setError('Введите имя');
    if (code.trim().length < 6) return setError('Код комнаты — 6 символов');
    void run(() => joinRoom(code, name.trim()));
  };
  const onSolo = () => {
    if (!name.trim()) return setError('Введите имя');
    void run(() => playSolo(name.trim()));
  };

  const nameField = (id: string) => (
    <div>
      <Label htmlFor={id}>Ваше имя</Label>
      <Input
        id={id}
        value={name}
        maxLength={24}
        autoComplete="nickname"
        placeholder="Например, Анна"
        onChange={(e) => setName(e.target.value)}
        autoFocus
      />
    </div>
  );

  return (
    <Tabs
      value={tab}
      onValueChange={(v) => {
        setTab(v);
        setError('');
      }}
    >
      <TabsList>
        <TabsTrigger value="create">Создать комнату</TabsTrigger>
        <TabsTrigger value="join">Войти по коду</TabsTrigger>
      </TabsList>

      <TabsContent value="create">
        <form className="flex flex-col gap-4" onSubmit={onCreate}>
          {nameField('create-name')}
          <Button type="submit" size="lg" disabled={busy}>
            {busy ? 'Создаём…' : 'Создать комнату'}
          </Button>
        </form>
      </TabsContent>

      <TabsContent value="join">
        <form className="flex flex-col gap-4" onSubmit={onJoin}>
          {nameField('join-name')}
          <div>
            <Label htmlFor="join-code">Код комнаты</Label>
            <Input
              id="join-code"
              value={code}
              maxLength={6}
              autoComplete="off"
              spellCheck={false}
              placeholder="ABC123"
              className="money uppercase tracking-[0.3em] placeholder:tracking-[0.3em]"
              onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
            />
          </div>
          <Button type="submit" size="lg" disabled={busy}>
            {busy ? 'Входим…' : 'Войти'}
          </Button>
        </form>
      </TabsContent>

      {error && (
        <p role="alert" className="-mt-2 text-small text-error">
          {error}
        </p>
      )}

      <div className="flex items-center gap-3 text-[13px] text-muted" aria-hidden="true">
        <span className="h-px flex-1 bg-border" />
        или
        <span className="h-px flex-1 bg-border" />
      </div>
      <Button variant="outline" size="lg" onClick={onSolo} disabled={busy} data-testid="solo-start">
        Играть одному
      </Button>
    </Tabs>
  );
}

function WaitingRoom() {
  const { me, session, startGame, leave, connected } = useGame();
  const [copied, setCopied] = useState<'code' | 'link' | null>(null);
  const [starting, setStarting] = useState(false);
  if (!me || !session) return null;

  const isHost = session.hostId === me.playerId;
  const players = session.players;
  const enough = players.length >= MIN_PLAYERS;

  const copy = async (what: 'code' | 'link') => {
    const text = what === 'code' ? session.code : `${window.location.origin}/?code=${session.code}`;
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // Без доступа к буферу (http, старый браузер) — выделяем вручную
      const ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
    }
    setCopied(what);
    setTimeout(() => setCopied(null), 1600);
  };

  const onStart = async () => {
    setStarting(true);
    await startGame();
    setStarting(false);
  };

  return (
    <div className="flex flex-col gap-6 animate-fade-in">
      <div className="flex flex-col items-center gap-2 rounded-card border border-border bg-bg px-4 py-5">
        <span className="text-small text-muted">Код комнаты</span>
        <div className="flex items-center gap-3">
          <span data-testid="room-code" className="money select-all text-[40px] leading-[48px] tracking-[0.18em] text-text">
            {session.code}
          </span>
          <Button
            variant="outline"
            size="icon"
            onClick={() => copy('code')}
            aria-label="Копировать код"
            title="Копировать код"
          >
            {copied === 'code' ? <IconCheck className="text-success" /> : <IconCopy />}
          </Button>
        </div>
        <button
          type="button"
          onClick={() => copy('link')}
          className="cursor-pointer text-[13px] font-medium text-brand hover:underline"
        >
          {copied === 'link' ? 'Ссылка скопирована' : 'Скопировать ссылку-приглашение'}
        </button>
      </div>

      <div>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="flex items-center gap-2 text-small text-text">
            <IconUsers className="text-muted" /> Игроки
          </h2>
          <span className="text-[13px] text-muted">
            {players.length} из {MAX_PLAYERS}
          </span>
        </div>
        <ul className="flex flex-col gap-2" data-testid="players">
          {players.map((p, i) => (
            <li
              key={p.id}
              className="flex items-center gap-3 rounded-btn border border-border px-3 py-2 animate-fade-up"
              style={{ animationDelay: `${i * 60}ms` }}
            >
              <Avatar name={p.name} color={p.color} dimmed={!p.connected} />
              <span className={cn('flex-1 truncate font-medium', !p.connected && 'text-muted')}>
                {p.name}
                {p.id === me.playerId && <span className="text-muted"> (вы)</span>}
              </span>
              {p.isHost && <Badge variant="brand">хост</Badge>}
              <span
                className={cn('h-2 w-2 rounded-full', p.connected ? 'bg-success' : 'bg-border')}
                title={p.connected ? 'в сети' : 'не в сети'}
              />
            </li>
          ))}
        </ul>
      </div>

      {isHost ? (
        <div className="flex flex-col gap-2">
          <Button size="lg" onClick={onStart} disabled={!enough || starting || !connected} data-testid="start-game">
            {starting ? 'Запускаем…' : players.length === 1 ? 'Начать одному' : 'Начать игру'}
          </Button>
          {!enough ? (
            <p className="text-center text-[13px] text-muted">
              Нужно минимум {MIN_PLAYERS} {pluralize(MIN_PLAYERS, 'игрок', 'игрока', 'игроков')} — отправьте код другу
            </p>
          ) : (
            players.length === 1 && (
              <p className="text-center text-[13px] text-muted">
                Можно начать одному или подождать, пока по коду войдут другие
              </p>
            )
          )}
        </div>
      ) : (
        <div className="flex items-center justify-center gap-2 rounded-btn bg-bg py-3 text-small text-muted">
          <span className="h-2 w-2 animate-timer-pulse rounded-full bg-brand" />
          Ждём, пока хост начнёт игру…
        </div>
      )}

      <button
        type="button"
        onClick={() => void leave()}
        className="mx-auto flex cursor-pointer items-center gap-1.5 text-[13px] text-muted hover:text-text"
      >
        <IconLogOut size={14} /> Выйти из комнаты
      </button>
    </div>
  );
}
