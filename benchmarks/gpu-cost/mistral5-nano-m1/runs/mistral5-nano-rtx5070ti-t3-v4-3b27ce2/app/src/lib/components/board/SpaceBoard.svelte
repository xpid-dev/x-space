<script lang="ts">
	import type { Snippet } from 'svelte';
	import { BLACK_HOLE_INDEX, BOARD } from '$lib/engine/board';
	import type { Player, TurnPhase } from '$lib/engine/types';
	import { STEP_MS, WARP_MS, type ChoreographyEffect } from '$lib/components/game/choreography';
	import { getTileLayout } from './layout';
	import ShipToken from './ShipToken.svelte';
	import SpaceTile from './SpaceTile.svelte';

	interface Props {
		players: readonly Player[];
		visualPositions: readonly number[];
		activePlayerId: number;
		phase: TurnPhase;
		settled: boolean;
		hoppingPlayerId: number | null;
		hopSerial: number;
		effect: ChoreographyEffect | null;
		earthEffect: ChoreographyEffect | null;
		children: Snippet;
	}

	let {
		players,
		visualPositions,
		activePlayerId,
		phase,
		settled,
		hoppingPlayerId,
		hopSerial,
		effect,
		earthEffect,
		children,
	}: Props = $props();

	function isWarping(playerId: number): boolean {
		return effect?.kind === 'warp' && hoppingPlayerId === playerId;
	}

	function isCaptureAnimation(playerId: number): boolean {
		return effect?.kind === 'capture' && hoppingPlayerId === playerId;
	}

	function isCaptured(player: Player, position: number): boolean {
		return (
			isCaptureAnimation(player.id) ||
			(player.inBlackHole && position === BLACK_HOLE_INDEX)
		);
	}

	let warpEffect = $derived(effect?.kind === 'warp' ? effect : null);
	let warpPlayer = $derived(
		warpEffect && hoppingPlayerId !== null
			? (players.find((player) => player.id === hoppingPlayerId) ?? null)
			: null,
	);

	function tileCenter(board: HTMLElement | null, index: number): { x: number; y: number } | null {
		const tile = board?.querySelector<HTMLElement>(`[data-space-index="${index}"]`);
		if (!board || !tile) return null;
		const boardRect = board.getBoundingClientRect();
		const tileRect = tile.getBoundingClientRect();
		return {
			x: tileRect.left - boardRect.left + tileRect.width / 2,
			y: tileRect.top - boardRect.top + tileRect.height / 2,
		};
	}

	function tokenMotion(
		node: HTMLElement,
		params: { position: number; animate: boolean },
	): { update: (next: { position: number; animate: boolean }) => void; destroy: () => void } {
		const board = node.closest<HTMLElement>('[data-board]');
		let previousPosition = params.position;
		let animation: Animation | null = null;
		return {
			update(next) {
				if (next.position === previousPosition) {
					if (!next.animate) animation?.cancel();
					return;
				}
				const from = tileCenter(board, previousPosition);
				const to = tileCenter(board, next.position);
				previousPosition = next.position;
				animation?.cancel();
				if (!next.animate || !from || !to) return;
				animation = node.animate(
					[
						{ transform: `translate(${from.x - to.x}px, ${from.y - to.y}px)` },
						{ transform: 'translate(0, 0)' },
					],
					{ duration: STEP_MS, easing: 'cubic-bezier(0.2, 0.75, 0.25, 1)' },
				);
			},
			destroy() {
				animation?.cancel();
			},
		};
	}

	function warpMotion(
		node: HTMLElement,
		params: { from: number; to: number },
	): { destroy: () => void } {
		const board = node.closest<HTMLElement>('[data-board]');
		const from = tileCenter(board, params.from);
		const to = tileCenter(board, params.to);
		if (!from || !to) return { destroy: () => undefined };
		const angle = (Math.atan2(to.y - from.y, to.x - from.x) * 180) / Math.PI;
		node.style.setProperty('--warp-angle', `${angle + 180}deg`);
		const animation = node.animate(
			[
				{ transform: `translate(${from.x}px, ${from.y}px) translate(-50%, -50%)` },
				{ transform: `translate(${to.x}px, ${to.y}px) translate(-50%, -50%)` },
			],
			{ duration: WARP_MS, easing: 'cubic-bezier(0.4, 0, 0.2, 1)', fill: 'forwards' },
		);
		return {
			destroy() {
				animation.cancel();
			},
		};
	}
</script>

<div
	class="board-grid"
	data-board
	data-phase={phase}
	data-choreography={settled ? 'settled' : 'active'}
	data-effect={effect?.kind ?? earthEffect?.kind ?? 'none'}
	data-effect-phase={effect?.phase ?? earthEffect?.phase ?? 'none'}
>
	{#each BOARD as space (space.index)}
		<SpaceTile
			{space}
			{players}
			{visualPositions}
			activePlayerId={activePlayerId}
			{effect}
			{earthEffect}
			layout={getTileLayout(space.index)}
		/>
	{/each}
	<div class="token-layer">
		{#each players as player (player.id)}
			{@const position = visualPositions[player.id] ?? player.position}
			{@const tileLayout = getTileLayout(position)}
			{#if warpPlayer?.id !== player.id}
				<div
					class="token-slot dock-{player.id}"
					data-dock-player={player.id}
					style="--desktop-row: {tileLayout.row}; --desktop-column: {tileLayout.column}; --mobile-row: {tileLayout.mobileRow}; --mobile-column: {tileLayout.mobileColumn};"
				>
					<div
						class="token-motion"
						use:tokenMotion={{ position, animate: hoppingPlayerId === player.id }}
					>
						<ShipToken
							playerId={player.id}
							hull={player.hull}
							livery={player.livery}
							callsign={player.callsign}
							{position}
							{settled}
							hopping={hoppingPlayerId === player.id}
							warping={isWarping(player.id)}
							captured={isCaptured(player, position)}
							captureAnimating={isCaptureAnimation(player.id)}
							hopSerial={hoppingPlayerId === player.id ? hopSerial : 0}
						/>
					</div>
				</div>
			{/if}
		{/each}
	</div>
	{#if warpPlayer && warpEffect}
		<div
			class="warp-token"
			data-dock-player={warpPlayer.id}
			use:warpMotion={{ from: warpEffect.from, to: warpEffect.to }}
		>
			<ShipToken
				playerId={warpPlayer.id}
				hull={warpPlayer.hull}
				livery={warpPlayer.livery}
				callsign={warpPlayer.callsign}
				position={visualPositions[warpPlayer.id] ?? warpEffect.from}
				settled={false}
				warping={true}
			/>
		</div>
	{/if}
	<div class="hud-slot">
		{@render children()}
	</div>
</div>

<style>
	.board-grid {
		position: relative;
		display: grid;
		grid-template-columns: repeat(8, minmax(0, 1fr));
		grid-template-rows: repeat(8, minmax(0, 1fr));
		gap: 4px;
		width: 100%;
		height: 100%;
		min-height: 0;
		perspective: 1200px;
	}
	.token-layer {
		position: absolute;
		inset: 0;
		z-index: 3;
		display: grid;
		grid-template-columns: repeat(8, minmax(0, 1fr));
		grid-template-rows: repeat(8, minmax(0, 1fr));
		gap: 4px;
		pointer-events: none;
		perspective: 90px;
	}
	.token-slot {
		position: relative;
		display: flex;
		align-items: center;
		justify-content: center;
		align-self: end;
		justify-self: center;
		width: 26px;
		height: 16px;
		margin-bottom: 4px;
		grid-row: var(--desktop-row);
		grid-column: var(--desktop-column);
		transform: translate(var(--dock-x), var(--dock-y));
	}
	.token-motion {
		display: flex;
		align-items: center;
		justify-content: center;
		width: 100%;
		height: 100%;
	}
	.token-slot :global(.ship-token) { width: 22px; height: 16px; }
	.warp-token {
		position: absolute;
		top: 0;
		left: 0;
		z-index: 6;
		width: 26px;
		height: 18px;
		pointer-events: none;
		perspective: 90px;
	}
	.warp-token::before {
		content: '';
		position: absolute;
		top: 50%;
		right: 50%;
		width: 110px;
		height: 2px;
		background: linear-gradient(90deg, transparent, var(--signal-violet), var(--signal-ion));
		transform: translateY(-50%) rotate(var(--warp-angle));
		transform-origin: right center;
		filter: drop-shadow(0 0 5px var(--signal-violet));
	}
	.warp-token :global(.ship-token) { width: 26px; height: 18px; }
	.dock-0, .dock-2 { --dock-x: -13.5px; }
	.dock-1, .dock-3 { --dock-x: 13.5px; }
	.dock-0, .dock-1 { --dock-y: -17px; }
	.dock-2, .dock-3 { --dock-y: 0px; }
	.hud-slot {
		position: relative;
		z-index: 4;
		grid-column: 2 / 8;
		grid-row: 2 / 8;
		min-width: 0;
		min-height: 0;
		perspective: 1000px;
	}
	@media (min-width: 601px) and (max-height: 800px) {
		.token-slot {
			height: 12px;
			margin-bottom: 3px;
		}
		.token-slot :global(.ship-token) { width: 18px; height: 12px; }
		.dock-0, .dock-1 { --dock-y: -13px; }
	}
	@media (max-width: 600px) {
		.board-grid {
			grid-template-columns: repeat(4, minmax(0, 1fr));
			grid-template-rows: minmax(0, 28%) repeat(7, minmax(0, 1fr));
			gap: 3px;
			height: 100%;
			min-height: 0;
		}
		.token-layer {
			grid-template-columns: repeat(4, minmax(0, 1fr));
			grid-template-rows: minmax(0, 28%) repeat(7, minmax(0, 1fr));
			gap: 3px;
		}
		.token-slot {
			width: 12px;
			height: 10px;
			margin-bottom: 3px;
			grid-row: var(--mobile-row);
			grid-column: var(--mobile-column);
		}
		.token-slot :global(.ship-token) { width: 12px; height: 10px; }
		.dock-0, .dock-2 { --dock-x: -6.5px; }
		.dock-1, .dock-3 { --dock-x: 6.5px; }
		.dock-0, .dock-1 { --dock-y: -11px; }
		.hud-slot {
			grid-column: 1 / -1;
			grid-row: 1;
			overflow: hidden;
		}
	}
</style>
