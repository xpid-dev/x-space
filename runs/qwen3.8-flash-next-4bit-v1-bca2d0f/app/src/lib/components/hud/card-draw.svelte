<script lang="ts">
	import { Badge } from '$lib/components/ui/badge';
	import { spaceAtWrapped } from '$lib/engine/board';
	import { cardById, cardText } from '$lib/engine/cards';
	import { shipClassName } from '$lib/engine/ships';
	import type { GameSession } from '$lib/stores/game.svelte';
	import { cn } from '$lib/utils';

	/**
	 * The card a roll drew, presented as a card in the top-left of the board: the
	 * pile it came from, the turn it was drawn, and what it did to the crew that
	 * drew it — quoted from the engine, so the credits and distances in the copy
	 * are the credits and distances that actually moved.
	 *
	 * It is `aria-hidden` on purpose, because a panel that speaks is a panel that
	 * must be dismissed before play can continue, and the pilot reading this shares
	 * one screen with everybody else. The same sentence is therefore repeated
	 * verbatim in a live region underneath it, which assistive tech announces
	 * once, quietly, while the die stays where it was.
	 */
	let { session, class: className }: { session: GameSession; class?: string } = $props();

	const game = $derived(session.state);
	const drawn = $derived(game.lastCard);
	const card = $derived(drawn === null ? undefined : cardById(drawn.id));
	const pilot = $derived(game.players.find((ship) => ship.id === (drawn?.playerId ?? '')));
</script>

{#if drawn !== null && drawn !== undefined && card !== undefined && pilot !== undefined}
	<div
		class={cn(
			'pointer-events-none flex shrink-0 select-none flex-col gap-1 rounded-md border border-primary/40 bg-card px-2 py-1.5',
			className,
		)}
		data-testid="card-draw"
		data-card={card.id}
		aria-hidden="true"
	>
		<div class="flex items-baseline justify-between gap-2">
			<span class="text-[0.5rem] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
				{card.deck === 'anomaly' ? 'Cosmic Anomaly' : 'Subspace Transmission'}
			</span>
			<Badge variant="outline" class="px-1 py-0 text-[0.4375rem]">Turn {drawn.turn}</Badge>
		</div>
		<h3 class="text-[0.6875rem] font-semibold leading-snug">{card.name}</h3>
		<p class="text-[0.5625rem] leading-snug text-muted-foreground">
			Drawn by {drawn.playerId} · {pilot.name} ({pilot.role}, {shipClassName(pilot.shipClass)} in
			{pilot.hue}) over {spaceAtWrapped(pilot.position).name}.
		</p>
		<p class="border-t border-border pt-1 text-[0.5625rem] leading-snug" data-testid="card-effect">
			{cardText(game, card, drawn.playerId)}
		</p>
		{#if card.keepable === true}
			<p class="text-[0.5625rem] leading-snug text-muted-foreground">
				Kept in {drawn.playerId}'s hand until it is spent — the command deck spends it for a
				free escape from the Event Horizon.
			</p>
		{/if}

		<!-- The same facts, once more for assistive tech, so a screen reader is
		     never left behind by a card a sighted pilot has already skimmed. -->
		<p class="sr-only" role="status" aria-live="polite">
			{card.deck === 'anomaly' ? 'Cosmic Anomaly' : 'Subspace Transmission'}: {card.name}.
			{cardText(game, card, drawn.playerId)}
		</p>
	</div>
{/if}
