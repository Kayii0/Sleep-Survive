(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./constants'));
  } else {
    root.DedaleMazeGenerator = factory(root.DedaleConstants);
  }
})(typeof self !== 'undefined' ? self : this, function (C) {
  const { TILE, MAZE_COLS, MAZE_ROWS, DOOR_GLYPHS, DOOR_EFFECTS } = C;

  function createRng(seed) {
    let s = (seed || Date.now()) >>> 0;
    return function rand() {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 4294967296;
    };
  }

  function pickEffectId(rand) {
    const keys = Object.keys(DOOR_EFFECTS);
    return keys[Math.floor(rand() * keys.length)];
  }

  function generateMaze(seed) {
    const rand = createRng(seed);
    const cols = MAZE_COLS;
    const rows = MAZE_ROWS;
    const grid = Array.from({ length: rows }, () => Array(cols).fill(TILE.WALL_SOLID));
    const wallHp = {}; // "r,c" -> hp for destructible walls

    // 1. Recursive backtracker on odd coordinates
    const stack = [[1, 1]];
    grid[1][1] = TILE.FLOOR;

    const dirs = [
      [0, -2],
      [2, 0],
      [0, 2],
      [-2, 0]
    ];

    while (stack.length > 0) {
      const [cx, cy] = stack[stack.length - 1];
      const shuffled = dirs.slice().sort(() => rand() - 0.5);
      let carved = false;
      for (const [dx, dy] of shuffled) {
        const nx = cx + dx;
        const ny = cy + dy;
        if (nx > 0 && nx < cols - 1 && ny > 0 && ny < rows - 1 && grid[ny][nx] === TILE.WALL_SOLID) {
          grid[cy + dy / 2][cx + dx / 2] = TILE.FLOOR;
          grid[ny][nx] = TILE.FLOOR;
          stack.push([nx, ny]);
          carved = true;
          break;
        }
      }
      if (!carved) stack.pop();
    }

    // 2. Open spawn zones cleanly
    const spawn1 = { col: 1, row: 1 };
    const spawn2 = { col: 1, row: rows - 2 };
    const exitCell = { col: cols - 2, row: Math.floor(rows / 2) };
    grid[spawn1.row][spawn1.col] = TILE.FLOOR;
    grid[spawn2.row][spawn2.col] = TILE.FLOOR;
    grid[exitCell.row][exitCell.col] = TILE.EXIT;

    // 3. Braid some dead-ends & add destructible / reinforced walls
    for (let r = 1; r < rows - 1; r++) {
      for (let c = 1; c < cols - 1; c++) {
        if (grid[r][c] !== TILE.WALL_SOLID) continue;

        const horizFloors = grid[r][c - 1] === TILE.FLOOR && grid[r][c + 1] === TILE.FLOOR;
        const vertFloors = grid[r - 1][c] === TILE.FLOOR && grid[r + 1][c] === TILE.FLOOR;

        // Avoid blocking spawn/exit directly with special walls
        const nearExit = Math.abs(c - exitCell.col) <= 1 && Math.abs(r - exitCell.row) <= 1;
        if (nearExit) continue;

        if (horizFloors || vertFloors) {
          const roll = rand();
          if (roll < 0.14) {
            // Extra open loop
            grid[r][c] = TILE.FLOOR;
          } else if (roll < 0.42) {
            // Destructible sandstone wall creating a real shortcut!
            grid[r][c] = TILE.WALL_DESTRUCTIBLE;
            wallHp[`${r},${c}`] = 2;
          } else if (roll < 0.58) {
            // Reinforced obsidian wall (indestructible decoy!)
            grid[r][c] = TILE.WALL_REINFORCED;
          }
        }
      }
    }

    // 4. Place Doors on floor passages (avoiding spawns and exit)
    const candidateDoors = [];
    for (let r = 1; r < rows - 1; r++) {
      for (let c = 1; c < cols - 1; c++) {
        if (grid[r][c] !== TILE.FLOOR) continue;
        if ((c === spawn1.col && r === spawn1.row) || (c === spawn2.col && r === spawn2.row)) continue;
        if (Math.abs(c - exitCell.col) <= 1 && Math.abs(r - exitCell.row) <= 1) continue;
        if (c <= 2 && r <= 2) continue;

        const isHorizCorridor =
          grid[r - 1][c] !== TILE.FLOOR &&
          grid[r + 1][c] !== TILE.FLOOR &&
          grid[r][c - 1] === TILE.FLOOR &&
          grid[r][c + 1] === TILE.FLOOR;
        const isVertCorridor =
          grid[r][c - 1] !== TILE.FLOOR &&
          grid[r][c + 1] !== TILE.FLOOR &&
          grid[r - 1][c] === TILE.FLOOR &&
          grid[r + 1][c] === TILE.FLOOR;

        if (isHorizCorridor || isVertCorridor) {
          candidateDoors.push({ col: c, row: r, orient: isHorizCorridor ? 'V' : 'H' });
        }
      }
    }

    // Shuffle and pick up to 22 well-spaced doors
    candidateDoors.sort(() => rand() - 0.5);
    const doors = [];
    for (const cand of candidateDoors) {
      if (doors.length >= 22) break;
      const tooClose = doors.some(
        (d) => Math.abs(d.col - cand.col) + Math.abs(d.row - cand.row) < 3
      );
      if (tooClose) continue;

      grid[cand.row][cand.col] = TILE.DOOR;
      const glyphObj = DOOR_GLYPHS[Math.floor(rand() * DOOR_GLYPHS.length)];
      doors.push({
        id: `door_${cand.row}_${cand.col}`,
        col: cand.col,
        row: cand.row,
        orient: cand.orient,
        glyph: glyphObj.id,
        effectId: pickEffectId(rand),
        mystery: rand() < 0.45, // ~45% ne révèlent rien visuellement !
        cooldownUntil: 0,
        triggerCount: 0
      });
    }

    // 5. Bot spawn locations far enough from player 1 & player 2 spawns
    const botSpawns = [];
    for (let r = 1; r < rows - 1; r += 2) {
      for (let c = 7; c < cols - 2; c += 2) {
        if (
          grid[r][c] === TILE.FLOOR &&
          Math.abs(c - spawn1.col) + Math.abs(r - spawn1.row) > 8 &&
          Math.abs(c - spawn2.col) + Math.abs(r - spawn2.row) > 6
        ) {
          botSpawns.push({ col: c, row: r });
        }
      }
    }
    botSpawns.sort(() => rand() - 0.5);

    return {
      seed: seed || Date.now(),
      cols,
      rows,
      grid,
      wallHp,
      doors,
      spawn1,
      spawn2,
      exitCell,
      botSpawns: botSpawns.slice(0, 6)
    };
  }

  return { generateMaze, pickEffectId };
});
