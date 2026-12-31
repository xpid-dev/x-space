<script lang="ts">
	import { ScrollArea } from '$lib/components/ui/scroll-area';
	import type { LogEntry } from '$lib/stores/game.svelte';

	let { entries }: { entries: readonly LogEntry[] } = $props();

	const toneClass: Record<LogEntry['tone'], string> = {
		info: 'text-muted-foreground',
		grant: 'text-[var(--signal-mint)]',
		warp: 'text-[var(--signal-violet)]',
		hazard: 'text-[var(--signal-crimson)]'
	};
</script>

<div class="dispatch" data-testid="dispatch-log">
	<span class="micro-label">MISSION DISPATCH</span>
	<ScrollArea class="dispatch-scroll">
		<ul class="dispatch-list">
			{#each entries as entry (entry.id)}
				<li class="dispatch-line {toneClass[entry.tone]}">
					<span class="dispatch-tick" aria-hidden="true">▸</span>
					{entry.text}
				</li>
			{:else}
				<li class="dispatch-line text-micro-foreground">Awaiting first command…</li>
			{/each}
		</ul>
	</ScrollArea>
</div>

<style>
	.dispatch {
		display: flex;
		flex-direction: column;
		gap: 4px;
		min-height: 0;
		flex: 1 1 auto;
	}
	.dispatch-scroll {
		min-height: 0;
		flex: 1 1 auto;
	}
	.dispatch-list {
		display: flex;
		flex-direction: column;
		gap: 3px;
		padding: 2px;
	}
	.dispatch-line {
		font-family: var(--font-mono);
		font-size: 10px;
		line-height: 1.35;
		letter-spacing: 0.02em;
		display: flex;
		gap: 5px;
		align-items: baseline;
	}
	.dispatch-tick {
		color: var(--signal-ion);
		opacity: 0.8;
		flex: 0 0 auto;
	}
</style>