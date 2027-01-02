<script lang="ts">
	import { MOTION } from '$lib/components/motion/choreography';
	import type { Player, SpaceIndex } from '$lib/engine/types';

	let {
		player,
		space,
		active = false,
		moving = false,
		hopKey = 0,
		context = 'board',
		enhanced = false,
		trapped = false,
		capturing = false,
		duration = 160,
		motionScale = 1,
	}: {
		player: Pick<Player, 'id' | 'name' | 'hull' | 'livery'>;
		space: SpaceIndex;
		active?: boolean;
		moving?: boolean;
		hopKey?: number;
		context?: 'board' | 'hud' | 'handoff' | 'setup';
		enhanced?: boolean;
		trapped?: boolean;
		capturing?: boolean;
		duration?: number;
		motionScale?: number;
	} = $props();
</script>

<div
	class="ship-token"
	class:active
	class:moving
	class:enhanced
	class:trapped
	class:capturing
	role="img"
	aria-label={`${player.name} at sector ${space}${trapped ? ' · Event Horizon orbit' : ''}`}
	data-player={player.id}
	data-space={space}
	data-context={context}
	data-enhanced={enhanced ? 'true' : 'false'}
	data-trapped={trapped ? 'true' : 'false'}
	data-capturing={capturing ? 'true' : 'false'}
	style={`--livery: ${player.livery};--hop-duration: ${duration}ms;--capture-duration: ${MOTION.capture * motionScale}ms;`}
>
	{#if enhanced}<span class="ion-wake" aria-hidden="true"></span>{/if}
	{#key hopKey}
		<svg viewBox="0 0 64 64" aria-hidden="true">
			{#if player.hull === 'vanguard'}
				<path d="M32 4 53 49 32 39 11 49Z" fill="var(--livery)" />
				<path d="M32 12 39 37 32 33 25 37Z" fill="#e9eefb" opacity=".72" />
				<path d="M17 46 32 39 47 46" fill="none" stroke="#e9eefb" stroke-width="2" />
				<path d="M27 42 32 59 37 42Z" fill="var(--livery)" opacity=".8" />
				<path class="engine-glow" d="M29 48 32 61 35 48" />
			{:else if player.hull === 'cassini'}
				<path d="M10 21Q32-1 54 21Q32 39 10 21Z" fill="var(--livery)" opacity=".9" />
				<path d="M15 21Q32 7 49 21Q32 31 15 21Z" fill="#0a101d" stroke="#e9eefb" stroke-width="1.5" />
				<path d="M32 25v27M20 54h24M32 8v11M17 14l9 8M47 14l-9 8" fill="none" stroke="var(--livery)" stroke-width="2.5" stroke-linecap="round" />
				<circle cx="32" cy="24" r="4" fill="#e9eefb" />
				<path class="engine-glow" d="M27 53h10l-5 8Z" />
			{:else if player.hull === 'helios'}
				<path d="M25 7h14l5 39-12 11-12-11Z" fill="var(--livery)" />
				<path d="M29 13h6l3 27-6 7-6-7Z" fill="#e9eefb" opacity=".65" />
				<rect x="9" y="19" width="9" height="29" rx="4" fill="var(--livery)" />
				<rect x="46" y="19" width="9" height="29" rx="4" fill="var(--livery)" />
				<path d="M13 23v19M51 23v19" stroke="#e9eefb" stroke-width="2" stroke-linecap="round" />
				<path class="engine-glow" d="M27 54h10l-5 8Z" />
			{:else}
				<path d="M32 4 53 17v27L32 59 11 44V17Z" fill="var(--livery)" />
				<path d="M32 12 45 21v17l-13 10-13-10V21Z" fill="#0a101d" stroke="#e9eefb" stroke-width="1.5" />
				<path d="M32 17v25M21 29h22" stroke="var(--livery)" stroke-width="3" stroke-linecap="round" />
				<path class="engine-glow" d="M26 51h12l-6 10Z" />
			{/if}
		</svg>
	{/key}
</div>

<style>
	.ship-token {
		position: relative;
		display: block;
		width: 100%;
		height: 100%;
		min-width: 0;
		min-height: 0;
		max-height: 100%;
		overflow: visible;
		transform-style: preserve-3d;
		filter: drop-shadow(0 2px 2px rgb(0 0 0 / 65%));
	}
	.ship-token svg {
		position: absolute;
		inset: 0;
		display: block;
		width: 100%;
		height: 100%;
		max-height: 100%;
		overflow: visible;
	}
	.ship-token.active {
		filter: drop-shadow(0 0 5px var(--livery)) drop-shadow(0 2px 2px rgb(0 0 0 / 65%));
	}
	.ship-token.moving svg {
		animation: ship-hop var(--hop-duration, 160ms) cubic-bezier(.2, .75, .25, 1);
		transform-origin: center;
	}
	.ion-wake {
		position: absolute;
		bottom: -9px;
		left: 50%;
		width: 9px;
		height: 23px;
		margin-left: -4px;
		border-radius: 50% 50% 40% 40%;
		background: linear-gradient(to top, transparent, var(--signal-ion), var(--livery));
		filter: drop-shadow(0 0 5px var(--signal-ion));
		opacity: 0;
		pointer-events: none;
	}
	.ship-token.enhanced.moving .ion-wake { animation: ion-wake var(--hop-duration, 160ms) ease-out; }
	.ship-token.enhanced.moving svg { filter: drop-shadow(0 0 5px var(--livery)); }
	.ship-token.enhanced.capturing svg { animation: capture-spiral var(--capture-duration) cubic-bezier(.4,0,.7,1) both; }
	.ship-token.enhanced.trapped:not(.capturing) svg { animation: orbital-hover 2.4s ease-in-out infinite; }
	.engine-glow {
		fill: var(--signal-ion);
		opacity: .75;
	}
	@keyframes ion-wake {
		0% { opacity: 0; transform: translateY(7px) scaleY(.4); }
		45% { opacity: .85; transform: translateY(-3px) scaleY(1.2); }
		100% { opacity: 0; transform: translateY(-12px) scaleY(.3); }
	}
	@keyframes capture-spiral {
		0% { opacity: .65; transform: translate(18px, -12px) rotate(0) scale(1.1); }
		100% { opacity: 1; transform: translate(0, 0) rotate(540deg) scale(.55); }
	}
	@keyframes orbital-hover {
		0%, 100% { transform: translateY(-2px) rotate(-4deg) translateZ(8px); }
		50% { transform: translateY(2px) rotate(4deg) translateZ(14px); }
	}
	@keyframes ship-hop {
		0% { transform: translateY(5px) translateZ(-8px) rotate(-8deg); }
		45% { transform: translateY(-7px) translateZ(18px) rotate(7deg); }
		100% { transform: translateY(0) translateZ(0) rotate(0); }
	}
	@media (prefers-reduced-motion: reduce) {
		.ship-token.moving svg, .ship-token .ion-wake { animation: none; }
	}
</style>
