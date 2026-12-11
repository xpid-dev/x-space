<script lang="ts">
	import Hourglass from '@lucide/svelte/icons/hourglass';
	import Trophy from '@lucide/svelte/icons/trophy';
	import { Button } from '$lib/components/ui/button';
	import {
		Content,
		Description,
		Footer,
		Header,
		Root as Dialog,
		Title,
	} from '$lib/components/ui/dialog';
	import { computeNetWorth } from '$lib/engine/game';
	import { gameState, newGame, openSetup } from '$lib/stores/game.svelte';

	const state = $derived(gameState());
	const open = $derived(state.winner !== null);
	const winner = $derived(state.winner !== null ? state.players[state.winner] : null);
	const byTurnLimit = $derived(state.endingReason === 'turn-limit');
	const winnerWorth = $derived(state.winner !== null ? computeNetWorth(state, state.winner) : 0);
</script>

<!-- Victory screen — shown when the match is decided. Non-dismissible. -->
<Dialog {open} onOpenChange={() => {}}>
	<Content
		showClose={false}
		class="max-w-sm text-center"
		data-testid="victory-dialog"
		data-winner={winner?.id ?? ''}
		data-ending={state.endingReason ?? ''}
	>
		<div class="flex flex-col items-center gap-3 py-2">
			<span
				class="flex size-14 items-center justify-center rounded-full bg-primary/15 text-primary"
				aria-hidden="true"
			>
				{#if byTurnLimit}
					<Hourglass class="size-7" />
				{:else}
					<Trophy class="size-7" />
				{/if}
			</span>
			<Title class="text-2xl tracking-tight uppercase">Victory</Title>
			{#if winner}
				<Description class="text-base text-foreground">
					{#if byTurnLimit}
						The 20-round limit has expired — {winner.name} commands the sector with the
						highest net worth ({winnerWorth}¢).
					{:else}
						{winner.name} is the last commander standing and controls the sector!
					{/if}
				</Description>
			{/if}
		</div>
		<Footer class="sm:justify-center">
			<Button variant="outline" onclick={openSetup} data-testid="victory-setup-button">
				Mission Setup
			</Button>
			<Button onclick={() => newGame(state.playerCount)} data-testid="victory-new-game-button">
				New Game
			</Button>
		</Footer>
	</Content>
</Dialog>