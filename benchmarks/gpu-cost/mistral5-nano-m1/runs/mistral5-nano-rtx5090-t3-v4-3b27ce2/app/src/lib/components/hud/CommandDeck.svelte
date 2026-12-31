<script lang="ts">
	import { Button } from '$lib/components/ui/button';
	import { Card } from '$lib/components/ui/card';
	import { BOARD_SIZE, FUEL_COST } from '$lib/engine/types';
	import type { GameState } from '$lib/engine/types';
	import { gameController } from '$lib/stores/game.svelte';
	import type { GameController } from '$lib/stores/game.svelte';
	import ShipToken from '../board/ShipToken.svelte';
	import DiceCube from './DiceCube.svelte';

	let { controller = gameController, docked = false }: { controller?: GameController; docked?: boolean } = $props();
	let game = $derived(controller.game);
	let active = $derived(game ? (game.players[game.currentPlayerIndex] ?? null) : null);
	let displayDice = $derived(controller.dice ?? game?.pendingRoll ?? null);
	let canRoll = $derived(Boolean(game && game.phase === 'awaitingRoll' && !controller.busy));
	let canPay = $derived(Boolean(active && active.credits >= FUEL_COST && !controller.busy));

	function phaseLabel(state: GameState | null): string {
		if (!state) return 'STANDBY';
		if (state.phase === 'awaitingRoll') return 'AWAITING ROLL';
		if (state.phase === 'awaitingEscape') return 'FUEL DECISION';
		return 'TURN COMPLETE';
	}

	function credits(value: number): string {
		return new Intl.NumberFormat('en-US').format(value);
	}
</script>

<div class={`command-deck ${docked ? 'docked' : ''}`} data-testid="command-deck" data-current-player={active?.id ?? ''} data-phase={game?.phase ?? 'standby'}>
	<Card class="deck-card">
		<div class="deck-header">
			<div>
				<span class="deck-eyebrow">COMMAND DECK · ROUND {game?.round ?? '—'}</span>
				<h2>{active?.name ?? 'AWAITING FLEET'}</h2>
			</div>
			<span class="phase-badge">{phaseLabel(game)}</span>
		</div>
		<div class="deck-content">
			<div class="commander-strip">
				<div><span class="micro-label">CREDIT RESERVE</span><strong>{active ? credits(active.credits) : '—'} CR</strong></div>
				<div><span class="micro-label">ORBITAL POSITION</span><strong>{active ? String(active.position).padStart(2, '0') : '—'} / {BOARD_SIZE - 1}</strong></div>
				{#if active?.inBlackHole}
					<span class="trap-badge">EVENT HORIZON · {active.blackHoleTurns + 1}/3</span>
				{:else}
					<span class="status-badge">FLIGHT CLEAR</span>
				{/if}
			</div>

			<div class="fleet-standings" role="group" aria-label="Fleet standings">
				{#each game?.players ?? [] as player (player.id)}
					<div class={`standing ${active?.id === player.id ? 'active-standing' : ''}`}>
						<span class="standing-ship"><ShipToken hull={player.hull} livery={player.livery} name={player.name} /></span>
						<span class="standing-copy"><strong>{player.name}</strong><small>{credits(player.credits)} CR</small></span>
						{#if player.inBlackHole}<span class="standing-trap" role="img" aria-label="Trapped in Black Hole"></span>{/if}
					</div>
				{/each}
			</div>

			<div class="dice-tray" role="group" aria-label="Recessed dice tray">
				<span class="micro-label">2D6 · FLIGHT COMPUTER</span>
				<div class="dice-pair">
					{#if displayDice}
						<DiceCube value={displayDice.first} tumbling={controller.tumbling} label="FIRST" />
						<DiceCube value={displayDice.second} tumbling={controller.tumbling} label="SECOND" />
					{:else}
						<span class="dice-placeholder">--</span><span class="dice-placeholder">--</span>
					{/if}
				</div>
				<strong class="dice-total">TOTAL {displayDice?.total ?? '—'}</strong>
			</div>

			<div class="turn-actions">
				{#if game?.phase === 'awaitingEscape'}
					<Button class="deck-button h-11 min-h-11" onclick={() => void controller.payFuel()} disabled={!canPay}>
						PAY {FUEL_COST} CR & ESCAPE
					</Button>
					<Button variant="outline" class="deck-button h-11 min-h-11" onclick={() => controller.endTurn()} disabled={controller.busy}>
						DECLINE / END TURN
					</Button>
				{:else if game?.phase === 'awaitingEndTurn'}
					<Button class="deck-button h-11 min-h-11" onclick={() => controller.endTurn()} disabled={controller.busy}>END TURN</Button>
				{:else}
					<Button class="deck-button h-11 min-h-11" onclick={() => void controller.roll()} disabled={!canRoll}>
						ROLL DICE
					</Button>
				{/if}
				<Button variant="outline" class="deck-button utility-button h-11 min-h-11" onclick={() => controller.reset()}>
					NEW GAME
				</Button>
			</div>
			{#if controller.error}<p class="deck-error" role="alert">{controller.error}</p>{/if}

			<div class="dispatch-block">
				<span class="micro-label">MISSION DISPATCH</span>
				<div class="dispatch-log" role="group" aria-label="Mission dispatch log">
					<ol>
						{#each (game?.log ?? []).slice(-6).reverse() as entry, index (`${index}-${entry}`)}
							<li>{entry}</li>
						{/each}
					</ol>
				</div>
			</div>
		</div>
	</Card>
</div>

<style>
	:global(.deck-card) { display: contents; }
	.command-deck { display: flex; flex-direction: column; min-width: 0; min-height: 0; overflow: hidden; border: 1px solid var(--border-strong); border-radius: 8px; background: linear-gradient(150deg, rgb(17 27 47 / 96%), var(--card)); box-shadow: inset 0 1px 0 rgb(233 238 251 / 8%), 0 10px 30px rgb(0 0 0 / 35%); }
	.deck-header { display: flex; flex: 0 0 auto; align-items: flex-start; justify-content: space-between; gap: 8px; padding: 12px 14px 8px; border-bottom: 1px solid var(--border); }
	.deck-eyebrow, .micro-label { display: block; color: var(--micro-foreground); font: 500 8px/1.2 var(--font-mono); letter-spacing: 0.13em; }
	.deck-header h2 { margin: 4px 0 0; color: var(--foreground); font: 700 18px/1 var(--font-sans); letter-spacing: 0.04em; text-transform: uppercase; }
	.phase-badge { flex: 0 0 auto; padding: 4px 6px; border: 1px solid var(--signal-ion); border-radius: 3px; color: var(--signal-ion); font: 600 8px/1 var(--font-mono); letter-spacing: 0.06em; }
	.deck-content { display: flex; flex: 1 1 auto; flex-direction: column; gap: 10px; min-height: 0; padding: 10px 14px 12px; }
	.commander-strip { display: grid; grid-template-columns: 1fr 1fr auto; align-items: center; gap: 8px; padding: 7px 9px; border: 1px solid var(--border); border-radius: 4px; background: rgb(3 8 17 / 45%); }
	.commander-strip strong { display: block; margin-top: 3px; color: var(--signal-mint); font: 600 14px/1 var(--font-mono); font-variant-numeric: tabular-nums; }
	.commander-strip div:nth-child(2) strong { color: var(--signal-ion); }
	.status-badge, .trap-badge { padding: 4px 5px; border-radius: 3px; font: 600 7px/1 var(--font-mono); letter-spacing: 0.05em; white-space: nowrap; }
	.status-badge { background: var(--secondary); color: var(--signal-mint); }
	.trap-badge { background: var(--destructive); color: var(--destructive-foreground); }
	.fleet-standings { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 5px; }
	.standing { display: flex; align-items: center; gap: 5px; min-width: 0; padding: 4px 5px; border: 1px solid transparent; border-radius: 3px; }
	.active-standing { border-color: var(--border-strong); background: var(--secondary); }
	.standing-ship { width: 25px; height: 25px; flex: 0 0 25px; }
	.standing-copy { min-width: 0; }
	.standing-copy strong, .standing-copy small { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
	.standing-copy strong { color: var(--foreground); font: 600 9px/1.1 var(--font-sans); text-transform: uppercase; }
	.standing-copy small { margin-top: 2px; color: var(--signal-mint); font: 500 8px/1 var(--font-mono); }
	.standing-trap { width: 6px; height: 6px; margin-left: auto; border-radius: 50%; background: var(--signal-crimson); box-shadow: 0 0 5px var(--signal-crimson); }
	.dice-tray { display: grid; grid-template-columns: 1fr auto; align-items: center; gap: 5px 10px; padding: 8px; border: 1px solid var(--border-strong); border-radius: 5px; background: rgb(2 6 14 / 75%); box-shadow: inset 0 4px 12px rgb(0 0 0 / 45%); }
	.dice-tray > .micro-label { grid-column: 1 / -1; }
	.dice-pair { display: flex; gap: 12px; min-height: 48px; perspective: 300px; }
	.dice-placeholder { display: grid; width: 48px; height: 48px; place-items: center; border: 1px dashed var(--border-strong); border-radius: 5px; color: var(--micro-foreground); font: 500 18px/1 var(--font-mono); }
	.dice-total { color: var(--signal-amber); font: 600 11px/1 var(--font-mono); white-space: nowrap; }
	.turn-actions { display: grid; grid-template-columns: 1fr auto; gap: 6px; }
	.deck-button { border-radius: 4px; font: 700 10px/1 var(--font-sans); letter-spacing: 0.06em; }
	.utility-button { color: var(--muted-foreground); }
	.deck-error { margin: 0; color: var(--signal-crimson); font: 500 9px/1.3 var(--font-mono); }
	.dispatch-block { display: flex; flex: 1 1 auto; flex-direction: column; min-height: 54px; }
	.dispatch-log { flex: 1 1 auto; min-height: 0; margin-top: 5px; overflow: auto; border-top: 1px solid var(--border); scrollbar-color: var(--border-strong) transparent; scrollbar-width: thin; }
	.dispatch-log ol { display: grid; gap: 5px; margin: 0; padding: 7px 0 0; list-style: none; }
	.dispatch-log li { color: var(--muted-foreground); font: 400 9px/1.25 var(--font-mono); }
	.dispatch-log li:first-child { color: var(--foreground); }
	.docked .deck-header { padding: 9px 11px 6px; }
	.docked .deck-header h2 { font-size: 15px; }
	.docked .deck-content { display: grid; grid-template-columns: 1fr 1fr; gap: 7px; padding: 8px 10px 10px; }
	.docked .commander-strip, .docked .fleet-standings, .docked .dispatch-block, .docked .deck-error { grid-column: 1 / -1; }
	.docked .commander-strip { padding: 5px 7px; }
	.docked .commander-strip strong { font-size: 12px; }
	.docked .fleet-standings { grid-template-columns: repeat(2, minmax(0, 1fr)); }
	.docked .dice-tray { padding: 6px; }
	.docked .dice-pair { gap: 5px; }
	.docked .dice-total { font-size: 9px; }
	.docked .turn-actions { grid-template-columns: 1fr; align-content: start; }
	.docked .dispatch-block { min-height: 42px; }
	.docked .dispatch-log { max-height: 62px; }
	@media (max-width: 699px) {
		.command-deck { border-radius: 6px; }
		.deck-header { padding: 8px 10px 5px; }
		.deck-header h2 { font-size: 15px; }
		.deck-content { padding: 7px 9px 9px; }
		.commander-strip { grid-template-columns: 1fr 1fr; }
		.commander-strip .status-badge, .commander-strip .trap-badge { grid-column: 1 / -1; justify-self: start; }
		.standing-ship { width: 21px; height: 21px; flex-basis: 21px; }
		.standing-copy strong { font-size: 8px; }
		.standing-copy small { font-size: 7px; }
		.dispatch-log li { font-size: 8px; }
	}
</style>
