<script lang="ts">
	import { Compass, Orbit, Radar, Rocket, Satellite, Star } from '@lucide/svelte';
	import type { GameState, ShipIcon } from '$lib/engine/types';

	interface Props {
		game: GameState;
	}

	let { game }: Props = $props();

	const ICONS: Record<ShipIcon, typeof Rocket> = {
		rocket: Rocket,
		satellite: Satellite,
		orbit: Orbit,
		star: Star,
		radar: Radar,
		compass: Compass,
	};

	let active = $derived(game.players[game.currentPlayerIndex]);
	let visible = $state(false);
	let timer: ReturnType<typeof setTimeout> | undefined;

	// Show on mount (player 0) and on every turn change, then fade away.
	$effect(() => {
		void game.currentPlayerIndex;
		if (game.winnerId !== null) {
			visible = false;
			return;
		}
		visible = true;
		clearTimeout(timer);
		timer = setTimeout(() => {
			visible = false;
		}, 2500);
		return () => clearTimeout(timer);
	});
</script>

<!-- Reserved strip above the board: the banner lives in layout flow, so it
     never overlays (and hides) perimeter tiles. Height stays constant while
     hidden, so the board does not jump when the banner fades. -->
<div class="flex h-12 shrink-0 items-center justify-center bg-slate-950 px-2 sm:h-14">
	{#if visible && active}
		{@const Icon = ICONS[active.icon]}
		<div
			class="turn-banner pointer-events-none flex items-center gap-2 rounded-full border border-white/30 px-4 py-2 text-sm font-black whitespace-nowrap text-slate-950 shadow-[0_0_24px_rgba(34,211,238,0.35)]"
			style="background-color: {active.color}"
			data-testid="turn-banner"
			role="status"
			aria-live="polite"
		>
			<Icon class="h-4 w-4" />
			{active.name}&rsquo;s turn
		</div>
	{/if}
</div>
