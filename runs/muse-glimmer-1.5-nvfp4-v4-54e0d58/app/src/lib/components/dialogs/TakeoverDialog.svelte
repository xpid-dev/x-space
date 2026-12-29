<script lang="ts">
	import { Coins, Handshake } from '@lucide/svelte';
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

	let pending = $derived(game.pendingAction?.type === 'takeover' ? game.pendingAction : null);
	let space = $derived(pending ? getSpace(pending.index) : null);
	let buyer = $derived(pending ? game.players.find((p) => p.id === pending.playerId) : undefined);
	let seller = $derived(pending ? game.players.find((p) => p.id === pending.creditorId) : undefined);
</script>

<Dialog open={pending !== null} onOpenChange={() => {}}>
	<DialogContent
		showClose={false}
		data-testid="takeover-dialog"
		onEscapeKeydown={(e) => e.preventDefault()}
		onInteractOutside={(e) => e.preventDefault()}
	>
		{#if pending && space && buyer && seller}
			<DialogHeader>
				<DialogTitle class="flex items-center gap-2 text-xl">
					<Handshake class="h-5 w-5 text-amber-300" /> Hostile Takeover: {space.name}
				</DialogTitle>
				<DialogDescription>
					{buyer.name} landed on {seller.name}&rsquo;s un-upgraded {space.name}. Buy it out for
					<strong class="text-amber-200">{pending.amount} CR</strong> (2× the {space.kind === 'property' ? space.price : 0} CR base price).
					Passing concedes the landing — no rent owed either way.
				</DialogDescription>
			</DialogHeader>
			<p class="flex items-center gap-2 text-sm text-slate-300">
				<Coins class="h-4 w-4 text-amber-300" /> {buyer.name} has {buyer.credits} CR
			</p>
			<DialogFooter>
				<Button variant="outline" class="min-h-11 flex-1 sm:flex-none" disabled={isAiTurn} data-testid="takeover-pass" onclick={onPass}>Pass</Button>
				<Button class="min-h-11 flex-1 sm:flex-none" disabled={isAiTurn || buyer.credits < pending.amount} data-testid="takeover-buy" onclick={onBuy}>
					Take over for {pending.amount} CR
				</Button>
			</DialogFooter>
		{/if}
	</DialogContent>
</Dialog>
