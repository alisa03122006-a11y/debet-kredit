import { useCallback, useEffect, useMemo, useState } from 'react';
import { OPENING_ENTRIES, getBalanceStatusForEntries } from '@debet/shared';
import { IconLoader } from '@/components/icons';
import { useNow } from '@/hooks/useNow';
import { useGame } from '@/store/game';
import { EntryBoard } from './game/EntryBoard';
import { LiveBalance } from './game/LiveBalance';
import { initDrafts, newRow, postedEntries, rowState, type DraftRow, type Drafts } from './game/model';
import { OperationsColumn } from './game/OperationsColumn';
import { TopBar } from './game/TopBar';
import { RoundResultsModal } from './RoundResults';

export function GameScreen() {
  const { session, me } = useGame();
  if (!session || !me) return null;
  return (
    <div className="min-h-screen bg-bg animate-screen-in">
      <RoundBoard key={`${session.round}`} />
      {session.phase === 'checking' && <CheckingOverlay round={session.round} />}
      {session.phase === 'results' && <RoundResultsModal />}
    </div>
  );
}

function RoundBoard() {
  const { session, me, clockOffset, submitEntries, finishRoundEarly, showNotice } = useGame();
  const cards = session!.cards;
  const [drafts, setDrafts] = useState<Drafts>(() => initDrafts(cards, session!.myEntries));
  const [activeId, setActiveId] = useState<string>(
    () => cards.find((c) => !(session!.myEntries ?? []).some((e) => e.cardId === c.id))?.id ?? cards[0]?.id ?? '',
  );
  const [saving, setSaving] = useState(false);
  const [showErrors, setShowErrors] = useState(false);
  const [pulseKey, setPulseKey] = useState(0);

  // Карточки могли прийти позже (переподключение) — дополняем черновики
  const myEntries = session!.myEntries;
  useEffect(() => {
    setDrafts((d) => {
      const missing = cards.filter((c) => !d[c.id]);
      if (missing.length === 0) return d;
      return { ...d, ...initDrafts(missing, myEntries) };
    });
    if (!activeId && cards[0]) setActiveId(cards[0].id);
  }, [cards, activeId, myEntries]);

  const playing = session!.phase === 'playing';
  const now = useNow(250, playing);
  const endsAt = (session!.roundStartedAt ?? 0) + session!.durationMs;
  const remaining = playing ? endsAt - (now + clockOffset) : 0;
  const timeUp = playing && remaining <= 0;
  const myPlayer = session!.players.find((p) => p.id === me!.playerId);
  const meDone = Boolean(myPlayer?.done);
  const locked = !playing || timeUp || meDone;

  const posted = useMemo(() => postedEntries(cards, drafts), [cards, drafts]);
  const baseEntries = useMemo(
    () => [...OPENING_ENTRIES, ...(session!.carryEntries ?? []), ...cards.flatMap((c) => c.givenEntries)],
    [session, cards],
  );
  const roundStart = useMemo(() => getBalanceStatusForEntries(baseEntries), [baseEntries]);
  const status = useMemo(() => getBalanceStatusForEntries([...baseEntries, ...posted]), [baseEntries, posted]);

  const activeIndex = Math.max(0, cards.findIndex((c) => c.id === activeId));
  const activeCard = cards[activeIndex];
  const activeDraft = activeCard ? drafts[activeCard.id] : undefined;

  const updateRows = useCallback(
    (fn: (rows: DraftRow[]) => DraftRow[]) => {
      if (!activeCard) return;
      setDrafts((d) => {
        const cur = d[activeCard.id];
        return { ...d, [activeCard.id]: { ...cur, rows: fn(cur.rows) } };
      });
    },
    [activeCard],
  );

  const onChangeRow = (rowId: string, patch: Partial<DraftRow>) =>
    updateRows((rows) => rows.map((r) => (r.id === rowId ? { ...r, ...patch } : r)));
  const onAddRow = () => updateRows((rows) => [...rows, newRow()]);
  const onRemoveRow = (rowId: string) =>
    updateRows((rows) => {
      const left = rows.filter((r) => r.id !== rowId);
      return left.length > 0 ? left : [newRow()];
    });

  const onSelect = (id: string) => {
    setActiveId(id);
    setShowErrors(false);
  };

  const onPost = async () => {
    if (!activeCard || !activeDraft || locked || saving) return;
    const filled = activeDraft.rows.filter((r) => rowState(r) !== 'empty');
    if (filled.length === 0) return;
    if (filled.some((r) => rowState(r) === 'incomplete')) {
      setShowErrors(true);
      return;
    }
    const previous = drafts;
    const next: Drafts = {
      ...drafts,
      [activeCard.id]: { rows: filled, posted: filled.map((r) => ({ ...r })) },
    };
    setDrafts(next);
    setShowErrors(false);
    setPulseKey((k) => k + 1);
    setSaving(true);
    try {
      await submitEntries(session!.round, postedEntries(cards, next));
      const nextCard = cards.find((c, i) => i > activeIndex && !next[c.id]?.posted) ?? cards.find((c) => !next[c.id]?.posted);
      if (nextCard) setActiveId(nextCard.id);
    } catch (err) {
      setDrafts(previous);
      showNotice(err instanceof Error ? err.message : 'Не удалось сохранить проводку');
    } finally {
      setSaving(false);
    }
  };

  const onFinishEarly = () => void finishRoundEarly(session!.round);

  return (
    <>
      <TopBar
        round={session!.round}
        totalRounds={session!.totalRounds}
        levelName={session!.levelName}
        remainingMs={playing ? remaining : 0}
        timerActive={playing}
        playerName={me!.name}
        playerColor={myPlayer?.color ?? '#4F46E5'}
        tokens={myPlayer?.totalTokens ?? 0}
      />
      {timeUp && (
        <div className="bg-error/10 py-2 text-center text-small font-semibold text-error" role="status">
          Время вышло — ввод закрыт, сервер проверяет проводки
        </div>
      )}
      <main className="mx-auto grid max-w-[1600px] gap-6 p-4 sm:p-6 lg:grid-cols-[300px_minmax(0,1fr)] xl:grid-cols-[300px_minmax(0,1fr)_320px] 2xl:grid-cols-[320px_minmax(0,1fr)_360px]">
        <OperationsColumn
          cards={cards}
          drafts={drafts}
          activeId={activeCard?.id ?? ''}
          onSelect={onSelect}
          round={session!.round}
          locked={locked}
          meDone={meDone}
          players={session!.players}
          myId={me!.playerId}
          onFinishEarly={onFinishEarly}
        />
        {activeCard && activeDraft ? (
          <EntryBoard
            card={activeCard}
            draft={activeDraft}
            index={activeIndex}
            total={cards.length}
            locked={locked}
            saving={saving}
            showErrors={showErrors}
            onChangeRow={onChangeRow}
            onAddRow={onAddRow}
            onRemoveRow={onRemoveRow}
            onPost={onPost}
          />
        ) : (
          <div />
        )}
        <aside className="lg:col-span-2 xl:sticky xl:top-[88px] xl:col-span-1 xl:self-start">
          <LiveBalance status={status} roundStart={roundStart} pulseKey={pulseKey} />
        </aside>
      </main>
    </>
  );
}

function CheckingOverlay({ round }: { round: number }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 animate-fade-in">
      <div
        role="status"
        className="flex flex-col items-center gap-3 rounded-modal border border-border bg-surface px-10 py-8 shadow-lg animate-screen-in"
        data-testid="checking"
      >
        <IconLoader size={32} className="animate-spin-slow text-brand" />
        <p className="text-h2">Проверяем проводки…</p>
        <p className="text-small text-muted">Раунд {round} завершён</p>
      </div>
    </div>
  );
}
