# LAST LAWN

A browser lane-defense game in a grim, realistic style. Everything is built procedurally with Three.js: no model files and no image assets.

The dead come off the highway at dusk. The houses on Alder Street have nothing but their front gardens. You plant defenders in the lawns on a strict budget, and they fight anything that steps onto the grass.

- **Cinematic opening:** the horde arrives along the highway and off-ramp, filmed with movie-style shots, a letterbox and depth of field.
- **Three game cameras:** an overhead tactical view, a low street-level view and a corner view (keys `1`, `2`, `3`).
- **Five evenings,** each with its own budget. Stars depend on how little you spend. Winning one shows what the next evening brings (a new plant and a new kind of zombie) and leads straight into it.
- **Five plants, no income:** every dollar comes from the evening's budget.

| Plant | Cost | Role |
|---|---|---|
| Bramblewhip | $50 | Thorny brawler that lashes anything in reach |
| Boxwood Hedge | $40 | A wall that soaks bites |
| Burrpod Mortar | $100 | Lobs heavy burrs down the lane |
| Stranglevine | $75 | Grabs and slows, squeezes slowly |
| Hogweed | $125 | Sprays caustic sap over an area |

There are five kinds of zombie: walkers, crawlers, runners, riot-gear dead and bloaters.

## Play

You need Node 18 or newer. There are no dependencies to install.

```
npm start
```

Then open http://localhost:5178. Three.js loads from the jsDelivr CDN, so you need an internet connection.

**Controls:**

| Key | Action |
|---|---|
| `Q` `W` `E` `R` `T` | Pick a plant card |
| Left click | Plant it on a lawn tile |
| `Enter` | Send the next wave |
| `F` | Switch between 1× and 1.5× speed |
| `Enter` (result screen) | Next evening after a win, try again after a loss |
| `Space` or `Esc` | Pause |
| `1` `2` `3` | Switch camera |
| `Space`, `Enter` or `Esc` | Skip a cutscene |

## Develop

```
npm test                         # deterministic simulation and layout tests
node tools/balance.mjs           # plays every evening with scripted layouts and reports win/loss and stars
node tools/build-artifact.mjs    # writes dist/ for single-page hosting
```

The game rules live in `src/game/` (`sim.js` is pure and deterministic). Everything in `src/actors`, `src/world`, `src/camera` and `src/fx` only draws what the simulation says.
