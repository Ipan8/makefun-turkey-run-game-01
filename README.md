[![make.fun · turkey-run-game-01](https://make.fun/badge/turkey-run-game-01.svg)](https://make.fun/bounty/turkey-run-game-01?utm_source=github&utm_medium=readme&utm_campaign=turkey-run-game-01)
[![rank](https://make.fun/badge/turkey-run-game-01/Ipan8/makefun-turkey-run-game-01/rank.svg)](https://make.fun/bounty/turkey-run-game-01)
[![reward](https://make.fun/badge/turkey-run-game-01/Ipan8/makefun-turkey-run-game-01/reward.svg)](https://make.fun/bounty/turkey-run-game-01)

# Turkey Run — Escape Thanksgiving!

A complete side-scrolling escape game: you are a turkey fleeing the farmer
before Thanksgiving dinner. Run through an autumn farm, jump fences, hay
bales, pumpkins, the oven and the carving knife, duck under low branches,
grab corn for points — and reach the forest 2000 m away before the farmer
catches you.

## Play

Open `game/index.html` in a desktop browser (Chrome recommended), or serve it:

```sh
node main.ts --serve
# then open http://localhost:8080/
```

No network requests, no build step, no assets to download — all art is drawn
on canvas and all sounds are synthesized with WebAudio.

## Controls

| Input | Action |
| --- | --- |
| Space / Up / W | Jump (press twice for a double jump) |
| Down / S | Duck under low branches |
| P | Pause |
| R | Restart |
| M | Mute |
| Click / tap | Jump (tap on the title or end screens to start / restart) |

On-screen buttons below the game cover jump, duck, pause and mute for
mouse and touch play.

## Rules

- **3 lives.** Hitting an obstacle costs a life and lets the farmer lunge
  closer. Lose all 3 — or let the farmer catch you — and you are dinner.
- **The farmer chases you.** Every stumble closes the gap; clean running
  slowly opens it again. Watch the FARMER bar at the bottom.
- **Corn is points:** 10 per cob, 25 per golden cob. A rare maple leaf
  grants a shield that absorbs one hit.
- **Escape:** reach **2000 m** and you win (+500 escape bonus). The final
  top-10 games are playable on makefun.gg — this one is built to be played,
  not just watched.
- **Speed rises** as you run further. Best score is kept in the browser.

## Files

- `main.ts` — Node 22 entrypoint: validates the deliverables
  (`node main.ts --check`) or serves the game (`node main.ts --serve`).
- `game/index.html` — the game page.
- `game/game.js` — the whole game: physics, spawning, collisions, AI-free
  farmer chase, canvas art, synthesized sounds, HUD, screens.
- `game/style.css` — page styles.
- `screenshots/` — real renders of the game's own code: title, a run in
  play, caught, escaped.

## License

MIT — see [LICENSE](LICENSE).
