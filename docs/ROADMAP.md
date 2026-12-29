# POC roadmap

This is the plan for the **Prototype** milestone in the Game Design Document (about 3 weeks):

> One 10×10 island, footpaths, Basic Rooms, Snack Bar, Buffet, the morning ferry,
> drag-to-room check-in, guests walking and spending, and the night report.
> **The question it answers: is placing guests and watching them spend fun for 15 minutes?**

The prototype is split into five milestones, then three passes. Each milestone ends with
something you can play. The simulation (`src/sim`) stays pure TypeScript with no DOM or
Three.js, so every rule can be unit tested and a playtest harness can drive it headless.

Until the passes, testing covers rules and function only: balance numbers and visual polish
are deliberately left rough.

| # | Milestone | Status |
|---|-----------|--------|
| M1 | Island and construction | **Done** |
| M2 | Clock, ferry and walkers | **Done** |
| M3 | Check-in | **Done** |
| M4 | Needs and spending | **Done** |
| M5 | Economy, night report and reviews | **Done** |
| Pass 1 | Depth and scenarios | **Done** |
| Pass 2 | Balance | **Done** |
| Pass 3 | Graphics, visuals and GUI | **Done** (Lagoon Glass) |
| Pass 4 | Islands, ratings, activities and the campaign | **Done** |
| Pass 5 | Operations: staff, beach, welcome, moving and bulldozing | **First cut done** |
| Pass 6 | Look: a building kit, bigger islands, ground, sea, textures, Blender models | **Done** |
| Pass 9 | A gridless, living island: free building, bolt-ons, spots, weather, events, upgrades | **Done** |
| Pass 10 | A Main Building you design, decoration topics, research trees, Hawaii | **Done** |

---

## M1 — Island and construction ✅

Goal: the map pillar on its own. You build a starter resort on a 10×10 island, and the
layout rules already push back.

- [x] Vite + TypeScript + Three.js project, with Vitest for the sim
- [x] Orthographic camera from a fixed corner, rendering only when something changes
- [x] Low-poly, flat-shaded island: grass plateau, beach rim, shallow and deep sea, palms, dock pier and boat
- [x] Touch-first camera: one finger pans (with no tool), two fingers pan and pinch; mouse wheel zooms, right-drag pans
- [x] Footpaths drawn by dragging, snapped to tiles, auto-joined at corners and junctions
- [x] Rule: every path must lead back to the dock (enforced when placing *and* when removing)
- [x] Basic Rooms (2×2), Snack Bar (1×1) and Buffet (3×2) with ghost previews in green or red
- [x] Rule: every building must touch a path; no overlaps; footprint must be on the island
- [x] 90° rotation (Rotate button or `R`)
- [x] Drag from the tray onto the map to build, or pick a card and tap
- [x] Demolish with a 50% refund; the dock path can't be removed, nor a path that would strand others
- [x] Undo (full refund); a whole path stroke is one undo step
- [x] Money: 15,000 coins to start, costs balanced so the GDD starter layout fits with a little left over
- [x] Autosave to local storage, and a "new island" button
- [x] Top bar (coins, day and time, rating, speed placeholders) and bottom build tray

Deferred from the GDD map section: moving buildings (free on day 1, 25% after), the
appeal/nuisance heat map, land plots and stacked floors (vertical slice).

## M2 — Clock, ferry and walkers ✅

Goal: the island comes alive.

- [x] Day clock from 07:00 to 23:00 (200 real seconds at 1×), with pause, 1×, 2× and 4× (Space pauses)
- [x] Fixed 20 Hz simulation tick, separate from drawing; positions interpolated between ticks
- [x] Path graph: BFS distance fields per goal (building access tiles, dock, tile), cached until the map changes
- [x] The morning ferry: sails in at 08:00, unloads, boards anyone waiting, leaves from 09:30
- [x] Arrivals grow day by day (4 + 2 × day, capped at 20)
- [x] Guests walk tile by tile on paths: off the pier, to their room, to food (closer is likelier), wandering, resting
- [x] Evenings: everyone heads to their room at 21:00; next morning, guests whose stay is over walk to the dock and leave
- [x] Guests re-route when you edit the map; if their room is demolished they head home
- [x] Instanced low-poly guests (two draw calls), with a walking bob; tap one to see who they are and what they think
- [x] Continuous rendering while the clock runs; render-on-demand while paused
- [x] Day, time and guest count in the top bar; toasts for the ferry, full rooms and each new day
- [x] Saves include the clock, ferry and guests (M1 saves still load)
- [x] Deploys to GitHub Pages from CI (`.github/workflows/deploy.yml`)

Placeholder until M3: arriving guests are checked in automatically to the free room nearest the
dock, and anyone without a room is turned away. The night between 23:00 and 07:00 is skipped
until the night report (M5).

## M3 — Check-in ✅

Goal: the player's main action.

- [x] Arriving parties queue on the pier; each is a card in the **Guests** tab: type, nights, nightly budget, wishes as icons, and a patience bar
- [x] A Backpacker is one person; a Couple is a party of two sharing one room (Basic Rooms holds 2 parties)
- [x] Drag a card onto a room to check in, or tap a card and then tap a room
- [x] While a card is selected, every room shows a score bubble (green, yellow or red, or grey when full); the room under your finger shows why
- [x] Match score (0–100): budget against room tier, plus each wish: Snack Bar nearby, Buffet nearby, quiet (no food within 2 tiles), short walk from the dock
- [x] The score becomes the party's starting satisfaction (used from M4)
- [x] Unplaced parties give up after 2 game hours, wait on the pier, and leave on the ferry, which waits for them
- [x] After a check-in the next card is selected, and the tray switches back to Build when the queue is empty
- [x] Auto-assign button (stand-in for the Front Desk unlock): best free room for everyone, always 10 points worse than placing by hand
- [x] Tap a queued guest on the pier to pick their card; tap a room to see how many rooms are taken

Couples expect a tier-2 room, so they always lose a few points in Basic Rooms until Standard
Rooms arrive in the vertical slice. That is deliberate: it shows the tier system working.

## M4 — Needs and spending ✅

Goal: money you can see.

- [x] Four meters per guest (Hunger, Fun, Rest, Comfort), 0–100, running down while they're out
- [x] Guests choose whatever best fills their emptiest meters: venues for hunger, strolls for fun, naps in the room for rest and comfort
- [x] Choices weigh walking distance and line length; the 12-tile rule cuts a venue's appeal to 15% when it's more than 12 path tiles from the guest's room
- [x] Venues have capacity, service time and a line (Snack Bar 2 at a time, line of 4; Buffet 8, line of 6); guests in a long line give up
- [x] Price steps per venue (Bargain, Low, Fair, High, Luxury); price is discovered on arrival, as in the GDD, and decides whether they buy
- [x] Backpackers are more price-sensitive than couples; each party has a daily spending wallet
- [x] Every sale goes into your coins, with a "+N" coin popping over the venue
- [x] Tap a guest: thought, mood, the four meters, wallet, today's spending, room match and stay
- [x] Tap a venue: price buttons with the live buy chance per guest type, sales, revenue, walk-aways, serving and line
- [x] Tap a room: occupancy and each party's mood
- [x] Satisfaction now moves: empty meters drain it, bargains lift it, lines and high prices dent it

Not yet: Fun and Comfort have no venues of their own (the pool, gift shop and spa come in Pass 1).

## M5 — Economy, night report and reviews ✅

Goal: one full day loop with consequences.

- [x] At 23:00 every housed party pays the nightly rate (capped at its budget, with a mood hit if overpriced)
- [x] Room rate: five steps per room tier, set from any room's panel; a rate above a party's budget lowers the match score
- [x] Daily upkeep per building; supplies of 30% are taken from every food sale
- [x] Night report: profit, income by building, costs, rating and its trend, guest counts, tomorrow's ferry size, best and worst moments, and the new reviews; the game waits until you start the next day (Enter works too)
- [x] Departures write a review: 1–5 stars from satisfaction and one line from their best and worst memories ("The Buffet was great value, but the walk to the Snack Bar was endless.")
- [x] Memories come from the room match, meals, bargains, long walks (12-tile rule), lines, high prices, hunger and boredom; parties who give up leave a 1-star review
- [x] Tap a review to jump the camera to its building and open its panel, then return to the report
- [x] Star rating: average of the last 50 reviews (starting near 2.5), shown in the top bar
- [x] The rating sets the ferry size and the share of richer couples
- [x] Saves keep reviews, room rates and a pending night report
- [x] Money can go negative (shown in red); the GDD's investor rescue belongs to Pass 1

## Pass 1 — Depth and scenarios ✅

More to build and more reasons to build it. The full building plan is in
[CATALOGUE.md](CATALOGUE.md): every building has an unlock tier and a separate quality class.

1. ✅ **Land.** The map is 28×28 in 7×7 plots; you start with the middle 14×14. Buy plots that border your land (from 3,000, ×1.35 each); they rise out of the sea. The harbour plot in front of the dock is never for sale.
2. ✅ **Catalogue and tier 1.** Quality classes; Standard Rooms, Beach Bar (shore only), Gift Shop, Pool (free) and Front Desk (enables auto-assign, longer patience). New wishes: pool and bar. Guests who balk at a price skip that venue for the rest of the day.
3. ✅ **Research and unlocks.** Research points from review stars and Research Offices; a Research tab with topics in four branches; tier-1 buildings locked until researched; tier 2 needs two tier-1 topics and premium topics a ★3 rating. Tier 2 added: Garden Bungalows, Italian/Seafood/Asian restaurants, Gym, Spa, Boutique, Dive Shop.
4. ✅ **Scenarios, goals and the investor rescue.** New-game dialog (Driftwood Beginnings or Sandbox). Scenario 1 has 30 days and three medal tiers (guests served, rating, research, 7-day profit), a goals pill and panel, and a certificate at the end. Three daily goals pay coins or research. After three days in the red, an investor offers cash for 15% of income for 20 days.
5. ✅ **More guest types.** Families (★2, parties of 3–4), Wellness seekers (★3), Party groups (★3, out late) and VIPs (★4, hate crowds), each with loves and dislikes; Kids' Club (tier 2, per child) and Nightclub (tier 3, keeps neighbours awake). Fixed a long-standing bug where guests who went to bed before 23:00 slept through the next day.
6. ✅ **Stacked floors.** Room buildings get floors from their panel (2 rooms each, 60% of the price, upkeep per floor): 3 at first, 6 after the Tall Buildings research. Above 3 floors guests mind the stairs (−15 match) until a 2,000 Elevator goes in. Demolishing refunds half of everything spent.

Pass 1 is done.

### Expansion (after Pass 2) ✅

- Tier 3: Suites (luxury rooms), Fine Dining, Movie Theater, Conference Hall (brings Business guests).
- Tier 4 (two tier-3 topics, ★4+): Water Villas (shore-only for now), Helipad (triples VIP arrivals), Marina.
- Business guest type: impatient, minds a slow check-in without a Front Desk, holds events at the Conference Hall.
- Scenario 2, **Family Cove**: families dominate the ferry; medals for families hosted, a Kids' Club, a Pool, rating and profit.

Still for later: scenarios 3–8, rival resorts and rankings, staff, decoration and utilities, special plot types (beach, cliff, jungle), building over water.

## Pass 2 — Balance ✅

A headless playtest harness (`npm run playtest`) plays many days with a fixed starter resort and a scripted
bot, and logs the economy, payback per building and review complaints. The game was tuned against the GDD
targets and the targets became tests (`tests/balance.test.ts`). Details and results: [BALANCE.md](BALANCE.md).

## Pass 3 — Graphics, visuals and GUI ✅

Audited against the game-dev skills in `.claude/skills/` ([AUDIT.md](AUDIT.md)); the chosen
direction is **Lagoon Glass**.

First cut:

- New HUD: glass chips (coins, rating, clock with a speed chip, menu), a five-icon dock (Build,
  Guests, play/pause, Research, Goals) and one sheet above it. Build cards are grouped into
  five categories and show only an icon and a price; details sit behind ⓘ or a long-press.
- Readability: 12 px text floor, 44 px tap targets, contrast-checked colours (including the
  check-in score bubbles), Outfit and Nunito Sans, focus rings and keyboard-usable cards.
- Feel: buildings pop in with a dust ring and a red "−cost" number; medals get a banner with
  confetti; research gets a banner; rating, coins, research and the guest queue pulse.
- Sound: synthesized effects for coins, building, the ferry horn, check-in, errors and fanfares,
  with a mute in the menu.
- Reduce motion: follows the OS setting, can be toggled in the menu.
- Performance: buildings are merged per material and paths are one mesh; only changed buildings
  are rebuilt; pixel ratio 1.5 on touch screens; `PCFShadowMap`; research and lock updates only
  when something changed.
- A one-time notice when the game can't save.

Second cut:

- Day and night: the light follows the clock (warm morning, golden evening, blue night), the sun
  swings across the sky, windows glow after dark and the HUD gets a night wash.
- Guided first day: six steps (path, room, food, play, check-in, night report), each ticked off
  by doing it, with the dock button to press pulsing. On by default for a first scenario, a
  checkbox on the New island screen, and Skip.
- One static layer: settled buildings are baked into one mesh per material (599 → 158 draw calls
  for 17 buildings); a building only leaves it while it pops in.
- Saves: a migration chain (sim v5 → v6 so far) with fixture tests, and a copy kept from the start
  of each day that loads if the autosave is damaged.
- Installable app: web manifest, icons and a service worker, so the game installs to the home
  screen and plays offline.
- Esc closes the topmost layer only (dialogs, popovers, panels, the selected guest, the tool, the
  sheet).
- Research is drawn as a tree: one column per tier, colour-coded by branch, with the gate (two topics of
  the tier before) between tiers.

Left for later: a string table for translations, GDD neighbour appeal for fun venues (a design
change, not a visual one) and numbers from a real mid-range phone.

## Pass 4 — Islands, ratings, activities and the campaign

The island stops being a square with a beach ring. Each island is authored with its own shape,
heights, water and jungle, and carries several missions. The resort is judged on four ratings, and a
campaign map with shared research ties the missions together.

### Decisions

- **Time:** one in-game "day" becomes a **month**; the clock ticks days of the month. A year is
  12 months, so "by year 3" means within 36 months (about two hours of play). The sun and night
  cycle stays as an indicative rhythm through each month, as in Cities: Skylines.
- **Resort ratings** are out of 5 with one decimal, like map reviews: **Lodging**, **Amenities**,
  **Activities**, **Decoration** and an **Overall** weighted by the guest mix. Excelling at all
  four is hard on purpose; each mission and budget favours a different balance.
- **Missions** (also called scenarios) award **bronze, silver and gold**, each with a short list
  of clear goals.
- **Experience** carries between missions. A first bronze, first silver and first gold on a
  mission each pay a large amount; repeating a medal you already hold pays a little.
- **Unlocks** work by points: the best medal on each mission is worth 1 (bronze), 2 (silver) or
  3 (gold), and islands open at point totals within their archipelago. The sandbox opens after
  the beginner missions.
- **Research** lives on the home screen and applies to every resort; it is bought with
  experience.

### Steps

1. ✅ **Calendar and terrain.** Months and years on the clock and in reports. Islands as data:
   terrain per tile (deep and shallow sea, reef, lagoon, sand, grass, jungle, rock), heights 0–3
   with stairs between neighbouring levels and cliffs elsewhere, irregular plots to buy, and
   the dock. Two islands to start: **Coconut Key** (tiny) and **Twin Palms** (medium, with an
   interior lagoon). The current missions move onto them.
   Done: `src/sim/calendar.ts` and `src/sim/islands.ts` (each island is three text layers you can
   edit by hand: terrain, heights, plots). Paths climb one level at a time (drawn as ramps);
   buildings need flat ground; rock can't be built on; building on jungle clears it for 150
   coins a tile; plot prices scale with their land area. Driftwood Beginnings is on Coconut
   Key, Family Cove and the sandbox on Twin Palms. Guest stays still read in nights: a booking
   length, not calendar time.
2. ✅ **Ratings, decoration and maintenance.** The four ratings and the overall; a decor catalogue
   (palms, flower beds, tiki torches, lamp posts, benches, hammocks, beach chairs, signs) with
   an appeal radius and Hawaiian and Caribbean themes; condition on every building and decor
   item, a monthly maintenance budget and repairs.
   Done: 11 decor items in two themes (see CATALOGUE.md), appeal with theme bonus, clash and
   clutter, the four ratings on every review and in a popover on the star chip, monthly wear,
   three maintenance levels and repairs from the building panel. Missions can now set goals on
   any of the four ratings.
3. ✅ **Activities and the planner.** Dive shop and excursion pier, trail hut, yoga deck and kayak
   rental; jungle trails and boat routes drawn through points of interest; a planner with
   morning, afternoon and evening slots; guests sign up by interest and budget.
   Done: Trail Hut (jungle hikes), Yoga Deck (classes), Kayak Rental (calm-water tours, after
   Watersports research) and Excursion Pier (boat tours, after Excursions research). Islands
   carry landmarks (viewpoints, ruins, a waterfall; turtles, dolphins, coral, mangroves).
   Routes are drawn from the hub's panel; their quality comes from the landmarks passed, the
   scenery and the length. The Plan tab sets which hubs run in each slot, every day. Guests sign
   up 90 minutes before (three hours for afternoon and evening since Pass 22) by interest, boredom, price and quality, meet at the hub, go out (boats
   and hikers move along the route), pay per person, and judge the trip for the Activities
   rating; a trip counts three times as much as a stroll. The Dive Shop and Marina stay
   walk-in venues for now.
4. ✅ **Home screen and progression.** An archipelago map with missions as a roadmap, experience
   and first-medal bonuses, global research and perks, a profile save separate from each
   resort, and the sandbox unlock.
   Done: the Archipelago home screen (island minimaps drawn from their terrain, missions with
   their medal goals, a Continue button), XP from medals (first bronze 30, silver 50, gold 80;
   repeats 5, 8, 12; a little more for the final rating), research bought with XP on the home
   screen and shared by every resort (reviews no longer earn research; daily objectives always
   pay coins; a Research Office adds 2 XP a month), and a profile save of its own. (Step 5 replaced its
   first unlock rules and missions with the archipelago structure below.)
5. ✅ **The Caribbean.** Nine missions on four islands (Coconut Key, Twin Palms, Far Sands,
   Old Harbour), points from medals (bronze 1, silver 2, gold 3) open the islands, gold
   deadlines, mission kits, missions that need research first, and an old resort to renovate.
   Balanced with the playtest bot (beginner silver easy, gold needs speed; intermediate needs
   quality or activities; advanced bronze is a challenge). See [MISSIONS.md](MISSIONS.md).
6. **More archipelagos.** Hawaii (volcanoes and land excursions), the Balearics (nightlife),
   Thailand: new islands, decor sets and activities, same mission process.

### Missions

The Caribbean's nine missions, their goals and how they unlock are in [MISSIONS.md](MISSIONS.md).

## Pass 5 — Running the resort

- **Move and bulldoze.** Any building can be moved from its panel for 10% of what was spent on
  it (at least 100), keeping floors and wear; a moved hub's route is dropped. The bulldozer
  removes buildings and paths (half back) and clears jungle (150) and rock (400) to grass;
  landmarks stay.
- **Maintenance in words.** Low, Medium or High: how fast things wear, described without
  numbers. Upkeep changes with it in the monthly books.
- **Staff.** Three teams, hired from three candidates each time (skill vs wage), paid monthly;
  every resort starts with a free handyman.
  - *Maintenance* keeps up with a number of buildings each (6, 9 or 13 by skill). Short-handed,
    things wear up to 2.5 times as fast and rooms aren't as clean (Lodging).
  - *Operations* work morning, afternoon and evening shifts: the greeting team (mornings, at
    the Welcome Center) and the guides for activity sessions. One job per shift; a session
    without a guide doesn't run. A better guide makes a better session.
  - *Security* are lifeguards, posted at a pool or a lifeguard tower for the whole day.
- **Business tab** (replaces Plan): Finances (revenue and expenses for the last six months),
  Plan (sessions per slot), People (hire, let go, and drag people onto shifts and posts, or tap
  a person then a job).
- **Welcome Center.** Placed next to the pier in every resort, fixed. Free welcome drinks (3 a
  guest) and flower necklaces (2 a guest) are checkboxes in its panel; with someone on the
  morning greeting shift, arrivals wait more patiently and remember the welcome.
  It also sets how many parties can arrive each month: Hut 1, Kiosk 3 (800), Lodge 6 (2,500),
  Pavilion 10 (8,000), Grand Terminal 16 (16,000). Upgrades are bought from its panel, which
  shows how many wanted to come; the rest stay home.
- **Coconut Key re-cut.** The pier moved to the west shore, so the long south beach is free to
  build on; the beginner targets were lowered for the one-party start (Open for Business silver
  9,000 revenue; Island Kitchen 1,500 / 3,500 from food, 11,000 to start).
- **Beach area.** Mark owned sand as beach (free) with the Beach area tool. Beach buildings go
  only on it: Lifeguard Tower, Changing Rooms, Lockers, Towel Rental, Beach Food Post, Beach
  Club (research), umbrellas and other beach decor; inland buildings stay off it. A path must
  touch it. Guests go there for fun and comfort and judge it (Amenities) by the lifeguard on
  duty, the services, how pretty it is and how crowded.

Next: lifeguards for pools as a hard rule in later archipelagos, staff morale and training,
and theme decor and activities per archipelago.

## Pass 6 — The look

Recommended path (after comparing with Citadels & Legions and BattleQuest 3D): 1) a shared
building kit, 2) smooth ground and the world past the map edge, 3) bigger islands, 4) Blender
for signature buildings and animated guests.

**Step 1 (done): the building kit and bigger islands.**
- `src/render/kit.ts`: the parts every building is made of: footings, walls with corner trim,
  gable, hip and thatch roofs with fascia boards, flat roofs with parapets, framed windows with
  sills and shutters, doors with frames and steps, verandas with posts and railings, decks,
  stairs, striped awnings, signs, loungers, parasols, tables, plants, hedges, lanterns, palms.
  One cached material per colour, so the merged static layer stays at a few hundred draw calls.
- `src/render/buildings3d.ts`: every building rebuilt from the kit in a Caribbean scheme
  (pastel walls, white trim, terracotta, teal and thatch roofs). Room buildings grow storey by
  storey with balconies; the Welcome Center changes with its level (Hut to Grand Terminal).
- Twin Palms, Far Sands and Old Harbour are now twice the size (72–80 tiles across): each
  character of their text map becomes 2×2 tiles, and coasts and hill edges are roughened with
  smooth noise. Plot borders stay straight; plots are priced by the land they were drawn as.
  The dock and landmarks keep their ground; Old Harbour's prebuilt resort moves with the dock.
  Saves keep the map they were started on. Coconut Key stays tiny (it is the tutorial).
- The camera zooms out far enough to see a whole big island.

**Step 2 (done): ground, sea, textures and turning the view.**
- The ground is one mesh (`render/terrain.ts`): each tile keeps a flat top at its level and the
  gaps between tiles are slopes, so hills roll, cliffs lean (earth-coloured) and beaches run
  down under the water to a sand bed; deep water falls away to a dark bed. Path stairs sit on
  the slopes. Surf is traced along the real water line.
- Textures (`render/textures.ts`) are painted on canvases at start-up (no image files) and
  mapped by world position, so they need no UVs and survive merging: plaster walls, roof tiles,
  thatch, planks, cut stone, cobbled paths, and on the ground sand, grass, rock and jungle floor
  blended per vertex at three scales.
- The sea is see-through over its bed, with drifting glints; distant islands and sailboats sit
  on the horizon and the far sea fades into haze that follows the time of day.
- The view turns in quarter steps: the buttons under the menu, Q / E, or a two-finger twist.
  Buildings have windows on every side.

**Step 3 (done): Blender models** (see `docs/MODELS.md`).
- Guests are Blender-built figures in three outfits (shorts, sundress, straw hat), rigged and
  baked with idle, walk and lounge clips. Each outfit is one instanced draw; every guest has
  their own skin, clothes and hair, faces where they walk and sits back on the sand to lounge.
- Signature buildings built in Blender: a freeform lagoon Pool with a rock waterfall and a
  swim-up bar, the Beach Club (round thatched bar, arched cabanas), Water Villas (round
  thatched huts on stilts), the Spa (flared pagoda roofs, a reflecting pool) and a curved
  Beach Bar. They use the same materials and textures as the kit and merge with the resort.

## Pass 7 — Playtest fixes (laptop, rooms, money)

- **Laptop controls** (touch unchanged): WASD or the arrow keys move the view, a right click
  cancels the tool you're building with, right-drag still pans. On touch the tool cluster's
  stop button is an ✕ (a ✓ while drawing a route).
- **Room badges** over every room building: a person per room (filled when someone is staying,
  an outline when free) and a condition bar underneath (green, amber, red). They keep their
  size on screen at any zoom.
- **Money pops**: every calendar night each occupied room building pops its coins, and sales
  pop as before; pops keep their size on screen.
- **Drag on the island**: grab a waiting guest's figure and drop it on a room; drag a worker
  out of Business › People onto a building (a lifeguard onto a pool or tower, operations onto
  the Welcome Center to greet or onto an activity hub to guide its next free shift).
- **Coconut Key** is twice the size (48 tiles across): the first missions fit with room to spare.
- **Guests sheet**: Waiting (the drag cards) and Staying (every party with a room, its room,
  months left and mood; tap to select).
- **Beach area** shows gold with an orange rim while you mark it or place beach buildings;
  sand you could still mark shows faintly.
- **Room money follows the calendar**: stays are still counted in months (a schedule day is a
  month), but rooms are billed every calendar night as it passes, at nightly prices (Basic
  Rooms 3 a night, Standard 6, Garden Bungalows 10, Suites 16; budgets per night to match).
  A month of a full room earns a little more than before (about 1.3×). Island Kitchen's gold
  deadline is now 8 months.

## Pass 8 — The Main Building, a steady flow of guests

**Guests come and go all month.** Stays are 5–30 calendar nights (mostly 8–14; one party in
ten stays much longer). A month's arrivals come on several ferry runs spread over the month, so
new parties keep turning up at the pier and wait in the queue: leave them too long while you
build and they get impatient and go home. Guests check out on their last night, write their
review and leave on the ferry or, between ferries, a water taxi.
- Rooms are billed every night: Basic Rooms 6, Standard 11, Garden Bungalows 20, Suites 34
  (nightly budgets to match). A room sees two or three parties a month.
- Early on only a few parties come (about five in the first month), and the Welcome Center
  sets the most it can greet: Hut 4, Kiosk 8, Lodge 14, Pavilion 22, Grand Terminal 32 a month.
- Guests on short stays catch only one or two of the month's activity slots; activities still
  lift the rating, by less than before. (Next: sessions more often, so short stays catch more.)

**The Main Building** (the bigger islands: Twin Palms, Far Sands, Old Harbour, and sandbox).
- Draw its walls with the Main Building card: drag from corner to corner, 4×4 to 10×10 tiles
  of flat land you own beside a path (150 a tile). One per resort.
- Tap it to open the 3D floor editor (`render/interiorScene.ts`, low-poly pieces in
  `render/interiorModels.ts`): floor tabs, a palette, and the floor seen from above at an
  angle, with a green or red ghost of the piece under your finger. The door (front middle) and
  the stairs (back-left corner) stay clear. Everything is paid for as you place it; taking it
  out gives half back. Floors above the first cost 100 a tile.
  - Modules: Hotel Room (3×2, Budget class at the Basic Rooms rate, cheaper than cabins),
    Guest Services (3×2, ground floor; checks guests in like a Front Desk) and Restrooms
    (2×2). Rotate them with the ⟳ button or R. Rooms and restrooms also go upstairs (up to 4
    floors; a floor needs the one below in use).
  - The buffet is modular: lay buffet floor tile by tile (drag), then put furniture on it:
    Food, Drinks and Dessert Stations and Tables (four chairs, four seats). It works with a
    table and a food station. Quality = the kinds of station (up to 3) + 0.4 for every extra
    station (up to 2 more), shown as stars; it lifts the meal, and more stations shorten the
    wait. Its price is set in the editor.
- Each function is a wing the simulation already knows (a room building, a front desk, a
  venue), so guests book its rooms and eat at its buffet like anywhere else, walking to its
  door. Rooms guests are staying in can't be taken out. It wears and is repaired as one.

**Automation** (Welcome Center panel), for bigger resorts:
- Auto-assign guests: unlocks once 20 guests have been on the island at once; each arrival is
  placed in their best free room.
- Auto-hire maintenance: unlocks with more than 10 rooms; each month, if the team is short,
  the most skilled candidate is hired.

## Pass 9 — A gridless, living island ✅

Asked for: better mechanics, fun and looks; gridless and bigger islands; more modular building;
better logic and research.

- [x] **Gridless.** Buildings stand anywhere, at any angle. They turn to face the nearest path and
      line up with neighbours (hold Alt to stop that). Paths are drawn freehand as real curves, and
      bend round buildings in the way.
- [x] **Bigger islands.** Every island is half as wide again: 72 to 120 tiles across.
- [x] **New look.** Smooth ground, coasts and hills, sea coloured by depth, new plants, and a
      camera that turns and tilts.
- [x] **Bolt-ons.** Eleven add-ons, up to four a building: balconies, private garden, rooftop pool,
      solar panels, terrace, live music, cocktail corner, water slide, swim-up bar, cabanas, neon sign.
- [x] **Good spots.** Views, quiet, scenery and 13 building pairs earn a spot up to three stars,
      shown while you place it. A star is worth 10% on a room's price.
- [x] **Weather.** Rain sends guests indoors, heat fills pools and bars, storms do damage. The
      weather button shows this month and the next two.
- [x] **Island events.** Ten events with choices, some of them gambles.
- [x] **Upgrades.** Eleven new research topics that improve the whole resort, some needing earlier
      ones. Research can be bought in the resort (Business, Research).
- [x] **Saves** moved to IndexedDB. Old saves move over by themselves.
- [x] Medals checked with the playtest bot: same medals at about the same months as before.

The new rules run only when `sim.living` is on (the game always turns it on), so the older balance
tests still measure what they did. Weather and events have their own dice.

## Pass 10 — Design your hotel ✅

Asked for: a better campaign, decoration by topic, research as trees, and a Main Building that is
totally editable (walls first, then rooms inside).

- [x] **Main Building.** Full-screen editor: draw walls, doors and stairs, give each closed area a
      use, furnish it by hand or in one tap, push sides out, up to five floors of 18×14 tiles.
      Whatever the walls close off is a room. Bedrooms go from Simple to Suite by what's in them, and
      suit different guests. Stairs and the front door step aside for rooms drawn over them.
- [x] **Decoration topics.** Seven topics, 24 new items, themed areas, and guests who love some
      topics more than others.
- [x] **Research trees.** Rooms, food, decoration, nature, fun and resort: 54 topics that grow out
      of each other.
- [x] **Campaign.** Hawaii, with two new islands and six missions; The Grand Hotel on Twin Palms;
      twists; a free research topic with each mission's first medal; a "next up" pointer.

## Pass 11 — Why a room fits ✅

Feedback: it wasn't clear why some rooms are better, or better for some guests.

- [x] **Scores that add up.** Every match is 60 plus the points it shows, with no silent bonuses
      (`match.ts`). One name per room class everywhere, with ◆ for class and ★ for spots and ratings.
- [x] **Checking in.** The picked party says what it wants; the sheet offers its best free room with
      the reasons, steps through the others, and checks in. Pointing at a room says the same.
- [x] **Every room explains itself.** Who it's best for, why for each kind of guest, and the three
      changes that would help most (`fit.ts`), in the room panel and the Main Building editor.
- [x] **What guests want.** One table in the Guests tab: class, budget and wishes per kind.

## Pass 12 — Which version is this? ✅

- [x] **Version in the options.** The ⋯ menu shows the version number and date. The number is the
      deploy workflow's run number, so it goes up with every publish.
- [x] **Look for a newer version.** Reads `version.json` (never cached), saves, and refreshes; it
      doesn't refresh if the save fails or the new page isn't there yet.

## Pass 13 — Room designer ✅

- [x] **Room designer.** Set a room's size, furnish it and watch its class change; name it and price
      it (`designs.ts`, `ui/designer.ts`). Every resort starts with Basic, Comfort, Luxury and Suite.
- [x] **Build from designs.** The design cards replace the four room buildings in the tray; its class
      decides which building goes up. The Main Building stamps the same designs.
- [x] **New versions.** Changing a design leaves standing rooms alone. An arrow marks them, and
      updating costs the difference, or gives half of it back.
- [x] **No path needed.** Anything can be built off the paths: a red sign shows until one reaches it,
      and guests stay away. A path a building already uses still can't be taken from it.
- [x] **Build menu.** Names on every card, and a labelled Cancel button. Any other menu, or the same
      card again, puts down what you were building.

## Pass 14 — A deeper guide ✅

Feedback: the tutorial should go deeper.

- [x] **Four lessons.** First guests, Happy guests, Run the business, Design your rooms (`coach.ts`).
      Each step is one instruction and one line on why it matters, ticked off by playing.
- [x] **Shows the way.** The next control to tap pulses, one tap at a time, inside menus and the
      room designer too.
- [x] **Any time.** Each lesson offers the next; all of them are under Guide in the ⋯ menu, for any
      resort. The clock stops when a lesson starts.

## Pass 15 — Made for a tablet ✅

Feedback: mostly played on a Samsung tablet, held sideways.

- [x] **Choose, then build.** With a finger, nothing is built until the big Build button is tapped.
      Tap or drag to move a building first. The same goes for paths, land, bulldozing, moving, the
      Main Building's walls and its rooms. A mouse still builds with a click.
- [x] **One finger moves the map**, also while placing; pinch zooms, a clear twist turns, a swipe
      glides. Zoom buttons for one hand.
- [x] **Room for the map.** The cards step aside while you place; buttons sit under the right thumb.
- [x] **Swiping works on cards and lists** (buttons used to block it), and Full screen is in the menu.

## Pass 16 — Rooms in 3D ✅

Feedback: the room designer didn't look like the rest of the game.

- [x] **The same view as the island.** The room designer and the Main Building's floors are seen
      from the island's angle, with real walls and windows. The walls on your side are cut low.
- [x] **Look around.** Drag the empty floor (designer), twist with two fingers, or use the turn
      buttons. "Plan" shows it from above for exact work.
- [x] **Pick what you see.** Furniture is picked up by any part of it, not only its tile.
- [x] **No lost taps.** The browser used to swallow a tap made right after a swipe.

## Pass 17 — The check-in challenge ✅

First step of closing the game loop: is placing guests fun on its own, with nothing to win?

- **A separate five minutes** from the home screen. It has its own little island (ten fixed rooms, a
  pool, a bar) and never touches the player's resort. Only the best score is kept.
- **Rules** (`src/sim/checkin.ts`): room class, one wish, and the neighbours along the paths. The
  next three boats are visible and rooms are taken for a while, so it pays to plan. What the preview
  shows is exactly what's added. New kinds of guest bring new rules; numbers don't grow.
- **Balance**: `tests/checkinBots.ts` plays it four ways. Best room beats random, minding the
  neighbours beats that, and planning for the next boats beats grabbing by a quarter or more.
- **Feel**: drag and drop, or tap, look and confirm; neighbours smile or frown before you let go;
  a better match rings higher, and perfect ones in a row climb a scale. A streak is only sound and
  sparkle, so it never pushes a worse choice.

Next, only if it's fun: hearts and a monthly choice of boat, seasons, three upgrades to bring along,
regulars, then rebalancing.

## Pass 18 — Hearts and boats ✅

Step 2 of the loop plan, after "This is actually very fun" about the check-in challenge (Pass 17).

- **Hearts** (`src/sim/boats.ts`): one kind per guest type, 20 at most. A party you gave a great room yourself (70+) that leaves happy gives one. Auto check-in gives none.
- **Special boats:** the monthly report offers three. Hearts pay for the good ones; the Backpacker boat is free. It lands mid-month and most ask for something (near a pool, next door to each other…), for coins and two hearts.
- **The ferry no longer grows by itself.** Saved resorts keep the ferry of the month they were in. An untouched resort gains about a third of what it did from month 6 to 36.
- **Neighbours count in the resort too:** the same kind side by side +8, alike +4, calm next to lively −12, VIPs want nobody next door. They smile or frown on the map while you choose.
- **Berths:** Welcome Center level 4 greets two special boats a month, level 5 three.
- **Dragging a guest:** the sheet fades out so every room can be reached; the verdict stays by the finger, the reasons at the top.
- Fixed: a ferry still in the harbour at the end of a month never sailed again.
- `sim.hosting` turns it all on; it is off by default for older tests and playtests.

Next: seasons (goal, review, stopping point).

## Pass 19 — Seasons ✅

Step 3 of the loop plan: a session gets a start, a goal and a place to stop.

- **A season is three months** (`src/sim/season.ts`). You pick one of three goals: usually a boat to host, something about your guests and something about the resort. Which goals come up depends on what you have; one that also helps the next medal says so.
- **Two stars:** reaching the goal pays 10–20 XP, going further 5 more. A missed goal costs nothing and is offered again.
- **The review** shows goal, hearts, rating, profit and the next medal, then "Stop here for today" or the next goal. Continue on the home screen brings it back.
- **The goal's boat** is always among the month's three, marked "Your goal". Progress stays in the top bar, for free play too.
- **They replace the small random monthly goals**, which paid coins for whatever you did anyway.
- **Saves from before** pick their first goal at the end of the month. With the guide, the first season's goal (win 5 hearts) is set for you.
- Fixed: Enter on the monthly report started the month without the boat you chose.
- **Reach:** the scripted player, going after its goals, reached 58 of 128 (two missions on small islands, two on bigger ones). Weakest: rating (2 of 12), the Honeymoon cruise (1 of 8) and the Family ferry (0 of 5). Watch these when real play comes in.

Next: pick three upgrades to bring, and room designs that travel with you.

## Pass 20 — Three upgrades, and designs that travel ✅

Step 4 of the loop plan: the same island plays differently with other picks.

- **Ten topics are upgrades** (`src/sim/upgrades.ts`); you bring three to each new resort. Buildings, furniture, cheaper supplies, solar panels and storm shutters work everywhere and never take a place.
- **Rules, not numbers:** Better Beds became Soundproof Rooms (clashing neighbours don't mind), Travel Brochures give a fourth boat to choose from, Loyalty Card sends two more parties of the kind you have most hearts with, Golf Carts make no walk too far, Gardeners keep decoration like new, Chef School sells meals for a quarter more.
- **Empty places** can be filled later under Business → Research. There's no swapping.
- **The sandbox** lends you all ten to try, three at a time.
- **Resorts from before** keep every upgrade you research (`sim.brought` is null there).
- **Room designs live in the profile**, prices included, and every new resort starts with them. One with furniture you haven't researched waits for it.
- **Measured** (scripted player, 18 months, 10 tries on each of two islands): none makes a resort clearly worse. Loyalty Card, Chef School and Golf Carts add the most. Stylists, Gardeners, Happy Hour and Brochures did next to nothing for a player who doesn't build or choose for them. The first versions of Chef School and Golf Carts lost money, which is why they changed.
- **The Grand Hotel** starts with 40,000 coins instead of 36,000: the scripted player sometimes ran dry. Silver in 24 of 24 tries, with or without upgrades.
- Fixed: on a phone, the Research panel was wider than the screen.

Next: regulars, guests you know by name.

## Pass 21 — Regulars ✅

Step 5 of the loop plan: a reason to come back, and guests you know by name.

- **Meeting one** (`src/sim/regulars.ts`): once a season, a guest you placed yourself who leaves delighted (80 or more) becomes a regular. You can know twelve.
- **Five kinds,** each asking for one thing and giving one back: a travel writer's review counts five times, a social butterfly brings friends, a big spender tips, a sea captain gets you a boat for no hearts, a food lover gives hearts.
- **Inviting:** one a month, in the monthly report, for 10 XP or for free when they write. So XP has a use after research.
- **They belong to the player,** not to a resort: the Regulars tab on the home screen shows them all, and any resort can invite them.
- **Before you check them in,** a ✓ marks the rooms that give them what they ask for.
- Pleasing a regular can be a season's goal.

## Pass 22 — Every medal can be won, and a fifth lesson ✅

Step 6, the last of the loop plan.

- **Trips count now.** Only about one guest in ten got on a trip, half of those who signed up missed it, and strolls drowned out the rest, so Activities stuck below ★2.8. Now a guest who took a trip rates that trip; nobody signs up for one they can't walk to in time or won't be here for; and nobody goes home in the middle of one. Sign-ups for the afternoon and evening open three hours before.
- **Targets follow measured play,** now that the ferry doesn't grow by itself. Most ratings came down 0.1–0.7, profit and activity takings came down more, and two guest counts went up (60 families, 90 couples). New Paint starts with 17,000 coins.
- **Checked for good:** a keen scripted player (`tests/keen.ts`) plays all 16 missions. Bronze and silver can be won without extra research, gold with research and three upgrades, each within four runs of luck.
- **Seasons and regulars,** a fifth lesson: season goal, hearts, boats, the ✓, regulars and upgrades. The other lessons gave it their boats and hearts, and Happy guests now mentions trips.
- **Watch in real play:** the scripted player never builds for Stylists, Happy Hour or Brochures, and tests can't tell whether a mission is fun.
