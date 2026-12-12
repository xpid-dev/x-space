<script lang="ts">
	import ShipIcon from '$lib/components/ShipIcon.svelte';
	import { Button } from '$lib/components/ui/button';
	import {
		Dialog,
		DialogContent,
		DialogDescription,
		DialogHeader,
		DialogTitle,
		DialogFooter,
	} from '$lib/components/ui/dialog';
	import { netWorth, TURN_LIMIT_ROUNDS, type MatchResult } from '$lib/engine/game';
	import type { GameState } from '$lib/engine/types';
	import { RotateCcw, Trophy, Eye } from '@lucide/svelte';

	let {
		result,
		game,
		onNewGame,
	}: {
		result: MatchResult;
		game: GameState;
		onNewGame: () => void;
	} = $props();

	let dismissed = $state(false);

	const winner = $derived(result.winner);
	const isNetWorth = $derived(result.kind === 'net-worth');
	const winnerNetWorth = $derived(netWorth(game, winner.id));
</script>

<Dialog open={!dismissed}>
	<DialogContent showClose={false} class="sm:max-w-md" data-testid="victory-dialog">
		<DialogHeader class="items-center text-center">
			<div class="mx-auto flex size-14 items-center justify-center rounded-full bg-amber-400/15 text-amber-300">
				<Trophy class="size-7" aria-hidden="true" />
			</div>
			<DialogTitle class="text-2xl font-black tracking-wide">Victory!</DialogTitle>
			<DialogDescription class="flex flex-col items-center gap-2">
				<span class="flex items-center gap-2 text-sm font-semibold text-foreground">
					<span
						class="inline-block size-3 rounded-full ring-1 ring-black/40"
						style={`background-color:${winner.color}`}
					></span>
					<ShipIcon icon={winner.icon} class="size-4" aria-hidden="true" />
					{winner.name}
					{#if isNetWorth}
						leads on net worth
					{:else}
						is the last ship standing
					{/if}
				</span>
				<span class="text-xs text-muted-foreground">
					{#if isNetWorth}
						Turn Limit: {TURN_LIMIT_ROUNDS} rounds · {winnerNetWorth} CR net worth (credits + property value)
					{:else}
						Completed in {game.turn} turns · {winner.credits} CR
					{/if}
				</span>
			</DialogDescription>
		</DialogHeader>

		<DialogFooter class="flex-row-reverse justify-center gap-2 sm:justify-center">
			<Button type="button" variant="outline" onclick={() => (dismissed = true)} data-testid="victory-inspect-button">
				<Eye class="size-4" aria-hidden="true" />
				Inspect board
			</Button>
			<Button type="button" onclick={onNewGame} data-testid="victory-new-game-button">
				<RotateCcw class="size-4" aria-hidden="true" />
				New Game
			</Button>
		</DialogFooter>
	</DialogContent>
</Dialog>
