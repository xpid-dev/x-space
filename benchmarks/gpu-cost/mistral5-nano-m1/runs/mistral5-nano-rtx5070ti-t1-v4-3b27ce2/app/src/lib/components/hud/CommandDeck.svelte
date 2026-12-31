<script lang="ts">
	import { Badge } from '$lib/components/ui/badge';
	import { Button } from '$lib/components/ui/button';
	import { Card, CardContent, CardHeader, CardTitle } from '$lib/components/ui/card';
	import { ScrollArea } from '$lib/components/ui/scroll-area';
	import type { MotionPhase } from '$lib/choreography/types';
	import type { Dice, GameState } from '$lib/engine/types';
	import ShipToken from '$lib/components/board/ShipToken.svelte';
	import DiceTray from './DiceTray.svelte';

	let {
		state,
		busy,
		motion,
		dice,
		log,
		message,
		onRoll,
		onEndTurn,
		onFuel,
		onNewGame,
	}: {
		state: GameState;
		busy: boolean;
		motion: MotionPhase;
		dice: Dice | null;
		log: string[];
		message: string;
		onRoll: () => void;
		onEndTurn: () => void;
		onFuel: () => void;
		onNewGame: () => void;
	} = $props();

	const current = $derived(state.players[state.currentPlayerIndex]);
	const trapped = $derived(current?.status.kind === 'black-hole');
	const creditFormatter = new Intl.NumberFormat('en-US');
</script>

<Card class="command-deck">
	<CardHeader class="deck-header">
		<div>
			<span class="eyebrow">COMMAND DECK · ROUND <b>{state.round}</b></span>
			<CardTitle>{current?.name ?? 'Commander'} <span class="hull-label">{current?.hull ?? 'vanguard'}</span></CardTitle>
		</div>
		<Badge variant={trapped ? 'destructive' : 'outline'} class="phase-badge">
			{state.phase === 'awaiting-roll' ? 'AWAITING ROLL' : 'RESOLVE TURN'}
		</Badge>
	</CardHeader>
	<CardContent class="deck-content">
		{#if current}
			<div class="fleet-strip" role="group" aria-label="Fleet standings">
				{#each state.players as player (player.id)}
					<div
						class="fleet-seat"
						class:current-seat={player.id === current.id}
						data-testid={`fleet-${player.id}`}
						data-credits={player.credits}
						data-status={player.status.kind}
						data-turns={player.status.kind === 'black-hole' ? player.status.turns : undefined}
						data-current={player.id === current.id}
						style={`--livery: ${player.livery}`}
					>
						<ShipToken {player} compact active={player.id === current.id} />
						<div class="seat-copy">
							<span class="seat-name">{player.name}</span>
							<strong>{creditFormatter.format(player.credits)} CR</strong>
						</div>
						{#if player.status.kind === 'black-hole'}
							<span class="trap-tag">TRAPPED · {player.status.turns}</span>
						{/if}
					</div>
				{/each}
			</div>

			<div class="deck-main">
				<DiceTray {dice} phase={motion} />
				<div class="turn-controls">
					<span class="control-kicker">{busy ? 'FLIGHT IN PROGRESS' : 'PRIMARY ACTION'}</span>
					{#if state.phase === 'awaiting-roll'}
						<Button class="primary-action" disabled={busy} onclick={onRoll}>Roll Dice</Button>
					{:else}
						<Button class="primary-action" disabled={busy} onclick={onEndTurn}>End Turn</Button>
					{/if}
					{#if trapped && state.phase === 'awaiting-roll'}
						<Button variant="outline" class="fuel-action" disabled={busy} onclick={onFuel}>Burn 50 CR Fuel</Button>
					{/if}
					<Button variant="ghost" class="new-game-action" onclick={onNewGame}>New Mission</Button>
				</div>
			</div>

			<div class="dispatch-panel">
				<div class="dispatch-heading"><span>MISSION DISPATCH</span><span>LIVE TELEMETRY</span></div>
				<ScrollArea class="dispatch-scroll">
					<ol aria-live="polite">
						{#each log as entry, index (index)}
							<li>{entry}</li>
						{/each}
					</ol>
				</ScrollArea>
			</div>
			{#if message}
				<p class="deck-message" role="status">{message}</p>
			{/if}
		{:else}
			<p class="deck-message">Commander telemetry unavailable.</p>
		{/if}
	</CardContent>
</Card>

<style>
	:global(.command-deck) { display: flex; flex-direction: column; height: 100%; min-height: 0; overflow: hidden; border-color: var(--border-strong); border-radius: 8px; background: linear-gradient(150deg, rgb(17 27 47 / 97%), rgb(10 16 29 / 98%)); box-shadow: 0 12px 35px rgb(0 0 0 / 45%), inset 0 1px rgb(233 238 251 / 8%); }
	:global(.deck-header) { flex-direction: row; align-items: center; justify-content: space-between; gap: 8px; padding: 10px 12px; border-bottom: 1px solid var(--border); }
	.eyebrow, .control-kicker, .dispatch-heading { font-family: var(--font-mono); font-size: 8px; letter-spacing: .13em; color: var(--micro-foreground); }
	.eyebrow b { color: var(--primary); font-weight: 700; }
	:global(.deck-header h3) { margin-top: 3px; font-size: 17px; letter-spacing: .02em; }
	.hull-label { margin-left: 5px; color: var(--primary); font-family: var(--font-mono); font-size: 9px; font-weight: 400; text-transform: uppercase; }
	:global(.phase-badge) { flex: none; font-family: var(--font-mono); font-size: 8px; letter-spacing: .08em; }
	:global(.deck-content) { display: flex; flex: 1; flex-direction: column; gap: 8px; min-height: 0; padding: 9px 10px 10px; }
	.fleet-strip { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 4px; }
	.fleet-seat { position: relative; display: flex; align-items: center; gap: 3px; min-width: 0; padding: 4px; border: 1px solid var(--border); border-radius: 4px; background: rgb(6 10 19 / 55%); }
	.fleet-seat.current-seat { border-color: var(--livery); }
	.seat-copy { display: flex; flex-direction: column; min-width: 0; }
	.seat-name { overflow: hidden; font-size: 9px; line-height: 1.1; text-overflow: ellipsis; white-space: nowrap; color: var(--muted-foreground); }
	.seat-copy strong { font-family: var(--font-mono); font-size: 9px; font-variant-numeric: tabular-nums; color: var(--foreground); white-space: nowrap; }
	.trap-tag { position: absolute; right: 2px; bottom: 1px; font-family: var(--font-mono); font-size: 6px; color: var(--destructive); }
	.deck-main { display: grid; grid-template-columns: minmax(0, 1.25fr) minmax(110px, .75fr); gap: 8px; min-height: 0; }
	.turn-controls { display: flex; flex-direction: column; justify-content: center; gap: 6px; min-width: 0; }
	:global(.primary-action) { min-height: 42px; background: var(--primary); color: var(--primary-foreground); font-weight: 700; letter-spacing: .04em; text-transform: uppercase; }
	:global(.fuel-action) { min-height: 36px; border-color: var(--signal-amber); color: var(--signal-amber); font-size: 11px; }
	:global(.new-game-action) { min-height: 32px; border: 1px solid var(--border-strong); background: var(--secondary); color: var(--foreground); font-size: 10px; }
	.dispatch-panel { display: flex; flex: 1; flex-direction: column; min-height: 0; }
	.dispatch-heading { display: flex; justify-content: space-between; padding: 0 2px 4px; }
	.dispatch-heading span:last-child { color: var(--signal-mint); }
	:global(.dispatch-scroll) { flex: 1; height: auto; min-height: 54px; border: 1px solid var(--border); border-radius: 4px; background: rgb(3 8 17 / 55%); }
	:global(.dispatch-scroll ol) { display: flex; flex-direction: column; gap: 3px; margin: 0; padding: 6px; list-style: none; }
	:global(.dispatch-scroll li) { font-family: var(--font-mono); font-size: 8px; line-height: 1.25; color: var(--muted-foreground); }
	:global(.dispatch-scroll li:last-child) { color: var(--foreground); }
	.deck-message { margin: 0; padding: 5px 7px; border-left: 2px solid var(--signal-amber); background: rgb(255 184 77 / 8%); font-family: var(--font-mono); font-size: 9px; line-height: 1.3; color: var(--signal-amber); }
	@media (max-width: 700px) {
		:global(.command-deck) { height: auto; }
		:global(.deck-header) { padding: 9px 10px; }
		:global(.deck-header h3) { font-size: 16px; }
		:global(.deck-content) { padding: 8px; }
		.fleet-strip { grid-template-columns: repeat(2, minmax(0, 1fr)); }
		.fleet-seat { min-height: 42px; }
		.deck-main { grid-template-columns: minmax(0, 1fr) minmax(112px, .8fr); }
		:global(.primary-action), :global(.fuel-action), :global(.new-game-action) { min-height: 44px; }
		.dispatch-panel { flex: none; }
		:global(.dispatch-scroll) { flex: none; height: 66px; min-height: 0; }
	}
</style>
