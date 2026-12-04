# LE LABYRINTHE — Sleep & Survive (Laser Game Evolution)

Jeu 2D en JavaScript avec **Node.js**, **Express** et **Socket.IO**, intégré à l'interface **Sleep & Survive** (Nuit de l'Info 2026 — Défi **Laser Game Evolution** / Hub Lycée Louise Michel - BTS SIO).

Le jeu sert également de **test psychotechnique et psychologique** pour évaluer la résistance au stress, aux mirages et à la désorientation d'un explorateur préparant une **expédition de 125 jours dans le désert**.

## Fonctionnalités principales

- **Labyrinthe 2D procédural** : couloirs désertiques, sas d'extraction **OASIS**, murs fissurés destructibles au laser (raccourcis) et murs blindés indestructibles (pénalité de temps `-1.5s` et ricochet).
- **Portes à effets dynamiques & mystères** :
  - ~45% des portes masquent leur nature (`?`), et toutes les portes **mutent toutes les 12 secondes**.
  - Effets : gains/pertes de points, **commandes inversées**, **points inversés**, **perte temporaire des commandes**, **effet multi-temps (3 phases)**, **téléportation**, **sons surprenants**, bonus/malus de temps, et **accessoires laser** (Triple Laser, Laser Ricochet, Rayon Solaire perçant, Scanner Thermique).
  - **Séquences de 3 portes** : enchaîner `SOL → SOL → SOL`, `MIRAGE → OASIS → SOL`, `DUNE → MIRAGE → DUNE` ou `OASIS → OASIS → OASIS` déclenche des protocoles spéciaux.
- **Modes de jeu** :
  - **Solo vs Bots** (drones IA qui patrouillent et ripostent au laser)
  - **2 Joueurs Local** (J1 : `ZQSD/WASD` + Souris/Espace, J2 : `Flèches` + `Entrée/Ctrl`)
  - **Multijoueur En Ligne (Socket.IO)** : création/rejoindre de salle par code (`EXP-XXXX`) jusqu'à 4 joueurs
  - **Vue Visiteur** : mode spectateur en temps réel (via code ou liste des salles actives, ou `?spectate=EXP-XXXX`)
- **Classements du serveur** : persistés dans `data/leaderboards.json` selon Score, Portes franchies, Clics, Vitesse d'extraction, Murs détruits et Indice Psychotechnique.
- **Audio 100% libre de droits** : bande son synthé désertique et bruitages générés en temps réel via Web Audio API.

## Lancement

```bash
npm install
npm start
```

Ouvrir ensuite `http://localhost:3000`.
