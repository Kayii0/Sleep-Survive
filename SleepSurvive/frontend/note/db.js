import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

export const DB_PATH = process.env.NOTES_DB_PATH || path.join(path.dirname(fileURLToPath(import.meta.url)), 'note.db');
const db = new DatabaseSync(DB_PATH);
export const CATEGORIES = ['general', 'meteo', 'materiel', 'sante', 'itineraire', 'observation'];
db.exec(`
  CREATE TABLE IF NOT EXISTS notes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    titre TEXT NOT NULL CHECK (length(trim(titre)) > 0),
    contenu TEXT NOT NULL DEFAULT '',
    categorie TEXT NOT NULL DEFAULT 'general'
      CHECK (categorie IN ('general', 'meteo', 'materiel', 'sante', 'itineraire', 'observation')),
    important INTEGER NOT NULL DEFAULT 0 CHECK (important IN (0, 1)),
    date_creation TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
    date_modification TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
  );
  CREATE INDEX IF NOT EXISTS idx_notes_date ON notes (date_creation DESC);
  CREATE TRIGGER IF NOT EXISTS trg_notes_modif
  AFTER UPDATE ON notes FOR EACH ROW
  WHEN NEW.date_modification = OLD.date_modification
  BEGIN
    UPDATE notes SET date_modification = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = OLD.id;
  END;
`);

function validate(payload, existing = {}) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) throw new Error('Note invalide.');
  const note = { titre: '', contenu: '', categorie: 'general', important: 0, ...existing, ...payload };
  if (typeof note.titre !== 'string' || !note.titre.trim() || note.titre.trim().length > 200) throw new Error('Le titre doit contenir entre 1 et 200 caractères.');
  if (typeof note.contenu !== 'string' || note.contenu.length > 20000) throw new Error('Le contenu est limité à 20 000 caractères.');
  if (!CATEGORIES.includes(note.categorie)) throw new Error('Catégorie invalide.');
  if (![true, false, 0, 1].includes(note.important)) throw new Error('Le marqueur important doit être un booléen.');
  return { titre: note.titre.trim(), contenu: note.contenu, categorie: note.categorie, important: Number(note.important) };
}
function getSummary() {
  return db.prepare('SELECT COUNT(*) AS totalNotes, COALESCE(SUM(important), 0) AS importantCount, COUNT(DISTINCT categorie) AS categoryCount FROM notes').get();
}
export function listNotes({ search = '', categorie = '', important = false } = {}) {
  if (categorie && !CATEGORIES.includes(categorie)) throw new Error('Catégorie invalide.');
  const clauses = [], params = [];
  const q = String(search).trim().toLocaleLowerCase('fr');
  if (categorie) { clauses.push('categorie = ?'); params.push(categorie); }
  if (important) clauses.push('important = 1');
  let items = db.prepare(`SELECT * FROM notes ${clauses.length ? 'WHERE ' + clauses.join(' AND ') : ''} ORDER BY important DESC, date_modification DESC, id DESC`).all(...params);
  // Comparaison Unicode pour les accents et les majuscules françaises.
  if (q) items = items.filter(note => `${note.titre} ${note.contenu}`.toLocaleLowerCase('fr').includes(q));
  return { items, summary: getSummary() };
}
export function getNoteById(id) {
  if (!/^[1-9]\d*$/.test(String(id))) return undefined;
  return db.prepare('SELECT * FROM notes WHERE id = ?').get(String(id));
}
export function createNote(payload) {
  const note = validate(payload);
  const result = db.prepare('INSERT INTO notes (titre, contenu, categorie, important) VALUES (?, ?, ?, ?)').run(note.titre, note.contenu, note.categorie, note.important);
  return { item: getNoteById(result.lastInsertRowid), summary: getSummary() };
}
export function updateNote(id, payload) {
  const existing = getNoteById(id);
  if (!existing) return null;
  const note = validate(payload, existing);
  db.prepare("UPDATE notes SET titre = ?, contenu = ?, categorie = ?, important = ?, date_modification = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = ?").run(note.titre, note.contenu, note.categorie, note.important, String(id));
  return { item: getNoteById(id), summary: getSummary() };
}
export function deleteNote(id) {
  if (!getNoteById(id)) return { deleted: false, summary: getSummary() };
  const result = db.prepare('DELETE FROM notes WHERE id = ?').run(String(id));
  return { deleted: result.changes > 0, summary: getSummary() };
}
