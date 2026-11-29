import { useEffect, useRef, useState } from 'react';
import { toBlob } from 'html-to-image';
import { formatMoney, type FinalStanding } from '@debet/shared';
import { Avatar } from '@/components/Avatar';
import { IconCheck, IconCoins, IconCopy, IconCrown, IconDownload, IconRotate, IconX } from '@/components/icons';
import { Logo } from '@/components/Logo';
import { Button } from '@/components/ui/button';
import { SOLO_ONLY } from '@/lib/mode';
import { SaveDeclined, detectSaveTarget, saveBlob, type SaveTarget } from '@/lib/save-file';
import { cn } from '@/lib/utils';
import { useGame } from '@/store/game';

const PODIUM = {
  1: { height: 'h-[150px] sm:h-[170px]', tone: 'bg-white/25', order: 'order-2' },
  2: { height: 'h-[110px] sm:h-[125px]', tone: 'bg-white/15', order: 'order-1' },
  3: { height: 'h-[80px] sm:h-[90px]', tone: 'bg-white/10', order: 'order-3' },
} as const;

function joinNames(names: string[]): string {
  if (names.length <= 1) return names[0] ?? '';
  return `${names.slice(0, -1).join(', ')} и ${names[names.length - 1]}`;
}

export function FinalScreen() {
  const { finalStandings, me, playAgain, showNotice, session } = useGame();
  const captureRef = useRef<HTMLDivElement>(null);
  const [sharing, setSharing] = useState(false);
  const [copied, setCopied] = useState(false);
  const [saveTarget, setSaveTarget] = useState<SaveTarget | null>(null);
  const standings: FinalStanding[] = finalStandings ?? [];

  // Кнопка «Поделиться результатом» появляется, только если сохранить файл здесь можно
  useEffect(() => {
    let alive = true;
    void detectSaveTarget(SOLO_ONLY ? 1500 : 0).then((t) => {
      if (alive) setSaveTarget(t);
    });
    return () => {
      alive = false;
    };
  }, []);

  if (standings.length === 0) {
    return (
      <div className="dk-final-bg flex min-h-screen items-center justify-center text-white">
        <p className="text-h2">Подводим итоги…</p>
      </div>
    );
  }

  const solo = standings.length === 1;
  const winners = standings.filter((s) => s.place === 1);
  // На пьедестал — по одному игроку на место (2-е слева, 1-е в центре, 3-е справа)
  const podium = [standings[0], standings[1], standings[2]].filter(Boolean).map((s, i) => ({ ...s, slot: (i + 1) as 1 | 2 | 3 }));

  const share = async () => {
    const node = captureRef.current;
    if (!node || !saveTarget) return;
    setSharing(true);
    node.classList.add('dk-capturing');
    try {
      // Шрифты встраиваем, только если они реально загрузились (без интернета их нет)
      const fontsLoaded = [...document.fonts].some(
        (f) => f.family.replace(/["']/g, '') === 'Inter' && f.status === 'loaded',
      );
      const blob = await toBlob(node, {
        pixelRatio: 2,
        cacheBust: true,
        skipFonts: !fontsLoaded,
        backgroundColor: '#4F46E5',
        style: { margin: '0' },
        filter: (el) => !(el instanceof HTMLElement && el.dataset.noCapture === 'true'),
      });
      if (!blob) throw new Error('empty image');
      await saveBlob(saveTarget, `debet-kredit-${solo ? 'result' : (session?.code ?? 'result')}.png`, blob);
    } catch (err) {
      if (!(err instanceof SaveDeclined)) showNotice('Не удалось сохранить картинку. Попробуйте сделать скриншот.');
    } finally {
      node.classList.remove('dk-capturing');
      setSharing(false);
    }
  };

  const copySummary = async () => {
    const lines = standings.map(
      (s) =>
        `${solo ? '' : `${s.place}. `}${s.name}: ${s.totalTokens} из ${s.maxTokens} жетонов (${s.accuracy}%), ` +
        `верно ${s.correctCards} из ${s.totalCards} операций, прибыль ${formatMoney(s.profit)} ₽ ` +
        `(эталон ${formatMoney(s.referenceProfit)} ₽)`,
    );
    const text = ['ДЕБЕТ = КРЕДИТ — итоги игры', ...lines].join('\n');
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      showNotice('Браузер не дал скопировать текст');
    }
  };

  return (
    <div className="dk-final-bg flex min-h-screen flex-col justify-center text-white animate-screen-in">
      <div ref={captureRef} className="mx-auto flex w-full max-w-[900px] flex-col items-center px-4 pb-8 pt-10 sm:pt-14">
        <div className="mb-6 rounded-[12px] bg-white/10 p-1.5 shadow-lg">
          <Logo />
        </div>
        <p className="text-small uppercase tracking-[0.2em] text-white/70">Игра окончена</p>
        <h1 className="mt-2 text-balance text-center text-[32px] font-bold leading-10 sm:text-[44px] sm:leading-[52px]" data-testid="winner">
          {solo
            ? `Ваш результат: ${standings[0].totalTokens} из ${standings[0].maxTokens}`
            : `${winners.length > 1 ? 'Победители' : 'Победитель'}: ${joinNames(winners.map((w) => w.name))}`}
        </h1>
        {solo && (
          <p className="mt-2 text-center text-body text-white/80">
            Точность {standings[0].accuracy}% · верно {standings[0].correctCards} из {standings[0].totalCards} операций
          </p>
        )}

        {/* Пьедестал */}
        {!solo && (
        <div className="mt-10 flex w-full max-w-[560px] items-end justify-center gap-3 sm:gap-4" aria-label="Пьедестал">
          {podium.map((p) => {
            const cfg = PODIUM[p.slot];
            return (
              <div
                key={p.playerId}
                className={cn('flex w-1/3 max-w-[170px] flex-col items-center animate-fade-up', cfg.order)}
                style={{ animationDelay: `${150 + (3 - p.slot) * 120}ms` }}
              >
                {p.slot === 1 && <IconCrown size={34} className="mb-1 text-[#FCD34D] drop-shadow" strokeWidth={2.2} />}
                <Avatar name={p.name} color={p.color} size="lg" className="ring-4 ring-white/30" />
                <span className="mt-2 max-w-full truncate text-center font-semibold">{p.name}</span>
                <span className="mb-2 flex items-center gap-1 text-[13px] text-white/80">
                  <IconCoins size={13} /> <span className="money">{p.totalTokens}</span>
                </span>
                <div
                  className={cn(
                    'flex w-full items-start justify-center rounded-t-[12px] pt-3 text-[32px] font-bold backdrop-blur',
                    cfg.height,
                    cfg.tone,
                  )}
                >
                  {p.place}
                </div>
              </div>
            );
          })}
        </div>
        )}

        {/* Таблица итогов */}
        <div
          className={cn('w-full rounded-modal bg-surface p-4 text-text shadow-lg sm:p-6', solo && 'mt-8')}
          data-testid="final-table"
        >
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[14px]">
              <thead>
                <tr className="border-b border-border text-[12px] uppercase tracking-wider text-muted">
                  <th className="px-2 py-2 font-semibold">#</th>
                  <th className="px-2 py-2 font-semibold">Игрок</th>
                  <th className="px-2 py-2 text-right font-semibold">Точность</th>
                  <th className="px-2 py-2 text-right font-semibold">Прибыль</th>
                  <th className="hidden px-2 py-2 text-center font-semibold sm:table-cell">Баланс</th>
                </tr>
              </thead>
              <tbody>
                {standings.map((s, i) => {
                  const profitMatches = Math.abs(s.profit - s.referenceProfit) < 0.5;
                  return (
                    <tr
                      key={s.playerId}
                      className={cn('border-b border-border last:border-0 animate-row-reveal', s.place === 1 && 'dk-winner-row')}
                      style={{ animationDelay: `${500 + i * 100}ms` }}
                    >
                      <td className="money px-2 py-2.5 text-muted">{s.place}</td>
                      <td className="px-2 py-2.5">
                        <div className="flex items-center gap-2.5">
                          <Avatar name={s.name} color={s.color} size="sm" />
                          <span className="font-medium">
                            {s.name}
                            {s.playerId === me?.playerId && <span className="text-muted"> (вы)</span>}
                          </span>
                        </div>
                      </td>
                      <td className="px-2 py-2.5 text-right">
                        <div className="money">{s.accuracy}%</div>
                        <div className="text-[12px] text-muted">
                          {s.totalTokens} из {s.maxTokens} жетонов
                          <span className="hidden sm:inline"> · {s.correctCards}/{s.totalCards} верно</span>
                        </div>
                      </td>
                      <td className="px-2 py-2.5 text-right">
                        <div className={cn('money', s.profit > 0 ? 'text-success' : s.profit < 0 ? 'text-error' : '')}>
                          {formatMoney(s.profit)}
                        </div>
                        <div className={cn('text-[12px]', profitMatches ? 'text-success' : 'text-muted')}>
                          {profitMatches ? 'совпадает с эталоном' : `эталон ${formatMoney(s.referenceProfit)}`}
                        </div>
                      </td>
                      <td className="hidden px-2 py-2.5 text-center sm:table-cell">
                        {s.balanceOk ? (
                          <IconCheck size={18} className="inline text-success" aria-label="сходится" />
                        ) : (
                          <IconX size={18} className="inline text-error" aria-label="не сходится" />
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        <div className="mt-6 flex flex-wrap justify-center gap-3" data-no-capture="true">
          <Button size="lg" variant="outline" className="border-white/40 bg-white text-brand hover:bg-white/90" onClick={playAgain}>
            <IconRotate /> Играть снова
          </Button>
          {saveTarget && (
            <Button
              size="lg"
              className="border border-white/40 bg-white/15 text-white hover:bg-white/25"
              onClick={share}
              disabled={sharing}
              data-testid="share"
            >
              <IconDownload /> {sharing ? 'Готовим картинку…' : 'Поделиться результатом'}
            </Button>
          )}
          <Button
            size="lg"
            className="border border-white/40 bg-white/15 text-white hover:bg-white/25"
            onClick={copySummary}
            data-testid="copy-summary"
          >
            {copied ? <IconCheck /> : <IconCopy />} {copied ? 'Скопировано' : 'Скопировать итог'}
          </Button>
        </div>
      </div>
    </div>
  );
}
