<script lang="ts">
	import { Badge } from '$lib/components/ui/badge';
	import { Button } from '$lib/components/ui/button';
	import { Card, CardContent, CardHeader, CardTitle } from '$lib/components/ui/card';
	import { BLACK_HOLE_FUEL_COST, EARTH_GRANT, WORMHOLE_JUMP } from '$lib/engine/board';
	import type { GameState } from '$lib/engine/types';
	import { choreography } from '$lib/stores/choreography.svelte';
	import ShipToken from '$lib/components/board/ShipToken.svelte';
	import DiceTray from './DiceTray.svelte';

	let {
		gameState,
		onRoll,
		onEndTurn,
		onPayFuel,
		onNewGame,
	}: {
		gameState: GameState;
		onRoll: () => void;
		onEndTurn: () => void;
		onPayFuel: () => void;
		onNewGame: () => void;
	} = $props();

	const activePlayer = $derived(gameState.players[gameState.currentPlayerIndex]);
	const canRoll = $derived(gameState.phase === 'awaitingRoll' && !choreography.busy);
	const canEnd = $derived(gameState.phase !== 'awaitingRoll' && !choreography.busy);
	const canPay = $derived(
		gameState.phase === 'awaitingFuelOrEnd' &&
			(activePlayer?.credits ?? 0) >= BLACK_HOLE_FUEL_COST &&
			!choreography.busy,
	);
	const dispatch = $derived.by(() => {
		if (choreography.busy) return 'Flight path locked · telemetry in motion';
		if (gameState.phase === 'awaitingFuelOrEnd') {
			return `Event Horizon lock — roll doubles or burn ${BLACK_HOLE_FUEL_COST} CR thruster fuel`;
		}
		if (activePlayer?.inBlackHole) return 'Event Horizon lock · awaiting escape window';
		if (gameState.phase === 'awaitingEndTurn') return 'Sector arrival confirmed · end turn when ready';
		return 'Awaiting launch clearance · roll two dice to plot a course';
	});
</script>

<Card class="command-deck">
	<CardHeader class="deck-header">
		<div>
			<p class="eyebrow">ORBITAL OPERATIONS · LIVE TELEMETRY</p>
			<CardTitle>COMMAND DECK</CardTitle>
		</div>
		<Badge variant="outline" class="deck-badge">HOTSEAT / 2–4</Badge>
	</CardHeader>
	<CardContent class="deck-content">
		{#if activePlayer}
			<section class="commander-strip" aria-label="Active commander">
				<div class="commander-identity">
					<div class="commander-hull"><ShipToken hull={activePlayer.hull} color={activePlayer.livery} label={activePlayer.name} /></div>
					<div>
						<p class="eyebrow">ACTIVE COMMANDER</p>
						<h2>{activePlayer.name}</h2>
						<p class="sector-readout">SECTOR {String(activePlayer.position).padStart(2, '0')} · {activePlayer.hull.toUpperCase()}</p>
					</div>
				</div>
				<div class="credit-readout">
					<span class="credit-value">{activePlayer.credits.toLocaleString()}</span>
					<span class="credit-unit">CREDITS</span>
				</div>
				{#if activePlayer.inBlackHole}
					<Badge variant="destructive" class="trap-badge">EVENT HORIZON · {activePlayer.blackHoleTurns}</Badge>
				{:else}
					<Badge variant="outline" class="clear-badge">CLEAR FLIGHT</Badge>
				{/if}
			</section>

			<section class="fleet-strip" aria-label="Fleet standings">
				{#each gameState.players as player (player.id)}
					<div class="fleet-seat" class:current={player.id === activePlayer.id}>
						<div class="fleet-hull"><ShipToken hull={player.hull} color={player.livery} label={player.name} /></div>
						<div class="fleet-copy">
							<span class="fleet-name">{player.name}</span>
							<span class="fleet-credits">{player.credits.toLocaleString()} CR</span>
						</div>
						{#if player.inBlackHole}<span class="fleet-trap" title="Trapped in Black Hole">BH</span>{/if}
					</div>
				{/each}
			</section>

			<div class="deck-main-grid">
				<DiceTray dice={choreography.dice} tumbling={choreography.tumbling} />
				<div class="action-column">
					{#if gameState.phase === 'awaitingRoll'}
						<Button class="command-action primary-action" onclick={onRoll} disabled={!canRoll}>
							{choreography.busy ? 'PLOTTING COURSE' : 'ROLL DICE'}
						</Button>
					{:else if gameState.phase === 'awaitingFuelOrEnd'}
						<Button class="command-action primary-action" onclick={onPayFuel} disabled={!canPay}>
							PAY {BLACK_HOLE_FUEL_COST} CR FUEL
						</Button>
						<Button class="command-action" variant="outline" onclick={onEndTurn} disabled={!canEnd}>END TURN</Button>
					{:else}
						<Button class="command-action primary-action" onclick={onEndTurn} disabled={!canEnd}>END TURN</Button>
					{/if}
					<p class="action-hint">
						{#if gameState.phase === 'awaitingFuelOrEnd'}
							Fuel resolves the pending roll. End turn remains in the Event Horizon.
						{:else if activePlayer.inBlackHole}
							Roll doubles to escape, or use the fuel option after a failed roll.
						{:else}
							Earth flyby pays {EARTH_GRANT} CR. Wormholes jump {WORMHOLE_JUMP} sectors.
						{/if}
					</p>
				</div>
			</div>

			<section class="dispatch-panel" aria-label="Mission dispatch log">
				<div class="dispatch-heading"><span>MISSION DISPATCH</span><span class="live-dot">LIVE</span></div>
				<div class="dispatch-log" role="log" aria-live="polite">
					<p>{dispatch}</p>
					{#if choreography.dice}
						<p class="dispatch-meta">DICE {choreography.dice.first} + {choreography.dice.second} · TOTAL {choreography.dice.total}</p>
					{/if}
				</div>
			</section>
		{/if}
		<div class="utility-bar">
			<span class="utility-label">FLIGHT DECK / M1 MOVEMENT POC</span>
			<Button variant="ghost" class="utility-button" onclick={onNewGame}>NEW MISSION</Button>
		</div>
	</CardContent>
</Card>

<style>
	:global(.command-deck) {
		height: 100%;
		overflow: auto;
		border-color: var(--border-strong);
		border-radius: 8px;
		background: linear-gradient(145deg, rgb(255 255 255 / 3%), transparent 35%), var(--card);
		box-shadow: 0 12px 35px rgb(0 0 0 / 35%), inset 0 1px 0 rgb(233 238 251 / 8%);
	}
	:global(.deck-header) {
		flex-direction: row;
		align-items: center;
		justify-content: space-between;
		padding: 12px 14px 8px;
		border-bottom: 1px solid var(--border);
	}
	:global(.deck-header) :global(h3) {
		margin: 0;
		font-size: 18px;
		letter-spacing: .08em;
	}
	.eyebrow {
		margin: 0 0 3px;
		color: var(--micro-foreground);
		font-family: var(--font-mono);
		font-size: 8px;
		letter-spacing: .14em;
	}
	:global(.deck-badge) { color: var(--signal-ion); border-color: var(--border-strong); }
	:global(.deck-content) { display: flex; flex-direction: column; gap: 10px; padding: 10px 14px 12px; }
	.commander-strip {
		display: flex;
		align-items: center;
		gap: 12px;
		padding: 9px 10px;
		border: 1px solid var(--border-strong);
		border-radius: 5px;
		background: var(--surface-elevated);
	}
	.commander-identity { display: flex; align-items: center; gap: 9px; min-width: 0; flex: 1; }
	.commander-hull { width: 38px; height: 38px; flex: none; }
	.commander-identity h2 { margin: 0; font-size: 17px; line-height: 1; }
	.sector-readout { margin: 5px 0 0; color: var(--muted-foreground); font-family: var(--font-mono); font-size: 9px; }
	.credit-readout { display: flex; flex-direction: column; align-items: flex-end; }
	.credit-value { color: var(--signal-mint); font-family: var(--font-mono); font-size: 21px; font-variant-numeric: tabular-nums; line-height: 1; }
	.credit-unit { margin-top: 4px; color: var(--micro-foreground); font-family: var(--font-mono); font-size: 8px; letter-spacing: .14em; }
	:global(.trap-badge), :global(.clear-badge) { flex: none; font-family: var(--font-mono); font-size: 8px; }
	:global(.clear-badge) { color: var(--signal-mint); }
	.fleet-strip { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 5px; }
	.fleet-seat { display: flex; align-items: center; gap: 5px; min-width: 0; padding: 5px; border: 1px solid var(--border); border-radius: 4px; background: rgb(17 27 47 / 55%); }
	.fleet-seat.current { border-color: var(--signal-ion); }
	.fleet-hull { width: 25px; height: 25px; flex: none; }
	.fleet-copy { display: flex; min-width: 0; flex-direction: column; }
	.fleet-name { overflow: hidden; font-size: 10px; text-overflow: ellipsis; white-space: nowrap; }
	.fleet-credits { color: var(--muted-foreground); font-family: var(--font-mono); font-size: 8px; }
	.fleet-trap { margin-left: auto; color: var(--signal-crimson); font-family: var(--font-mono); font-size: 8px; }
	.deck-main-grid { display: grid; grid-template-columns: minmax(220px, 1.1fr) minmax(180px, 1fr); gap: 10px; }
	.action-column { display: flex; flex-direction: column; justify-content: center; gap: 8px; }
	:global(.command-action) { min-height: 44px; font-family: var(--font-sans); font-weight: 700; letter-spacing: .06em; }
	:global(.primary-action) { box-shadow: 0 0 16px rgb(75 225 255 / 15%); }
	.action-hint { margin: 0; color: var(--muted-foreground); font-size: 10px; line-height: 1.35; }
	.dispatch-panel { border: 1px solid var(--border); border-radius: 4px; background: rgb(5 10 18 / 65%); }
	.dispatch-heading { display: flex; justify-content: space-between; padding: 6px 8px; border-bottom: 1px solid var(--border); color: var(--micro-foreground); font-family: var(--font-mono); font-size: 8px; letter-spacing: .12em; }
	.live-dot { color: var(--signal-mint); }
	.dispatch-log { max-height: 58px; overflow: auto; padding: 7px 8px; }
	.dispatch-log p { margin: 0; color: var(--foreground); font-size: 11px; line-height: 1.35; }
	.dispatch-log .dispatch-meta { margin-top: 4px; color: var(--signal-ion); font-family: var(--font-mono); font-size: 9px; }
	.utility-bar { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding-top: 2px; }
	.utility-label { color: var(--micro-foreground); font-family: var(--font-mono); font-size: 8px; letter-spacing: .1em; }
	:global(.utility-button) { min-height: 44px; padding-inline: 8px; color: var(--muted-foreground); font-size: 10px; }
	@media (max-width: 899px) and (min-width: 600px) {
		:global(.command-deck) {
			height: 100%;
			overflow: auto;
		}
	}
	@media (max-width: 1100px) {
		.deck-main-grid { grid-template-columns: 1fr; }
		.fleet-strip { grid-template-columns: repeat(2, minmax(0, 1fr)); }
	}
	@media (max-width: 599px) {
		:global(.command-deck) { height: auto; overflow: visible; }
		:global(.deck-header) { padding: 8px 10px 6px; }
		:global(.deck-content) { padding: 7px 8px 8px; gap: 6px; }
		.commander-strip { flex-wrap: wrap; gap: 6px; padding: 7px; }
		.commander-identity { flex-basis: 100%; }
		.credit-readout { align-items: flex-start; }
		:global(.trap-badge), :global(.clear-badge) { margin-left: auto; }
		.fleet-strip { grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 3px; }
		.fleet-seat { gap: 3px; padding: 3px; }
		.fleet-hull { width: 20px; height: 20px; }
		.fleet-name { font-size: 9px; }
		.fleet-credits, .fleet-trap { font-size: 8px; }
		.deck-main-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 6px; }
		.action-column { gap: 5px; }
		.action-hint { font-size: 9px; }
		.dispatch-heading { padding: 4px 7px; }
		.dispatch-log { max-height: 38px; padding: 5px 7px; }
		.utility-label { max-width: 150px; font-size: 7px; line-height: 1.3; }
	}
</style>
