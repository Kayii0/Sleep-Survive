// À placer dans backend/, puis appeler registerNoteRoutes(app) après express.json().
import express from 'express';
import { fileURLToPath } from 'node:url';
import { listNotes, getNoteById, createNote, updateNote, deleteNote } from '../frontend/note/db.js';

export function registerNoteRoutes(app) {
  app.get('/api/note', (req, res) => {
    try {
      res.json(listNotes({ search: req.query.q, categorie: req.query.categorie, important: req.query.important === '1' }));
    } catch (error) { res.status(400).json({ error: error.message }); }
  });
  app.get('/api/note/:id', (req, res) => {
    const item = getNoteById(req.params.id);
    return item ? res.json({ item }) : res.status(404).json({ error: 'Note introuvable.' });
  });
  app.post('/api/note', (req, res) => {
    try { res.status(201).json(createNote(req.body)); }
    catch (error) { res.status(400).json({ error: error.message }); }
  });
  const update = (req, res) => {
    try {
      const result = updateNote(req.params.id, req.body);
      return result ? res.json(result) : res.status(404).json({ error: 'Note introuvable.' });
    } catch (error) { res.status(400).json({ error: error.message }); }
  };
  app.patch('/api/note/:id', update);
  app.put('/api/note/:id', update);
  app.delete('/api/note/:id', (req, res) => {
    const result = deleteNote(req.params.id);
    return result.deleted ? res.json(result) : res.status(404).json({ error: 'Note introuvable.' });
  });
  const directory = fileURLToPath(new URL('../frontend/note/', import.meta.url));
  // Bloquer aussi les variantes encodées et les fichiers auxiliaires de SQLite.
  const protectDatabase = (req, res, next) => {
    let pathname;
    try { pathname = decodeURIComponent(req.path); } catch { return res.sendStatus(400); }
    if (/\.(?:db(?:-wal|-shm|-journal)?|js)$/i.test(pathname) && !/^\/app\.js$/i.test(pathname)) return res.sendStatus(404);
    next();
  };
  app.use('/note', protectDatabase, express.static(directory));
  app.use('/frontend/note', protectDatabase, express.static(directory));
}
