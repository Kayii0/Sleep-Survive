import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const DB_PATH = path.join(__dirname, 'todo.db');
const db = new DatabaseSync(DB_PATH);

// Dates stockées en texte : "2026-12-04" pour le jour, "14:30" pour l'heure.
// Ce format se trie correctement par ordre alphabétique, donc par ordre chronologique.
db.exec(`
  CREATE TABLE IF NOT EXISTS tasks (
    id TEXT PRIMARY KEY NOT NULL,
    title TEXT NOT NULL,
    due_date TEXT,
    due_time TEXT,
    priority INTEGER NOT NULL DEFAULT 2
      CHECK (priority BETWEEN 1 AND 3),
    done INTEGER NOT NULL DEFAULT 0
      CHECK (done IN (0, 1)),
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  );
`);

/* ---------- Utilitaires ---------- */

// Date du jour
function dateStr(offsetDays = 0) {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${month}-${day}`;
}

// vérifie les données reçu
function cleanDate(value) {
  const s = String(value ?? '').trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null;
}

function cleanTime(value) {
  const s = String(value ?? '').trim();
  return /^\d{2}:\d{2}$/.test(s) ? s : null;
}

function cleanPriority(value, fallback = 2) {
  const n = Math.trunc(Number(value));
  return n >= 1 && n <= 3 ? n : fallback;
}

/* ---------- Données de départ qunad la table est vide ---------- */

const INITIAL_TASKS = [
  { title: 'Payer la facture d’électricité', due_date: dateStr(-1), due_time: null, priority: 3 },
  { title: 'Réviser pour l’examen', due_date: dateStr(0), due_time: '18:00', priority: 3 },
  { title: 'Appeler le dentiste', due_date: dateStr(0), due_time: '10:30', priority: 2 },
  { title: 'Faire les courses', due_date: dateStr(1), due_time: '17:00', priority: 2 },
  { title: 'Rendre le projet', due_date: dateStr(3), due_time: null, priority: 3 },
  { title: 'Ranger le bureau', due_date: null, due_time: null, priority: 1 }
];

const countRow = db.prepare('SELECT COUNT(*) AS count FROM tasks').get();
if (countRow.count === 0) {
  const insertStmt = db.prepare(`
    INSERT INTO tasks (id, title, due_date, due_time, priority)
    VALUES (?, ?, ?, ?, ?)
  `);
  for (const t of INITIAL_TASKS) {
    insertStmt.run(crypto.randomUUID(), t.title, t.due_date, t.due_time, t.priority);
  }
}

/* ---------- Requêtes ---------- */

function getSummary() {
  const today = dateStr();
  return db
    .prepare(`
      SELECT
        COUNT(*) AS total,
        COALESCE(SUM(CASE WHEN done = 0 THEN 1 ELSE 0 END), 0) AS remaining,
        COALESCE(SUM(CASE WHEN done = 1 THEN 1 ELSE 0 END), 0) AS completed,
        COALESCE(SUM(CASE WHEN done = 0 AND due_date < ? THEN 1 ELSE 0 END), 0) AS overdue,
        COALESCE(SUM(CASE WHEN done = 0 AND due_date = ? THEN 1 ELSE 0 END), 0) AS today
      FROM tasks
    `)
    .get(today, today);
}

// Tri : non terminées d'abord, puis par date, puis par heure, puis par priorité.
const ORDER_BY = `
  ORDER BY done ASC,
           (due_date IS NULL) ASC, due_date ASC,
           (due_time IS NULL) ASC, due_time ASC,
           priority DESC, created_at DESC
`;

export function listTasks({ search } = {}) {
  const q = String(search || '').trim().toLowerCase();
  const items = q
    ? db.prepare(`SELECT * FROM tasks WHERE LOWER(title) LIKE ? ${ORDER_BY}`).all(`%${q}%`)
    : db.prepare(`SELECT * FROM tasks ${ORDER_BY}`).all();

  return { items, summary: getSummary() };
}

export function getTaskById(id) {
  return db.prepare('SELECT * FROM tasks WHERE id = ?').get(String(id));
}

export function createTask({ title, due_date, due_time, priority } = {}) {
  const cleanTitle = String(title || '').trim();
  if (!cleanTitle) {
    throw new Error('Le titre de la tâche est requis.');
  }

  const id = crypto.randomUUID();
  const date = cleanDate(due_date);
  const time = date ? cleanTime(due_time) : null; // une heure sans jour n'a pas de sens

  db.prepare(`
    INSERT INTO tasks (id, title, due_date, due_time, priority)
    VALUES (?, ?, ?, ?, ?)
  `).run(id, cleanTitle, date, time, cleanPriority(priority));

  return { item: getTaskById(id), summary: getSummary() };
}

// Ne modifie que les champs envoyés (undefined = on garde la valeur actuelle)
export function updateTask(id, { title, due_date, due_time, priority, done } = {}) {
  const cleanId = String(id || '').trim();
  const existing = getTaskById(cleanId);
  if (!existing) {
    return null;
  }

  const nextTitle = title !== undefined ? String(title).trim() || existing.title : existing.title;
  const nextDate = due_date !== undefined ? cleanDate(due_date) : existing.due_date;
  const nextTimeRaw = due_time !== undefined ? cleanTime(due_time) : existing.due_time;
  const nextTime = nextDate ? nextTimeRaw : null;
  const nextPriority =
    priority !== undefined ? cleanPriority(priority, existing.priority) : existing.priority;
  const nextDone = done !== undefined ? (done ? 1 : 0) : existing.done;

  db.prepare(`
    UPDATE tasks
    SET title = ?, due_date = ?, due_time = ?, priority = ?, done = ?
    WHERE id = ?
  `).run(nextTitle, nextDate, nextTime, nextPriority, nextDone, cleanId);

  return { item: getTaskById(cleanId), summary: getSummary() };
}

export function deleteTask(id) {
  const cleanId = String(id || '').trim();
  const info = db.prepare('DELETE FROM tasks WHERE id = ?').run(cleanId);
  return { deleted: info.changes > 0, summary: getSummary() };
}
