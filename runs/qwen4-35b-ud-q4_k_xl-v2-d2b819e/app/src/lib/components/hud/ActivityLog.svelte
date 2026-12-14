<script lang="ts">
	import type { LogEntry } from '$lib/engine/types';
	import { ScrollArea } from '$lib/components/ui/scroll-area';
	import { prefersReducedMotion } from 'svelte/motion';

	let { entries }: { entries: readonly LogEntry[] } = $props();

	let rootEl = $state<HTMLElement | null>(null);
	let lastId = -1;

	// Follow new mission-log lines (ScrollArea viewport scrolls natively),
	// honoring reduced motion.
	$effect(() => {
		const last = entries.at(-1);
		if (!last || last.id === lastId) return;
		lastId = last.id;
		rootEl
			?.querySelector('li:last-child')
			?.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: prefersReducedMotion.current ? 'auto' : 'smooth' });
	});
</script>

<ScrollArea
	bind:ref={rootEl}
	class="log h-34 shrink-0"
	type="hover"
	role="log"
	aria-live="polite"
	aria-label="Mission log"
>
	<ul class="log__list">
		{#each entries as entry (entry.id)}
			<li class="log-entry log-entry--{entry.kind}">
				<span class="log-entry__turn">T{entry.turn}</span>
				<span class="log-entry__msg">{entry.message}</span>
			</li>
		{/each}
	</ul>
</ScrollArea>

<style>
	.log {
		padding: 6px 8px;
		border: 1px solid oklch(0.3 0.03 262 / 0.7);
		border-radius: 9px;
		background: oklch(0.13 0.02 262 / 0.8);
	}

	.log__list {
		display: flex;
		flex-direction: column;
		gap: 3px;
		padding-right: 4px;
	}

	.log-entry {
		display: flex;
		gap: 6px;
		align-items: baseline;
		font-family: var(--font-mono);
		font-size: 9.5px;
		line-height: 1.35;
	}

	.log-entry__turn {
		flex-shrink: 0;
		font-size: 8px;
		letter-spacing: 0.06em;
		color: oklch(0.5 0.03 250);
	}

	.log-entry__msg {
		min-width: 0;
		color: oklch(0.78 0.02 250);
	}

	.log-entry--system .log-entry__msg {
		color: oklch(0.8 0.1 210);
	}

	.log-entry--payout .log-entry__msg {
		color: oklch(0.85 0.13 145);
	}

	.log-entry--warp .log-entry__msg {
		color: oklch(0.8 0.14 300);
	}

	.log-entry--blackhole .log-entry__msg {
		color: oklch(0.78 0.16 25);
	}

	.log-entry--fuel .log-entry__msg {
		color: oklch(0.85 0.12 70);
	}

	.log-entry--buy .log-entry__msg {
		color: oklch(0.82 0.12 210);
	}

	.log-entry--rent .log-entry__msg {
		color: oklch(0.85 0.13 80);
	}

	.log-entry--build .log-entry__msg {
		color: oklch(0.82 0.13 170);
	}

	.log-entry--debt .log-entry__msg {
		color: oklch(0.78 0.15 25);
	}

	.log-entry--victory .log-entry__msg {
		color: oklch(0.88 0.15 90);
		font-weight: 700;
	}
</style>