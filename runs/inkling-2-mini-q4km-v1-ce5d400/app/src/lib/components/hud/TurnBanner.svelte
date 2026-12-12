<script lang="ts">
	import ShipIcon from "$lib/components/ShipIcon.svelte";
	import { getActivePlayer, roundOf } from "$lib/engine/game";
	import type { GameState } from "$lib/engine/types";
	import { cn } from "$lib/utils";

	let { game }: { game: GameState } = $props();

	const active = $derived(getActivePlayer(game));
	const bannerKey = $derived(`${active.id}:${game.turn}`);

	let visible = $state(false);
	let lastKey = "";

	$effect(() => {
		const key = bannerKey;
		if (key === lastKey) return;
		lastKey = key;
		visible = true;
		const timer = setTimeout(() => (visible = false), 2800);
		return () => clearTimeout(timer);
	});
</script>

<div
	class={cn(
		"pointer-events-none fixed left-1/2 top-[88px] z-30 flex max-w-[92vw] -translate-x-1/2 items-center gap-2.5 rounded-full border px-4 py-2 shadow-lg backdrop-blur-md transition-[opacity,transform] duration-300 sm:top-3",
		visible ? "translate-y-0 opacity-100" : "-translate-y-3 opacity-0",
	)}
	role="status"
	aria-live="polite"
	data-testid="turn-banner"
	style={`border-color:${active.color}66;background-color:${active.color}1c;box-shadow:0 0 24px ${active.color}30;`}
>
	<span
		class="flex size-6 shrink-0 items-center justify-center rounded-full text-black/80"
		style={`background-color:${active.color}`}
	>
		<ShipIcon icon={active.icon} class="size-3.5" aria-hidden="true" />
	</span>
	<span class="truncate text-xs font-bold tracking-wide text-foreground">
		{active.name}
		<span class="font-medium text-muted-foreground">&nbsp;·&nbsp;Round {roundOf(game)}</span>
	</span>
</div>

<style>
	@media (prefers-reduced-motion: reduce) {
		[data-testid="turn-banner"] {
			transition: none;
		}
	}
</style>
