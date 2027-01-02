<script lang="ts">
	let { level, size = 16 }: { level: number; size?: number } = $props();
</script>

<span class="structure-lockin" style="display:inline-flex;gap:2px;align-items:flex-end;line-height:0">
	{#if level >= 4}
		<!-- Starbase citadel -->
		<svg width={size} height={size} viewBox="0 0 32 32" fill="none" aria-hidden="true" style="color: var(--signal-amber)">
			<path d="M16 3 L26 9 L26 24 L16 29 L6 24 L6 9 Z" fill="currentColor" stroke="var(--foreground)" stroke-width="1.4" />
			<path d="M16 9 L21 12 L21 20 L16 23 L11 20 L11 12 Z" fill="var(--background)" opacity="0.6" />
			<circle cx="16" cy="16" r="2.2" fill="currentColor" />
		</svg>
	{:else}
		{#each Array.from({ length: level }, (_, i) => i) as i (i)}
			<!-- Outpost beacon pylon -->
			<svg width={Math.max(10, size - 4)} height={size} viewBox="0 0 16 28" fill="none" aria-hidden="true" style="color: var(--signal-mint)">
				<path d="M8 26 L8 10 M5 26 L11 26 M6.5 16 L9.5 16" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" />
				<circle cx="8" cy="7" r="3.4" fill="currentColor" stroke="var(--foreground)" stroke-width="1" />
				<circle cx="8" cy="7" r="1.2" fill="var(--background)" />
			</svg>
		{/each}
	{/if}
</span>
