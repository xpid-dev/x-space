<script lang="ts">
	import { Coins, Rocket } from '@lucide/svelte';
	import { getSpace } from '$lib/engine/board';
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
		onBuy: () => void;
		onPass: () => void;
		isAiTurn?: boolean;
	}

	let { game, onBuy, onPass, isAiTurn = false }: Props = $props();

	let pending = $derived(game.pendingAction?.type === 'buy' ? game.pendingAction : null);
	let space = $derived(pending ? getSpace(pending.index) : null);
	let player = $derived(pending ? game.players.find((p) => p.id === pending.playerId) : undefined);
	let price = $derived(space && (space.kind === 'property' || space.kind === 'galaxy') ? space.price : 0);
</script>

<Dialog open={pending !== null} onOpenChange={() => {}}>
	<DialogContent
		showClose={false}
		data-testid="buy-dialog"
		onEscapeKeydown={(e) => e.preventDefault()}
		onInteractOutside={(e) => e.preventDefault()}
	>
		{#if pending && space && player}
			<DialogHeader>
				<DialogTitle class="flex items-center gap-2 text-xl">
					<Rocket class="h-5 w-5 text-cyan-300" /> Claim {space.name}
				</DialogTitle>
				<DialogDescription>
					{player.name} landed on unclaimed territory. Buy it for <strong class="text-cyan-200">{price} CR</strong>
					or pass — an Orbital Auction opens for the other pilots.
					{#if space.kind === 'property'}
						<span class="block mt-1">Base rent {space.rentTiers[0]} CR, doubling when you hold the full {space.colorGroup} pair.</span>
					{:else if space.kind === 'galaxy'}
						<span class="block mt-1">Galaxy rent scales with every Galaxy you own: {space.rentTiers.join(' / ')} CR.</span>
					{/if}
				</DialogDescription>
			</DialogHeader>
			<p class="flex items-center gap-2 text-sm text-slate-300">
				<Coins class="h-4 w-4 text-amber-300" /> {player.name} has {player.credits} CR
			</p>
			<DialogFooter>
				<Button variant="outline" class="min-h-11 flex-1 sm:flex-none" disabled={isAiTurn} data-testid="pass-property" onclick={onPass}>Pass</Button>
				<Button class="min-h-11 flex-1 sm:flex-none" disabled={isAiTurn || player.credits < price} data-testid="buy-property" onclick={onBuy}>
					Buy for {price} CR
				</Button>
			</DialogFooter>
		{/if}
	</DialogContent>
</Dialog>
