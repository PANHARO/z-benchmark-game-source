# Z-Benchmark game source

Explore the three implementations of each game. The title opens the source folder. Each project has its own dependencies and build script.

| Game | Model | Run after building |
| --- | --- | --- |
| [Marble Machine](marble/claude-opus-5-6) | Claude Opus 5.6 | Open `index.html` |
| [Chronos IV](marble/gemini-4-neon) | Gemini 4 Neon | `npm run preview` |
| [Kinetica](marble/gpt-6-3-astra) | GPT-6.3 Astra | Open `dist/Kinetica.html` |
| [Touchdown](tornado/claude-opus-5-6) | Claude Opus 5.6 | Open `index.html` |
| [Cyclone Fury](tornado/gemini-4-neon) | Gemini 4 Neon | `npm run preview` |
| [Twister Rush](tornado/gpt-6-3-astra) | GPT-6.3 Astra | Open `Twister Rush.html` |

## Build a game

Use Node.js 22.12+ or 24 and a browser with WebGL 2. From the repository root, change into the game folder before installing dependencies. For example, to run Chronos IV, use

```sh
cd marble/gemini-4-neon
npm ci
npm run build
npm run preview
```

Open the local URL printed in the terminal. For the single-file games, open the HTML file listed above after the build.

Cyclone Fury uses readable JavaScript modules recovered from the published release. See [its project notes](tornado/gemini-4-neon/README.md) for details.
