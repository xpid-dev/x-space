<script lang="ts">
	import { Button } from '$lib/components/ui/button';
	import { Card } from '$lib/components/ui/card';
	import { game } from '$lib/stores/game.svelte';
	import { liveryOf, orbitLabel } from '../board/fleet';
	import ShipToken from '../board/ShipToken.svelte';
	import DiceTray from './DiceTray.svelte';

	const state = $derived(game.state);
	const active = $derived(game.activePlayer);
	const canRoll = $derived(state?.turnPhase === 'roll' && !game.busy);
	const canEnd = $derived(state?.turnPhase === 'end' && !game.busy);

	/**
	 * Scrollable regions need keyboard access (axe scrollable-region-focusable).
	 * The tabindex is set at runtime because the Svelte compiler forbids
	 * static nonnegative tabindex on noninteractive elements.
	 */
	function keyboardScrollable(node: HTMLElement): void {
		node.tabIndex = 0;
	}
</script>

<Card class="command-deck">
	<div class="deck-head">
		<span class="deck-title">COMMAND DECK</span>
		<span class="deck-phase" data-phase={state?.turnPhase ?? 'idle'}>
			{#if !state}STANDBY{:else if state.turnPhase === 'roll'}ROLL PHASE{:else}RESOLVE PHASE{/if}
		</span>
		<Button variant="ghost" size="sm" class="deck-newgame" onclick={() => game.abandon()}>
			NEW GAME
		</Button>
	</div>

	{#if active}
		<div class="deck-commander">
			<span class="commander-ship"><ShipToken hull={active.hull} active /></span>
			<div class="commander-info">
				<span class="commander-name">{active.callsign}</span>
				<span class="commander-credits">{active.credits.toLocaleString('en-US')} CR</span>
			</div>
			<span class="commander-orbit">SEC {orbitLabel(active.pos)}</span>
		</div>
	{/if}

	<div class="fleet-strip" role="list" aria-label="Fleet standings" use:keyboardScrollable>
		{#if state}
			{#each state.players as player (player.id)}
				<div
					class="fleet-chip"
					role="listitem"
					class:chip-active={state.currentPlayerIndex === player.id}
					style="--chip-livery: {liveryOf(player.hull).color};"
				>
					<span class="chip-ship"><ShipToken hull={player.hull} /></span>
					<span class="chip-name">{player.callsign}</span>
					<span class="chip-credits">{player.credits.toLocaleString('en-US')}</span>
					{#if player.inBlackHole}<span class="chip-trapped">TRAPPED</span>{/if}
				</div>
			{/each}
		{/if}
	</div>

	<div class="deck-actions">
		<DiceTray faces={game.diceFaces} />
		<div class="action-column">
			{#if state?.turnPhase === 'end'}
				<Button class="cta-main" size="lg" disabled={!canEnd} onclick={() => game.endTurnAction()}>
					END TURN
				</Button>
			{:else}
				<Button class="cta-main" size="lg" disabled={!canRoll} onclick={() => void game.roll()}>
					ROLL DICE
				</Button>
			{/if}
			<span class="action-hint">
				{#if game.busy}IN FLIGHT — STAND BY{:else if state?.turnPhase === 'roll'}2D6 · SECTOR RING LIVE{:else}HANDOFF TO NEXT COMMANDER{/if}
			</span>
		</div>
	</div>

	<div class="dispatch-log" role="log" aria-label="Mission dispatch log" use:keyboardScrollable>
		{#each game.log as line, lineIndex (lineIndex)}
			<p class="log-line" class:log-newest={lineIndex === 0}>{line}</p>
		{:else}
			<p class="log-line log-empty">Awaiting first dispatch…</p>
		{/each}
	</div>
</Card>

<style>
	/* Card root: styled via :global because scoped CSS cannot match a child
	   component's root element (verified against the Svelte compiler). */
	:global(.command-deck) {
		position: relative;
		width: 100%;
		height: 100%;
		display: flex;
		flex-direction: column;
		gap: 8px;
		padding: 12px;
		border-radius: var(--radius-lg);
		border-color: var(--border-strong);
		background:
			linear-gradient(180deg, rgba(75, 225, 255, 0.05), transparent 22%),
			color-mix(in srgb, var(--card) 92%, transparent);
		backdrop-filter: blur(6px);
		box-shadow:
			inset 0 1px 0 rgba(233, 238, 251, 0.08),
			0 12px 34px rgba(0, 0, 0, 0.55);
		overflow: hidden;
	}

	:global(.command-deck)::before,
	:global(.command-deck)::after {
		content: '';
		position: absolute;
		width: 12px;
		height: 12px;
		border-color: var(--signal-ion);
		border-style: solid;
		opacity: 0.6;
		pointer-events: none;
	}

	:global(.command-deck)::before {
		top: -1px;
		left: -1px;
		border-width: 1px 0 0 1px;
	}

	:global(.command-deck)::after {
		bottom: -1px;
		right: -1px;
		border-width: 0 1px 1px 0;
	}

	.deck-head {
		flex: none;
		display: flex;
		align-items: center;
		gap: 8px;
	}

	.deck-title {
		font-family: var(--font-display);
		font-weight: 700;
		font-size: 12px;
		letter-spacing: 0.2em;
		color: var(--foreground);
	}

	.deck-phase {
		font-family: var(--font-mono);
		font-size: 9px;
		letter-spacing: 0.14em;
		color: var(--signal-ion);
		border: 1px solid color-mix(in srgb, var(--signal-ion) 40%, transparent);
		border-radius: 3px;
		padding: 2px 6px;
	}

	:global(.deck-newgame) {
		margin-left: auto;
		min-height: 48px;
		padding-inline: 12px;
		font-family: var(--font-mono);
		font-size: 10px;
		letter-spacing: 0.12em;
		color: var(--muted-foreground);
	}

	.deck-commander {
		flex: none;
		display: flex;
		align-items: center;
		gap: 10px;
		padding: 8px 10px;
		border: 1px solid var(--border);
		border-radius: var(--radius-md);
		background: color-mix(in srgb, var(--surface-elevated) 75%, transparent);
	}

	.commander-ship {
		width: 26px;
		height: 26px;
		flex: none;
	}

	.commander-info {
		display: flex;
		flex-direction: column;
		min-width: 0;
	}

	.commander-name {
		font-family: var(--font-display);
		font-weight: 700;
		font-size: 14px;
		letter-spacing: 0.08em;
		color: var(--foreground);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.commander-credits {
		font-family: var(--font-mono);
		font-variant-numeric: tabular-nums;
		font-size: 11px;
		color: var(--signal-mint);
	}

	.commander-orbit {
		margin-left: auto;
		font-family: var(--font-mono);
		font-size: 10px;
		letter-spacing: 0.1em;
		color: var(--micro-foreground);
		white-space: nowrap;
	}

	.fleet-strip {
		flex: none;
		display: flex;
		gap: 6px;
		overflow-x: auto;
		scrollbar-width: thin;
	}

	.fleet-strip:focus-visible,
	.dispatch-log:focus-visible {
		outline: 1px solid var(--signal-ion);
		outline-offset: 2px;
	}

	.fleet-chip {
		flex: none;
		display: flex;
		align-items: center;
		gap: 6px;
		padding: 4px 8px;
		border: 1px solid var(--border);
		border-radius: var(--radius-sm);
		background: color-mix(in srgb, var(--surface-elevated) 60%, transparent);
	}

	.chip-active {
		border-color: color-mix(in srgb, var(--chip-livery) 65%, transparent);
		box-shadow: 0 0 8px color-mix(in srgb, var(--chip-livery) 30%, transparent);
	}

	.chip-ship {
		width: 16px;
		height: 16px;
		flex: none;
	}

	.chip-name {
		font-family: var(--font-display);
		font-weight: 600;
		font-size: 10px;
		letter-spacing: 0.06em;
		color: var(--foreground);
	}

	.chip-credits {
		font-family: var(--font-mono);
		font-variant-numeric: tabular-nums;
		font-size: 10px;
		color: var(--muted-foreground);
	}

	.chip-trapped {
		font-family: var(--font-mono);
		font-size: 8px;
		letter-spacing: 0.1em;
		color: var(--signal-crimson);
		border: 1px solid color-mix(in srgb, var(--signal-crimson) 55%, transparent);
		border-radius: 3px;
		padding: 1px 4px;
	}

	.deck-actions {
		flex: none;
		display: flex;
		align-items: center;
		gap: 12px;
	}

	.action-column {
		display: flex;
		flex-direction: column;
		gap: 6px;
		min-width: 0;
		flex: 1;
	}

	:global(.cta-main) {
		width: 100%;
		min-height: 48px;
		font-family: var(--font-display);
		font-weight: 700;
		letter-spacing: 0.16em;
		box-shadow: 0 0 18px rgba(75, 225, 255, 0.28);
	}

	.action-hint {
		font-family: var(--font-mono);
		font-size: 9px;
		letter-spacing: 0.12em;
		color: var(--micro-foreground);
		text-align: center;
	}

	.dispatch-log {
		flex: 1;
		min-height: 40px;
		overflow-y: auto;
		border-top: 1px solid var(--border);
		padding-top: 6px;
		display: flex;
		flex-direction: column;
		gap: 3px;
		scrollbar-width: thin;
		scrollbar-color: var(--border-strong) transparent;
	}

	.log-line {
		font-family: var(--font-mono);
		font-variant-numeric: tabular-nums;
		font-size: 10px;
		line-height: 1.45;
		letter-spacing: 0.02em;
		color: var(--muted-foreground);
	}

	.log-newest {
		color: var(--foreground);
	}

	.log-empty {
		color: var(--micro-foreground);
	}

	/* Docked mobile deck: tighter rhythm so every HUD section — including a
	   scrollable dispatch-log window — stays visible inside the fixed dock
	   height, even with a 4-ship fleet strip. */
	@media (max-width: 767px) {
		:global(.command-deck) {
			gap: 4px;
			padding: 8px;
		}

		:global(.deck-newgame) {
			min-height: 44px;
		}

		.deck-commander {
			padding: 2px 8px;
		}

		.fleet-chip {
			padding: 2px 6px;
		}

		:global(.cta-main) {
			min-height: 46px;
		}

		.deck-actions {
			gap: 8px;
		}

		.action-column {
			gap: 4px;
		}

		.action-hint {
			line-height: 1.2;
		}

		.dispatch-log {
			min-height: 28px;
		}
	}
</style>
