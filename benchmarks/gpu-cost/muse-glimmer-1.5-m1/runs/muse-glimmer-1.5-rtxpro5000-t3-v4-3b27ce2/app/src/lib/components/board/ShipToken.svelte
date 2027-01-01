<script lang="ts">
	import { HULL_LABEL, type HullId } from "$lib/engine/types";

	let { hull, color, active = false, size = 40 }: { hull: HullId; color: string; active?: boolean; size?: number } = $props();
</script>

<div
	role="img"
	class="token-hop flex flex-col items-center justify-center"
	style={`width:${size}px;height:${size}px;filter:drop-shadow(0 4px 6px rgba(0,0,0,.7)) ${active ? `drop-shadow(0 0 8px ${color})` : ""}`}
	title={HULL_LABEL[hull]}
	aria-label={HULL_LABEL[hull]}
>
	<svg width={size * 0.9} height={size * 0.9} viewBox="0 0 48 48" fill="none" aria-hidden="true">
		{#if hull === "vanguard"}
			<polygon points="24,5 39,40 24,31 9,40" fill={color} stroke="#e9eefb" stroke-width="1.5" />
			<circle cx="24" cy="20" r="4" fill="#060a13" />
		{:else if hull === "cassini"}
			<path d="M24 44 L24 26" stroke={color} stroke-width="3" />
			<ellipse cx="24" cy="16" rx="17" ry="9" fill={color} stroke="#e9eefb" stroke-width="1.5" transform="rotate(-18 24 16)" />
			<circle cx="24" cy="16" r="4" fill="#060a13" />
			<rect x="18" y="34" width="12" height="8" rx="2" fill={color} stroke="#e9eefb" />
		{:else if hull === "helios"}
			<rect x="21" y="8" width="6" height="26" rx="3" fill={color} stroke="#e9eefb" stroke-width="1.2" />
			<ellipse cx="11" cy="26" rx="5" ry="11" fill={color} stroke="#e9eefb" />
			<ellipse cx="37" cy="26" rx="5" ry="11" fill={color} stroke="#e9eefb" />
			<polygon points="24,4 28,10 20,10" fill="#ffb84d" />
		{:else}
			<polygon points="24,4 41,14 41,34 24,44 7,34 7,14" fill={color} stroke="#e9eefb" stroke-width="1.5" />
			<polygon points="24,13 33,18 33,30 24,35 15,30 15,18" fill="#060a13" opacity="0.55" />
			<circle cx="24" cy="24" r="4" fill="#e9eefb" />
		{/if}
	</svg>
</div>

<style>
	.token-hop {
		animation: token-hop 200ms ease-out;
	}
	@keyframes token-hop {
		0% {
			transform: translateY(-14px) scale(1.18);
			filter: drop-shadow(0 12px 10px rgba(0, 0, 0, 0.8));
		}
		100% {
			transform: translateY(0) scale(1);
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.token-hop {
			animation: none;
		}
	}
</style>
