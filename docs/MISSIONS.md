# Missions and archipelagos

How the campaign is put together (Pass 4). Mission data lives in `src/sim/scenario.ts`,
archipelagos in `src/sim/archipelago.ts`, islands in `src/sim/islands.ts`, unlocks and
experience in `src/sim/profile.ts`.

## Structure

- An **archipelago** has a theme and 8–10 missions spread over a few islands. The first is
  **the Caribbean** (beaches and food). Later ones each bring their own decor and activities,
  nothing drastic: **Hawaii** (volcanoes and land excursions), **the Balearics** (nightlife),
  **Thailand** …
- Every mission has **bronze, silver and gold**, each with a short list of concrete goals. A
  gold can add a **deadline** ("within 7 months"); after it passes, that medal can't be won.
- **Points** open islands: the best medal on each mission counts bronze 1, silver 2, gold 3.
- **Experience** (XP) comes from medals (first bronze 30, silver 50, gold 80; repeats 5, 8, 12)
  and buys **research** on the home screen, which applies to every resort.
- A mission can **need research first** (it stays locked until the topic is bought), provide a
  **kit** (buildings you can use there without researching them), or start with an existing
  **prebuilt** resort.
- **Pass 10:** the first medal on a mission gives a **research topic for free** (`gift`); a mission can
  **lend** Main Building topics (`kitTopics`) and have a **twist** (`twist`): storm season, festivals
  every sixth month, or bedrooms only in the Main Building. The home screen points to what to
  play next.
- The **sandbox** opens once both beginner missions have a medal.

## The Caribbean

| Island | Opens at | Mission | Level | Bronze | Silver | Gold |
|---|---|---|---|---|---|---|
| Coconut Key (tiny) | start | Open for Business | Beginner | 2 Basic Rooms, a Beach Bar (kit), host 15 guests | 9,000 revenue | 9,000 revenue within 7 months |
| Coconut Key | start | Island Kitchen | Beginner | 1,500 from food | 3,500 from food | 3,500 from food within 10 months |
| Twin Palms (lagoon) | 3 points | Lagoon Days | Intermediate | Trail Hut, Activities ★3.0 | Activities ★3.6, 150 guests | Activities ★4.2, ★3.8, Decoration ★3.4 |
| Twin Palms | 3 points | Family Cove (needs Kids' Club) | Intermediate | 10 families, a Kids' Club | 40 families, ★3.6, a Pool | 100 families, ★4.2, 35,000 profit over 7 months |
| Twin Palms | 3 points | Couples' Hideaway (needs Standard Rooms) | Intermediate | 25 couples, Lodging ★3.2 | 70 couples, Lodging ★3.7 | Lodging ★4.2, Decoration ★3.8, ★4.0 |
| Twin Palms | 3 points | The Grand Hotel (lends Bathrooms, Themed Restaurants) | Intermediate | Front Desk, 5 bedrooms and a venue in the Main Building | 12 bedrooms, 2 venues, ★3.2 | 20 bedrooms, 3 venues, Lodging ★3.9 |
| Far Sands (long beach far from the dock) | 3 points | The Long Beach | Intermediate | 2 Beach Bars (kit), 80 guests | Decoration ★3.4, 30,000 revenue | Decoration ★4.0, 30,000 revenue within 20 months |
| Far Sands | 3 points | Sun & Sea (needs Excursions) | Intermediate | 1,500 from activities | 5,000 from activities, Activities ★3.6 | 12,000 from activities, Activities ★4.2, ★3.9 |
| Old Harbour (run-down resort) | 10 points | New Paint | Advanced | Lodging ★3.5 | Lodging ★3.9, ★3.7 | Lodging ★4.3 within 24 months, ★4.1 |
| Old Harbour | 10 points | Jewel of the Caribbean (needs Themed Restaurants) | Advanced | All four ratings ★3.0 | All four ★3.6 | All four ★4.1, ★4.3 |

Coconut Key's start plot fits one big kitchen (a Buffet) next to a Snack Bar; restaurants need
Themed Restaurants research, so Island Kitchen is about getting guests in first and then
feeding them well. A bronze and a silver on the two beginner missions (3 points) open Twin
Palms and Far Sands; Old Harbour needs 10 points, so a couple of intermediate medals as well.

## Hawaii (Pass 10)

Opens at 8 points in the Caribbean.

| Island | Opens at | Mission | Level | Bronze | Silver | Gold |
|---|---|---|---|---|---|---|
| Hanalei Bay (horseshoe bay) | with Hawaii | Aloha! | Intermediate | a Hawaiian area, 80 guests | Decoration ★3.5, 200 guests | Decoration ★4.0, 3 themed areas, ★3.9 |
| Hanalei Bay | with Hawaii | Festival Season (festivals) | Intermediate | 20,000 revenue | 45,000 revenue, Amenities ★3.5 | the same within 23 months, Amenities ★3.8 |
| Hanalei Bay | with Hawaii | Quiet Retreat (needs Zen Garden) | Intermediate | a Zen area, a Spa (kit) | Lodging ★3.6, Amenities ★3.6 | Lodging ★4.1, Amenities ★4.0, Decoration ★3.8 |
| Mauna Ahi (volcano, large) | 4 points | Everything Under One Roof (one roof) | Intermediate | 11 bedrooms and 2 venues in the Main Building, 60 guests | 14 bedrooms, 3 venues, Lodging ★3.2 | 24 bedrooms, 8 Superior or Suites, Lodging ★3.9 |
| Mauna Ahi | 4 points | Storm Watch (storm season) | Advanced | 120 guests, ★3.1 | 45,000 revenue, ★3.6 | ★4.0, Activities ★3.6 |
| Mauna Ahi | 4 points | Crown of the Pacific (needs Fine Dining) | Advanced | 10 bedrooms, 2 themed areas, ★3.3 | 10 Superior or Suites, 4 areas, ★3.8 | 20 bedrooms, 5 areas, Lodging ★4.1, ★4.2 |

`tests/campaign.test.ts` plays the two Main Building missions with a hotel drawn room by room, and
checks the twists. Crown of the Pacific and most golds are set by judgement: no bot reaches them.

## Difficulty, checked by the playtest bot

`tests/balance.test.ts` plays each mission with the harness bot: it adds rooms, food and fun as
demand grows, a little decor and repairs, and never runs activities. It stands in for an
average player who isn't trying hard:

- **Beginner:** silver within about 8–13 months, gold never (the deadlines need faster play).
- **Intermediate:** bronze on the missions that don't need activities, never gold; nothing on
  Lagoon Days or Sun & Sea, which need planned activities.
- **Advanced:** not even bronze.

A good player should gold the beginner missions on a first or second try, need research and
some replays for intermediate golds, and work for advanced bronzes.

## Adding an archipelago

1. Author its islands in `islands.ts` (text maps; the generator script lives with the islands
   notes) with landmarks.
2. Add an entry in `ARCHIPELAGOS` with point thresholds per island.
3. Add 8–10 missions in `SCENARIOS` with `island`, `level`, medals, deadlines, research needs and
   kits. Theme decor and activities come with later passes.
4. Run `npm test`: the mission tests check every mission can be opened and has all three medals;
   add balance expectations for the new archipelago.
