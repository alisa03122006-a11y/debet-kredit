// Сессия игрока хранится в sessionStorage — у каждой вкладки своя,
// поэтому можно играть за двух игроков в двух вкладках одного браузера.
// Имя запоминается в localStorage, чтобы не вводить его заново.

export interface StoredMe {
  code: string;
  playerId: string;
  sessionId: string;
  name: string;
  /** solo — одиночная игра без сервера */
  mode?: 'online' | 'solo';
}

const ME_KEY = 'dk-me';
const NAME_KEY = 'dk-name';

function safe<T>(fn: () => T, fallback: T): T {
  try {
    return fn();
  } catch {
    return fallback;
  }
}

export const storage = {
  loadMe(): StoredMe | null {
    return safe(() => {
      const raw = sessionStorage.getItem(ME_KEY);
      const me = raw ? (JSON.parse(raw) as StoredMe) : null;
      return me && me.code && me.playerId ? me : null;
    }, null);
  },
  saveMe(me: StoredMe) {
    safe(() => sessionStorage.setItem(ME_KEY, JSON.stringify(me)), undefined);
    this.saveName(me.name);
  },
  clearMe() {
    safe(() => sessionStorage.removeItem(ME_KEY), undefined);
  },
  loadName(): string {
    return safe(() => localStorage.getItem(NAME_KEY) ?? '', '');
  },
  saveName(name: string) {
    safe(() => localStorage.setItem(NAME_KEY, name), undefined);
  },
};

/** Код комнаты из ссылки-приглашения (?code=ABC123). */
export function codeFromUrl(): string {
  return safe(() => new URLSearchParams(window.location.search).get('code')?.toUpperCase() ?? '', '');
}

export function clearCodeFromUrl() {
  safe(() => {
    const url = new URL(window.location.href);
    if (url.searchParams.has('code')) {
      url.searchParams.delete('code');
      window.history.replaceState(null, '', url.pathname + url.search + url.hash);
    }
  }, undefined);
}
