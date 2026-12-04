// Suite de tests automatisés du moteur, des portes, de l'O₂, du BPM, des bots et des classements
(function () {
  'use strict';

  const { TILE, TILE_SIZE, generateMaze, hasPathToExit, DedaleEngine } = window.DedaleEngine;
  const { sortLeaderboard, saveScore, resetLeaderboard } = window.DedaleStorage;

  const results = [];

  function assert(cond, msg) {
    if (!cond) throw new Error(msg);
  }

  function test(name, fn) {
    try {
      fn();
      results.push({ name, pass: true });
    } catch (err) {
      results.push({ name, pass: false, error: err.message });
    }
  }

  // 1. Génération du labyrinthe et chemin garanti jusqu'à la sortie
  test('Maze generation guarantees valid BFS path to EXIT across 10 seeds', () => {
    for (let s = 1; s <= 10; s++) {
      const eng = new DedaleEngine({ seed: s * 17, mode: s % 2 === 0 ? 'chaos' : 'solo' });
      assert(hasPathToExit(eng.grid, 1, 1), `No path to EXIT for seed ${s * 17}`);
      assert(eng.doors.length >= 9, 'Expected at least 9 dynamic doors');
    }
  });

  // 2. Collisions joueur contre murs solides et destructibles
  test('Player collision blocks movement into solid and destructible walls', () => {
    const eng = new DedaleEngine({ seed: 42 });
    eng.grid[1][2] = TILE.SOLID;
    const startX = eng.players[0].x;
    for (let i = 0; i < 20; i++) {
      eng.step(0.05, [{ dx: 1, dy: 0 }]);
    }
    assert(eng.players[0].x < 2 * TILE_SIZE, 'Player penetrated solid wall');
    assert(eng.players[0].x >= startX, 'Player moved unexpectedly backward');
  });

  // 3. Tirs laser, compteur de clics, destruction de mur fissuré et pénalité mur solide
  test('Lasers track clicks, break destructible walls (+40), and penalize solid wall hits (-20, -1.5s)', () => {
    const eng = new DedaleEngine({ seed: 7 });
    eng.bots = [];
    const p1 = eng.players[0];
    p1.x = 1.5 * TILE_SIZE;
    p1.y = 1.5 * TILE_SIZE;

    // Placer un mur destructible à droite (col 2, row 1)
    eng.grid[1][2] = TILE.DESTRUCTIBLE;
    eng.wallHp[1][2] = 2;

    eng.fireLaser(0, 0);
    assert(p1.clicks === 1, 'Click counter did not increment');
    for (let i = 0; i < 10; i++) eng.step(0.02, [{}]);
    assert(eng.wallHp[1][2] === 1, 'First laser hit should reduce destructible wall HP to 1');

    p1.fireCooldown = 0;
    eng.fireLaser(0, 0);
    for (let i = 0; i < 10; i++) eng.step(0.02, [{}]);
    assert(eng.grid[1][2] === TILE.EMPTY, 'Second laser hit should destroy destructible wall');
    assert(p1.wallsDestroyed === 1, 'wallsDestroyed should be 1');
    assert(p1.score === 40, `Expected score 40, got ${p1.score}`);

    // Placer un mur solide à col 3, row 1 et tirer dessus
    eng.grid[1][3] = TILE.SOLID;
    const beforeTime = eng.timeLeft;
    p1.fireCooldown = 0;
    eng.fireLaser(0, 0);
    for (let i = 0; i < 15; i++) eng.step(0.02, [{}]);
    assert(p1.score === 20, `Expected score 20 after solid penalty, got ${p1.score}`);
    assert(eng.timeLeft < beforeTime - 1.0, 'Expected time penalty on solid wall hit');
  });

  // 4. Accessoires Ricochet & Perforant
  test('Ricochet reflects off solid walls and Pierce destroys walls in 1 hit', () => {
    const eng = new DedaleEngine({ seed: 9 });
    eng.bots = [];
    const p1 = eng.players[0];
    p1.x = 1.5 * TILE_SIZE;
    p1.y = 1.5 * TILE_SIZE;
    p1.effects.ricochetShot = 10;
    eng.grid[1][2] = TILE.SOLID;

    eng.fireLaser(0, 0);
    assert(eng.lasers.length === 1 && eng.lasers[0].bouncesLeft === 3, 'Ricochet bouncesLeft should be 3');
    for (let i = 0; i < 2; i++) eng.step(0.02, [{}]);
    assert(eng.lasers.length === 1 && eng.lasers[0].vx < 0 && eng.lasers[0].bouncesLeft === 2, 'Ricochet laser should bounce back (vx < 0)');

    // Test Perforant
    eng.lasers = [];
    p1.effects.ricochetShot = 0;
    p1.effects.pierceShot = 10;
    p1.fireCooldown = 0;
    eng.grid[1][2] = TILE.DESTRUCTIBLE;
    eng.wallHp[1][2] = 2;
    eng.fireLaser(0, 0);
    for (let i = 0; i < 10; i++) eng.step(0.02, [{}]);
    assert(eng.grid[1][2] === TILE.EMPTY, 'Pierce laser should destroy wall in 1 hit');
  });

  // 5. Effets de portes : commandes inversées, points inversés, perte commandes, effet différé & mutation
  test('Doors apply inverted controls, inverted points, delayed secondary effects, and mutate over time', () => {
    const eng = new DedaleEngine({ seed: 12 });
    const p1 = eng.players[0];
    p1.x = 2.5 * TILE_SIZE;
    p1.y = 1.5 * TILE_SIZE;
    eng.grid[1][1] = TILE.EMPTY;
    eng.grid[1][2] = TILE.EMPTY;
    eng.grid[1][3] = TILE.EMPTY;

    // Inversion des commandes
    eng.applyDoorEffect(p1, { id: 'INVERT_CONTROLS', label: 'Cmd inv' }, false);
    const xBefore = p1.x;
    eng.step(0.05, [{ dx: 1, dy: 0 }]);
    assert(p1.x < xBefore, 'Inverted controls should move player left when pressing right');

    // Points inversés
    p1.effects.invertControls = 0;
    eng.applyDoorEffect(p1, { id: 'INVERT_POINTS', label: 'Pts inv' }, false);
    eng.applyDoorEffect(p1, { id: 'SCORE_UP', label: '+250' }, false);
    assert(p1.score < 0, `Score should be negative under INVERT_POINTS, got ${p1.score}`);

    // Effet secondaire retardé sur une porte
    const door = eng.doors[0];
    door.cooldown = 0;
    door.effect = { id: 'SCORE_UP', label: '+250' };
    door.secondaryEffect = { id: 'O2_SURGE', label: '+25% O2' };
    p1.effects.invertPoints = 0;
    p1.o2 = 50;
    eng.triggerDoor(p1, door);
    assert(eng.delayedEvents.length === 1, 'Expected delayed event queued by multi-effect door');
    for (let i = 0; i < 50; i++) eng.step(0.1, [{}]);
    assert(p1.o2 > 60, `Expected delayed O2_SURGE to boost O2 above 60, got ${p1.o2}`);

    // Mutation d'effet au fil du temps
    const shiftingDoor = eng.doors[1];
    shiftingDoor.shiftTimer = 0.05;
    eng.step(0.08, [{}]);
    assert(shiftingDoor.shiftTimer > 1, 'Door shiftTimer should reset after mutating effect');
  });

  // 6. Combos de séquence de portes
  test('Door sequence combo ☉ -> ☽ -> ⏳ triggers Eclipse du 125e Jour', () => {
    const eng = new DedaleEngine({ seed: 22 });
    const p1 = eng.players[0];
    p1.o2 = 50;
    p1.sequence = ['☉', '☽', '⏳'];
    const combo = eng.checkDoorSequence(p1);
    assert(combo === 'Éclipse du 125e Jour', `Unexpected combo: ${combo}`);
    assert(p1.combosTriggered === 1, 'combosTriggered should be 1');
    assert(p1.score === 600, `Expected +600 combo score, got ${p1.score}`);
    assert(p1.o2 === 80, `Expected +30 O2 to 80, got ${p1.o2}`);
  });

  // 7. O₂ déplétion, capsule O₂, et Game Over à 0 %
  test('O2 drains over time, refills with O2 canister, and triggers loss at 0%', () => {
    const eng = new DedaleEngine({ seed: 30 });
    eng.bots = [];
    const p1 = eng.players[0];
    const initialO2 = p1.o2;
    eng.step(0.1, [{}]);
    eng.step(0.1, [{}]);
    assert(p1.o2 < initialO2, 'O2 should decrease over time');

    // Ramassage capsule O₂
    p1.o2 = 40;
    eng.grid[1][1] = TILE.O2;
    p1.x = 1.5 * TILE_SIZE;
    p1.y = 1.5 * TILE_SIZE;
    eng.step(0.05, [{}]);
    assert(p1.o2 > 60 && eng.grid[1][1] === TILE.EMPTY, 'O2 canister should refill O2 and disappear');

    // Défaite à 0 %
    p1.o2 = 0.02;
    eng.step(0.1, [{}]);
    assert(eng.status === 'lost', `Expected status lost at 0% O2, got ${eng.status}`);
  });

  // 8. Rythme cardiaque (BPM) & historique 30 points
  test('Heart rate (BPM) responds to stress and keeps 30-sample ECG history', () => {
    const eng = new DedaleEngine({ seed: 33 });
    const p1 = eng.players[0];
    assert(p1.bpmHistory.length === 30, 'Initial bpmHistory should have 30 samples');
    const baseBpm = p1.bpm;
    eng.damagePlayer(p1, 10, 50);
    assert(p1.bpm > baseBpm, 'Damage should spike player BPM');
    for (let i = 0; i < 15; i++) eng.step(0.1, [{}]);
    assert(p1.bpm >= 58 && p1.bpm <= 178, 'BPM must remain within physiological bounds');
    assert(p1.bpmHistory.length === 30, 'bpmHistory must remain capped at 30 samples');
  });

  // 9. Bots : tir, élimination et récompense O₂
  test('Bots can be eliminated by player lasers and grant score + O2', () => {
    const eng = new DedaleEngine({ seed: 44 });
    const p1 = eng.players[0];
    p1.x = 1.5 * TILE_SIZE;
    p1.y = 1.5 * TILE_SIZE;
    eng.grid[1][2] = TILE.EMPTY;
    eng.grid[1][3] = TILE.EMPTY;
    eng.bots = [{ id: 'bot-test', x: 2.5 * TILE_SIZE, y: 1.5 * TILE_SIZE, radius: 12, vx: 0, vy: 0, dirTimer: 5, fireTimer: 5, hp: 1, speed: 0 }];
    p1.o2 = 70;
    eng.fireLaser(0, 0);
    for (let i = 0; i < 12; i++) eng.step(0.02, [{}]);
    assert(eng.bots.length === 0, 'Bot should be eliminated');
    assert(p1.botsEliminated === 1, 'botsEliminated should be 1');
    assert(p1.score === 180, `Expected 180 pts for bot elimination, got ${p1.score}`);
    assert(p1.o2 > 75, 'Eliminating a bot should restore +8% O2');
  });

  // 10. Mode Duo Local & Sortie Jour 125
  test('Duo Local spawns 2 players and reaching EXIT completes Day 125 with victory', () => {
    const eng = new DedaleEngine({ seed: 55, mode: 'duo', pseudo: 'Alice' });
    assert(eng.players.length === 2, 'Duo mode should spawn 2 players');
    const p1 = eng.players[0];
    p1.x = (eng.cols - 1.5) * TILE_SIZE;
    p1.y = (eng.rows - 1.5) * TILE_SIZE;
    eng.step(0.05, [{}]);
    assert(eng.status === 'won', `Expected status won on EXIT tile, got ${eng.status}`);
    assert(eng.day === 125, `Expected day 125 on victory, got ${eng.day}`);
  });

  // 11. Classements multi-critères (Score, Portes, Clics, Temps, O₂)
  test('Leaderboard sorts accurately by score, doors, clicks, time, and O2', () => {
    const sample = [
      { pseudo: 'A', score: 500, doors: 10, clicks: 15, time: 90, o2: 30, bpm: 120, won: true },
      { pseudo: 'B', score: 1200, doors: 4, clicks: 60, time: 45, o2: 85, bpm: 90, won: true },
      { pseudo: 'C', score: 900, doors: 7, clicks: 40, time: 20, o2: 95, bpm: 80, won: false }
    ];
    assert(sortLeaderboard(sample, 'score')[0].pseudo === 'B', 'Sort by score failed');
    assert(sortLeaderboard(sample, 'doors')[0].pseudo === 'A', 'Sort by doors failed');
    assert(sortLeaderboard(sample, 'clicks')[0].pseudo === 'B', 'Sort by clicks failed');
    assert(sortLeaderboard(sample, 'time')[0].pseudo === 'B', 'Sort by winning time failed');
    assert(sortLeaderboard(sample, 'o2')[0].pseudo === 'C', 'Sort by O2 failed');

    // Persistance mémoire simulée
    const mem = new Map();
    const mockStorage = {
      getItem: (k) => (mem.has(k) ? mem.get(k) : null),
      setItem: (k, v) => mem.set(k, v)
    };
    resetLeaderboard(mockStorage);
    const updated = saveScore({ pseudo: 'Testeur', mode: 'solo', score: 2500, doors: 8, clicks: 30, day: 125, o2: 75, bpm: 95, time: 52, won: true }, mockStorage);
    assert(updated.some((x) => x.pseudo === 'Testeur'), 'Saved score not found in storage');
  });

  // Affichage des résultats dans tests.html
  const passed = results.filter((r) => r.pass).length;
  const summaryEl = document.getElementById('test-summary');
  const listEl = document.getElementById('test-list');

  if (summaryEl && listEl) {
    summaryEl.textContent = `${passed} / ${results.length} tests réussis`;
    summaryEl.setAttribute('data-status', passed === results.length ? 'pass' : 'fail');
    listEl.innerHTML = results
      .map(
        (r) =>
          `<li class="${r.pass ? 'pass' : 'fail'}"><strong>[${r.pass ? 'PASS' : 'FAIL'}]</strong> ${r.name}${r.error ? ` — <code>${r.error}</code>` : ''}</li>`
      )
      .join('');
  }

  window.__DEDALE_TEST_RESULTS__ = { total: results.length, passed, results };
})();
