<script lang="ts">
	import { Crown, Trophy } from "@lucide/svelte";
	import { gameStore } from "$lib/stores/game.svelte";
	import { Button } from "$lib/components/ui/button";
	import { SHIP_COLORS } from "$lib/components/board/visuals";
	import ActionDialog from "./ActionDialog.svelte";
	import type { Player } from "$lib/engine/types";

	const winnerId = $derived(gameStore.winner);
	const game = $derived(gameStore.game);
	const winnerPlayer = $derived(
		game !== null && winnerId !== null ? game.players[winnerId] : null,
	);

	// Lags one step behind so the panel keeps its content while closing.
	let shown = $state<Player | null>(null);
	$effect(() => {
		if (winnerPlayer !== null) shown = winnerPlayer;
	});
</script>

<ActionDialog
	open={winnerId !== null}
	dismissible={false}
	testId="victory-modal"
	tone="victory"
	kicker="Mission Complete"
	title={shown ? `${shown.name} rules the sector` : "Victory"}
	description="Last pilot standing. Every rival fleet has been reduced to orbital debris."
>
	{#if shown}
		<div class="victory-crest" style="--ship: {SHIP_COLORS[shown.id]}">
			<Trophy class="victory-trophy" aria-hidden="true" />
			<Crown class="victory-crown" aria-hidden="true" />
		</div>
		<p class="victory-name" data-testid="victory-name">{shown.name}</p>
		<p class="victory-stats">
			{shown.credits.toLocaleString("en-US")}₡ in the vault ·
			{game?.players.length ?? 0}-pilot campaign
		</p>
	{/if}

	{#snippet footer()}
		<Button class="sm-action" onclick={gameStore.resetToSetup} data-testid="new-game-button">
			New Game
		</Button>
	{/snippet}
</ActionDialog>