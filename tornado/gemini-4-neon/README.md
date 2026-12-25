# Cyclone Fury

Run `npm ci`, `npm run build` and `npm run preview` here. Open the local URL, choose Blitz or Sandbox, and steer with WASD. Hold Space for Wind Surge and press Shift for Debris Nova when charged. Use `npm run dev` for live editing.

This edition comes from the JavaScript, HTML and CSS of the playable benchmark release. The original TypeScript had changed since publication. The release JavaScript was formatted and split into modules, with descriptive names restored for the main classes, functions and Three.js imports. Some local variables still have short names from the production build.

Start with [the game loop](src/engine.js), [the city](src/city.js) or [the tornado shaders and movement](src/tornado.js). [Settings](src/settings.js) holds the growth tiers and world dimensions.
