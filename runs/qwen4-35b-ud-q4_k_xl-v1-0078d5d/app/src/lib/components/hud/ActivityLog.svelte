<script lang="ts">
	import { ScrollArea } from '$lib/components/ui/scroll-area';
	import { gameState } from '$lib/stores/game.svelte';

	const game = $derived(gameState());
	let contentEl = $state<HTMLElement | null>(null);

	// Auto-scroll to the newest entry whenever the log changes.
	$effect(() => {
		const log = game.log;
		const viewport = contentEl?.parentElement;
		if (viewport) {
			viewport.scrollTop = viewport.scrollHeight;
		}
	});
</script>

<div class="border-t border-border/60 pt-2">
	<p class="mb-1 text-[10px] font-semibold tracking-wide text-muted-foreground uppercase">
		Turn Activity
	</p>
	<ScrollArea class="h-24 w-full rounded-md border border-border/60 bg-background/40" data-testid="activity-log">
		<div bind:this={contentEl} class="flex flex-col gap-1 p-2">
			{#each game.log as entry, i (i)}
				<p class="text-[10px] leading-snug text-muted-foreground" data-log-entry={i}>{entry}</p>
			{/each}
		</div>
	</ScrollArea>
</div>