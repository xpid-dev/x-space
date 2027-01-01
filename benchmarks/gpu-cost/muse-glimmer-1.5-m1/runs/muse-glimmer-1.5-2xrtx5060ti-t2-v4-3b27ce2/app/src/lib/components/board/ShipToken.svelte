<script lang="ts">
	import { PLAYER_LIVERIES } from "$lib/engine/board";
	import type { Player } from "$lib/engine/types";

	let { player }: { player: Player } = $props();
	const FALLBACK: { name: string; hull: "vanguard"; color: string } = { name: "Vanguard", hull: "vanguard", color: "#4be1ff" };
	const livery = $derived(PLAYER_LIVERIES[player.livery] ?? FALLBACK);
</script>

<span class="ship-token flex h-full w-full items-center justify-center" role="img" aria-label="{livery.name} ship, {player.name}">
	{#if livery.hull === "vanguard"}
		<svg viewBox="0 0 40 40" class="h-full w-full drop-shadow-[0_3px_4px_rgba(0,0,0,0.7)]" aria-hidden="true">
			<polygon points="20,3 27,30 20,25 13,30" fill={livery.color} stroke="#060a13" stroke-width="1.5" />
			<polygon points="20,9 24,24 20,21 16,24" fill="#e9eefb" opacity="0.85" />
		</svg>
	{:else if livery.hull === "cassini"}
		<svg viewBox="0 0 40 40" class="h-full w-full drop-shadow-[0_3px_4px_rgba(0,0,0,0.7)]" aria-hidden="true">
			<circle cx="20" cy="20" r="9" fill="none" stroke={livery.color} stroke-width="2.5" />
			<circle cx="20" cy="20" r="4" fill={livery.color} />
			<line x1="20" y1="11" x2="20" y2="5" stroke={livery.color} stroke-width="2" />
			<line x1="20" y1="29" x2="20" y2="35" stroke={livery.color} stroke-width="2" />
		</svg>
	{:else if livery.hull === "helios"}
		<svg viewBox="0 0 40 40" class="h-full w-full drop-shadow-[0_3px_4px_rgba(0,0,0,0.7)]" aria-hidden="true">
			<rect x="6" y="15" width="10" height="10" rx="1" fill={livery.color} stroke="#060a13" />
			<rect x="24" y="15" width="10" height="10" rx="1" fill={livery.color} stroke="#060a13" />
			<polygon points="20,4 24,20 20,36 16,20" fill="#e9eefb" stroke="#060a13" />
			<circle cx="20" cy="20" r="3.5" fill={livery.color} />
		</svg>
	{:else}
		<svg viewBox="0 0 40 40" class="h-full w-full drop-shadow-[0_3px_4px_rgba(0,0,0,0.7)]" aria-hidden="true">
			<polygon points="20,3 33,11 33,27 20,35 7,27 7,11" fill={livery.color} stroke="#060a13" stroke-width="1.5" />
			<polygon points="20,9 28,14 28,24 20,29 12,24 12,14" fill="#060a13" opacity="0.55" />
			<circle cx="20" cy="19" r="3" fill="#e9eefb" />
		</svg>
	{/if}
</span>
