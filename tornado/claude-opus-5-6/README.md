# Touchdown

Run `npm ci` and `npm run build`, then open the generated `index.html` in a modern browser. This 3D tornado sandbox works offline.

| Control | Action |
|---|---|
| WASD / arrows | Steer |
| Shift | Surge |
| Space | Shockwave (EF1) |
| E | Lightning (EF2) |
| Q | Mega vortex (EF3) |
| Mouse drag / wheel | Look / zoom |
| P or Esc, M | Pause, mute |

Touch devices get an on-screen stick and ability buttons.

## Editing

`npm install`, change files in `src/`, then `npm run build` to regenerate `index.html`.

- `city.js`: city layout, buildings, traffic. `PLAN` is the 9x9 district map.
- `physics.js`: debris, structural collapse, wind forces, rubble.
- `tornado.js`: funnel visuals and `LEVELS`, the balance table for EF0 to EF5.
- `materials.js`, `textures.js`, `props.js`: procedural shaders, textures and models.
- `effects.js`, `post.js`, `audio.js`: particles, weather, bloom and grade, synthesised sound.
- `main.js`, `ui.js`: game rules, abilities, camera, HUD, screens.
