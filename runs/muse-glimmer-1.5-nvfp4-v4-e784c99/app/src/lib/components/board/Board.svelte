<script lang="ts">
	import { BOARD } from "$lib/engine/board";
import { ownsColorPair } from "$lib/engine/economy";
	import type { GameStore } from "$lib/stores/game.svelte";
	import type { Player } from "$lib/engine/types";
	import CommandDeck from "$lib/components/hud/CommandDeck.svelte";
	import TurnHandoff from "$lib/components/hud/TurnHandoff.svelte";
	import Starfield from "./Starfield.svelte";
	import Tile from "./Tile.svelte";

	let { store }: { store: GameStore } = $props();

	const game = $derived(store.game);

	function shipsAt(index: number): Player[] {
		if (!game) return [];
		return game.players
			.filter((p) => store.displayPositions[p.id] === index)
			.sort((a, b) => a.index - b.index);
	}

	function ownershipFor(index: number) {
		return game?.ownership[index];
	}
	function ownerColorFor(index: number): string | null {
		const owner = ownershipFor(index);
		return owner ? (game?.players.find((p) => p.id === owner.ownerId)?.color ?? null) : null;
	}
	function hasPairFor(index: number): boolean {
		const owner = ownershipFor(index);
		if (!game || !owner) return false;
		return ownsColorPair(game, owner.ownerId, index);
	}
	function tileProps(index: number) {
		const o = ownershipFor(index);
		return {
			ownerId: o?.ownerId ?? null,
			ownerColor: ownerColorFor(index),
			upgradeLevel: o?.upgradeLevel ?? 0,
			mortgaged: o?.mortgaged ?? false,
			hasPair: hasPairFor(index),
		};
	}
	function effectFor(index: number): "warp" | "capture" | "earth" | null {
		if (store.warpEffect && store.warpEffect.from === index) return "warp";
		if (store.captureEffect && shipsAt(index).some((p) => p.id === store.captureEffect)) {
			return "capture";
		}
		if (index === 0 && store.earthEffect && store.enhancedVisuals) return "earth";
		return null;
	}

	const bottom = $derived(BOARD.slice(0, 8));
	const left = $derived(BOARD.slice(8, 15));
	const top = $derived(BOARD.slice(15, 22));
	const right = $derived(BOARD.slice(22, 28));
</script>

<div class="board-root" class:is-enhanced={store.enhancedVisuals} data-animating={String(store.animating)} data-graphics-mode={store.enhancedVisuals ? 'enhanced' : 'classic'}>
	{#if store.enhancedVisuals}<Starfield />{/if}
	{#if store.warpEffect && store.enhancedVisuals}
		<svg class="warp-streak" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
			<line class:reverse={store.warpEffect.from === 21} x1="12" y1="88" x2="88" y2="12" />
		</svg>
	{/if}
	<div class="board-grid" aria-label="Orbital ring board">
		<div class="strip strip-top" aria-label="Top sectors">
			{#each top as space (space.index)}
				<Tile {space} ships={shipsAt(space.index)} {game} flyingPlayerId={store.flyingPlayerId} arrivingPlayerId={store.arrivingPlayerId} enhanced={store.enhancedVisuals} effect={effectFor(space.index)} {...tileProps(space.index)} />
			{/each}
		</div>
		<div class="strip strip-left" aria-label="Left sectors">
			{#each left as space (space.index)}
				<Tile {space} ships={shipsAt(space.index)} {game} flyingPlayerId={store.flyingPlayerId} arrivingPlayerId={store.arrivingPlayerId} enhanced={store.enhancedVisuals} effect={effectFor(space.index)} side {...tileProps(space.index)} />
			{/each}
		</div>
		<div class="center-cell">
			<TurnHandoff {store} />
			<CommandDeck {store} />
		</div>
		<div class="strip strip-right" aria-label="Right sectors">
			{#each right as space (space.index)}
				<Tile {space} ships={shipsAt(space.index)} {game} flyingPlayerId={store.flyingPlayerId} arrivingPlayerId={store.arrivingPlayerId} enhanced={store.enhancedVisuals} effect={effectFor(space.index)} side {...tileProps(space.index)} />
			{/each}
		</div>
		<div class="strip strip-bottom" aria-label="Bottom sectors">
			{#each bottom as space (space.index)}
				<Tile {space} ships={shipsAt(space.index)} {game} flyingPlayerId={store.flyingPlayerId} arrivingPlayerId={store.arrivingPlayerId} enhanced={store.enhancedVisuals} effect={effectFor(space.index)} {...tileProps(space.index)} />
			{/each}
		</div>
	</div>
</div>

<style>
	.board-root {
		position: relative;
		height: 100dvh;
		overflow: hidden;
		padding: 6px;
		background:
			radial-gradient(ellipse 60% 40% at 50% 0%, rgba(75, 225, 255, 0.05), transparent 60%),
			var(--background);
	}
	.board-grid {
		display: grid;
		width: 100%;
		height: 100%;
		gap: 4px;
		grid-template-areas:
			"top top top"
			"left center right"
			"bottom bottom bottom";
		/* 0.75fr side rows give the center cell the height the Command Deck
		   needs for every control plus a reserved dispatch-log area at
		   1440x900 pre-roll (QA-2); side tiles are wide, not height-hungry. */
		grid-template-rows: minmax(0, 0.75fr) minmax(0, 1.9fr) minmax(0, 0.75fr);
		grid-template-columns: minmax(0, 1.2fr) minmax(0, 1fr) minmax(0, 1.2fr);
	}
	.strip {
		display: flex;
		gap: 4px;
		min-width: 0;
		min-height: 0;
	}
	.strip :global(.tile) {
		flex: 1 1 0;
	}
	.strip-top {
		grid-area: top;
	}
	.strip-left {
		grid-area: left;
		flex-direction: column;
	}
	.strip-right {
		grid-area: right;
		flex-direction: column;
	}
	.strip-bottom {
		grid-area: bottom;
		flex-direction: row-reverse;
	}
	.board-grid { position: relative; z-index: 1; }
	/* Enhanced: leave a real frame of starfield around the opaque grid and
	   give it a glowing edge, so the canvas backdrop is actually visible
	   (the grid otherwise fills 100% and only 4px gaps could show it). */
	.is-enhanced.board-root { padding: clamp(16px, 3.2vmin, 36px); }
	.is-enhanced .board-grid {
		perspective: 1400px;
		outline: 1px solid rgba(75, 225, 255, 0.28);
		box-shadow: 0 0 28px rgba(75, 225, 255, 0.14), 0 0 64px rgba(143, 123, 255, 0.12);
	}
	.is-enhanced .center-cell {
		background: color-mix(in srgb, var(--card) 86%, transparent);
	}
	.warp-streak {
		position: absolute; inset: 0; z-index: 30; width: 100%; height: 100%; pointer-events: none;
	}
	.warp-streak line {
		stroke: url(#warpGrad); stroke-width: 1.4; stroke-linecap: round; opacity: 0; vector-effect: non-scaling-stroke;
		stroke: var(--signal-violet); filter: drop-shadow(0 0 6px rgba(75,225,255,.9));
		animation: warp-streak 750ms ease-out;
	}
	@keyframes warp-streak { 0% { opacity: 0; } 25% { opacity: 1; } 100% { opacity: 0; } }
	.center-cell {
		position: relative;
		grid-area: center;
		display: flex;
		flex-direction: column;
		gap: 4px;
		min-width: 0;
		min-height: 0;
		border: 1px solid var(--border);
		background: var(--card);
		padding: 4px;
	}
	@media (max-width: 639px) {
		/* Phone reflow: single column — ring rows in clockwise order, deck
		   docked below. The deck's fixed-height controls exceed any share of
		   a 100dvh viewport, so the page itself scrolls (QA-1) instead of
		   clipping NEW GAME / the dispatch log inside a fixed-height root. */
		.board-root {
			height: auto;
			min-height: 100dvh;
			overflow: visible;
			padding: 4px;
		}
		.is-enhanced.board-root {
			padding: 12px;
		}
		.board-grid {
			display: flex;
			flex-direction: column;
			gap: 3px;
			height: auto;
			min-height: 0;
		}
		.strip {
			flex: 0 1 auto;
			min-height: 0;
			overflow: hidden;
			flex-wrap: wrap;
			gap: 3px;
		}
		.strip :global(.tile) {
			flex: 1 1 calc(25% - 2.25px);
			max-height: 54px;
		}
		.strip-top {
			order: 3;
		}
		.strip-left {
			order: 2;
			flex-direction: row;
		}
		.strip-right {
			order: 4;
			flex-direction: row;
		}
		.strip-bottom {
			order: 1;
			flex-direction: row;
		}
		.center-cell {
			order: 5;
			/* Natural height: the deck lays out at its content height and
			   the page scroll reaches NEW GAME / the dispatch log. */
			flex: 0 1 auto;
			min-height: 0;
			overflow: visible;
			padding: 3px;
		}
	}
</style>
