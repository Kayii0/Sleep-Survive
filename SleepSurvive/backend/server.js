import express from 'express';
import cors from 'cors';
import path from 'node:path';
import todoRoutes from './todo-routes.js';
import { fileURLToPath } from 'node:url';
import {
  listStocks,
  getStockById,
  createStock,
  updateStock,
  deleteStock
} from '../frontend/stock/db.js';

const app = express();
const PORT = 3010;

app.use(cors());

app.use(express.json());

  app.get('/.well-known/appspecific/com.chrome.devtools.json', (req, res) => res.sendStatus(204));
app.get('/api/meteo', async (req, res) => {
  const { lat, lon } = req.query;

  if (!lat || !lon || isNaN(lat) || isNaN(lon)) {
    return res.status(400).json({ error: 'Paramètres lat et lon invalides' });
  }

  const url = new URL('https://api.open-meteo.com/v1/forecast');
  url.searchParams.set('latitude', lat);
  url.searchParams.set('longitude', lon);
  url.searchParams.set('current', 'temperature_2m,wind_speed_10m,weather_code');
  url.searchParams.set('daily', 'temperature_2m_max,temperature_2m_min');
  url.searchParams.set('timezone', 'auto');

  try {
    const response = await fetch(url); // fetch natif (Node 18+)
    if (!response.ok) throw new Error(`Open-Meteo: ${response.status}`);
    res.json(await response.json());
  } catch (err) {
    console.error('Erreur météo:', err);
    res.status(502).json({ error: 'Service météo indisponible' });
  }
});

// --- Ajout gestion des stocks (SQLite local) ---
const __dirname = path.dirname(fileURLToPath(import.meta.url));

app.use((req, res, next) => {
  if (req.path.endsWith('.db') || req.path.endsWith('/db.js')) {
    return res.status(404).send('Not Found');
  }
  next();
});

app.get('/api/stock', (req, res) => {
  const search = req.query.q || '';
  res.json(listStocks({ search }));
});

app.get('/api/stock/:id', (req, res) => {
  const id = String(req.params.id || '').trim();
  if (!id) {
    return res.status(400).json({ error: 'Identifiant produit invalide' });
  }
  const item = getStockById(id);
  if (!item) {
    return res.status(404).json({ error: 'Produit introuvable' });
  }
  res.json({ item });
});

app.post('/api/stock', (req, res) => {
  try {
    const created = createStock(req.body || {});
    res.status(201).json(created);
  } catch (err) {
    res.status(400).json({ error: err.message || 'Requête invalide' });
  }
});

function handleUpdateStock(req, res) {
  const id = String(req.params.id ?? req.body?.id ?? req.query?.id ?? '').trim();
  if (!id) {
    return res.status(400).json({ error: 'Identifiant produit invalide' });
  }
  const updated = updateStock(id, req.body || {});
  if (!updated) {
    return res.status(404).json({ error: 'Produit introuvable' });
  }
  res.json(updated);
}

app.patch('/api/stock', handleUpdateStock);
app.patch('/api/stock/:id', handleUpdateStock);
app.put('/api/stock', handleUpdateStock);
app.put('/api/stock/:id', handleUpdateStock);

function handleDeleteStock(req, res) {
  const id = String(req.params.id ?? req.query?.id ?? '').trim();
  if (!id) {
    return res.status(400).json({ error: 'Identifiant produit invalide' });
  }
  const removed = deleteStock(id);
  if (!removed.deleted) {
    return res.status(404).json({ error: 'Produit introuvable' });
  }
  res.json(removed);
}

app.delete('/api/stock', handleDeleteStock);
app.delete('/api/stock/:id', handleDeleteStock);

app.use('/stock', express.static(path.join(__dirname, '..', 'frontend', 'stock')));
app.use('/frontend/stock', express.static(path.join(__dirname, '..', 'frontend', 'stock')));
app.use('/meteo', express.static(path.join(__dirname, '..', 'frontend', 'meteo')));
app.use('/api/tasks', todoRoutes);
app.use('/todo-agenda', express.static(path.join(__dirname, '..', 'frontend', 'todo-agenda')));
// ----------------------------------------------

app.listen(PORT, () => console.log(`API sur http://localhost:${PORT}`));