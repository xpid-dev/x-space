<script lang="ts">
	import type { DispatchEntry } from '$lib/dispatch';

	let { entries }: { entries: DispatchEntry[] } = $props();

	const toneColor: Record<DispatchEntry['tone'], string> = {
		info: 'var(--foreground)',
		grant: 'var(--signal-mint)',
		warp: 'var(--signal-violet)',
		danger: 'var(--signal-crimson)',
		payment: 'var(--signal-amber)',
	};
</script>

<div
	class="flex min-h-0 flex-1 flex-col overflow-hidden rounded-lg border border-border bg-black/30"
>
	<p class="shrink-0 border-b border-border px-3 py-1.5 font-mono text-[10px] tracking-[0.14em] text-[var(--micro-foreground)] uppercase">
		Mission Dispatch
	</p>
	<ul
		class="min-h-0 flex-1 space-y-1 overflow-y-auto px-3 py-2"
		aria-live="polite"
		data-testid="dispatch-log"
	>
		{#each entries as entry (entry.id)}
			<li class="font-mono text-[11px] leading-snug" style="color: {toneColor[entry.tone]}">
				{entry.text}
			</li>
		{:else}
			<li class="font-mono text-[11px] text-[var(--micro-foreground)]">
				Dispatch channel open. Awaiting first roll.
			</li>
		{/each}
	</ul>
</div>
