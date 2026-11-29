import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  type ReactNode,
} from 'react';
import type {
  FinalStanding,
  GameFinishedPayload,
  PlayerEntry,
  RoundResultsPayload,
  RoundStartedPayload,
  SessionState,
  SessionUpdatePayload,
} from '@debet/shared';
import { ApiError } from '@/lib/api';
import { emitWithAck } from '@/lib/socket';
import { clearCodeFromUrl, storage, type StoredMe } from '@/lib/storage';
import { loadSoloTransport, remoteTransport, type SocketLike, type Transport } from '@/lib/transport';

export type Me = StoredMe;

export interface Notice {
  id: number;
  text: string;
  tone: 'error' | 'info';
}

interface State {
  me: Me | null;
  session: SessionState | null;
  results: RoundResultsPayload | null;
  finalStandings: FinalStanding[] | null;
  /** Сокет подключён и комната подтверждена сервером */
  connected: boolean;
  /** Разница часов сервера и клиента, мс */
  clockOffset: number;
  notice: Notice | null;
}

type Action =
  | { type: 'ME'; me: Me | null }
  | { type: 'STATE'; state: SessionState }
  | { type: 'UPDATE'; payload: SessionUpdatePayload }
  | { type: 'ROUND_STARTED'; payload: RoundStartedPayload }
  | { type: 'CHECKING'; round: number }
  | { type: 'RESULTS'; payload: RoundResultsPayload }
  | { type: 'FINISHED'; payload: GameFinishedPayload }
  | { type: 'CONNECTED'; value: boolean }
  | { type: 'NOTICE'; notice: Notice | null }
  | { type: 'RESET' };

const initial: State = {
  me: null,
  session: null,
  results: null,
  finalStandings: null,
  connected: false,
  clockOffset: 0,
  notice: null,
};

function reducer(state: State, action: Action): State {
  switch (action.type) {
    case 'ME':
      return { ...state, me: action.me };
    case 'STATE': {
      const s = action.state;
      return {
        ...state,
        session: s,
        results: s.lastResults ?? (s.phase === 'results' ? state.results : null),
        finalStandings: s.finalStandings ?? (s.phase === 'finished' ? state.finalStandings : null),
        clockOffset: s.serverNow - Date.now(),
      };
    }
    case 'UPDATE':
      if (!state.session) return state;
      return { ...state, session: { ...state.session, ...action.payload } };
    case 'ROUND_STARTED': {
      if (!state.session) return state;
      const p = action.payload;
      return {
        ...state,
        session: {
          ...state.session,
          phase: 'playing',
          round: p.round,
          level: p.level,
          levelName: p.levelName,
          cards: p.cards,
          roundStartedAt: p.startedAt,
          durationMs: p.duration,
          myEntries: [],
        },
        results: null,
        clockOffset: p.serverNow - Date.now(),
      };
    }
    case 'CHECKING':
      if (!state.session) return state;
      return { ...state, session: { ...state.session, phase: 'checking' } };
    case 'RESULTS':
      if (!state.session) return state;
      return { ...state, results: action.payload, session: { ...state.session, phase: 'results' } };
    case 'FINISHED':
      if (!state.session) return state;
      return {
        ...state,
        finalStandings: action.payload.finalStandings,
        session: { ...state.session, phase: 'finished' },
      };
    case 'CONNECTED':
      return { ...state, connected: action.value };
    case 'NOTICE':
      return { ...state, notice: action.notice };
    case 'RESET':
      return { ...initial, notice: state.notice };
    default:
      return state;
  }
}

interface GameApi extends State {
  createRoom(name: string): Promise<void>;
  joinRoom(code: string, name: string): Promise<void>;
  /** Одиночная игра без сервера */
  playSolo(name: string): Promise<void>;
  startGame(): Promise<void>;
  submitEntries(round: number, entries: PlayerEntry[]): Promise<void>;
  finishRoundEarly(round: number): Promise<void>;
  nextRound(): Promise<void>;
  leave(): Promise<void>;
  playAgain(): void;
  showNotice(text: string, tone?: Notice['tone']): void;
  dismissNotice(): void;
  refresh(): Promise<void>;
}

const GameContext = createContext<GameApi | null>(null);

function messageOf(err: unknown): string {
  return err instanceof Error ? err.message : 'Что-то пошло не так';
}

export function GameProvider({ children }: { children: ReactNode }) {
  const [state, dispatch] = useReducer(reducer, initial, (s) => ({ ...s, me: storage.loadMe() }));
  const meRef = useRef(state.me);
  meRef.current = state.me;
  // Текущий «транспорт»: сервер (REST + Socket.IO) или локальный движок одиночной игры
  const tRef = useRef<Transport>(remoteTransport);
  const noticeId = useRef(0);

  const showNotice = useCallback((text: string, tone: Notice['tone'] = 'error') => {
    noticeId.current += 1;
    dispatch({ type: 'NOTICE', notice: { id: noticeId.current, text, tone } });
  }, []);
  const dismissNotice = useCallback(() => dispatch({ type: 'NOTICE', notice: null }), []);

  // Автоскрытие уведомлений
  useEffect(() => {
    if (!state.notice) return;
    const t = setTimeout(() => dispatch({ type: 'NOTICE', notice: null }), 5000);
    return () => clearTimeout(t);
  }, [state.notice]);

  const reset = useCallback(() => {
    storage.clearMe();
    tRef.current.socket.disconnect();
    tRef.current.dispose?.();
    tRef.current = remoteTransport;
    dispatch({ type: 'RESET' });
  }, []);

  const refresh = useCallback(async () => {
    const me = meRef.current;
    if (!me) return;
    try {
      const s = await tRef.current.api.getState(me.code, me.playerId);
      if (meRef.current?.playerId === me.playerId) dispatch({ type: 'STATE', state: s });
    } catch (err) {
      if (err instanceof ApiError && (err.status === 404 || err.status === 403)) {
        showNotice('Комната больше не существует');
        reset();
      }
    }
  }, [reset, showNotice]);

  // Подключение к комнате по сокету и подписка на события сервера
  const playerId = state.me?.playerId;
  const code = state.me?.code;
  const mode = state.me?.mode ?? 'online';
  useEffect(() => {
    if (!playerId || !code) return;
    let cancelled = false;
    let unsubscribe: (() => void) | null = null;
    const pick = mode === 'solo' ? loadSoloTransport() : Promise.resolve(remoteTransport);
    pick
      .then((t) => {
        if (cancelled) return;
        tRef.current = t;
        unsubscribe = subscribe(t.socket);
      })
      .catch(() => {
        showNotice('Не удалось загрузить игру');
        reset();
      });
    return () => {
      cancelled = true;
      unsubscribe?.();
    };

    function subscribe(socket: SocketLike) {
      const join = () => {
        socket.emit('join:session', { code, playerId }, (res: { ok: boolean; state?: SessionState; error?: string }) => {
          if (res?.ok && res.state) {
            dispatch({ type: 'STATE', state: res.state });
            dispatch({ type: 'CONNECTED', value: true });
          } else {
            showNotice(res?.error ?? 'Не удалось подключиться к комнате');
            reset();
          }
        });
      };
      const onDisconnect = () => dispatch({ type: 'CONNECTED', value: false });
      const onUpdate = (payload: SessionUpdatePayload) => dispatch({ type: 'UPDATE', payload });
      const onRoundStarted = (payload: RoundStartedPayload) => {
        dispatch({ type: 'ROUND_STARTED', payload });
        // Подтянуть проводки прошлых раундов для живого баланса
        void refresh();
      };
      const onChecking = (p: { round: number }) => dispatch({ type: 'CHECKING', round: p.round });
      const onResults = (payload: RoundResultsPayload) => dispatch({ type: 'RESULTS', payload });
      const onFinished = (payload: GameFinishedPayload) => dispatch({ type: 'FINISHED', payload });

      socket.on('connect', join);
      socket.on('disconnect', onDisconnect);
      socket.on('session:update', onUpdate);
      socket.on('round:started', onRoundStarted);
      socket.on('round:checking', onChecking);
      socket.on('round:results', onResults);
      socket.on('game:finished', onFinished);
      if (socket.connected) join();
      else socket.connect();

      return () => {
        socket.off('connect', join);
        socket.off('disconnect', onDisconnect);
        socket.off('session:update', onUpdate);
        socket.off('round:started', onRoundStarted);
        socket.off('round:checking', onChecking);
        socket.off('round:results', onResults);
        socket.off('game:finished', onFinished);
      };
    }
  }, [playerId, code, mode, refresh, reset, showNotice]);

  const enter = useCallback(async (me: Me, t: Transport) => {
    tRef.current = t;
    storage.saveMe(me);
    clearCodeFromUrl();
    const s = await t.api.getState(me.code, me.playerId);
    dispatch({ type: 'ME', me });
    dispatch({ type: 'STATE', state: s });
  }, []);

  const createRoom = useCallback(
    async (name: string) => {
      const t = remoteTransport;
      const r = await t.api.createSession(name);
      await enter({ code: r.code, playerId: r.playerId, sessionId: r.sessionId, name: name.trim(), mode: 'online' }, t);
    },
    [enter],
  );

  const joinRoom = useCallback(
    async (roomCode: string, name: string) => {
      const t = remoteTransport;
      const r = await t.api.joinSession(roomCode.trim().toUpperCase(), name);
      await enter({ code: r.code, playerId: r.playerId, sessionId: r.sessionId, name: name.trim(), mode: 'online' }, t);
    },
    [enter],
  );

  const playSolo = useCallback(
    async (name: string) => {
      const t = await loadSoloTransport();
      const r = await t.api.createSession(name);
      await t.api.start(r.code, r.playerId); // одиночная игра стартует сразу, без лобби
      await enter({ code: r.code, playerId: r.playerId, sessionId: r.sessionId, name: name.trim(), mode: 'solo' }, t);
    },
    [enter],
  );

  const startGame = useCallback(async () => {
    const me = meRef.current;
    if (!me) return;
    try {
      await tRef.current.api.start(me.code, me.playerId);
    } catch (err) {
      showNotice(messageOf(err));
    }
  }, [showNotice]);

  const submitEntries = useCallback(async (round: number, entries: PlayerEntry[]) => {
    const me = meRef.current;
    if (!me) return;
    const { socket, api } = tRef.current;
    if (socket.connected) await emitWithAck(socket, 'submit:entries', { round, entries });
    else await api.saveEntries(me.code, me.playerId, round, entries);
  }, []);

  const finishRoundEarly = useCallback(
    async (round: number) => {
      const me = meRef.current;
      if (!me) return;
      try {
        const { socket, api } = tRef.current;
        if (socket.connected) await emitWithAck(socket, 'round:done', { round });
        else await api.done(me.code, me.playerId, round);
      } catch (err) {
        showNotice(messageOf(err));
      }
    },
    [showNotice],
  );

  const nextRound = useCallback(async () => {
    const me = meRef.current;
    if (!me) return;
    try {
      await tRef.current.api.nextRound(me.code, me.playerId);
    } catch (err) {
      showNotice(messageOf(err));
    }
  }, [showNotice]);

  const leave = useCallback(async () => {
    const me = meRef.current;
    if (me && me.mode !== 'solo' && state.session?.phase === 'lobby') {
      await tRef.current.api.leave(me.code, me.playerId).catch(() => undefined);
    }
    reset();
  }, [reset, state.session?.phase]);

  const playAgain = useCallback(() => reset(), [reset]);

  const value = useMemo<GameApi>(
    () => ({
      ...state,
      createRoom,
      joinRoom,
      playSolo,
      startGame,
      submitEntries,
      finishRoundEarly,
      nextRound,
      leave,
      playAgain,
      showNotice,
      dismissNotice,
      refresh,
    }),
    [
      state,
      createRoom,
      joinRoom,
      playSolo,
      startGame,
      submitEntries,
      finishRoundEarly,
      nextRound,
      leave,
      playAgain,
      showNotice,
      dismissNotice,
      refresh,
    ],
  );

  return <GameContext.Provider value={value}>{children}</GameContext.Provider>;
}

export function useGame(): GameApi {
  const ctx = useContext(GameContext);
  if (!ctx) throw new Error('useGame вне GameProvider');
  return ctx;
}
