<script lang="ts">
	import { Badge } from '$lib/components/ui/badge';
	import { Button } from '$lib/components/ui/button';
	import { Card } from '$lib/components/ui/card';
	import { BLACK_HOLE_ESCAPE_COST } from '$lib/engine/board';
	import type { GameState, RollResult } from '$lib/engine/types';
	import type { DispatchEntry } from '$lib/stores/game.svelte';
	import ShipToken from '$lib/components/board/ShipToken.svelte';
	import DiceTray from './DiceTray.svelte';

	let {
		gameState,
		busy,
		lastResult,
		diceLocked,
		dispatch,
		onRoll,
		onEndTurn,
		onPayEscape,
		onReset,
		onSkip,
		fxActive,
	}: {
		gameState: GameState;
		busy: boolean;
		lastResult: RollResult | null;
		diceLocked: boolean;
		dispatch: readonly DispatchEntry[];
		onRoll: () => void;
		onEndTurn: () => void;
		onPayEscape: () => void;
		onReset: () => void;
		onSkip: () => void;
		fxActive: boolean;
	} = $props();

	let activePlayer = $derived(gameState.players[gameState.currentPlayerIndex]);
	let canPay = $derived((activePlayer?.credits ?? 0) >= BLACK_HOLE_ESCAPE_COST);
</script>

<Card
	class="command-deck"
	data-action-deck
	data-phase={gameState.turn.phase}
	data-current-player={activePlayer?.id}
	data-credits={activePlayer?.credits}
	data-trapped={activePlayer?.inBlackHole ?? false}
>
	<div class="deck-scroll">
	<div class="deck-header">
		<div><span class="deck-kicker">ORBITAL OPERATIONS</span><h2>COMMAND DECK</h2></div>
		<span class="round-readout">ROUND {String(gameState.round).padStart(2, '0')}</span>
	</div>

	<div class="utility-bar">
		<Button class="utility-button" variant="ghost" data-action="new-game" onclick={onReset}>New Game</Button>
		<Button class="utility-button" variant="ghost" data-action="skip-fx" onclick={onSkip} disabled={!busy && !fxActive}>Skip FX</Button>
	</div>

	{#if activePlayer}
		<div class="commander-block">
			<div class="commander-ship"><ShipToken hull={activePlayer.hull} livery={activePlayer.livery} callsign={activePlayer.callsign} active /></div>
			<div class="commander-copy">
				<span class="micro-label">ACTIVE COMMANDER</span>
				<h3>{activePlayer.callsign}</h3>
				<p>{activePlayer.hull.toUpperCase()} · {activePlayer.credits.toLocaleString('en-US')} CR</p>
			</div>
			<Badge variant={activePlayer.inBlackHole ? 'destructive' : 'outline'} class="status-badge">
				{activePlayer.inBlackHole ? 'EVENT HORIZON' : 'FLIGHT READY'}
			</Badge>
		</div>
	{/if}

	<div class="fleet-strip" role="list" aria-label="Fleet standings" style:--fleet-count={gameState.players.length}>
		{#each gameState.players as player (player.id)}
			<div class="fleet-chip" class:active={player.id === activePlayer?.id} style:--livery={player.livery} role="listitem">
				<ShipToken hull={player.hull} livery={player.livery} callsign={player.callsign} active={player.id === activePlayer?.id} />
				<div><strong>{player.callsign.split('-')[0]}</strong><span>{player.credits.toLocaleString('en-US')} CR</span></div>
				{#if player.inBlackHole}<i title="Event Horizon trapped"></i>{/if}
			</div>
		{/each}
	</div>

	<DiceTray dice={lastResult?.dice} rolling={busy && !diceLocked} locked={diceLocked} />

	{#if gameState.turn.phase === 'escape-choice'}
		<div class="escape-notice" class:failed={lastResult?.state.turn.phase === 'escape-choice'}>
			<span class="micro-label">THRUSTER FUEL REQUIRED</span>
			<p>{canPay ? `Pay ${BLACK_HOLE_ESCAPE_COST} CR to reuse this roll, or remain trapped.` : 'Insufficient fuel. Roll doubles on a later turn or end turn.'}</p>
		</div>
	{/if}

	<div class="dispatch-log" role="log" aria-label="Mission dispatch log" aria-live="polite">
		<div class="log-heading"><span class="micro-label">MISSION DISPATCH</span><span class="live-dot"></span></div>
		{#each dispatch as entry (entry.id)}
			<p class="dispatch-entry tone-{entry.tone}"><span>{String(entry.id).padStart(2, '0')}</span>{entry.text}</p>
		{:else}
			<p class="dispatch-entry muted">Awaiting fleet telemetry…</p>
		{/each}
	</div>
	</div>

	<div class="action-row">
		{#if gameState.turn.phase === 'awaiting-roll'}
			<Button class="deck-button primary-action" data-action="roll" onclick={onRoll} disabled={busy}>Roll Dice</Button>
		{:else if gameState.turn.phase === 'awaiting-end'}
			<Button class="deck-button primary-action" data-action="end-turn" onclick={onEndTurn} disabled={busy}>End Turn</Button>
		{:else}
			<Button class="deck-button pay-action" data-action="pay-escape" onclick={onPayEscape} disabled={busy || !canPay}>Pay {BLACK_HOLE_ESCAPE_COST} CR</Button>
			<Button class="deck-button" variant="outline" data-action="end-turn" onclick={onEndTurn} disabled={busy}>End Turn</Button>
		{/if}
	</div>

</Card>

<style>
	:global(.command-deck) {
		display: flex;
		flex-direction: column;
		gap: 9px;
		height: 100%;
		min-height: 0;
		padding: 13px;
		overflow: hidden;
		border-color: var(--border-strong);
		border-radius: 9px;
		background: linear-gradient(145deg, rgb(17 27 47 / 97%), rgb(7 13 24 / 98%));
		box-shadow: inset 0 1px 0 rgb(233 238 251 / 9%), 0 12px 30px rgb(0 0 0 / 42%);
		scrollbar-width: thin;
		scrollbar-color: var(--border-strong) transparent;
	}
	.deck-scroll { display: contents; }
	.deck-header, .commander-block, .action-row, .utility-bar, .log-heading { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
	.deck-header { padding-bottom: 8px; border-bottom: 1px solid var(--border); }
	.deck-kicker, .micro-label { color: var(--micro-foreground); font: 500 8px/1 var(--font-mono); letter-spacing: .14em; }
	.deck-header h2 { margin: 4px 0 0; font: 700 16px/1 var(--font-sans); letter-spacing: .08em; }
	.round-readout { color: var(--signal-ion); font: 600 10px/1 var(--font-mono); white-space: nowrap; }
	.commander-block { padding: 8px; border: 1px solid var(--border); border-radius: 6px; background: rgb(6 10 19 / 55%); }
	.commander-ship { width: 38px; height: 38px; flex: 0 0 38px; }
	.commander-copy { min-width: 0; flex: 1; }
	.commander-copy h3 { margin: 4px 0 3px; overflow: hidden; font: 700 14px/1 var(--font-sans); text-overflow: ellipsis; white-space: nowrap; }
	.commander-copy p { margin: 0; color: var(--muted-foreground); font: 500 9px/1 var(--font-mono); }
	:global(.status-badge) { flex: 0 0 auto; max-width: 86px; padding: 4px 5px; font: 600 7px/1.1 var(--font-mono); letter-spacing: .06em; text-align: center; }
	.fleet-strip { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 5px; }
	.fleet-chip { position: relative; display: flex; align-items: center; gap: 5px; min-width: 0; padding: 4px 5px; border: 1px solid var(--border); border-radius: 4px; background: rgb(6 10 19 / 45%); }
	.fleet-chip.active { border-color: var(--livery); background: color-mix(in srgb, var(--livery) 10%, var(--card)); }
	.fleet-chip > :global(.ship-token) { width: 23px; height: 23px; flex: 0 0 23px; }
	.fleet-chip div { display: flex; flex-direction: column; min-width: 0; gap: 2px; }
	.fleet-chip strong { overflow: hidden; font: 600 9px/1 var(--font-sans); text-overflow: ellipsis; white-space: nowrap; }
	.fleet-chip span { color: var(--muted-foreground); font: 500 8px/1 var(--font-mono); white-space: nowrap; }
	.fleet-chip i { position: absolute; right: 4px; top: 4px; width: 5px; height: 5px; border-radius: 50%; background: var(--signal-crimson); box-shadow: 0 0 5px var(--signal-crimson); }
	.escape-notice { padding: 7px 8px; border-left: 2px solid var(--signal-amber); background: rgb(255 184 77 / 7%); }
	.escape-notice p { margin: 4px 0 0; color: var(--muted-foreground); font: 500 10px/1.3 var(--font-sans); }
	.escape-notice.failed { border-color: var(--signal-crimson); }
	.action-row { display: grid; grid-template-columns: 1fr; gap: 6px; order: 10; }
	:global(.deck-button) { min-height: 42px; border-radius: 5px; font: 700 12px/1 var(--font-sans); letter-spacing: .08em; text-transform: uppercase; }
	:global(.primary-action) { background: var(--signal-ion); color: var(--primary-foreground); box-shadow: 0 0 12px rgb(75 225 255 / 18%); }
	:global(.primary-action):hover { background: var(--primary-hover); }
	:global(.pay-action) { background: var(--signal-amber); color: #171004; }
	.utility-bar { padding-top: 2px; border-top: 1px solid var(--border); order: 20; }
	:global(.utility-button) { min-height: 32px; padding: 4px 7px; color: var(--muted-foreground); font: 500 9px/1 var(--font-mono); text-transform: uppercase; }
	.dispatch-log { display: flex; flex: 1; flex-direction: column; gap: 5px; min-height: 60px; padding-top: 7px; overflow: auto; border-top: 1px solid var(--border); scrollbar-width: thin; scrollbar-color: var(--border-strong) transparent; order: 30; }
	.log-heading { justify-content: flex-start; }
	.live-dot { width: 5px; height: 5px; border-radius: 50%; background: var(--signal-mint); box-shadow: 0 0 5px var(--signal-mint); }
	.dispatch-entry { display: flex; gap: 6px; margin: 0; color: var(--muted-foreground); font: 500 9px/1.25 var(--font-sans); }
	.dispatch-entry > span { flex: 0 0 auto; color: var(--micro-foreground); font-family: var(--font-mono); }
	.dispatch-entry.muted { opacity: .65; }
	.tone-mint { color: var(--signal-mint); }
	.tone-amber { color: var(--signal-amber); }
	.tone-crimson { color: var(--signal-crimson); }
	.tone-violet { color: var(--signal-violet); }
	.tone-ion { color: var(--signal-ion); }
	@media (max-width: 1000px) and (min-width: 601px) {
		:global(.command-deck) { gap: 7px; padding: 10px; }
		.deck-header h2 { font-size: 14px; }
		.commander-block { padding: 6px; }
		.fleet-strip { grid-template-columns: repeat(2, minmax(0, 1fr)); }
	}
	@media (max-width: 600px) {
		:global(.command-deck) { height: 100%; max-height: none; padding: 8px; overflow: hidden; gap: 6px; }
		.deck-scroll { display: flex; flex: 1; flex-direction: column; gap: 6px; min-height: 0; overflow: auto; padding-right: 2px; scrollbar-width: thin; scrollbar-color: var(--border-strong) transparent; }
		.action-row, .utility-bar { flex: 0 0 auto; }
		.utility-bar { order: 0; padding-top: 0; }
		.deck-header { padding-bottom: 4px; }
		.deck-header h2 { font-size: 14px; }
		.deck-kicker { display: none; }
		.commander-block { padding: 6px; }
		.commander-ship { width: 30px; height: 30px; flex-basis: 30px; }
		.commander-copy h3 { font-size: 14px; }
		.commander-copy p { font-size: 9px; }
		:global(.status-badge) { font-size: 7px; }
		.fleet-strip { grid-template-columns: repeat(var(--fleet-count), minmax(0, 1fr)); gap: 4px; }
		.fleet-chip { min-height: 44px; padding: 4px; gap: 3px; }
		.fleet-chip > :global(.ship-token) { width: 18px; height: 18px; flex-basis: 18px; }
		.fleet-chip strong { font-size: 8px; }
		.fleet-chip span { font-size: 8px; }
		:global(.deck-button) { min-height: 48px; font-size: 13px; }
		:global(.utility-button) { min-height: 44px; font-size: 9px; }
		.dispatch-log { flex: none; min-height: 44px; overflow: visible; }
		.dispatch-entry { font-size: 10px; }
		.micro-label { font-size: 8px; }
	}
</style>
