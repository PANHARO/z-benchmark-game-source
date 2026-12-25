# Kinetica

Run `npm ci` and `npm run build`, then open `dist/Kinetica.html` in a browser with WebGL 2 and hardware acceleration. The built file works offline, including fonts and sound. All geometry, glass, reflections, and audio are generated locally.

## Controls

- Drag to orbit. Scroll or pinch to zoom. Shift-drag or right-drag to pan.
- Click or tap a marble to follow it. A circular cutaway reveals it when it passes behind other components.
- Use **Overview** to return to the starting camera. Number keys 1, 2 and 3 select Overview, Top view and Follow.
- Adjust gravity from 1.62 to 24 m/s², choose 1 to 30 marbles and set speed from 0.25× to 2.50×. Changes work while paused.
- Use Space to pause or resume while the canvas has focus. R resets the simulation, settings and camera.
- Use the speaker button for impact sounds. Audio starts muted.

## Build and test from source

Use Node.js and npm in the extracted source folder. The initial dependency installation needs network access.

```sh
npm ci
npm run build
npm test
```

The build generates `dist/Kinetica.html`. The HTML source is a template that the build fills with JavaScript and fonts. All three.js and font license notices are embedded in the built file.

The optional `npm run test:browser` uses an installed Chrome browser. It checks movement and pausing, all three sliders, camera controls, desktop and mobile layouts, marble picking, fullscreen, sound toggling and offline operation. It creates a screenshot named `final-check.png`.

## How motion works

The solver constrains the marble centers to a three-dimensional rail path. It integrates speed at 180 Hz using the local grade, solid-sphere rolling inertia and resistance. A model unit represents 24 cm. Collision impulses act along the rails, and the two motorized rotors exchange momentum with passing marbles. Their spring-loaded tips retract under pressure. Balls can queue briefly while waiting for an elevator cleat. The lift delivers each marble to the upper ramp.

This model is designed for continuous circulation. It does not simulate derailment, lateral bouncing or a complete drivetrain. The gear pair uses its tooth ratio, while the lift and paddle shafts are driven separately.

## Files

- `physics.mjs` defines the track and solves motion, contacts and transfers.
- `model.mjs` builds the procedural geometry and studio lighting.
- `occlusion.mjs` computes screen-space contact shading on supported GPUs.
- `app.mjs` manages the camera, controls, sound and rendering.
- `index.html` contains the interface and responsive styles.
- `build.mjs` bundles the standalone app.
- `test.mjs` exercises the gravity and count extremes and changes settings repeatedly.
- `verify.mjs` runs the browser checks.
