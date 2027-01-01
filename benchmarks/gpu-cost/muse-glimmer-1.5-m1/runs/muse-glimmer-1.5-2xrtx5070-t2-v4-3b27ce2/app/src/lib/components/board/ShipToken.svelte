<script lang="ts">
	import type { HullClass } from "$lib/engine/types.js";

	interface Props {
		hull: HullClass;
		livery: string;
		name: string;
		playerId: string;
		displayPosition: number;
		active: boolean;
		trapped: boolean;
	}

	let { hull, livery, name, playerId, displayPosition, active, trapped }: Props = $props();
</script>

<div
	class="token-shell"
	data-player-id={playerId}
	data-position={displayPosition}
	data-hull={hull}
	data-active={active}
	data-trapped={trapped}
	aria-label="{name} {hull} ship at sector {String(displayPosition).padStart(2, '0')}"
	role="img"
	style="--livery: {livery}"
>
	<svg viewBox="0 0 32 32" class="token-svg" aria-hidden="true">
		{#if hull === "Vanguard"}
			<path d="M16 2 L24 26 L16 21 L8 26 Z" fill={livery} stroke="#e9eefb" stroke-width="1.2" />
			<path d="M16 8 L19 20 L16 18 L13 20 Z" fill="#0a101d" />
		{:else if hull === "Cassini"}
			<circle cx="16" cy="16" r="4.5" fill={livery} stroke="#e9eefb" stroke-width="1.2" />
			<path d="M16 11.5 L16 4 M16 20.5 L16 28 M11.5 16 L4 16 M20.5 16 L28 16" stroke={livery} stroke-width="1.6" />
			<circle cx="16" cy="4" r="2.2" fill="#0a101d" stroke={livery} stroke-width="1.2" />
			<ellipse cx="16" cy="28" rx="4" ry="1.6" fill={livery} />
		{:else if hull === "Helios"}
			<rect x="13" y="10" width="6" height="12" rx="2" fill={livery} stroke="#e9eefb" stroke-width="1.2" />
			<rect x="5" y="12" width="7" height="4" rx="1" fill={livery} />
			<rect x="20" y="12" width="7" height="4" rx="1" fill={livery} />
			<path d="M16 10 L16 4" stroke="#e9eefb" stroke-width="1.4" />
			<circle cx="16" cy="4" r="2" fill={livery} stroke="#e9eefb" />
		{:else}
			<polygon points="16,2 27,9 27,23 16,30 5,23 5,9" fill={livery} stroke="#e9eefb" stroke-width="1.2" />
			<polygon points="16,8 21,12 21,20 16,24 11,20 11,12" fill="#0a101d" />
			<circle cx="16" cy="16" r="2.4" fill={livery} />
		{/if}
	</svg>
</div>

<style>
	.token-shell {
		display: grid;
		place-items: center;
		width: 100%;
		height: 100%;
		min-width: 0;
		min-height: 0;
		border-radius: 4px;
		background: color-mix(in srgb, var(--livery) 18%, #0a101d);
		border: 1px solid color-mix(in srgb, var(--livery) 70%, transparent);
		transition: transform 160ms ease;
	}
	.token-shell[data-active="true"] {
		transform: translateY(-3px);
		box-shadow: 0 0 0 1.5px var(--livery), 0 6px 12px rgba(0, 0, 0, 0.6);
	}
	.token-shell[data-trapped="true"] {
		border-style: dashed;
		border-color: var(--signal-crimson);
	}
	.token-svg {
		width: 78%;
		height: 78%;
	}
</style>
