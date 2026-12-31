<script lang="ts">
	import { Badge } from '$lib/components/ui/badge';
	import { Button } from '$lib/components/ui/button';
	import { Card, CardContent, CardHeader, CardTitle } from '$lib/components/ui/card';
	import ShipToken from '$lib/components/board/ShipToken.svelte';
	import { BLACK_HOLE_FUEL_COST } from '$lib/engine/rules';
	import { gameController, type GameController } from '$lib/stores/game.svelte';
	import DiceTray from './DiceTray.svelte';

	let { controller = gameController }: { controller?: GameController } = $props();
	const game = $derived(controller.game);
	const players = $derived(controller.visualPlayers);
	const active = $derived(controller.displayActivePlayer);
	const settled = $derived(controller.phase === 'settled');
	const turnReady = $derived(settled && game?.awaitingEndTurn === true);
	const visualPosition = $derived(
		active ? (controller.visualPositions[active.id] ?? active.position) : 0,
	);
</script>

{#if game && active && players.length > 0}
	<Card class="command-deck" data-active-player={active.id}>
		<CardHeader class="deck-header">
			<div>
				<span class="deck-kicker">COMMAND DECK · HOTSEAT</span>
				<CardTitle class="commander-title">{active.callsign}</CardTitle>
			</div>
			<div class="reserve-readout">
				<span>AVAILABLE RESERVE</span>
				<strong data-credits={active.id}>{active.credits.toLocaleString()} CR</strong>
			</div>
		</CardHeader>
		<CardContent class="deck-content">
			<div class="fleet-strip" role="group" aria-label="Fleet standings">
				{#each players as player (player.id)}
					<div class="fleet-seat" class:active-seat={player.id === active.id} class:trapped-seat={player.inBlackHole} data-standing-player={player.id}>
						<ShipToken {player} position={player.position} compact trackPosition={false} />
						<span class="seat-copy">
							<span class="seat-name">{player.callsign}</span>
							<span class="seat-credits">{player.credits.toLocaleString()} CR</span>
						</span>
						{#if player.inBlackHole}
							<Badge variant="destructive" class="trap-badge" aria-label={`Event Horizon · ${player.blackHoleTurns} trapped turns`}>
								<span class="trap-full">TRAPPED · {player.blackHoleTurns}</span>
								<span class="trap-compact">BH{player.blackHoleTurns}</span>
							</Badge>
						{/if}
					</div>
				{/each}
			</div>

			<div class="deck-main">
				<DiceTray roll={controller.displayRoll} phase={controller.phase} reducedMotion={controller.reducedMotion} />
				<div class="turn-readout">
					<span class="deck-kicker">FLIGHT STATUS</span>
					<strong>{!settled ? controller.phase.toUpperCase() : game.awaitingEndTurn ? 'AWAITING END TURN' : 'AWAITING ROLL'}</strong>
					<span>{settled && active.inBlackHole ? `EVENT HORIZON · TURN ${active.blackHoleTurns + 1}` : `SECTOR ${String(visualPosition).padStart(2, '0')} · CLOCKWISE VECTOR`}</span>
				</div>
			</div>

			<div class="deck-actions">
				{#if turnReady}
					<Button class="primary-action" onclick={() => controller.endTurn()}>END TURN</Button>
				{:else}
					<Button class="primary-action" onclick={() => controller.roll()} disabled={!settled || game.awaitingEndTurn}>ROLL DICE</Button>
				{/if}
				{#if settled && active.inBlackHole && !game.awaitingEndTurn}
					<Button variant="outline" onclick={() => controller.payFuel()}>PAY {BLACK_HOLE_FUEL_COST} CR FUEL</Button>
				{/if}
				<Button variant="ghost" class="new-game-button" onclick={() => controller.reset()}>NEW GAME</Button>
			</div>

			<div class="dispatch-log" role="log" aria-live="polite" aria-label="Mission dispatch log">
				<span class="deck-kicker">MISSION DISPATCH</span>
				{#each controller.dispatch.slice(-4) as entry, index (index)}
					<p>{entry}</p>
				{/each}
			</div>
		</CardContent>
	</Card>
{/if}

<style>
	:global(.command-deck) {
		display: flex;
		flex: 1;
		flex-direction: column;
		min-width: 0;
		min-height: 0;
		overflow: hidden;
		border-color: var(--border-strong);
		background: linear-gradient(145deg, rgb(75 225 255 / 4%), transparent 35%), var(--card);
		box-shadow: 0 18px 45px rgb(0 0 0 / 45%), inset 0 1px rgb(255 255 255 / 7%);
	}

	:global(.deck-header) {
		flex-direction: row;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		padding: 14px 16px 10px;
		border-bottom: 1px solid var(--border);
	}

	.deck-kicker {
		display: block;
		color: var(--micro-foreground);
		font-family: var(--font-mono);
		font-size: 9px;
		letter-spacing: .14em;
	}

	:global(.commander-title) {
		margin-top: 3px;
		color: var(--primary);
		font-size: clamp(17px, 1.7vw, 25px);
		letter-spacing: .04em;
	}

	.reserve-readout {
		display: flex;
		flex-direction: column;
		align-items: flex-end;
		gap: 3px;
		color: var(--micro-foreground);
		font-family: var(--font-mono);
		font-size: 8px;
		letter-spacing: .1em;
	}

	.reserve-readout strong {
		color: var(--signal-mint);
		font-size: clamp(15px, 1.5vw, 21px);
		font-variant-numeric: tabular-nums;
		letter-spacing: 0;
	}

	:global(.deck-content) {
		display: flex;
		flex: 1;
		flex-direction: column;
		gap: 10px;
		min-height: 0;
		padding: 10px 14px 12px;
	}

	.fleet-strip {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 5px;
	}

	.fleet-seat {
		display: flex;
		align-items: center;
		gap: 6px;
		min-width: 0;
		padding: 4px 6px;
		border: 1px solid var(--border);
		background: rgb(17 27 47 / 55%);
	}

	.fleet-seat.active-seat { border-color: var(--primary); }
	.seat-copy { display: flex; flex: 1; flex-direction: column; min-width: 0; }
	.seat-name { overflow: hidden; font-size: 10px; font-weight: 600; text-overflow: ellipsis; white-space: nowrap; }
	.seat-credits { color: var(--muted-foreground); font-family: var(--font-mono); font-size: 10px; }
	:global(.trap-badge) { padding: 2px 4px; font-family: var(--font-mono); font-size: 8px; white-space: nowrap; }
	.trap-compact { display: none; }

	.deck-main {
		display: grid;
		grid-template-columns: minmax(180px, 1.2fr) minmax(120px, 1fr);
		gap: 10px;
		align-items: stretch;
	}

	.turn-readout {
		display: flex;
		flex-direction: column;
		justify-content: center;
		gap: 5px;
		min-width: 0;
		padding: 8px;
		border-left: 1px solid var(--border-strong);
	}

	.turn-readout strong { color: var(--foreground); font-size: 13px; letter-spacing: .04em; }
	.turn-readout > span:last-child { color: var(--muted-foreground); font-family: var(--font-mono); font-size: 9px; line-height: 1.4; }

	.deck-actions {
		display: flex;
		flex-wrap: wrap;
		gap: 7px;
	}

	.deck-actions :global(.primary-action) {
		flex: 1 1 150px;
		min-height: 44px;
		background: var(--primary);
		color: var(--primary-foreground);
		font-weight: 700;
		letter-spacing: .08em;
	}

	.deck-actions :global(.new-game-button) { margin-left: auto; }

	.dispatch-log {
		min-height: 48px;
		max-height: 76px;
		overflow-y: auto;
		padding: 6px 8px;
		border: 1px solid var(--border);
		background: rgb(3 7 15 / 45%);
	}

	.dispatch-log p {
		margin: 3px 0 0;
		color: var(--muted-foreground);
		font-family: var(--font-mono);
		font-size: 9px;
		line-height: 1.35;
	}

	@media (max-width: 760px) {
		:global(.command-deck) { overflow: hidden; }
		:global(.deck-header) { padding: 6px 10px; }
		:global(.commander-title) { font-size: 14px; }
		.deck-kicker { font-size: 7px; }
		.reserve-readout { font-size: 7px; }
		.reserve-readout strong { font-size: 13px; }
		:global(.deck-content) { gap: 4px; padding: 5px 8px 6px; }
		.fleet-strip { grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 3px; }
		.fleet-seat { position: relative; gap: 3px; min-height: 28px; padding: 2px 3px; }
		.fleet-seat :global(.ship-token) { width: 16px; height: 16px; flex-basis: 16px; }
		.trapped-seat :global(.ship-token) { display: none; }
		.trapped-seat .seat-copy { margin-left: 19px; }
		.seat-name { max-width: 100%; font-size: 7px; }
		.seat-credits { font-size: 8px; }
		:global(.trap-badge) { position: absolute; bottom: 0; left: 0; padding: 0 2px; font-size: 6px; line-height: 1; }
		.trap-full { display: none; }
		.trap-compact { display: inline; }
		.deck-main { grid-template-columns: minmax(122px, .95fr) minmax(0, 1.05fr); gap: 5px; }
		.turn-readout { padding: 4px; border-top: 0; border-left: 1px solid var(--border-strong); }
		.turn-readout strong { font-size: 10px; }
		.turn-readout > span:last-child { font-size: 7px; }
		.deck-actions { flex-wrap: nowrap; gap: 4px; }
		.deck-actions :global(button) { min-height: 44px; padding: 4px 5px; font-size: 9px; }
		.deck-actions :global(.primary-action) { flex: 1 1 120px; }
		.deck-actions :global(.new-game-button) { flex: 0 1 auto; margin-left: 0; }
		.dispatch-log { min-height: 24px; max-height: 26px; padding: 3px 6px; }
		.dispatch-log p { font-size: 7px; line-height: 1.2; }
	}
</style>
