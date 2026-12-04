(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.DedaleConstants = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  const TILE = {
    FLOOR: 0,
    WALL_SOLID: 1,       // Mur standard du bunker désertique
    WALL_DESTRUCTIBLE: 2,// Grès fissuré destructible au laser (raccourci !)
    WALL_REINFORCED: 3,  // Obsidienne renforcée indestructible (fait perdre du temps/renvoie le tir)
    DOOR: 4,             // Porte à effets dynamiques
    EXIT: 5              // Sas d'Extraction / Oasis (sortie du labyrinthe)
  };

  const CELL_SIZE = 48;
  const MAZE_COLS = 25;
  const MAZE_ROWS = 19;
  const GAME_DURATION_MS = 120000; // 2 minutes contre la montre

  const DOOR_GLYPHS = [
    { id: 'SOL', symbol: '☀', label: 'Sol', color: '#e5c85c' },
    { id: 'MIRAGE', symbol: '◈', label: 'Mirage', color: '#ff9e44' },
    { id: 'OASIS', symbol: '❖', label: 'Oasis', color: '#5ce5b8' },
    { id: 'DUNE', symbol: '▲', label: 'Dune', color: '#d48cff' }
  ];

  const DOOR_EFFECTS = {
    POINTS_SURGE: {
      id: 'POINTS_SURGE',
      name: 'Coffre Solaire',
      desc: '+200 points (ou inverse si Mirage Comptable !)',
      category: 'positive',
      icon: '+★'
    },
    POINTS_DRAIN: {
      id: 'POINTS_DRAIN',
      name: 'Taxe de Tempête',
      desc: '-120 points',
      category: 'negative',
      icon: '-★'
    },
    INVERT_CONTROLS: {
      id: 'INVERT_CONTROLS',
      name: 'Coup de Chaleur',
      desc: 'Commandes inversées pendant 8s !',
      category: 'chaos',
      durationMs: 8000,
      icon: '⇄'
    },
    INVERT_POINTS: {
      id: 'INVERT_POINTS',
      name: 'Mirage Comptable',
      desc: 'Les gains deviennent des pertes (et inversement) pendant 10s !',
      category: 'chaos',
      durationMs: 10000,
      icon: '±'
    },
    CONTROL_LOSS: {
      id: 'CONTROL_LOSS',
      name: 'Tempête Magnétique',
      desc: 'Perte temporaire des commandes (2.5s) puis sprint !',
      category: 'chaos',
      durationMs: 2500,
      icon: '⚡'
    },
    MULTI_STAGE_STORM: {
      id: 'MULTI_STAGE_STORM',
      name: 'Déphasage 3 Temps',
      desc: '0-4s Turbo +100pts → 4-8s Commandes inversées → 8-12s Bouclier',
      category: 'multi',
      durationMs: 12000,
      icon: '⟳'
    },
    TELEPORT: {
      id: 'TELEPORT',
      name: 'Faille Spatiale',
      desc: 'Téléportation vers un autre secteur du labyrinthe !',
      category: 'chaos',
      icon: '◎'
    },
    WEAPON_TRIPLE: {
      id: 'WEAPON_TRIPLE',
      name: 'Accessoire : Triple Laser',
      desc: 'Tir en éventail (3 rayons) pendant 14s',
      category: 'weapon',
      durationMs: 14000,
      icon: '⫰'
    },
    WEAPON_RICOCHET: {
      id: 'WEAPON_RICOCHET',
      name: 'Accessoire : Laser Ricochet',
      desc: 'Les tirs rebondissent sur les murs pendant 14s',
      category: 'weapon',
      durationMs: 14000,
      icon: '⤾'
    },
    WEAPON_SOLAR: {
      id: 'WEAPON_SOLAR',
      name: 'Accessoire : Rayon Solaire',
      desc: 'Détruit les murs fissurés en 1 tir & perce les bots (12s)',
      category: 'weapon',
      durationMs: 12000,
      icon: '━'
    },
    THERMAL_SCANNER: {
      id: 'THERMAL_SCANNER',
      name: 'Accessoire : Scanner Thermique',
      desc: 'Révèle les portes cachées et murs fragiles pendant 15s',
      category: 'positive',
      durationMs: 15000,
      icon: '⌖'
    },
    SURPRISE_SOUND: {
      id: 'SURPRISE_SOUND',
      name: 'Signal Psychédélique',
      desc: 'Onde sonore déroutante & mutation immédiate des portes !',
      category: 'chaos',
      icon: '♫'
    },
    TIME_WARP_PLUS: {
      id: 'TIME_WARP_PLUS',
      name: 'Réserve d\'Oxygène',
      desc: '+12 secondes au chrono et stabilisation du pouls',
      category: 'positive',
      icon: '+⏱'
    },
    TIME_WARP_MINUS: {
      id: 'TIME_WARP_MINUS',
      name: 'Fissure Thermique',
      desc: '-8 secondes au chrono et hausse du stress',
      category: 'negative',
      icon: '-⏱'
    }
  };

  // Séquences spécifiques de 3 portes qui déclenchent un effet spécial
  const DOOR_SEQUENCES = [
    {
      sequence: ['SOL', 'SOL', 'SOL'],
      id: 'PROTOCOLE_HELIOS',
      name: 'Protocole Hélios',
      desc: '+500 pts, Rayon Solaire & +10s !',
      bonusPoints: 500,
      bonusTimeMs: 10000,
      grantWeapon: 'SOLAR'
    },
    {
      sequence: ['MIRAGE', 'OASIS', 'SOL'],
      id: 'MIRAGE_LUCIDE',
      name: 'Mirage Lucide',
      desc: 'Purge tous les malus, +400 pts & Bouclier !',
      bonusPoints: 400,
      purgeNegatives: true,
      grantShieldMs: 10000
    },
    {
      sequence: ['DUNE', 'MIRAGE', 'DUNE'],
      id: 'ONDE_SISMIQUE',
      name: 'Onde Sismique',
      desc: 'Brise les murs destructibles proches, étourdit les bots & +350 pts !',
      bonusPoints: 350,
      shockwave: true
    },
    {
      sequence: ['OASIS', 'OASIS', 'OASIS'],
      id: 'REGEN_EXPEDITION',
      name: 'Oasis Parfaite',
      desc: '+450 pts, SpO2 100% & Scanner Thermique !',
      bonusPoints: 450,
      grantScannerMs: 15000
    }
  ];

  const WEAPON_MODES = {
    STANDARD: { id: 'STANDARD', name: 'Laser Standard', cooldownMs: 220, speed: 620, color: '#e5c85c', bounces: 0, count: 1, spread: 0, damage: 1, pierce: false },
    TRIPLE: { id: 'TRIPLE', name: 'Triple Éventail', cooldownMs: 280, speed: 600, color: '#ff9e44', bounces: 0, count: 3, spread: 0.22, damage: 1, pierce: false },
    RICOCHET: { id: 'RICOCHET', name: 'Laser Ricochet', cooldownMs: 260, speed: 660, color: '#5ce5b8', bounces: 3, count: 1, spread: 0, damage: 1, pierce: false },
    SOLAR: { id: 'SOLAR', name: 'Rayon Solaire', cooldownMs: 320, speed: 780, color: '#fff099', bounces: 0, count: 1, spread: 0, damage: 3, pierce: true }
  };

  return {
    TILE,
    CELL_SIZE,
    MAZE_COLS,
    MAZE_ROWS,
    GAME_DURATION_MS,
    DOOR_GLYPHS,
    DOOR_EFFECTS,
    DOOR_SEQUENCES,
    WEAPON_MODES
  };
});
