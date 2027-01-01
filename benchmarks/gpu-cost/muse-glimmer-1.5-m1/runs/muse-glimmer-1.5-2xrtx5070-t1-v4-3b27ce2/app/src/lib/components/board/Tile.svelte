<script lang="ts">
	import type { Player, Space } from "$lib/engine/types";
	import ShipToken from "./ShipToken.svelte";

	let {
		space,
		playersHere,
		displayPositions,
		currentPlayerIndex,
		cellStyle = "",
		flying = false,
	}: {
		space: Space;
		playersHere: Player[];
		displayPositions: number[];
		currentPlayerIndex: number;
		cellStyle?: string;
		flying?: boolean;
	} = $props();

	const accent = $derived.by(() => {
		switch (space.kind) {
			case "earth":
				return "var(--corner-earth)";
			case "wormhole":
				return "var(--corner-wormhole)";
			case "blackhole":
				return "var(--corner-blackhole)";
			case "galaxy":
				return "var(--space-galaxy)";
			case "anomaly":
				return "var(--space-anomaly)";
			case "subspace":
				return "var(--space-subspace)";
			case "property":
			case "moon":
				return `var(--sector-${space.group})`;
		}
	});

	const readout = $derived.by(() => {
		switch (space.kind) {
			case "earth":
				return "+200 CR";
			case "wormhole":
				return `WARP → ${space.warpTo ?? ""}`;
			case "blackhole":
				return "EVENT HORIZON";
			case "anomaly":
			case "subspace":
				return "DRAW CARD";
			case "galaxy":
			case "property":
			case "moon":
				return `${space.price} CR`;
		}
	});
</script>

<div
	class="tile"
	role="group"
	data-space-index={space.index}
	style="--accent: {accent}; {cellStyle}"
	aria-label="Sector {space.index}: {space.name}"
>
	<div class="ribbon">
		<span class="index">{String(space.index).padStart(2, "0")}</span>
		<span class="emblem" aria-hidden="true">
			{#if space.kind === "earth"}
				<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="5" fill="none" stroke="currentColor" stroke-width="2" /><ellipse cx="12" cy="12" rx="10" ry="3.5" fill="none" stroke="currentColor" stroke-width="1.5" /></svg>
			{:else if space.kind === "wormhole"}
				<svg viewBox="0 0 24 24"><ellipse cx="12" cy="12" rx="9" ry="4" fill="none" stroke="currentColor" stroke-width="1.8" /><circle cx="12" cy="12" r="3" fill="currentColor" /></svg>
			{:else if space.kind === "blackhole"}
				<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="4.5" fill="currentColor" /><ellipse cx="12" cy="12" rx="10" ry="3.2" fill="none" stroke="currentColor" stroke-width="1.8" transform="rotate(-20 12 12)" /></svg>
			{:else if space.kind === "galaxy"}
				<svg viewBox="0 0 24 24"><path d="M12 3 a9 9 0 1 1 -6.4 15.5 A6.5 6.5 0 1 0 12 3Z" fill="none" stroke="currentColor" stroke-width="1.8" /><circle cx="12" cy="12" r="2" fill="currentColor" /></svg>
			{:else if space.kind === "anomaly"}
				<svg viewBox="0 0 24 24"><path d="M12 2 L20 12 L12 22 L4 12 Z" fill="none" stroke="currentColor" stroke-width="1.8" /><path d="M12 7 L12 17 M8 10 L16 14" stroke="currentColor" stroke-width="1.5" /></svg>
			{:else if space.kind === "subspace"}
				<svg viewBox="0 0 24 24"><path d="M5 16 A9 9 0 0 1 19 16" fill="none" stroke="currentColor" stroke-width="1.8" /><path d="M12 16 L12 21 M8 21 L16 21" stroke="currentColor" stroke-width="1.8" /><circle cx="12" cy="16" r="2" fill="currentColor" /></svg>
			{:else if space.kind === "moon"}
				<svg viewBox="0 0 24 24"><path d="M15 3 A10 10 0 1 0 15 21 A8 8 0 0 1 15 3Z" fill="none" stroke="currentColor" stroke-width="1.8" /></svg>
			{:else}
				<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="6" fill="none" stroke="currentColor" stroke-width="1.8" /><ellipse cx="12" cy="12" rx="10" ry="3" fill="none" stroke="currentColor" stroke-width="1.2" /></svg>
			{/if}
		</span>
	</div>
	<div class="name">{space.name}</div>
	<div class="readout">{readout}</div>
	<div class="dock">
		{#each [0, 1, 2, 3] as slot (slot)}
			<div class="slot" style="grid-column: {(slot % 2) + 1}; grid-row: {Math.floor(slot / 2) + 1}">
				{#each playersHere as player (player.id)}
					{#if player.id === slot && displayPositions[player.id] === space.index}
						<ShipToken
							hull={player.hull}
							livery={player.livery}
							active={player.id === currentPlayerIndex}
							trapped={player.inBlackHole}
							playerIndex={player.id}
							position={space.index}
							{flying}
						/>
					{/if}
				{/each}
			</div>
		{/each}
	</div>
</div>

<style>
	.tile {
		display: flex;
		flex-direction: column;
		min-width: 0;
		min-height: 0;
		overflow: hidden;
		background: var(--surface-elevated);
		border: 1px solid var(--border);
		box-shadow: inset 0 1px 0 rgba(233, 238, 251, 0.08);
	}
	.ribbon {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.25rem;
		padding: 0.15rem 0.35rem;
		background: var(--accent);
		color: #060a13;
		flex-shrink: 0;
	}
	.index {
		font-family: var(--font-mono);
		font-size: clamp(0.5rem, 1.1vw, 0.7rem);
		font-weight: 700;
		letter-spacing: 0.08em;
		font-variant-numeric: tabular-nums;
	}
	.emblem {
		display: flex;
		color: inherit;
	}
	.emblem svg {
		width: clamp(0.7rem, 1.6vw, 1rem);
		height: clamp(0.7rem, 1.6vw, 1rem);
	}
	.name {
		padding: 0.2rem 0.35rem 0;
		font-size: clamp(0.55rem, 1.3vw, 0.85rem);
		font-weight: 600;
		line-height: 1.15;
		overflow-wrap: break-word;
	}
	.readout {
		padding: 0.1rem 0.35rem 0.15rem;
		font-family: var(--font-mono);
		font-size: clamp(0.5rem, 1.1vw, 0.7rem);
		letter-spacing: 0.06em;
		color: var(--muted-foreground);
		font-variant-numeric: tabular-nums;
	}
	.dock {
		perspective: 300px;
		display: grid;
		grid-template-columns: 1fr 1fr;
		grid-template-rows: 1fr 1fr;
		flex: 1;
		min-height: 0;
		margin: 0.15rem;
		border: 1px dashed var(--border);
	}
	.slot {
		transform-style: preserve-3d;
		display: flex;
		align-items: center;
		justify-content: center;
		min-width: 0;
		min-height: 0;
		padding: 1px;
	}
</style>
