<script lang="ts">
	import { Badge } from '$lib/components/ui/badge';
	import { Button } from '$lib/components/ui/button';
	import { Card, CardContent, CardHeader, CardTitle } from '$lib/components/ui/card';
	import { BLACK_HOLE_MAX_TURNS, FUEL_COST } from '$lib/engine/board';
	import type { DiceRoll } from '$lib/engine/types';
	import type { GameController } from '$lib/stores/game.svelte';
	import ShipToken from '../board/ShipToken.svelte';
	import { fleetColor } from '../board/fleet';
	import DiceTray from './DiceTray.svelte';

	let {
		controller,
		roll,
		dicePhase,
		onroll,
		onend,
		onpay,
		onreset,
	}: {
		controller: GameController;
		roll: DiceRoll | null;
		dicePhase: 'idle' | 'tumble' | 'settle';
		onroll: () => void;
		onend: () => void;
		onpay: () => void;
		onreset: () => void;
	} = $props();

	let game = $derived(controller.viewGame);
	let active = $derived(game ? (game.players[game.currentPlayerIndex] ?? null) : null);

	function phaseLabel(phase: string, locked: boolean): string {
		if (locked) return 'IN FLIGHT';
		if (phase === 'awaiting-roll') return 'AWAITING ROLL';
		if (phase === 'black-hole-choice') return 'ESCAPE DECISION';
		if (phase === 'awaiting-end-turn') return 'AWAITING END TURN';
		return 'STANDBY';
	}
</script>

<Card class="command-deck">
	<CardHeader class="deck-header">
		<div>
			<span class="deck-eyebrow">COMMAND DECK // ROUND {game?.round ?? 1} · TURN {game?.turn ?? 1}</span>
			<CardTitle>{active?.name ?? 'FLEET STANDBY'}</CardTitle>
		</div>
		<Badge variant="outline" class="phase-badge">{phaseLabel(game?.phase ?? 'standby', controller.actionLocked)}</Badge>
	</CardHeader>
	<CardContent class="deck-content">
		{#if game && active}
			<div class="commander-status">
				<div class="credit-readout"><span>CREDIT RESERVE</span><strong>{active.credits.toLocaleString()} CR</strong></div>
				{#if active.inBlackHole}
					<Badge variant="destructive">EVENT HORIZON · {active.blackHoleTurns}/{BLACK_HOLE_MAX_TURNS}</Badge>
				{:else}
					<Badge variant="secondary">FLIGHT CLEAR</Badge>
				{/if}
			</div>

			<div class="fleet-strip" role="group" aria-label="Fleet standings">
				{#each game.players as player (player.id)}
					<div class="fleet-seat" class:current={player.id === active.id} data-player-standing={player.id}>
						<ShipToken hull={player.hull} color={fleetColor(player.id)} label={player.name} />
						<span>{player.name}</span>
						<strong>{player.credits.toLocaleString()} CR</strong>
						{#if player.inBlackHole}<i title="Event Horizon"></i>{/if}
					</div>
				{/each}
			</div>

			<DiceTray {roll} phase={dicePhase} />

			<div class="action-bar">
				{#if controller.actionLocked}
					<Button class="min-h-11 min-w-11 action-primary" disabled>RESOLVING FLIGHT…</Button>
				{:else if game.phase === 'awaiting-roll'}
					<Button class="min-h-11 min-w-11 action-primary" onclick={onroll} data-action="roll">ROLL DICE</Button>
				{:else if game.phase === 'black-hole-choice'}
					<Button class="min-h-11 min-w-11 action-primary" onclick={onpay} data-action="pay-fuel">BURN {FUEL_COST} CR · ESCAPE</Button>
					<Button class="min-h-11 min-w-11" variant="outline" onclick={onend} data-action="end-turn">HOLD & END TURN</Button>
				{:else}
					<Button class="min-h-11 min-w-11 action-primary" onclick={onend} data-action="end-turn">END TURN</Button>
				{/if}
			</div>

			<div class="utility-bar">
				<Button class="min-h-11 min-w-11" variant="ghost" onclick={onreset} data-action="new-game">NEW GAME</Button>
				<span>HOTSEAT // 28 SECTORS // STANDARD FLIGHT</span>
			</div>

			<div class="dispatch-log" role="log" aria-live="polite" aria-label="Mission dispatch log">
				<span class="log-label">MISSION DISPATCH</span>
				{#each controller.dispatch as message, index (index)}
					<p>{message}</p>
				{/each}
			</div>
		{:else}
			<p class="standby-copy">Awaiting fleet configuration.</p>
		{/if}
	</CardContent>
</Card>

<style>
	:global(.command-deck) {
		display: flex;
		flex-direction: column;
		min-width: 0;
		min-height: 0;
		overflow: hidden;
		border-color: var(--border-strong);
		border-radius: 5px;
		background: linear-gradient(145deg, rgb(17 27 47 / 96%), var(--card));
		box-shadow: inset 0 1px 0 rgb(233 238 251 / 8%), 0 18px 45px rgb(0 0 0 / 42%);
	}
	:global(.deck-header) {
		flex-direction: row;
		align-items: center;
		justify-content: space-between;
		gap: 10px;
		padding: 12px 14px 8px;
		border-bottom: 1px solid var(--border);
	}
	.deck-eyebrow,
	.credit-readout span,
	.log-label,
	.utility-bar span {
		color: var(--micro-foreground);
		font-family: var(--font-mono);
		font-size: 8px;
		letter-spacing: .12em;
	}
	:global(.deck-header) :global(h3) { margin-top: 3px; font-size: 18px; letter-spacing: .04em; }
	:global(.phase-badge) { flex: none; font-family: var(--font-mono); font-size: 8px; letter-spacing: .08em; }
	:global(.deck-content) { display: flex; flex: 1; flex-direction: column; gap: 9px; min-height: 0; padding: 10px 14px 12px; }
	.commander-status { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
	.credit-readout { display: flex; flex-direction: column; gap: 2px; }
	.credit-readout strong { color: var(--signal-mint); font-family: var(--font-mono); font-size: 18px; font-variant-numeric: tabular-nums; }
	.fleet-strip { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 4px; }
	.fleet-seat { display: grid; grid-template-columns: 24px minmax(0, 1fr) auto; align-items: center; gap: 4px; min-width: 0; padding: 4px 5px; border: 1px solid var(--border); border-radius: 3px; }
	.fleet-seat.current { border-color: var(--signal-ion); background: rgb(75 225 255 / 6%); }
	.fleet-seat span { overflow: hidden; font-size: 10px; text-overflow: ellipsis; white-space: nowrap; }
	.fleet-seat strong { color: var(--muted-foreground); font-family: var(--font-mono); font-size: 10px; font-variant-numeric: tabular-nums; }
	.fleet-seat i { width: 5px; height: 5px; border-radius: 50%; background: var(--signal-crimson); box-shadow: 0 0 7px var(--signal-crimson); }
	.action-bar { display: flex; flex-wrap: wrap; gap: 7px; }
	:global(.action-primary) { flex: 1; min-width: 150px; letter-spacing: .06em; }
	.utility-bar { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
	.utility-bar span { text-align: right; }
	.dispatch-log { display: flex; flex: 1; flex-direction: column; gap: 3px; min-height: 48px; max-height: none; overflow: auto; padding: 7px; border: 1px solid var(--border); border-radius: 3px; background: rgb(3 8 17 / 55%); }
	.log-label { margin-bottom: 2px; color: var(--signal-ion); }
	.dispatch-log p { margin: 0; color: var(--muted-foreground); font-family: var(--font-mono); font-size: 10px; line-height: 1.35; }
	.standby-copy { color: var(--muted-foreground); }
	@media (max-width: 599px) {
		:global(.command-deck) { width: 100%; }
		:global(.deck-header) { padding: 9px 10px 7px; }
		:global(.deck-header) :global(h3) { font-size: 15px; }
		:global(.deck-content) { gap: 7px; padding: 8px 10px 10px; }
		.fleet-strip { grid-template-columns: repeat(2, minmax(0, 1fr)); }
		.fleet-seat { grid-template-columns: 22px minmax(0, 1fr) auto; }
		.utility-bar span { display: none; }
		.dispatch-log { max-height: 74px; }
		:global(.action-primary) { min-width: 130px; }
	}
</style>
