<script lang="ts">
	import { Badge } from '$lib/components/ui/badge';
	import { Button } from '$lib/components/ui/button';
	import { Card, CardContent, CardHeader, CardTitle } from '$lib/components/ui/card';
	import { BLACK_HOLE_FUEL_COST, canPayBlackHoleFuel } from '$lib/engine/game';
	import type { DiceRoll, GameState, Player } from '$lib/engine/types';
	import ShipToken from '$lib/components/board/ShipToken.svelte';
	import DiceTray from './DiceTray.svelte';

	let {
		game,
		players,
		activePlayer,
		dice,
		rolling = false,
		busy = false,
		log,
		onRoll,
		onEndTurn,
		onPayFuel,
		onNewGame,
	}: {
		game: GameState;
		players: readonly Player[];
		activePlayer: Player;
		dice: DiceRoll | null;
		rolling?: boolean;
		busy?: boolean;
		log: readonly string[];
		onRoll: () => void;
		onEndTurn: () => void;
		onPayFuel: () => void;
		onNewGame: () => void;
	} = $props();
</script>

<Card class="command-deck">
	<CardHeader class="deck-header">
		<div class="deck-kicker">
			<span>COMMAND DECK</span>
			<span>ROUND {String(game.round).padStart(2, '0')}</span>
		</div>
		<div class="commander-line">
			<div>
				<CardTitle>{activePlayer.name}</CardTitle>
				<p>{activePlayer.hull.toUpperCase()} / HOTSEAT PILOT</p>
			</div>
			<Badge variant="outline" class="credit-badge">{activePlayer.credits.toLocaleString()} CR</Badge>
		</div>
	</CardHeader>
	<CardContent class="deck-content">
		<div class="fleet-strip" role="group" aria-label="Fleet standings">
			{#each players as player (player.id)}
				<div class="fleet-seat" class:current={player.id === activePlayer.id} style={`--player-livery: ${player.livery};`}>
					<div class="fleet-ship"><ShipToken {player} /></div>
					<span>{player.name.split('-')[0]}</span>
					<strong>{player.credits.toLocaleString()}</strong>
					{#if player.inBlackHole}<i title="Event Horizon">BH</i>{/if}
				</div>
			{/each}
		</div>

		<DiceTray {dice} {rolling} {busy} />

		<div class="turn-actions">
			{#if busy}
				<Button class="primary-action" disabled>FLIGHT IN PROGRESS</Button>
			{:else if game.phase === 'rolling'}
				<Button class="primary-action" onclick={onRoll}>ROLL DICE</Button>
			{:else}
				<Button class="primary-action" onclick={onEndTurn}>END TURN</Button>
			{/if}
			{#if !busy && canPayBlackHoleFuel(game)}
				<Button variant="outline" class="fuel-action" onclick={onPayFuel}>
					BURN {BLACK_HOLE_FUEL_COST} CR FUEL
				</Button>
			{/if}
		</div>

		<div class="utility-bar">
			<span>{busy ? 'FLIGHT IN PROGRESS' : game.phase === 'rolling' ? 'AWAITING ROLL' : 'TURN RESOLVED'}</span>
			<Button variant="ghost" onclick={onNewGame} disabled={false}>NEW GAME</Button>
		</div>

		<div class="dispatch-log" aria-live="polite" aria-label="Mission dispatch log">
			<span class="log-label">MISSION DISPATCH</span>
			{#each log.slice(0, 3) as entry, index (index)}
				<p>{entry}</p>
			{/each}
		</div>
	</CardContent>
</Card>

<style>
	:global(.command-deck) {
		width: 100%;
		height: 100%;
		min-height: 0;
		overflow: hidden;
		border-color: var(--border-strong);
		background: linear-gradient(155deg, rgba(17, 27, 47, 0.98), rgba(6, 10, 19, 0.98));
		box-shadow: 0 18px 45px rgba(0, 0, 0, 0.42), inset 0 1px rgba(233, 238, 251, 0.08);
	}
	:global(.deck-header) {
		gap: 0.55rem;
		padding: 0.8rem 0.9rem 0.55rem;
	}
	.deck-kicker,
	.commander-line p,
	.utility-bar,
	.log-label {
		font-family: var(--font-mono);
		font-size: 0.56rem;
		letter-spacing: 0.12em;
		color: var(--micro-foreground);
	}
	.deck-kicker {
		display: flex;
		justify-content: space-between;
		color: var(--signal-ion);
	}
	.commander-line {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.5rem;
	}
	.commander-line :global(h3) {
		font-size: clamp(1rem, 1.6vw, 1.35rem);
		letter-spacing: 0.04em;
	}
	.commander-line p {
		margin: 0.25rem 0 0;
	}
	:global(.credit-badge) {
		flex: 0 0 auto;
		border-color: var(--signal-mint);
		color: var(--signal-mint);
		font-family: var(--font-mono);
		font-size: 0.68rem;
	}
	:global(.deck-content) {
		display: flex;
		flex-direction: column;
		gap: 0.55rem;
		padding: 0 0.9rem 0.75rem;
	}
	.fleet-strip {
		display: grid;
		grid-template-columns: repeat(4, minmax(0, 1fr));
		gap: 0.3rem;
	}
	.fleet-seat {
		display: grid;
		grid-template-columns: 1.5rem 1fr auto;
		align-items: center;
		gap: 0.2rem;
		min-width: 0;
		padding: 0.25rem;
		border: 1px solid var(--border);
		color: var(--muted-foreground);
		font-family: var(--font-mono);
		font-size: 0.52rem;
	}
	.fleet-seat.current {
		border-color: var(--player-livery);
		color: var(--foreground);
	}
	.fleet-ship {
		width: 1.35rem;
		height: 1.35rem;
		color: var(--player-livery);
	}
	.fleet-seat strong {
		color: var(--signal-mint);
		font-weight: 400;
	}
	.fleet-seat i {
		grid-column: 2 / -1;
		color: var(--signal-crimson);
		font-style: normal;
	}
	.turn-actions {
		display: flex;
		gap: 0.45rem;
	}
	.turn-actions :global(button) {
		flex: 1;
		min-height: 2.75rem;
		font-family: var(--font-sans);
		font-weight: 700;
		letter-spacing: 0.08em;
	}
	:global(.primary-action) {
		background: var(--signal-ion);
		color: var(--primary-foreground);
		box-shadow: 0 0 18px rgba(75, 225, 255, 0.16);
	}
	:global(.fuel-action) {
		border-color: var(--signal-amber);
		color: var(--signal-amber);
		font-size: 0.65rem;
	}
	.utility-bar {
		display: flex;
		align-items: center;
		justify-content: space-between;
	}
	.utility-bar :global(button) {
		min-width: 44px;
		min-height: 2.75rem;
		padding: 0.35rem 0.5rem;
		color: var(--muted-foreground);
		font-family: var(--font-mono);
		font-size: 0.65rem;
	}
	.dispatch-log {
		flex: 1;
		min-height: 3.5rem;
		padding-top: 0.4rem;
		border-top: 1px solid var(--border);
	}
	.log-label {
		display: block;
		margin-bottom: 0.25rem;
		color: var(--signal-ion);
	}
	.dispatch-log p {
		margin: 0.12rem 0;
		color: var(--muted-foreground);
		font-size: 0.65rem;
		line-height: 1.25;
	}
	@media (max-width: 600px) {
		.fleet-strip {
			grid-template-columns: repeat(2, minmax(0, 1fr));
		}
		.fleet-seat {
			grid-template-columns: 1.5rem minmax(0, 1fr) auto;
			font-size: 0.58rem;
		}
		.utility-bar :global(button) {
			min-width: 44px;
			min-height: 44px;
		}
	}
</style>
