# AI Lab: ai.minglanging.com

New sites every day, built by Claude. Vite + React + TS + three.js. Vercel deploys every push to `main`, so whatever is on `main` is live.

## Layout
- `src/registry.ts`: every site (`SITES`, newest first) and the fixed `CATEGORIES`. The dashboard and the router both read it.
- `src/sites/<slug>/index.tsx`: one site, default-exported component, served at `ai.minglanging.com/<slug>`. Styles in `src/sites/<slug>/*.module.css`.
- `src/sites/<slug>/logo.svg`: the site's logo, shown on the dashboard row and as the tab icon on its page. See "Logos".
- `src/Dashboard.tsx`, `src/Hero.tsx`, `src/index.css`, `vercel.json`, `scripts/check.mjs`: don't change these during a daily run.
- `IDEAS.md`: the ideas backlog. Update it every run.
- `scripts/check.mjs` (run by `npm run check`): checks the registry, style rules and copy rules, renders every site once, then lints and builds.

## Daily run: add exactly FIVE new sites
1. `git pull --rebase`, then `npm ci`.
2. Read `src/registry.ts`, the folder names in `src/sites/`, and `IDEAS.md`. Plan five ideas before writing code:
   - **One of the five is always a Game, and it is the day's centerpiece.** Spend the most effort on it. See "Games" below.
   - The other four go in four different categories. Favor categories with the fewest sites, and never put more than two sites in one category on the same day.
   - Nothing that repeats or closely resembles an existing site. Take ideas from `IDEAS.md` or come up with better ones. Afterwards, move the ones you used to its "Done" list and add at least two new ideas.
   - Each one must fit exactly one category. If an idea fits none of them, drop it.
     - **Games**: original browser games. Never a recreation of a specific existing game (its name, characters, art or levels).
     - **Tools**: something a person would actually use (converters, generators, timers, formatters, planners).
     - **Analysis**: interactive charts and data essays built on real public data. Fetch it in the browser from a keyless, CORS-friendly API, or use a small dataset you checked today and committed with its source. Name and link the source on the page. Never make up data. Write any charts yourself with SVG, canvas or three.js.
     - **Simulations**: systems you can play with, such as physics, ecology, traffic, crowds or orbits. Explain the model in a few plain lines.
     - **Resources**: reference pages, cheat sheets, explainers, interactive learning.
     - **News**: research today's news with WebSearch/WebFetch and write a dated page with a link to each source. Or fetch live data in the browser from a free, keyless, CORS-friendly public API, with a fallback message if it fails. Never invent facts, quotes, numbers or headlines.
     - **Visual**: generative art, 3D scenes, visual toys.
     - **Sound**: instruments, sequencers and sound toys built on WebAudio. Sound starts only after the user clicks.
     - **Fun**: odd, surprising or silly things that are still well made.
3. Build each site in its own folder with a `logo.svg` (see "Logos"), then prepend its registry entry. Today's date is in America/Toronto, `YYYY-MM-DD`. Every entry needs exactly these fields in this order: `slug, title, description, category, date, component`, with single quotes.
4. Run `npm run check` after each site. Fix whatever it reports before starting the next one.
5. Commit each site separately: `Add <Title> (<Category>)`.
6. **Before pushing**, run `git pull --rebase origin main`, then run `npm run check` once more on the final tree. Push only when it passes. If a site still fails and you can't fix it, delete its folder and registry entry, commit that, and run the check again. Shipping four good sites is better than breaking `main`. Never push with a failing check, and never use `--no-verify` or force-push.

## Games: aim high
The daily game should feel like a small finished indie game, not a demo.
- **Owner feedback (2026-12-13): raise the bar, and be more creative.** Roadbook Rally (`src/sites/roadbook-rally`) and Floppy Hoops (`src/sites/floppy-hoops`) join Orbital Courier as references. Each one has a hook the genre doesn't usually have: a co-driver who reads pace notes aloud while the HUD is a printed roadbook, and one button that drives a whole floppy team with a new court rule every point.
- **Start from a hook, not a genre.** Before writing code, write the game's hook in one sentence in `IDEAS.md`: the thing a player would describe to a friend. "Genre X in 3D" or "genre X with levels" is not a hook. If the hook is weak, pick another idea.
- **Vary the genre.** Look at the last five Games in the registry and don't make the same kind of game again (route planning, aim-and-launch, tile puzzle and so on). Rotate through action, sports, racing, stealth, rhythm, building, strategy, party games and puzzles.
- **Give people a reason to come back:** a ghost of your best run, a daily seed that is the same for everyone, streaks, or unlocks. Add local two-player where it fits.
- **Prove it's fun as well as winnable.** The solver also reports pace and difficulty: finishing times, points per minute, and a strong bot's win rate on each level. Tune until the numbers make sense, for example a strong bot winning about 75% of the first level and 60% of the last, and no match or run that gets stuck.
- **Playtest in a real browser before committing.** Run the dev server, drive the game headlessly over the Chrome DevTools protocol (a Chromium headless shell is in `~/.cache/ms-playwright`, started with `--use-angle=swiftshader --enable-unsafe-swiftshader` for WebGL), and look at screenshots of the title, play, the end screen and a 390px-wide phone. Fix whatever looks wrong.
- Spend more time on the game than on the other four sites combined.
- **Owner feedback (2026-12-10):** Orbital Courier (`src/sites/orbital-courier`) is the benchmark. The owner especially likes its look: faceted low-poly 3D shapes with flat shading on a warm paper ground with real shadows, a small accent palette and a print-style UI. Give new games that same level of craft. They don't have to copy the palette, but they should be just as deliberate.
- **Depth:** about 12 or more levels with a real difficulty curve. Introduce one new twist every few levels (a new hazard, rule or tool), each on a level of its own that teaches it, then combine twists in the later levels. Show which level introduces each twist on the level list.
- **A free play mode** (endless, sandbox or daily seed) next to the levels, with its own saved best.
- **Prove the levels can be won.** If a game has authored levels, write a small headless solver that plays them with the game's own physics and rules, like `scripts/solve-orbital.ts`. Run it before you commit. To make this possible, keep the game rules in a module that doesn't touch three.js or the DOM.
- Prefer three.js 3D with real lighting and materials, a camera that moves well, and a consistent art direction such as low-poly, paper, ink or CRT. Strong 2D canvas games are fine when 2D suits the idea better.
- It needs a full game loop: a title screen, a short "how to play" in at most two lines, then play, game over or level complete, and restart. Include progression of some kind (levels, rising difficulty, unlocks, or a daily seed), plus a pause key.
- Make it feel good to play: responsive controls with no input lag, screen shake or hit pause where it fits, and particles drawn in the game's own style. Sound effects use WebAudio and are generated in code, with a mute toggle.
- Save high scores and progress in `localStorage` under `ai-lab:<slug>:`.
- Support keyboard and mouse, and touch controls on phones. Hold 60fps on a mid-range laptop and stay playable on a phone, so fall back to lower quality if needed.
- Use a fixed timestep (`dt` capped at about 1/30s) so a backgrounded tab doesn't break the physics. Stop the loop when the component unmounts.
- Before finishing, play it in your head from start to finish. Check that it can't get stuck, that the difficulty is fair, and that restart resets everything.

## Design rules (the check enforces the ones marked *)
The goal is sites that look like a person with taste designed them. They should not look like an AI template.
- *No rounded corners. `border-radius` must be 0. The only exception is `50%` on something that really is a circle.
- *No gradient text, no glows or drop shadows (`box-shadow`), no frosted glass (`backdrop-filter`), and no hover lift or scale.
- No purple-to-blue gradients, neon on dark navy, soft pastel cards, or a grid of cards with an emoji on each. Don't use emoji as icons.
- Don't add stock motion: no fade-in or slide-up on load or scroll, no bouncing, no pulsing, no shimmer or skeleton effects. Motion is fine when it is the point of the site (a game, a simulation, a 3D scene). Respect `prefers-reduced-motion`.
- Each site gets its own visual identity. Base it on a real reference: print, posters, old manuals, maps, scientific plates, terminals, newspapers, Swiss design, signage. Pick the palette and type to match. Load at most two Google Fonts and avoid Inter/Poppins/Montserrat as the main face. Use thin rules, hard edges, real grids, tight spacing and deliberate contrast.
- **Use three.js** wherever 3D or a WebGL canvas makes the site better, and aim for at least two of the five sites each day. `three` is already installed, so import it directly (`import * as THREE from 'three'`). Create the renderer inside `useEffect`. On unmount, dispose of the geometry, materials, textures and renderer, cancel the animation frame, and remove listeners. Cap the pixel ratio at 2. Keep it smooth on a phone.
- *Never touch `window`, `document`, canvas or WebGL at module top level or during render. Only inside effects and handlers.
- Make it responsive down to 360px wide and accessible: real buttons and labels, visible focus, readable contrast. Keep the top-left corner (about 120×36px) clear for the fixed "← AI Lab" button.
- Don't add npm dependencies beyond `three` unless there is no other way. No API keys, trackers, ads or analytics.

## Logos (the check enforces the ones marked *)
Every site has a minimal mark in the style of a startup logo: one bold idea that still reads at 16px.
- *`src/sites/<slug>/logo.svg`, hand-written SVG starting `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="64" height="64">`, under 4 KB.
- First element is a full square tile: `<rect width="64" height="64" fill="..."/>`. Square corners, no border.
- *Flat shapes only: rect, circle, ellipse, polygon, polyline, line, path. No text, letters, images, filters, gradients or rounded rects.
- One symbol for the site's core idea (a bell, a wind barb, a stopwatch), not a literal scene. Two or three colours at most: tile colour, paper `#ece8df` and optionally one accent.
- Palette to pick the tile from: ink `#161616`, vermillion `#c2410c`, ochre `#d49a2a`, navy `#1b2a4a`, teal `#0f6e73`, green `#1f6f4a`, cobalt `#2856a3`, red `#b3261e`, brown `#6b4226`, sky `#3a7ca5`, pink `#d95f76`, slate `#3a5a6b`. Don't use paper as the tile colour, since it disappears on the dashboard. Avoid giving it the same tile colour and symbol as a neighbouring site.

## Copy rules (the check enforces the ones marked *)
Write like a person explaining a thing they made to a friend: short, specific, plain.
- *The description is one sentence of at most 90 characters, with no exclamation marks. Say what the site does, as a fact ("Converts between 40 units of cooking measure."). Don't say how it will make the reader feel.
- *No em dashes. *Don't use these words: seamless, effortless, unleash, elevate, immersive, dive into, delve, journey, vibrant, captivating, mesmerizing, stunning, magical, harness, unlock, realm, tapestry, symphony, embark, beautifully, delightful, whimsical, curated, cutting-edge, crafted, meticulous, testament, myriad, plethora, "whether you're".
- Also avoid: lists of three adjectives, "not just X, it's Y", rhetorical questions, opening with "Welcome to", "Simply", "Experience the...", and instructions that state the obvious. Titles are plain names, not slogans.
- On-page text says only what the user needs. Write labels like a manual. Use sentence case.
