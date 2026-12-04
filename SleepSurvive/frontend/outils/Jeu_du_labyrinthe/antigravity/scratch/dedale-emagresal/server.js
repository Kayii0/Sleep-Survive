const http = require('http');
const path = require('path');
const express = require('express');
const { Server } = require('socket.io');
const { GameSimulation } = require('./public/shared/gameSimulation');
const leaderboardStore = require('./src/leaderboardStore');

const PORT = process.env.PORT || 3000;

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// REST API: Health, Leaderboards, Active Rooms
app.get('/api/health', (req, res) => {
  res.json({ ok: true, service: 'dedale-emagresal-sleep-survive', now: Date.now() });
});

app.get('/api/leaderboards', (req, res) => {
  res.json(leaderboardStore.getLeaderboards());
});

app.post('/api/leaderboards', (req, res) => {
  const { pseudo, score } = req.body || {};
  if (typeof pseudo !== 'string' || !pseudo.trim()) {
    return res.status(400).json({ error: 'Pseudo requis.' });
  }
  if (typeof score !== 'number' || !Number.isFinite(score)) {
    return res.status(400).json({ error: 'Score invalide.' });
  }
  const saved = leaderboardStore.addEntry(req.body);
  io.emit('leaderboards:updated', leaderboardStore.getLeaderboards());
  res.status(201).json({ entry: saved, leaderboards: leaderboardStore.getLeaderboards() });
});

// Active rooms map
// roomCode -> { code, type: 'online' | 'relay', hostSocketId, players: Map, spectators: Set, sim, interval, status, latestSnapshot }
const rooms = new Map();

function generateRoomCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = 'EXP-';
  for (let i = 0; i < 4; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return rooms.has(code) ? generateRoomCode() : code;
}

function serializeRoomSummary(room) {
  return {
    code: room.code,
    type: room.type,
    status: room.status,
    playerCount: room.players.size,
    spectatorCount: room.spectators.size,
    players: Array.from(room.players.values()).map((p) => p.pseudo)
  };
}

function broadcastRoomList() {
  const list = Array.from(rooms.values())
    .filter((r) => r.status !== 'closed')
    .map(serializeRoomSummary);
  io.emit('rooms:list', list);
}

app.get('/api/rooms', (req, res) => {
  const list = Array.from(rooms.values())
    .filter((r) => r.status !== 'closed')
    .map(serializeRoomSummary);
  res.json({ rooms: list });
});

function startOnlineSimulation(room) {
  if (room.interval) clearInterval(room.interval);
  const sim = new GameSimulation({ mode: 'online', botCount: room.botCount ?? 4 });
  room.sim = sim;
  room.status = 'running';

  let idx = 0;
  for (const [socketId, pInfo] of room.players.entries()) {
    sim.addPlayer(socketId, pInfo.pseudo, idx++);
  }

  let lastTick = Date.now();
  room.interval = setInterval(() => {
    const now = Date.now();
    const dt = now - lastTick;
    lastTick = now;

    sim.step(dt);
    const events = sim.consumeEvents();
    const snapshot = sim.getSnapshot();
    room.latestSnapshot = snapshot;

    io.to(room.code).emit('room:state', { roomCode: room.code, snapshot, events });

    if (sim.status === 'finished') {
      clearInterval(room.interval);
      room.interval = null;
      room.status = 'finished';

      // Auto-record all players in server leaderboards
      for (const pSnap of snapshot.players) {
        leaderboardStore.addEntry({
          pseudo: pSnap.pseudo,
          mode: 'online',
          score: pSnap.score,
          doorsCrossed: pSnap.doorsCrossed,
          clicks: pSnap.clicks,
          shotsFired: pSnap.shotsFired,
          wallsDestroyed: pSnap.wallsDestroyed,
          botsTagged: pSnap.botsTagged,
          elapsedMs: snapshot.elapsedMs,
          extracted: pSnap.extracted,
          psychoScore: pSnap.psycho.overall,
          verdict: pSnap.psycho.verdict
        });
      }
      io.emit('leaderboards:updated', leaderboardStore.getLeaderboards());
      broadcastRoomList();
    }
  }, 33); // ~30 Hz authoritative tick
}

function cleanupSocketFromRooms(socket) {
  for (const [code, room] of rooms.entries()) {
    let changed = false;
    if (room.players.has(socket.id)) {
      room.players.delete(socket.id);
      if (room.sim) room.sim.removePlayer(socket.id);
      changed = true;
    }
    if (room.spectators.has(socket.id)) {
      room.spectators.delete(socket.id);
      changed = true;
    }
    socket.leave(code);

    if (room.hostSocketId === socket.id && room.type === 'relay') {
      if (room.interval) clearInterval(room.interval);
      rooms.delete(code);
      io.to(code).emit('room:closed', { roomCode: code, reason: 'L\'hôte a quitté la partie.' });
      changed = true;
    } else if (room.players.size === 0 && room.spectators.size === 0) {
      if (room.interval) clearInterval(room.interval);
      rooms.delete(code);
      changed = true;
    } else if (changed) {
      if (room.hostSocketId === socket.id && room.players.size > 0) {
        room.hostSocketId = room.players.keys().next().value;
      }
      io.to(code).emit('room:lobby', serializeRoomSummary(room));
    }
  }
  broadcastRoomList();
}

io.on('connection', (socket) => {
  socket.emit('rooms:list', Array.from(rooms.values()).map(serializeRoomSummary));

  // Create Online Multiplayer Room
  socket.on('room:create', ({ pseudo, botCount } = {}, cb) => {
    cleanupSocketFromRooms(socket);
    const code = generateRoomCode();
    const cleanPseudo = String(pseudo || 'Agent-1').trim().slice(0, 18) || 'Agent-1';
    const room = {
      code,
      type: 'online',
      hostSocketId: socket.id,
      status: 'waiting',
      botCount: typeof botCount === 'number' ? Math.max(0, Math.min(6, botCount)) : 4,
      players: new Map([[socket.id, { pseudo: cleanPseudo }]]),
      spectators: new Set(),
      sim: null,
      interval: null,
      latestSnapshot: null
    };
    rooms.set(code, room);
    socket.join(code);
    broadcastRoomList();
    io.to(code).emit('room:lobby', serializeRoomSummary(room));
    if (typeof cb === 'function') cb({ ok: true, roomCode: code, isHost: true });
  });

  // Join Online Room as Player
  socket.on('room:join', ({ roomCode, pseudo } = {}, cb) => {
    const code = String(roomCode || '').trim().toUpperCase();
    const room = rooms.get(code);
    if (!room || room.type !== 'online') {
      if (typeof cb === 'function') cb({ ok: false, error: 'Salle introuvable.' });
      return;
    }
    if (room.players.size >= 4) {
      if (typeof cb === 'function') cb({ ok: false, error: 'Salle complète (max 4 joueurs).' });
      return;
    }
    cleanupSocketFromRooms(socket);
    const cleanPseudo = String(pseudo || 'Agent').trim().slice(0, 18) || 'Agent';
    room.players.set(socket.id, { pseudo: cleanPseudo });
    socket.join(code);

    if (room.sim && room.status === 'running') {
      room.sim.addPlayer(socket.id, cleanPseudo, room.players.size - 1);
    }

    broadcastRoomList();
    io.to(code).emit('room:lobby', serializeRoomSummary(room));
    if (typeof cb === 'function') cb({ ok: true, roomCode: code, isHost: room.hostSocketId === socket.id, status: room.status });
  });

  // Start or Restart Online Match
  socket.on('room:start', ({ roomCode } = {}) => {
    const code = String(roomCode || '').trim().toUpperCase();
    const room = rooms.get(code);
    if (!room || room.hostSocketId !== socket.id) return;
    startOnlineSimulation(room);
    broadcastRoomList();
    io.to(code).emit('room:started', { roomCode: code });
  });

  // Online Player Input
  socket.on('player:input', ({ roomCode, input } = {}) => {
    const room = rooms.get(roomCode);
    if (!room || !room.sim || room.status !== 'running') return;
    room.sim.setPlayerInput(socket.id, input || {});
  });

  // Solo / Local 2P Relay Room (allows friends to spectate ANY live run via Vue visiteur!)
  socket.on('relay:register', ({ pseudo, mode } = {}, cb) => {
    cleanupSocketFromRooms(socket);
    const code = generateRoomCode();
    const cleanPseudo = String(pseudo || 'Éclaireur').trim().slice(0, 18) || 'Éclaireur';
    const room = {
      code,
      type: 'relay',
      hostSocketId: socket.id,
      status: 'running',
      players: new Map([[socket.id, { pseudo: `${cleanPseudo} (${mode || 'solo'})` }]]),
      spectators: new Set(),
      sim: null,
      interval: null,
      latestSnapshot: null
    };
    rooms.set(code, room);
    socket.join(code);
    broadcastRoomList();
    if (typeof cb === 'function') cb({ ok: true, roomCode: code });
  });

  socket.on('relay:state', ({ roomCode, snapshot, events } = {}) => {
    const room = rooms.get(roomCode);
    if (!room || room.hostSocketId !== socket.id) return;
    room.latestSnapshot = snapshot;
    if (snapshot && snapshot.status === 'finished') {
      room.status = 'finished';
    }
    socket.to(roomCode).emit('room:state', { roomCode, snapshot, events: events || [] });
  });

  // Spectator ("Vue visiteur")
  socket.on('room:spectate', ({ roomCode } = {}, cb) => {
    const code = String(roomCode || '').trim().toUpperCase();
    const room = rooms.get(code);
    if (!room) {
      if (typeof cb === 'function') cb({ ok: false, error: 'Aucune partie active avec ce code.' });
      return;
    }
    cleanupSocketFromRooms(socket);
    room.spectators.add(socket.id);
    socket.join(code);
    broadcastRoomList();
    io.to(code).emit('room:lobby', serializeRoomSummary(room));
    if (room.latestSnapshot) {
      socket.emit('room:state', { roomCode: code, snapshot: room.latestSnapshot, events: [] });
    }
    if (typeof cb === 'function') cb({ ok: true, roomCode: code, summary: serializeRoomSummary(room) });
  });

  socket.on('room:leave', () => {
    cleanupSocketFromRooms(socket);
  });

  socket.on('disconnect', () => {
    cleanupSocketFromRooms(socket);
  });
});

server.listen(PORT, () => {
  console.log(`LE LABYRINTHE (Sleep & Survive) running on http://localhost:${PORT}`);
});
