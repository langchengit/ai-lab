// Each site's mark lives at src/sites/<slug>/logo.svg (64x64 square tile, see CLAUDE.md "Logos").
const files = import.meta.glob('./sites/*/logo.svg', { eager: true, query: '?url', import: 'default' }) as Record<string, string>

export const logoFor = (slug: string): string | undefined => files[`./sites/${slug}/logo.svg`]
