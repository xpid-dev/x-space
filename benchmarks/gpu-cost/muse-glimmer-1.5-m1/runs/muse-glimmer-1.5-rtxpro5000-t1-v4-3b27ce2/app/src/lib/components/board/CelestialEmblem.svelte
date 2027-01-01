<script lang="ts">
	import type { Space } from '$lib/engine/types';

	let { space }: { space: Space } = $props();

	// Parameterized by kind/group — one component covers all 28 spaces.
	const ringed = $derived(
		space.kind === 'property' && (space.groupId === 'ringed-sector' || space.groupId === 'jovian-system'),
	);
	const color = $derived(
		space.kind === 'corner'
			? space.cornerKind === 'earth'
				? 'var(--corner-earth)'
				: space.cornerKind === 'black-hole'
					? 'var(--corner-blackhole)'
					: 'var(--corner-wormhole)'
			: space.kind === 'galaxy'
				? 'var(--space-galaxy)'
				: space.kind === 'card'
					? space.cardKind === 'anomaly'
						? 'var(--space-anomaly)'
						: 'var(--space-subspace)'
					: 'var(--foreground)',
	);
</script>

<svg
	viewBox="0 0 32 32"
	class="h-full w-full"
	aria-hidden="true"
	focusable="false"
	stroke={color}
	fill="none"
	stroke-width="1.6"
	stroke-linecap="round"
>
	{#if space.kind === 'corner' && space.cornerKind === 'earth'}
		<circle cx="16" cy="16" r="10" />
		<ellipse cx="16" cy="16" rx="15" ry="5.5" transform="rotate(-18 16 16)" />
		<path d="M16 6v20M9 10c4 3 10 3 14 0M9 22c4-3 10-3 14 0" opacity="0.6" />
	{:else if space.kind === 'corner' && space.cornerKind === 'black-hole'}
		<ellipse cx="16" cy="16" rx="14" ry="5" transform="rotate(-24 16 16)" stroke="var(--signal-amber)" />
		<circle cx="16" cy="16" r="6" fill="#060a13" />
		<circle cx="16" cy="16" r="8.5" stroke-dasharray="3 3" opacity="0.7" />
	{:else if space.kind === 'corner'}
		<path d="M16 3a13 13 0 1 1-9.5 20.5" />
		<path d="M16 29a13 13 0 1 0 9.5-20.5" opacity="0.65" />
		<circle cx="16" cy="16" r="4" />
		<circle cx="16" cy="16" r="9" stroke-dasharray="2 3" opacity="0.6" />
	{:else if space.kind === 'galaxy'}
		<path d="M16 16c1-4 5-6 9-5M16 16c-1 4-5 6-9 5M16 16c3-2 3-6 0-9M16 16c-3 2-3 6 0 9" />
		<circle cx="16" cy="16" r="2" fill={color} stroke="none" />
		<circle cx="16" cy="16" r="12" opacity="0.45" stroke-dasharray="2 4" />
	{:else if space.kind === 'card' && space.cardKind === 'anomaly'}
		<path d="M16 4l3 7 7 1-5 5 1.5 7L16 20l-6.5 4L11 17 6 12l7-1z" />
		<circle cx="16" cy="16" r="2.2" fill={color} stroke="none" />
	{:else if space.kind === 'card'}
		<path d="M9 21a9 9 0 0 1 14 0" />
		<path d="M16 12v-5" />
		<circle cx="16" cy="7" r="2" />
		<path d="M7 26h18" />
		<path d="M12 26l2-3h4l2 3" opacity="0.6" />
	{:else if ringed}
		<circle cx="16" cy="16" r="7" />
		<ellipse cx="16" cy="16" rx="13" ry="4.5" transform="rotate(-20 16 16)" />
	{:else}
		<circle cx="16" cy="16" r="9" />
		<circle cx="12.5" cy="12.5" r="2" opacity="0.7" />
		<circle cx="16" cy="16" r="13" opacity="0.45" stroke-dasharray="2 3" />
		<circle cx="26" cy="9" r="1.4" fill={color} stroke="none" />
	{/if}
</svg>
