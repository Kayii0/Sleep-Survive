import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const DB_PATH = path.join(__dirname, 'sleep-survive.db');
const db = new DatabaseSync(DB_PATH);

db.exec(`
  CREATE TABLE IF NOT EXISTS stock (
    id TEXT PRIMARY KEY NOT NULL,
    name TEXT NOT NULL,
    quantite INTEGER NOT NULL DEFAULT 0
      CHECK (quantite >= 0),
    duration REAL NOT NULL DEFAULT 1
      CHECK (duration > 0),
    total_duration REAL GENERATED ALWAYS AS
      (quantite * duration) STORED,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
`);

const INITIAL_ITEMS = [
  { name: 'Pizza de la nuit', quantite: 12, duration: 1.5 },
  { name: 'Burger de minuit', quantite: 8, duration: 1 },
  { name: 'Shawarma poulet', quantite: 15, duration: 1 },
  { name: 'Frites maison', quantite: 24, duration: 0.5 },
  { name: 'Salade fraîcheur', quantite: 6, duration: 1 },
  { name: 'Café de la nuit', quantite: 3, duration: 2 }
];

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
