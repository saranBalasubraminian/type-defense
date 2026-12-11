# Type Defense

An arcade tower-defense game you play by typing. Invaders march along the path toward your core, each carrying a word. Type the word to blast them before they get there.

**[▶ Play it live](https://saranbalasubraminian.github.io/type-defense/)**

![Type Defense: wave 4 with frost, pulse and laser towers](docs/screenshot.png)

## How to play

- **Type the word** on an invader to fire at it. The first letter locks on (the invader closest to your core wins if two share a letter), and the locked word turns yellow.
- **Don't miss.** Every correct letter builds your combo: 10 in a row gives x2 points, 20 gives x3, 30 or more gives x4. A wrong letter resets it.
- **Esc** (or Backspace) unlocks the target, and the letters you already typed stay typed. **Space** pauses. The game also pauses when you switch tabs.
- **Between waves**, spend coins in the shop: keys **1**–**4**, then **Enter** for the next wave.

| Tower | What it does | Levels |
| --- | --- | --- |
| FROST | Slows invaders near it | 25% → 35% → 45% slow, wider each level |
| PULSE | Each word you finish knocks letters off nearby invaders | 1 → 1 (wider) → 2 letters |
| LASER | Zaps a letter off the invader closest to your core | every 6s → 4.5s → 3s |
| REPAIR | Restores 3 core HP | |

Towers never touch the word you're typing, so the letter you're about to press can't change under you.

Waves get longer and faster, with longer words. Fast runners join from wave 2, armoured tanks with long words from wave 3, and a boss arrives every 5th wave. At game over you see your score, wave, WPM, accuracy, kills and best combo. A top-10 score lets you enter your initials on the **high score table, which is saved on your device only** (it is not an online leaderboard).

On a phone, tap the **TAP HERE TO TYPE** box to bring up the on-screen keyboard. A real keyboard is better.

## How it is built

Plain JavaScript and HTML5 Canvas: no frameworks, no libraries, no build step.

| File | What it does |
| --- | --- |
| `web/game.js` | All game rules, with no DOM: waves, spawning, movement, targeting, typing, scoring, towers, shop, stats, leaderboard. Seeded random numbers make it testable and repeatable. |
| `web/words.js` | About 450 words written for this game, tiered by length. A new invader gets a word whose first letter no other invader on screen is waiting for, so a keypress is never ambiguous. |
| `web/render.js` | Pixel-art sprites drawn from text grids in code, the path, the HUD, word labels that move out of each other's way, and effects (shots, explosions, laser beams, pulse rings, screen shake). |
| `web/main.js` | Screens, keyboard and touch input, chiptune sound effects made with Web Audio, saving scores, and a fixed-timestep game loop (60 updates a second, whatever the frame rate). |

The canvas draws at 480×270 game pixels, scaled up by a whole number of device pixels so the art stays sharp.

## Run it

```bash
npm start            # or: python -m http.server 8000 -d web
```

Then open http://localhost:8000.

## Tests

```bash
npm test             # or: node --test tests/*.test.js
```

27 tests cover:
- the word lists and the no-shared-first-letter rule
- wave growth, targeting, caps lock, misses, unlocking and pause
- combo scoring, WPM and accuracy
- the core taking damage, game over, and the shop (costs, max levels, repair)
- each tower's effect, and that towers leave your locked word alone
- the leaderboard (top 10, ordering, cleaned initials, malformed saved data)
- a full simulated game: a steady typist survives 6 waves, an idle player loses

The game was also played end to end in headless Edge with real key presses:
- start, a kill, a miss, lock and unlock, pause and resume
- clearing waves 1–3, buying towers with the coins earned, and the core falling
- saving initials, play again, and the high score table surviving a reload
- typing through the on-screen box in a phone layout
- no console errors

## Credits

Game design, art, words and sounds are original to this project. Pixel font: [Press Start 2P](https://fonts.google.com/specimen/Press+Start+2P) by CodeMan38, SIL Open Font License (`web/fonts/OFL.txt`).
