# Island Resort Tycoon (prototype)

A premium mobile tycoon game: grow a tiny island into a five-star resort, check guests in by
hand, and watch them walk your paths and spend money.

This repository holds the proof of concept. The plan is in [docs/ROADMAP.md](docs/ROADMAP.md).
**M1–M5 are done:** island and construction, clock and ferry, check-in, needs and spending, and the nightly accounts, reviews and star rating. Pass 1 (depth) is done: a bigger island with land plots, tier-1 and tier-2 buildings, research, six guest types, stacked floors, and scenario 1 with medals, daily goals and an investor rescue; see [docs/CATALOGUE.md](docs/CATALOGUE.md). Then come the balance and graphics/GUI passes.
Play it on GitHub Pages: https://fortisross14-pixel.github.io/island-resort-tycoon/ (on a phone, "Add to Home Screen" installs it and it then plays offline).

![M3: dragging a backpacker onto a room shows the match score](docs/m3.png)

## Run it

```sh
npm install
npm run dev        # http://localhost:5173, also reachable from a phone on the same network
npm test           # simulation rules (Vitest)
npm run build      # type-check and build to dist/
```

## Controls

| Action | Touch | Mouse / keyboard |
|---|---|---|
| Pan | one finger, also while placing a building; or two fingers | drag, or middle-drag with a tool; `WASD` |
| Zoom | pinch, or the + and − buttons | wheel |
| Draw paths | pick **Footpath**, draw a curve or tap to extend the nearest path, then **Build** | `1`, then drag or click |
| Build | **Build** in the dock, pick a card, tap or drag to place it, then the green **Build** button | `2`–`9`, then click |
| Turn a building | **Rotate** | `R` (`Shift+R` back, `Shift`+wheel finely); hold `Alt` to stop it snapping to paths |
| Turn and tilt the view | twist two fingers, or the two arrows | right-drag, or `Q`/`E` |
| Design the Main Building | tap it to open the editor; pinch to zoom, twist to turn, **Plan** to see it from above; new rooms wait for **Build** | click it; wheel zooms, `Ctrl/Cmd+Z` undoes |
| Demolish (50% refund) | **Bulldoze**, tap or drag over what should go, then confirm | `X`, then click or drag |
| Answer an island event | tap a choice | click, or `1`–`4` |
| Undo (full refund) | **Undo** | `Ctrl/Cmd+Z` |
| Leave the tool | **Done** | `Esc` |
| Pause / speed | the round button in the dock; the 1×/2×/4× chip next to the clock | `Space` pauses |
| Check in a guest | **Guests** in the dock: drag a card onto a room, or tap a card then a room | same; `G` toggles the sheet |
| Building details | the ⓘ on a card, or long-press the card | Tab to a card, `I` |
| Islands, research, sound, reduce motion | the ••• menu | `Esc` closes the top layer |

Tap a guest or a building with no tool selected to open its panel. A venue's panel sets its price; a room's panel sets the nightly rate. At 23:00 the night report appears: tap a review to see where it happened, then **Start day** (or Enter).

## Layout

```
src/
  sim/        pure game rules, with no DOM or Three.js; unit tested
    buildings.ts   catalogue, costs, footprints
    world.ts       land, free-form paths, buildings at any angle, bolt-ons, placement rules, snapshots
    geometry.ts    turned rectangles: overlap, distance, corners
    strokes.ts     tidies what you draw into a path
    placing.ts     where a building snaps to beside a path
    mainBuilding.ts  the hotel you design: walls, rooms, furniture, floors
    designs.ts     room designs: layout, class, cost, versions, stamping into the hotel
    modules.ts     bolt-ons (balconies, water slide, terrace…)
    spots.ts       spot stars and building combos
    weather.ts     each month's weather, worked out from the resort's seed
    islandEvents.ts  events with choices
    history.ts     undo
    pathGraph.ts   cached walking distances over the footpaths
    sim.ts         clock, ferry, check-in queue and guest agents (fixed tick)
    match.ts       room match score: budget tier and wishes
    needs.ts       meters, venues, price steps, room rates
    reviews.ts     review lines, stars and the rating
    rng.ts         seeded RNG
  render/     Three.js
    stage.ts       renderer, orbiting perspective camera, picking, light, render-on-demand
    landform.ts    the smooth island surface; textures.ts and flora.ts dress it
    moduleModels.ts  bolt-on models
    weatherView.ts rain, cloud light and wet ground
    models.ts      low-poly building, palm and path models
    worldView.ts   keeps the scene in sync with the World; ghosts and highlights
    guestView.ts   instanced guests and the ferry
    coinPops.ts    floating +N coins on purchases
  ui/hud.ts   DOM overlay (Lagoon Glass): top chips, dock, build/guest/research sheet, toasts
  ui/sfx.ts   synthesized sound effects (WebAudio)
  ui/coach.ts guided first day
  ui/eventCard.ts  island events
  store.ts    saves: IndexedDB, with localStorage as the fallback
  ui/home.ts  the Archipelago home screen: missions, XP and research
  sim/profile.ts    experience, shared research, medals and mission unlocks
  sim/save.ts save parsing and the version migration chain
  sim/islands.ts    authored islands: terrain, heights and plots as text maps
  sim/calendar.ts   months and years for the clock and reports
  render/terrain.ts island terrain, water, jungle, rocks, palms and the pier
public/      web manifest, icons and the offline service worker
  ui/panel.ts guest and building info panel
  ui/report.ts night report
  game.ts     input handling and tools; glues sim, render and UI
tests/        Vitest specs for the sim
```

In the browser console, `game.world` and `game.sim` give you the live simulation.

## Deploy

Every push to the default branch builds, tests and publishes to GitHub Pages through
`.github/workflows/deploy.yml`. One-time setup: **Settings → Pages → Source: GitHub Actions**.
