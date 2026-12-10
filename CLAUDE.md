# AI Lab — ai.minglanging.com

A new website every day, built entirely by Claude. Vite + React + TS, deployed by Vercel on every push to `main`.

## How it is laid out
- `src/registry.ts`: the list of every site (`SITES`, newest first) and the `CATEGORIES`. The dashboard and the router both read from it.
- `src/sites/<slug>/index.tsx`: one site, with a default-exported component. It is served at `ai.minglanging.com/<slug>`.
- Site styles go in `src/sites/<slug>/*.module.css` (CSS modules) so they can't leak into the dashboard or other sites.
- `src/Dashboard.tsx` + `src/index.css`: the home page. Don't restyle these during a daily run.
- `vercel.json`: SPA rewrite. Don't touch it.

## Daily run: add exactly one new site
1. `git pull`, `npm ci`.
2. Read `src/registry.ts` to see what exists. Pick something **new**, not a repeat or near-repeat of an existing slug or idea. Rotate categories: avoid the category used by the last 2 entries, and favor categories with few entries.
   - Games: original small browser games (puzzle, arcade, word, idle…). Never a recreation of a specific existing game (its name, characters, art or levels).
   - Tools: genuinely useful utilities (converters, generators, timers, calculators, formatters…).
   - Resources: reference guides, cheat sheets, curated explainers, interactive learning.
   - News: a dated roundup page. Research the topic with web search on the day of the run, write the content into the page with links to sources, and date it. Or build a page that fetches live data in the browser from a free, keyless, CORS-friendly public API, with a graceful fallback if the API fails. Never invent facts, quotes or headlines.
   - Visual: generative art, animations, interactive visual toys.
   - Fun: quirky, delightful, surprising things.
3. Slug: short, lowercase, kebab-case, URL-friendly (e.g. `pixel-garden`). It must not collide with an existing slug.
4. Build it in `src/sites/<slug>/`. Requirements:
   - Polished, responsive (works on phones), accessible (buttons are buttons, readable contrast).
   - Self-contained: no new npm dependencies unless truly needed (prefer canvas/SVG/Web APIs). No API keys, secrets, trackers or ads.
   - Leave ~56px clear at the top left for the fixed "← AI Lab" back button.
   - Clean up timers, listeners and animation frames on unmount.
   - Save user state in `localStorage` under a `ai-lab:<slug>:` prefix if it helps.
5. Prepend an entry to `SITES` in `src/registry.ts` (date = today, `YYYY-MM-DD`, America/Toronto).
6. `npm run build` MUST pass. If it fails, fix it. If you can't, delete the new site and its registry entry so `main` never breaks.
7. Commit as `Add <Title> (<category>)` and push to `main`. Vercel deploys automatically.
8. Never delete or rewrite other existing sites. A News page that fetches live data needs no daily refresh.
