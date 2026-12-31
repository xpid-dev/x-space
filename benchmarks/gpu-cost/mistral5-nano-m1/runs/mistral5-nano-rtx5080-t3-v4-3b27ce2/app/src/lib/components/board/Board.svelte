<script lang="ts">
	import { tick } from 'svelte';
	import type { Snippet } from 'svelte';
	import { BOARD } from '$lib/engine/board';
	import type { Player } from '$lib/engine/types';
	import {
		EARTH_FLYBY_MS,
		HOP_MS,
		WARP_STREAK_MS,
		warpStepOffsets,
		type EarthFlyby,
		type Hop,
		type MotionEffect,
		type SpecialMotion,
	} from './choreography';
	import { mobileCoordinates, perimeterCoordinates } from './layout';
	import ShipToken from './ShipToken.svelte';
	import SpaceTile from './SpaceTile.svelte';

	let {
		players,
		activePlayerId,
		layout,
		settled,
		hop = null,
		specialMotion = null,
		earthFlyby = null,
		motionEffect = 'none',
		effectSpace = null,
		children,
	}: {
		players: readonly Player[];
		activePlayerId: number;
		layout: 'desktop' | 'tablet' | 'mobile';
		settled: boolean;
		hop?: Hop | null;
		specialMotion?: SpecialMotion | null;
		earthFlyby?: EarthFlyby | null;
		motionEffect?: MotionEffect;
		effectSpace?: number | null;
		children?: Snippet;
	} = $props();

	interface DockRect {
		x: number;
		y: number;
		width: number;
		height: number;
	}
	const PERIMETER = perimeterCoordinates();
	const MOBILE = mobileCoordinates();
	let coordinates = $derived(layout === 'mobile' ? MOBILE : PERIMETER);
	let activePosition = $derived(players.find((player) => player.id === activePlayerId)?.position ?? -1);
	let dockRects = $state<Record<string, DockRect>>({});
	let stage: HTMLDivElement | undefined;
	let grid: HTMLDivElement | undefined;
	let tokenLayer: HTMLDivElement | undefined;

	function measureDocks(): void {
		if (!stage || !grid) return;
		const stageRect = stage.getBoundingClientRect();
		const next: Record<string, DockRect> = {};
		for (const dock of grid.querySelectorAll<HTMLElement>('[data-dock]')) {
			const index = Number(dock.dataset.dock);
			if (!Number.isInteger(index)) continue;
			for (const slot of dock.querySelectorAll<HTMLElement>('[data-dock-slot]')) {
				const slotIndex = Number(slot.dataset.dockSlot);
				const rect = slot.getBoundingClientRect();
				next[`${index}:${slotIndex}`] = {
					x: rect.left - stageRect.left,
					y: rect.top - stageRect.top,
					width: rect.width,
					height: rect.height,
				};
			}
		}
		dockRects = next;
	}

	function tokenStyle(player: Player): string {
		// Fixed player slots keep existing ships stationary when another ship arrives.
		const rect = dockRects[`${player.position}:${player.id}`];
		const duration = hop?.playerId === player.id ? hop.duration : HOP_MS;
		if (!rect) return `opacity: 0; --hop-duration: ${duration}ms; --warp-duration: ${WARP_STREAK_MS}ms;`;
		return [
			'opacity: 1',
			`transform: translate3d(${rect.x}px, ${rect.y}px, 0)`,
			`width: ${rect.width}px`,
			`height: ${rect.height}px`,
			`color: ${player.livery}`,
			`--hop-duration: ${duration}ms`,
			`--warp-duration: ${WARP_STREAK_MS}ms`,
		].join(';');
	}

	function earthBadgeStyle(): string {
		const rect = dockRects['0:0'];
		if (!rect || !earthFlyby) return 'opacity: 0;';
		return [
			`left: ${rect.x + rect.width / 2}px`,
			`top: ${rect.y}px`,
			`--earth-flyby-duration: ${EARTH_FLYBY_MS}ms`,
		].join(';');
	}

	$effect(() => {
		void layout;
		void players.length;
		if (!grid) return;
		const observer = new ResizeObserver(() => {
			void tick().then(measureDocks);
		});
		observer.observe(grid);
		void tick().then(measureDocks);
		return () => observer.disconnect();
	});

	$effect(() => {
		const currentHop = hop;
		if (!currentHop || currentHop.kind !== 'hop' || !tokenLayer) return;
		const token = tokenLayer.querySelector<HTMLElement>(`[data-ship="${currentHop.playerId}"]`);
		const body = token?.querySelector<HTMLElement>('.ship-token__body');
		if (!body) return;
		const animation = body.animate(
			[
				{ transform: 'translateZ(0) rotateZ(0deg)', opacity: 1 },
				{ transform: 'translateZ(24px) rotateZ(-9deg) scale(1.12)', opacity: 1, offset: 0.48 },
				{ transform: 'translateZ(0) rotateZ(0deg) scale(1)', opacity: 1 },
			],
			{ duration: currentHop.duration, easing: 'ease-in-out' },
		);
		return () => animation.cancel();
	});

	$effect(() => {
		const current = specialMotion;
		if (!current || current.kind !== 'warp' || !tokenLayer) return;
		const token = tokenLayer.querySelector<HTMLElement>(`[data-ship="${current.playerId}"]`);
		if (!token) return;
		const origin = dockRects[`${current.from}:${current.playerId}`];
		if (!origin) return;
		const frames: Keyframe[] = [
			{
				transform: `translate3d(${origin.x}px, ${origin.y}px, 0)`,
				offset: 0,
			},
		];
		const offsets = warpStepOffsets(current.path, current.duration);
		for (let index = 0; index < current.path.length; index += 1) {
			const space = current.path[index];
			const rect = space === undefined ? undefined : dockRects[`${space}:${current.playerId}`];
			if (!rect) return;
			frames.push({
				transform: `translate3d(${rect.x}px, ${rect.y}px, 0)`,
				offset: offsets[index] ?? 1,
			});
		}
		const animation = token.animate(frames, {
			duration: current.duration,
			easing: 'linear',
			fill: 'forwards',
		});
		return () => animation.cancel();
	});

	$effect(() => {
		const current = specialMotion;
		if (!current || !tokenLayer) return;
		const token = tokenLayer.querySelector<HTMLElement>(`[data-ship="${current.playerId}"]`);
		const layer = token?.querySelector<HTMLElement>('.ship-token__special');
		if (!layer) return;
		const frames =
			current.kind === 'warp'
				? [
						{ transform: 'translateZ(0) scale(1) rotateZ(0deg)', opacity: 1 },
						{ transform: 'translateZ(48px) scale(0.72) rotateZ(120deg)', opacity: 0.85, offset: 0.35 },
						{ transform: 'translateZ(80px) scale(0.35) rotateZ(300deg)', opacity: 0.25, offset: 0.72 },
						{ transform: 'translateZ(0) scale(1.08) rotateZ(360deg)', opacity: 1 },
					]
				: [
						{ transform: 'translateZ(0) scale(1) rotateZ(0deg)', opacity: 1 },
						{ transform: 'translateZ(36px) scale(1.18) rotateZ(160deg)', opacity: 0.95, offset: 0.35 },
						{ transform: 'translateZ(-18px) scale(0.42) rotateZ(520deg)', opacity: 0.35, offset: 0.78 },
						{ transform: 'translateZ(0) scale(0.78) rotateZ(360deg)', opacity: 1 },
					];
		const animation = layer.animate(frames, {
			duration: current.duration,
			easing: 'ease-in-out',
			fill: 'forwards',
		});
		return () => animation.cancel();
	});
</script>

<div
	class="board-stage"
	class:mobile={layout === 'mobile'}
	bind:this={stage}
	data-layout={layout}
	data-settled={settled}
>
	<div class="perimeter-board" class:mobile={layout === 'mobile'} bind:this={grid}>
		{#each BOARD as space (space.index)}
			<SpaceTile
				{space}
				column={coordinates[space.index]?.column ?? 1}
				row={coordinates[space.index]?.row ?? 1}
				active={activePosition === space.index}
				effect={effectSpace === space.index ? motionEffect : earthFlyby && space.index === 0 ? 'earth' : 'none'}
			/>
		{/each}
		{#if layout !== 'mobile'}
			<div class="command-slot">{@render children?.()}</div>
		{/if}
	</div>
	<div class="token-layer" bind:this={tokenLayer} role="group" aria-label="Fleet ship positions">
		{#each players as player (player.id)}
			<div
				class="ship-token"
				data-ship={player.id}
				data-position={player.position}
				data-settled={settled}
				data-orbital={player.inBlackHole && player.position === 14}
				data-special={specialMotion?.playerId === player.id ? specialMotion.kind : undefined}
				role="img"
				aria-label={`${player.name}, sector ${player.position}`}
				style={tokenStyle(player)}
			>
				<div class="ship-token__special">
					<div class="ship-token__orbit"><ShipToken {player} orbital={player.inBlackHole && player.position === 14 && specialMotion?.kind !== 'capture'} /></div>
				</div>
			</div>
		{/each}
		{#if earthFlyby}
			{#key earthFlyby.id}
				<div class="earth-flyby-badge" data-earth-flyby={earthFlyby.id} style={earthBadgeStyle()} aria-hidden="true">
					<span>+{earthFlyby.amount} CR</span>
				</div>
			{/key}
		{/if}
	</div>
</div>

<style>
	.board-stage {
		position: relative;
		width: 100%;
		height: 100%;
		min-width: 0;
		min-height: 0;
		perspective: 1200px;
	}
	.perimeter-board {
		display: grid;
		grid-template-columns: repeat(8, minmax(0, 1fr));
		grid-template-rows: repeat(8, minmax(0, 1fr));
		gap: 4px;
		width: 100%;
		height: 100%;
		transform-style: preserve-3d;
	}
	.perimeter-board.mobile {
		grid-template-columns: repeat(5, minmax(0, 1fr));
		grid-template-rows: repeat(7, 7rem);
		height: auto;
		gap: 5px;
	}
	.command-slot {
		grid-column: 2 / 8;
		grid-row: 2 / 8;
		display: flex;
		min-width: 0;
		min-height: 0;
		perspective: 1000px;
	}
	.token-layer {
		position: absolute;
		inset: 0;
		pointer-events: none;
		transform-style: preserve-3d;
	}
	.ship-token {
		position: absolute;
		left: 0;
		top: 0;
		transition: transform var(--hop-duration, 160ms) ease-in-out;
		will-change: transform;
	}
	.board-stage.mobile .ship-token {
		transition-duration: var(--hop-duration, 160ms);
	}
	.ship-token__special,
	.ship-token__orbit {
		width: 100%;
		height: 100%;
		transform-style: preserve-3d;
	}
	.ship-token__special {
		position: relative;
	}
	.ship-token[data-special='warp'] .ship-token__special::after {
		content: '';
		position: absolute;
		inset: 15% -80% 15% 15%;
		background: linear-gradient(90deg, transparent, var(--signal-violet), var(--signal-ion), transparent);
		filter: blur(3px);
		opacity: 0.65;
		transform: translateZ(-8px) rotateZ(-12deg);
		animation: warp-trail var(--warp-duration) ease-in-out infinite;
	}
	.earth-flyby-badge {
		position: absolute;
		z-index: 4;
		pointer-events: none;
		color: var(--signal-mint);
		font-family: var(--font-mono);
		font-size: 0.78rem;
		font-weight: 700;
		letter-spacing: 0.06em;
		white-space: nowrap;
		text-shadow: 0 0 12px rgba(79, 227, 165, 0.45);
		transform-style: preserve-3d;
		animation: earth-flyby var(--earth-flyby-duration) cubic-bezier(0.2, 0.75, 0.25, 1) forwards;
	}
	.earth-flyby-badge span {
		display: block;
		padding: 0.25rem 0.4rem;
		border: 1px solid var(--signal-mint);
		background: rgba(6, 10, 19, 0.88);
		box-shadow: 0 5px 16px rgba(0, 0, 0, 0.45);
	}
	@keyframes warp-trail {
		0%, 100% { opacity: 0.15; transform: translateZ(-8px) scaleX(0.4) rotateZ(-12deg); }
		50% { opacity: 0.75; transform: translateZ(20px) scaleX(1.2) rotateZ(-12deg); }
	}
	@keyframes earth-flyby {
		0% { opacity: 0; transform: translate(-50%, -35%) rotateX(18deg) scale(0.8); }
		18% { opacity: 1; }
		100% { opacity: 0; transform: translate(-50%, -190%) rotateX(18deg) translateZ(50px) scale(1.05); }
	}
	@media (prefers-reduced-motion: reduce) {
		.ship-token {
			transition: none;
		}
		.earth-flyby-badge,
		.ship-token[data-special='warp'] .ship-token__special::after {
			animation: none;
		}
	}
</style>
