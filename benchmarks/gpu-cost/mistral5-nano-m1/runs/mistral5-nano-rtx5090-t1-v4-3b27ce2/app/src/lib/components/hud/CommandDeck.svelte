<script lang="ts">
	import { FUEL_COST } from "$lib/engine/game";
	import type { DiceResult, GameState } from "$lib/engine/types";
	import { Badge } from "$lib/components/ui/badge";
	import { Button } from "$lib/components/ui/button";
	import { Card, CardContent, CardHeader, CardTitle } from "$lib/components/ui/card";
	import ShipToken from "$lib/components/board/ShipToken.svelte";
	import { canPresentMove, type MotionKind } from "$lib/components/board/motion";
	import DiceTray from "./DiceTray.svelte";

	interface Props {
		state: GameState;
		roll: DiceResult | null;
		busy: boolean;
		motionKind: MotionKind;
		diceSettling: boolean;
		arriving: boolean;
		onRoll: () => void;
		onEndTurn: () => void;
		onEscape: () => void;
		onNewGame: () => void;
	}

	let {
		state,
		roll,
		busy,
		motionKind,
		diceSettling,
		arriving,
		onRoll,
		onEndTurn,
		onEscape,
		onNewGame,
	}: Props = $props();
	const activePlayer = $derived(state.players[state.currentPlayerIndex]);
	const canEscape = $derived(
		activePlayer?.status.kind === "black-hole" &&
			state.turnPhase.kind === "black-hole" &&
			(state.turnPhase.outcome === "escape-pending" ||
				state.turnPhase.outcome === "insufficient-funds"),
	);
	const dispatch = $derived.by(() => {
		if (arriving) return "ARRIVAL CONFIRMED // SETTING FLIGHT DECK.";
		if (!canPresentMove(motionKind, busy)) {
			if (motionKind === "dice") return "DICE IN FLIGHT // TOTAL LOCK PENDING.";
			if (motionKind === "settle") return "DICE LOCKED // CLEARANCE FOR FLIGHT.";
			return "FLIGHT IN PROGRESS // AWAITING ARRIVAL.";
		}
		const move = state.lastMove;
		if (!move) return "AWAITING FLIGHT CLEARANCE. SELECT ROLL DICE.";
		const commander = state.players.find((player) => player.id === move.playerId);
		const name = commander?.callsign ?? "COMMANDER";
		if (state.turnPhase.kind === "black-hole" && !move.captured) {
			return `${name} // EVENT HORIZON HOLD. ROLL DOUBLES OR BURN FUEL.`;
		}
		if (move.captured) return `${name} // EVENT HORIZON LOCK. ROLL DOUBLES OR BURN FUEL.`;
		if (move.warp) return `${name} WARPED VIA SECTOR ${move.warp.from} → ${move.warp.to}`;
		if (move.earthGranted) return `EARTH FLYBY: +200 CR MISSION GRANT CREDITED`;
		if (move.escape !== "none") return `${name} // ESCAPE THRUSTER ENGAGED`;
		return `${name} // SECTOR ${String(move.finalPosition).padStart(2, "0")} ACQUIRED`;
	});
</script>

<Card class="command-deck">
	{#if activePlayer}
		<CardHeader class="deck-header">
			<div>
				<span class="deck-kicker">ACTIVE COMMANDER</span>
				<CardTitle>{activePlayer.callsign}</CardTitle>
			</div>
			<div class="credit-readout">
				<span>CREDIT RESERVE</span>
				<strong>{activePlayer.credits.toLocaleString()} CR</strong>
			</div>
		</CardHeader>
		<CardContent class="deck-content">
			<div class="commander-status">
				<Badge variant={activePlayer.status.kind === "black-hole" ? "destructive" : "outline"}>
					{activePlayer.status.kind === "black-hole"
						? `EVENT HORIZON // ${activePlayer.status.failedRolls}/3`
						: "FLIGHT READY"}
				</Badge>
				<span class="turn-phase">{state.turnPhase.kind.toUpperCase()}</span>
			</div>

			<div class="fleet-strip" role="group" aria-label="Fleet standings">
				{#each state.players as player (player.id)}
					<div class="fleet-seat" class:current={player.id === activePlayer.id}>
						<ShipToken hull={player.hull} color={player.color} label={player.callsign} compact />
						<div><strong>{player.callsign}</strong><span>{player.credits} CR</span></div>
					</div>
				{/each}
			</div>

			<DiceTray
				roll={roll ?? state.lastRoll}
				tumbling={busy && motionKind === "dice"}
				settling={diceSettling}
			/>

			<div class="deck-actions">
				{#if state.turnPhase.kind === "ready"}
					<Button class="deck-action h-11" disabled={busy} onclick={onRoll}>ROLL DICE</Button>
				{:else if state.turnPhase.kind === "awaiting-end"}
					<Button class="deck-action h-11" disabled={busy} onclick={onEndTurn}>END TURN</Button>
				{:else}
					<Button class="deck-action h-11" variant="outline" disabled={busy} onclick={onEndTurn}>END TURN</Button>
					{#if canEscape}
						<Button
							class="deck-action h-11"
							variant="secondary"
							disabled={busy || activePlayer.credits < FUEL_COST}
							onclick={onEscape}
						>
							BURN {FUEL_COST} CR
						</Button>
					{/if}
				{/if}
			</div>

			<div class="dispatch-log" aria-live="polite">
				<span>DISPATCH // {motionKind.toUpperCase()}</span>
				<p>{dispatch}</p>
			</div>
			<Button class="utility-button h-11" variant="outline" onclick={onNewGame}>NEW MISSION</Button>
		</CardContent>
	{/if}
</Card>

<style>
	:global(.command-deck) {
		width: 100%;
		height: 100%;
		overflow: auto;
		border-color: var(--border-strong);
		background: linear-gradient(155deg, rgb(17 27 47 / 97%), rgb(6 10 19 / 98%));
		box-shadow: inset 0 1px 0 rgb(233 238 251 / 9%), 0 14px 35px rgb(0 0 0 / 45%);
	}
	:global(.deck-header) {
		display: flex;
		flex-direction: row;
		align-items: flex-start;
		justify-content: space-between;
		gap: 8px;
		padding: 14px;
		border-bottom: 1px solid var(--border);
	}
	.deck-kicker,
	.credit-readout span,
	.turn-phase,
	.dispatch-log span {
		display: block;
		color: var(--micro-foreground);
		font-family: var(--font-mono);
		font-size: 8px;
		letter-spacing: 0.12em;
	}
	:global(.deck-header h3) {
		margin-top: 4px;
		color: var(--signal-ion);
		font-size: 18px;
		letter-spacing: 0.04em;
	}
	.credit-readout { text-align: right; }
	.credit-readout strong {
		display: block;
		margin-top: 4px;
		color: var(--signal-mint);
		font-family: var(--font-mono);
		font-size: 14px;
		font-variant-numeric: tabular-nums;
		white-space: nowrap;
	}
	:global(.deck-content) { display: flex; flex-direction: column; gap: 10px; padding: 10px 14px 14px; }
	.commander-status { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
	.turn-phase { color: var(--signal-ion); }
	.fleet-strip { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 5px; }
	.fleet-seat {
		display: flex;
		align-items: center;
		gap: 5px;
		min-width: 0;
		padding: 4px;
		border: 1px solid var(--border);
		border-radius: 4px;
	}
	.fleet-seat.current { border-color: var(--signal-ion); background: rgb(75 225 255 / 7%); }
	.fleet-seat div { min-width: 0; }
	.fleet-seat strong,
	.fleet-seat span { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
	.fleet-seat strong { font-size: 9px; }
	.fleet-seat span { color: var(--muted-foreground); font-family: var(--font-mono); font-size: 8px; }
	.deck-actions { display: flex; flex-wrap: wrap; gap: 7px; }
	:global(.deck-action) { flex: 1 1 120px; letter-spacing: 0.06em; }
	:global(.utility-button) { align-self: flex-start; color: var(--muted-foreground); font-size: 10px; }
	.dispatch-log { padding: 7px; border-left: 2px solid var(--signal-ion); background: rgb(75 225 255 / 4%); }
	.dispatch-log p { margin: 4px 0 0; color: var(--muted-foreground); font-size: 10px; line-height: 1.35; }
</style>
