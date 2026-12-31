<script lang="ts">
	import { Badge } from '$lib/components/ui/badge';
	import { Button } from '$lib/components/ui/button';
	import { Card, CardContent, CardHeader, CardTitle } from '$lib/components/ui/card';
	import { getActivePlayer } from '$lib/engine/game';
	import { BLACK_HOLE_FUEL_COST } from '$lib/engine/types';
	import type { GameState } from '$lib/engine/types';
	import { formatCredits } from '$lib/format';
	import ShipToken from '../board/ShipToken.svelte';
	import DiceTray from './DiceTray.svelte';

	interface Props {
		game: GameState;
		animating: boolean;
		diceTumbling: boolean;
		reducedMotion: boolean;
		log: readonly string[];
		onRoll: (paid?: boolean) => void;
		onEndTurn: () => void;
		onNewGame: () => void;
	}

	let {
		game,
		animating,
		diceTumbling,
		reducedMotion,
		log,
		onRoll,
		onEndTurn,
		onNewGame,
	}: Props = $props();

	let active = $derived(getActivePlayer(game));
	let trapped = $derived(active.blackHole.status === 'trapped');
</script>

<Card
	class="command-deck"
	data-command-deck
	data-settled={animating ? 'false' : 'true'}
	data-active-player={active.id}
	data-phase={game.phase}
>
	<CardHeader class="deck-header">
		<div>
			<div class="eyebrow">ORBITAL OPERATIONS // ACTIVE COMMAND</div>
			<CardTitle class="commander-title">{active.name}</CardTitle>
		</div>
		<div class="active-readout">
			<span class="credit-label">RESERVE</span>
			<strong>{formatCredits(active.credits)}</strong>
			<span class="sector-label">SECTOR {active.position.toString().padStart(2, '0')}</span>
		</div>
	</CardHeader>
	<CardContent class="deck-content">
		{#if active.blackHole.status === 'trapped'}
			<div class="horizon-alert" role="status">
				<span>EVENT HORIZON LOCK</span>
				<strong>{active.blackHole.turns} / 3 TRAPPED TURNS</strong>
				<small>Roll doubles, burn {BLACK_HOLE_FUEL_COST} CR fuel, or auto-pay on turn 3.</small>
			</div>
		{/if}

		<div class={`standings players-${game.players.length}`} aria-label="Fleet standings">
			{#each game.players as player (player.id)}
				<div class="standing" class:active={player.id === active.id}>
					<ShipToken
						fleet={player.fleet}
						playerId={player.id}
						label={player.name}
						position={player.position}
					/>
					<div class="standing-copy">
						<span>{player.name}</span>
						<strong>{formatCredits(player.credits)}</strong>
					</div>
					{#if player.blackHole.status === 'trapped'}
						<Badge variant="destructive" class="horizon-badge">HOLD</Badge>
					{:else}
						<span class="standing-sector">{player.position.toString().padStart(2, '0')}</span>
					{/if}
				</div>
			{/each}
		</div>

		<DiceTray roll={game.lastRoll} tumbling={diceTumbling} {reducedMotion} />

		<div class="action-row">
			{#if game.phase === 'awaiting-end-turn'}
				<Button class="primary-action" onclick={onEndTurn} disabled={animating}>
					END TURN <span aria-hidden="true">→</span>
				</Button>
			{:else}
				{#if trapped}
					<Button
						variant="outline"
						class="escape-action"
						onclick={() => onRoll(true)}
						disabled={animating}
					>
						PAY {BLACK_HOLE_FUEL_COST} CR + ROLL
					</Button>
				{/if}
				<Button class="primary-action" onclick={() => onRoll(false)} disabled={animating}>
					{trapped ? 'ROLL WITHOUT FUEL' : 'ROLL DICE'}
				</Button>
			{/if}
		</div>

		<div class="utility-row">
			<Badge variant="outline" class="hotseat-badge">HOTSEAT // LOCAL</Badge>
			<Button variant="ghost" size="sm" onclick={onNewGame}>NEW GAME</Button>
		</div>

		<section class="dispatch" aria-label="Mission dispatch log">
			<div class="dispatch-heading">
				<span>MISSION DISPATCH</span><span class="live-indicator">● LIVE</span>
			</div>
			<div class="dispatch-log" aria-live="polite">
				{#each log as entry, index (index)}
					<p>{entry}</p>
				{/each}
			</div>
		</section>
	</CardContent>
</Card>

<style>
	:global(.command-deck) {
		width: min(100%, 960px);
		height: 100%;
		max-height: 760px;
		overflow: auto;
		border-color: var(--border-strong);
		background:
			linear-gradient(135deg, rgba(75, 225, 255, 0.035), transparent 38%),
			var(--card);
		box-shadow: 0 18px 50px rgba(0, 0, 0, 0.42), inset 0 1px rgba(233, 238, 251, 0.07);
	}
	:global(.deck-header) {
		display: flex;
		flex-direction: row;
		align-items: flex-start;
		justify-content: space-between;
		gap: 12px;
		padding: 16px 18px 12px;
		border-bottom: 1px solid var(--border);
	}
	.eyebrow,
	.credit-label,
	.sector-label {
		color: var(--micro-foreground);
		font-family: var(--font-mono);
		font-size: 9px;
		letter-spacing: 0.13em;
	}
	:global(.commander-title) {
		margin-top: 5px;
		color: var(--signal-ion);
		font-size: 24px;
		letter-spacing: 0.04em;
		text-transform: uppercase;
	}
	.active-readout {
		display: flex;
		flex-direction: column;
		align-items: flex-end;
		gap: 2px;
		font-family: var(--font-mono);
	}
	.active-readout strong {
		color: var(--signal-mint);
		font-size: 19px;
		font-variant-numeric: tabular-nums;
	}
	.sector-label { color: var(--foreground); }
	:global(.deck-content) {
		display: flex;
		flex-direction: column;
		gap: 12px;
		padding: 12px 18px 16px;
	}
	.horizon-alert {
		display: grid;
		grid-template-columns: 1fr auto;
		gap: 3px 10px;
		padding: 8px 10px;
		border: 1px solid color-mix(in srgb, var(--signal-crimson) 60%, transparent);
		background: color-mix(in srgb, var(--signal-crimson) 9%, var(--card));
		color: var(--signal-crimson);
		font-family: var(--font-mono);
		font-size: 10px;
	}
	.horizon-alert strong { font-size: 10px; }
	.horizon-alert small {
		grid-column: 1 / -1;
		color: var(--muted-foreground);
		font-family: var(--font-sans);
		font-size: 11px;
	}
	.standings {
		display: grid;
		grid-template-columns: repeat(4, minmax(0, 1fr));
		gap: 7px;
	}
	.standing {
		display: flex;
		align-items: center;
		gap: 7px;
		min-width: 0;
		min-height: 52px;
		padding: 6px;
		border: 1px solid var(--border);
		background: var(--surface-elevated);
	}
	.standing.active { border-color: var(--signal-ion); }
	.standing-copy {
		display: flex;
		flex: 1;
		flex-direction: column;
		min-width: 0;
	}
	.standing-copy span {
		overflow: hidden;
		color: var(--muted-foreground);
		font-size: 10px;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.standing-copy strong {
		font-family: var(--font-mono);
		font-size: 12px;
		font-variant-numeric: tabular-nums;
		white-space: nowrap;
	}
	.standings.players-2 { grid-template-columns: repeat(2, minmax(0, 1fr)); }
	.standings.players-3 { grid-template-columns: repeat(3, minmax(0, 1fr)); }
	.standing-sector {
		color: var(--micro-foreground);
		font-family: var(--font-mono);
		font-size: 10px;
	}
	:global(.horizon-badge) { padding: 2px 4px; font-size: 8px; }
	.action-row {
		display: flex;
		flex-wrap: wrap;
		gap: 9px;
	}
	:global(.primary-action) {
		flex: 1;
		min-width: 150px;
		background: var(--signal-ion);
		color: var(--primary-foreground);
		font-weight: 700;
		letter-spacing: 0.08em;
		box-shadow: 0 0 16px rgba(75, 225, 255, 0.16);
	}
	:global(.escape-action) {
		flex: 1;
		min-width: 150px;
		border-color: var(--signal-amber);
		color: var(--signal-amber);
		font-size: 11px;
	}
	.utility-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 8px;
	}
	:global(.hotseat-badge) {
		color: var(--micro-foreground);
		font-family: var(--font-mono);
		font-size: 8px;
		letter-spacing: 0.1em;
	}
	.dispatch {
		border-top: 1px solid var(--border);
		padding-top: 9px;
	}
	.dispatch-heading {
		display: flex;
		justify-content: space-between;
		color: var(--micro-foreground);
		font-family: var(--font-mono);
		font-size: 9px;
		letter-spacing: 0.12em;
	}
	.live-indicator { color: var(--signal-mint); }
	.dispatch-log {
		max-height: 92px;
		overflow-y: auto;
		margin-top: 6px;
		scrollbar-color: var(--border-strong) transparent;
	}
	.dispatch-log p {
		margin: 0 0 4px;
		color: var(--muted-foreground);
		font-family: var(--font-mono);
		font-size: 10px;
		line-height: 1.35;
	}
	.dispatch-log p:first-child { color: var(--foreground); }
	@media (max-width: 900px) {
		.standings,
		.standings.players-3,
		.standings.players-4 {
			grid-template-columns: repeat(2, minmax(0, 1fr));
		}
		.standing { gap: 4px; padding: 5px; }
		.standing-copy strong { font-size: 11px; }
	}
	@media (max-width: 700px) {
		:global(.command-deck) {
			height: auto;
			max-height: none;
			overflow: visible;
		}
		:global(.deck-header) { padding: 13px 12px 10px; }
		:global(.commander-title) { font-size: 20px; }
		.active-readout strong { font-size: 16px; }
		:global(.deck-content) { padding: 10px 12px 13px; gap: 8px; }
		.standings { grid-template-columns: repeat(2, minmax(0, 1fr)); }
		.standing { min-height: 50px; }
		.dispatch-log { max-height: 40px; }
	}
	@media (max-width: 390px) {
		.standing-copy span { font-size: 9px; }
		.standing-copy strong { font-size: 11px; }
		:global(.horizon-badge) { display: none; }
	}
</style>
