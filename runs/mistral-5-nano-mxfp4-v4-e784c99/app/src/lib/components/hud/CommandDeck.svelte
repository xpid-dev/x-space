<script lang="ts">
	import { Badge } from '$lib/components/ui/badge';
	import { Button } from '$lib/components/ui/button';
	import { Card } from '$lib/components/ui/card';
	import { ScrollArea } from '$lib/components/ui/scroll-area';
	import ShipToken from '$lib/components/board/ShipToken.svelte';
	import { ESCAPE_THRUSTER_ID } from '$lib/engine/cards';
	import { FUEL_ESCAPE_COST } from '$lib/engine/game';
	import { decisionPlayer } from '$lib/engine/turn';
	import type { DiceRoll, GameState, Player } from '$lib/engine/types';
	import DiceTray from './DiceTray.svelte';
	import AiSpeedControl from './AiSpeedControl.svelte';
	import type { AiSpeed } from '$lib/stores/ai';
	import GraphicsModeControl from './GraphicsModeControl.svelte';
	import type { GraphicsCapabilities, GraphicsMode } from '$lib/stores/graphics';

	let {
		game,
		dice,
		choreography,
		dispatch,
		resolutionOpen,
		constructionActive,
		onRoll,
		onEndTurn,
		onPayFuel,
		onTrade,
		onThruster,
		onHelp,
		onReset,
		muted,
		onToggleMute,
		graphicsMode,
		graphicsCapabilities,
		onGraphicsModeChange,
		aiSpeed,
		onAiSpeedChange,
		aiTurnActive = false,
		motionScale = 1,
	}: {
		game: GameState;
		dice: DiceRoll | null;
		choreography: string;
		dispatch: readonly string[];
		resolutionOpen: boolean;
		constructionActive: boolean;
		onRoll: () => void;
		onEndTurn: () => void;
		onPayFuel: () => void;
		onTrade: () => void;
		onThruster: () => void;
		onHelp: () => void;
		onReset: () => void;
		muted: boolean;
		onToggleMute: () => void;
		graphicsMode: GraphicsMode;
		graphicsCapabilities: GraphicsCapabilities;
		onGraphicsModeChange: (mode: GraphicsMode) => void;
		aiSpeed: AiSpeed;
		onAiSpeedChange: (speed: AiSpeed) => void;
		aiTurnActive?: boolean;
		motionScale?: number;
	} = $props();

	let currentPlayer = $derived(decisionPlayer(game));
	let busy = $derived(choreography !== 'settled' || constructionActive || resolutionOpen || aiTurnActive);
	let canPay = $derived(
		game.phase === 'roll' && currentPlayer.inBlackHole && currentPlayer.credits >= FUEL_ESCAPE_COST && !busy && !resolutionOpen,
	);

	function locationLabel(player: Player, phase: string): string {
		if (player.inBlackHole) return 'EVENT HORIZON LOCK';
		const sector = String(player.position).padStart(2, '0');
		return phase === 'flying'
			? `EN ROUTE TO SECTOR ${sector} · ${player.controller.type === 'ai' ? 'AI PILOT' : 'HUMAN PILOT'}`
			: `SECTOR ${sector} · ${player.controller.type === 'ai' ? 'AI PILOT' : 'HUMAN PILOT'}`;
	}
</script>

<Card class="command-deck" data-command-deck>
	<div class="deck-inner">
		<header class="deck-header">
			<div class="deck-kicker"><span class="status-dot"></span> COMMAND DECK <span class="deck-code">CD-28 · ROUND {game.round}{game.modifiers.turnLimit ? ' / 20' : ''}</span></div>
			<div class="commander-row">
				<div class="commander-ship"><ShipToken player={currentPlayer} space={currentPlayer.position} active context="hud" /></div>
				<div class="commander-copy">
					<h2>{currentPlayer.name}</h2>
					<p>{locationLabel(currentPlayer, choreography)}</p>
				</div>
				<div class="credit-readout"><strong>{currentPlayer.credits.toLocaleString()}</strong><span>CR</span></div>
			</div>
		</header>

		<div class="fleet-strip" class:compact={game.players.length > 2} role="group" aria-label="Fleet standings">
			{#each game.players as player (player.id)}
				<div class="fleet-chip" class:current={player.id === currentPlayer.id} style={`--livery: ${player.livery};`}>
					<div class="fleet-ship"><ShipToken player={player} space={player.position} active={player.id === currentPlayer.id} context="hud" /></div>
					<div class="fleet-copy"><span>{player.name}</span><strong>{player.credits.toLocaleString()} CR</strong></div>
					{#if player.escapeThrusters.length > 0}<span class="thruster-mark" title="Escape Thruster kept">ESC</span>{/if}
					{#if player.bankrupt}<Badge variant="outline">OUT</Badge>{:else if player.inBlackHole}<Badge variant="destructive">TRAPPED</Badge>{/if}
				</div>
			{/each}
		</div>

		<div class="deck-middle">
			<DiceTray {dice} phase={choreography} {motionScale} />
			<div class="turn-readout">
				<span class="micro-label">TURN SEQUENCE</span>
				<strong>{game.phase === 'roll' ? 'AWAITING ROLL' : 'RESOLVE TURN'}</strong>
				<span>{aiTurnActive ? 'AI PILOT ACTING · CONTROLS LOCKED' : constructionActive ? 'CONSTRUCTION LOCK-IN' : resolutionOpen ? 'AWAITING PILOT CLEARANCE' : choreography !== 'settled' ? 'CHOREOGRAPHY IN FLIGHT' : 'FLIGHT DECK NOMINAL'}</span>
			</div>
		</div>

		<div class="action-row">
			{#if game.phase === 'roll'}
				{#if currentPlayer.inBlackHole}
					{#if currentPlayer.escapeThrusters.includes(ESCAPE_THRUSTER_ID)}
						<Button variant="outline" class="fuel-button thruster-button" disabled={busy} onclick={onThruster}>USE THRUSTER</Button>
					{/if}
					<Button variant="outline" class="fuel-button" disabled={!canPay} onclick={onPayFuel}>BURN {FUEL_ESCAPE_COST} CR FUEL</Button>
				{/if}
				<Button class="action-button" disabled={busy} onclick={onRoll}>ROLL DICE</Button>
			{:else if game.phase === 'end-turn'}
				<Button class="action-button" disabled={busy} onclick={onEndTurn}>END TURN</Button>
			{:else}
				<Button class="action-button" disabled>RESOLUTION ACTIVE</Button>
			{/if}
			<Button variant="outline" class="action-button trade-button" data-trade-open disabled={busy || currentPlayer.controller.type === 'ai'} onclick={onTrade}>TRADE OFFER</Button>
		</div>
		{#if currentPlayer.inBlackHole && game.phase === 'roll'}
			<p class="escape-hint">Roll doubles, burn {FUEL_ESCAPE_COST} CR fuel, or use a kept Escape Thruster. The third non-double charges 50 CR fuel or starts liquidation if unaffordable.</p>
		{/if}
		<div class="dispatch-block">
			<div class="dispatch-heading"><span>MISSION DISPATCH</span><span>LIVE</span></div>
			<ScrollArea class="dispatch-scroll">
				<div class="dispatch-list">
					{#each [...dispatch].reverse() as entry, index (`${dispatch.length - index}-${entry}`)}
						<p>{entry}</p>
					{/each}
				</div>
			</ScrollArea>
		</div>

		<footer class="utility-row">
			<div class="utility-actions">
				<Button variant="ghost" class="utility-button mute-button" data-mute-toggle aria-label={muted ? 'Unmute sound' : 'Mute sound'} aria-pressed={muted} onclick={onToggleMute}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9H4Z" fill="currentColor" /><path d={muted ? 'm16 9 5 6m0-6-5 6' : 'M16 8c2 2 2 6 0 8m3-11c4 4 4 10 0 14'} fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" /></svg><span>{muted ? 'UNMUTE' : 'MUTE'}</span></Button>
				<Button variant="ghost" class="utility-button" onclick={onReset}>NEW MISSION</Button>
				<Button variant="ghost" class="utility-button" onclick={onHelp}>FLIGHT MANUAL</Button>
				<AiSpeedControl mode={aiSpeed} onChange={onAiSpeedChange} />
				<GraphicsModeControl
					mode={graphicsMode}
					onChange={onGraphicsModeChange}
					compact
					disabled={graphicsCapabilities.reducedMotion || !graphicsCapabilities.canvas}
					disabledReason={graphicsCapabilities.reducedMotion ? 'Reduced motion requires Classic HUD' : 'Canvas is unavailable'}
				/>
			</div>
			<span>{game.players.every((player) => player.controller.type === 'ai') ? 'ALL-AI SPECTATOR' : game.players.some((player) => player.controller.type === 'ai') ? 'HUMAN + AI MISSION' : 'LOCAL HOTSEAT'} · 2–4 PILOTS</span>
		</footer>
	</div>
</Card>

<style>
	:global(.command-deck) {
		width: 100%;
		height: 100%;
		overflow: hidden;
		border-color: var(--border-strong);
		background: linear-gradient(155deg, rgb(17 27 47 / 97%), rgb(10 16 29 / 98%));
		box-shadow: inset 0 1px 0 rgb(233 238 251 / 8%), 0 14px 35px rgb(0 0 0 / 50%);
	}
	.deck-inner { display: flex; flex-direction: column; gap: 9px; height: 100%; min-height: 0; padding: 13px; }
	.deck-header { position: relative; display: flex; flex-direction: column; gap: 8px; }
	.deck-kicker { display: flex; align-items: center; gap: 6px; padding-right: 62px; color: var(--signal-ion); font-family: var(--font-mono); font-size: 11px; letter-spacing: .14em; }
	.status-dot { width: 6px; height: 6px; border-radius: 50%; background: var(--signal-mint); box-shadow: 0 0 7px var(--signal-mint); }
	.deck-code { margin-left: auto; color: var(--micro-foreground); }
	.utility-row :global(.mute-button) { min-width: 44px; padding: 0 8px; color: var(--muted-foreground); font-family: var(--font-mono); font-size: 10px; }
	.utility-row :global(.mute-button svg) { width: 17px; height: 17px; }
	.commander-row { display: flex; align-items: center; gap: 9px; }
	.commander-ship { flex: 0 0 38px; width: 38px; height: 38px; padding: 4px; border: 1px solid var(--border-strong); border-radius: 5px; background: var(--background); }
	.commander-copy { flex: 1 1 auto; min-width: 0; }
	.commander-copy h2 { margin: 0; font-size: 17px; line-height: 1; letter-spacing: .04em; overflow-wrap: anywhere; white-space: normal; }
	.commander-copy p { margin: 5px 0 0; color: var(--muted-foreground); font-family: var(--font-mono); font-size: 10px; letter-spacing: .08em; }
	.credit-readout { display: flex; flex: 0 0 auto; align-items: baseline; gap: 4px; margin-left: auto; font-family: var(--font-mono); font-variant-numeric: tabular-nums; white-space: nowrap; }
	.credit-readout strong { color: var(--signal-mint); font-size: 18px; }
	.credit-readout span { color: var(--muted-foreground); font-size: 9px; }
	.fleet-strip { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 5px; }
	.fleet-chip { display: flex; align-items: center; gap: 5px; min-width: 0; min-height: 38px; padding: 4px 5px; border: 1px solid var(--border); border-radius: 4px; background: rgb(6 10 19 / 55%); }
	.fleet-chip.current { border-color: color-mix(in srgb, var(--livery) 65%, var(--border)); }
	.fleet-ship { flex: 0 0 25px; width: 25px; height: 25px; }
	.fleet-copy { display: flex; flex-direction: column; min-width: 0; }
	.fleet-copy span { overflow: visible; color: var(--muted-foreground); font-size: 10px; overflow-wrap: anywhere; text-overflow: clip; white-space: normal; }
	.fleet-copy strong { font-family: var(--font-mono); font-size: 12px; font-variant-numeric: tabular-nums; }
	.fleet-chip :global(.badge) { margin-left: auto; padding: 2px 3px; font-size: 9px; }
	.deck-middle { display: grid; grid-template-columns: minmax(0, 1.35fr) minmax(0, 1fr); gap: 8px; align-items: stretch; }
	.turn-readout { display: flex; flex-direction: column; justify-content: center; gap: 5px; min-width: 0; padding: 7px; border-left: 1px solid var(--border-strong); }
	.micro-label { color: var(--micro-foreground); font-family: var(--font-mono); font-size: 10px; letter-spacing: .12em; }
	.turn-readout strong { color: var(--signal-ion); font-size: 11px; line-height: 1.1; }
	.turn-readout > span:last-child { color: var(--muted-foreground); font-family: var(--font-mono); font-size: 10px; line-height: 1.3; }
	.action-row { display: flex; flex-wrap: wrap; gap: 7px; }
	.thruster-mark { margin-left: auto; color: var(--signal-ion); font-family: var(--font-mono); font-size: 9px; }
	.action-row :global(.action-button), .action-row :global(.fuel-button) { min-height: 44px; height: 44px; flex: 1; font-size: 12px; letter-spacing: .08em; }
	.action-row :global(.action-button.warning) { background: var(--signal-crimson); color: var(--destructive-foreground); }
	.action-row :global(.action-button:disabled) { opacity: 1; border: 1px solid var(--border-strong); background: var(--surface-elevated); color: var(--muted-foreground); }
	.escape-hint { margin: -2px 0 0; color: var(--signal-amber); font-family: var(--font-mono); font-size: 9px; line-height: 1.35; }
	.dispatch-block { display: flex; flex: 1; flex-direction: column; min-height: 52px; overflow: hidden; border: 1px solid var(--border); border-radius: 4px; background: rgb(6 10 19 / 45%); }
	.dispatch-heading { display: flex; justify-content: space-between; padding: 5px 7px; border-bottom: 1px solid var(--border); color: var(--micro-foreground); font-family: var(--font-mono); font-size: 10px; letter-spacing: .12em; }
	.dispatch-heading span:last-child { color: var(--signal-mint); }
	.dispatch-block :global(.dispatch-scroll) { flex: 1; min-height: 0; }
	.dispatch-list { display: flex; flex-direction: column; gap: 4px; padding: 6px 7px; }
	.dispatch-list p { margin: 0; color: var(--muted-foreground); font-family: var(--font-mono); font-size: 11px; line-height: 1.35; }
	.dispatch-list p:first-child { color: var(--foreground); }
	.utility-row { display: flex; align-items: center; justify-content: space-between; gap: 6px; }
	.utility-actions { display: flex; gap: 4px; }
	.utility-row :global(.utility-button) { min-height: 44px; height: 44px; padding: 0 10px; font-size: 11px; }
	.utility-row :global(.graphics-mode-control) { flex: 0 0 auto; }
	.utility-row > span { color: var(--micro-foreground); font-family: var(--font-mono); font-size: 9px; line-height: 1.2; text-align: right; }
	@media (max-width: 900px) {
		.utility-row { display: grid; grid-template-columns: 1fr; }
		.utility-row > span { display: none; }
		.utility-actions { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); width: 100%; }
		.utility-row :global(.graphics-mode-control) { width: 100%; grid-column: span 2; }
	}
	@media (max-width: 639px) {
		.deck-inner { gap: 4px; padding: 9px; }
		.deck-header { order: 0; gap: 4px; min-height: 0; }
		.deck-kicker { display: none; }
		.commander-copy h2 { font-size: 15px; }
		.credit-readout strong { font-size: 16px; }
		.fleet-chip { min-height: 28px; }
		.fleet-strip { order: 6; }
		.fleet-strip.compact { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 3px; }
		.fleet-strip.compact .fleet-chip { position: relative; gap: 3px; padding: 2px; }
		.fleet-strip.compact .fleet-ship { flex-basis: 20px; width: 20px; height: 20px; }
		.fleet-strip.compact .fleet-copy span { font-size: 10px; line-height: 1; }
		.fleet-strip.compact .fleet-copy strong { font-size: 12px; line-height: 1; }
		.fleet-strip.compact .fleet-chip :global(.badge) { position: absolute; top: 2px; right: 2px; padding: 1px 2px; font-size: 9px; }
		.deck-middle { order: 7; grid-template-columns: minmax(0, 1.25fr) minmax(0, 1fr); }
		.turn-readout { padding: 5px; }
		.dispatch-block { order: 8; flex: 0 0 auto; height: auto; min-height: 64px; }
		.dispatch-list p { font-size: 11px; }
		.utility-row { order: 9; }
		.utility-row > span { display: none; }
		.utility-actions { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); width: 100%; }
		.utility-row :global(.utility-button) { flex: 1; width: auto; min-width: 0; padding: 0 8px; font-size: 11px; }
		.utility-row :global(.graphics-mode-control) { width: 100%; min-width: 0; padding: 0 8px; grid-column: 1 / -1; }
		.action-row { order: 1; }
		.action-row :global(.fuel-button), .action-row :global(.action-button) { flex: 1 1 130px; }
		.escape-hint { order: 4; }
	}
</style>
