<script lang="ts">
	import { Atom, Earth, Orbit, Radio, Sparkles, Zap } from "@lucide/svelte";
	import { isCorner } from "$lib/engine/board";
	import { gameStore } from "$lib/stores/game.svelte";
	import type { Space } from "$lib/engine/types";
	import { cn } from "$lib/utils";
	import { ringToCell } from "./layout";
	import { GROUP_COLORS, shipColor } from "./visuals";

	let { space }: { space: Space } = $props();

	const cell = $derived(ringToCell(space.index));
	// Corner identity comes from the engine (ring position), never re-derived here.
	const corner = $derived(isCorner(space.index));

	// Economy state (M2): owner, upgrade level, mortgage flag.
	const game = $derived(gameStore.game);
	const owner = $derived(game?.owners[space.index]);
	const level = $derived(game?.upgrades[space.index] ?? 0);
	const mortgaged = $derived(game?.mortgaged[space.index] === true);
	const owned = $derived(owner !== undefined);
	const ownerPlayer = $derived(
		owner !== undefined ? game?.players.find((p) => p.id === owner) : undefined,
	);
	const ownerColor = $derived(ownerPlayer ? shipColor(ownerPlayer.color, ownerPlayer.id) : null);
	const ownerName = $derived(ownerPlayer?.name ?? "");

	// Tooltip: never leave stale placeholder copy on an owned/mortgaged tile.
	const tooltip = $derived.by(() => {
		const base = space.kind === "property" ? `${space.name} · ${space.price}₡` : space.name;
		if (!owned) return base;
		const state = mortgaged ? "mortgaged — no rent" : `owned by ${ownerName}`;
		const upgrades =
			level === 4 ? " · Starbase" : level > 0 ? ` · ${level} outpost${level > 1 ? "s" : ""}` : "";
		return `${space.name} · ${state}${upgrades}`;
	});

	// M4: every tile opens the Property Inspector (click or keyboard) — a
	// read-only scan that never touches the active turn.
	const inspected = $derived(gameStore.inspectedIndex === space.index);

	function openInspector(): void {
		gameStore.inspectTile(space.index);
	}

	function onKeydown(event: KeyboardEvent): void {
		if (event.key === "Enter" || event.key === " ") {
			event.preventDefault();
			openInspector();
		}
	}
</script>

{#snippet glyph()}
	{#if space.kind === "earth"}
		<Earth class="tile-glyph" aria-hidden="true" />
	{:else if space.kind === "wormhole"}
		<Orbit class="tile-glyph" aria-hidden="true" />
	{:else if space.kind === "blackhole"}
		<Atom class="tile-glyph" aria-hidden="true" />
	{:else if space.kind === "galaxy"}
		<Sparkles class="tile-glyph" aria-hidden="true" />
	{:else if space.kind === "card"}
		{#if space.deck === "cosmicAnomaly"}
			<Zap class="tile-glyph" aria-hidden="true" />
		{:else}
			<Radio class="tile-glyph" aria-hidden="true" />
		{/if}
	{/if}
{/snippet}

<div
	class={cn(
		"tile",
		`tile--${space.kind}`,
		corner && "tile--corner",
		owned && "tile--owned",
		mortgaged && "tile--mortgaged",
		inspected && "tile--inspected",
	)}
	role="button"
	tabindex={0}
	aria-label={`${tooltip} — open inspector`}
	onclick={openInspector}
	onkeydown={onKeydown}
	data-tile-index={space.index}
	data-kind={space.kind}
	data-owner={owner ?? ""}
	data-upgrades={level}
	data-mortgaged={mortgaged}
	data-inspected={inspected}
	title={tooltip}
	style="--owner: {ownerColor ?? 'transparent'}; grid-area: {cell.row + 1} / {cell.col + 1};"
>
	{#snippet content()}
		{#if space.kind === "property"}
			<span
				class="tile-bar"
				style="background: {GROUP_COLORS[space.colorGroup]}"
				aria-hidden="true"
			></span>
		{/if}
		{#if space.kind !== "property"}
			<span class="tile-icon">{@render glyph()}</span>
		{/if}
		<span class="tile-name">{space.name}</span>
		{#if space.kind === "property"}
			<span class="tile-price">{space.price}₡</span>
		{/if}
		{#if level > 0}
			<span
				class="tile-upgrades"
				aria-label={level === 4 ? "Starbase" : `${level} outposts`}
				data-testid="tile-upgrades-{space.index}"
			>
				{level === 4 ? "★" : "◆".repeat(level)}
			</span>
		{/if}
		{#if owned}
			<span class="tile-owner-dot" aria-hidden="true"></span>
		{/if}
		<span class="tile-slots" aria-hidden="true"><i></i><i></i><i></i><i></i></span>
	{/snippet}
	<div class="tile-inner">{@render content()}</div>
</div>