# LAST LAWN — Design

*A cinematic zombie lawn-defense game for the browser. Original game in the lane-defense genre; no characters, names, art or look taken from Plants vs. Zombies or The Walking Dead.*

## 1. Intent

Other people will play it from a link. It should feel like two things joined together:

1. **An experience** — a short film: a horde of slow, rotting walkers coming down a dusk highway, taking the off-ramp, and spilling into a quiet suburban street where families still have their lights on.
2. **A game** — the moment they step off the street onto a front lawn, the plants rooted there wake up and fight. You have a fixed budget per level and no way to earn more, so every plant is a real decision.

The mood is grounded and grim (a prestige zombie drama), not cartoonish. Realism comes from lighting, atmosphere, materials and motion.

## 2. Goals, non-goals, anti-goals

**Goals**
- Cinematic intro with film-style shots, skippable, that hands off smoothly into level 1.
- Lane-defense gameplay on the lawns in front of three houses.
- Strict fixed budget per level. No resource-producing plant, no income, no refunds.
- Five basic levels that introduce zombie types one at a time.
- Three switchable gameplay cameras, all usable for placing plants.
- Runs in a modern desktop browser with nothing to install.

**Non-goals (for this version)**
- Photoreal scanned models (code is structured so a glTF model can replace a procedural one later).
- Mobile/touch support, multiplayer, accounts, level editor, voice acting.

**Anti-goals — it fails if:**
- It looks or reads like a reskin of Plants vs. Zombies (no peashooter-style heads, no sun, no cartoon faces, no copied names).
- It's cartoony or bright. Zombies should look like dead people, not mascots.
- The budget is soft (income trickling in would gut the core decision).
- The camera work in the intro feels like a game camera instead of a film camera.

## 3. Constraints

- Browser, Three.js (loaded from a CDN via import map), plain ES modules, no build step.
- No downloaded art assets: geometry, textures (canvas-generated) and audio (Web Audio synthesis) are made in code.
- Target: smooth on a mid-range laptop. A **Quality: High / Low** toggle trims grass density, shadows and post-processing.
- Static files only, so it can be hosted anywhere (itch.io, GitHub Pages, any static host).

## 4. Approaches considered

| Approach | Trade-off |
|---|---|
| **A. Browser, everything procedural** *(chosen)* | Plays from a link, buildable and testable here end to end. Cinematic rather than photoreal up close. |
| B. Browser + downloaded realistic models | Much closer to photoreal, but the user must source/download models (accounts, licenses), heavier load. Possible later upgrade from A. |
| C. Unreal Engine 5 | Truly photoreal, but multi-GB download for players, needs Unreal installed, can't be built or tested from here. |

**Picked: A**, because players should be able to just open a link, and it can be upgraded toward B without rewriting the game.

## 5. The world

One continuous map, used by both the intro and the game.

- **Highway** (far end): four lanes, concrete barriers, overpass, a green exit sign for a fictional exit ("EXIT 14 — ALDER ST"), abandoned cars with open doors, a burning wreck, drifting smoke.
- **Off-ramp** curving down into the suburb, flickering streetlight.
- **Alder Street**: asphalt with cracks and faded markings, curbs, sidewalk, storm drain, streetlights, parked cars.
- **Three houses** on one side of the street: siding, shingled roofs, porches with a front door, warm lit windows (people inside), mailboxes, picket fence pieces, trees, driveways between lots.
- **Front lawns**: dense, wind-swayed grass. This is the play area.
- **Time of day**: last light of dusk — low orange sun, long shadows, blue fog, streetlights coming on.

## 6. The game

### Board
- The three lawns form a grid of **9 columns × 5 rows** (each lawn is 3 columns wide; driveways separate them visually).
- Row 0 touches the sidewalk; row 4 touches the house porches.
- Zombies walk **down the street** from the off-ramp end, peel off at their assigned column, cross the sidewalk, and walk the column toward the porch.
- **Plants can only be placed on lawn tiles and only attack zombies that are on lawn tiles.** On the street, zombies are untouchable — that's the "they reach the street, then the lawn bites back" beat.

### Losing and winning
- A zombie that reaches row 4 attacks that house's **front door** (door has HP, shown above the porch). Plants can still hit it while it's there.
- **A door breaking = level lost.**
- **Surviving all waves = level won.** Leftover budget is shown as the level's score (and stars: 1 for winning, 2 for ≥25% budget left, 3 for ≥50%).

### Budget
- Each level gives a fixed amount (e.g. $300 in level 1, rising in later levels). Tuned in playtesting.
- Plants cost money to place. No refunds; a plant destroyed by zombies is money lost.
- You can place plants any time, including before the first wave (a short "Prepare" phase with a Start Wave button).

### Plants (original)
| Plant | Real-world basis | Role | Cost* | Unlocks |
|---|---|---|---|---|
| **Bramblewhip** | blackberry bramble, thorned canes | Melee: lashes zombies on its tile and the 8 around it | $50 | L1 |
| **Boxwood Hedge** | dense clipped boxwood | Blocker: high HP, zombies must tear through it | $40 | L1 |
| **Burrpod Mortar** | a heavy gourd on a thick stalk | Ranged: lobs seed pods up its column toward the street (4 tiles), small splash | $100 | L2 |
| **Stranglevine** | strangler roots | Control: roots erupt and slow zombies within ~1.5 tiles, light damage over time | $75 | L3 |
| **Hogweed** | giant hogweed, caustic sap | Area: sprays a burning cone 2 tiles forward across 3 columns | $125 | L4 |

*Costs are starting values, tuned in playtesting.

Plants look like real plants (bark, thorns, leaves, sap), with motion cues when they attack: canes whip, pods arc, roots punch through soil, sap mists. No faces, no eyes.

### Zombies ("walkers")
| Type | Look | Behavior | First level |
|---|---|---|---|
| **Walker** | grey-green skin, torn everyday clothes, limping shamble | baseline speed and HP | L1 |
| **Crawler** | lost its legs, drags itself | slow, low HP, comes in groups | L2 |
| **Runner** | recently turned, less decay | fast, low HP | L3 |
| **Riot** | police-style riot helmet and vest (generic, no real insignia) | armor absorbs damage first, slow | L4 |
| **Bloater** | swollen, discolored | very high HP, bursts on death and damages nearby plants | L5 |

Zombies stop to tear at any plant blocking their column, then continue.

### Levels
| # | Name | New threat | Waves |
|---|---|---|---|
| 1 | First Sightings | Walkers | 3 |
| 2 | The Off-Ramp | Crawlers (+ Burrpod unlocked) | 3 |
| 3 | Rush Hour | Runners (+ Stranglevine) | 4 |
| 4 | Riot Line | Riot walkers (+ Hogweed) | 4 |
| 5 | The Herd | Bloaters + everything, big final wave | 5 |

Progress (unlocked levels, best stars) is saved in the browser.

### Gameplay cameras (keys 1 / 2 / 3, or an on-screen button)
1. **Tactical** — high overhead angle over the lawns; clearest for planning.
2. **Street** — low, from the street looking toward the houses, zombies in the foreground; most immersive.
3. **Corner** — a three-quarter angle from across the street at the highway end, watching the horde come in.

Cameras move between angles smoothly. Planting works in all three (click a plant card, then a lawn tile; right-click or Esc cancels).

## 7. The experience (cinematic intro)

About 60–75 seconds, skippable at any time, letterboxed, with shallow depth of field and a slow push on every shot:

1. **Aerial** — slow drone drift over the dusk highway: abandoned cars, smoke, a burning wreck.
2. **Ground level** — low tracking shot alongside shambling feet on asphalt.
3. **The lead walker** — close shot as it passes under the exit sign.
4. **The off-ramp** — the horde pours down the ramp; a streetlight flickers.
5. **Alder Street** — they turn onto the street; a window light goes out in one house.
6. **The lawns** — camera low in the grass; the plants stir.
7. **First contact** — a walker steps onto the grass and a bramble lashes it. Cut to black, title card, then the camera glides into the Tactical view and level 1 begins.

Each level also opens with a short (~6 s, skippable) flyover showing that level's horde on the highway.

## 8. Look and sound

- **Lighting**: low sun with soft shadows, sky and fog colored to match, streetlights and warm windows glowing.
- **Post-processing**: bloom, ambient occlusion, film grain, vignette, color grade (teal shadows, amber highlights), depth of field in cinematics.
- **Materials**: physically based materials with generated textures for asphalt, concrete, siding, shingles, bark, skin and fabric.
- **Zombies**: jointed bodies with procedural animation (limp, head loll, dragging arms, staggered timing so no two move alike), hit flinches, dismemberment-free deaths (collapse and fade). Mature tone but no extreme gore.
- **Sound**: synthesized wind, distant groans, footsteps, plant impacts, a low cinematic drone in the intro.

## 9. How the code is laid out

- `index.html` — page, HUD markup, import map for Three.js.
- `src/main.js` — boot, game states (title → intro → level select → level → result).
- `src/world/` — environment (sky, lighting, highway, street, houses, lawn grass).
- `src/actors/` — zombie and plant builders + behaviors. Each actor has a `createModel()` hook so a glTF model can replace the procedural one later.
- `src/game/` — grid, budget, waves, levels, combat.
- `src/camera/` — cinematic shot sequencer and the three gameplay cameras.
- `src/fx/` — post-processing, particles (sap, dust, smoke, pod bursts), audio.

## 10. Calls I made (yours to change)

- Name "LAST LAWN" and street name "Alder Street".
- Losing = any one front door broken.
- No refunds when removing plants (strict budget); leftover budget becomes the score/stars.
- Plant lineup, zombie lineup, level names and wave counts above.
- Gore level: grim and bloody-looking, but no dismemberment.
- Desktop only for this version.

## 11. Left to the builder

- Exact numbers (HP, speeds, damage, budgets, wave timings), tuned by playtesting.
- Exact shot timings and lenses in the intro.
- Particle and audio details.
