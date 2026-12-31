<script lang="ts">
	/**
	 * Mission Dispatch Log — scrollable telemetry feed of engine events in
	 * orbital-operations voice (DESIGN-BRIEF §7), newest first.
	 */
	import type { DispatchLine } from '$lib/view/dispatch';

	let { lines }: { lines: readonly DispatchLine[] } = $props();

	const TONE_CLASS: Record<DispatchLine['tone'], string> = {
		ion: 'text-[var(--signal-ion)]',
		mint: 'text-[var(--signal-mint)]',
		amber: 'text-[var(--signal-amber)]',
		crimson: 'text-[var(--signal-crimson)]',
		violet: 'text-[var(--signal-violet)]',
		muted: 'text-[var(--muted-foreground)]',
	};
</script>

<div class="dispatch-log" data-dispatch-count={lines.length}>
	<div class="dispatch-header">
		<span class="dispatch-title">MISSION DISPATCH</span>
		<span class="dispatch-feed" aria-hidden="true">LIVE FEED</span>
	</div>
	<!-- axe-core's scrollable-region-focusable fix: scrollable telemetry feeds
	     must be keyboard-reachable. Svelte's compile-time rule is stricter than
	     the runtime checker here, so the ignore is deliberate. -->
	<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
	<ul class="dispatch-list" aria-label="Mission dispatch log" tabindex="0">
		{#each lines as line (line.key)}
			<li class="dispatch-line">
				<span class="dispatch-round">R{line.round}</span>
				<span class={TONE_CLASS[line.tone]}>{line.text}</span>
			</li>
		{:else}
			<li class="dispatch-line dispatch-empty">Awaiting first transmission…</li>
		{/each}
	</ul>
</div>

<style>
	.dispatch-log {
		display: flex;
		flex-direction: column;
		min-height: 0;
		flex: 1 1 auto;
		border: 1px solid var(--border);
		border-radius: 8px;
		background: color-mix(in srgb, var(--background) 70%, var(--card));
		overflow: hidden;
	}

	.dispatch-header {
		display: flex;
		align-items: center;
		justify-content: space-between;
		padding: 6px 10px 5px;
		border-bottom: 1px solid var(--border);
		background: rgba(17, 27, 47, 0.5);
	}

	.dispatch-title {
		font-family: var(--font-display);
		font-size: 10px;
		font-weight: 600;
		letter-spacing: 0.14em;
		color: var(--muted-foreground);
	}

	.dispatch-feed {
		font-family: var(--font-mono);
		font-size: 9px;
		letter-spacing: 0.14em;
		color: var(--signal-ion);
		opacity: 0.75;
	}

	.dispatch-list {
		list-style: none;
		margin: 0;
		padding: 6px 10px;
		display: flex;
		flex-direction: column;
		gap: 4px;
		overflow-y: auto;
		min-height: 0;
		scrollbar-width: thin;
		scrollbar-color: var(--border-strong) transparent;
		font-variant-numeric: tabular-nums;
	}

	.dispatch-line {
		display: flex;
		gap: 8px;
		align-items: baseline;
		font-family: var(--font-mono);
		font-size: 10.5px;
		line-height: 1.35;
		letter-spacing: 0.02em;
	}

	.dispatch-round {
		flex: 0 0 auto;
		font-size: 9px;
		color: var(--micro-foreground);
		border: 1px solid var(--border);
		border-radius: 3px;
		padding: 0 3px;
	}

	.dispatch-empty {
		color: var(--micro-foreground);
	}
</style>