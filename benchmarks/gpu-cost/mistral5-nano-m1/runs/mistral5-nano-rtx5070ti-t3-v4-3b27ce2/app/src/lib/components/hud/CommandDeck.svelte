<script lang="ts">
	import { Badge } from '$lib/components/ui/badge';
	import { Button } from '$lib/components/ui/button';
	import { Card } from '$lib/components/ui/card';
	import { FUEL_COST } from '$lib/engine/game';
	import type { GameState } from '$lib/engine/types';
	import ShipToken from '$lib/components/board/ShipToken.svelte';
	import DiceTray from './DiceTray.svelte';

	interface Props {
		game: GameState;
		busy: boolean;
		settled: boolean;
		tumbling: boolean;
		diceRevealed: boolean;
		rollSerial: number;
		onRoll: () => void;
		onEndTurn: () => void;
		onPayEscape: () => void;
		onNewGame: () => void;
	}

	let {
		game,
		busy,
		settled,
		tumbling,
		diceRevealed,
		rollSerial,
		onRoll,
		onEndTurn,
		onPayEscape,
		onNewGame,
	}: Props = $props();
	let activePlayer = $derived(game.players[game.currentPlayerIndex] ?? null);
	let dispatch = $derived.by(() => {
		const receipt = game.lastMovement;
		if (!receipt) return ['MISSION READY // AWAITING FIRST VECTOR'];
		if (!diceRevealed) return ['ROLLING VECTORS // STAND BY'];
		const player = game.players[receipt.playerId];
		const callsign = player?.callsign ?? `PLAYER ${receipt.playerId + 1}`;
		if (!settled) return [`${callsign} // SECTOR ${String(receipt.from).padStart(2, '0')} → IN TRANSIT`];
		const lines = [
			`${callsign} // SECTOR ${String(receipt.from).padStart(2, '0')} → ${String(receipt.to).padStart(2, '0')}`,
		];
		if (receipt.earthGrant > 0) lines.push(`EARTH FLYBY // +${receipt.earthGrant} CR MISSION GRANT`);
		if (receipt.warp) lines.push(`WORMHOLE // ${receipt.warp.from} → ${receipt.warp.to}`);
		if (receipt.captured) lines.push('EVENT HORIZON LOCK // ROLL DOUBLES OR BURN FUEL');
		if (receipt.fuelSpent > 0) lines.push(`THRUSTER FUEL // -${receipt.fuelSpent} CR`);
		if (receipt.escape === 'pending') lines.push('AWAITING FUEL OR HOLD DECISION');
		if (receipt.escape === 'insufficient') lines.push('FUEL RESERVE INSUFFICIENT // HOLD VECTOR');
		return lines;
	});
</script>

<Card class="command-deck">
	<header class="deck-header">
		<div>
			<span class="eyebrow">COMMAND DECK // ROUND {String(game.round).padStart(2, '0')}</span>
			<h2>{activePlayer?.callsign ?? 'FLEET COMMAND'}</h2>
		</div>
		<div class="reserve-readout">
			<span>ACTIVE RESERVE</span>
			<strong>{activePlayer?.credits.toLocaleString() ?? '—'} CR</strong>
		</div>
	</header>

	<div class="fleet-strip" aria-label="Fleet standings">
		{#each game.players as player (player.id)}
			<div class="standing" class:active={player.id === game.currentPlayerIndex} style="--livery: {player.livery}">
				<ShipToken
					playerId={player.id}
					hull={player.hull}
					livery={player.livery}
					callsign={player.callsign}
					position={player.position}
					settled={true}
					captured={player.inBlackHole}
					compact={true}
				/>
				<div class="standing-copy">
					<span class="callsign">{player.callsign}</span>
					<span class="credits">{player.credits.toLocaleString()} CR</span>
				</div>
				{#if player.inBlackHole}
					<Badge variant="destructive" class="horizon-badge">HORIZON {player.blackHoleTurns}</Badge>
				{/if}
			</div>
		{/each}
	</div>

	<div class="command-main">
		<DiceTray dice={diceRevealed ? game.lastRoll : null} {tumbling} {rollSerial} />
		<div class="action-panel">
			<div class="phase-label">
				<span class="status-light" class:live={busy}></span>
				{game.phase === 'black-hole-choice'
					? 'EVENT HORIZON DECISION'
					: busy && !settled
						? 'CHOREOGRAPHY IN MOTION'
						: busy
							? 'TURN HANDOFF // STAND BY'
							: 'AWAITING COMMAND'}
			</div>
			{#if game.phase === 'awaiting-roll'}
				<Button class="action-button" data-action="roll" onclick={onRoll} disabled={busy}>
					{activePlayer?.inBlackHole ? 'ROLL ESCAPE DOUBLES' : 'ROLL DICE'}
				</Button>
			{:else if game.phase === 'awaiting-end-turn'}
				<Button class="action-button" data-action="end-turn" onclick={onEndTurn} disabled={busy}>END TURN</Button>
			{:else}
				<div class="escape-actions">
					<Button class="action-button" data-action="pay-escape" onclick={onPayEscape} disabled={busy || (activePlayer?.credits ?? 0) < FUEL_COST}>
						BURN {FUEL_COST} CR + ESCAPE
					</Button>
					<Button class="utility-button" variant="outline" data-action="end-turn" onclick={onEndTurn} disabled={busy}>HOLD / END TURN</Button>
				</div>
			{/if}
			<p class="action-hint">
				{#if game.phase === 'black-hole-choice'}
					Fuel uses the pending roll. Hold to remain trapped.
				{:else if activePlayer?.inBlackHole}
					Doubles free the ship. Failed rolls offer fuel or hold.
				{:else}
					Pass Earth for a 200 CR mission grant.
				{/if}
			</p>
		</div>
	</div>

	<div class="dispatch-log" aria-live="polite" aria-label="Mission dispatch log">
		<span class="eyebrow">MISSION DISPATCH</span>
		{#each dispatch as line (line)}
			<p>{line}</p>
		{/each}
	</div>

	<footer class="utility-bar">
		<span class="telemetry">ORBITAL FLIGHT DECK // HOTSEAT</span>
		<Button class="utility-button" variant="ghost" onclick={onNewGame}>NEW MISSION</Button>
	</footer>
</Card>

<style>
	:global(.command-deck) {
		display: flex;
		height: 100%;
		min-width: 0;
		min-height: 0;
		flex-direction: column;
		gap: 10px;
		overflow: hidden;
		padding: 14px;
		border-color: var(--border-strong);
		border-radius: 5px;
		background:
			linear-gradient(135deg, rgb(75 225 255 / 4%), transparent 42%),
			var(--card);
		box-shadow: inset 0 1px 0 rgb(233 238 251 / 8%), 0 12px 30px rgb(0 0 0 / 35%);
		transform-style: preserve-3d;
	}
	.deck-header {
		display: flex;
		align-items: flex-start;
		justify-content: space-between;
		gap: 10px;
		padding-bottom: 8px;
		border-bottom: 1px solid var(--border);
	}
	.eyebrow {
		display: block;
		color: var(--micro-foreground);
		font-family: var(--font-mono);
		font-size: 10px;
		letter-spacing: 0.13em;
		line-height: 1.3;
	}
	h2 {
		margin: 3px 0 0;
		color: var(--signal-ion);
		font-size: 20px;
		font-weight: 700;
		letter-spacing: 0.04em;
		line-height: 1;
	}
	.reserve-readout {
		text-align: right;
	}
	.reserve-readout span {
		display: block;
		color: var(--micro-foreground);
		font-family: var(--font-mono);
		font-size: 10px;
		letter-spacing: 0.1em;
	}
	.reserve-readout strong {
		display: block;
		margin-top: 3px;
		color: var(--signal-mint);
		font-family: var(--font-mono);
		font-size: 16px;
		font-variant-numeric: tabular-nums;
	}
	.fleet-strip {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(130px, 1fr));
		gap: 5px;
	}
	.standing {
		display: flex;
		min-width: 0;
		align-items: center;
		gap: 5px;
		padding: 4px 6px;
		border: 1px solid var(--border);
		border-left: 2px solid var(--livery);
		border-radius: 3px;
		background: var(--surface-elevated);
	}
	.standing.active {
		border-color: var(--livery);
		background: color-mix(in srgb, var(--livery) 9%, var(--surface-elevated));
	}
	.standing-copy {
		display: flex;
		min-width: 0;
		flex-direction: column;
	}
	.callsign {
		overflow: hidden;
		color: var(--foreground);
		font-size: 11px;
		font-weight: 600;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.credits {
		color: var(--signal-mint);
		font-family: var(--font-mono);
		font-size: 11px;
		font-variant-numeric: tabular-nums;
	}
	:global(.horizon-badge) {
		margin-left: auto;
		font-family: var(--font-mono);
		font-size: 9px;
	}
	.command-main {
		display: grid;
		grid-template-columns: minmax(170px, 0.85fr) minmax(210px, 1.15fr);
		gap: 10px;
		min-height: 0;
	}
	.action-panel {
		display: flex;
		min-width: 0;
		flex-direction: column;
		justify-content: center;
		gap: 9px;
	}
	.phase-label {
		display: flex;
		align-items: center;
		gap: 6px;
		color: var(--micro-foreground);
		font-family: var(--font-mono);
		font-size: 10px;
		letter-spacing: 0.1em;
	}
	.status-light {
		width: 6px;
		height: 6px;
		border-radius: 50%;
		background: var(--signal-ion);
	}
	.status-light.live {
		background: var(--signal-amber);
		box-shadow: 0 0 8px var(--signal-amber);
	}
	:global(.action-button) {
		min-height: 46px;
		border: 1px solid var(--signal-ion);
		background: var(--signal-ion);
		color: var(--primary-foreground);
		font-weight: 700;
		letter-spacing: 0.06em;
		box-shadow: 0 0 14px rgb(75 225 255 / 15%);
	}
	:global(.action-button:hover) {
		background: var(--primary-hover);
	}
	.action-hint {
		margin: 0;
		color: var(--muted-foreground);
		font-size: 10px;
		line-height: 1.35;
	}
	.escape-actions {
		display: flex;
		flex-direction: column;
		gap: 6px;
	}
	.dispatch-log {
		min-height: 42px;
		max-height: 72px;
		overflow-y: auto;
		padding: 7px 9px;
		border: 1px solid var(--border);
		border-radius: 3px;
		background: #070d18;
	}
	.dispatch-log p {
		margin: 4px 0 0;
		color: var(--muted-foreground);
		font-family: var(--font-mono);
		font-size: 10px;
		line-height: 1.35;
	}
	.utility-bar {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 8px;
		margin-top: auto;
	}
	.telemetry {
		color: var(--micro-foreground);
		font-family: var(--font-mono);
		font-size: 10px;
		letter-spacing: 0.08em;
	}
	:global(.utility-button) {
		min-height: 36px;
		font-size: 11px;
	}
	@media (max-width: 600px) {
		:global(.command-deck) {
			gap: 4px;
			padding: 6px;
			overflow: hidden;
		}
		.deck-header { align-items: center; padding-bottom: 3px; line-height: 1; }
		.eyebrow { font-size: 10px; line-height: 1; }
		h2 { margin-top: 1px; font-size: 14px; }
		.reserve-readout span { font-size: 10px; line-height: 1; }
		.reserve-readout strong { margin-top: 1px; font-size: 13px; line-height: 1; }
		.fleet-strip { grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 3px; }
		.standing { min-height: 24px; padding: 2px; gap: 2px; }
		.standing :global(.ship-token.compact) { width: 18px; height: 14px; }
		.callsign { display: none; }
		.credits { font-size: 10px; }
		:global(.horizon-badge) { display: none; }
		.command-main { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 5px; }
		.action-panel { gap: 4px; }
		.phase-label { font-size: 10px; line-height: 1; }
		.action-hint { display: none; }
		.escape-actions { flex-direction: row; gap: 4px; }
		.escape-actions :global(.action-button),
		.escape-actions :global(.utility-button) { padding: 4px; font-size: 9px; white-space: normal; }
		:global(.action-button), :global(.utility-button) { min-height: 44px; font-size: 10px; }
		.dispatch-log { min-height: 24px; max-height: 28px; padding: 2px 4px; }
		.dispatch-log .eyebrow { font-size: 10px; }
		.dispatch-log p { margin-top: 1px; font-size: 10px; line-height: 1.1; }
		.utility-bar { margin-top: 0; }
		.telemetry { display: none; }
		:global(.utility-button) { padding: 0 8px; font-size: 10px; }
	}
	@media (prefers-reduced-motion: reduce) {
		.status-light.live { box-shadow: none; }
	}
</style>
