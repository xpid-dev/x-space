<script lang="ts">
	import { Trophy } from '@lucide/svelte';
	import type { GameState } from '$lib/engine/types';
	import { Button } from '$lib/components/ui/button';
	import {
		Dialog,
		DialogContent,
		DialogDescription,
		DialogFooter,
		DialogHeader,
		DialogTitle,
	} from '$lib/components/ui/dialog';

	interface Props {
		game: GameState;
		onRestart: () => void;
	}

	let { game, onRestart }: Props = $props();
	let winner = $derived(game.winnerId === null ? undefined : game.players.find((p) => p.id === game.winnerId));
</script>

<Dialog open={game.winnerId !== null} onOpenChange={() => {}}>
	<DialogContent
		showClose={false}
		data-testid="victory-dialog"
		onEscapeKeydown={(e) => e.preventDefault()}
		onInteractOutside={(e) => e.preventDefault()}
	>
		{#if winner}
			<DialogHeader class="text-center">
				<div class="mx-auto mb-2 flex h-16 w-16 items-center justify-center rounded-full border border-amber-300/40 bg-amber-400/10">
					<Trophy class="h-8 w-8 text-amber-300" />
				</div>
				<DialogTitle class="text-3xl font-black tracking-tight">
					<span style="color: {winner.color}">{winner.name}</span> wins!
				</DialogTitle>
				<DialogDescription class="text-base">
					Last fleet standing with {winner.credits} CR. The galaxy bows to {winner.name}.
				</DialogDescription>
			</DialogHeader>
			<DialogFooter>
				<Button class="min-h-12 w-full text-base font-bold" data-testid="new-game" onclick={onRestart}>
					New Game
				</Button>
			</DialogFooter>
		{/if}
	</DialogContent>
</Dialog>
