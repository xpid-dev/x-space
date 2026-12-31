<script lang="ts">
	/**
	 * Center Command Deck: active commander status, fleet standings, recessed
	 * 3D dice tray, the Ion Cyan primary action CTA, and the dispatch log.
	 * Built on the shadcn-svelte Card/Badge/Button primitives + HUD corner ticks.
	 */
	import type { DieValue, GameState } from '$lib/engine/types';
	import { padIndex } from '$lib/view/space-meta';

	import { Badge } from '$lib/components/ui/badge';
	import { Button } from '$lib/components/ui/button';
	import { hullForSeat } from '$lib/view/fleet';

	import ShipToken from '../board/ShipToken.svelte';
	import ActionLog from './ActionLog.svelte';
	import CornerTicks from './CornerTicks.svelte';
	import DiceTray from './DiceTray.svelte';
	import type { DispatchLine } from '$lib/view/dispatch';

	let {
		game,
		busy,
		dispatch,
		diceFaces,
		dicePhase,
		diceKey,
		diceTumbleMs,
		onRoll,
		onEndTurn,
		onFuel,
		onHold,
		onNewGame,
	}: {
		game: GameState;
		busy: boolean;
		dispatch: readonly DispatchLine[];
		diceFaces: readonly [DieValue, DieValue] | null;
		dicePhase: 'idle' | 'tumbling' | 'settled';
		diceKey: number;
		diceTumbleMs: number;
		onRoll: () => void;
		onEndTurn: () => void;
		onFuel: () => void;
		onHold: () => void;
		onNewGame: () => void;
	} = $props();

	const active = $derived(game.players[game.currentPlayerIndex]);
	const status = $derived.by(() => {
		if (!active) return 'STANDBY';
		if (game.phase === 'awaiting-fuel') return 'BURN FUEL OR HOLD POSITION';
		if (game.phase === 'awaiting-end') return 'SECTOR SECURED — END TURN';
		if (active.inBlackHole) return 'EVENT HORIZON — ROLL DOUBLES OR BURN FUEL';
		return 'TACTICAL INPUT REQUIRED';
	});
	const canFuel = $derived(
		active !== undefined && active.credits >= 50 && !busy && game.phase === 'awaiting-fuel',
	);
</script>

<section class="command-deck" aria-label="Command deck">
	<CornerTicks />

	<header class="deck-header">
		<div class="deck-title-group">
			<h2 class="deck-title">COMMAND DECK</h2>
			<span class="deck-round">ROUND {game.round}</span>
		</div>
		<Button variant="ghost" size="sm" type="button" class="deck-newgame" onclick={onNewGame}>
			NEW GAME
		</Button>
	</header>

	<div class="deck-commander">
		{#if active}
			<span class="commander-hull" style:--livery={active.livery}>
				<ShipToken hull={hullForSeat(active.id).id} livery={active.livery} />
			</span>
			<div class="commander-info">
				<span class="commander-name" style:color={active.livery}>{active.name}</span>
				<span class="commander-status">{status}</span>
			</div>
			{#if active.inBlackHole}
				<Badge variant="destructive" class="trap-badge">EVENT HORIZON</Badge>
			{/if}
		{/if}
	</div>

	<ul class="fleet-standings" aria-label="Fleet standings">
		{#each game.players as player, seat (player.id)}
			{@const hull = hullForSeat(seat)}
			<li
				class="standing-chip"
				class:standing-active={seat === game.currentPlayerIndex}
				style:--livery={player.livery}
			>
				<span class="standing-hull"><ShipToken hull={hull.id} livery={player.livery} /></span>
				<span class="standing-body">
					<span class="standing-name">{player.name}</span>
					<span class="standing-stats">
						SEC {padIndex(player.position)} · {player.credits} CR
					</span>
				</span>
				{#if player.inBlackHole}
					<span class="standing-trap" title="Trapped in the Black Hole">◉</span>
				{/if}
			</li>
		{/each}
	</ul>

	<DiceTray faces={diceFaces} phase={dicePhase} tumbleKey={diceKey} durationMs={diceTumbleMs} />

	<div class="deck-actions">
		{#if game.phase === 'awaiting-roll'}
			<Button
				type="button"
				size="lg"
				class="cta-ion w-full"
				disabled={busy}
				onclick={onRoll}
				data-testid="roll-dice"
			>
				ROLL DICE
			</Button>
		{:else if game.phase === 'awaiting-fuel'}
			<div class="fuel-row">
				<Button
					type="button"
					size="lg"
					class="cta-ion"
					disabled={!canFuel}
					onclick={onFuel}
					data-testid="burn-fuel"
				>
					BURN 50 CR FUEL
				</Button>
				<Button
					type="button"
					size="lg"
					variant="secondary"
					disabled={busy}
					onclick={onHold}
					data-testid="hold-position"
				>
					HOLD POSITION
				</Button>
			</div>
		{:else}
			<Button
				type="button"
				size="lg"
				class="cta-ion w-full"
				disabled={busy}
				onclick={onEndTurn}
				data-testid="end-turn"
			>
				END TURN
			</Button>
		{/if}
	</div>

	<ActionLog lines={dispatch} />
</section>

<style>
	.command-deck {
		position: relative;
		display: flex;
		flex-direction: column;
		gap: 10px;
		width: 100%;
		max-width: 780px;
		min-height: 0;
		padding: 14px;
		border-radius: 12px;
		background:
			linear-gradient(180deg, rgba(233, 238, 251, 0.045), rgba(233, 238, 251, 0) 26%),
			var(--card);
		border: 1px solid var(--border-strong);
		box-shadow:
			inset 0 1px 0 rgba(233, 238, 251, 0.08),
			0 14px 38px rgba(0, 0, 0, 0.5);
	}

	.deck-header {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 8px;
	}

	.deck-title-group {
		display: flex;
		align-items: baseline;
		gap: 10px;
	}

	.deck-title {
		font-family: var(--font-display);
		font-size: 15px;
		font-weight: 700;
		letter-spacing: 0.14em;
		color: var(--foreground);
	}

	.deck-round {
		font-family: var(--font-mono);
		font-variant-numeric: tabular-nums;
		font-size: 10px;
		letter-spacing: 0.14em;
		color: var(--signal-ion);
	}

	.deck-header :global(.deck-newgame) {
		font-family: var(--font-mono);
		font-size: 10px;
		letter-spacing: 0.12em;
		color: var(--muted-foreground);
	}

	.deck-commander {
		display: flex;
		align-items: center;
		gap: 10px;
		padding: 8px 10px;
		border-radius: 8px;
		border: 1px solid var(--border);
		background: color-mix(in srgb, var(--surface-elevated) 72%, transparent);
	}

	.commander-hull {
		width: 26px;
		height: 26px;
		flex: 0 0 auto;
		filter: drop-shadow(0 0 6px color-mix(in srgb, var(--livery) 55%, transparent));
	}

	.commander-info {
		display: flex;
		flex-direction: column;
		gap: 1px;
		min-width: 0;
	}

	.commander-name {
		font-family: var(--font-display);
		font-weight: 700;
		font-size: 13px;
		letter-spacing: 0.1em;
	}

	.commander-status {
		font-family: var(--font-mono);
		font-size: 9.5px;
		letter-spacing: 0.1em;
		color: var(--muted-foreground);
	}

	.deck-commander :global(.trap-badge) {
		margin-left: auto;
		font-family: var(--font-mono);
		font-size: 9px;
		letter-spacing: 0.1em;
	}

	.fleet-standings {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
		gap: 6px;
	}

	.standing-chip {
		display: flex;
		align-items: center;
		gap: 8px;
		padding: 5px 8px;
		border-radius: 7px;
		border: 1px solid var(--border);
		background: color-mix(in srgb, var(--surface-elevated) 55%, transparent);
		transition:
			border-color 160ms ease,
			box-shadow 160ms ease;
		min-width: 0;
	}

	.standing-active {
		border-color: color-mix(in srgb, var(--signal-ion) 65%, transparent);
		box-shadow:
			0 0 10px rgba(75, 225, 255, 0.18),
			inset 0 0 8px rgba(75, 225, 255, 0.07);
	}

	.standing-hull {
		width: 20px;
		height: 20px;
		flex: 0 0 auto;
	}

	.standing-body {
		display: flex;
		flex-direction: column;
		gap: 0;
		min-width: 0;
	}

	.standing-name {
		font-family: var(--font-display);
		font-size: 10.5px;
		font-weight: 600;
		letter-spacing: 0.08em;
		color: var(--foreground);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.standing-stats {
		font-family: var(--font-mono);
		font-variant-numeric: tabular-nums;
		font-size: 9px;
		letter-spacing: 0.06em;
		color: var(--muted-foreground);
		white-space: nowrap;
	}

	.standing-trap {
		margin-left: auto;
		color: var(--signal-crimson);
		font-size: 12px;
	}

	.deck-actions {
		display: flex;
		flex-direction: column;
		gap: 8px;
	}

	.fuel-row {
		display: grid;
		grid-template-columns: 1.4fr 1fr;
		gap: 8px;
	}

	.command-deck :global(.cta-ion) {
		font-family: var(--font-display);
		font-weight: 700;
		letter-spacing: 0.14em;
		box-shadow:
			0 0 16px rgba(75, 225, 255, 0.35),
			inset 0 1px 0 rgba(233, 238, 251, 0.35);
	}

	.fuel-row :global(button) {
		font-family: var(--font-display);
		font-weight: 600;
		letter-spacing: 0.08em;
		font-size: 12px;
	}

	@media (max-width: 640px) {
		.command-deck {
			gap: 8px;
			padding: 10px;
		}
		.fleet-standings {
			grid-template-columns: repeat(2, 1fr);
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.standing-chip {
			transition: none;
		}
	}

	/* Touch targets: deck controls stay ≥44px on touch/small viewports. */
	@media (max-width: 767px), (pointer: coarse) {
		.deck-header :global(.deck-newgame) {
			min-height: 44px;
		}
		.command-deck :global(.cta-ion) {
			min-height: 44px;
		}
	}
</style>