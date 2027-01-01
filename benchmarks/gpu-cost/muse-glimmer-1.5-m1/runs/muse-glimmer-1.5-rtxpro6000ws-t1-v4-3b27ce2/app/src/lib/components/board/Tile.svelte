<script lang="ts">
	import type { Player, Space } from "$lib/engine/types";
	import ShipToken from "./ShipToken.svelte";

	let {
		space,
		row,
		col,
		tokens,
		activePlayerId,
	}: {
		space: Space;
		row: number;
		col: number;
		/** Players displayed on this tile, in dock order (stable slot by player id). */
		tokens: Player[];
		activePlayerId: number;
	} = $props();

	const SECTOR_COLORS: Record<string, string> = {
		"inner-rock": "var(--sector-inner-rock)",
		"red-frontier": "var(--sector-red-frontier)",
		"asteroid-belt": "var(--sector-asteroid-belt)",
		"jovian-system": "var(--sector-jovian-system)",
		"ringed-sector": "var(--sector-ringed-sector)",
		"ice-giants": "var(--sector-ice-giants)",
		"kuiper-edge": "var(--sector-kuiper-edge)",
		"home-orbit": "var(--sector-home-orbit)",
	};

	function ribbonColor(s: Space): string {
		switch (s.kind) {
			case "property":
				return SECTOR_COLORS[s.group] ?? "var(--border-strong)";
			case "galaxy":
				return "var(--space-galaxy)";
			case "card":
				return s.deck === "anomaly" ? "var(--space-anomaly)" : "var(--space-subspace)";
			case "corner":
				switch (s.corner) {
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

	function readout(s: Space): string {
		switch (s.kind) {
			case "property":
				return `${s.price} CR`;
			case "galaxy":
				return `${s.price} CR · GALAXY`;
			case "card":
				return s.deck === "anomaly" ? "ANOMALY" : "SUBSPACE";
			case "corner":
				switch (s.corner) {
					case "earth":
						return "+200 CR";
					case "wormhole-alpha":
						return "WARP → 21";
					case "wormhole-beta":
						return "WARP → 07";
					case "black-hole":
						return "TRAP";
				}
		}
	}

	function pad(index: number): string {
		return index < 10 ? `0${index}` : `${index}`;
	}
</script>

<div
	class="tile"
	data-space-index={space.index}
	style="grid-row: {row}; grid-column: {col}; --ribbon: {ribbonColor(space)};"
>
	<div class="ribbon">
		<span class="index">{pad(space.index)}</span>
		<svg class="emblem" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
			{#if space.kind === "corner" && space.corner === "earth"}
				<circle cx="12" cy="12" r="6" fill="none" stroke="currentColor" stroke-width="2" />
				<ellipse cx="12" cy="12" rx="11" ry="4" fill="none" stroke="currentColor" stroke-width="1.4" />
			{:else if space.kind === "corner" && space.corner === "black-hole"}
				<circle cx="12" cy="12" r="4" fill="currentColor" />
				<ellipse cx="12" cy="12" rx="11" ry="4.5" fill="none" stroke="currentColor" stroke-width="1.6" transform="rotate(-18 12 12)" />
			{:else if space.kind === "corner"}
				<path d="M12 3 A9 9 0 1 0 12 21 A7 7 0 1 1 12 5" fill="none" stroke="currentColor" stroke-width="2" />
				<circle cx="12" cy="12" r="2.4" fill="currentColor" />
			{:else if space.kind === "galaxy"}
				<path d="M12 3 A9 9 0 1 0 12 21 A6 6 0 1 1 12 6" fill="none" stroke="currentColor" stroke-width="2" />
				<circle cx="12" cy="12" r="2" fill="currentColor" />
			{:else if space.kind === "card"}
				{#if space.deck === "anomaly"}
					<path d="M12 3 L21 20 L3 20 Z" fill="none" stroke="currentColor" stroke-width="2" />
					<circle cx="12" cy="15" r="2" fill="currentColor" />
				{:else}
					<path d="M5 17 A10 10 0 0 1 19 17 M8.5 14 A6 6 0 0 1 15.5 14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
					<circle cx="12" cy="18" r="1.8" fill="currentColor" />
				{/if}
			{:else}
				<circle cx="12" cy="12" r="6" fill="currentColor" opacity="0.9" />
				<ellipse cx="12" cy="12" rx="10" ry="3.2" fill="none" stroke="currentColor" stroke-width="1.2" />
			{/if}
		</svg>
	</div>
	<div class="name">{space.name}</div>
	<div class="readout">
		{#if space.kind === "galaxy"}
			{space.price} CR<span class="galaxy-tag"> · GALAXY</span>
		{:else}
			{readout(space)}
		{/if}
	</div>
	<div class="dock" role="group" aria-label="Ship dock for {space.name}">
		{#each [0, 1, 2, 3] as slot (slot)}
			{@const occupant = tokens.find((p) => p.id === slot)}
			<div class="dock-cell" data-dock-slot={slot}>
				{#if occupant}
					<div data-player-id={occupant.id} data-position={space.index}>
						<ShipToken
							hull={occupant.hull}
							color={occupant.color}
							active={occupant.id === activePlayerId}
							trapped={occupant.inBlackHole}
							size={28}
						/>
					</div>
				{/if}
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
		border-radius: 6px;
		background: linear-gradient(180deg, var(--surface-elevated), var(--card));
		box-shadow: inset 0 1px 0 rgba(233, 238, 251, 0.08), 0 2px 6px rgba(0, 0, 0, 0.5);
		padding: 2px;
	}
	.ribbon {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 4px;
		background: var(--ribbon);
		color: #060a13;
		border-radius: 4px 4px 0 0;
		padding: 1px 4px;
	}
	.index {
		font-family: var(--font-mono);
		font-size: 9px;
		font-weight: 700;
		letter-spacing: 0.1em;
		font-variant-numeric: tabular-nums;
	}
	.emblem {
		width: 14px;
		height: 14px;
		flex: none;
	}
	.name {
		font-family: var(--font-display);
		font-size: 8px;
		font-weight: 600;
		line-height: 1.15;
		text-align: center;
		padding: 2px 2px 0;
		text-wrap: balance;
		/* Long single words ("Transmission") must wrap, not clip at tile edge. */
		overflow-wrap: anywhere;
	}
	/* Price/readout is part of the tile label at every viewport — never hidden. */
	.readout {
		display: block;
		font-family: var(--font-mono);
		font-size: 8px;
		letter-spacing: 0.08em;
		text-align: center;
		color: var(--muted-foreground);
		white-space: nowrap;
		overflow: hidden;
	}
	.dock {
		display: grid;
		grid-template-columns: 1fr 1fr;
		grid-template-rows: 1fr 1fr;
		gap: 2px;
		flex: 1;
		min-height: 0;
		margin-top: 2px;
	}
	.dock-cell {
		display: grid;
		place-items: center;
		border: 1px dashed var(--border);
		border-radius: 4px;
		min-height: 0;
		min-width: 0;
		padding: 1px;
		overflow: hidden;
	}
	@media (max-width: 479px) {
		.readout {
			font-size: 7px;
		}
		.galaxy-tag {
			display: none;
		}
	}
	@media (min-width: 480px) {
		.name {
			font-size: 9px;
		}
	}
	@media (min-width: 768px) {
		.name {
			font-size: 12px;
		}
		.readout {
			font-size: 9px;
			letter-spacing: 0.02em;
		}
		.index {
			font-size: 11px;
		}
		.emblem {
			width: 18px;
			height: 18px;
		}
	}
	@media (min-width: 1024px) {
		.readout {
			font-size: 10px;
			letter-spacing: 0.08em;
		}
	}
</style>
