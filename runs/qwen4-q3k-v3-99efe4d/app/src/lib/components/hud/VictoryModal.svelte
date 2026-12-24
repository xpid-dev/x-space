<script lang="ts">
	import { Button } from "$lib/components/ui/button";
	import { Crown } from "@lucide/svelte";
	import { game } from "$lib/stores/game.svelte";
	import ActionDialog from "./ActionDialog.svelte";

	/**
	 * Terminal modal shown when the last non-bankrupt player remains. Rematch
	 * restarts the board with the same roster; New Setup returns to the setup
	 * screen. Non-dismissable — the only way out is one of the two buttons.
	 */
	const winnerId = $derived(game.state?.winnerId ?? null);
	const winner = $derived(game.state?.players[winnerId ?? 0] ?? null);
	const winnerColor = $derived(winner?.ship.color ?? "#38bdf8");
	const byLimit = $derived(game.state?.victoryBy === "round-limit");
</script>

<ActionDialog
	open={winnerId !== null}
	title={winner ? `${winner.name} wins!` : "Victory"}
	description={
		byLimit
			? "The Turn Limit closes the match — the highest net worth takes the sector."
			: "Every rival has gone bankrupt. The galaxy is yours."
	}
	testid="victory-modal"
>
	<div class="victory-body" style:color={winnerColor}>
		<Crown class="victory-trophy" aria-hidden="true" />
		<p class="victory-caption">{winner?.name ?? "Player"} controls the board.</p>
	</div>
	<div class="dialog-actions">
		<Button variant="outline" onclick={() => game.quit()} data-testid="new-setup">New Setup</Button>
		<Button onclick={() => game.rematch()} data-testid="rematch">Rematch</Button>
	</div>
</ActionDialog>