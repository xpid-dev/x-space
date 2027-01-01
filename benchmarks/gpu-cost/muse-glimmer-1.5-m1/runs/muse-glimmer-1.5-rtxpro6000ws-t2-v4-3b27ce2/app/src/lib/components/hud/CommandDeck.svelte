<script lang="ts">
	import Badge from '$lib/components/ui/badge/badge.svelte';
	import { Button } from '$lib/components/ui/button';
	import * as Card from '$lib/components/ui/card';
	import { FLEET } from '$lib/components/board/fleet';
	import type { GameState } from '$lib/engine/types';
	import type { Phase } from './phase';
	import ShipToken from '$lib/components/board/ShipToken.svelte';
	import DiceCube from './DiceCube.svelte';

	interface Props {
		state: GameState;
		phase: Phase;
		dice: [number, number];
		rolling: boolean;
		log: string[];
		onRoll: () => void;
		onEndTurn: () => void;
		onPayFuel: () => void;
		onNewGame: () => void;
	}
	let { state, phase, dice, rolling, log, onRoll, onEndTurn, onPayFuel, onNewGame }: Props = $props();

	const active = $derived(state.players[state.currentPlayerIndex]);
	const canRoll = $derived(phase === 'awaiting-roll');
	const canEnd = $derived(phase === 'awaiting-end-turn');
	const trapped = $derived(active?.inBlackHole ?? false);
</script>

<Card.Root class="command-deck">
	<Card.Header class="deck-header">
		<h2 class="font-display tracking-widest font-semibold leading-none">COMMAND DECK</h2>
		<Badge variant="outline" class="font-mono">TURN {state.turn}</Badge>
	</Card.Header>
	<Card.Content class="deck-body">
		{#if active}
			<p class="active-line">
				<span class="swatch" style="background: {FLEET[active.id]?.color}"></span>
				<span class="font-display">{FLEET[active.id]?.hull} · {active.name}</span>
				<span class="font-mono credits">{active.credits.toLocaleString()} CR</span>
			</p>
			<p class="font-mono micro">
				SECTOR {String(active.position).padStart(2, '0')}
				{#if trapped}· EVENT HORIZON LOCK — {active.blackHoleTurns}/3 ATTEMPTS{/if}
			</p>
		{/if}

		<ul class="standings">
			{#each state.players as player (player.id)}
				<li class:active-row={player.id === state.currentPlayerIndex}>
					<span class="mini-ship"><ShipToken id={player.id} name={player.name} color={FLEET[player.id]?.color ?? '#4be1ff'} position={player.position} active={player.id === state.currentPlayerIndex} inBlackHole={player.inBlackHole} hopping={false} testId={false} /></span>
					<span>{FLEET[player.id]?.hull}</span>
					<span class="font-mono micro">{String(player.position).padStart(2, '0')}</span>
					<span class="font-mono">{player.credits.toLocaleString()} CR</span>
					{#if player.inBlackHole}<Badge variant="destructive">BLACK HOLE</Badge>{/if}
				</li>
			{/each}
		</ul>

		<div class="dice-tray" aria-label="Dice tray">
			<DiceCube value={dice[0]} {rolling} />
			<DiceCube value={dice[1]} {rolling} />
			{#if state.lastRoll}
				<span class="font-mono roll-total" data-testid="roll-total"
					>{state.lastRoll[0]} + {state.lastRoll[1]} = {state.lastRoll[0] + state.lastRoll[1]}</span
				>
			{/if}
		</div>

		<div class="actions">
			<Button data-testid="roll-dice" disabled={!canRoll} onclick={onRoll} class="cta min-h-11">
				ROLL DICE
			</Button>
			<Button data-testid="end-turn" variant="outline" disabled={!canEnd} onclick={onEndTurn} class="cta min-h-11">
				END TURN
			</Button>
			{#if trapped && canRoll}
				<Button
					data-testid="pay-fuel"
					variant="secondary"
					disabled={(active?.credits ?? 0) < 50}
					onclick={onPayFuel}
					class="cta min-h-11"
				>
					PAY 50 CR FUEL ESCAPE
				</Button>
			{/if}
			<Button variant="secondary" onclick={onNewGame} class="min-h-11">NEW GAME</Button>
		</div>

		<div class="log-wrap">
			<p class="font-mono micro">MISSION DISPATCH LOG</p>
			<ul class="log font-mono" aria-live="polite">
				{#each [...log].reverse().slice(0, 6) as entry, i (i)}
					<li>{entry}</li>
				{/each}
			</ul>
		</div>
	</Card.Content>
</Card.Root>

<style>
	:global(.command-deck) {
		display: flex;
		flex-direction: column;
		height: 100%;
		min-height: 0;
		overflow: hidden;
		background: var(--card);
	}
	:global(.deck-header) {
		display: flex;
		flex-direction: row;
		align-items: center;
		justify-content: space-between;
		padding: 0.6rem 0.8rem;
	}
	:global(.deck-body) {
		display: flex;
		flex-direction: column;
		gap: 0.55rem;
		padding: 0.4rem 0.8rem 0.8rem;
		overflow-y: auto;
		min-height: 0;
		flex: 1;
	}
	.active-line {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 0.5rem;
		font-weight: 600;
	}
	.mini-ship {
		width: 22px;
		height: 22px;
		flex: none;
		display: inline-flex;
	}
	.swatch {
		width: 12px;
		height: 12px;
		flex: none;
		border-radius: 2px;
		box-shadow: 0 0 6px currentColor;
	}
	.credits {
		margin-left: auto;
		color: var(--signal-mint);
		white-space: nowrap;
		font-variant-numeric: tabular-nums;
	}
	.micro {
		font-size: 10px;
		letter-spacing: 0.14em;
		color: var(--micro-foreground);
		font-variant-numeric: tabular-nums;
	}
	.standings {
		display: flex;
		flex-direction: column;
		gap: 2px;
		font-size: 12px;
	}
	.standings li {
		display: flex;
		align-items: center;
		gap: 0.45rem;
		padding: 3px 4px;
		border: 1px solid transparent;
		border-radius: 4px;
	}
	.standings li.active-row {
		border-color: var(--signal-ion);
		background: var(--surface-elevated);
	}
	.standings li :global(.font-mono) {
		font-variant-numeric: tabular-nums;
	}
	.dice-tray {
		display: flex;
		align-items: center;
		gap: 0.7rem;
		padding: 0.6rem;
		border: 1px solid var(--border-strong);
		border-radius: 8px;
		background: radial-gradient(ellipse at 50% 0%, #16233b, #060a13 75%);
		box-shadow: inset 0 2px 10px rgba(0, 0, 0, 0.7);
	}
	.roll-total {
		font-variant-numeric: tabular-nums;
		color: var(--signal-ion);
		font-weight: 700;
	}
	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
	}
:global(.cta) {
		flex: 1 1 120px;
		min-height: 44px;
	}
	.log-wrap {
		display: flex;
		flex-direction: column;
		gap: 4px;
		min-height: 0;
		flex: 1;
	}
	.log {
		display: flex;
		flex-direction: column;
		gap: 2px;
		font-size: 11px;
		color: var(--muted-foreground);
		flex: 1;
		overflow-y: auto;
		min-height: 0;
	}
</style>
