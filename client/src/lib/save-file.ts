// Сохранение файла из страницы. Обычный браузер — ссылка-загрузка.
// Внутри опубликованного артефакта Claude прямые загрузки запрещены — там
// файл отдаётся через возможность `downloads` (window.claude.use("downloads")).

interface DownloadsApi {
  save(req: { filename: string; data: Blob }): Promise<{ status: string }>;
}
interface ClaudeHost {
  use(name: string): Promise<unknown>;
}

export type SaveTarget = { kind: 'anchor' } | { kind: 'claude'; api: DownloadsApi };

function claudeHost(): ClaudeHost | undefined {
  const host = (window as unknown as { claude?: ClaudeHost }).claude;
  return host && typeof host.use === 'function' ? host : undefined;
}

/** Куда сохранять. null — сохранить файл здесь нельзя (кнопку прячем). */
export async function detectSaveTarget(waitForHostMs = 0): Promise<SaveTarget | null> {
  let host = claudeHost();
  for (let waited = 0; !host && waited < waitForHostMs; waited += 100) {
    await new Promise((r) => setTimeout(r, 100));
    host = claudeHost();
  }
  if (!host) return { kind: 'anchor' };
  try {
    const api = (await host.use('downloads')) as DownloadsApi | null;
    return api ? { kind: 'claude', api } : null;
  } catch {
    return null;
  }
}

export class SaveDeclined extends Error {}

export async function saveBlob(target: SaveTarget, filename: string, blob: Blob): Promise<void> {
  if (target.kind === 'claude') {
    try {
      await target.api.save({ filename, data: blob });
    } catch (err) {
      const code = (err as { code?: string } | null)?.code;
      if (code === 'declined') throw new SaveDeclined('Сохранение отменено');
      throw err;
    }
    return;
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
