<script lang="ts">
	import { Globe, Orbit, Radio, RadioTower, Satellite, Sparkles, Tornado, Zap } from "@lucide/svelte";
	import type { Player, PropertyRecord, Space } from "$lib/engine/types";
	import { game } from "$lib/stores/game.svelte";
	import { accentFor, CORNER_SUBTITLES, shipFor } from "./palette";
	import Token from "./Token.svelte";

	let {
		space,
		index,
		row,
		col,
		occupants,
		record,
		active,
		landed,
		pulseNonce,
		onInspect,
	}: {
		space: Space;
		index: number;
		row: number;
		col: number;
		occupants: Player[];
		record: PropertyRecord | null;
		active: boolean;
		landed: boolean;
		pulseNonce: number;
		onInspect?: (index: number) => void;
	} = $props();

	const accent = $derived(accentFor(space));
	const subtitle = $derived(space.kind === "corner" ? CORNER_SUBTITLES[space.corner] : null);
	const price = $derived(
		space.kind === "property" || space.kind === "galaxy" ? space.price : null,
	);

	// Ownership / upgrade view state (engine record → visuals).
	// Owner hull color comes from the owning player's ship data.
	const ownerColor = $derived(
		record
			? (game.state?.players[record.ownerId]?.ship.color ?? shipFor(record.ownerId).color)
			: null,
	);
	const isStarbase = $derived(record?.upgrades === "starbase");
	const outpostCount = $derived(record && record.upgrades !== "starbase" ? record.upgrades : 0);
	const tileStyle = $derived(
		`grid-row: ${row}; grid-column: ${col}; --accent: ${accent}${ownerColor ? `; --owner: ${ownerColor}` : ""}`,
	);

	// One 2×2 sub-grid slot per player id; null when the slot is empty.
	const slots = $derived(
		[0, 1, 2, 3].map((id) => occupants.find((p) => p.id === id) ?? null),
	);

	let pulseEl = $state<HTMLSpanElement | null>(null);
	let seenPulse = -1;

	// Tiles are survey targets: clicking (or Enter/Space) opens the Property
	// Inspector. Blocked while a decision prompt is pending so the inspector
	// never contends with an open dialog.
	const tileAria = $derived(
		`${space.name}. ${
			space.kind === "property" || space.kind === "galaxy" ? `${space.price} CR.` : ""
		}${record ? ` Owned by player ${record.ownerId + 1}.` : ""} Press Enter to inspect.`,
	);
	function inspect(): void {
		if (game.prompt === null) onInspect?.(index);
	}

	// One-shot landing pulse via Web Animations — retriggerable by nonce and
	// skipped entirely under prefers-reduced-motion.
	$effect(() => {
		if (!landed || pulseNonce === seenPulse) return;
		seenPulse = pulseNonce;
		if (!pulseEl || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
		const animation = pulseEl.animate(
			[
				{ opacity: 0.9, transform: "scale(0.55)" },
				{ opacity: 0, transform: "scale(1.12)" },
			],
			{ duration: 520, easing: "ease-out" },
		);
		animation.finished.catch(() => {});
	});
</script>

{#snippet headIcon()}
	{#if space.kind === "corner"}
		{#if space.corner === "earth"}
			<Globe class="tile-icon" aria-hidden="true" />
		{:else if space.corner === "black-hole"}
			<Tornado class="tile-icon" aria-hidden="true" />
		{:else}
			<Orbit class="tile-icon" aria-hidden="true" />
		{/if}
	{:else if space.kind === "galaxy"}
		<Sparkles class="tile-icon" aria-hidden="true" />
	{:else if space.kind === "card"}
		{#if space.deck === "anomaly"}
			<Zap class="tile-icon" aria-hidden="true" />
		{:else}
			<Radio class="tile-icon" aria-hidden="true" />
		{/if}
	{/if}
{/snippet}

<div
	class="tile tile--{space.kind}"
	class:tile--active={active}
	class:tile--owned={record !== null}
	class:tile--corner={space.kind === "corner"}
	role="button"
	tabindex={0}
	aria-haspopup="dialog"
	aria-label={tileAria}
	style={tileStyle}
	data-tile={index}
	data-name={space.name}
	data-owner={record?.ownerId}
	data-upgrades={record?.upgrades}
	onclick={inspect}
	onkeydown={(event) => {
		if (event.key === "Enter" || event.key === " ") {
			event.preventDefault();
			inspect();
		}
	}}
>
	<span class="tile-bar" aria-hidden="true"></span>
	<div class="tile-head">
		{@render headIcon()}
		<span class="tile-name">{space.name}</span>
	</div>
	{#if subtitle}
		<span class="tile-sub">{subtitle}</span>
	{/if}
	{#if price !== null}
		<span class="tile-price">{price} CR</span>
	{/if}
	{#if record}
		<div class="tile-owner" aria-label={`Owned by player ${record.ownerId + 1}` }>
			<span class="owner-badge">{record.ownerId + 1}</span>
			<span class="upgrade-row" aria-hidden="true">
				{#if isStarbase}
					<Satellite class="upgrade-icon" />
				{:else}
					{#each Array(outpostCount) as _, i (i)}
						<RadioTower class="upgrade-icon" />
					{/each}
				{/if}
			</span>
		</div>
	{/if}
	{#if landed}
		<span class="land-pulse" bind:this={pulseEl} aria-hidden="true"></span>
	{/if}
	<div class="token-grid">
		{#each slots as occupant, slot (slot)}
			<div class="token-slot">
				{#if occupant}
					<Token player={occupant} />
				{/if}
			</div>
		{/each}
	</div>
</div>