<script lang="ts">
	import type { HullId } from '$lib/engine/types';

	interface Props {
		id: number;
		name: string;
		hull: HullId;
		color: string;
		position: number;
		settled: boolean;
		active: boolean;
		trapped: boolean;
	}
	const { id, name, hull, color, position, settled, active, trapped }: Props = $props();
</script>

<div
	data-testid="ship-{id}"
	data-position={position}
	data-settled={String(settled)}
	title="{name} · Sector {String(position).padStart(2, '0')}"
	class="ship-token {active ? 'ship-token--active' : ''} {trapped ? 'ship-token--trapped' : ''}"
	style="--livery: {color}"
	role="img"
	aria-label="{name} at sector {position}"
>
	<svg viewBox="0 0 32 32" class="h-full w-full" aria-hidden="true">
		{#if hull === 'vanguard'}
			<path d="M16 3 L26 27 L16 22 L6 27 Z" fill={color} stroke="#060a13" stroke-width="1.5" />
			<circle cx="16" cy="16" r="3" fill="#e9eefb" />
		{:else if hull === 'cassini'}
			<ellipse cx="16" cy="14" rx="12" ry="5" fill="none" stroke={color} stroke-width="2.5" transform="rotate(-20 16 14)" />
			<rect x="14" y="14" width="4" height="12" fill={color} />
			<circle cx="16" cy="12" r="3" fill="#e9eefb" />
		{:else if hull === 'helios'}
			<rect x="3" y="10" width="9" height="4" fill={color} />
			<rect x="20" y="10" width="9" height="4" fill={color} />
			<path d="M16 4 L22 24 L16 20 L10 24 Z" fill={color} stroke="#060a13" stroke-width="1" />
		{:else}
			<path d="M16 3 L27 10 L24 24 L16 29 L8 24 L5 10 Z" fill={color} stroke="#060a13" stroke-width="1.5" />
			<path d="M16 9 L21 14 L19 21 L16 23 L13 21 L11 14 Z" fill="#060a13" opacity="0.55" />
			<circle cx="16" cy="16" r="2.5" fill="#e9eefb" />
		{/if}
	</svg>
</div>

<style>
	.ship-token {
		width: 100%;
		height: 100%;
		min-width: 22px;
		min-height: 22px;
		filter: drop-shadow(0 3px 4px rgba(0, 0, 0, 0.7));
		transition: transform 0.18s ease;
	}
	.ship-token--active {
		transform: translateZ(6px) scale(1.12);
		filter: drop-shadow(0 0 6px var(--livery)) drop-shadow(0 4px 5px rgba(0, 0, 0, 0.7));
	}
	.ship-token--trapped {
		transform: rotate(-18deg);
		opacity: 0.85;
	}
	@media (prefers-reduced-motion: reduce) {
		.ship-token { transition: none; }
	}
</style>
