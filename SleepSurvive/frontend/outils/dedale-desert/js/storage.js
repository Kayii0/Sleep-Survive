// Persistance des classements (localStorage + API serveur optionnelle) et flux Visiteur temps réel
(function (global) {
  'use strict';

  const STORAGE_KEY = 'dedale_desert_leaderboard_v1';
  const SNAPSHOT_KEY = 'dedale_desert_live_snapshot';
  const CHANNEL_NAME = 'dedale-desert-sync';

  const DEFAULT_RECORDS = [
    { pseudo: 'Mirage-7', mode: 'solo', score: 1840, doors: 7, clicks: 34, day: 125, o2: 58, bpm: 104, time: 68.4, won: true },
    { pseudo: 'Oasis-Alpha', mode: 'chaos', score: 1520, doors: 9, clicks: 48, day: 125, o2: 31, bpm: 132, time: 79.2, won: true },
    { pseudo: 'Sirocco', mode: 'solo', score: 960, doors: 5, clicks: 27, day: 84, o2: 42, bpm: 118, time: 94.0, won: false },
    { pseudo: 'Nomade-BTS', mode: 'duo', score: 1290, doors: 6, clicks: 41, day: 125, o2: 64, bpm: 96, time: 73.5, won: true }
  ];

  function loadLeaderboard(storage = typeof localStorage !== 'undefined' ? localStorage : null) {
    if (!storage) return DEFAULT_RECORDS.slice();
    try {
      const raw = storage.getItem(STORAGE_KEY);
      if (!raw) {
        storage.setItem(STORAGE_KEY, JSON.stringify(DEFAULT_RECORDS));
        return DEFAULT_RECORDS.slice();
      }
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : DEFAULT_RECORDS.slice();
    } catch {
      return DEFAULT_RECORDS.slice();
    }
  }

  function saveScore(entry, storage = typeof localStorage !== 'undefined' ? localStorage : null) {
    const list = loadLeaderboard(storage);
    list.push({
      pseudo: String(entry.pseudo || 'Nomade').slice(0, 20),
      mode: entry.mode || 'solo',
      score: Number(entry.score) || 0,
      doors: Number(entry.doors) || 0,
      clicks: Number(entry.clicks) || 0,
      day: Number(entry.day) || 1,
      o2: Number(entry.o2) || 0,
      bpm: Number(entry.bpm) || 72,
      time: Number(entry.time) || 0,
      won: Boolean(entry.won)
    });
    const trimmed = list.slice(-100);
    if (storage) {
      try {
        storage.setItem(STORAGE_KEY, JSON.stringify(trimmed));
      } catch {
        // Ignorer quota dépassé
      }
    }
    return trimmed;
  }

  function resetLeaderboard(storage = typeof localStorage !== 'undefined' ? localStorage : null) {
    if (storage) {
      try {
        storage.setItem(STORAGE_KEY, JSON.stringify(DEFAULT_RECORDS));
      } catch {
        // Ignorer
      }
    }
    return DEFAULT_RECORDS.slice();
  }

  function sortLeaderboard(records, criterion = 'score') {
    const copy = records.slice();
    copy.sort((a, b) => {
      if (criterion === 'doors') return b.doors - a.doors || b.score - a.score;
      if (criterion === 'clicks') return b.clicks - a.clicks || b.score - a.score;
      if (criterion === 'time') {
        if (a.won !== b.won) return a.won ? -1 : 1;
        return a.time - b.time || b.score - a.score;
      }
      if (criterion === 'o2') return b.o2 - a.o2 || a.bpm - b.bpm;
      return b.score - a.score || b.doors - a.doors;
    });
    return copy;
  }

  class LiveSync {
    constructor({ room = 'DESERT-125', onSnapshot = () => {}, onRemoteInput = () => {}, onStatus = () => {} } = {}) {
      this.room = room;
      this.onSnapshot = onSnapshot;
      this.onRemoteInput = onRemoteInput;
      this.onStatus = onStatus;
      this.channel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel(CHANNEL_NAME) : null;
      this.socket = null;

      if (this.channel) {
        this.channel.onmessage = (ev) => {
          const msg = ev.data;
          if (!msg || msg.room !== this.room) return;
          if (msg.type === 'snapshot') {
            this.onSnapshot(msg.payload);
          } else if (msg.type === 'remote-input') {
            this.onRemoteInput(msg.payload);
          }
        };
      }

      if (typeof window !== 'undefined') {
        window.addEventListener('storage', (ev) => {
          if (ev.key === SNAPSHOT_KEY && ev.newValue) {
            try {
              const parsed = JSON.parse(ev.newValue);
              if (parsed.room === this.room && parsed.payload) {
                this.onSnapshot(parsed.payload);
              }
            } catch {
              // Ignorer JSON invalide
            }
          }
        });
      }

      this.tryConnectSocket();
    }

    setRoom(room) {
      this.room = (room || 'DESERT-125').trim().toUpperCase();
      if (this.socket && this.socket.connected) {
        this.socket.emit('join-room', this.room);
      }
    }

    tryConnectSocket() {
      if (typeof window === 'undefined' || typeof window.io !== 'function') {
        this.onStatus('Mode local (BroadcastChannel actif)');
        return;
      }
      try {
        this.socket = window.io();
        this.socket.on('connect', () => {
          this.socket.emit('join-room', this.room);
          this.onStatus(`Connecté au serveur Socket.IO (${this.room})`);
        });
        this.socket.on('spectate-snapshot', (payload) => this.onSnapshot(payload));
        this.socket.on('remote-input', (payload) => this.onRemoteInput(payload));
        this.socket.on('disconnect', () => this.onStatus('Serveur déconnecté — repli BroadcastChannel'));
      } catch {
        this.onStatus('Mode local (BroadcastChannel actif)');
      }
    }

    publishSnapshot(snapshot) {
      if (this.channel) {
        this.channel.postMessage({ type: 'snapshot', room: this.room, payload: snapshot });
      }
      if (this.socket && this.socket.connected) {
        this.socket.emit('player-snapshot', { room: this.room, payload: snapshot });
      }
      if (typeof localStorage !== 'undefined') {
        try {
          localStorage.setItem(SNAPSHOT_KEY, JSON.stringify({ room: this.room, payload: snapshot }));
        } catch {
          // Ignorer
        }
      }
    }

    sendRemoteInput(input) {
      if (this.channel) {
        this.channel.postMessage({ type: 'remote-input', room: this.room, payload: input });
      }
      if (this.socket && this.socket.connected) {
        this.socket.emit('remote-input', { room: this.room, payload: input });
      }
    }

    readLatestSnapshot() {
      if (typeof localStorage === 'undefined') return null;
      try {
        const raw = localStorage.getItem(SNAPSHOT_KEY);
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        return parsed.room === this.room ? parsed.payload : null;
      } catch {
        return null;
      }
    }
  }

  global.DedaleStorage = {
    DEFAULT_RECORDS,
    loadLeaderboard,
    saveScore,
    resetLeaderboard,
    sortLeaderboard,
    LiveSync
  };
})(typeof window !== 'undefined' ? window : globalThis);
