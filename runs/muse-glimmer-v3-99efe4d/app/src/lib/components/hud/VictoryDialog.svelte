<script lang="ts">
	import {
		Dialog,
		DialogContent,
		DialogDescription,
		DialogFooter,
		DialogHeader,
		DialogTitle,
	} from "$lib/components/ui/dialog";
	import { Button } from "$lib/components/ui/button";
	import type { Player } from "$lib/engine/types";
	import { Crown, RotateCcw, Trophy } from "@lucide/svelte";

	interface Props {
		winner: Player | null;
		/** Why the match ended: last captain standing, or Turn Limit after 20 rounds. */
		reason?: "last-standing" | "turn-limit";
		netWorth?: number | null;
		onNewMatch: () => void;
	}

	let { winner, reason = "last-standing", netWorth = null, onNewMatch }: Props = $props();

	// Mandatory dialog: only New Match clears the winner state, so the `ignore`
	// behaviors on DialogContent below stop Escape/overlay clicks from
	// locally closing the panel while a winner stands.
</script>

<Dialog open={winner !== null}>
	<DialogContent
		showClose={false}
		class="text-center"
		escapeKeydownBehavior="ignore"
		interactOutsideBehavior="ignore"
		aria-label="Victory"
	>
		<DialogHeader class="items-center">
			<Trophy class="h-10 w-10 text-amber-300" />
			<DialogTitle class="text-2xl">Victory!</DialogTitle>
			<DialogDescription>
				{#if winner}
					{#if reason === "turn-limit"}
						After 20 rounds, {winner.name} has the highest net worth{#if netWorth !== null} (¢{netWorth}){/if}.
					{:else}
						{winner.name} is the last captain standing, with ¢{winner.credits} in the treasury.
					{/if}
				{/if}
			</DialogDescription>
		</DialogHeader>
		{#if winner}
			<div
				class="mx-auto flex h-16 w-16 items-center justify-center rounded-full border-2 border-background text-2xl font-black text-black shadow-lg"
				style="background-color: {winner.color};"
			>
				{winner.name.charAt(0)}
			</div>
			<p class="flex items-center justify-center gap-2 font-semibold" style="color: {winner.color}">
				<Crown class="h-5 w-5" /> {winner.name} wins the galaxy
			</p>
		{/if}
		<DialogFooter class="sm:justify-center">
			<Button class="min-h-11 w-full sm:w-auto" onclick={onNewMatch}>
				<RotateCcw class="h-4 w-4" /> New Match
			</Button>
		</DialogFooter>
	</DialogContent>
</Dialog>
