<script lang="ts">
	import { Badge } from '$lib/components/ui/badge';
	import { Button } from '$lib/components/ui/button';
	import { Card } from '$lib/components/ui/card';
	import type { GameState, Player } from '$lib/engine/types';
	import DiceCube from './DiceCube.svelte';

	let {
		game,
		diceDisplay,
		rolling = false,
		animating = false,
		log = [],
		onRoll,
		onEndTurn,
		onPayEscape,
		onNewGame,
	}: {
		game: GameState;
		diceDisplay: readonly [number, number];
		rolling?: boolean;
		animating?: boolean;
		log?: readonly { id: number; text: string }[];
		onRoll: () => void;
		onEndTurn: () => void;
		onPayEscape: () => void;
		onNewGame: () => void;
	} = $props();

	const active: Player = $derived(
		game.players[game.currentPlayerIndex] as Player,
	);
	const canPay = $derived(
		active.inBlackHole && !game.hasRolled && active.credits >= 50 && !animating,
	);
	const total = $derived(diceDisplay[0] + diceDisplay[1]);
</script>

<Card class="command-deck" data-testid="command-deck" aria-label="Command Deck">
	<div class="deck-head">
		<div>
			<p class="deck-kicker">COMMAND DECK · TURN {game.turnCount + 1}</p>
			<h2 class="deck-title" style="color: {active.color}">
				{active.name} · {active.hull}
			</h2>
		</div>
		<div class="deck-credits">
			<span>{active.credits.toLocaleString()} CR</span>
			{#if active.inBlackHole}
				<Badge variant="destructive">BLACK HOLE · {active.blackHoleTurns}/3</Badge>
			{/if}
		</div>
	</div>

	<ul class="standings" aria-label="Fleet standings">
		{#each game.players as player (player.id)}
			<li class={player.id === active.id ? 'standing standing--active' : 'standing'}>
				<span class="standing__dot" style="background: {player.color}"></span>
				<span class="standing__name">{player.hull}</span>
				<span class="standing__pos">SEC {String(player.position).padStart(2, '0')}</span>
				<span class="standing__credits">{player.credits.toLocaleString()} CR</span>
				{#if player.inBlackHole}
					<Badge variant="destructive">TRAPPED</Badge>
				{/if}
			</li>
		{/each}
	</ul>

	<div class="dice-row">
		<DiceCube value={diceDisplay[0]} {rolling} />
		<DiceCube value={diceDisplay[1]} {rolling} />
		<span class="dice-total">TOTAL {game.hasRolled ? total : '—'}</span>
	</div>

	{#if active.inBlackHole && !game.hasRolled}
		<p class="horizon-note">Event Horizon lock — roll doubles or burn 50 CR thruster fuel.</p>
	{/if}

	<div class="actions">
		<Button
			data-testid="roll-dice"
			size="lg"
			disabled={game.hasRolled || animating}
			onclick={onRoll}
		>
			ROLL DICE
		</Button>
		<Button
			data-testid="pay-escape"
			variant="secondary"
			size="lg"
			disabled={!canPay}
			onclick={onPayEscape}
		>
			PAY 50 CR ESCAPE
		</Button>
		<Button
			data-testid="end-turn"
			variant="secondary"
			size="lg"
			disabled={animating}
			onclick={onEndTurn}
		>
			END TURN
		</Button>
		<Button data-testid="new-game" variant="secondary" size="lg" disabled={animating} onclick={onNewGame}>
			NEW GAME
		</Button>
	</div>

	<div class="log" aria-label="Mission dispatch log">
		<p class="log__title">MISSION DISPATCH</p>
		{#if log.length === 0}
			<p class="log__empty">Awaiting first roll…</p>
		{:else}
			{#each [...log].reverse().slice(0, 6) as entry (entry.id)}
				<p class="log__entry">{entry.text}</p>
			{/each}
		{/if}
	</div>
</Card>

<style>
	:global(.command-deck) {
		display: flex;
		flex-direction: column;
		gap: 8px;
		min-height: 0;
		height: 100%;
		padding: 10px 12px;
		overflow-y: auto;
	}
	.deck-head {
		display: flex;
		align-items: flex-start;
		justify-content: space-between;
		gap: 8px;
	}
	.deck-kicker {
		font-family: var(--font-mono);
		font-size: 0.6rem;
		letter-spacing: 0.14em;
		color: var(--micro-foreground);
	}
	.deck-title {
		font-size: 1rem;
		font-weight: 700;
		line-height: 1.2;
	}
	.deck-credits {
		display: flex;
		flex-direction: column;
		align-items: flex-end;
		gap: 4px;
		font-family: var(--font-mono);
		font-weight: 700;
		font-variant-numeric: tabular-nums;
	}
	.standings {
		display: flex;
		flex-direction: column;
		gap: 2px;
	}
	.standing {
		display: flex;
		align-items: center;
		gap: 6px;
		font-family: var(--font-mono);
		font-size: 0.68rem;
		padding: 3px 6px;
		border: 1px solid transparent;
		border-radius: 4px;
	}
	.standing--active {
		border-color: var(--signal-ion);
		background: rgba(75, 225, 255, 0.08);
	}
	.standing__dot {
		width: 9px;
		height: 9px;
		border-radius: 50%;
		flex: none;
	}
	.standing__name {
		font-weight: 700;
	}
	.standing__pos {
		color: var(--muted-foreground);
	}
	.standing__credits {
		margin-left: auto;
		font-variant-numeric: tabular-nums;
	}
	.dice-row {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 14px;
		padding: 8px;
		border: 1px solid var(--border);
		border-radius: 8px;
		background: rgba(6, 10, 19, 0.6);
	}
	.dice-total {
		font-family: var(--font-mono);
		font-size: 0.8rem;
		font-weight: 700;
		letter-spacing: 0.1em;
		color: var(--signal-ion);
		font-variant-numeric: tabular-nums;
	}
	.horizon-note {
		font-family: var(--font-mono);
		font-size: 0.66rem;
		color: var(--signal-amber);
	}
	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
	}
	.actions :global(button) {
		min-height: 44px;
		flex: 1 1 120px;
	}
	.log {
		margin-top: auto;
		min-height: 0;
	}
	.log__title {
		font-family: var(--font-mono);
		font-size: 0.6rem;
		letter-spacing: 0.14em;
		color: var(--micro-foreground);
	}
	.log__entry,
	.log__empty {
		font-family: var(--font-mono);
		font-size: 0.66rem;
		color: var(--muted-foreground);
	}
	@media (max-width: 699px) {
		.standing__pos {
			display: none;
		}
	}
</style>
