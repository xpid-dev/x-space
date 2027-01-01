<script lang="ts">
	import Badge from "$lib/components/ui/badge/badge.svelte";
	import { Button } from "$lib/components/ui/button";
	import * as Card from "$lib/components/ui/card";
	import type { GameState } from "$lib/engine/types";
	import Dice from "../board/Dice.svelte";
	import ShipToken from "../board/ShipToken.svelte";

	let {
		state,
		busy = false,
		rolledThisTurn = false,
		diceValues = null,
		rolling = false,
		onRoll,
		onEndTurn,
		onPay,
		onNewGame,
	}: {
		state: GameState;
		busy?: boolean;
		rolledThisTurn?: boolean;
		diceValues?: [number, number] | null;
		rolling?: boolean;
		onRoll: () => void;
		onEndTurn: () => void;
		onPay: () => void;
		onNewGame: () => void;
	} = $props();

	const active = $derived(state.players[state.currentPlayerIndex]);
	const dispatch = $derived.by(() => {
		const m = state.lastMove;
		if (!m) return "Awaiting first roll. All ships on Earth.";
		const player = state.players[m.playerId];
		const who = player?.name ?? `Player ${m.playerId + 1}`;
		if (m.to === m.from && m.trapped && !m.escaped)
			return `${who} remains in the Event Horizon (${m.rolled[0]}+${m.rolled[1]} — no doubles).`;
		if (m.escaped) return `${who} escapes the Event Horizon and flies to Sector ${m.to}.`;
		if (m.warpedTo !== null)
			return `${who} warped via Wormhole ${m.to === 21 ? "Alpha" : "Beta"} → Sector ${m.warpedTo}.`;
		if (m.trapped) return `${who} is captured by the Black Hole at Sector 14.`;
		return m.passedEarth
			? `${who} flies to Sector ${m.to} — Earth Flyby: +200 CR Mission Grant.`
			: `${who} flies to Sector ${m.to}.`;
	});
</script>

<Card.Root class="command-deck" data-testid="command-deck">
	<Card.Header class="deck-head">
		<div class="flex items-center gap-2">
			{#if active}
				<div class="w-8 h-8 flex-none" style="--livery: {active.color}">
					<ShipToken hull={active.hull} color={active.color} name={active.name} active />
				</div>
			{/if}
			<div class="min-w-0">
				<Card.Title class="uppercase tracking-wider truncate">
					{active?.name ?? "Command Deck"}
				</Card.Title>
				<p class="deck-sub font-mono" data-testid="active-status">
					{active?.inBlackHole ? "TRAPPED · EVENT HORIZON" : `SECTOR ${String(active?.position ?? 0).padStart(2, "0")}`}
					{#if active}· <span data-testid="active-credits">{active.credits.toLocaleString()} CR</span>{/if}
				</p>
			</div>
		</div>
		<Badge variant="secondary" class="font-mono uppercase tracking-widest">Cmd Deck</Badge>
	</Card.Header>

	<Card.Content class="deck-body" tabindex={0} aria-label="Command deck standings and dice">
		<div class="standings" aria-label="Fleet standings">
			{#each state.players as player (player.id)}
				<div
					class="stand"
					class:is-active={player.id === state.currentPlayerIndex}
					style="--livery: {player.color}"
				>
					<div class="w-6 h-6 flex-none">
						<ShipToken hull={player.hull} color={player.color} name={player.name} />
					</div>
					<span class="stand-name">{player.name}</span>
					<span class="font-mono" data-testid="credits-{player.id}">{player.credits.toLocaleString()} CR</span>
					{#if player.inBlackHole}<Badge variant="destructive" class="font-mono text-[10px]">HORIZON</Badge>{/if}
				</div>
			{/each}
		</div>

		<Dice values={diceValues} {rolling} />
	</Card.Content>

	<!-- Primary actions live outside the scrollable body: they must stay in
		 view on the initial board even when standings/dice/dispatch overflow. -->
	<div class="actions">
			<Button
				size="lg"
				class="action-btn"
				data-testid="roll-dice"
				disabled={busy || rolledThisTurn}
				onclick={onRoll}
			>
				ROLL DICE
			</Button>
			<Button
				size="lg"
				variant="secondary"
				class="action-btn"
				data-testid="end-turn"
				disabled={busy || !rolledThisTurn}
				onclick={onEndTurn}
			>
				END TURN
			</Button>
			{#if active?.inBlackHole && !busy}
				<Button
					size="lg"
					variant="outline"
					class="action-btn"
					data-testid="pay-escape"
					disabled={active.credits < 50}
					onclick={onPay}
				>
					PAY 50 CR ESCAPE
				</Button>
			{/if}
	</div>

	<div class="dispatch-row">
		<p class="dispatch font-mono" data-testid="dispatch-log">{dispatch}</p>

		<div class="utility">
			<Button variant="ghost" size="sm" class="min-h-[44px] px-4" data-testid="new-game" onclick={onNewGame}>New Game</Button>
			<span class="utility-note font-mono">28 SECTORS · 2D6 · HOTSEAT</span>
		</div>
	</div>
</Card.Root>

<style>
	:global(.command-deck) {
		display: flex;
		flex-direction: column;
		min-height: 0;
		background: rgba(10, 16, 29, 0.94);
		backdrop-filter: blur(4px);
		overflow: hidden;
	}
	:global(.deck-head) {
		padding: 10px 12px;
		border-bottom: 1px solid var(--border);
	}
	.deck-sub {
		font-size: 11px;
		letter-spacing: 0.1em;
		color: var(--muted-foreground);
		font-variant-numeric: tabular-nums;
	}
	:global(.deck-body) {
		display: flex;
		flex: 1;
		flex-direction: column;
		gap: 10px;
		padding: 10px 12px;
		overflow-y: auto;
		min-height: 0;
	}
	.standings {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(130px, 1fr));
		gap: 6px;
	}
	.stand {
		display: flex;
		align-items: center;
		gap: 6px;
		font-size: 12px;
		min-width: 0;
		padding: 4px 6px;
		border: 1px solid var(--border);
		border-left: 3px solid var(--livery);
		border-radius: 4px;
		background: var(--muted);
		min-width: 0;
	}
	.stand.is-active {
		border-color: var(--signal-ion);
		box-shadow: 0 0 10px rgba(75, 225, 255, 0.25);
	}
	.stand-name {
		flex: 1;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.stand .font-mono {
		flex: none;
	}
	/* Pinned action bar: never scrolls away with the deck body. */
	.actions {
		display: flex;
		flex: none;
		flex-wrap: wrap;
		gap: 8px;
		padding: 10px 12px;
		border-top: 1px solid var(--border);
		background: rgba(10, 16, 29, 0.94);
	}
	.dispatch-row {
		flex: none;
		padding: 0 12px 10px;
	}
	:global(.action-btn) {
		min-height: 44px;
		flex: 1 1 120px;
		font-family: var(--font-display);
		letter-spacing: 0.08em;
	}
	.dispatch {
		font-size: 12px;
		line-height: 1.45;
		color: var(--muted-foreground);
		border-top: 1px solid var(--border);
		padding-top: 8px;
	}
	.utility {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 8px;
	}
	.utility-note {
		font-size: 10px;
		letter-spacing: 0.14em;
		color: var(--micro-foreground);
	}
	@media (max-width: 640px) {
		/* Compact chrome so the scrollable body keeps ~140px on a 390x844
			phone: standings + dice tray must be visible without scrolling,
			with the pinned actions still in the initial viewport. */
		/* shadcn Card.Header stacks (flex-col); one row keeps the header
			~40px instead of ~78px and gives the body real height. */
		:global(.deck-head) {
			flex-direction: row;
			align-items: center;
			gap: 8px;
			padding: 6px 12px;
		}
		:global(.deck-head > :not(:first-child)) {
			margin-top: 0;
		}
		:global(.deck-body) {
			padding: 8px 12px;
			gap: 6px;
		}
		.standings {
			grid-template-columns: repeat(2, minmax(0, 1fr));
			gap: 3px;
		}
		.stand {
			padding: 2px 5px;
			font-size: 11px;
			gap: 4px;
		}
		.stand > div:first-child {
			width: 22px;
			height: 22px;
		}
		.actions {
			padding: 8px 12px;
		}
		/* Dispatch + New Game share one row; the log truncates to one
			line instead of stacking a second 44px row under it. */
		.dispatch-row {
			display: flex;
			align-items: center;
			gap: 8px;
			padding: 6px 12px 8px;
		}
		.dispatch {
			flex: 1 1 auto;
			min-width: 0;
			white-space: nowrap;
			overflow: hidden;
			text-overflow: ellipsis;
			border-top: none;
			padding-top: 0;
		}
		.utility {
			flex: none;
		}
		.utility-note {
			display: none;
		}
	}
</style>
