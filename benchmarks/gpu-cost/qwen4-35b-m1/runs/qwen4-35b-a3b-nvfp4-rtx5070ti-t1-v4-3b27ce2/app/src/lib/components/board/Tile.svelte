<script lang="ts">
	import type { Player, Space } from '$lib/engine/types';
	import ShipToken from './ShipToken.svelte';
	import TileEmblem from './TileEmblem.svelte';
	import type { TileFx } from '$lib/stores/game.svelte';

	let {
		space,
		row,
		col,
		docked,
		compact,
		activeId,
		fx
	}: {
		space: Space;
		row: number;
		col: number;
		docked: readonly Player[];
		compact: boolean;
		activeId: string | null;
		fx: TileFx | null;
	} = $props();

	const indexLabel = $derived(String(space.index).padStart(2, '0'));

	const ribbonColor = $derived.by(() => {
		switch (space.kind) {
			case 'earth':
				return 'var(--corner-earth)';
			case 'wormhole':
				return 'var(--corner-wormhole)';
			case 'blackhole':
				return 'var(--corner-blackhole)';
			case 'galaxy':
				return 'var(--space-galaxy)';
			case 'card':
				return space.deck === 'cosmic-anomaly' ? 'var(--space-anomaly)' : 'var(--space-subspace)';
			case 'property':
				return `var(--sector-${space.sector})`;
		}
	});

	// Compact (mobile) tiles are ~59px wide: readouts must fit one 8px mono
	// line (≤ ~9 chars) or they clip. Rent tiers are M2 data and unowned in
	// M1, so the compact galaxy readout drops the "· RENT ×N" tail.
	const readout = $derived.by(() => {
		switch (space.kind) {
			case 'earth':
				return compact ? '+200 CR' : '+200 CR FLYBY';
			case 'wormhole':
				return space.index === 7 ? 'WARP → 21' : 'WARP → 07';
			case 'blackhole':
				return compact ? 'HORIZON' : 'EVENT HORIZON';
			case 'galaxy':
				return compact ? `${space.price} CR` : `${space.price} CR · RENT ×N`;
			case 'card':
				if (space.deck === 'cosmic-anomaly') return compact ? 'ANOMALY' : 'ANOMALY DECK';
				return compact ? 'SUBSPACE' : 'SUBSPACE DECK';
			case 'property':
				return `${space.price} CR`;
		}
	});

	const fxClass = $derived.by(() => {
		if (!fx) return '';
		return fx.kind === 'capture' ? 'capture-spiral' : 'arrival-pulse';
	});
	const fxColor = $derived.by(() => {
		if (!fx) return 'var(--signal-ion)';
		if (fx.kind === 'capture') return 'var(--signal-crimson)';
		if (fx.kind === 'warp-out' || fx.kind === 'warp-in') return 'var(--signal-violet)';
		return 'var(--signal-ion)';
	});

	const slots: readonly number[] = [0, 1, 2, 3];
</script>

<article
	data-space={space.index}
	data-testid="tile-{space.index}"
	data-kind={space.kind}
	class="tile flight-deck-panel {compact ? 'tile-compact' : ''}"
	style="grid-row: {row + 1} / span 1; grid-column: {col + 1} / span 1; --ribbon: {ribbonColor}"
	aria-label={`Sector ${indexLabel} ${space.name}`}
>
	<header class="tile-ribbon">
		<span class="tile-index">{indexLabel}</span>
		<span class="tile-emblem-box tile-emblem-ribbon-box">
			<TileEmblem {space} />
		</span>
	</header>

	<div class="tile-body">
		<h3 class="tile-name">{space.name}</h3>
		<p class="tile-readout">{readout}</p>
	</div>

	{#if fx}
		{#key fx.key}
			<div class="tile-fx {fxClass}" style="--fx: {fxColor}" aria-hidden="true"></div>
		{/key}
	{/if}

	<div
		class="tile-dock"
		role="group"
		data-testid="dock-{space.index}"
		aria-label="Ship docking bays"
	>
		{#each slots as slot (slot)}
			{@const player = docked[slot]}
			<div class="dock-slot">
				{#if player}
					<div
						data-player-id={player.id}
						data-pos={space.index}
						data-docked="true"
						class="dock-token {player.id === activeId ? 'dock-token-active' : ''} {player.inBlackHole
							? 'dock-token-trapped'
							: ''}"
						style="--livery: {player.livery}"
					>
						<div class="dock-ship-box">
							<ShipToken hull={player.hull} color={player.livery} />
						</div>
					</div>
				{/if}
			</div>
		{/each}
	</div>
</article>

<style>
	.tile {
		position: relative;
		display: flex;
		flex-direction: column;
		overflow: hidden;
		border-radius: 5px;
		margin: 1.5px;
		min-width: 0;
		min-height: 0;
	}
	.tile-ribbon {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 2px;
		background: var(--ribbon);
		color: #060a13;
		padding: 0 3px;
		flex: 0 0 auto;
		min-height: 13px;
	}
	.tile-compact .tile-ribbon {
		min-height: 11px;
	}
	.tile-index {
		font-family: var(--font-mono);
		font-weight: 700;
		font-size: 9px;
		letter-spacing: 0.08em;
		font-variant-numeric: tabular-nums;
	}
	.tile-compact .tile-index {
		font-size: 7.5px;
	}
	.tile-emblem-box {
		display: block;
		flex: 0 0 auto;
	}
	.tile-emblem-box :global(svg) {
		display: block;
		width: 100%;
		height: 100%;
	}
	.tile-emblem-ribbon-box {
		width: 11px;
		height: 11px;
		color: #060a13;
		opacity: 0.85;
	}
	.tile-body {
		flex: 1 1 auto;
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 1px;
		padding: 2px 3px;
		min-height: 0;
		text-align: center;
	}
	.tile-compact .tile-body {
		padding: 1px 2px;
	}
	.tile-name {
		font-family: var(--font-display);
		font-weight: 600;
		text-transform: uppercase;
		letter-spacing: 0.04em;
		line-height: 1.05;
		color: var(--foreground);
		font-size: 11px;
		min-height: 23px;
		overflow: hidden;
		display: -webkit-box;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		-webkit-box-orient: vertical;
	}
	/* Compact: 7.5px keeps the longest word (TRANSMISSION ≈ 46.8px) inside the
	   55px content box with word-boundary wrapping only — no orphan letters. */
	.tile-compact .tile-name {
		font-size: 7.5px;
		letter-spacing: 0.02em;
		min-height: 16px;
	}
	.tile-readout {
		font-family: var(--font-mono);
		font-size: 8.5px;
		letter-spacing: 0.06em;
		line-height: 1.2;
		color: var(--muted-foreground);
		font-variant-numeric: tabular-nums;
		white-space: nowrap;
		/* Constrain the nowrap box to the tile: without this the fit-content
		   <p> overflows the centered column and both edges clip. */
		max-width: 100%;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.tile-compact .tile-readout {
		font-size: 8px;
	}
	.tile-dock {
		flex: 0 0 45px;
		min-height: 0;
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		grid-template-rows: repeat(2, minmax(0, 1fr));
		gap: 1px;
		padding: 2px;
		border-top: 1px solid var(--border);
		background: rgba(6, 10, 19, 0.55);
	}
	.tile-compact .tile-dock {
		flex: 0 0 34px;
	}
	.dock-slot {
		display: flex;
		align-items: center;
		justify-content: center;
		min-width: 0;
		min-height: 0;
	}
	.dock-token {
		width: 100%;
		height: 100%;
		display: flex;
		align-items: center;
		justify-content: center;
		border-radius: 3px;
	}
	.dock-token-active {
		box-shadow:
			0 0 0 1px var(--signal-ion),
			0 0 8px rgba(75, 225, 255, 0.45);
	}
	.dock-token-trapped {
		transform: rotate(-10deg) scale(0.88);
		opacity: 0.85;
	}
	.dock-ship-box {
		width: 86%;
		height: 86%;
	}
	.dock-ship-box :global(svg) {
		width: 100%;
		height: 100%;
	}
	.tile-fx {
		position: absolute;
		inset: 0;
		border-radius: 5px;
		pointer-events: none;
		border: 1px solid var(--fx);
	}
</style>