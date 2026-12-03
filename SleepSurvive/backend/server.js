import express from 'express';
import cors from 'cors';

const app = express();
const PORT = 3001;

app.use(cors({
  origin: ['http://localhost:5500', 'http://127.0.0.1:5500'], // ex: Live Server
  methods: ['GET']
}));

app.use(express.json());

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

app.listen(PORT, () => console.log(`API sur http://localhost:${PORT}`));