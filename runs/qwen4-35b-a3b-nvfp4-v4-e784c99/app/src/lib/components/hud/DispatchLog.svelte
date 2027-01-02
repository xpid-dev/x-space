<script lang="ts">
	import { ScrollArea } from "../ui/scroll-area";

	let {
		lines,
		compact = false,
	}: {
		/** Engine dispatch lines (oldest first); newest renders on top. */
		lines: readonly string[];
		/** Docked-phone density (smaller rows, shorter window). */
		compact?: boolean;
	} = $props();

	// Newest-first keeps the freshest dispatch visible without scrolling;
	// history scrolls upward inside the ScrollArea.
	const ordered = $derived([...lines].reverse());
</script>

<section
	class="dispatch"
	class:dispatch-compact={compact}
	aria-label="Mission dispatch log"
	data-dispatch-log
>
	<div class="dispatch-window" class:dispatch-compact-window={compact}>
		<ScrollArea class="size-full">
			<ul class="dispatch-list">
				{#each ordered as line, i (i)}
					<li
						class="dispatch-line"
						class:dispatch-latest={i === 0}
						data-log-line={lines.length - 1 - i}
					>
						{line}
					</li>
				{/each}
			</ul>
		</ScrollArea>
	</div>
</section>

<style>
	.dispatch {
		border-radius: 8px;
		background: rgba(5, 8, 15, 0.65);
		border: 1px solid var(--border);
		overflow: hidden;
	}

	.dispatch-window {
		height: 86px;
	}

	.dispatch-compact-window {
		height: 52px;
	}

	.dispatch-list {
		display: flex;
		flex-direction: column;
		gap: 3px;
		margin: 0;
		padding: 8px 10px;
		list-style: none;
	}

	.dispatch-line {
		font-family: var(--font-mono);
		font-size: 10px;
		line-height: 1.45;
		letter-spacing: 0.04em;
		color: var(--micro-foreground);
		font-variant-numeric: tabular-nums;
	}

	.dispatch-latest {
		color: var(--foreground);
	}

	.dispatch-compact .dispatch-list {
		padding: 6px 8px;
	}

	.dispatch-compact .dispatch-line {
		font-size: 9.5px;
		line-height: 1.35;
	}
</style>