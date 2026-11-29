import type { PlayerEntry, RoundResultsPayload, SessionState } from '@debet/shared';

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

async function request<T>(method: 'GET' | 'POST', url: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, {
      method,
      headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError(0, 'Нет связи с сервером. Проверьте, что он запущен (npm run dev).');
  }
  const data = (await res.json().catch(() => ({}))) as { error?: string };
  if (!res.ok) throw new ApiError(res.status, data.error ?? `Ошибка сервера (${res.status})`);
  return data as T;
}

const enc = encodeURIComponent;

export const api = {
  createSession: (playerName: string) =>
    request<{ sessionId: string; code: string; playerId: string }>('POST', '/api/sessions', { playerName }),

  joinSession: (code: string, playerName: string) =>
    request<{ sessionId: string; playerId: string; code: string }>('POST', `/api/sessions/${enc(code)}/join`, {
      playerName,
    }),

  leave: (code: string, playerId: string) => request<{ ok: true }>('POST', `/api/sessions/${enc(code)}/leave`, { playerId }),

  getState: (code: string, playerId?: string) =>
    request<SessionState>(
      'GET',
      `/api/sessions/${enc(code)}${playerId ? `?playerId=${enc(playerId)}` : ''}`,
    ),

  start: (code: string, playerId: string) =>
    request<{ ok: true }>('POST', `/api/sessions/${enc(code)}/start`, { playerId }),

  saveEntries: (code: string, playerId: string, round: number, entries: PlayerEntry[]) =>
    request<{ ok: true; saved: number }>('POST', `/api/sessions/${enc(code)}/entries`, { playerId, round, entries }),

  done: (code: string, playerId: string, round: number) =>
    request<{ ok: true }>('POST', `/api/sessions/${enc(code)}/done`, { playerId, round }),

  nextRound: (code: string, playerId: string) =>
    request<{ ok: true }>('POST', `/api/sessions/${enc(code)}/next-round`, { playerId }),

  results: (code: string, round: number, playerId?: string) =>
    request<RoundResultsPayload>(
      'GET',
      `/api/sessions/${enc(code)}/results/${round}${playerId ? `?playerId=${enc(playerId)}` : ''}`,
    ),
};
