<script lang="ts">
	/**
	 * Fleet overlay layer: positions ship tokens on the board using the pure
	 * geometry module (tile centers + 2×2 docking-bay slots), renders the
	 * wormhole streak vector and exit shockwave, and resizes with the board.
	 * Purely visual — engine positions stay the source of truth in `players`.
	 */
	import type { Player } from '$lib/engine/types';

	import {
		ringHeadings,
		tokenSlotOffset,
		tileCenterPercent,
		type GridCell,
		type GridSpec,
	} from './geometry';
	import TokenMarker from './TokenMarker.svelte';

	let {
		players,
		visualTiles,
		hopModes,
		warpStates,
		trappedVisual,
		cells,
		spec,
		hopMs,
		warpStreak,
		shockwave,
	}: {
		players: readonly Player[];
		visualTiles: Record<number, number>;
		hopModes: Record<number, 'hop' | 'snap'>;
		warpStates: Record<number, 'idle' | 'enter' | 'exit'>;
		trappedVisual: Record<number, boolean>;
		cells: readonly GridCell[];
		spec: GridSpec;
		hopMs: number;
		warpStreak: { from: number; to: number; key: number } | null;
		shockwave: { tile: number; key: number } | null;
	} = $props();

	let root = $state<HTMLDivElement | null>(null);
	let size = $state({ w: 0, h: 0 });

	const headings = $derived(ringHeadings([...cells]));

	$effect(() => {
		const node = root;
		if (!node) return;
		const observer = new ResizeObserver((entries) => {
			const entry = entries[0];
			if (entry) {
				size = { w: entry.contentRect.width, h: entry.contentRect.height };
			}
		});
		observer.observe(node);
		return () => observer.disconnect();
	});

	const tokens = $derived.by(() => {
		if (size.w === 0 || size.h === 0) return [];
		const cellW = size.w / spec.cols;
		const cellH = size.h / spec.rows;
		const tokenSize = Math.max(10, Math.min(0.3 * cellW, 0.19 * cellH, 40));

		// Stable slot assignment: group ships by visual tile, order by player id.
		// `visualTiles` is the only render source (BoardScreen keeps it total over
		// players); a missing entry means the token has no placement yet — skip it
		// rather than leaking the settled engine position (QA-1).
		const ordered = players.flatMap((player, seat) => {
			const tile = visualTiles[player.id];
			return tile === undefined ? [] : [{ player, seat, tile }];
		});
		const sorted = [...ordered].sort((a, b) => a.tile - b.tile || a.player.id - b.player.id);
		const slots: number[] = players.map(() => 0);
		let runTile = -1;
		let runIndex = 0;
		for (const item of sorted) {
			if (item.tile !== runTile) {
				runTile = item.tile;
				runIndex = 0;
			}
			slots[item.seat] = runIndex;
			runIndex += 1;
		}

		const result: Array<{
			player: Player;
			seat: number;
			tile: number;
			x: number;
			y: number;
			size: number;
			facing: number;
		}> = [];
		for (const { player, seat, tile } of ordered) {
			const cell = cells[tile];
			if (!cell) continue;
			const slot = slots[seat] ?? 0;
			const center = tileCenterPercent(cell, spec);
			const offset = tokenSlotOffset(slot);
			const heading = headings[(tile + cells.length - 1) % cells.length];
			result.push({
				player,
				seat,
				tile,
				x: (center.x / 100) * size.w + offset.dx * cellW,
				y: (center.y / 100) * size.h + offset.dy * cellH,
				size: tokenSize,
				facing: heading ?? 0,
			});
		}
		return result;
	});

	function streakEndpoints(streak: { from: number; to: number }): {
		x1: number;
		y1: number;
		x2: number;
		y2: number;
	} | null {
		if (size.w === 0) return null;
		const fromCell = cells[streak.from];
		const toCell = cells[streak.to];
		if (!fromCell || !toCell) return null;
		const a = tileCenterPercent(fromCell, spec);
		const b = tileCenterPercent(toCell, spec);
		return {
			x1: (a.x / 100) * size.w,
			y1: (a.y / 100) * size.h,
			x2: (b.x / 100) * size.w,
			y2: (b.y / 100) * size.h,
		};
	}

	const streak = $derived.by(() => (warpStreak ? streakEndpoints(warpStreak) : null));

	const shock = $derived.by(() => {
		if (!shockwave || size.w === 0) return null;
		const cell = cells[shockwave.tile];
		if (!cell) return null;
		const center = tileCenterPercent(cell, spec);
		return { x: (center.x / 100) * size.w, y: (center.y / 100) * size.h };
	});
</script>

<div bind:this={root} class="fleet-layer" aria-hidden="true">
	{#if warpStreak && streak}
		<svg class="warp-streak" width={size.w} height={size.h}>
			<defs>
				<linearGradient id="warp-vector" x1="0%" y1="0%" x2="100%" y2="0%">
					<stop offset="0%" stop-color="var(--corner-wormhole)" />
					<stop offset="100%" stop-color="var(--signal-ion)" />
				</linearGradient>
			</defs>
			<line
				x1={streak.x1}
				y1={streak.y1}
				x2={streak.x2}
				y2={streak.y2}
				stroke="url(#warp-vector)"
				stroke-width="3"
				stroke-linecap="round"
				class="warp-streak-line"
			/>
		</svg>
	{/if}

	{#if shockwave && shock}
		<span
			class="shockwave"
			style:left={`${shock.x}px`}
			style:top={`${shock.y}px`}
		></span>
	{/if}

	{#each tokens as token (token.player.id)}
		<TokenMarker
			playerId={token.player.id}
			seat={token.seat}
			livery={token.player.livery}
			x={token.x}
			y={token.y}
			size={token.size}
			facing={token.facing}
			mode={hopModes[token.player.id] ?? 'hop'}
			hopMs={hopMs}
			trapped={trappedVisual[token.player.id] ?? false}
			warpState={warpStates[token.player.id] ?? 'idle'}
			dataPos={token.player.position}
			dataTile={token.tile}
		/>
	{/each}
</div>

<style>
	.fleet-layer {
		position: absolute;
		inset: 0;
		pointer-events: none;
		z-index: 20;
	}

	.warp-streak {
		position: absolute;
		inset: 0;
		overflow: visible;
	}

	.warp-streak-line {
		stroke-dasharray: 10 14;
		filter: drop-shadow(0 0 6px rgba(143, 123, 255, 0.8));
		animation: warp-dash 480ms linear;
		opacity: 0;
	}

	@keyframes warp-dash {
		0% {
			opacity: 0;
			stroke-dashoffset: 0;
		}
		15% {
			opacity: 1;
		}
		100% {
			opacity: 0;
			stroke-dashoffset: -240;
		}
	}

	.shockwave {
		position: absolute;
		width: 14px;
		height: 14px;
		margin: -7px 0 0 -7px;
		border-radius: 50%;
		border: 2px solid var(--signal-ion);
		box-shadow: 0 0 12px rgba(75, 225, 255, 0.7);
		animation: shockwave-expand 420ms ease-out;
	}

	@keyframes shockwave-expand {
		0% {
			transform: scale(0.4);
			opacity: 1;
		}
		100% {
			transform: scale(5.2);
			opacity: 0;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.warp-streak-line,
		.shockwave {
			animation: none;
			opacity: 0;
		}
	}
</style>