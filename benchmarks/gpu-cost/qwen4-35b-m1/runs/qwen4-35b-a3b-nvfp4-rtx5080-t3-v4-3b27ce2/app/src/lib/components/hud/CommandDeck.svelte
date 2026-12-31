<script lang="ts">
	import { FUEL_COST } from '../../engine/board';
	import { endTurn, gameStore, payFuel, reset, roll } from '../../stores/game.svelte';
	import { choreography } from '../../stores/choreography.svelte';
	import { fleetFor, fleetSlot } from '../board/fleet';
	import { pad2 } from '../board/geometry';
	import { Badge } from '../ui/badge';
	import { Button } from '../ui/button';
	import { Card } from '../ui/card';
	import DiceCube3D from './DiceCube3D.svelte';
	import ShipSvg from '../board/ShipSvg.svelte';

	const game = $derived(gameStore.game);
	const busy = $derived(choreography.busy);
	const dice = $derived(choreography.dice);
	const diceTotal = $derived(dice ? dice[0] + dice[1] : 0);
	const active = $derived(
		game ? game.players[game.currentPlayerIndex] : undefined,
	);
	const activeSlot = $derived(active ? fleetSlot(active.id) : null);
	const trapped = $derived(active?.inBlackHole === true);
	const canPayFuel = $derived(trapped && (active?.credits ?? 0) >= FUEL_COST);
	const seats = $derived(game ? fleetFor(game.players.length) : []);
	const log = $derived(gameStore.log);

	const toneClass: Record<string, string> = {
		ion: 'text-[var(--signal-ion)]',
		mint: 'text-[var(--signal-mint)]',
		amber: 'text-[var(--signal-amber)]',
		crimson: 'text-[var(--signal-crimson)]',
		violet: 'text-[var(--signal-violet)]',
	};
</script>

<Card
	class="flex max-h-full w-full max-w-[620px] flex-col gap-[10px] overflow-hidden border-[var(--border-strong)] bg-[color-mix(in_srgb,var(--card)_92%,transparent)] p-3 shadow-[inset_0_1px_0_rgba(233,238,251,0.08),0_14px_44px_rgba(0,0,0,0.6)]"
>
	<header class="deck-header">
		<span class="deck-title">COMMAND DECK</span>
		{#if game}
			<span class="turn-readout">TURN {pad2(game.turn)}</span>
		{/if}
	</header>

	{#if game && active && activeSlot}
		<!-- Fleet standings strip -->
		<div class="standings" role="list" aria-label="Fleet standings">
			{#each seats as slot (slot.id)}
				{@const player = game.players[slot.id]}
				<div
					class="stand"
					class:active-seat={player && game.currentPlayerIndex === slot.id}
					role="listitem"
				>
					<span class="stand-hull" style="color: {slot.color};">
						<ShipSvg hull={slot.hull} color={slot.color} />
					</span>
					<span class="stand-body">
						<span class="stand-callsign">{slot.callsign}</span>
						<span class="stand-nums">
							<span class="stand-credits" data-testid="credits-{slot.id}"
								>{player?.credits ?? 0} CR</span
							>
							<span class="stand-pos" data-testid="pos-{slot.id}"
								>SEC {pad2(player?.pos ?? 0)}</span
							>
						</span>
					</span>
					{#if player?.inBlackHole}
						<Badge variant="destructive" class="eh-badge" data-testid="eh-badge-{slot.id}">EH</Badge>
					{/if}
				</div>
			{/each}
		</div>

		<!-- Recessed 3D dice tray -->
		<div class="dice-tray" aria-label="Dice tray">
			<div class="dice-row">
				<DiceCube3D value={dice ? dice[0] : null} />
				<DiceCube3D value={dice ? dice[1] : null} />
			</div>
			<div class="dice-readout">
				{#if choreography.dicePhase === 'tumbling'}
					<span class="dice-status tumble">TUMBLE…</span>
				{:else if dice}
					<span class="dice-status locked" data-testid="dice-total"
						>TOTAL {pad2(diceTotal)}</span
					>
				{:else}
					<span class="dice-status idle">TRAY EMPTY</span>
				{/if}
			</div>
		</div>

		<!-- Status line -->
		<p class="status-line" aria-live="polite">
			{#if trapped && !gameStore.awaitingEnd}
				<span class="text-[var(--signal-crimson)]">
					EVENT HORIZON LOCK — roll doubles or burn {FUEL_COST} CR fuel.
				</span>
			{:else}
				<span style="color: {activeSlot.color};">{activeSlot.callsign}</span>
				<span class="text-muted-foreground"> — {gameStore.awaitingEnd ? 'resolve turn.' : 'you have the con.'}</span>
			{/if}
		</p>

		<!-- Primary actions -->
		<div class="actions">
			{#if !gameStore.awaitingEnd}
				<Button
					size="lg"
					class="h-[46px] w-full font-bold tracking-[0.18em]"
					data-testid="roll-dice"
					disabled={busy}
					onclick={roll}
				>
					ROLL DICE
				</Button>
				{#if canPayFuel}
					<Button
						variant="secondary"
						class="w-full mt-2 min-h-11"
						data-testid="pay-fuel"
						disabled={busy}
						onclick={payFuel}
					>
						PAY FUEL · {FUEL_COST} CR
					</Button>
				{/if}
			{:else}
				<Button
					size="lg"
					class="h-[46px] w-full font-bold tracking-[0.18em]"
					data-testid="end-turn"
					disabled={busy}
					onclick={endTurn}
				>
					END TURN
				</Button>
			{/if}
		</div>

		<!-- Utility bar -->
		<div class="utility">
			<Button variant="ghost" size="sm" class="min-h-11" data-testid="new-mission" onclick={reset}>
				NEW MISSION
			</Button>
		</div>

		<!-- Mission dispatch log -->
		<div class="dispatch-log" aria-label="Mission dispatch log">
			{#each log as entry (entry.id)}
				<p class="log-line {toneClass[entry.tone] ?? 'text-muted-foreground'}">
					<span class="log-turn">T{pad2(entry.turn)}</span>
					{entry.text}
				</p>
			{/each}
		</div>
	{/if}
</Card>

<style>
	.deck-header {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		border-bottom: 1px solid var(--border);
		padding-bottom: 6px;
	}

	.deck-title {
		font-family: var(--font-display);
		font-weight: 700;
		font-size: 13px;
		letter-spacing: 0.22em;
		color: var(--signal-ion);
	}

	.turn-readout {
		font-family: var(--font-mono);
		font-size: 11px;
		letter-spacing: 0.14em;
		color: var(--micro-foreground);
		font-variant-numeric: tabular-nums;
	}

	.standings {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
	}

	.stand {
		flex: 1 1 130px;
		display: flex;
		align-items: center;
		gap: 6px;
		min-width: 0;
		padding: 5px 7px;
		border: 1px solid var(--border);
		border-radius: 6px;
		background: rgba(6, 10, 19, 0.45);
	}

	.stand.active-seat {
		border-color: var(--signal-ion);
		box-shadow:
			0 0 10px rgba(75, 225, 255, 0.25),
			inset 0 0 8px rgba(75, 225, 255, 0.08);
	}

	.stand-hull {
		width: 20px;
		height: 20px;
		flex: none;
	}

	.stand-body {
		display: flex;
		flex-direction: column;
		min-width: 0;
		flex: 1;
	}

	.stand-callsign {
		font-size: 10px;
		font-weight: 600;
		letter-spacing: 0.1em;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.stand-nums {
		display: flex;
		gap: 8px;
		font-family: var(--font-mono);
		font-size: 10px;
		color: var(--muted-foreground);
		font-variant-numeric: tabular-nums;
		white-space: nowrap;
	}

	.stand-credits {
		color: var(--signal-mint);
	}

	.eh-badge {
		flex: none;
		font-family: var(--font-mono);
		font-size: 9px;
		padding: 1px 4px;
	}

	.dice-tray {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 10px;
		padding: 10px 12px;
		border-radius: 8px;
		border: 1px solid var(--border);
		background:
			radial-gradient(120% 130% at 50% -20%, rgba(75, 225, 255, 0.06) 0%, transparent 60%),
			linear-gradient(180deg, #05080f 0%, var(--muted) 100%);
		box-shadow:
			inset 0 2px 10px rgba(0, 0, 0, 0.7),
			inset 0 -1px 0 rgba(233, 238, 251, 0.05);
		perspective: 640px;
	}

	.dice-row {
		display: flex;
		gap: 14px;
		--die-size: clamp(38px, 5.6vmin, 54px);
	}

	.dice-readout {
		text-align: right;
	}

	.dice-status {
		font-family: var(--font-mono);
		font-size: 12px;
		font-weight: 700;
		letter-spacing: 0.16em;
		font-variant-numeric: tabular-nums;
	}

	.dice-status.idle {
		color: var(--micro-foreground);
	}

	.dice-status.tumble {
		color: var(--signal-amber);
	}

	.dice-status.locked {
		color: var(--signal-ion);
		text-shadow: 0 0 10px rgba(75, 225, 255, 0.5);
	}

	.status-line {
		font-size: 11px;
		letter-spacing: 0.06em;
		min-height: 16px;
	}

	.actions {
		display: flex;
		flex-direction: column;
	}

	.utility {
		display: flex;
		justify-content: center;
	}

	.dispatch-log {
		flex: 1;
		min-height: 44px;
		max-height: 108px;
		overflow-y: auto;
		display: flex;
		flex-direction: column;
		gap: 3px;
		padding: 7px 8px;
		border: 1px solid var(--border);
		border-radius: 6px;
		background: rgba(6, 10, 19, 0.5);
		scrollbar-width: thin;
		scrollbar-color: var(--border-strong) transparent;
	}

	.log-line {
		font-family: var(--font-mono);
		font-size: 10px;
		line-height: 1.35;
		letter-spacing: 0.02em;
	}

	.log-turn {
		color: var(--micro-foreground);
		margin-right: 5px;
	}
</style>