<script lang="ts">
	import { Button } from "$lib/components/ui/button";
	import { Trophy } from "@lucide/svelte";
	import { netWorth } from "$lib/engine/economy";
	import { game } from "$lib/stores/game.svelte";
	import ActionDialog from "./ActionDialog.svelte";

	// Forced dialog: the match is over — the only exit is a new match.
	const winner = $derived(game.winner);
	const byTurnLimit = $derived(game.state?.endReason === "turn-limit");
	const stats = $derived.by(() => {
		const w = winner;
		const state = game.state;
		if (!w || !state) return { estates: 0, worth: 0 };
		return {
			estates: Object.values(state.ownership).filter((own) => own.ownerId === w.id).length,
			worth: netWorth(state, w.id),
		};
	});
</script>

{#if winner}
	<ActionDialog
		open={game.gameOver}
		variant="victory"
		title="Victory"
		description={byTurnLimit
			? "The round clock ran out — the highest net worth takes the sector."
			: "Every rival ship is scrap. The sector answers to one crew."}
	>
		<div class="dialog-body">
			<div class="victory-wrap" style="--ship: var(--ship-{winner.colorIndex + 1})">
				<div class="victory-ship">
					<Trophy size="32px" aria-hidden="true" />
				</div>
				<p class="victory-name">{winner.name}</p>
			</div>
			<p class="victory-stats">
				{#if byTurnLimit}
					Net worth {stats.worth.toLocaleString("en-US")} cr · {stats.estates}
					{stats.estates === 1 ? "estate" : "estates"} held
				{:else}
					{winner.credits.toLocaleString("en-US")} cr in the bank · {stats.estates}
					{stats.estates === 1 ? "estate" : "estates"} held
				{/if}
			</p>
			<div class="dialog-actions">
				<Button class="dialog-btn" size="lg" onclick={() => game.quitToSetup()}>
					New Match
				</Button>
			</div>
		</div>
	</ActionDialog>
{/if}
