# Marble Machine

Run `npm ci` and `npm run build`, then open the generated `index.html` in a browser. The built game works offline.

| Control | Mouse / touch | Key |
| --- | --- | --- |
| Orbit, zoom, pan | drag, scroll / pinch, right-drag | |
| Ride along with a marble | click it, or the target button | F (Esc to leave) |
| Pause | round button | Space |
| Sound, evening light, reset view, hide panel | panel buttons | M, L, R, H |

## Source

- `src/layout.js`: every track, gear and obstacle, shared by physics and renderer
- `src/physics.js`: rigid-sphere solver (gravity, rolling and sliding friction, spin, restitution)
- `src/machine.js`, `src/marbles.js`, `src/main.js`: geometry, materials, lighting, camera, panel

`npm install`, then `npm run build` regenerates `index.html`. `npm test` runs a headless soak test and
`npm run stress` changes the controls at random; both report any marble that had to be rescued.
