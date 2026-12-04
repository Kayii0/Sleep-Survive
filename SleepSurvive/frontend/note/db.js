import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const DB_PATH = path.join(__dirname, 'note.db');
const db = new DatabaseSync(DB_PATH);

db.exec(`
        CREATE TABLE IF NOT EXISTS notes (
        id                  INTEGER PRIMARY KEY AUTOINCREMENT,
        titre               TEXT    NOT NULL CHECK (length(trim(titre)) > 0),
        contenu             TEXT    NOT NULL DEFAULT '',
        categorie           TEXT    NOT NULL DEFAULT 'general'
                            CHECK (categorie IN ('general', 'meteo', 'materiel', 'sante', 'itineraire', 'observation')),
        important           INTEGER NOT NULL DEFAULT 0 CHECK (important IN (0, 1)),
        date_creation       TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
        date_modification   TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
      );

      CREATE INDEX IF NOT EXISTS idx_notes_date ON notes (date_creation DESC);

      -- Met à jour date_modification (et jamais date_creation) à chaque modification
      CREATE TRIGGER IF NOT EXISTS trg_notes_modif
      AFTER UPDATE ON notes
      FOR EACH ROW
      WHEN NEW.date_modification = OLD.date_modification
      BEGIN
        UPDATE notes
        SET date_modification = strftime('%Y-%m-%dT%H:%M:%SZ', 'now')
        WHERE id = OLD.id;
      END;
`);

//const INITIAL_ITEMS = [

//];

const countRow = db.prepare('SELECT COUNT(*) AS count FROM stock').get();
if (countRow.count === 0) {
  const insertStmt = db.prepare(`
    INSERT INTO stock (id, name, quantite, duration)
    VALUES (?, ?, ?, ?)
  `);
  for (const item of INITIAL_ITEMS) {
    insertStmt.run(crypto.randomUUID(), item.name, item.quantite, item.duration);
  }
}

function getSummary() {
  return db
    .prepare(`
      SELECT
        COUNT(*) AS totalProducts,
        COALESCE(SUM(quantite), 0) AS totalUnits,
        COALESCE(SUM(total_duration), 0) AS totalDuration,
        COALESCE(SUM(CASE WHEN quantite <= 3 THEN 1 ELSE 0 END), 0) AS lowStockCount
      FROM stock
    `)
    .get();
}

export function listStocks({ search } = {}) {
  const q = String(search || '').trim().toLowerCase();
  const items = q
    ? db
      .prepare('SELECT * FROM stock WHERE LOWER(name) LIKE ? ORDER BY created_at DESC, name ASC')
      .all(`%${q}%`)
    : db.prepare('SELECT * FROM stock ORDER BY created_at DESC, name ASC').all();

  return {
    items,
    summary: getSummary()
  };
}

export function getStockById(id) {
  return db.prepare('SELECT * FROM stock WHERE id = ?').get(String(id));
}

export function createStock({ id, name, quantite = 0, duration = 1 }) {
  const cleanName = String(name || '').trim();
  if (!cleanName) {
    throw new Error('Le nom du produit est requis.');
  }

  const cleanId = String(id || crypto.randomUUID()).trim();
  const cleanQty = Math.max(0, Math.floor(Number(quantite) || 0));
  const cleanDuration = Number(duration) > 0 ? Number(duration) : 1;

  db.prepare(`
    INSERT INTO stock (id, name, quantite, duration)
    VALUES (?, ?, ?, ?)
  `).run(cleanId, cleanName, cleanQty, cleanDuration);

  return {
    item: getStockById(cleanId),
    summary: getSummary()
  };
}

export function updateStock(id, { quantite, delta, name, duration }) {
  const cleanId = String(id || '').trim();
  const existing = getStockById(cleanId);
  if (!existing) {
    return null;
  }

  let nextQty = existing.quantite;
  if (typeof delta === 'number' && Number.isFinite(delta)) {
    nextQty = Math.max(0, existing.quantite + Math.trunc(delta));
  } else if (quantite !== undefined && quantite !== null && Number.isFinite(Number(quantite))) {
    nextQty = Math.max(0, Math.floor(Number(quantite)));
  }

  const nextName = name !== undefined ? String(name).trim() || existing.name : existing.name;
  const nextDuration =
    duration !== undefined && Number(duration) > 0 ? Number(duration) : existing.duration;

  db.prepare(`
    UPDATE stock
    SET name = ?, quantite = ?, duration = ?
    WHERE id = ?
  `).run(nextName, nextQty, nextDuration, cleanId);

  return {
    item: getStockById(cleanId),
    summary: getSummary()
  };
}

export function deleteStock(id) {
  const cleanId = String(id || '').trim();
  const info = db.prepare('DELETE FROM stock WHERE id = ?').run(cleanId);
  return {
    deleted: info.changes > 0,
    summary: getSummary()
  };
}
