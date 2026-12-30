<script lang="ts">
	/**
	 * Mission Dispatch Log — scrollable telemetry tail for the Command Deck.
	 * Extracted from CommandDeck to keep the deck under the LOC ratchet; flexible
	 * height (QA-R1-2: absorbs panel slack instead of a fixed dead zone) and
	 * brighter dispatch copy (QA-R1-1: never crowds the footer on mobile).
	 *
	 * QA-1 (M4-R2): the log is its own native scroll container. The nested
	 * bits-ui ScrollArea sized itself through `height: 100%` chains, but the deck
	 * Card's height is auto (only `max-h-full`), so the flex-resolved `.log-wrap`
	 * height is indefinite for percentage resolution — the viewport collapsed to
	 * its content height, never scrolled, and painted over the deck footer. A
	 * native overflow container on the flex item itself uses the flex-resolved
	 * box, so the log stays contained and scrolls at every turn (desktop + phone).
	 */
	import { game } from "$lib/stores/game.svelte";

	const logLines = $derived(game.state?.log ?? []);

	let logWrap = $state<HTMLDivElement | null>(null);

	// Keep the dispatch viewport pinned to the newest line as the log grows.
	$effect(() => {
		const el = logWrap;
		if (el && logLines.length > 0) {
			el.scrollTop = el.scrollHeight;
		}
	});
</script>

{#if logLines.length > 0}
	<div
		bind:this={logWrap}
		class="log-wrap"
		role="log"
		aria-label="Mission dispatch log"
		data-testid="dispatch-log"
	>
		<div class="log-inner font-mono">
			{#each logLines as line, i (i)}
				<p class="log-line">{line}</p>
			{/each}
		</div>
	</div>
{/if}

<style>
	.log-wrap {
		flex: 1 1 auto;
		min-height: clamp(48px, 12cqw, 84px);
		border-top: 1px solid var(--border);
		padding-top: clamp(4px, 1cqw, 8px);
		/* QA-1: scroll containment — the flex-resolved box bounds the tail and
		   native overflow scrolls it (no percentage-height chain to collapse). */
		overflow-x: hidden;
		overflow-y: auto;
		overscroll-behavior: contain;
		scrollbar-width: thin;
		scrollbar-color: var(--border-strong) transparent;
	}

	/* Themed thin scrollbar (Blink/WebKit) matching the deck's border tokens;
	   Firefox uses scrollbar-width/color above. */
	.log-wrap::-webkit-scrollbar {
		width: 6px;
	}
	.log-wrap::-webkit-scrollbar-thumb {
		background: var(--border-strong);
		border-radius: 3px;
	}
	.log-wrap::-webkit-scrollbar-track {
		background: transparent;
	}

	.log-inner {
		display: flex;
		flex-direction: column;
		gap: 2px;
		padding-right: 6px;
	}

	.log-line {
		margin: 0;
		font-size: clamp(9px, 1.6cqw, 11px);
		line-height: 1.35;
		color: var(--muted-foreground);
		letter-spacing: 0.02em;
		overflow-wrap: anywhere;
		/* QA-7: entries wrap to full length instead of clamping to 2 lines with an
		   ellipsis — the log viewport scrolls, so nothing stays unreadable. */
	}

	/* Phone void (~234px): keep the log compact but never collapse it to zero. */
	@container (max-width: 330px) {
		.log-wrap {
			min-height: 52px;
		}
	}
</style>