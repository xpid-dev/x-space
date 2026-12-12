<script lang="ts">
	import { ChevronRight, Orbit } from '@lucide/svelte';
	import ShipGlyph from '$lib/components/board/ShipGlyph.svelte';
	import { PLAYER_HEX } from '$lib/components/board/theme';
	import { getActivePlayer } from '$lib/engine/game';
	import type { GameState } from '$lib/engine/types';

	let { state: gameState }: { state: GameState } = $props();

	let visible = $state(false);
	let seenKey = '';
	let timer: ReturnType<typeof setTimeout> | null = null;

	let active = $derived(getActivePlayer(gameState));

	$effect(() => {
		const key = `${gameState.status}:${gameState.currentPlayerIndex}:${gameState.turn}:${gameState.round}`;
		if (key === seenKey) return;
		seenKey = key;

		if (gameState.status !== 'playing') {
			visible = false;
			return;
		}

		visible = true;
		if (timer) clearTimeout(timer);
		timer = setTimeout(() => {
			visible = false;
			timer = null;
		}, 3200);

		return () => {
			if (timer) {
				clearTimeout(timer);
				timer = null;
			}
		};
	});
</script>

<div
	class={['turn-banner', { 'turn-banner-visible': visible }]}
	style:--ship={PLAYER_HEX[active.color]}
	data-testid="turn-banner"
	data-player-id={active.id}
	aria-live="polite"
	aria-hidden={visible ? undefined : 'true'}
>
	<span class="banner-ship" aria-hidden="true">
		<ShipGlyph icon={active.icon} size={16} strokeWidth={2.1} />
	</span>
	<div class="banner-copy">
		<span class="banner-kicker">Round {gameState.round} · Turn {gameState.turn}</span>
		<span class="banner-name" data-testid="turn-banner-name">{active.name}</span>
	</div>
	<span class="banner-cta">
		Your turn
		<ChevronRight size={13} strokeWidth={2.4} aria-hidden="true" />
	</span>
	<Orbit class="banner-orbit" size={44} strokeWidth={0.8} aria-hidden="true" />
</div>

<style>
	.turn-banner {
		position: fixed;
		top: clamp(0.6rem, 1.6vw, 1.15rem);
		left: calc(50% + var(--banner-shift, 0px));
		z-index: 60;
		display: flex;
		max-width: min(92vw, 26rem);
		align-items: center;
		gap: 0.55rem;
		overflow: hidden;
		padding: 0.5rem 0.75rem 0.5rem 0.55rem;
		border: 1px solid color-mix(in srgb, var(--ship) 45%, rgb(148 163 184 / 0.2));
		border-radius: 999px;
		background:
			linear-gradient(100deg, color-mix(in srgb, var(--ship) 16%, transparent), transparent 58%),
			rgb(6 12 24 / 0.94);
		box-shadow:
			0 18px 45px -18px rgb(0 0 0 / 0.9),
			0 0 0 1px color-mix(in srgb, var(--ship) 14%, transparent) inset;
		color: #f8fafc;
		opacity: 0;
		pointer-events: none;
		transform: translate(-50%, -0.6rem) scale(0.97);
		transition:
			opacity 220ms ease,
			transform 260ms cubic-bezier(0.22, 1, 0.36, 1);
	}

	.turn-banner-visible {
		opacity: 1;
		transform: translate(-50%, 0) scale(1);
	}

	.banner-ship {
		display: grid;
		width: 1.85rem;
		aspect-ratio: 1;
		flex: none;
		place-items: center;
		border: 1px solid color-mix(in srgb, var(--ship) 55%, #0f172a);
		border-radius: 999px;
		background: radial-gradient(circle, color-mix(in srgb, var(--ship) 36%, #0f172a), #070d1b 72%);
		color: color-mix(in srgb, var(--ship) 78%, #ffffff);
	}

	.banner-copy {
		display: flex;
		min-width: 0;
		flex-direction: column;
		gap: 0.02rem;
	}

	.banner-kicker {
		color: #93a4ba;
		font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
		font-size: 0.46rem;
		font-weight: 600;
		letter-spacing: 0.07em;
		text-transform: uppercase;
	}

	.banner-name {
		overflow: hidden;
		font-size: 0.82rem;
		font-weight: 750;
		line-height: 1.1;
		letter-spacing: -0.015em;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.banner-cta {
		display: inline-flex;
		flex: none;
		align-items: center;
		gap: 0.05rem;
		margin-left: 0.35rem;
		padding: 0.18rem 0.45rem;
		border-radius: 999px;
		background: color-mix(in srgb, var(--ship) 18%, transparent);
		color: color-mix(in srgb, var(--ship) 82%, #ffffff);
		font-size: 0.5rem;
		font-weight: 700;
		letter-spacing: 0.03em;
		text-transform: uppercase;
	}

	:global(.banner-orbit) {
		position: absolute;
		right: -0.7rem;
		color: color-mix(in srgb, var(--ship) 24%, transparent);
		pointer-events: none;
	}

	@media (prefers-reduced-motion: reduce) {
		.turn-banner {
			transition: opacity 120ms linear;
			transform: translate(-50%, 0);
		}
	}
</style>
