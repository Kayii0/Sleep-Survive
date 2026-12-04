// Serveur optionnel Express + Socket.IO : classements persistants, multijoueur en ligne & vue visiteur
import express from 'express';
import cors from 'cors';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { Server as SocketIOServer } from 'socket.io';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.join(__dirname, '..');
const scoresFile = path.join(__dirname, 'leaderboard.json');

const app = express();
const server = http.createServer(app);
const io = new SocketIOServer(server, { cors: { origin: '*' } });
const PORT = Number(process.env.PORT || 3020);

app.use(cors());
app.use(express.json());
app.use(express.static(rootDir));

function readScores() {
  if (!existsSync(scoresFile)) return [];
  try {
    return JSON.parse(readFileSync(scoresFile, 'utf8'));
  } catch {
    return [];
  }
}

app.get('/api/leaderboard', (req, res) => {
  res.json({ items: readScores() });
});

app.post('/api/leaderboard', (req, res) => {
  const b = req.body || {};
  const entry = {
    pseudo: String(b.pseudo || 'Nomade').slice(0, 20),
    mode: String(b.mode || 'solo'),
    score: Number(b.score) || 0,
    doors: Number(b.doors) || 0,
    clicks: Number(b.clicks) || 0,
    day: Number(b.day) || 1,
    o2: Number(b.o2) || 0,
    bpm: Number(b.bpm) || 72,
    time: Number(b.time) || 0,
    won: Boolean(b.won),
    createdAt: new Date().toISOString()
  };
  const list = readScores();
  list.push(entry);
  const trimmed = list.slice(-200);
  writeFileSync(scoresFile, JSON.stringify(trimmed, null, 2));
  res.status(201).json({ entry, total: trimmed.length });
});

io.on('connection', (socket) => {
  socket.on('join-room', (room) => {
    const cleanRoom = String(room || 'DESERT-125').trim().toUpperCase().slice(0, 24);
    socket.join(cleanRoom);
  });

  socket.on('player-snapshot', ({ room, payload }) => {
    const cleanRoom = String(room || 'DESERT-125').trim().toUpperCase().slice(0, 24);
    socket.to(cleanRoom).emit('spectate-snapshot', payload);
  });

  socket.on('remote-input', ({ room, payload }) => {
    const cleanRoom = String(room || 'DESERT-125').trim().toUpperCase().slice(0, 24);
    socket.to(cleanRoom).emit('remote-input', payload);
  });
});

server.listen(PORT, () => {
  console.log(`Dédale emagresal of ze night + Socket.IO actif sur http://localhost:${PORT}`);
});
