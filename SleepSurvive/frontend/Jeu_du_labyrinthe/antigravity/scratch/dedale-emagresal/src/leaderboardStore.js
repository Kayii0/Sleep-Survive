const fs = require('fs');
const path = require('path');

const DATA_DIR = path.join(__dirname, '..', 'data');
const DATA_FILE = path.join(DATA_DIR, 'leaderboards.json');

function ensureFile() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(DATA_FILE)) {
    fs.writeFileSync(DATA_FILE, JSON.stringify([], null, 2), 'utf8');
  }
}

function readAll() {
  ensureFile();
  try {
    const raw = fs.readFileSync(DATA_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch (err) {
    return [];
  }
}

function addEntry(payload) {
  const entries = readAll();
  const entry = {
    id: `run_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    pseudo: String(payload.pseudo || 'Survivant').trim().slice(0, 18) || 'Survivant',
    mode: String(payload.mode || 'solo'),
    score: Number(payload.score) || 0,
    doorsCrossed: Math.max(0, Number(payload.doorsCrossed) || 0),
    clicks: Math.max(0, Number(payload.clicks) || 0),
    shotsFired: Math.max(0, Number(payload.shotsFired) || 0),
    wallsDestroyed: Math.max(0, Number(payload.wallsDestroyed) || 0),
    botsTagged: Math.max(0, Number(payload.botsTagged) || 0),
    elapsedMs: Math.max(1000, Number(payload.elapsedMs) || 120000),
    extracted: Boolean(payload.extracted),
    psychoScore: Math.max(0, Math.min(100, Number(payload.psychoScore) || 50)),
    verdict: String(payload.verdict || 'APTE — ÉCLAIREUR DÉSERTIQUE').slice(0, 80),
    createdAt: new Date().toISOString()
  };

  entries.push(entry);
  // Keep latest 300 records to prevent unbounded growth
  const trimmed = entries.slice(-300);
  fs.writeFileSync(DATA_FILE, JSON.stringify(trimmed, null, 2), 'utf8');
  return entry;
}

function getLeaderboards() {
  const entries = readAll();
  const top = (arr, cmp) => arr.slice().sort(cmp).slice(0, 15);

  return {
    totalRuns: entries.length,
    byScore: top(entries, (a, b) => b.score - a.score || a.elapsedMs - b.elapsedMs),
    byDoors: top(entries, (a, b) => b.doorsCrossed - a.doorsCrossed || b.score - a.score),
    byClicks: top(entries, (a, b) => b.clicks - a.clicks || b.score - a.score),
    bySpeed: top(
      entries.filter((e) => e.extracted),
      (a, b) => a.elapsedMs - b.elapsedMs || b.score - a.score
    ),
    byWalls: top(entries, (a, b) => b.wallsDestroyed - a.wallsDestroyed || b.score - a.score),
    byPsycho: top(entries, (a, b) => b.psychoScore - a.psychoScore || b.score - a.score)
  };
}

module.exports = { addEntry, getLeaderboards };
