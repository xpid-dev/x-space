<script lang="ts">
	import { getCard } from "$lib/engine/cards-catalog";
	import { aiTurnActive } from "$lib/stores/ai.svelte";
	import { prefersReducedMotion } from "$lib/motion/capabilities";
	import { gameStore } from "$lib/stores/game.svelte";
	import { Button } from "../ui/button";
	import DialogFrame from "./DialogFrame.svelte";

	/**
	 * M3 card reveal (docs/DESIGN-BRIEF.md §5 beat 6): 200ms anticipation on
	 * the deck back, then a 640ms physical Y-flip (180°→0°) with a sheen
	 * sweep. Reduced motion collapses straight to the revealed face.
	 */
	const ANTICIPATION_MS = 200;
	const FLIP_MS = 640;

	const pending = $derived(gameStore.pending);
	const cardTile = $derived.by(() => (pending.kind === "card" ? pending.tile : -1));
	const open = $derived(pending.kind === "card");

	const game = $derived(gameStore.game);
	const card = $derived.by(() => {
		const id = game?.pendingCard;
		return id ? getCard(id) : null;
	});

	let phase = $state<"back" | "flip" | "front">("back");
	// The effect re-runs on any tracked state change during the reveal; the
	// transition guard keeps the flip choreography running exactly once.
	let wasOpen = false;

	$effect(() => {
		if (!open) {
			wasOpen = false;
			phase = "back";
			return;
		}
		if (wasOpen) return;
		wasOpen = true;
		// Idempotent store guard: refresh/restore never re-draws.
		gameStore.drawPendingCard();
		if (prefersReducedMotion()) {
			phase = "front";
			return;
		}
		phase = "back";
		const t1 = setTimeout(() => {
			phase = "flip";
		}, ANTICIPATION_MS);
		const t2 = setTimeout(() => {
			phase = "front";
		}, ANTICIPATION_MS + FLIP_MS);
		return () => {
			clearTimeout(t1);
			clearTimeout(t2);
		};
	});

	const deckName = $derived(
		card?.deck === "anomaly" ? "COSMIC ANOMALY" : "SUBSPACE TRANSMISSION",
	);
	const accent = $derived(card?.deck === "anomaly" ? "#ff5c77" : "#4be1ff");
	const headerTitle = $derived(phase === "front" && card ? card.title : deckName);
	// M6: AI pilot holds command — the reveal stays a spectator beat; the
	// controller commits the effect once the flip presentation settles.
	const aiDeciding = $derived(aiTurnActive());

	/** Short machine-readable effect summary for the front face. */
	function effectSummary(): string {
		const effect = card?.effect;
		if (!effect) return "";
		switch (effect.kind) {
			case "moveTo":
				return `MOVE TO SECTOR ${String(effect.tile).padStart(2, "0")}`;
			case "advanceTo":
				return `JUMP TO SECTOR ${String(effect.tile).padStart(2, "0")}`;
			case "advance":
				return `ADVANCE ${effect.steps} SECTORS`;
			case "retreat":
				return `RETREAT ${effect.steps} SECTORS`;
			case "collect":
				return `COLLECT ${effect.amount} CR`;
			case "pay":
				return `PAY ${effect.amount} CR`;
			case "payPerOutpost":
				return `PAY ${effect.rate} CR PER OUTPOST`;
			case "payPerProperty":
				return `PAY ${effect.rate} CR PER SECTOR`;
			case "keepThruster":
				return "KEEP 1 ESCAPE THRUSTER CARD";
			default:
				return "";
		}
	}
</script>

<DialogFrame
	{open}
	kicker="ORBITAL DISPATCH · SECTOR {String(Math.max(cardTile, 0)).padStart(2, "0")}"
	title={headerTitle}
	{accent}
	escapeAction={() => void gameStore.acknowledgeCard()}
	aiDeciding={aiDeciding}
>
	<div
		class="card-stage"
		data-dialog="card"
		data-card-id={card?.id ?? ""}
		data-card-deck={card?.deck ?? ""}
		data-card-phase={phase}
	>
		<div class="card-3d" data-phase={phase}>
			<div class="card-face card-back" aria-hidden="true">
				<svg viewBox="0 0 120 168" class="deck-art" preserveAspectRatio="none">
					{#if card?.deck !== "transmission"}
						<circle cx="60" cy="84" r="44" fill="none" stroke="#ff5c77" stroke-width="1.4" opacity="0.8" />
						<circle cx="60" cy="84" r="30" fill="none" stroke="#f29a4b" stroke-width="1.2" opacity="0.7" />
						<circle cx="60" cy="84" r="16" fill="none" stroke="#ff5c77" stroke-width="1.2" opacity="0.9" />
						<path d="M60 12 V32 M60 136 V156 M12 84 H32 M88 84 H108" stroke="#f29a4b" stroke-width="1.4" opacity="0.8" />
						<circle cx="60" cy="84" r="5" fill="#ff5c77" opacity="0.9" />
					{:else}
						<path
							d="M8 84 Q 22 44, 36 84 T 64 84 T 92 84 T 112 84"
							fill="none"
							stroke="#4be1ff"
							stroke-width="1.6"
							opacity="0.9"
						/>
						<path
							d="M8 104 Q 26 74, 44 104 T 80 104 T 112 104"
							fill="none"
							stroke="#3cc8f2"
							stroke-width="1.2"
							opacity="0.6"
						/>
						<path d="M8 64 H112 M8 124 H112" stroke="#4be1ff" stroke-width="0.8" opacity="0.35" />
						<circle cx="60" cy="84" r="4" fill="#4be1ff" />
					{/if}
					<text x="60" y="158" text-anchor="middle" class="deck-art-label">
						{card?.deck === "transmission" ? "SUBSPACE" : "ANOMALY"}
					</text>
				</svg>
			</div>
			<div class="card-face card-front">
				<p class="card-deck-tag">{deckName}</p>
				<h3 class="card-title">{card?.title ?? "INBOUND SIGNAL"}</h3>
				<p class="card-dispatch">{card?.dispatch ?? "Receiving transmission…"}</p>
				<p class="card-effect">{effectSummary()}</p>
			</div>
		</div>
	</div>

	<Button
		class="ack-btn"
		data-action="acknowledge"
		disabled={phase !== "front"}
		onclick={() => void gameStore.acknowledgeCard()}
	>
		ACKNOWLEDGE
	</Button>
</DialogFrame>

<style>
	.card-stage {
		perspective: 900px;
	}

	.card-3d {
		position: relative;
		transform-style: preserve-3d;
	}

	.card-3d[data-phase="back"] {
		transform: rotateY(180deg);
	}

	.card-3d[data-phase="flip"] {
		animation: card-flip 640ms cubic-bezier(0.3, 0.1, 0.3, 1) forwards;
	}

	.card-3d[data-phase="front"] {
		transform: rotateY(0deg);
	}

	@keyframes card-flip {
		from {
			transform: rotateY(180deg);
		}
		to {
			transform: rotateY(0deg);
		}
	}

	.card-face {
		backface-visibility: hidden;
		-webkit-backface-visibility: hidden;
		border-radius: 10px;
	}

	/* Front face defines the stage height; back overlays it. */
	.card-front {
		position: relative;
		overflow: hidden;
		display: grid;
		gap: 8px;
		align-content: start;
		min-height: 168px;
		padding: 14px 14px 12px;
		background:
			radial-gradient(120% 90% at 50% 0%, rgba(75, 225, 255, 0.09), transparent 60%),
			var(--surface-elevated);
		border: 1px solid var(--border-strong);
		box-shadow: inset 0 1px 0 rgba(233, 238, 251, 0.08);
	}

	/* Sheen sweep lives inside the 2D front face — never on the 3D ancestor. */
	.card-front::after {
		content: "";
		position: absolute;
		inset: -20% -40%;
		background: linear-gradient(
			100deg,
			transparent 30%,
			rgba(233, 238, 251, 0.16) 50%,
			transparent 70%
		);
		transform: translateX(-130%) skewX(-18deg);
		pointer-events: none;
	}

	.card-3d[data-phase="flip"] .card-front::after {
		animation: card-sheen 640ms ease-in-out both;
	}

	@keyframes card-sheen {
		0% {
			transform: translateX(-130%) skewX(-18deg);
			opacity: 0;
		}
		35% {
			opacity: 1;
		}
		100% {
			transform: translateX(130%) skewX(-18deg);
			opacity: 0;
		}
	}

	.card-back {
		position: absolute;
		inset: 0;
		transform: rotateY(180deg);
		background:
			radial-gradient(90% 70% at 50% 20%, rgba(255, 92, 119, 0.08), transparent 65%),
			var(--surface-elevated);
		border: 1px solid var(--border-strong);
		box-shadow: inset 0 1px 0 rgba(233, 238, 251, 0.08);
	}

	.deck-art {
		width: 100%;
		height: 100%;
		display: block;
	}

	.deck-art-label {
		font-family: var(--font-mono);
		font-size: 9px;
		letter-spacing: 0.3em;
		fill: var(--micro-foreground);
	}

	.card-deck-tag {
		font-family: var(--font-mono);
		font-size: 9px;
		letter-spacing: 0.26em;
		color: var(--signal-ion);
	}

	.card-title {
		font-family: var(--font-display);
		font-weight: 700;
		font-size: 19px;
		letter-spacing: 0.1em;
		line-height: 1.15;
		color: var(--foreground);
		margin: 0;
	}

	.card-dispatch {
		font-size: 12.5px;
		line-height: 1.5;
		color: var(--muted-foreground);
		margin: 0;
	}

	.card-effect {
		font-family: var(--font-mono);
		font-size: 10px;
		letter-spacing: 0.16em;
		color: var(--signal-mint);
		margin: 0;
	}

	:global(.ack-btn) {
		width: 100%;
		background: var(--signal-ion);
		color: var(--primary-foreground);
		font-size: 13px;
		box-shadow: 0 0 18px rgba(75, 225, 255, 0.35);
	}

	:global(.ack-btn:disabled) {
		opacity: 0.45;
		box-shadow: none;
	}

	@media (prefers-reduced-motion: reduce) {
		.card-3d,
		.card-3d[data-phase] {
			animation: none;
			transform: rotateY(0deg);
		}
		.card-front::after {
			display: none;
		}
	}
</style>
