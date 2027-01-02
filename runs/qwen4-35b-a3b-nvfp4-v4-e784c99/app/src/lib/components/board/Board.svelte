<script lang="ts">
	import { gameStore } from '$lib/stores/game.svelte';
	import { graphics } from '$lib/stores/graphics.svelte';
	import { BOARD } from '$lib/engine/board';
	import { computeRent, holdsPair } from '$lib/engine/economy';
	import { computeMetrics } from './geometry';
	import Tile from './Tile.svelte';
	import ShipToken from './ShipToken.svelte';
	import SpaceBackdrop from './SpaceBackdrop.svelte';
	import CommandDeck from '../hud/CommandDeck.svelte';
	import ActionDialog from '../hud/ActionDialog.svelte';
	import AuctionDialog from '../hud/AuctionDialog.svelte';
	import CardDialog from '../hud/CardDialog.svelte';
	import TakeoverDialog from '../hud/TakeoverDialog.svelte';
	import HandoffBanner from '../hud/HandoffBanner.svelte';
	import SectorDossier from '../hud/SectorDossier.svelte';
	import LiquidationDialog from '../hud/LiquidationDialog.svelte';
	import VictoryDialog from '../hud/VictoryDialog.svelte';

	let ringEl = $state<HTMLDivElement | null>(null);
	let size = $state({ w: 0, h: 0 });
	let portrait = $state(false);
	let shipXY = $state<Record<number, { x: number; y: number }>>({});

	const game = $derived(gameStore.game);
	const players = $derived(game?.players ?? []);
	const activeIndex = $derived(game?.currentPlayerIndex ?? -1);
	const graphicsMode = $derived(graphics.mode);
	const enhanced = $derived(graphicsMode === 'enhanced');
	const metrics = $derived(computeMetrics(size.w || 1, size.h || 1));
	const mode = $derived<'ring' | 'stack'>(portrait ? 'stack' : 'ring');

	const voidInsetX = $derived(2 * (metrics.cellW + metrics.gap));
	const voidInsetY = $derived(2 * (metrics.cellH + metrics.gap));

	// Track the ring's rendered size (adaptive cell geometry).
	$effect(() => {
		const el = ringEl;
		if (!el) return;
		const observer = new ResizeObserver((entries) => {
			const rect = entries[0]?.contentRect;
			if (rect && rect.width > 0 && rect.height > 0) {
				size = { w: rect.width, h: rect.height };
			}
		});
		observer.observe(el);
		return () => observer.disconnect();
	});

	// Portrait viewports stack the board with a docked Command Deck.
	$effect(() => {
		const mq = window.matchMedia('(orientation: portrait)');
		portrait = mq.matches;
		const onChange = (event: MediaQueryListEvent) => {
			portrait = event.matches;
		};
		mq.addEventListener('change', onChange);
		return () => mq.removeEventListener('change', onChange);
	});

	// Anchor each ship over its 2×2 docking-bay cell (measured, layout-proof).
	$effect(() => {
		const el = ringEl;
		if (!el || size.w <= 0) return;
		const display = gameStore.displayPos;
		const shipSize = metrics.shipSize;
		const ringRect = el.getBoundingClientRect();
		const next: Record<number, { x: number; y: number }> = {};
		for (const player of players) {
			const pos = display[player.id] ?? player.pos;
			const tile = el.querySelector(`[data-tile="${pos}"]`);
			const dock = tile?.querySelector(`[data-dock="${player.id % 4}"]`);
			let cx = ringRect.width / 2;
			let cy = ringRect.height / 2;
			if (dock) {
				const rect = dock.getBoundingClientRect();
				cx = rect.left - ringRect.left + rect.width / 2;
				cy = rect.top - ringRect.top + rect.height / 2;
			}
			next[player.id] = { x: cx - shipSize / 2, y: cy - shipSize / 2 };
		}
		shipXY = next;
	});

	function tileFx(index: number): string {
		const warp = gameStore.warpPair;
		if (warp) {
			if (warp.from === index) return 'warp-from';
			if (warp.to === index) return 'warp-to';
		}
		if (gameStore.captureAt === index) return 'capture';
		return 'none';
	}

	function flybyTile(index: number): boolean {
		return index === 0 && gameStore.flybyActive;
	}

	// M2 economy chrome per tile (pure reads of the settled engine state).
	function tileHolding(index: number) {
		return game?.ownership[index] ?? null;
	}

	function tileOwnerLivery(index: number): string | null {
		const holding = tileHolding(index);
		if (!holding || !game) return null;
		return game.players.find((p) => p.id === holding.ownerId)?.livery ?? null;
	}

	function tileRent(index: number): number | null {
		if (!game || !tileHolding(index)) return null;
		return computeRent(game, index);
	}

	function tileBonus(index: number): boolean {
		return Boolean(game && tileHolding(index) && holdsPair(game, index));
	}

	function tileBuildFx(index: number): 'outpost' | 'starbase' | null {
		const fx = gameStore.buildFx;
		return fx !== null && fx.tile === index ? fx.tier : null;
	}
</script>

<main class="board-screen" data-mode={mode} data-graphics={graphicsMode}>
	<div class="ring-wrap">
		{#if enhanced}
			<!-- M5: parallax starfield + nebula backdrop (unmount = full teardown). -->
			<SpaceBackdrop w={size.w} h={size.h} />
		{/if}
		<!-- QA-4: the board center is a live void — faint reticle rings + star
		     field instead of a flat black dead zone (tiles paint over it). -->
		<div class="void-decor" aria-hidden="true"></div>
		<div class="stage">
			<div class="board-ring" bind:this={ringEl} style="--board-gap: {metrics.gap}px; --ship-size: {metrics.shipSize}px;">
				{#each BOARD as space (space.index)}
					<Tile
						{space}
						vertical={metrics.vertical}
						base={metrics.base}
						cellW={metrics.cellW}
						cellH={metrics.cellH}
						fx={tileFx(space.index)}
						flyby={flybyTile(space.index)}
						holding={tileHolding(space.index)}
						ownerLivery={tileOwnerLivery(space.index)}
						rent={tileRent(space.index)}
						bonus={tileBonus(space.index)}
						buildFx={tileBuildFx(space.index)}
						inspected={gameStore.inspectedTile === space.index}
						oninspect={() => gameStore.openDossier(space.index)}
					/>
				{/each}
				<div class="ship-layer" aria-hidden="true">
					{#each players as player (player.id)}
						<ShipToken
							{player}
							pos={gameStore.displayPos[player.id] ?? player.pos}
							size={metrics.shipSize}
							x={shipXY[player.id]?.x ?? 0}
							y={shipXY[player.id]?.y ?? 0}
							hopMs={gameStore.hopMs}
							hopTick={gameStore.hopTick}
							flying={gameStore.flyingId === player.id}
							active={player.id === activeIndex}
							enhanced={enhanced}
							warping={gameStore.fx === 'warp' && gameStore.flyingId === player.id}
							captured={gameStore.fx === 'capture' && (gameStore.displayPos[player.id] ?? player.pos) === 14}
						/>
					{/each}
				</div>
			</div>
			{#if mode === 'ring'}
				<div
					class="deck-void"
					style="top: {voidInsetY}px; bottom: {voidInsetY}px; left: {voidInsetX}px; right: {voidInsetX}px;"
				>
					<CommandDeck mode="ring" />
				</div>
			{/if}
		</div>
	</div>
	{#if mode === 'stack'}
		<div class="deck-dock">
			<CommandDeck mode="stack" />
		</div>
	{/if}
	<ActionDialog />
	<AuctionDialog />
	<CardDialog />
	<TakeoverDialog />
	<LiquidationDialog />
	<VictoryDialog />
	<SectorDossier />
	<HandoffBanner />
</main>

<style>
	.board-screen {
		height: 100dvh;
		width: 100%;
		display: flex;
		flex-direction: column;
		gap: 6px;
		padding: 6px;
		overflow: hidden;
	}

	.ring-wrap {
		position: relative;
		flex: 1 1 auto;
		min-height: 0;
	}

	/* M5: the stage carries the enhanced flight-deck tilt; it shares the
	   ring-wrap box so board-ring/deck-void geometry is unchanged. */
	.stage {
		position: absolute;
		inset: 0;
	}

	/* M5 Enhanced Visuals: gentle desktop stage depth + tactile tile lift.
	   Flattened below 900px / portrait so phone type stays razor-sharp
	   (DESIGN-BRIEF §8); hit-testing stays transform-accurate. */
	@media (min-width: 900px) and (orientation: landscape) {
		.board-screen[data-graphics='enhanced'] .stage {
			/* scale compensates the perspective widening so the ring corners
			   never poke past the viewport edges (probe: offscreen=0). */
			transform: perspective(1600px) rotateX(2.4deg) scale(0.994);
			transform-style: preserve-3d;
		}

		.board-screen[data-graphics='enhanced'] .board-ring {
			transform-style: preserve-3d;
		}

		.board-screen[data-graphics='enhanced'] :global(.tile) {
			transition:
				transform 150ms cubic-bezier(0.32, 0.72, 0.35, 1),
				box-shadow 150ms ease;
		}

		.board-screen[data-graphics='enhanced'] :global(.tile:hover),
		.board-screen[data-graphics='enhanced'] :global(.tile:focus-visible) {
			transform: translateZ(9px) scale(1.015);
			box-shadow:
				0 0 0 1px rgba(75, 225, 255, 0.35),
				0 12px 24px rgba(0, 0, 0, 0.5),
				inset 0 1px 0 rgba(233, 238, 251, 0.1);
			z-index: 6;
		}
	}

	/* QA-4 void dressing: concentric reticle rings + sparse star points behind
	   the perimeter; only the center void shows through. */
	.void-decor {
		position: absolute;
		inset: 0;
		z-index: 0;
		pointer-events: none;
		background:
			radial-gradient(1.2px 1.2px at 18% 26%, rgba(233, 238, 251, 0.5), transparent 100%),
			radial-gradient(1px 1px at 74% 18%, rgba(75, 225, 255, 0.4), transparent 100%),
			radial-gradient(1.4px 1.4px at 62% 72%, rgba(233, 238, 251, 0.35), transparent 100%),
			radial-gradient(1px 1px at 32% 64%, rgba(143, 123, 255, 0.4), transparent 100%),
			r repeating-radial-gradient(
				circle at 50% 50%,
				transparent 0 46px,
				rgba(75, 225, 255, 0.05) 46px 47px
			),
			r repeating-conic-gradient(
				from 0deg at 50% 50%,
				transparent 0deg 11deg,
				rgba(75, 225, 255, 0.035) 11deg 11.6deg,
				transparent 11.6deg 45deg
			);
		opacity: 0.9;
	}

	.board-screen[data-mode='stack'] .ring-wrap {
		flex: 0 0 auto;
		height: 63dvh;
	}

	/* Phones: shave side padding so perimeter cells keep legible type. */
	@media (max-width: 559px) {
		.board-screen {
			padding: 6px 4px;
		}
	}

	/* Tablets get a taller stacked board; phones dock a compact deck. */
	@media (min-width: 560px) {
		.board-screen[data-mode='stack'] .ring-wrap {
			height: 64dvh;
		}
	}

	.board-ring {
		position: relative;
		display: grid;
		grid-template-columns: repeat(8, 1fr);
		grid-template-rows: repeat(8, 1fr);
		gap: var(--board-gap);
		width: 100%;
		height: 100%;
	}

	.ship-layer {
		position: absolute;
		inset: 0;
		pointer-events: none;
		z-index: 20;
		/* Contain the ambient ship glow inside the ring bounds. */
		overflow: hidden;
	}

	/* Ring mode: Command Deck reserved inside the board's center void. */
	.deck-void {
		position: absolute;
		display: flex;
		align-items: center;
		justify-content: center;
		z-index: 30;
		pointer-events: none;
	}

	.deck-void > :global(*) {
		pointer-events: auto;
		width: min(640px, 100%);
		max-height: 100%;
		overflow-y: auto;
	}

	/* Stack mode: compact board with the deck docked below. QA-9: the dock
	   scrolls internally so the deck never spills past the viewport. */
	.deck-dock {
		flex: 1 1 auto;
		min-height: 0;
		display: flex;
		align-items: flex-start;
		overflow: hidden;
	}

	.deck-dock > :global(*) {
		width: 100%;
		max-height: 100%;
		overflow-y: auto;
	}
</style>
