<script lang="ts">
	import { ScrollArea } from "$lib/components/ui/scroll-area";
	import { game } from "$lib/stores/game.svelte";

	/**
	 * Scrollable turn activity log (spec §5). Newest entry on top so players see
	 * the latest action without scrolling; the ScrollArea keeps older history
	 * reachable. `aria-live="polite"` announces new lines to screen readers.
	 */
	const lines = $derived([...game.log].reverse());
</script>

<ScrollArea class="hud-log-scroll" data-testid="activity-log">
	<ul class="hud-log" aria-live="polite">
		{#if lines.length === 0}
			<li class="hud-log-line hud-log-empty">The voyage begins…</li>
		{:else}
			{#each lines as line, i (i)}
				<li class="hud-log-line">{line}</li>
			{/each}
		{/if}
	</ul>
</ScrollArea>