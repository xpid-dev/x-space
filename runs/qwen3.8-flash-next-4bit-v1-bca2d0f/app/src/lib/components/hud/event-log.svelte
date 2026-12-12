<script lang="ts">
	import { ScrollArea } from '$lib/components/ui/scroll-area';
	import type { GameLogEntry } from '$lib/engine/types';

	let {
		entries = [],
		name = 'Event feed',
	}: {
		/** Newest first: the feed is capped so a long match never grows heavy. */
		entries?: readonly GameLogEntry[];
		name?: string;
	} = $props();

	/** Oldest lines fall off the top, so the newest turn is always on view. */
	const lines = $derived([...entries].slice(-16).reverse());
</script>

<section class="flex min-h-0 flex-1 flex-col gap-1" data-testid="event-feed">
	<h2 class="shrink-0 text-lg font-semibold uppercase tracking-[0.18em] text-muted-foreground">
		{name}
	</h2>
	<ScrollArea class="min-h-0 flex-1 rounded-md border bg-secondary/40 px-2 py-1.5" aria-label={name}>
		<ol class="flex flex-col gap-0.5 text-[0.6875rem] leading-snug">
			{#each lines as line (line.id)}
				<li class="flex gap-1.5">
					<span class="shrink-0 font-semibold" class:text-primary={line.playerId !== ''}>
						{line.playerId === '' ? '—' : line.playerId}
					</span>
					<span class="text-muted-foreground">{line.message}</span>
				</li>
			{/each}
			{#if lines.length === 0}
				<li class="text-muted-foreground">No flights logged yet.</li>
			{/if}
		</ol>
	</ScrollArea>
</section>
