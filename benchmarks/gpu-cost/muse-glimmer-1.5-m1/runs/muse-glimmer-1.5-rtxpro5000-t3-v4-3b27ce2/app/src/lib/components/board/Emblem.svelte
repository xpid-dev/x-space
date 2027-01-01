<script lang="ts">
	let { emblem, color }: { emblem: string; color: string } = $props();
</script>

<svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true" class="shrink-0">
	{#if emblem === "earth"}
		<circle cx="12" cy="12" r="8" fill={color} />
		<path d="M4 12h16M12 4c3 4 3 12 0 16M12 4c-3 4-3 12 0 16" stroke="#060a13" stroke-width="1.2" />
	{:else if emblem === "wormhole"}
		<path d="M12 3a9 9 0 1 1-9 9" stroke={color} stroke-width="2.4" stroke-linecap="round" />
		<path d="M12 8a4 4 0 1 0 4 4" stroke={color} stroke-width="2" stroke-linecap="round" />
		<circle cx="12" cy="12" r="2" fill={color} />
	{:else if emblem === "blackhole"}
		<circle cx="12" cy="12" r="5" fill="#060a13" stroke={color} stroke-width="1.5" />
		<ellipse cx="12" cy="12" rx="10" ry="3.5" stroke={color} stroke-width="1.8" transform="rotate(-20 12 12)" />
	{:else if emblem === "galaxy"}
		<path d="M12 12c3-5 9-6 9-2M12 12c-3 5-9 6-9 2M12 12c0-5 5-8 8-5M12 12c0 5-5 8-8 5" stroke={color} stroke-width="1.8" stroke-linecap="round" />
		<circle cx="12" cy="12" r="2.2" fill={color} />
	{:else if emblem === "anomaly"}
		<polygon points="12,3 21,20 3,20" stroke={color} stroke-width="1.8" fill="none" />
		<path d="M12 8l5 9H7z" fill={color} opacity="0.7" />
	{:else if emblem === "subspace"}
		<path d="M5 18a10 10 0 0 1 14 0" stroke={color} stroke-width="1.8" stroke-linecap="round" />
		<path d="M8.5 14.5a6 6 0 0 1 7 0" stroke={color} stroke-width="1.8" stroke-linecap="round" />
		<circle cx="12" cy="17" r="1.8" fill={color} />
	{:else if emblem === "moon"}
		<path d="M17 15A8 8 0 1 1 9 7a6.5 6.5 0 0 0 8 8z" fill={color} />
	{:else if emblem === "saturn"}
		<circle cx="12" cy="12" r="6" fill={color} />
		<ellipse cx="12" cy="12" rx="10" ry="3" stroke={color} stroke-width="1.6" transform="rotate(-15 12 12)" />
	{:else if emblem === "gateway"}
		<rect x="5" y="5" width="14" height="14" rx="2" stroke={color} stroke-width="2" />
		<rect x="9" y="9" width="6" height="6" fill={color} />
	{:else}
		<circle cx="12" cy="12" r="6" fill={color} />
		<ellipse cx="12" cy="12" rx="10" ry="3" stroke="#e9eefb" stroke-width="1.6" transform="rotate(-15 12 12)" />
		<path d="M6.5 10.5h11" stroke="#060a13" stroke-width="1" opacity="0.5" />
	{/if}
</svg>
