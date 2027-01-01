---
name: svelte5-shadcn
description: "Compact Svelte 5, Bits UI/shadcn-svelte, and Tailwind v4 gotchas not caught by ESLint or Svelte runes mode."
---

<!-- Distilled from will/docs.wiki@b2810de -->

# Svelte 5 & shadcn-svelte Gotchas

Svelte 5 `runes: true` and ESLint already enforce runes syntax, keyed `{#each}`, `SvelteMap`/`SvelteSet`, `<button type>`, and engine purity. Watch for these remaining framework traps:

- **Verify component/icon exports first:** Inspect `src/lib/components/ui/` or call `lsp_definition` / Svelte MCP (`get-documentation`, `svelte-autofixer`) before importing Bits UI or `@lucide/svelte` symbols — never guess exports.
- **Bits UI composition:** Use `{#snippet child({ props })}...{/snippet}`, never React/Radix `asChild`.
- **`$state` vs `$store`:** Read `$state` variables directly; the `$` prefix is only for store objects with `.subscribe`.
- **`$derived` vs `$effect`:** Compute derived values with `$derived` / `$derived.by`; reserve `$effect` strictly for external side effects (`DOM`, `localStorage`, `<canvas>`, Web Audio) and always return a cleanup function.
- **Dynamic components:** Components are dynamic by default (`<Icon />`); do not use `<svelte:component>`.
- **Semantic Tailwind v4 tokens:** Prefer design tokens (`bg-background`, `text-muted-foreground`, `border-border`) over raw hex colors, and set explicit canvas CSS dimensions (`width: 100%; height: 100%`) so canvases never collapse to `300x150px`.
