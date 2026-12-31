<script lang="ts">
	import { BLACK_HOLE_FUEL } from "$lib/engine/game";
	import type { DiceRoll, GameState, Player } from "$lib/engine/types";
	import type { ChoreographyFrame } from "$lib/components/board/choreography";
	import { Button } from "$lib/components/ui/button";
	import { Card } from "$lib/components/ui/card";
	import DiceTray from "$lib/components/board/DiceTray.svelte";
	import FleetToken from "$lib/components/board/FleetToken.svelte";
	import { dispatchMessages } from "./dispatch";

	let {
		state,
		frame,
		dice,
		tumbling = false,
		choreographing = false,
		onRoll,
		onEndTurn,
		onPayEscape,
		onNewGame,
	}: {
		state: GameState;
		frame: ChoreographyFrame;
		dice: DiceRoll | null;
		tumbling?: boolean;
		choreographing?: boolean;
		onRoll: () => void;
		onEndTurn: () => void;
		onPayEscape: () => void;
		onNewGame: () => void;
	} = $props();

	const activePlayer = $derived.by((): Player => {
		const player = state.players[state.currentPlayerIndex];
		if (!player) throw new Error("Command Deck is missing its active commander");
		return player;
	});
	const canPay = $derived(
		activePlayer.inBlackHole &&
			state.phase === "awaiting-escape" &&
			activePlayer.credits >= BLACK_HOLE_FUEL,
	);
	const dispatch = $derived(dispatchMessages(state.receipt, frame));
</script>

<Card class="command-deck" data-phase={state.phase} data-choreography={choreographing ? "active" : "idle"}>
	<div class="deck-header">
		<div>
			<span class="eyebrow">COMMAND DECK / LIVE</span>
			<h2>{activePlayer.name}</h2>
		</div>
		<div class="active-credit">
			<span>AVAILABLE</span>
			<strong>{activePlayer.credits.toLocaleString()} CR</strong>
		</div>
	</div>

	<div class="fleet-standings" role="group" aria-label="Fleet standings">
		{#each state.players as player (player.id)}
			<div class="fleet-standing" class:is-active={player.id === activePlayer.id}>
				<FleetToken player={player} position={player.position} track={false} />
				<div class="standing-name">
					<span>{player.name}</span>
					<small>{player.hull}</small>
				</div>
				<strong>{player.credits.toLocaleString()} CR</strong>
				{#if player.inBlackHole}<span class="horizon-badge">HORIZON {player.blackHoleTurns}/3</span>{/if}
			</div>
		{/each}
	</div>

	<div class="deck-action-grid">
		<DiceTray roll={dice} {tumbling} />
		<div class="turn-actions">
			<span class="eyebrow">{state.phase === "ready" ? "FLIGHT CLEARANCE" : "TURN SEQUENCE"}</span>
			{#if state.phase === "ready"}
				<Button class="flight-button primary-action" onclick={onRoll} disabled={choreographing}>
					Roll Dice
				</Button>
			{:else if state.phase === "awaiting-escape"}
				<Button
					class="flight-button primary-action"
					onclick={onPayEscape}
					disabled={choreographing || !canPay}
				>
					Pay {BLACK_HOLE_FUEL} CR
				</Button>
				<Button
					class="flight-button secondary-action"
					variant="outline"
					onclick={onEndTurn}
					disabled={choreographing}
				>
					Stay Trapped
				</Button>
			{:else}
				<Button class="flight-button primary-action" onclick={onEndTurn} disabled={choreographing}>
					End Turn
				</Button>
			{/if}
			<span class="action-hint">
				{state.phase === "awaiting-escape" ? "Doubles free · fuel moves · third turn auto-pays" : "Roll → fly → resolve → end turn"}
			</span>
		</div>
	</div>

	<div class="dispatch-log" aria-live="polite">
		<span class="eyebrow">MISSION DISPATCH</span>
		{#each dispatch as message, index (index)}
			<p>{message}</p>
		{/each}
	</div>

	<div class="deck-utilities">
		<span>ORBITAL FLIGHT DECK · POC</span>
		<Button class="utility-button" variant="ghost" onclick={onNewGame}>New Game</Button>
	</div>
</Card>
