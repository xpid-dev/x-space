<script lang="ts">
	import { FUEL_COST } from "$lib/engine/game";
	import { gameStore } from "$lib/stores/game.svelte";
	import { choreography } from "$lib/stores/choreography.svelte";
	import { Button } from "$lib/components/ui/button";
	import { Card, CardContent } from "$lib/components/ui/card";
	import HullGlyph from "../icons/HullGlyph.svelte";
	import DiceTray from "./DiceTray.svelte";
	import PlayerStrip from "./PlayerStrip.svelte";

	const logEntries = $derived.by(() => {
		const log = gameStore.game?.log ?? [];
		return log.slice(-24).reverse();
	});

	const round = $derived(gameStore.game?.round ?? 1);
	const active = $derived(gameStore.activePlayer);

	/** Primary CTA target derived from the engine phase — NOT from the busy
	 *  gate. The button stays rendered (disabled while choreography runs) so
	 *  the deck row never collapses and the board never rescales mid-turn
	 *  (QA-1: CTA space must be held while dice are in flight). */
	const turnAction = $derived.by(() => {
		const phase = gameStore.game?.phase;
		if (phase === "await-roll") {
			return { kind: "roll", label: "ROLL DICE", run: () => gameStore.roll() };
		}
		if (phase === "await-end") {
			return { kind: "end-turn", label: "END TURN", run: () => gameStore.endTurn() };
		}
		return null;
	});
</script>

<div class="command-deck" data-command-deck>
	<div class="deck-header">
		<span class="deck-title">COMMAND DECK</span>
		<span class="deck-cycle">CYCLE {String(round).padStart(2, "0")}</span>
	</div>

	<Card class="flex min-h-0 flex-1 flex-col rounded-none border-0 bg-transparent shadow-none">
		<CardContent
			class="flex min-h-0 flex-1 flex-col gap-2.5 overflow-hidden p-0"
		>
			{#if active}
				<div class="deck-ticker" style="--livery: {active.livery}">
					<span class="deck-ticker-hull">
						<HullGlyph hull={active.hull} livery={active.livery} size={18} />
					</span>
					<span class="deck-ticker-chip">ACTIVE</span>
					<span class="deck-ticker-name">{active.name}</span>
					<span class="deck-ticker-status">
						{#if gameStore.isTrapped}
							HORIZON LOCK — DOUBLES OR FUEL
						{:else if choreography.rolling}
							DICE IN FLIGHT…
						{:else if gameStore.game?.phase === "await-end"}
							SECTOR {String(active.pos).padStart(2, "0")} — AWAITING END TURN
						{:else}
							SECTOR {String(active.pos).padStart(2, "0")} — AWAITING ORDERS
						{/if}
					</span>
				</div>
			{/if}

			<PlayerStrip />

			<DiceTray dice={gameStore.game?.dice ?? null} rolling={choreography.rolling} />

			<div class="deck-cta" data-cta-slot>
				{#if gameStore.isTrapped && gameStore.canRoll}
					<Button
						variant="outline"
						class="h-12 shrink text-[11px] font-semibold tracking-[0.12em] text-[#ffb84d] border-[#ffb84d80]"
						onclick={() => gameStore.payFuel()}
						data-cta="pay-fuel"
					>
						BURN {FUEL_COST} CR FUEL
					</Button>
				{/if}
				{#if turnAction}
					<Button
						class="h-12 max-w-[280px] flex-1 text-sm font-bold tracking-[0.16em] shadow-[0_0_18px_rgba(75,225,255,0.35)]"
						disabled={gameStore.busy}
						onclick={turnAction.run}
						data-cta={turnAction.kind}
					>
						{turnAction.label}
					</Button>
				{/if}
			</div>

			<!-- The dispatch log is a fixed-height scrollable window (QA-1 keeps
				 its height off the board-geometry budget). tabindex=0 supplies the
				 WCAG 2.1.1 keyboard access that axe's scrollable-region-focusable
				 rule requires of any scrollable region. Svelte's
				 a11y_no_noninteractive_tabindex heuristic conflicts with that
				 requirement here, so suppress just that one rule. -->
			<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
			<div
				class="deck-log"
				role="log"
				tabindex="0"
				aria-label="Mission dispatch log"
				data-dispatch-log
			>
				{#each logEntries as entry (entry.id)}
					<p class="log-line" data-tone={entry.tone}>
						<span class="log-cycle">C{String(entry.round).padStart(2, "0")}</span>
						<span class="log-text">{entry.text}</span>
					</p>
				{/each}
			</div>

			<div class="deck-footer">
				<Button
					variant="outline"
					class="min-h-12 border-[#33405c] font-mono text-[10px] tracking-[0.18em] text-[#aeb9d0] hover:border-[#4be1ff99] hover:text-foreground"
					onclick={() => gameStore.newGame()}
				>
					NEW MISSION
				</Button>
			</div>
		</CardContent>
	</Card>
</div>

<style>
	.command-deck {
		position: relative;
		display: flex;
		flex-direction: column;
		width: 100%;
		height: 100%;
		max-height: 100%;
		border-radius: 12px;
		border: 1px solid var(--border-strong);
		background:
			linear-gradient(180deg, rgba(75, 225, 255, 0.045) 0%, transparent 22%),
			var(--card);
		box-shadow:
			inset 0 1px 0 rgba(233, 238, 251, 0.08),
			0 14px 40px rgba(0, 0, 0, 0.6);
		overflow: hidden;
	}

	/* HUD corner-bracket reticles. */
	.command-deck::before,
	.command-deck::after {
		content: "";
		position: absolute;
		width: 14px;
		height: 14px;
		border-color: color-mix(in srgb, var(--signal-ion) 60%, transparent);
		border-style: solid;
		pointer-events: none;
		z-index: 5;
	}
	.command-deck::before {
		left: 6px;
		top: 6px;
		border-width: 1px 0 0 1px;
	}
	.command-deck::after {
		right: 6px;
		bottom: 6px;
		border-width: 0 1px 1px 0;
	}

	.deck-header {
		display: flex;
		align-items: center;
		justify-content: space-between;
		padding: 10px 16px 8px;
		border-bottom: 1px solid var(--border);
		background: linear-gradient(
			90deg,
			color-mix(in srgb, var(--signal-ion) 7%, transparent),
			transparent 60%
		);
	}

	.deck-title {
		font-family: var(--font-display);
		font-weight: 700;
		font-size: 13px;
		letter-spacing: 0.22em;
		color: var(--foreground);
	}

	.deck-cycle {
		font-family: var(--font-mono);
		font-variant-numeric: tabular-nums;
		font-size: 10px;
		letter-spacing: 0.18em;
		color: var(--signal-ion);
	}

	.deck-ticker {
		display: flex;
		align-items: center;
		gap: 8px;
		padding: 5px 10px;
		border-radius: 6px;
		border: 1px solid color-mix(in srgb, var(--livery) 40%, var(--border));
		background: linear-gradient(
			90deg,
			color-mix(in srgb, var(--livery) 11%, transparent),
			transparent 72%
		);
	}

	.deck-ticker-hull {
		display: inline-flex;
		flex: none;
		filter: drop-shadow(0 0 4px color-mix(in srgb, var(--livery) 55%, transparent));
	}

	.deck-ticker-chip {
		flex: none;
		font-family: var(--font-mono);
		font-size: 8px;
		letter-spacing: 0.22em;
		color: var(--livery);
		border: 1px solid color-mix(in srgb, var(--livery) 45%, transparent);
		border-radius: 3px;
		padding: 2px 5px;
		white-space: nowrap;
	}

	.deck-ticker-name {
		flex: none;
		font-family: var(--font-display);
		font-weight: 700;
		font-size: 12px;
		letter-spacing: 0.08em;
		color: var(--foreground);
		white-space: nowrap;
	}

	.deck-ticker-status {
		flex: 1 1 auto;
		min-width: 0;
		font-family: var(--font-mono);
		font-size: 9px;
		letter-spacing: 0.1em;
		color: var(--muted-foreground);
		text-align: right;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	@media (max-width: 480px) {
		.deck-ticker-chip {
			display: none;
		}
	}

	.deck-cta {
		display: flex;
		align-items: center;
		gap: 8px;
		justify-content: center;
		/* QA-1: reserve the primary CTA row even when no action is
		 * available, so the deck height never hinges on CTA visibility. */
		min-height: 48px;
	}

	.deck-log {
		/* QA-1: portrait decks are content-sized, so the dispatch log must
		 * never be a height source — a log that grows with entries used to
		 * rescale the board on every turn handoff. A fixed 44px scrollable
		 * window (DESIGN-BRIEF §4.2 "scrollable Mission Dispatch Log") keeps
		 * deck and board height constant across a match, and keeps phone/tablet
		 * tile cells at their original size budget (tablet tile names carry the
		 * largest font and clip first). The landscape center-void deck below
		 * re-enables flex filling — its height is geometry-fixed, so the log
		 * can absorb slack there without touching the board. */
		flex: 0 0 auto;
		height: 44px;
		overflow-y: auto;
		display: flex;
		flex-direction: column;
		gap: 3px;
		padding: 8px 10px;
		border-radius: 6px;
		border: 1px solid var(--border);
		background: #070c16;
		box-shadow: inset 0 2px 6px rgba(0, 0, 0, 0.55);
		scrollbar-width: thin;
		scrollbar-color: var(--border-strong) transparent;
	}

	.log-line {
		display: flex;
		gap: 8px;
		margin: 0;
		font-family: var(--font-mono);
		font-size: 10px;
		line-height: 1.45;
		letter-spacing: 0.04em;
		color: var(--muted-foreground);
	}

	.log-cycle {
		flex: none;
		color: var(--micro-foreground);
	}

	.log-line[data-tone="grant"] .log-text {
		color: var(--signal-mint);
	}
	.log-line[data-tone="warp"] .log-text {
		color: var(--signal-violet);
	}
	.log-line[data-tone="hazard"] .log-text {
		color: var(--signal-crimson);
	}
	.log-line[data-tone="action"] .log-text {
		color: var(--foreground);
	}
	.log-line[data-tone="system"] .log-text {
		color: var(--signal-ion);
	}

	/* Landscape center-void deck (matches BoardScreen's void layout): the deck
	 * height is fixed by board geometry, so the log may flex to fill slack. */
	@media (orientation: landscape) and (min-width: 700px) {
		.deck-log {
			flex: 1 1 auto;
			height: auto;
			min-height: 44px;
		}
	}

	.deck-footer {
		display: flex;
		justify-content: center;
	}
</style>