<script lang="ts">
	import { fade } from "svelte/transition";
	import type { Player, TurnPhase } from "$lib/engine/types";

	let {
		player,
		phase,
		reducedMotion,
	}: { player: Player; phase: TurnPhase; reducedMotion: boolean } = $props();
</script>

<div class="turn-handoff" aria-live="polite" aria-atomic="true" data-testid="turn-handoff" data-player={player.id}>
	{#key player.id}
		<span class="handoff-message" transition:fade={{ duration: reducedMotion ? 0 : 140 }}>
			<span class="handoff-dot" style:background={`var(--ship-${player.color})`} aria-hidden="true"></span>
			{#if phase.status === "victory"}
				Match complete · <strong>{player.name} wins</strong>
			{:else}
				{player.controller === "ai" ? "AI is playing" : "Pass to"} <strong>{player.name}</strong>
			{/if}
		</span>
	{/key}
</div>
