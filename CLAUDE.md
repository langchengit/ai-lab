# AI Lab: ai.minglanging.com

New sites every day, built by Claude. Vite + React + TS + three.js. Vercel deploys every push to `main`, so whatever is on `main` is live.

## Layout
- `src/registry.ts`: every site (`SITES`, newest first) and the fixed `CATEGORIES`. The dashboard and the router both read it.
- `src/sites/<slug>/index.tsx`: one site, default-exported component, served at `ai.minglanging.com/<slug>`. Styles in `src/sites/<slug>/*.module.css`.
- `src/Dashboard.tsx`, `src/Hero.tsx`, `src/index.css`, `vercel.json`, `scripts/check.mjs`: don't change these during a daily run.
- `scripts/check.mjs` (run by `npm run check`): checks the registry, style rules and copy rules, renders every site once, then lints and builds.

## Daily run: add exactly FIVE new sites
1. `git pull --rebase`, then `npm ci`.
2. Read `src/registry.ts` and the folder names in `src/sites/`. Plan five ideas before writing code:
   - Five different categories if possible, and never more than two in the same one. Favor categories with the fewest sites.
   - Nothing that repeats or closely resembles an existing site.
   - Each one must fit exactly one category. If an idea fits none of them, drop it.
     - **Games**: original small browser games. Never a recreation of a specific existing game (its name, characters, art or levels).
     - **Tools**: something a person would actually use (converters, generators, timers, formatters, planners).
     - **Resources**: reference pages, cheat sheets, explainers, interactive learning.
     - **News**: research today's news with WebSearch/WebFetch and write a dated page with a link to each source. Or fetch live data in the browser from a free, keyless, CORS-friendly public API, with a fallback message if it fails. Never invent facts, quotes, numbers or headlines.
     - **Visual**: generative art, 3D scenes, visual toys.
     - **Fun**: odd, surprising or silly things that are still well made.
3. Build each site in its own folder, then prepend its registry entry. Today's date is in America/Toronto, `YYYY-MM-DD`. Every entry needs exactly these fields in this order: `slug, title, description, category, date, component`, with single quotes.
4. Run `npm run check` after each site. Fix whatever it reports before starting the next one.
5. Commit each site separately: `Add <Title> (<Category>)`.
6. **Before pushing**, run `git pull --rebase origin main`, then run `npm run check` once more on the final tree. Push only when it passes. If a site still fails and you can't fix it, delete its folder and registry entry, commit that, and run the check again. Shipping four good sites is better than breaking `main`. Never push with a failing check, and never use `--no-verify` or force-push.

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

## Copy rules (the check enforces the ones marked *)
Write like a person explaining a thing they made to a friend: short, specific, plain.
- *The description is one sentence of at most 90 characters, with no exclamation marks. Say what the site does, as a fact ("Converts between 40 units of cooking measure."). Don't say how it will make the reader feel.
- *No em dashes. *Don't use these words: seamless, effortless, unleash, elevate, immersive, dive into, delve, journey, vibrant, captivating, mesmerizing, stunning, magical, harness, unlock, realm, tapestry, symphony, embark, beautifully, delightful, whimsical, curated, cutting-edge, crafted, meticulous, testament, myriad, plethora, "whether you're".
- Also avoid: lists of three adjectives, "not just X, it's Y", rhetorical questions, opening with "Welcome to", "Simply", "Experience the...", and instructions that state the obvious. Titles are plain names, not slogans.
- On-page text says only what the user needs. Write labels like a manual. Use sentence case.
