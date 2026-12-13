// Pre-push gate. `npm run check` must pass before anything is pushed to main.
// 1. registry is consistent  2. style rules  3. copy rules  4. every site renders  (lint + build run after, via npm script)
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { createServer } from 'vite'
import { createElement } from 'react'
import { renderToString } from 'react-dom/server'

const root = new URL('..', import.meta.url).pathname
const errors = []
const fail = (msg) => errors.push(msg)

// ---------- 1. registry ----------
const reg = readFileSync(join(root, 'src/registry.ts'), 'utf8')
const cats = JSON.parse(reg.match(/CATEGORIES = (\[[^\]]+\])/)[1].replace(/'/g, '"'))
const entries = [...reg.matchAll(/\{\s*slug: '([^']+)',\s*title: '((?:[^'\\]|\\.)*)',\s*description:\s*'((?:[^'\\]|\\.)*)',\s*category: '([^']+)',\s*date: '([^']+)',\s*component: lazy\(\(\) => import\('\.\/sites\/([^']+)'\)\),\s*\}/g)]
const rawCount = (reg.match(/\bslug: '/g) || []).length
if (entries.length !== rawCount)
  fail(`registry: ${rawCount} entries but only ${entries.length} match the expected shape (slug, title, description, category, date, component, in that order, single quotes)`)

const seen = new Set()
let prevDate = '9999-99-99'
for (const [, slug, title, desc, cat, date, imp] of entries) {
  if (seen.has(slug)) fail(`registry: duplicate slug "${slug}"`)
  seen.add(slug)
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug)) fail(`registry: slug "${slug}" must be lowercase kebab-case`)
  if (imp !== slug) fail(`registry: "${slug}" imports ./sites/${imp}`)
  if (!existsSync(join(root, 'src/sites', slug, 'index.tsx'))) fail(`registry: src/sites/${slug}/index.tsx is missing`)
  const logo = join(root, 'src/sites', slug, 'logo.svg')
  if (!existsSync(logo)) fail(`logo: src/sites/${slug}/logo.svg is missing (see CLAUDE.md "Logos")`)
  else {
    const l = readFileSync(logo, 'utf8')
    if (!/^<svg[^>]*viewBox="0 0 64 64"/.test(l)) fail(`logo: ${slug}/logo.svg must start with <svg ... viewBox="0 0 64 64">`)
    if (/\b(rx|ry)="(?!0")|<(text|image|filter|linearGradient|radialGradient)\b|href="http/.test(l.replace(/<ellipse[^>]*>/g, '')))
      fail(`logo: ${slug}/logo.svg uses text, images, filters, gradients or rounded rects`)
    if (l.length > 4000) fail(`logo: ${slug}/logo.svg is ${l.length} bytes (keep it under 4000)`)
  }
  if (!cats.includes(cat)) fail(`registry: "${slug}" has unknown category "${cat}" (use one of ${cats.join(', ')})`)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) fail(`registry: "${slug}" date "${date}" is not YYYY-MM-DD`)
  if (date > prevDate) fail(`registry: "${slug}" (${date}) is out of order; SITES must be newest first`)
  prevDate = date
  if (desc.length > 90) fail(`registry: "${slug}" description is ${desc.length} chars (max 90)`)
  if (!title.trim()) fail(`registry: "${slug}" has an empty title`)
}
for (const dir of readdirSync(join(root, 'src/sites'))) {
  if (statSync(join(root, 'src/sites', dir)).isDirectory() && !seen.has(dir))
    fail(`registry: src/sites/${dir} exists but is not in SITES`)
}

// ---------- 2 + 3. style and copy rules ----------
const walk = (d) =>
  readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? walk(join(d, f)) : [join(d, f)]))
const files = [...walk(join(root, 'src')), join(root, 'index.html')].filter((f) => /\.(css|tsx|ts|html)$/.test(f))

const styleRules = [
  [/border-radius\s*:\s*(?!0(px)?\s*[;}]|50%\s*[;}])[^;}]+/gi, 'rounded corners (border-radius must be 0, or 50% for true circles)'],
  [/borderRadius\s*:\s*(?!0\b|'50%')[^,}]+/g, 'rounded corners (borderRadius must be 0, or "50%" for true circles)'],
  [/background-clip\s*:\s*text/gi, 'gradient text'],
  [/box-shadow\s*:\s*(?!none)[^;}]+/gi, 'box-shadow (no glows or drop shadows on UI)'],
  [/boxShadow\s*:/g, 'box-shadow (no glows or drop shadows on UI)'],
  [/backdrop-filter|backdropFilter/g, 'frosted-glass blur'],
  [/:hover[^{]*\{[^}]*transform\s*:/g, 'hover lift/scale animation'],
]
// Words and habits that make copy read as machine-written.
const copyRules = [
  /—/g,
  /\b(seamless(ly)?|effortless(ly)?|unleash|elevate|immersive|immerse|dive (in|into)|delve|journey|vibrant|captivating|mesmeriz\w*|stunning|magical|harness|unlock|realm|tapestry|symphony|embark|beautifully|delightful|whimsical|curated|cutting-edge|game-?changer|supercharge|next-level|crafted|meticulous\w*|ever-?evolving|testament|plethora|myriad|in today's)\b/gi,
  /whether you're/gi,
  /let your (imagination|creativity)/gi,
]
const ownFiles = new Set([join(root, 'scripts/check.mjs')])
for (const f of files) {
  if (ownFiles.has(f)) continue
  const src = readFileSync(f, 'utf8')
  const rel = f.slice(root.length)
  const line = (i) => src.slice(0, i).split('\n').length
  if (/\.(css|tsx)$/.test(f))
    for (const [re, why] of styleRules) for (const m of src.matchAll(re)) fail(`style: ${rel}:${line(m.index)} ${why}: "${m[0].trim().slice(0, 60)}"`)
  // copy: only user-visible text (string literals and JSX text), not identifiers
  if (/\.(tsx|ts|html)$/.test(f)) {
    const text = src.replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '')
    for (const re of copyRules)
      for (const m of text.matchAll(re)) fail(`copy: ${rel} uses "${m[0]}". Rewrite it in plain words.`)
  }
}
for (const [, slug, , desc] of entries) if (/!/.test(desc)) fail(`copy: "${slug}" description has an exclamation mark`)

// ---------- 4. every site renders without throwing ----------
if (errors.length === 0) {
  const vite = await createServer({ root, logLevel: 'error', server: { middlewareMode: true }, appType: 'custom' })
  try {
    for (const [, slug] of entries) {
      try {
        const mod = await vite.ssrLoadModule(`/src/sites/${slug}/index.tsx`)
        if (typeof mod.default !== 'function') throw new Error('no default-exported component')
        renderToString(createElement(mod.default))
      } catch (e) {
        fail(`render: ${slug} crashed on first render: ${e?.message ?? e}. (Keep window/document/canvas access inside useEffect.)`)
      }
    }
    const dash = await vite.ssrLoadModule('/src/registry.ts')
    if (dash.SITES.length !== entries.length) fail('render: registry module and parsed entries disagree')
  } finally {
    await vite.close()
  }
}

if (errors.length) {
  console.error(`\ncheck failed (${errors.length}):\n` + errors.map((e) => '  - ' + e).join('\n') + '\n')
  process.exit(1)
}
console.log(`check passed: ${entries.length} sites in ${new Set(entries.map((e) => e[4])).size} categories`)
