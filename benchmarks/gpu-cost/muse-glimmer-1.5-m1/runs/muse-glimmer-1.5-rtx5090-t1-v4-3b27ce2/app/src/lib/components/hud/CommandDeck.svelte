<script lang="ts">
	import DiceTray from '$lib/components/board/DiceTray.svelte';
	import { Badge } from '$lib/components/ui/badge/index.js';
	import { Button } from '$lib/components/ui/button/index.js';
	import { Card } from '$lib/components/ui/card/index.js';
	import { BLACK_HOLE_FUEL_COST, type GameState } from '$lib/engine/types';
	import ShipToken from '../board/ShipToken.svelte';

	let {
		game,
		dice,
		rolling = false,
		busy = false,
		reducedMotion = false,
		log,
		onRoll,
		onEndTurn,
		onPayFuel,
		onNewGame,
	}: {
		game: GameState;
		dice: readonly [number, number] | null;
		rolling?: boolean;
		busy?: boolean;
		reducedMotion?: boolean;
		log: string[];
		onRoll: () => void;
		onEndTurn: () => void;
		onPayFuel: () => void;
		onNewGame: () => void;
	} = $props();

	const active = $derived(game.players[game.currentPlayerIndex]);
	const canPayFuel = $derived(
		!!active?.inBlackHole && !game.rolledThisTurn && !busy && active.credits >= BLACK_HOLE_FUEL_COST,
	);
</script>

<Card class="command-deck" aria-label="Command Deck">
	<header class="deck-header">
		<div>
			<p class="deck-kicker">COMMAND DECK · TURN {game.turnCount}</p>
			{#if active}
				<h2 class="deck-title" style="color: {active.livery}">
					{active.name}
					{#if active.inBlackHole}<Badge variant="destructive">BLACK HOLE</Badge>{/if}
				</h2>
			{/if}
		</div>
		{#if active}
			<p class="deck-credits" aria-label="Credits">{active.credits.toLocaleString()} CR</p>
		{/if}
	</header>

	<ul class="standings">
		{#each game.players as player (player.id)}
			<li class="standing {player.id === game.currentPlayerIndex ? 'standing--active' : ''}">
				<span class="standing-token">
					<ShipToken
						hull={player.hull}
						livery={player.livery}
						playerId={player.id}
						space={player.position}
						active={player.id === game.currentPlayerIndex}
					/>
				</span>
				<span class="standing-name">{player.name}</span>
				<span class="standing-credits">{player.credits.toLocaleString()} CR</span>
				{#if player.inBlackHole}
					<Badge variant="destructive">HOLD</Badge>
				{/if}
			</li>
		{/each}
	</ul>

	<DiceTray {dice} {rolling} {reducedMotion} />

	<div class="deck-actions">
		<Button
			size="lg"
			class="roll-cta"
			disabled={busy || game.rolledThisTurn}
			onclick={onRoll}
			aria-label="Roll Dice"
		>
			ROLL DICE
		</Button>
		<Button variant="outline" size="lg" disabled={busy} onclick={onEndTurn} aria-label="End Turn">
			END TURN
		</Button>
	</div>
	{#if active?.inBlackHole}
		<p class="deck-hint">
			Event Horizon lock — roll doubles or burn {BLACK_HOLE_FUEL_COST} CR thruster fuel.
		</p>
		<Button variant="secondary" class="w-full" disabled={!canPayFuel} onclick={onPayFuel}>
			PAY {BLACK_HOLE_FUEL_COST} CR FUEL &amp; ESCAPE
		</Button>
	{/if}

	<div class="deck-utility">
		<Button variant="ghost" size="sm" onclick={onNewGame}>New Game</Button>
	</div>

	<div class="deck-log" aria-label="Mission dispatch log">
		<p class="deck-kicker">MISSION DISPATCH</p>
		<ul>
			{#each log.slice(-6) as line, i (i)}
				<li>{line}</li>
			{/each}
			{#if log.length === 0}
				<li>All stations ready. Awaiting roll.</li>
			{/if}
		</ul>
	</div>
</Card>

<style>
	:global(.command-deck) {
		display: flex;
		flex-direction: column;
		gap: 8px;
		height: 100%;
		max-height: 100%;
		overflow-y: auto;
		padding: 10px 12px;
		background: linear-gradient(170deg, #0e1628, #0a101d);
	}
	.deck-header {
		display: flex;
		align-items: flex-start;
		justify-content: space-between;
		gap: 8px;
		min-width: 0;
	}
	.deck-header > div {
		min-width: 0;
		overflow: hidden;
	}
	.deck-kicker {
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.deck-kicker {
		font-family: var(--font-mono);
		font-size: 10px;
		letter-spacing: 0.14em;
		color: var(--micro-foreground);
	}
	.deck-title {
		font-family: var(--font-display);
		font-size: clamp(18px, 2.4vw, 26px);
		font-weight: 700;
		line-height: 1.1;
		display: flex;
		align-items: center;
		gap: 8px;
	}
	.deck-credits {
		font-family: var(--font-mono);
		font-size: clamp(16px, 2vw, 22px);
		font-weight: 700;
		color: var(--signal-mint);
		font-variant-numeric: tabular-nums;
		white-space: nowrap;
		flex: none;
	}
	.standings {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(120px, 1fr));
		gap: 4px;
		list-style: none;
		margin: 0;
		padding: 0;
	}
	.standing {
		display: flex;
		align-items: center;
		gap: 6px;
		padding: 4px 6px;
		border: 1px solid var(--border);
		border-radius: 6px;
		font-family: var(--font-mono);
		font-size: 11px;
	}
	.standing--active {
		border-color: var(--signal-ion);
		background: rgba(75, 225, 255, 0.08);
	}
	.standing-token {
		display: block;
		width: 20px;
		height: 20px;
		flex: none;
	}
	.standing-name {
		flex: 1;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.deck-actions {
		display: flex;
		gap: 8px;
	}
	.deck-actions :global(.roll-cta) {
		flex: 1;
		min-height: 48px;
		font-family: var(--font-display);
		letter-spacing: 0.08em;
	}
	.deck-hint {
		font-family: var(--font-mono);
		font-size: 11px;
		color: var(--signal-amber);
	}
	.deck-utility {
		display: flex;
		justify-content: flex-end;
	}
	.deck-utility :global(button) {
		min-height: 44px;
	}
	.deck-log {
		border-top: 1px solid var(--border);
		padding-top: 6px;
		font-family: var(--font-mono);
		font-size: 11px;
		color: var(--muted-foreground);
	}
	.deck-log ul {
		list-style: none;
		margin: 4px 0 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 2px;
	}
	@media (max-width: 1023px) {
		:global(.command-deck) {
			height: auto;
			max-height: none;
		}
		.deck-actions :global(button) {
			min-height: 48px;
			flex: 1;
		}
	}
</style>
