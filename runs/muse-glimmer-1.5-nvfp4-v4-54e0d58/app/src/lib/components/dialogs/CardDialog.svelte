<script lang="ts">
	import { Coins, Hand, MoveRight, Sparkles, TrendingDown, TrendingUp, Worm } from '@lucide/svelte';
	import { getCardDefinition, type CardEffect } from '$lib/engine/cards';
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
		onDismiss: () => void;
		isAiTurn?: boolean;
	}

	let { game, onDismiss, isAiTurn = false }: Props = $props();

	let pending = $derived(game.pendingAction?.type === 'card' ? game.pendingAction : null);
	let card = $derived(pending ? getCardDefinition(pending.cardId) : null);
	let player = $derived(pending ? game.players.find((p) => p.id === pending.playerId) : undefined);

	function effectIcon(effect: CardEffect) {
		switch (effect.kind) {
			case 'collect':
			case 'collect-from-each':
				return TrendingUp;
			case 'pay':
			case 'pay-per-outpost':
				return TrendingDown;
			case 'send-black-hole':
				return Worm;
			case 'keep':
				return Hand;
			case 'move-to':
			case 'move-forward':
			case 'move-back':
				return MoveRight;
		}
	}
</script>

<Dialog open={pending !== null} onOpenChange={() => {}}>
	<DialogContent
		showClose={false}
		data-testid="card-dialog"
		onEscapeKeydown={(e) => e.preventDefault()}
		onInteractOutside={(e) => e.preventDefault()}
	>
		{#if pending && card && player}
			{@const Icon = effectIcon(card.effect)}
			<DialogHeader>
				<p class="text-xs font-black tracking-[0.25em] uppercase {pending.deck === 'cosmic-anomaly' ? 'text-amber-300' : 'text-cyan-300'}">
					{pending.deck === 'cosmic-anomaly' ? 'Cosmic Anomaly' : 'Subspace Transmission'}
				</p>
				<DialogTitle class="flex items-center gap-2 text-xl">
					<Icon class="h-5 w-5 {pending.deck === 'cosmic-anomaly' ? 'text-amber-300' : 'text-cyan-300'}" />
					{card.name}
				</DialogTitle>
				<DialogDescription>
					<span class="block text-sm italic text-slate-400">{card.flavor}</span>
					{card.description}
				</DialogDescription>
			</DialogHeader>
			<p class="flex items-center gap-2 text-sm text-slate-300">
				<Coins class="h-4 w-4 text-amber-300" /> {player.name} has {player.credits} CR
				{#if card.effect.kind === 'keep'}
					<Sparkles class="ml-1 h-4 w-4 text-cyan-300" />
					<span class="text-cyan-200">Kept in hand</span>
				{/if}
			</p>
			<DialogFooter>
				<Button class="min-h-11 w-full" disabled={isAiTurn} data-testid="dismiss-card" onclick={onDismiss}>Onward</Button>
			</DialogFooter>
		{/if}
	</DialogContent>
</Dialog>
