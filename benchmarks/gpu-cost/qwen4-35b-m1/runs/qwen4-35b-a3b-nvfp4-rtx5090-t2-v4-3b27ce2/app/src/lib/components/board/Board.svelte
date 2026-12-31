<script lang="ts">
	import { BOARD } from '../../engine/board';
	import type { Player } from '../../engine/types';
	import { game } from '../../stores/game.svelte';
	import CommandDeck from '../hud/CommandDeck.svelte';
	import { BOARD_METRICS, COMPACT_TILE, COMPACT_VIEWPORT_PX, FLEET, ringToGrid } from './geometry';
	import ShipToken from './ShipToken.svelte';
	import Tile from './Tile.svelte';

	const TRACKS = BOARD_METRICS.tracks;

	interface TokenPlacement {
		player: Player;
		x: number;
		y: number;
		size: number;
		moveMs: number;
		warping: boolean;
		hopSeq: number;
		trapped: boolean;
		active: boolean;
		space: number;
	}

	let boardEl = $state<HTMLDivElement | null>(null);
	let boardSize = $state<{ w: number; h: number } | null>(null);
	let grantSeq = $state(0);

	// Compact (phone) tile metrics engage below COMPACT_VIEWPORT_PX — the same
	// breakpoint as the media queries in Board/Tile CSS. Token placement reads
	// the matching ratios so ships stay inside the (reshaped) docking bay.
	let compact = $state(false);
	$effect(() => {
		const mq = window.matchMedia(`(max-width: ${COMPACT_VIEWPORT_PX}px)`);
		const update = () => {
			compact = mq.matches;
		};
		update();
		mq.addEventListener('change', update);
		return () => mq.removeEventListener('change', update);
	});

	// Earth-flyby badge retrigger (view-layer only; engine state is settled).
	// NOTE: never read `grantSeq` inside this effect — compound assignment would
	// make the effect track its own write and recurse.
	$effect(() => {
		const result = game.lastResult;
		if (result && result.events.some((e) => e.type === 'earth-grant')) {
			grantSeq = game.rollCount;
		}
	});

	// Board metrics via ResizeObserver (async frame callbacks — never inside a
	// reactive flush), so token placement stays a pure derived computation.
	$effect(() => {
		const frame = boardEl;
		if (!frame) return;
		const update = () => {
			boardSize = { w: frame.offsetWidth, h: frame.offsetHeight };
		};
		update();
		const observer = new ResizeObserver(update);
		observer.observe(frame);
		return () => observer.disconnect();
	});

	/** Analytic 2×2 docking-slot placement for every ship token. */
	const tokens = $derived.by<TokenPlacement[]>(() => {
		const state = game.state;
		const flight = game.flight;
		const size = boardSize;
		if (!state || !size) return [];
		// Token coordinates are relative to the frame's padding box (the
		// .token-layer containing block, inset: 0): offsetWidth includes the
		// border, so subtract it, then skip the padding to reach the grid.
		const m = compact ? COMPACT_TILE : BOARD_METRICS;
		const pad = m.pad;
		const cellSpan = m.gap * (TRACKS - 1);
		const innerW = size.w - 2 * BOARD_METRICS.border - 2 * pad;
		const innerH = size.h - 2 * BOARD_METRICS.border - 2 * pad;
		const cellW = (innerW - cellSpan) / TRACKS;
		const cellH = (innerH - cellSpan) / TRACKS;
		// The 2×2 docking bay occupies the tile's bottom dockRatio band
		// (matches Tile.svelte ribbon/body/dock CSS split) so tokens never
		// overlap name text and always stay inside the tile.
		const dockTop = cellH * (m.ribbonRatio + m.bodyRatio);
		const slotW = cellW / 2;
		const slotH = (cellH * m.dockRatio) / 2;
		const tokenSize = Math.max(8, Math.min(30, Math.min(slotW, slotH) * 0.85));

		const next: TokenPlacement[] = [];
		for (let slot = 0; slot < state.players.length; slot += 1) {
			const player = state.players[slot];
			if (!player) continue;
			const space = flight && flight.playerId === player.id ? flight.space : player.position;
			const pos = ringToGrid(space);
			// Docking quadrant: order among players sharing this tile (roster order).
			let quad = 0;
			for (let prev = 0; prev < slot; prev += 1) {
				const other = state.players[prev];
				if (!other) continue;
				const otherSpace = flight && flight.playerId === other.id ? flight.space : other.position;
				if (otherSpace === space) quad += 1;
			}
			const x = pad + (pos.col - 1) * (cellW + m.gap) + (quad % 2) * slotW + slotW / 2 - tokenSize / 2;
			const y =
				pad +
				(pos.row - 1) * (cellH + m.gap) +
				dockTop +
				Math.floor(quad / 2) * slotH +
				slotH / 2 -
				tokenSize / 2;
			const flying = flight !== null && flight.playerId === player.id;
			next.push({
				player,
				x,
				y,
				size: tokenSize,
				moveMs: flying ? Math.max(1, flight.hopMs) : 240,
				warping: flying && flight.warping,
				hopSeq: flying ? flight.seq : 0,
				trapped: player.inBlackHole,
				active: state.players[state.currentPlayerIndex]?.id === player.id,
				space
			});
		}
		return next;
	});
</script>

<div class="screen">
	<div class="stage">
		<div
			class="board-frame"
			bind:this={boardEl}
			data-busy={game.busy ? 'true' : 'false'}
			data-animating={game.busy ? 'true' : 'false'}
		>
			{#each BOARD as space (space.index)}
				<div
					class="cell"
					style:grid-row={ringToGrid(space.index).row}
					style:grid-column={ringToGrid(space.index).col}
				>
					<Tile {space} warping={game.flight?.warping === true} grantSeq={grantSeq} captureSeq={game.captureSeq} />
				</div>
			{/each}
			<div class="token-layer" aria-hidden="true">
				{#each tokens as placement (placement.player.id)}
					<ShipToken
						hull={placement.player.hull}
						color={FLEET[placement.player.hull].color}
						glow={FLEET[placement.player.hull].glow}
						size={placement.size}
						x={placement.x}
						y={placement.y}
						moveMs={placement.moveMs}
						warping={placement.warping}
						trapped={placement.trapped}
						active={placement.active}
						hopSeq={placement.hopSeq}
						playerId={placement.player.id}
						space={placement.space}
					/>
				{/each}
			</div>
			<div class="deck-region">
				<CommandDeck />
			</div>
			<div class="void-glow" aria-hidden="true"></div>
		</div>
	</div>
</div>

<style>
	.screen {
		height: 100dvh;
		display: flex;
		align-items: center;
		justify-content: center;
		padding: 10px;
		overflow: hidden;
		container-type: size;
	}

	.stage {
		position: relative;
	}

	/* Adaptive perimeter geometry: the board always fills the screen — portrait
	   screens stretch the perimeter to the full viewport height (no dead
	   margins), landscape desktops widen it to 5:4. Metric constants in
	   geometry.ts mirror the CSS values below (gap 4 / padding 6; compact
	   media query: gap 2 / padding 3). */
	.board-frame {
		position: relative;
		display: grid;
		grid-template: repeat(8, 1fr) / repeat(8, 1fr);
		gap: 4px;
		padding: 6px;
		width: calc(100cqw - 20px);
		height: calc(100cqh - 20px);
		border: 1px solid var(--border-strong);
		border-radius: calc(var(--radius) + 4px);
		background:
			radial-gradient(120% 90% at 50% 0%, rgba(75, 225, 255, 0.05), transparent 55%),
			radial-gradient(90% 70% at 80% 100%, rgba(143, 123, 255, 0.05), transparent 60%),
			var(--background);
		box-shadow:
			inset 0 1px 0 rgba(233, 238, 251, 0.07),
			0 18px 50px rgba(0, 0, 0, 0.65);
	}

	/* Phone layout: full-bleed frame with slim chrome (mirrors COMPACT_TILE /
	   COMPACT_VIEWPORT_PX in geometry.ts and Tile.svelte's compact media
	   query) so 28 tiles keep legible names at 390px width. */
	@media (max-width: 540px) {
		.screen {
			padding: 4px;
		}
		.board-frame {
			width: 100cqw;
			height: 100cqh;
			gap: 2px;
			padding: 3px;
		}
	}

	@media (min-width: 1024px) and (orientation: landscape) {
		.board-frame {
			width: min(100cqw - 20px, (100cqh - 20px) * 1.25);
			height: auto;
			aspect-ratio: 5 / 4;
		}
	}

	.cell {
		min-width: 0;
		min-height: 0;
		display: flex;
		container-type: inline-size;
	}

	.cell > :global(*) {
		flex: 1;
	}

	.token-layer {
		position: absolute;
		inset: 0;
		pointer-events: none;
		perspective: 420px;
		z-index: 5;
	}

	.deck-region {
		position: absolute;
		inset: calc(12.5% + 7px);
		z-index: 10;
		display: flex;
		align-items: center;
		justify-content: center;
		pointer-events: none;
	}

	.deck-region > :global(*) {
		pointer-events: auto;
		width: 100%;
		height: 100%;
	}

	.void-glow {
		position: absolute;
		inset: calc(12.5% + 7px);
		pointer-events: none;
		border-radius: var(--radius-lg);
		background: radial-gradient(60% 60% at 50% 45%, rgba(75, 225, 255, 0.05), transparent 75%);
	}
</style>
