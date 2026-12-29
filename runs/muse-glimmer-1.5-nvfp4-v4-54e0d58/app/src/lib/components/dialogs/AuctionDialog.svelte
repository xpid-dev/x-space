<script lang="ts">
	import { Coins, Gavel, Rocket } from '@lucide/svelte';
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
		onBid: (amount?: number) => void;
		onDropOut: () => void;
		/** True when the current bidder is an AI Pilot. */
		bidderIsAi?: boolean;
	}

	let { game, onBid, onDropOut, bidderIsAi = false }: Props = $props();

	let pending = $derived(game.pendingAction?.type === 'auction' ? game.pendingAction : null);
	let space = $derived(pending ? getSpace(pending.index) : null);
	let bidder = $derived(pending ? game.players.find((p) => p.id === pending.currentBidderId) : undefined);
	let highBidder = $derived(
		pending?.highBidderId !== null && pending?.highBidderId !== undefined
			? game.players.find((p) => p.id === pending.highBidderId)
			: undefined,
	);
	let nextMin = $derived(pending ? (pending.currentBid === 0 ? pending.openingBid : pending.currentBid + pending.increment) : 0);
	let price = $derived(space && (space.kind === 'property' || space.kind === 'galaxy') ? space.price : 0);
	let customAmount = $state('');

	function submitCustom() {
		const amount = Number.parseInt(customAmount, 10);
		if (Number.isInteger(amount) && amount >= nextMin) onBid(amount);
	}
</script>

<Dialog open={pending !== null} onOpenChange={() => {}}>
	<DialogContent
		showClose={false}
		data-testid="auction-dialog"
		onEscapeKeydown={(e) => e.preventDefault()}
		onInteractOutside={(e) => e.preventDefault()}
	>
		{#if pending && space && bidder}
			<DialogHeader>
				<DialogTitle class="flex items-center gap-2 text-xl">
					<Gavel class="h-5 w-5 text-amber-300" /> Orbital Auction — {space.name}
				</DialogTitle>
				<DialogDescription>
					{bidder.name} is bidding. List price {price} CR · opening bid {pending.openingBid} CR · increment {pending.increment} CR.
					{#if space.kind === 'property'}
						<span class="block mt-1">Base rent {space.rentTiers[0]} CR, doubling when you hold the full {space.colorGroup} pair.</span>
					{:else if space.kind === 'galaxy'}
						<span class="block mt-1">Galaxy rent scales with every Galaxy you own: {space.rentTiers.join(' / ')} CR.</span>
					{/if}
				</DialogDescription>
			</DialogHeader>
			<p class="flex flex-wrap items-center gap-2 text-sm text-slate-300">
				<Coins class="h-4 w-4 text-amber-300" />
				{#if highBidder}
					Current bid: <strong class="text-cyan-200">{pending.currentBid} CR</strong> by {highBidder.name}
				{:else}
					No bids yet — next minimum: <strong class="text-cyan-200">{nextMin} CR</strong>
				{/if}
				<span>· {bidder.name} has {bidder.credits} CR</span>
			</p>
			<p class="text-xs text-slate-400">
				Still in: {pending.activeBidders.map((id) => game.players.find((p) => p.id === id)?.name ?? `Player ${id + 1}`).join(', ')}
			</p>
			{#if bidder.id === pending.highBidderId}
				<p class="text-sm text-amber-200">You are the high bidder — you win if everyone else drops out.</p>
			{/if}
			<div class="flex gap-2">
				<input
					class="min-h-11 min-w-0 flex-1 rounded-md border border-cyan-300/30 bg-slate-900 px-3 text-sm text-white"
					type="number"
					min={nextMin}
					step={pending.increment}
					placeholder="Custom bid (min {nextMin})"
					bind:value={customAmount}
					data-testid="auction-bid-amount"
					disabled={bidderIsAi || bidder.id === pending.highBidderId}
					aria-label="Custom bid amount"
				/>
				<Button
					class="min-h-11 shrink-0"
					variant="secondary"
					disabled={bidderIsAi || bidder.id === pending.highBidderId}
					data-testid="auction-bid-submit"
					onclick={submitCustom}
				>
					Bid
				</Button>
			</div>
			<DialogFooter>
				<Button
					variant="outline"
					class="min-h-11 flex-1 sm:flex-none"
					disabled={bidderIsAi || bidder.id === pending.highBidderId}
					data-testid="auction-drop"
					onclick={onDropOut}
				>
					Drop Out
				</Button>
				<Button
					class="min-h-11 flex-1 sm:flex-none"
					disabled={bidderIsAi || bidder.credits < nextMin}
					data-testid="auction-bid"
					onclick={() => onBid(nextMin)}
				>
					<Rocket class="mr-1 h-4 w-4" /> Bid {nextMin} CR
				</Button>
			</DialogFooter>
		{/if}
	</DialogContent>
</Dialog>
