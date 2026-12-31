<script lang="ts">
	import { FUEL_COST } from "$lib/engine/board";
	import { gameStore } from "$lib/stores/game.svelte";
	import ShipToken from "$lib/components/board/ShipToken.svelte";
	import { Badge } from "$lib/components/ui/badge";
	import { Button } from "$lib/components/ui/button";
	import { Card, CardContent } from "$lib/components/ui/card";
	import { cn } from "$lib/utils";
	import DiceTray from "./DiceTray.svelte";

	let { class: className = "" }: { class?: string } = $props();

	let logEl = $state<HTMLElement | null>(null);

	const active = $derived(gameStore.activePlayer);
	const players = $derived(gameStore.game?.players ?? []);

	function fmtCredits(value: number): string {
		return value.toLocaleString("en-US");
	}

	$effect(() => {
		// Touch the reactive dependency (dispatch length), then pin to newest.
		const count = gameStore.dispatch.length;
		if (logEl) logEl.scrollTop = logEl.scrollHeight;
		void count;
	});
</script>

<!-- Center Command Deck: active commander, fleet standings, recessed dice
     tray, primary Ion Cyan CTA, and the Mission Dispatch Log. -->
<Card class={cn("command-deck", className)} data-command-deck>
	<div class="deck-header">
		<div class="deck-title-block">
			<span class="micro-label">COMMAND DECK</span>
			<span class="deck-turn" data-turn={gameStore.game?.turn ?? 0}>
				TURN {String(gameStore.game?.turn ?? 1).padStart(2, "0")}
			</span>
		</div>
		{#if active}
			<div class="deck-commander" style:--livery={active.livery} data-commander={active.id}>
				<span class="commander-bar" aria-hidden="true"></span>
				<span class="commander-callsign">{active.callsign}</span>
				<span class="commander-credits" data-credits={active.credits}>
					{fmtCredits(active.credits)} CR
				</span>
			</div>
		{/if}
	</div>

	<CardContent class="deck-content">
		<div class="fleet-strip" aria-label="Fleet standings">
			{#each players as player (player.id)}
				{@const isActive = gameStore.game !== null && gameStore.game.players[gameStore.game.currentPlayerIndex]?.id === player.id}
				<div
					class="fleet-chip"
					class:fleet-chip-active={isActive}
					style:--livery={player.livery}
					data-fleet-chip={player.id}
				>
					<span class="chip-hull" aria-hidden="true"><ShipToken hull={player.hull} /></span>
					<span class="chip-meta">
						<span class="chip-callsign">{player.callsign}</span>
						<span class="chip-credits" data-chip-credits={player.id}>{fmtCredits(player.credits)} CR</span>
					</span>
					{#if player.inBlackHole}
						<Badge variant="destructive" class="chip-badge">TRAPPED</Badge>
					{:else if isActive}
						<Badge class="chip-badge chip-badge-active">ACTIVE</Badge>
					{/if}
				</div>
			{/each}
		</div>

		<div class="action-row">
			<DiceTray />
			<div class="cta-column">
				<Button
					class="cta"
					disabled={!gameStore.canRoll}
					onclick={() => {
						void gameStore.roll();
					}}
				>
					ROLL DICE
				</Button>
				<Button
					variant="secondary"
					class="cta"
					disabled={!gameStore.canEndTurn}
					onclick={() => gameStore.endTurn()}
				>
					END TURN
				</Button>
				{#if gameStore.canBurnFuel}
					<Button
						variant="outline"
						class="cta cta-fuel"
						onclick={() => gameStore.burnFuel()}
					>
						BURN {FUEL_COST} CR FUEL
					</Button>
				{/if}
			</div>
			<p class="cta-hint" data-cta-hint>
				{#if gameStore.busy}
					SHIP IN FLIGHT — TELEMETRY LIVE
				{:else if active?.inBlackHole}
					Event Horizon lock — roll doubles or burn {FUEL_COST} CR thruster fuel
				{:else if gameStore.rolledThisTurn}
					Sector secured — hand command to the next fleet
				{:else}
					Awaiting roll authorization
				{/if}
			</p>
		</div>

		<div class="dispatch-log" bind:this={logEl} role="log" aria-label="Mission dispatch log">
			{#each gameStore.dispatch as entry (entry.id)}
				<div class="dispatch-entry" data-tone={entry.tone}>{entry.text}</div>
			{/each}
		</div>
	</CardContent>
</Card>

<style>
	.deck-header {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 8px;
		flex-wrap: wrap;
		padding: clamp(8px, 1.4vmin, 14px) clamp(10px, 1.6vmin, 16px);
		border-bottom: 1px solid var(--border);
		background: linear-gradient(180deg, rgba(17, 27, 47, 0.6), transparent);
	}

	.deck-title-block {
		display: flex;
		align-items: baseline;
		gap: 10px;
	}

	.deck-turn {
		font-family: var(--font-mono);
		font-variant-numeric: tabular-nums;
		font-size: clamp(9px, 1.4vmin, 12px);
		letter-spacing: 0.14em;
		color: var(--muted-foreground);
	}

	.deck-commander {
		display: flex;
		align-items: center;
		gap: 8px;
		padding: 4px 10px;
		border: 1px solid color-mix(in srgb, var(--livery) 55%, var(--border));
		border-radius: 8px;
		background: color-mix(in srgb, var(--livery) 9%, var(--surface-elevated));
	}

	.commander-bar {
		width: 4px;
		height: 16px;
		border-radius: 2px;
		background: var(--livery);
		box-shadow: 0 0 8px var(--livery);
	}

	.commander-callsign {
		font-family: var(--font-display);
		font-weight: 700;
		font-size: clamp(11px, 1.7vmin, 15px);
		letter-spacing: 0.08em;
		color: var(--foreground);
	}

	.commander-credits {
		font-family: var(--font-mono);
		font-variant-numeric: tabular-nums;
		font-size: clamp(10px, 1.5vmin, 13px);
		color: var(--signal-mint);
	}

	.fleet-strip {
		display: grid;
		grid-template-columns: repeat(2, 1fr);
		gap: 6px;
		flex: none;
	}

	/* Deck-width driven: 2×2 on phones/tablets, one row only when chips can
	   stay readable (≥ ~200px each). (auto-fit + minmax would spawn phantom
	   tracks and squeeze chips.) */
	@container (min-width: 840px) {
		.fleet-strip {
			grid-template-columns: repeat(4, 1fr);
		}
	}

	.fleet-chip {
		display: flex;
		align-items: center;
		gap: 7px;
		min-width: 0;
		padding: 5px 8px;
		border: 1px solid color-mix(in srgb, var(--livery) 28%, var(--border));
		border-radius: 8px;
		background: var(--muted);
	}

	.fleet-chip-active {
		border-color: color-mix(in srgb, var(--livery) 65%, var(--border-strong));
		background: color-mix(in srgb, var(--livery) 10%, var(--surface-elevated));
		box-shadow: 0 0 10px color-mix(in srgb, var(--livery) 22%, transparent);
	}

	.chip-hull {
		width: clamp(16px, 2.4vmin, 22px);
		height: clamp(16px, 2.4vmin, 22px);
		flex: none;
		color: var(--livery);
	}

	.chip-meta {
		display: flex;
		flex-direction: column;
		min-width: 0;
		line-height: 1.15;
	}

	.chip-callsign {
		font-family: var(--font-display);
		font-weight: 600;
		font-size: clamp(9px, 1.35vmin, 12px);
		letter-spacing: 0.06em;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.chip-credits {
		font-family: var(--font-mono);
		font-variant-numeric: tabular-nums;
		font-size: clamp(8.5px, 1.25vmin, 11px);
		color: var(--muted-foreground);
	}

	.action-row {
		display: grid;
		grid-template-columns: auto minmax(0, 1fr);
		align-items: center;
		gap: clamp(10px, 1.8vmin, 18px);
		flex: none;
	}

	.cta-column {
		display: flex;
		flex-direction: column;
		gap: 6px;
		flex: 1 1 auto;
		min-width: 0;
	}

	.cta-hint {
		grid-column: 1 / -1;
		text-align: center;
		font-family: var(--font-mono);
		font-size: clamp(8.5px, 1.25vmin, 11px);
		letter-spacing: 0.06em;
		line-height: 1.35;
		color: var(--muted-foreground);
		min-height: 2.7em;
	}

	.dispatch-log {
		flex: 1 1 auto;
		min-height: clamp(44px, 8vmin, 96px);
		max-height: clamp(90px, 24vmin, 200px);
		overflow-y: auto;
		display: flex;
		flex-direction: column;
		gap: 3px;
		padding: 8px 10px;
		border: 1px solid var(--border);
		border-radius: 8px;
		background:
			linear-gradient(180deg, rgba(6, 10, 19, 0.5), rgba(6, 10, 19, 0.2)),
			var(--muted);
		scrollbar-width: thin;
		scrollbar-color: var(--border-strong) transparent;
	}

	.dispatch-entry {
		font-family: var(--font-mono);
		font-size: clamp(8.5px, 1.25vmin, 11px);
		letter-spacing: 0.04em;
		line-height: 1.4;
		color: var(--muted-foreground);
	}

	.dispatch-entry[data-tone="grant"] {
		color: var(--signal-mint);
	}

	.dispatch-entry[data-tone="warp"] {
		color: var(--signal-violet);
	}

	.dispatch-entry[data-tone="hazard"] {
		color: var(--signal-crimson);
	}

	.dispatch-entry[data-tone="system"] {
		color: var(--foreground);
	}

	.dispatch-log::-webkit-scrollbar {
		width: 6px;
	}

	.dispatch-log::-webkit-scrollbar-thumb {
		background: var(--border-strong);
		border-radius: 3px;
	}
</style>