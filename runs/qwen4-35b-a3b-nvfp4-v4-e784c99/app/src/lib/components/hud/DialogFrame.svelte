<script lang="ts">
	import { Dialog as DialogPrimitive } from "bits-ui";
	import type { Snippet } from "svelte";
	import { prefersReducedMotion } from "$lib/motion/capabilities";
	// Scroll-fold system lives in a colocated global sheet (ratchet budget;
	// tile.css precedent — the .frame- prefix namespaces every selector).
	import "./dialog-frame.css";

	let {
		open,
		kicker,
		title,
		accent = "var(--signal-ion)",
		/** Escape mapping: callback commits the action; null blocks Escape. */
		escapeAction = null,
		/** Auto-close with the exit beat when `autoCloseWhen` turns true. */
		autoCloseWhen = false,
		autoCloseCommit = null,
		/** M6: an AI pilot holds command — spectator readout, input locked. */
		aiDeciding = false,
		/** QA-7: primary action row pinned outside the scroll fold — always
		 *  visible at rest, however tall the body content grows. */
		footer,
		children,
	}: {
		open: boolean;
		kicker: string;
		title: string;
		/** Sector/accent bar color (docs/DESIGN-BRIEF.md §6). */
		accent?: string;
		escapeAction?: (() => void) | null;
		autoCloseWhen?: boolean;
		autoCloseCommit?: (() => void) | null;
		aiDeciding?: boolean;
		footer?: Snippet;
		children?: Snippet;
	} = $props();

	/** Exit beat duration (docs/DESIGN-BRIEF.md §5 beat 8: 200–260ms). */
	const EXIT_MS = 230;
	let closing = $state(false);
	let exitTimer: ReturnType<typeof setTimeout> | null = null;

	// QA-12: scroll affordance — edge fades appear ONLY while the body is
	// actually clipped at a fold (real overflow, gated per side), so non-
	// scrolling dialogs never show the artifact sliver.
	let bodyEl = $state<HTMLDivElement | null>(null);
	let fadeUp = $state(false);
	let fadeDown = $state(false);

	/** Event-driven sync: fade state comes from imperative DOM measurement
	 *  (scrollTop/clientHeight/scrollHeight) via scroll/Resize/Mutation
	 *  listeners — not derivable state, hence the deliberate writes here. */
	function syncScrollFades(): void {
		const el = bodyEl;
		if (el === null) {
			fadeUp = false;
			fadeDown = false;
			return;
		}
		fadeUp = el.scrollTop > 2;
		fadeDown = el.scrollTop + el.clientHeight < el.scrollHeight - 2;
	}

	$effect(() => {
		const el = bodyEl;
		if (el === null) return;
		syncScrollFades();
		// Resize catches viewport/dialog resizes; Mutation catches content
		// swaps while the body stays capped; scroll tracks the fold itself.
		const resize = new ResizeObserver(syncScrollFades);
		resize.observe(el);
		const mutations = new MutationObserver(syncScrollFades);
		mutations.observe(el, { childList: true, subtree: true, characterData: true });
		el.addEventListener("scroll", syncScrollFades, { passive: true });
		return () => {
			resize.disconnect();
			mutations.disconnect();
			el.removeEventListener("scroll", syncScrollFades);
		};
	});

	const motion = $derived.by(() => {
		if (!open) return "idle";
		return closing ? "exit" : "enter";
	});

	function clearExitTimer(): void {
		if (exitTimer !== null) {
			clearTimeout(exitTimer);
			exitTimer = null;
		}
	}

	$effect(() => {
		return () => clearExitTimer();
	});

	// Self-closing prompts (e.g. the Upgrade dialog after the final build)
	// still play the exit beat before committing.
	$effect(() => {
		if (open && autoCloseWhen && !closing) requestClose(autoCloseCommit);
	});

	/**
	 * Plays the 3D exit beat, then commits the engine action. Under
	 * prefers-reduced-motion the dialog simply closes (instant equivalent).
	 */
	function requestClose(commit: (() => void) | null): void {
		if (closing) return;
		if (commit === null) return;
		if (prefersReducedMotion()) {
			commit();
			return;
		}
		closing = true;
		clearExitTimer();
		exitTimer = setTimeout(() => {
			exitTimer = null;
			closing = false;
			commit();
		}, EXIT_MS);
	}

	function handleEscape(event: KeyboardEvent): void {
		// M6: during an AI turn the controller commits shortly — Escape is a
		// no-op rather than a blocked store action with a dead exit beat.
		if (aiDeciding) return;
		event.preventDefault();
		requestClose(escapeAction);
	}

	function handleOpenChange(next: boolean): void {
		// Dismissal is fully explicit: bits-ui's default escape/outside close
		// is blocked by the preventDefault'd handlers above.
		if (!next && !aiDeciding) requestClose(escapeAction);
	}
</script>

<DialogPrimitive.Root open={open} onOpenChange={handleOpenChange}>
	<DialogPrimitive.Portal>
		<DialogPrimitive.Overlay class="frame-overlay" data-motion={motion} />
		<DialogPrimitive.Content
			class="frame-content"
			data-motion={motion}
			data-ai-deciding={aiDeciding ? "1" : "0"}
			style="--frame-accent: {accent}"
			onEscapeKeydown={handleEscape}
			onInteractOutside={(event) => event.preventDefault()}
		>
			<span class="frame-tick frame-tick-tl" aria-hidden="true"></span>
			<span class="frame-tick frame-tick-tr" aria-hidden="true"></span>
			<span class="frame-tick frame-tick-bl" aria-hidden="true"></span>
			<span class="frame-tick frame-tick-br" aria-hidden="true"></span>
			<header class="frame-header">
				<span class="frame-accent" aria-hidden="true"></span>
				<span class="frame-kicker">{kicker}</span>
				<h2 class="frame-title">{title}</h2>
				{#if aiDeciding}
					<!-- M6 spectator readout: the AI pilot faces this decision
					     and the controller commits it within the pacing budget. -->
					<span class="frame-ai-chip" role="status" data-ai-chip="1">
						<span class="ai-chip-dot" aria-hidden="true"></span>
						AI PILOT · DECIDING
					</span>
				{/if}
			</header>
			<div class="frame-body-wrap" class:fade-up={fadeUp} class:fade-down={fadeDown}>
				<div class="frame-body" bind:this={bodyEl}>
					{@render children?.()}
				</div>
				<span class="frame-fade frame-fade-top" aria-hidden="true"></span>
				<span class="frame-fade frame-fade-bottom" aria-hidden="true"></span>
			</div>
			{#if footer}
				<footer class="frame-footer">
					{@render footer()}
				</footer>
			{/if}
		</DialogPrimitive.Content>
	</DialogPrimitive.Portal>
</DialogPrimitive.Root>

<style>
	/* Overlay/content classes land on bits-ui internals at runtime —
	   :global() keeps the scoped-style analyzer happy (same pattern as
	   CommandDeck's trap-badge). The frame- prefix namespaces them. */
	:global(.frame-overlay) {
		position: fixed;
		inset: 0;
		z-index: 40;
		background: rgba(3, 6, 12, 0.74);
		backdrop-filter: blur(2px);
	}

	:global(.frame-overlay[data-motion="enter"]) {
		animation: overlay-in 300ms ease-out both;
	}

	:global(.frame-overlay[data-motion="exit"]) {
		animation: overlay-out 230ms ease-in both;
	}

	@keyframes overlay-in {
		from {
			opacity: 0;
		}
		to {
			opacity: 1;
		}
	}

	@keyframes overlay-out {
		from {
			opacity: 1;
		}
		to {
			opacity: 0;
		}
	}

	/* Anodized command panel with HUD corner-tick framing. The frame itself
	 * never scrolls — the body does (QA-7), so the header and an optional
	 * footer action row stay pinned at rest on every viewport. */
	:global(.frame-content) {
		position: fixed;
		top: 50%;
		left: 50%;
		z-index: 50;
		display: flex;
		flex-direction: column;
		gap: 12px;
		width: min(430px, calc(100vw - 24px));
		max-height: min(82dvh, 640px);
		overflow: hidden;
		padding: 18px 18px 16px;
		border-radius: 12px;
		background:
			radial-gradient(120% 80% at 50% 0%, rgba(75, 225, 255, 0.06), transparent 55%),
			var(--surface-elevated);
		border: 1px solid var(--border-strong);
		box-shadow:
			inset 0 1px 0 rgba(233, 238, 251, 0.09),
			0 24px 60px rgba(0, 0, 0, 0.65);
		color: var(--foreground);
		transform: translate(-50%, -50%);
	}

	/* 3D depth settle (docs/DESIGN-BRIEF.md §5 beat 8). */
	:global(.frame-content[data-motion="enter"]) {
		animation: dialog-depth-in 330ms cubic-bezier(0.22, 1.24, 0.36, 1) both;
	}

	:global(.frame-content[data-motion="exit"]) {
		animation: dialog-depth-out 230ms cubic-bezier(0.45, 0, 0.85, 0.4) both;
	}

	@keyframes dialog-depth-in {
		from {
			opacity: 0;
			transform: translate(-50%, -46%) perspective(900px) rotateX(9deg) scale(0.94);
		}
		to {
			opacity: 1;
			transform: translate(-50%, -50%) perspective(900px) rotateX(0deg) scale(1);
		}
	}

	@keyframes dialog-depth-out {
		from {
			opacity: 1;
			transform: translate(-50%, -50%) perspective(900px) rotateX(0deg) scale(1);
		}
		to {
			opacity: 0;
			transform: translate(-50%, -47%) perspective(900px) rotateX(7deg) scale(0.95);
		}
	}

	@media (prefers-reduced-motion: reduce) {
		:global(.frame-overlay[data-motion]),
		:global(.frame-content[data-motion]) {
			animation: none;
		}
	}

	.frame-tick {
		position: absolute;
		width: 12px;
		height: 12px;
		border-color: var(--signal-ion);
		border-style: solid;
		opacity: 0.75;
		pointer-events: none;
	}

	.frame-tick-tl {
		top: -1px;
		left: -1px;
		border-width: 2px 0 0 2px;
		border-top-left-radius: 12px;
	}

	.frame-tick-tr {
		top: -1px;
		right: -1px;
		border-width: 2px 2px 0 0;
		border-top-right-radius: 12px;
	}

	.frame-tick-bl {
		bottom: -1px;
		left: -1px;
		border-width: 0 0 2px 2px;
		border-bottom-left-radius: 12px;
	}

	.frame-tick-br {
		bottom: -1px;
		right: -1px;
		border-width: 0 2px 2px 0;
		border-bottom-right-radius: 12px;
	}

	.frame-header {
		flex: none;
		display: grid;
		gap: 3px;
		padding-left: 10px;
		border-left: 3px solid var(--frame-accent);
	}

	.frame-kicker {
		font-family: var(--font-mono);
		font-size: 10px;
		font-weight: 700;
		letter-spacing: 0.22em;
		color: var(--muted-foreground);
	}

	.frame-title {
		font-family: var(--font-display);
		font-weight: 700;
		font-size: 19px;
		letter-spacing: 0.08em;
		color: var(--foreground);
		margin: 0;
	}

	.frame-footer {
		flex: none;
	}

	/* Touch-friendly action targets at every viewport (probe ≥44px). */
	.frame-body :global(button),
	.frame-footer :global(button) {
		min-height: 44px;
		font-family: var(--font-display);
		font-weight: 700;
		letter-spacing: 0.12em;
	}

	/* M6: while the AI pilot decides, body/footer actions dim and stop taking
	   pointer input (store guards remain the hard lock underneath). */
	:global(.frame-content[data-ai-deciding="1"] .frame-body button),
	:global(.frame-content[data-ai-deciding="1"] .frame-footer button) {
		pointer-events: none;
		opacity: 0.5;
	}

	.frame-ai-chip {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		margin-top: 4px;
		font-family: var(--font-mono);
		font-size: 9px;
		font-weight: 700;
		letter-spacing: 0.22em;
		color: var(--signal-amber);
	}

	.ai-chip-dot {
		width: 6px;
		height: 6px;
		border-radius: 50%;
		background: var(--signal-amber);
		animation: ai-chip-pulse 1.1s ease-in-out infinite;
	}

	@keyframes ai-chip-pulse {
		0%,
		100% {
			opacity: 0.35;
		}
		50% {
			opacity: 1;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.ai-chip-dot {
			animation: none;
			opacity: 1;
		}
	}
</style>