<script lang="ts">
	import { ScrollArea as ScrollAreaPrimitive } from "bits-ui";
	import { gameStore } from "$lib/stores/game.svelte";
	import { SHIP_COLORS } from "$lib/components/board/visuals";
	import { cn } from "$lib/utils";

	let { class: className }: { class?: string } = $props();

	const log = $derived(gameStore.game?.log ?? []);

	let viewportEl = $state<HTMLElement | null>(null);
	let lastCount = 0;

	// Newest-last log: follow the tail as entries land (instant — a log that
	// smooth-scrolls fights the player reading it, and reduced-motion stays
	// instant by construction).
	$effect(() => {
		const count = log.length;
		if (count === lastCount) return;
		lastCount = count;
		const el = viewportEl;
		if (el) el.scrollTop = el.scrollHeight;
	});
</script>

<div class={cn("activity-log", className)} data-testid="activity-log">
	<ScrollAreaPrimitive.Root class="activity-scroll">
		<ScrollAreaPrimitive.Viewport bind:ref={viewportEl} class="activity-viewport">
			<ol class="activity-entries">
				{#each log as entry (entry.id)}
					<li
						class="activity-entry"
						class:activity-entry--system={entry.playerId === null}
						style={entry.playerId !== null ? "--ship: {SHIP_COLORS[entry.playerId]};" : undefined}
						data-testid="log-entry-{entry.id}"
					>
						<span class="activity-turn">T{entry.turn}</span>
						<span class="activity-text">{entry.text}</span>
					</li>
				{/each}
			</ol>
		</ScrollAreaPrimitive.Viewport>
		<ScrollAreaPrimitive.Scrollbar orientation="vertical" class="activity-scrollbar">
			<ScrollAreaPrimitive.Thumb class="activity-thumb" />
		</ScrollAreaPrimitive.Scrollbar>
	</ScrollAreaPrimitive.Root>
	{#if log.length === 0}
		<p class="activity-empty">The mission log is quiet… for now.</p>
	{/if}
</div>