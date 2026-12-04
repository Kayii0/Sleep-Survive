import express from 'express';
import { listTasks, createTask, updateTask, deleteTask } from './todo-db.js';

// Un Router = un mini-serveur qu'on branche dans le server.js principal avec :
//   app.use('/api/tasks', todoRoutes);
// Les chemins ci-dessous sont donc relatifs à /api/tasks.
const router = express.Router();

// Autorise les pages ouvertes depuis un fichier (origine "null") à appeler cette API.
// Le navigateur envoie d'abord une requête OPTIONS ("puis-je ?") avant un POST/PATCH/DELETE :
// on y répond directement par "oui" (204).
router.use((req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PATCH,DELETE,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') {
    return res.sendStatus(204);
  }
  next();
});

// Lit le JSON envoyé par la page (sans effet si server.js l'a déjà fait)
router.use(express.json());

// Lister (avec recherche optionnelle : /api/tasks?q=dentiste)
router.get('/', (req, res) => {
  res.json(listTasks({ search: req.query.q }));
});

// Créer
router.post('/', (req, res) => {
  try {
    res.status(201).json(createTask(req.body ?? {}));
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// Modifier (titre, date, heure, priorité, terminée ou non)
router.patch('/:id', (req, res) => {
  try {
    const result = updateTask(req.params.id, req.body ?? {});
    if (!result) {
      return res.status(404).json({ error: 'Tâche introuvable.' });
    }
    res.json(result);
  } catch (err) {
    res.status(400).json({ error: err.message });
  }
});

// Supprimer
router.delete('/:id', (req, res) => {
  const result = deleteTask(req.params.id);
  if (!result.deleted) {
    return res.status(404).json({ error: 'Tâche introuvable.' });
  }
  res.json(result);
});

export default router;
