# Twister Rush

Run `npm ci` and `npm run build`, then open **Twister Rush.html** in a browser with WebGL 2 enabled. Everything needed to play is bundled in the file. The city comes alive immediately. Your first move or Burst starts a two-minute run.

## Playing

| Action | Keyboard | Pointer or touch |
| --- | --- | --- |
| Steer | WASD or arrows | Drag anywhere in the city |
| Wind burst | Space | Lightning button |
| Pause or resume | Esc or P | Pause button, then Resume |
| Toggle sound | M | Speaker button |
| Restart | R from pause or results | Restart run or Play again |

Sweep up cars, trees, and street furniture. Linger near a shop to tear it down. As you grow from EF0 to EF5, your reach, speed, and demolition power increase. A burst recharges in seven seconds and can topple buildings one tier above your current level.

Keep the chain alive by wrecking something every 2.45 seconds. Each eight captures adds a multiplier step, up to 5×. Multipliers affect the score. Growth uses base points so there is always an incentive to hunt bigger buildings.

Choose **Free play** in the pause menu, or continue after the timer runs out. The current city and your growth carry over. Choose **Reset city** for a fresh sandbox. Switching back to **Timed run** starts a new city. Free play cannot change your timed record.

High scores and sound preferences use local browser storage. Private windows, blocking storage, changing browsers, or moving the standalone file can give you a fresh record.

## Project

Use Node.js 22.12 or later. Run the commands from the project folder.

- `npm ci` installs the locked dependencies.
- `npm run dev` starts a local Vite development server.
- `npm run build` generates the static site in `dist/` and rebuilds the offline HTML file.
- `npm run preview` serves the production site locally.
- `npm run test:controls` checks offline loading, touch input, sound preferences, mode changes, and the results interface in Chrome.
- `npm test` plays a complete timed round in Chrome, records frame rates, and checks pause, restart, and score persistence.

The tests use an installed Chrome browser. The world is assembled from seeded geometry and canvas textures. Three.js renders the scene, a custom shader shapes the funnel, and the Web Audio API synthesizes the sound. Debris uses a bounded physics simulation with wall and ground impacts, wind capture, and angular motion. The shader and motion effects are stylized for arcade play.
