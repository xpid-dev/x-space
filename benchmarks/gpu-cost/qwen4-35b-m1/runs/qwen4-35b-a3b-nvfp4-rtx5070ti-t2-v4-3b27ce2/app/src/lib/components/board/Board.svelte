<script lang="ts">
	import { SPACES } from "$lib/engine/board";
	import { gameStore } from "$lib/stores/game.svelte";
	import ShipToken from "./ShipToken.svelte";
	import Tile from "./Tile.svelte";
	import { GRID, tileCell } from "./geometry";

	/**
	 * Adaptive perimeter board: an 8×8 topological ring whose cells stretch
	 * to fill any container rectangle, plus the overlay layer carrying ship
	 * tokens and transient FX (Earth flyby, warp portals, capture flare).
	 */
	let { class: className }: { class?: string } = $props();

	const size = $state({ w: 0, h: 0 });
	let boardEl = $state<HTMLDivElement | null>(null);

	$effect(() => {
		const el = boardEl;
		if (!el) return;
		const observer = new ResizeObserver((entries) => {
			const entry = entries[0];
			if (entry) {
				size.w = entry.contentRect.width;
				size.h = entry.contentRect.height;
			}
		});
		observer.observe(el);
		return () => observer.disconnect();
	});

	const ready = $derived(size.w > 8 && size.h > 8);
	const cellW = $derived(size.w / GRID);
	const cellH = $derived(size.h / GRID);
	const compact = $derived(cellW < 62 || cellH < 52);
	const occupiedTiles = $derived(new Set(gameStore.display));

	function anchorFor(playerIndex: number, tile: number) {
		const cell = tileCell(tile);
		const tileX = cell.col * cellW;
		const tileY = cell.row * cellH;
		const slot = playerIndex % 4;
		// Dedicated docking bay: bottom band of the tile, clear of name/readout.
		const dx = (slot % 2 === 0 ? -1 : 1) * cellW * 0.21;
		const dy = (slot < 2 ? -1 : 1) * cellH * 0.075;
		const tokenSize = Math.min(cellW * 0.34, cellH * 0.28);
		return {
			x: tileX + cellW / 2 + dx - tokenSize / 2,
			y: tileY + cellH * 0.79 + dy - tokenSize / 2,
			size: tokenSize,
		};
	}

	function tileCenter(tile: number) {
		const cell = tileCell(tile);
		return {
			x: (cell.col + 0.5) * cellW,
			y: (cell.row + 0.5) * cellH,
		};
	}
</script>

<div bind:this={boardEl} class={className} data-board-grid>
	<div
		class="grid size-full"
		style="grid-template-rows: repeat({GRID}, minmax(0, 1fr)); grid-template-columns: repeat({GRID}, minmax(0, 1fr))"
	>
		{#each SPACES as space (space.index)}
			{@const cell = tileCell(space.index)}
			<Tile
				{space}
				row={cell.row}
				col={cell.col}
				compact={compact}
				occupied={occupiedTiles.has(space.index)}
			/>
		{/each}
	</div>

	{#if ready}
		<div class="pointer-events-none absolute inset-0 overflow-hidden">
			<!-- Wormhole portals + warp streak -->
			{#if gameStore.warp}
				{@const a = tileCenter(gameStore.warp.from)}
				{@const b = tileCenter(gameStore.warp.to)}
				{@const dx = b.x - a.x}
				{@const dy = b.y - a.y}
				<div
					class="warp-streak"
					style="left: {a.x}px; top: {a.y}px; width: {Math.hypot(dx, dy)}px; transform: rotate({Math.atan2(dy, dx)}rad)"
				></div>
				<div class="portal" style="left: {a.x}px; top: {a.y}px">
					<div class="portal-ring"></div>
				</div>
				<div class="portal" style="left: {b.x}px; top: {b.y}px">
					<div class="portal-ring portal-ring-exit"></div>
				</div>
			{/if}

			<!-- Transient FX -->
			{#if gameStore.fx}
				{@const c = tileCenter(gameStore.fx.tile)}
				<div class="fx-anchor" style="left: {c.x}px; top: {c.y}px" data-fx={gameStore.fx.kind}>
					{#if gameStore.fx.kind === "earth-grant"}
						<div class="grant-ring"></div>
						<div class="grant-badge">+200 CR</div>
					{:else if gameStore.fx.kind === "capture"}
						<div class="capture-flare"></div>
					{:else}
						<div class="fuel-flash"></div>
					{/if}
				</div>
			{/if}

			<!-- Ship tokens -->
			{#if gameStore.game}
				{#each gameStore.game.players as player, playerIndex (player.id)}
					{@const anchor = anchorFor(playerIndex, gameStore.display[playerIndex] ?? 0)}
					<ShipToken
						{player}
						tile={gameStore.display[playerIndex] ?? 0}
						x={anchor.x}
						y={anchor.y}
						size={anchor.size}
						hopMs={gameStore.flight?.hopMs ?? 0}
						flying={gameStore.phase === "flight" && gameStore.flight?.player === playerIndex}
						teleport={gameStore.teleport}
						bank={gameStore.flight?.bank ?? 0}
						trapped={player.inBlackHole}
						capturing={gameStore.phase === "capture" && gameStore.flight?.player === playerIndex}
						warping={gameStore.phase === "warp" && gameStore.flight?.player === playerIndex}
						active={gameStore.game.currentPlayerIndex === playerIndex}
					/>
				{/each}
			{/if}
		</div>
	{/if}
</div>

<style>
	[data-board-grid] {
		position: relative;
		width: 100%;
		height: 100%;
	}

	.warp-streak {
		position: absolute;
		height: 2px;
		margin-top: -1px;
		transform-origin: 0 50%;
		background: linear-gradient(90deg, transparent, var(--signal-violet), var(--signal-ion), transparent);
		animation: fx-streak 850ms ease-in-out both;
	}

	.portal {
		position: absolute;
		width: 0;
		height: 0;
	}
	.portal-ring {
		position: absolute;
		left: 0;
		top: 0;
		width: 64px;
		height: 64px;
		margin: -32px 0 0 -32px;
		border-radius: 9999px;
		border: 2px solid var(--corner-wormhole);
		box-shadow:
			0 0 18px color-mix(in srgb, var(--corner-wormhole) 70%, transparent),
			inset 0 0 12px color-mix(in srgb, var(--signal-ion) 45%, transparent);
		animation:
			portal-spin 900ms linear infinite,
			fx-ring 850ms ease-out both;
		border-style: dashed;
	}
	.portal-ring-exit {
		animation:
			portal-spin 700ms linear infinite reverse,
			fx-shockwave 600ms 250ms ease-out both;
	}

	.fx-anchor {
		position: absolute;
		width: 0;
		height: 0;
	}
	.grant-ring {
		position: absolute;
		left: 0;
		top: 0;
		width: 90px;
		height: 90px;
		margin: -45px 0 0 -45px;
		border-radius: 9999px;
		border: 2px solid var(--corner-earth);
		animation: fx-ring 700ms ease-out both;
	}
	.grant-badge {
		position: absolute;
		left: 0;
		top: 0;
		transform: translate(-50%, -50%);
		font-family: var(--font-mono);
		font-size: 13px;
		font-weight: 700;
		letter-spacing: 0.08em;
		color: var(--signal-mint);
		text-shadow: 0 0 12px color-mix(in srgb, var(--signal-mint) 65%, transparent);
		animation: fx-grant 700ms ease-out both;
		white-space: nowrap;
	}
	.capture-flare {
		position: absolute;
		left: 0;
		top: 0;
		width: 110px;
		height: 110px;
		margin: -55px 0 0 -55px;
		border-radius: 9999px;
		border: 2px solid var(--corner-blackhole);
		box-shadow: 0 0 26px color-mix(in srgb, var(--signal-crimson) 55%, transparent);
		animation: fx-flare 800ms ease-out both;
	}
	.fuel-flash {
		position: absolute;
		left: 0;
		top: 0;
		width: 80px;
		height: 80px;
		margin: -40px 0 0 -40px;
		border-radius: 9999px;
		border: 2px solid var(--signal-amber);
		animation: fx-flare 500ms ease-out both;
	}
</style>