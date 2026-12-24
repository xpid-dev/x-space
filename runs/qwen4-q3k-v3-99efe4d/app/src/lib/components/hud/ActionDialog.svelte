<script lang="ts">
	import { Dialog } from "bits-ui";
	import type { Snippet } from "svelte";

	/**
	 * The shared action-dialog shell — one motion language for every Milestone 2
	 * decision dialog (Buy, Upgrade, Liquidation, Victory).
	 *
	 * Built directly on the bits-ui dialog primitives (the library shadcn-svelte
	 * wraps) rather than the `ui/dialog` wrapper, because these dialogs are
	 * *mandatory* decisions: the wrapper bundles its own overlay, which would
	 * block the overlay-fade motion and the non-dismissable behaviour we need.
	 *
	 * Motion: bits-ui's presence layer keeps the panel mounted while its CSS
	 * transition runs, tagging overlay + content `data-starting-style` on enter
	 * and `data-ending-style` on exit (see `src/economy.css`). The overlay fades
	 * and the panel fades/scales in and out. Under `prefers-reduced-motion` the
	 * global stylesheet collapses those durations, so dialogs appear instantly.
	 *
	 * Escape and outside-click are set to `ignore` and there is no close button,
	 * so the only way out is a player action (which flips `open` via the store).
	 */
	let {
		open,
		title,
		description = "",
		testid,
		locked = false,
		lockedNote = "AI Pilot is deciding…",
		children,
	}: {
		open: boolean;
		title: string;
		description?: string;
		testid?: string;
		/** True while an AI Pilot owns the turn — buttons lock, human can't corrupt it. */
		locked?: boolean;
		/** Spectator copy while locked (auctions bid, trades evaluate, …). */
		lockedNote?: string;
		children?: Snippet;
	} = $props();
</script>

<Dialog.Root open={open}>
	<Dialog.Portal>
		<Dialog.Overlay class="dialog-overlay" />
		<Dialog.Content
			class="dialog-panel fixed top-1/2 left-1/2 z-50 grid w-full max-w-lg gap-4 rounded-xl border border-border bg-card p-6 text-card-foreground shadow-2xl"
			escapeKeydownBehavior="ignore"
			interactOutsideBehavior="ignore"
			data-testid={testid}
		>
			<Dialog.Title class="dialog-title">{title}</Dialog.Title>
			{#if description}
				<Dialog.Description class="dialog-desc">{description}</Dialog.Description>
			{/if}
			{#if locked}
				<p class="dialog-ai-note" data-testid="dialog-ai-note" role="status">
					{lockedNote}
				</p>
			{/if}
			{@render children?.()}
		</Dialog.Content>
	</Dialog.Portal>
</Dialog.Root>