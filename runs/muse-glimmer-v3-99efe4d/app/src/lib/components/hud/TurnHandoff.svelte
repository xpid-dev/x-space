<script lang="ts">
	import ShipIcon from "$lib/components/board/ShipIcon.svelte";
	import type { Player } from "$lib/engine/types";
	import { onMount } from "svelte";

	interface Props {
		player: Player;
		/** Monotonic turn sequence — re-keying remounts and restarts the banner. */
		sequence: number;
		round?: number;
		onDone: () => void;
	}

	let { player, sequence, round, onDone }: Props = $props();
	let leaving = $state(false);

	onMount(() => {
		const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
		const hold = reduced ? 1400 : 1700;
		const fade = reduced ? 0 : 300;
		let t2: ReturnType<typeof setTimeout> | undefined;
		const t1 = setTimeout(() => {
			leaving = true;
			t2 = setTimeout(onDone, fade);
		}, hold);
		return () => {
			clearTimeout(t1);
			if (t2) clearTimeout(t2);
		};
	});
</script>

<!-- Non-intrusive: pointer-events-none, docked above the board, never
     covering tiles or primary controls. Entrance/exit keyframes live
     in app.css (handoff-in / handoff-out), reduced-motion disabled. -->
<div
	class="pointer-events-none absolute inset-x-0 top-2 z-40 flex justify-center px-3 sm:top-3"
	role="status"
	aria-live="polite"
>
	<div
		class="handoff-banner flex min-h-11 items-center gap-2.5 rounded-full border px-4 py-2 shadow-2xl"
		data-leaving={leaving || undefined}
		style="background-color: {player.color}; color: #000; border-color: rgba(255,255,255,.55);"
	>
		<ShipIcon icon={player.icon} class="h-5 w-5" />
		<span class="text-sm font-black tracking-wide uppercase sm:text-base">
			{player.name} — your turn
		</span>
		{#if round}
			<span class="rounded-full bg-black/25 px-2 py-0.5 text-xs font-bold">Round {round}</span>
		{/if}
	</div>
</div>
