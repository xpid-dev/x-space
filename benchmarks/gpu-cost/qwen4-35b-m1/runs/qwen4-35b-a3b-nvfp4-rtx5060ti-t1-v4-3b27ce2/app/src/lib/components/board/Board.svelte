<script lang="ts">
	import type { Snippet } from 'svelte';
	import { BOARD } from '$lib/engine/board';
	import { game } from '$lib/stores/game.svelte';
	import { computeLayout, restPosition } from './geometry';
	import Tile from './Tile.svelte';
	import ShipToken from './ShipToken.svelte';
	import { useChoreographer } from '../hud/choreography';

	let { center }: { center?: Snippet } = $props();

	const choreo = useChoreographer();
	let wrapEl = $state<HTMLDivElement | undefined>();
	let fxEl = $state<HTMLDivElement | undefined>();
	let size = $state({ w: 0, h: 0 });

	const layout = $derived(size.w > 0 && size.h > 0 ? computeLayout(size.w, size.h) : null);

	$effect(() => {
		const el = wrapEl;
		if (!el) return;
		const observer = new ResizeObserver((entries) => {
			const entry = entries[0];
			if (entry) size = { w: entry.contentRect.width, h: entry.contentRect.height };
		});
		observer.observe(el);
		return () => observer.disconnect();
	});

	// Register rendered tile/token/FX nodes with the choreographer once the
	// adaptive layout and fleet are on screen (re-runs on resize/new game).
	$effect(() => {
		const current = layout;
		const root = wrapEl;
		const players = game.state?.players.length ?? 0;
		if (!current || players === 0 || !root) return;
		const byIndex = (a: HTMLElement, b: HTMLElement): number =>
			Number(a.dataset.tile ?? a.dataset.player) - Number(b.dataset.tile ?? b.dataset.player);
		const tiles = Array.from(root.querySelectorAll<HTMLElement>('[data-tile]')).sort(byIndex);
		const tokens = Array.from(root.querySelectorAll<HTMLElement>('[data-player]')).sort(byIndex);
		choreo.registerTiles(tiles);
		choreo.registerTokens(tokens);
		choreo.registerFx(fxEl ?? null);
		choreo.registerLayout(() => layout);
	});

	function tokenStyle(playerId: number): string {
		const current = layout;
		if (!current) return '';
		const tileIndex = game.visualTile(playerId);
		const { x, y } = restPosition(current, playerId, tileIndex);
		const sizePx = current.tokenSize;
		return `width: ${sizePx}px; height: ${sizePx}px; transform: translate(${x}px, ${y}px);`;
	}
</script>

<div class="board-root" bind:this={wrapEl} data-board>
	<div class="board-frame" aria-hidden="true"></div>
	{#if layout}
		{#each BOARD as space, index (space.index)}
			{@const rect = layout.tiles[index]}
			{#if rect}
				<div
					class="tile-slot"
					style="left: {rect.x}px; top: {rect.y}px; width: {rect.w}px; height: {rect.h}px;"
				>
					<Tile {space} {rect} />
				</div>
			{/if}
		{/each}

		<div
			class="board-center"
			style="left: {layout.center.x}px; top: {layout.center.y}px; width: {layout.center.w}px; height: {layout.center.h}px;"
		>
			{#if center}
				{@render center()}
			{:else}
				<div class="center-watermark" aria-hidden="true">
					<span class="watermark-label">TACTICAL STAR CHART</span>
					<span class="watermark-sub">28-SECTOR ORBITAL RING</span>
				</div>
			{/if}
		</div>

		{#if game.state}
			<div class="token-layer" data-animating={game.busy ? 'true' : 'false'}>
				{#each game.state.players as player (player.id)}
					<div
						class="token-slot"
						style={tokenStyle(player.id)}
						data-player={player.id}
						data-pos={player.pos}
					>
						<ShipToken
							hull={player.hull}
							active={game.state.currentPlayerIndex === player.id}
							captured={player.inBlackHole}
						/>
					</div>
				{/each}
			</div>
		{/if}

		<div class="fx-layer" bind:this={fxEl} aria-hidden="true"></div>
	{/if}
</div>

<style>
	.board-root {
		position: relative;
		width: 100%;
		height: 100%;
		overflow: hidden;
		background:
			radial-gradient(90% 70% at 50% 42%, rgba(75, 225, 255, 0.045), transparent 62%),
			radial-gradient(60% 50% at 82% 88%, rgba(143, 123, 255, 0.05), transparent 60%),
			var(--card);
		border: 1px solid var(--border-strong);
		border-radius: var(--radius-lg);
		box-shadow:
			inset 0 1px 0 rgba(233, 238, 251, 0.06),
			0 10px 34px rgba(0, 0, 0, 0.55);
	}

	.board-frame {
		position: absolute;
		inset: 5px;
		pointer-events: none;
		z-index: 6;
	}

	.board-frame::before,
	.board-frame::after {
		content: '';
		position: absolute;
		width: 16px;
		height: 16px;
		border-color: color-mix(in srgb, var(--signal-ion) 55%, transparent);
		border-style: solid;
	}

	.board-frame::before {
		top: 0;
		left: 0;
		border-width: 1px 0 0 1px;
	}

	.board-frame::after {
		bottom: 0;
		right: 0;
		border-width: 0 1px 1px 0;
	}

	.tile-slot {
		position: absolute;
		z-index: 1;
	}

	.board-center {
		position: absolute;
		z-index: 2;
		display: flex;
		align-items: center;
		justify-content: center;
	}

	/* Decorative orbital ambience for the center void (desktop watermark
	   state; the Command Deck covers it on wider layouts). */
	.board-center::before {
		content: '';
		position: absolute;
		inset: 6%;
		border-radius: 50%;
		border: 1px dashed color-mix(in srgb, var(--signal-ion) 16%, transparent);
		background:
			radial-gradient(58% 58% at 50% 50%, rgba(75, 225, 255, 0.05), transparent 72%),
			radial-gradient(
				30% 30% at 68% 34%,
				color-mix(in srgb, var(--signal-violet) 14%, transparent),
				transparent 70%
			);
		pointer-events: none;
	}

	.center-watermark {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 4px;
		opacity: 0.5;
		text-align: center;
		padding: 8px;
	}

	.watermark-label {
		font-family: var(--font-display);
		font-weight: 700;
		font-size: clamp(10px, 2.4cqw, 15px);
		letter-spacing: 0.22em;
		color: var(--muted-foreground);
	}

	.watermark-sub {
		font-family: var(--font-mono);
		font-size: max(7px, 1.4cqw);
		letter-spacing: 0.14em;
		color: var(--micro-foreground);
	}

	.token-layer {
		position: absolute;
		inset: 0;
		z-index: 3;
		pointer-events: none;
		perspective: 760px;
	}

	.token-slot {
		position: absolute;
		left: 0;
		top: 0;
		will-change: transform;
	}

	.fx-layer {
		position: absolute;
		inset: 0;
		z-index: 4;
		pointer-events: none;
		perspective: 760px;
	}
</style>
