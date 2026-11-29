import { pathToFileURL } from 'node:url';
import { CARDS } from '@debet/shared/cards';
import { openDatabase, transaction, type DB } from './db';

/** Загрузить/обновить все карточки в БД. Идемпотентно. */
export function seedCards(db: DB): number {
  const insert = db.prepare(`
    INSERT INTO cards (id, level, kind, text, given_entries, correct_entries, alternatives, explanation)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      level = excluded.level,
      kind = excluded.kind,
      text = excluded.text,
      given_entries = excluded.given_entries,
      correct_entries = excluded.correct_entries,
      alternatives = excluded.alternatives,
      explanation = excluded.explanation
  `);
  transaction(db, () => {
    for (const c of CARDS) {
      insert.run(
        c.id,
        c.level,
        c.kind,
        c.text,
        JSON.stringify(c.givenEntries),
        JSON.stringify(c.correctEntries),
        JSON.stringify(c.alternatives),
        c.explanation,
      );
    }
    // Карточки, которых больше нет в коде, удаляем
    const ids = CARDS.map((c) => c.id);
    db.prepare(`DELETE FROM cards WHERE id NOT IN (${ids.map(() => '?').join(',')})`).run(...ids);
  });
  return CARDS.length;
}

// Запуск как скрипта: npm run seed
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const db = openDatabase();
  const count = seedCards(db);
  const rows = db
    .prepare('SELECT level, COUNT(*) AS n, SUM(kind = \'trap\') AS traps FROM cards GROUP BY level ORDER BY level')
    .all() as { level: number; n: number; traps: number }[];
  console.log(`Загружено карточек: ${count}`);
  for (const r of rows) console.log(`  уровень ${r.level}: ${r.n} карточек${r.traps ? ` (ловушек: ${r.traps})` : ''}`);
  db.close();
}
