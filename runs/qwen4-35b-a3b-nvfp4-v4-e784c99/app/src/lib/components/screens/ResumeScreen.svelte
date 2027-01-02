<script lang="ts">
	import { gameStore } from "$lib/stores/game.svelte";
	import { SAVE_VERSION } from "$lib/stores/persistence";
	import { formatCR } from "$lib/format";
	import { Button } from "../ui/button";
	import HullMark from "../board/HullMark.svelte";

	/**
	 * M4 boot choice (docs/5-milestone-polish.md §1): a valid schema-v2 save
	 * parks here with its telemetry readout. RESUME commits the parked match;
	 * START NEW discards it via the store's full reset. Corrupt or foreign
	 * saves never reach this screen — they decode to null and boot Setup.
	 */
	const game = $derived(gameStore.game);
	const phaseLabel = $derived.by(() => {
		switch (game?.phase) {
			case "awaitingBlackHoleChoice":
				return "EVENT HORIZON — ESCAPE DECISION OPEN";
			case "awaitingLandingAction":
				return "LANDING DECISION OPEN";
			case "awaitingCard":
				return "TRANSMISSION DECK OPEN";
			case "awaitingAuction":
				return "ORBITAL AUCTION OPEN";
			case "awaitingLiquidation":
				return "LIQUIDATION PROTOCOL ACTIVE";
			case "gameOver":
				return "MISSION DEBRIEF PENDING";
			case "rolling":
			case undefined:
			default:
				return "AWAITING ROLL";
		}
	});
</script>

<main class="resume-screen">
	<div class="resume-atmo" aria-hidden="true"></div>

	<div class="resume-panel" data-screen="resume">
		<header class="resume-header">
			<p class="resume-kicker"><span class="kw">ORBITAL FLIGHT DECK ·</span> <span class="kw">TELEMETRY RECOVERED</span></p>
			<h1 class="resume-title">MISSION IN PROGRESS</h1>
			<p class="resume-sub">
				A saved match was recovered from local telemetry (schema v{SAVE_VERSION}). Resume where you
				left off, or start a new mission — the saved fleet will be discarded.
			</p>
		</header>

		{#if game}
			<section class="saved-match" aria-label="Saved match telemetry">
				<div class="saved-meta">
					<span class="meta-cell"><span class="meta-label">ROUND</span><span class="meta-value" data-resume-round={game.round}>{game.round}</span></span>
					<span class="meta-cell"><span class="meta-label">FLEET</span><span class="meta-value">{game.players.length} COMMANDERS</span></span>
					<span class="meta-cell meta-wide"><span class="meta-label">STATUS</span><span class="meta-value" data-resume-phase={game.phase}>{phaseLabel}</span></span>
				</div>
				<div class="saved-seats">
					{#each game.players as player (player.id)}
						<div class="saved-seat" class:saved-seat-out={player.bankrupt} style="--livery: {player.livery}">
							<HullMark hull={player.hull} livery={player.livery} size={22} />
							<span class="saved-name">{player.name}{player.bankrupt ? " · ELIM" : ""}</span>
							<span class="saved-credits">{player.bankrupt ? "—" : formatCR(player.credits)}</span>
						</div>
					{/each}
				</div>
			</section>
		{/if}

		<div class="resume-actions">
			<Button class="resume-btn" data-action="resume-game" onclick={() => gameStore.resumeGame()}>
				RESUME MISSION
			</Button>
			<Button class="new-btn" variant="outline" data-action="new-game" onclick={() => gameStore.newGame()}>
				START NEW MISSION
			</Button>
			<Button class="manual-link" variant="ghost" onclick={() => gameStore.openHelp()}>
				FLIGHT MANUAL
			</Button>
		</div>

		<p class="resume-foot">AUTO-SAVE ACTIVE · EVERY MOVE PERSISTS · CORRUPT SAVES DISCARD GRACEFULLY</p>
	</div>
</main>

<style>
	.resume-screen {
		position: relative;
		height: 100dvh;
		width: 100%;
		display: flex;
		padding: 16px;
		overflow-y: auto;
		overflow-x: hidden;
	}

	/* Same darkened bridge atmosphere as the Setup screen. */
	.resume-atmo {
		position: fixed;
		inset: 0;
		pointer-events: none;
		background:
			radial-gradient(90% 70% at 50% -10%, rgba(79, 227, 165, 0.07), transparent 60%),
			radial-gradient(70% 60% at 85% 110%, rgba(143, 123, 255, 0.06), transparent 55%),
			linear-gradient(rgba(27, 37, 55, 0.35) 1px, transparent 1px),
			linear-gradient(90deg, rgba(27, 37, 55, 0.35) 1px, transparent 1px);
		background-size:
			100% 100%,
			100% 100%,
			44px 44px,
			44px 44px;
	}

	.resume-atmo::after {
		content: '';
		position: absolute;
		top: 50%;
		left: 50%;
		width: 78vmin;
		height: 78vmin;
		transform: translate(-50%, -50%);
		border-radius: 50%;
		border: 1px solid rgba(79, 227, 165, 0.12);
		box-shadow:
			0 0 0 34px rgba(79, 227, 165, 0.03),
			0 0 0 35px rgba(79, 227, 165, 0.07);
	}

	.resume-panel {
		position: relative;
		z-index: 1;
		width: min(560px, 100%);
		margin: auto;
		display: flex;
		flex-direction: column;
		gap: 20px;
		padding: 28px 24px;
		border-radius: 14px;
		background:
			linear-gradient(165deg, rgba(233, 238, 251, 0.05), transparent 30%),
			var(--card);
		border: 1px solid var(--border-strong);
		box-shadow:
			inset 0 1px 0 rgba(233, 238, 251, 0.08),
			0 24px 60px rgba(0, 0, 0, 0.6);
	}

	.resume-header {
		display: flex;
		flex-direction: column;
		gap: 6px;
	}

	.resume-kicker {
		font-family: var(--font-mono);
		font-size: 11px;
		letter-spacing: 0.22em;
		color: var(--signal-mint);
	}

	/* QA-6 pattern: wrap only at the “·” separators. */
	.kw {
		white-space: nowrap;
	}

	.resume-title {
		font-family: var(--font-display);
		font-weight: 700;
		font-size: clamp(26px, 5vw, 36px);
		letter-spacing: 0.1em;
		line-height: 1.05;
		color: var(--foreground);
		text-shadow: 0 0 24px rgba(79, 227, 165, 0.25);
	}

	.resume-sub {
		font-size: 13px;
		line-height: 1.5;
		color: var(--muted-foreground);
		max-width: 56ch;
	}

	.saved-match {
		display: flex;
		flex-direction: column;
		gap: 10px;
		padding: 14px 12px;
		border-radius: 10px;
		background: var(--surface-elevated);
		border: 1px solid var(--border-strong);
		box-shadow: inset 0 1px 0 rgba(233, 238, 251, 0.05);
	}

	.saved-meta {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(120px, 1fr));
		gap: 6px;
	}

	.meta-cell {
		display: grid;
		gap: 2px;
		padding: 7px 9px;
		border-radius: 8px;
		background: var(--muted);
		border: 1px solid var(--border);
	}

	.meta-wide {
		grid-column: 1 / -1;
	}

	.meta-label {
		font-family: var(--font-mono);
		font-size: 9px;
		font-weight: 700;
		letter-spacing: 0.18em;
		color: var(--micro-foreground);
	}

	.meta-value {
		font-family: var(--font-mono);
		font-size: 12px;
		font-weight: 700;
		color: var(--signal-mint);
		font-variant-numeric: tabular-nums;
		letter-spacing: 0.06em;
	}

	.saved-seats {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
		gap: 6px;
	}

	.saved-seat {
		display: flex;
		align-items: center;
		gap: 8px;
		padding: 6px 9px;
		border-radius: 8px;
		background: var(--muted);
		border: 1px solid var(--border);
		border-left: 3px solid var(--livery);
		min-width: 0;
	}

	.saved-seat-out {
		opacity: 0.55;
	}

	.saved-seat-out .saved-name {
		text-decoration: line-through;
	}

	.saved-name {
		font-family: var(--font-display);
		font-weight: 600;
		font-size: 11px;
		letter-spacing: 0.08em;
		color: var(--foreground);
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.saved-credits {
		margin-left: auto;
		font-family: var(--font-mono);
		font-size: 10px;
		color: var(--muted-foreground);
		font-variant-numeric: tabular-nums;
		white-space: nowrap;
	}

	.resume-actions {
		display: flex;
		flex-direction: column;
		gap: 8px;
		align-items: stretch;
	}

	:global(.resume-btn) {
		min-height: 52px;
		font-family: var(--font-display);
		font-weight: 700;
		font-size: 15px;
		letter-spacing: 0.2em;
		background: var(--signal-mint);
		color: #04140c;
		box-shadow:
			0 0 22px rgba(79, 227, 165, 0.4),
			inset 0 1px 0 rgba(255, 255, 255, 0.45);
	}

	:global(.new-btn) {
		min-height: 44px;
		font-family: var(--font-display);
		font-weight: 600;
		font-size: 12px;
		letter-spacing: 0.16em;
		color: var(--muted-foreground);
		border-color: var(--border-strong);
	}

	:global(.manual-link) {
		min-height: 44px;
		font-family: var(--font-display);
		font-weight: 600;
		font-size: 11px;
		letter-spacing: 0.16em;
		color: var(--signal-ion);
	}

	.resume-foot {
		font-family: var(--font-mono);
		font-size: 9.5px;
		letter-spacing: 0.16em;
		color: var(--micro-foreground);
		text-align: center;
	}

	@media (prefers-reduced-motion: reduce) {
		* {
			transition: none;
			animation: none;
		}
	}
</style>