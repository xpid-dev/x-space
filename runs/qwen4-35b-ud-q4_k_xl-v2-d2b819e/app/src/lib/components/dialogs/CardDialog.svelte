<script lang="ts">
	import { PackageOpen } from "@lucide/svelte";
	import { Button } from "$lib/components/ui/button";
	import { effectSummary } from "$lib/engine/cards";
	import { game } from "$lib/stores/game.svelte";
	import type { CardDeck, PendingAction } from "$lib/engine/types";
	import { cn } from "$lib/utils";
	import ActionDialog from "./ActionDialog.svelte";
	import { cardIcon } from "./card-icons";

	/**
	 * Interstellar card draw prompt (Milestone 3). The card is already off the
	 * draw pile; acknowledging applies its engine effect. Forced dialog — same
	 * enter/exit motion language as Buy/Pass (ActionDialog shell).
	 */
	let {
		open,
		pending,
	}: {
		open: boolean;
		pending: Extract<PendingAction, { kind: "card" }>;
	} = $props();

	const card = $derived(pending.card);
	const deck = $derived(pending.deck);
	const Icon = $derived(cardIcon(card.icon));
	const summary = $derived(effectSummary(card));

	/** Deck identity: label, accent, and glow. */
	const DECKS: Record<CardDeck, { label: string; accent: string; glow: string }> = {
		"cosmic-anomaly": {
			label: "Cosmic Anomaly",
			accent: "oklch(0.72 0.19 300)",
			glow: "oklch(0.72 0.19 300 / 0.35)",
		},
		"subspace-transmission": {
			label: "Subspace Transmission",
			accent: "oklch(0.78 0.14 195)",
			glow: "oklch(0.78 0.14 195 / 0.35)",
		},
	};
	const identity = $derived(DECKS[deck]);

	/** Effect mood: windfalls glow gold, hazards burn red, the rest stay neutral. */
	const tone = $derived.by(() => {
		const kind = card.effect.kind;
		if (kind === "collect" || kind === "collect-per-galaxy" || kind === "collect-per-outpost") {
			return "victory" as const;
		}
		if (
			kind === "pay" ||
			kind === "pay-per-outpost" ||
			kind === "pay-each-rival" ||
			kind === "retreat" ||
			kind === "black-hole"
		) {
			return "danger" as const;
		}
		return "neutral" as const;
	});

	const cta = $derived(card.effect.kind === "keep" ? "Stow card" : "Execute card");
</script>

<ActionDialog open={open} dialog="card" title={card.name} tone={tone}>
	<div class="draw" style:--accent={identity.accent} style:--glow={identity.glow}>
		<p class="draw__eyebrow">
			<span class="draw__deck">{identity.label}</span>
			<span class="draw__sep" aria-hidden="true">·</span>
			Interstellar draw
		</p>

		<div class="draw__hero">
			<span class="draw__medallion" aria-hidden="true">
				<Icon size={26} />
			</span>
			<div class="draw__copy">
				<p class="draw__flavor">“{card.flavor}”</p>
				<p class="draw__effect" data-dialog-effect>{summary}</p>
			</div>
		</div>
	</div>

	{#snippet footer()}
		<Button
			class="w-full sm:w-auto sm:min-w-45"
			data-action="resolve-card"
			onclick={() => game.resolveCard()}
		>
			<PackageOpen size={14} aria-hidden="true" />
			{cta}
		</Button>
	{/snippet}
</ActionDialog>

<style>
	.draw {
		display: flex;
		flex-direction: column;
		gap: 12px;
	}

	.draw__eyebrow {
		display: flex;
		align-items: center;
		gap: 6px;
		font-size: 10px;
		font-weight: 700;
		letter-spacing: 0.22em;
		text-transform: uppercase;
		color: oklch(0.64 0.03 250);
	}

	.draw__deck {
		padding: 2px 8px;
		border: 1px solid var(--accent);
		border-radius: 999px;
		color: var(--accent);
		background: color-mix(in srgb, var(--accent) 12%, transparent);
		box-shadow: 0 0 12px -4px var(--glow);
	}

	.draw__sep {
		opacity: 0.5;
	}

	.draw__hero {
		display: flex;
		align-items: flex-start;
		gap: 14px;
		padding: 14px;
		border: 1px solid oklch(0.32 0.04 262 / 0.8);
		border-radius: 14px;
		background:
			radial-gradient(ellipse 90% 70% at 18% 0%, color-mix(in srgb, var(--accent) 14%, transparent), transparent 60%),
			oklch(0.14 0.025 262 / 0.7);
	}

	.draw__medallion {
		display: grid;
		place-items: center;
		width: 52px;
		height: 52px;
		flex-shrink: 0;
		border-radius: 14px;
		color: var(--accent);
		border: 1px solid color-mix(in srgb, var(--accent) 55%, transparent);
		background:
			radial-gradient(circle at 32% 26%, color-mix(in srgb, var(--accent) 26%, transparent), transparent 64%),
			oklch(0.17 0.03 262);
		box-shadow:
			0 0 18px -6px var(--glow),
			inset 0 0 10px -6px var(--glow);
	}

	.draw__copy {
		display: flex;
		flex-direction: column;
		gap: 7px;
		min-width: 0;
	}

	.draw__flavor {
		font-size: 12px;
		font-style: italic;
		line-height: 1.45;
		color: oklch(0.7 0.02 250);
	}

	.draw__effect {
		font-size: 14px;
		font-weight: 700;
		line-height: 1.4;
		color: oklch(0.95 0.01 240);
	}
</style>