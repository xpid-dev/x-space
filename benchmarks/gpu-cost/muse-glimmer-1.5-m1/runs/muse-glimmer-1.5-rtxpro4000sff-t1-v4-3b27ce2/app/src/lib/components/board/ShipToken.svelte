<script lang="ts">
	import type { HullId } from '$lib/engine/types';

	let {
		playerId,
		hull,
		color,
		space,
		active = false,
		board = false,
	}: {
		playerId: number;
		hull: HullId;
		color: string;
		space: number;
		active?: boolean;
		board?: boolean;
	} = $props();
</script>

<div
	data-testid={board ? `token-${playerId}` : undefined}
	data-space={board ? space : undefined}
	class="token-hop flex h-full w-full items-center justify-center"
	style="color: {color}"
>
	<svg
		viewBox="0 0 24 24"
		class="h-full w-full drop-shadow-[0_3px_4px_rgba(0,0,0,0.8)] {active ? 'token-active' : ''}"
		aria-hidden="true"
	>
		{#if hull === 'vanguard'}
			<polygon points="12,2 17,20 12,16.5 7,20" fill={color} stroke="#e9eefb" stroke-width="0.8" />
			<circle cx="12" cy="11" r="1.6" fill="#060a13" />
		{:else if hull === 'cassini'}
			<ellipse cx="12" cy="7" rx="6.5" ry="2.6" fill="none" stroke={color} stroke-width="1.6" />
			<path d="M12 9.6v8M12 9.6 8.5 15h7Z" fill={color} />
			<circle cx="12" cy="19" r="1.5" fill={color} />
		{:else if hull === 'helios'}
			<rect x="4" y="9" width="4" height="6" rx="1" fill={color} />
			<rect x="16" y="9" width="4" height="6" rx="1" fill={color} />
			<polygon points="12,2 15,12 12,14 9,12" fill={color} stroke="#e9eefb" stroke-width="0.7" />
			<circle cx="12" cy="17.5" r="1.4" fill="#ffb84d" />
		{:else}
			<polygon
				points="12,2 20,7 20,17 12,22 4,17 4,7"
				fill={color}
				stroke="#e9eefb"
				stroke-width="0.8"
			/>
			<polygon points="12,7 16.5,9.5 16.5,14.5 12,17 7.5,14.5 7.5,9.5" fill="#060a13" opacity="0.55" />
			<circle cx="12" cy="12" r="1.8" fill="#e9eefb" />
		{/if}
	</svg>
</div>

<style>
	.token-hop {
		animation: token-hop 160ms ease-out;
	}
	.token-active {
		filter: drop-shadow(0 0 5px var(--signal-ion));
	}
	@media (prefers-reduced-motion: reduce) {
		.token-hop {
			animation: none;
		}
	}
</style>
