<script lang="ts">
	import type { HullKind } from "$lib/engine/types";
	import type { MotionKind, SpecialBeat } from "./motion";

	interface Props {
		hull: HullKind;
		color: string;
		label: string;
		playerId?: string;
		position?: number;
		moving?: boolean;
		hopStyle?: string;
		compact?: boolean;
		motionKind?: MotionKind;
		motionDuration?: number;
		effectKind?: SpecialBeat;
		trapped?: boolean;
	}

	let {
		hull,
		color,
		label,
		playerId = undefined,
		position = undefined,
		moving = false,
		hopStyle = "",
		compact = false,
		motionKind = "settled",
		motionDuration = 160,
		effectKind = "none",
		trapped = false,
	}: Props = $props();
</script>

<div
	class="ship-token"
	class:is-flying={moving && (motionKind === "flight" || motionKind === "settle")}
	class:is-warping={moving && effectKind === "warp"}
	class:is-captured={moving && effectKind === "capture"}
	class:is-arriving={moving && motionKind === "arrival" && effectKind === "none"}
	class:is-trapped={trapped && !moving && effectKind === "none"}
	class:compact
	data-player-id={playerId}
	data-position={position}
	data-trapped={trapped ? "true" : undefined}
	style={`${hopStyle};--livery:${color};--motion-duration:${motionDuration}ms`}
>
	<div
		class="ship-token-motion"
		class:is-flying={moving && (motionKind === "flight" || motionKind === "settle")}
		class:is-arriving={moving && motionKind === "arrival" && effectKind === "none"}
	>
		<svg viewBox="0 0 48 48" role="img" aria-label={label}>
			<title>{label}</title>
			{#if hull === "vanguard"}
				<path d="M24 3 43 39 24 32 5 39Z" fill="var(--livery)" stroke="#e9eefb" stroke-width="1.4" />
				<path d="m24 9 7 22-7-4-7 4Z" fill="#0a101d" opacity=".72" />
				<path d="M24 3v29" stroke="#fff" stroke-opacity=".65" stroke-width="1" />
			{:else if hull === "cassini"}
				<path d="M10 29h28l-4 10H14Z" fill="var(--livery)" stroke="#e9eefb" stroke-width="1.3" />
				<path d="M12 25c2-13 22-13 24 0-7 5-17 5-24 0Z" fill="#111b2f" stroke="var(--livery)" stroke-width="2" />
				<path d="M24 25V12m-7 0h14M24 12l7-7" fill="none" stroke="#e9eefb" stroke-width="1.5" />
				<circle cx="31" cy="5" r="2" fill="var(--livery)" />
			{:else if hull === "helios"}
				<path d="M18 8h12l4 30H14Z" fill="var(--livery)" stroke="#e9eefb" stroke-width="1.3" />
				<rect x="4" y="13" width="9" height="25" rx="4" fill="#111b2f" stroke="var(--livery)" stroke-width="2" />
				<rect x="35" y="13" width="9" height="25" rx="4" fill="#111b2f" stroke="var(--livery)" stroke-width="2" />
				<path d="M24 12v20M18 38h12" stroke="#fff" stroke-opacity=".65" stroke-width="1.2" />
			{:else}
				<path d="m24 3 17 10v20L24 45 7 33V13Z" fill="var(--livery)" stroke="#e9eefb" stroke-width="1.4" />
				<path d="m24 10 10 6v14l-10 7-10-7V16Z" fill="#0a101d" opacity=".7" />
				<path d="M7 17 2 25l5 8m34-16 5 8-5 8" fill="none" stroke="var(--livery)" stroke-width="3" />
			{/if}
			<path d="M20 42h8" stroke="var(--signal-ion)" stroke-width="2" stroke-linecap="round" />
		</svg>
	</div>
</div>

<style>
	.ship-token {
		width: 25px;
		height: 25px;
		transform-style: preserve-3d;
		filter: drop-shadow(0 3px 3px rgb(0 0 0 / 65%));
	}
	.ship-token-motion {
		width: 100%;
		height: 100%;
		transform-style: preserve-3d;
	}
	.ship-token svg {
		display: block;
		width: 100%;
		height: 100%;
		overflow: visible;
	}
	.ship-token.compact { width: 21px; height: 21px; }
	.ship-token.is-flying,
	.ship-token.is-arriving { z-index: 5; }
	.ship-token.is-trapped {
		animation: trapped-hover 2.4s ease-in-out infinite;
		z-index: 4;
	}
	.ship-token-motion.is-flying {
		animation: ship-hop var(--motion-duration, 160ms) cubic-bezier(0.2, 0.75, 0.25, 1) both;
	}
	.ship-token-motion.is-arriving {
		animation: arrival-settle var(--motion-duration, 180ms) ease-out both;
	}
	.ship-token.is-warping {
		animation: warp-streak var(--motion-warp, 750ms) cubic-bezier(0.4, 0, 0.7, 1) both;
		z-index: 6;
	}
	.ship-token.is-captured {
		animation: capture-spiral var(--motion-capture, 700ms) ease-in both;
		z-index: 6;
	}
	@keyframes warp-streak {
		0% { transform: translate3d(var(--hop-x), var(--hop-y), 4px) rotate(-8deg) scale(0.82); opacity: 0.35; }
		21.333% { transform: translate3d(0, 0, 12px) rotate(0) scale(1); opacity: 1; }
		30% { transform: translate3d(0, 0, 12px) rotate(0) scale(0.35); opacity: 0.4; }
		82% { transform: translate3d(calc(var(--warp-x) / 2), calc(var(--warp-y) / 2), 55px) rotate(80deg) scale(0.2); opacity: 1; }
		100% { transform: translate3d(var(--warp-x), var(--warp-y), 0) rotate(360deg) scale(1); opacity: 1; }
	}
	@keyframes capture-spiral {
		0% { transform: translate3d(var(--hop-x), var(--hop-y), 4px) rotate(-8deg) scale(0.82); opacity: 0.35; }
		22.857% { transform: translate3d(0, 0, 25px) rotate(0) scale(1); opacity: 1; }
		100% { transform: translate3d(0, 0, -4px) rotate(540deg) scale(0.82); opacity: 0.78; }
	}
	@keyframes trapped-hover {
		0%, 100% { transform: translate3d(0, 0, -4px) rotate(8deg) scale(0.82); opacity: 0.78; }
		50% { transform: translate3d(0, -2px, 2px) rotate(-8deg) scale(0.86); opacity: 0.9; }
	}
	@keyframes arrival-settle {
		0% { transform: translate3d(0, 0, 8px) scale(1.15); }
		100% { transform: translate3d(0, 0, 0) scale(1); }
	}
	@keyframes ship-hop {
		0% {
			transform: translate3d(var(--hop-x), var(--hop-y), 4px) rotate(-8deg) scale(0.82);
			opacity: 0.35;
		}
		45% {
			transform: translate3d(calc(var(--hop-x) / 2), calc(var(--hop-y) / 2), 34px) rotate(9deg) scale(1.18);
			opacity: 1;
		}
		100% { transform: translate3d(0, 0, 0) rotate(0) scale(1); }
	}
</style>
