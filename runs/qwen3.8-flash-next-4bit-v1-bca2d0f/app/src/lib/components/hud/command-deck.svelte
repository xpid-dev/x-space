<script lang="ts">
	import { Badge } from '$lib/components/ui/badge';
	import { Button } from '$lib/components/ui/button';
	import { Die } from '$lib/components/ui/dice';
	import SoundSwitch from './sound-switch.svelte';
	import GraphicsSwitch from './graphics-switch.svelte';
	import CardDraw from './card-draw.svelte';
	import EventLog from './event-log.svelte';
	import PlayerRoster from './player-roster.svelte';
	import TurnHandoff from './turn-handoff.svelte';
	import { isDoubles, rolledTotal } from '$lib/engine/game';
	import { liquidationDesk } from '$lib/engine/economy';
	import { spaceAtWrapped } from '$lib/engine/board';
	import { describeRoll, locationName } from '$lib/format';
	import type { Decision } from '$lib/engine/types';
	import type { GameSession } from '$lib/stores/game.svelte';
	import type { VisualSettings } from '$lib/stores/graphics.svelte';

	let {
		session,
		visuals,
		onsetup,
	}: {
		session: GameSession;
		visuals: VisualSettings;
		/** Back to the setup console (a replay, or after a finished match). */
		onsetup?: () => void;
	} = $props();

	const state = $derived(session.state);
	const dice = $derived(session.dice);
	const ship = $derived(session.activeShip);
	const trapped = $derived(Boolean(ship?.inBlackHole));
	const fuel = $derived(state.settings.fuelEscapeCost);

	/** Whatever the deck currently owes the acting crew (rent desk, buy or build). */
	const deal = $derived(state.decision?.kind === 'victory' ? null : state.decision);

	// Narrowed once here, so the markup can quote an offer without re-testing
	// which kind of offer it is.
	const wreck = $derived(state.decision?.kind === 'liquidation' ? state.decision : null);
	const rig = $derived(state.decision?.kind === 'build' ? state.decision : null);
	const raid = $derived(state.decision?.kind === 'takeover' ? state.decision : null);
	const deed = $derived(state.decision?.kind === 'purchase' ? state.decision : null);

	/** The crew waiting behind the active one, so the die has somewhere to go. */
	const successor = $derived(
		state.players[(state.currentPlayerIndex + 1) % state.players.length]?.id ?? '',
	);

	/** The two cheapest things a broke crew could still sell. */
	const deskLines = $derived(
		deal?.kind === 'liquidation'
			? liquidationDesk(state, deal.playerId)
					.slice(0, 2)
					.map((line) => `${line.label} +${line.refund} — sell or mortgage it.`)
			: [],
	);

	const winner = $derived(
		state.result === null
			? undefined
			: state.players.find((ship) => ship.id === (state.result?.winnerId ?? '')),
	);

	/** Buy button label: an offer is not a purchase until it is worth one. */
	function buyLabel(offer: Decision): string {
		if (offer.kind === 'build') return `Build ${offer.tier} · ${offer.cost} CR`;
		if (offer.kind === 'takeover') return `Buy Out ${offer.ownerId} · ${offer.price} CR`;
		if (offer.kind === 'purchase') {
			return `Buy ${spaceAtWrapped(offer.spaceIndex).name} · ${offer.price} CR`;
		}
		return 'Pay What Is Owed';
	}
</script>

<section
	class="panel flex h-full min-h-0 flex-col gap-2"
	data-testid="command-deck"
	aria-label="Command Deck"
>
	<header class="flex shrink-0 flex-wrap items-start justify-between gap-x-2 gap-y-1">
		<div class="min-w-0">
			<h2 class="flex items-center gap-1.5 text-[0.7rem] font-semibold uppercase tracking-[0.16em]">
				Command Deck
				<Badge variant="outline" class="px-1 py-0 text-[0.5rem]">{state.players.length} Pilots</Badge>
			</h2>
			<p class="truncate text-[0.5625rem] text-muted-foreground">
				Round {state.round} · {ship === undefined ? '—' : locationName(ship)} · no moves left
			</p>
		</div>
		<div class="flex shrink-0 flex-col items-end gap-1">
			<SoundSwitch audio={session.audio} class="self-end" />
			<GraphicsSwitch {visuals} class="self-end" />
			<div class="flex items-center gap-1.5">
				<button
					type="button"
					class="text-[0.5rem] uppercase tracking-[0.14em] text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
					data-action="replay"
					onclick={() => session.replay()}
				>
					Replay
				</button>
				<button
					type="button"
					class="text-[0.5rem] font-semibold uppercase tracking-[0.14em] text-primary underline-offset-2 hover:underline"
					data-action="new-game"
					onclick={() => onsetup?.()}
				>
					New Game
				</button>
			</div>
		</div>
	</header>

	<TurnHandoff state={state} class="shrink-0" />

	<CardDraw {session} class="shrink-0" />

	<div
		class="flex shrink-0 items-center justify-between gap-2 rounded-md border bg-secondary/40 px-2 py-1.5"
		data-testid="dice-readout"
		role="status"
		title={dice === null || ship === undefined ? '' : describeRoll(ship, dice.die1, dice.die2)}
		aria-label={dice === null || ship === undefined
			? ''
			: describeRoll(ship, dice.die1, dice.die2)}
	>
		<div class="flex items-center gap-1.5">
			{#if dice === null}
				<Die value={0} state="down" size="md" />
				<Die value={0} state="down" size="md" />
			{:else}
				<Die value={dice.die1} faces={dice.faces} size="md" />
				<Die value={dice.die2} faces={dice.faces} size="md" />
			{/if}
		</div>
		<p
			class="flex min-w-0 items-center justify-end gap-1 overflow-hidden text-right text-[0.625rem] text-muted-foreground"
		>
			{#if dice === null}
				Dice are cold. Roll to move {ship?.id ?? 'the crew'}.
			{:else}
				<span class="text-[0.95rem] font-semibold text-foreground">{rolledTotal(dice)}</span>
				{#if isDoubles(dice)}
					<Badge variant="outline" class="shrink-0 px-1 py-0 text-[0.5rem]">Doubles</Badge>
				{/if}
			{/if}
		</p>
	</div>

	{#if trapped}
		<p
			class="shrink-0 rounded-md border border-destructive/40 bg-destructive/10 px-2 py-1 text-[0.5625rem] uppercase tracking-[0.08em] text-destructive-foreground"
			data-testid="trapped-alert"
		>
			{ship?.id} is inside the Event Horizon. Roll doubles, burn {fuel} CR, or spend a Thrusters
			card.
		</p>
	{/if}

	{#if deal !== null}
		<div
			class="shrink-0 rounded-md border border-primary/40 bg-primary/10 px-2 py-1.5 text-[0.5625rem] leading-snug"
			data-testid="offer-panel"
			role="group"
			aria-label="Offer panel"
		>
			{#if wreck !== null}
				<p class="font-semibold text-destructive-foreground">
					Owes {wreck.debt} CR to {wreck.creditorId === '' ? 'the bank' : wreck.creditorId}.
				</p>
				{#each deskLines as line (line)}
					<p class="text-muted-foreground">{line}</p>
				{/each}
				{#if deskLines.length === 0}
					<p class="text-muted-foreground">Nothing left to sell: the debt dies with the turn.</p>
				{/if}
			{:else if rig !== null}
				<p class="text-muted-foreground">{rig.label}</p>
			{:else if raid !== null}
				<p class="text-muted-foreground">
					{spaceAtWrapped(raid.spaceIndex).name} is {raid.ownerId}'s planet. Hostile Takeover: buy
					it off them for {raid.price} CR (2× list) and put an Outpost on it next turn.
				</p>
			{:else if deed !== null}
				<p class="text-muted-foreground">
					{spaceAtWrapped(deed.spaceIndex).name} is in open orbit — take it up for {deed.price}
					CR.
				</p>
			{/if}
		</div>
	{/if}

	<div class="flex shrink-0 flex-wrap items-center gap-1.5" data-testid="action-deck">
		{#if state.phase === 'awaiting-roll'}
			{#if trapped}
				{#if session.holdsThrusters(ship?.id ?? '')}
					<Button
						size="sm"
						variant="secondary"
						class="h-8 flex-1 px-1 text-[0.625rem]"
						data-action="thrusters"
						onclick={() => session.thrusters()}
					>
						Burn Escape Thrusters
					</Button>
				{/if}
				<Button
					size="sm"
					variant="destructive"
					class="h-8 flex-1 px-1 text-[0.625rem]"
					data-action="pay-fuel"
					onclick={() => session.payFuel()}
				>
					Pay {fuel} CR
				</Button>
			{/if}
			<Button
				size="sm"
				class="h-8 flex-1 px-1 text-[0.625rem]"
				data-action="roll"
				onclick={() => session.roll()}
			>
				Roll Dice
			</Button>
		{:else if wreck !== null}
			<Button
				size="sm"
				class="h-8 flex-1 px-1 text-[0.625rem]"
				data-action="resolve"
				onclick={() => session.resolve()}
			>
				Raise & Pay
			</Button>
			<Button
				size="sm"
				variant="destructive"
				class="h-8 flex-1 px-1 text-[0.625rem]"
				data-action="bankrupt"
				onclick={() => session.giveUp()}
			>
				Give Up
			</Button>
		{:else if deal !== null}
			<Button
				size="sm"
				class="h-8 flex-1 px-1 text-[0.625rem]"
				data-action="resolve"
				onclick={() => session.resolve()}
			>
				{buyLabel(deal)}
			</Button>
			<Button
				size="sm"
				variant="secondary"
				class="h-8 flex-1 px-1 text-[0.625rem]"
				data-action="pass"
				onclick={() => session.pass()}
			>
				Pass
			</Button>
		{/if}
		{#if wreck === null}
			<Button
				size="sm"
				variant="secondary"
				class="h-8 flex-1 px-1 text-[0.625rem]"
				data-action="end-turn"
				onclick={() => session.handOver()}
			>
				End Turn
			</Button>
		{:else}
			<Button
				size="sm"
				variant="secondary"
				class="h-8 flex-1 px-1 text-[0.625rem]"
				data-action="skip-fly"
				onclick={() => session.handOver()}
			>
				Skip & Fly On
			</Button>
		{/if}
	</div>

	{#if state.result !== null}
		<div
			class="shrink-0 rounded-md border border-primary/40 bg-primary/10 px-2 py-1.5"
			data-testid="victory-modal"
			role="alertdialog"
			aria-labelledby="match-result"
		>
			<h3 id="match-result" class="text-[0.625rem] font-semibold uppercase tracking-[0.1em]">
				Match over
			</h3>
			<p class="mt-0.5 text-[0.5625rem] text-muted-foreground">
				{winner?.id} {winner?.name} wins on{' '}
				{state.result.reason === 'round-cap'
					? `net worth after ${state.settings.roundCap} rounds`
					: 'last crew standing'}
				.
			</p>
			<button
				type="button"
				class="mt-1 text-[0.5rem] uppercase tracking-[0.14em] text-primary underline-offset-2 hover:underline"
				data-action="new-match"
				onclick={() => onsetup?.()}
			>
				New Game
			</button>
		</div>
	{/if}

	<PlayerRoster {state} />

	<EventLog entries={state.log} />
</section>
