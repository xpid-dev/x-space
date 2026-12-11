<script lang="ts">
	import type { PlayerColor } from '$lib/engine/types';
	import { gameState } from '$lib/stores/game.svelte';
	import { cn } from '$lib/utils';
	import ShipGlyph from './ShipGlyph.svelte';

	const game = $derived(gameState());
	const active = $derived(game.players[game.currentPlayerIndex]);

	const TOKEN_DOT: Record<PlayerColor, string> = {
		cyan: 'bg-cyan-400',
		amber: 'bg-amber-400',
		fuchsia: 'bg-fuchsia-400',
		emerald: 'bg-emerald-400',
	};

	/** Seat the banner was last shown for; -1 before the first observation. */
	let shownFor = $state(-1);
	let visible = $state(false);
	let timer: ReturnType<typeof setTimeout> | undefined;

	$effect(() => {
		// Touch reactive dependencies so the effect re-runs on turn changes.
		const index = game.currentPlayerIndex;
		const gameOver = game.winner !== null;
		if (index === shownFor) return;
		const firstObservation = shownFor === -1;
		shownFor = index;
		if (firstObservation || gameOver) return;
		// Hotseat handoff: announce the new commander, then fade out.
		visible = true;
		clearTimeout(timer);
		timer = setTimeout(() => {
			visible = false;
		}, 2600);
		return;
	});

	$effect(() => {
		// Cleanup: never leave a dangling timer behind on unmount.
		return () => clearTimeout(timer);
	});
</script>

{#if visible}
	<div
		class="pointer-events-none fixed top-3 left-1/2 z-50 -translate-x-1/2"
		role="status"
		aria-live="polite"
	>
		<div
			class="turn-handoff-banner flex items-center gap-2.5 rounded-full border border-ring/50 bg-card/95 px-4 py-2 shadow-lg shadow-black/40 backdrop-blur"
			data-testid="turn-handoff"
			data-player={active.id}
		>
			<span class={cn('size-2.5 shrink-0 rounded-full', TOKEN_DOT[active.color])} aria-hidden="true"></span>
			<ShipGlyph icon={active.icon} class="size-4 shrink-0 text-foreground/80" />
			<span class="text-sm font-semibold tracking-tight whitespace-nowrap">
				{active.name} — your move!
			</span>
		</div>
	</div>
{/if}

<style>
	.turn-handoff-banner {
		animation: handoff-drop 320ms ease-out;
	}

	@keyframes handoff-drop {
		from {
			opacity: 0;
			transform: translateY(-0.5rem);
		}
		to {
			opacity: 1;
			transform: translateY(0);
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.turn-handoff-banner {
			animation: none;
		}
	}
</style>