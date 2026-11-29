# Models

How the resort is drawn (Pass 6). Three sources, all sharing one set of materials and
textures (`src/render/kit.ts`, `src/render/textures.ts`):

| What | Where | How |
|---|---|---|
| Most buildings | `src/render/buildings3d.ts` | Composed in code from the parts kit (`src/render/kit.ts`). |
| Signature buildings: Pool, Beach Club, Water Villas, Spa, Beach Bar | `scripts/models/build_buildings.py` → `src/assets/buildings/*.json` | Built in Blender: round thatch, flared roofs, freeform pools, arched cabanas. The game adds kit props (loungers, parasols, palms) in `src/render/blenderModels.ts`. Room buildings use the Blender model at one floor and the kit model when stacked. |
| Guests | `scripts/models/build_guests.py` → `src/assets/models/guest*.json` | Built and rigged in Blender, with baked idle, walk and lounge clips (vertex animation). Drawn by `src/render/guestModels.ts`. |

The `.blend` scenes are kept in `assets3d/` for reference; the scripts are the source.

## Rebuilding

The scripts need Python with Blender's `bpy` module (Blender 5.x; it is a large wheel):

```bash
python3.13 -m venv .bpy && .bpy/bin/pip install bpy
.bpy/bin/python scripts/models/build_guests.py          # all guests, or name some
.bpy/bin/python scripts/models/build_buildings.py pool  # one building, or all
```

Each run rewrites the JSON files the game imports; restart `npm run dev` to see them.

## Conventions

- Units are tiles. Blender Z is up and models face **-Y**; the exporters write the game's
  axes (Y up, front facing +z).
- A building fits its footprint: x in [-w/2, w/2], y in [-h/2, h/2].
- Material names are `"<colour>|<pattern>|<slot>"`: a hex colour, a texture pattern
  (`plaster`, `tiles`, `straw`, `planks`, `stone`, `paving`, `grain`, `metal`, `water`, or
  `-`), and for guests the colour slot each guest fills in (`skin`, `top`, `bottom`, `hair`).
- Building files hold one part per material (16-bit positions in the part's bounds).
  Guest files hold every frame of every clip (8-bit positions in the figure's bounds), a
  colour and a slot per vertex.

## Guests

Three figures (about 600–740 triangles): `guestShorts` (T-shirt and shorts), `guestDress`
(sundress, long hair, flower) and `guestHat` (straw hat and sunglasses). Children are the
same figures at 70%. Each figure is one instanced mesh; per guest the game sets the frames to
blend and four colours. Guests face the way they walk, walk when moving, sit back on the sand
when lounging and idle otherwise.
