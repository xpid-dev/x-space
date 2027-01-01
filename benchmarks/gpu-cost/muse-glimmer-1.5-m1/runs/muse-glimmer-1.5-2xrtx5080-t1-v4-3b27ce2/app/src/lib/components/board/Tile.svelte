<script lang="ts">
	import type { Player, PropertySpace, SectorId, Space } from "$lib/engine/types";
	import ShipToken from "./ShipToken.svelte";

	const SECTOR_RIBBON: Record<SectorId, string> = {
		"inner-rock": "var(--sector-inner-rock)",
		"red-frontier": "var(--sector-red-frontier)",
		"asteroid-belt": "var(--sector-asteroid-belt)",
		"jovian-system": "var(--sector-jovian-system)",
		"ringed-sector": "var(--sector-ringed-sector)",
		"ice-giants": "var(--sector-ice-giants)",
		"kuiper-edge": "var(--sector-kuiper-edge)",
		"home-orbit": "var(--sector-home-orbit)",
	};

	function ribbonColor(space: Space): string {
		switch (space.kind) {
			case "property":
				return SECTOR_RIBBON[space.sector];
			case "galaxy":
				return "var(--space-galaxy)";
			case "card":
				return space.deck === "anomaly" ? "var(--space-anomaly)" : "var(--space-subspace)";
			case "corner":
				switch (space.corner) {
					case "earth":
						return "var(--corner-earth)";
					case "black-hole":
						return "var(--corner-blackhole)";
					case "wormhole-alpha":
					case "wormhole-beta":
						return "var(--corner-wormhole)";
				}
		}
	}

	function readout(space: Space): string {
		if (space.kind === "property") return `${space.price} CR`;
		if (space.kind === "galaxy") return `RENT ${space.rentTiers[0]} CR`;
		if (space.kind === "corner") {
			switch (space.corner) {
				case "earth":
					return "+200 CR";
				case "wormhole-alpha":
					return "WARP → 21";
				case "wormhole-beta":
					return "WARP → 07";
				case "black-hole":
					return "EVENT HORIZON";
			}
		}
		return space.deck === "anomaly" ? "ANOMALY DECK" : "SUBSPACE DECK";
	}

	let {
		space,
		occupants,
		activePlayerId,
		hopping = false,
	}: {
		space: Space;
		occupants: Player[];
		activePlayerId: number;
		hopping?: boolean;
	} = $props();

	const corner = $derived(space.kind === "corner");
	const isProperty = $derived(space.kind === "property");
	const prop = $derived(isProperty ? (space as PropertySpace) : null);
</script>

<div
	class="tile"
	class:corner
	style="--ribbon: {ribbonColor(space)}; grid-column: var(--gc); grid-row: var(--gr)"
	data-space-index={space.index}
	data-space-id={space.id}
>
	<div class="ribbon">
		<span class="idx">{String(space.index).padStart(2, "0")}</span>
		{#if space.kind === "corner" && space.corner === "earth"}
			<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" stroke-width="2" /><circle cx="12" cy="12" r="3" fill="currentColor" /></svg>
		{:else if space.kind === "corner" && space.corner === "black-hole"}
			<svg viewBox="0 0 24 24" aria-hidden="true"><ellipse cx="12" cy="12" rx="10" ry="4" fill="none" stroke="currentColor" stroke-width="2" transform="rotate(-20 12 12)" /><circle cx="12" cy="12" r="4" fill="currentColor" /></svg>
		{:else if space.kind === "corner"}
			<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="7" cy="12" r="5" fill="none" stroke="currentColor" stroke-width="2" /><circle cx="17" cy="12" r="5" fill="none" stroke="currentColor" stroke-width="2" /></svg>
		{:else if space.kind === "galaxy"}
			<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3a9 9 0 1 0 9 9" fill="none" stroke="currentColor" stroke-width="2" /><path d="M12 7a5 5 0 1 0 5 5" fill="none" stroke="currentColor" stroke-width="2" /></svg>
		{:else if space.kind === "card"}
			<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 4h14v16H5z" fill="none" stroke="currentColor" stroke-width="2" /><path d="M8 9h8M8 13h5" stroke="currentColor" stroke-width="2" /></svg>
		{:else}
			<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="7" fill="none" stroke="currentColor" stroke-width="2" /><circle cx="12" cy="12" r="2.4" fill="currentColor" /></svg>
		{/if}
	</div>
	<div class="name" title={space.name}>{space.name}</div>
	<div class="readout">{readout(space)}</div>
	{#if prop}
		<div class="rent" aria-hidden="true">BASE {prop.rentTiers[0]} · PAIR {prop.rentTiers[1]}</div>
	{/if}
	<div class="dock">
		{#each Array.from({ length: 4 }, (_, i) => i) as slot (slot)}
			<div class="slot">
				{#each occupants.filter((p) => p.id === slot) as player (player.id)}
					{#key player.id + "-" + player.position}
						<ShipToken hull={player.hull} color={player.color} playerId={player.id} position={player.position} active={player.id === activePlayerId} {hopping} />
					{/key}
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
		border: 1px solid var(--border);
		background: linear-gradient(180deg, var(--surface-elevated), var(--card));
		box-shadow: inset 0 1px 0 rgba(233, 238, 251, 0.08);
		padding: 2px;
	}
	/* Text blocks never shrink below their content: with overflow:hidden their
	   automatic flex minimum is 0, so without flex-shrink:0 the dock steals
	   height and names/readouts render shorter than their scrollHeight. */
	.ribbon,
	.name,
	.readout,
	.rent {
		flex: 0 0 auto;
	}
	.ribbon {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 2px;
		background: var(--ribbon);
		color: #060a13;
		padding: 1px 4px;
		font-family: var(--font-mono);
		font-size: clamp(8px, 1.1vw, 12px);
		font-weight: 700;
		letter-spacing: 0.08em;
	}
	.ribbon svg {
		width: 14px;
		height: 14px;
		flex: none;
	}
	.name {
		font-weight: 600;
		font-size: clamp(8px, 1.3vw, 15px);
		line-height: 1.15;
		padding: 2px 4px 0;
		display: -webkit-box;
		overflow-wrap: anywhere;
		line-clamp: 3;
		-webkit-line-clamp: 3;
		-webkit-box-orient: vertical;
		overflow: hidden;
	}
	.readout {
		font-family: var(--font-mono);
		font-size: clamp(7px, 1vw, 12px);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
		color: var(--signal-ion);
		padding: 0 4px;
		font-variant-numeric: tabular-nums;
	}
	.rent {
		font-family: var(--font-mono);
		font-size: clamp(7px, 0.9vw, 10px);
		color: var(--micro-foreground);
		padding: 0 4px;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.dock {
		display: grid;
		grid-template-columns: 1fr 1fr;
		grid-template-rows: 1fr 1fr;
		gap: 2px;
		margin-top: auto;
		padding: 3px;
		/* Absorbs all leftover/shortfall height so labels keep full height. */
		flex: 1 1 auto;
		min-height: 0;
	}
	.slot {
		display: flex;
		align-items: center;
		justify-content: center;
		min-width: 0;
		min-height: 0;
		border: 1px dashed color-mix(in srgb, var(--border-strong) 55%, transparent);
	}
	.tile.corner {
		background: linear-gradient(180deg, color-mix(in srgb, var(--ribbon) 22%, var(--surface-elevated)), var(--card));
		border-color: var(--ribbon);
	}
	.tile.corner .name {
		font-size: clamp(10px, 1.6vw, 18px);
	}
	@media (max-width: 640px) {
		.rent,
		.readout {
			display: none;
		}
		/* Corner readouts (+200 CR, WARP targets) fit in one short line and
		   stay visible; long property/card readouts stay hidden. */
		.tile.corner .readout {
			display: block;
			/* Wrap instead of nowrap+ellipsis: a 35px tile cannot fit
			   "EVENT HORIZON" on one line, and ellipsis reads as clipping. */
			white-space: normal;
			text-overflow: clip;
			line-height: 1.1;
		}
		.ribbon svg {
			display: none;
		}
		.name {
			font-size: 7.5px;
			line-height: 1.1;
			line-clamp: unset;
			-webkit-line-clamp: unset;
			min-height: 0;
		}
		/* Must outrank `.tile.corner .name` above, which would keep 10px+ and
		   wrap long corner names into clipped multi-line stacks. */
		.tile.corner .name {
			font-size: 7.5px;
			line-height: 1.1;
		}
		.dock {
			min-height: 12px;
			padding: 2px;
			gap: 1px;
		}
	}
</style>
