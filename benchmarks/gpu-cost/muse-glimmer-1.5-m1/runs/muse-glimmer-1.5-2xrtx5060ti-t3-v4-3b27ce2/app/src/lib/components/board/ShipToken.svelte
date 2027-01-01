<script lang="ts">
	import type { Player } from "$lib/engine/types.js";

	interface Props {
		player: Player;
		/** Visual position while choreography is running (lags settled state). */
		position: number;
		active: boolean;
		hopping?: boolean;
		trapped?: boolean;
	}
	let { player, position, active, hopping = false, trapped = false }: Props = $props();
</script>

<div
	class="ship-token"
	data-hull={player.hull}
	data-position={position}
	data-player-id={player.id}
	data-active={active}
	data-hopping={hopping}
	data-trapped={trapped}
	style="--livery: {player.color}"
	title="{player.name} — {player.hull}"
	aria-label="{player.name} ship, sector {position}"
>
	{#if player.hull === "vanguard"}
		<svg viewBox="0 0 32 32" preserveAspectRatio="xMidYMid meet" aria-hidden="true">
			<path d="M16 3 L24 27 L16 21 L8 27 Z" fill="var(--livery)" stroke="#e9eefb" stroke-width="1.2" />
			<path d="M16 8 L19 20 L16 18 L13 20 Z" fill="#060a13" opacity="0.55" />
			<circle cx="16" cy="14" r="2.2" fill="#e9eefb" />
		</svg>
	{:else if player.hull === "cassini"}
		<svg viewBox="0 0 32 32" preserveAspectRatio="xMidYMid meet" aria-hidden="true">
			<circle cx="16" cy="16" r="9" fill="none" stroke="var(--livery)" stroke-width="2" />
			<circle cx="16" cy="16" r="4.5" fill="var(--livery)" />
			<path d="M16 7 L16 12 M16 20 L16 25 M7 16 L12 16 M20 16 L25 16" stroke="var(--livery)" stroke-width="1.6" />
			<circle cx="16" cy="16" r="1.8" fill="#e9eefb" />
		</svg>
	{:else if player.hull === "helios"}
		<svg viewBox="0 0 32 32" preserveAspectRatio="xMidYMid meet" aria-hidden="true">
			<path d="M6 12 L13 16 L6 20 Z" fill="var(--livery)" stroke="#e9eefb" stroke-width="1" />
			<path d="M26 12 L19 16 L26 20 Z" fill="var(--livery)" stroke="#e9eefb" stroke-width="1" />
			<rect x="12" y="13" width="8" height="6" rx="1.5" fill="var(--livery)" stroke="#e9eefb" />
			<circle cx="16" cy="16" r="1.6" fill="#060a13" />
		</svg>
	{:else}
		<svg viewBox="0 0 32 32" preserveAspectRatio="xMidYMid meet" aria-hidden="true">
			<polygon points="16,3 27,10 27,22 16,29 5,22 5,10" fill="var(--livery)" stroke="#e9eefb" stroke-width="1.2" />
			<polygon points="16,9 21,13 21,19 16,23 11,19 11,13" fill="#060a13" opacity="0.5" />
			<circle cx="16" cy="16" r="2" fill="#e9eefb" />
		</svg>
	{/if}
	<span class="token-call">{player.id + 1}</span>
</div>

<style>
	.ship-token {
		position: relative;
		width: 100%;
		height: 100%;
		min-width: 0;
		min-height: 0;
		overflow: hidden;
		display: flex;
		align-items: center;
		justify-content: center;
		filter: drop-shadow(0 3px 3px rgba(0, 0, 0, 0.65));
		transition: transform 160ms ease;
	}
	.ship-token svg {
		display: block;
		width: 100%;
		height: 100%;
		min-width: 0;
		min-height: 0;
	}
	/* Active marker is a glow only: a scale() here permanently overflowed
	   the dock cell (measured inDock=false in QA-1). */
	.ship-token[data-active="true"] {
		filter: drop-shadow(0 0 6px var(--livery));
	}
	.ship-token[data-hopping="true"] {
		animation: hop 180ms ease-in-out;
	}
	.ship-token[data-trapped="true"] {
		animation: swirl 1.6s linear infinite;
		opacity: 0.85;
	}
	.token-call {
		position: absolute;
		right: 1px;
		bottom: 0;
		font-family: "Spline Sans Mono", monospace;
		font-size: 8px;
		font-weight: 700;
		line-height: 1;
		color: #060a13;
		background: var(--livery);
		border-radius: 2px;
		padding: 1px 2px;
	}
	@keyframes hop {
		0% { transform: translateY(0) scale(1); }
		40% { transform: translateY(-38%) scale(1.12) rotate(-6deg); }
		100% { transform: translateY(0) scale(1); }
	}
	@keyframes swirl {
		from { transform: rotate(0deg) scale(0.92); }
		to { transform: rotate(360deg) scale(0.92); }
	}
	@media (prefers-reduced-motion: reduce) {
		.ship-token[data-hopping="true"], .ship-token[data-trapped="true"] { animation: none; }
		.ship-token { transition: none; }
	}
</style>
