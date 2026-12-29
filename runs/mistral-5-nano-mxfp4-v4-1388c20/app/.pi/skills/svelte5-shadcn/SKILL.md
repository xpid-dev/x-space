---
name: svelte5-shadcn
description: "Compact Svelte 5 runes, shadcn-svelte/Bits UI, Tailwind v4, and @lucide/svelte rules. Load when svelte.config.*, @sveltejs/kit, or components.json is present."
---

<!-- Distilled from will/docs.wiki@b2810de -->

# Svelte 5 & shadcn-svelte (Distilled)

Always inspect `src/lib/components/ui/` and use `lsp_definition` / `lsp_hover` (or Svelte MCP `svelte-autofixer` / `get-documentation`) before importing component or icon symbols.

## Never X -> Always Y

| Avoid (Svelte 4 / React / Guessing) | Use Instead (Svelte 5 / Bits UI / Tailwind v4) |
| --- | --- |
| `export let value;` or `$$props` | `let { value = "default", ...rest }: Props = $props();` |
| `$: doubled = count * 2;` | `const doubled = $derived(count * 2);` |
| `<slot />` or `<slot name="header" />` | `{@render children?.()}` / `{#snippet header()}...{/snippet}` |
| `createEventDispatcher()` or `on:click` | Callback props (`onclick?: () => void`) and `onclick={handler}` |
| `<svelte:component this={Icon} />` | Components are dynamic by default: `<Icon />` |
| Using `$state` variable with `$store` prefix | Read `$state` directly; `$prefix` is only for store objects with `.subscribe` |
| React/Radix `asChild` prop on Bits UI primitives | Bits UI `{#snippet child({ props })}...{/snippet}` (check `src/lib/components/ui/`) |
| Guessing `Dialog.Root` / `@lucide/svelte` exports (`TS2614`) | Verify exact named exports via `lsp_definition` or `src/lib/components/ui/` |
| `$effect` to copy props or compute derived values | `$derived` / `$derived.by`; reserve `$effect` for external side effects with cleanup |
| Plain `Map`/`Set` in reactive `$state` | `SvelteMap` / `SvelteSet` from `svelte/reactivity` |
| Unkeyed `{#each items as item}` | Always key lists: `{#each items as item (item.id)}` |
| Hardcoded hex colors (`#1f2937`) | Semantic Tailwind v4 tokens (`bg-background`, `text-muted-foreground`, `border-border`) |
| Clickable `<div>`/`<span>` or unlabeled icon buttons | Native `<button type="button">` / `<a>` with `<label>` or `aria-label` |

## Runtime, Motion & Accessibility Rules
1. Keep domain rules pure and synchronous in `src/lib/engine/`; animate toward settled state in the view layer.
2. Respect `prefers-reduced-motion` for all CSS/WAAPI/View Transitions motion.
3. Preserve Bits UI focus traps, `aria-*` wiring, and `Escape` dismissal on non-forced dialogs.
4. Keep interactive touch targets `>= 44x44px` on mobile/coarse-pointer viewports with zero horizontal overflow.
5. After editing `.svelte` files, run `lsp_diagnostics` and `svelte-autofixer` on non-trivial components.
6. Verify explicit canvas CSS dimensions (`width: 100%; height: 100%`) so canvases never collapse to `300x150px`.
