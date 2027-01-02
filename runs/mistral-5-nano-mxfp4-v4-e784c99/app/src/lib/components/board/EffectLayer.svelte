<script lang="ts">
	import type { ActiveEffect } from '$lib/components/motion/choreography';
	import { effectDuration, MOTION } from '$lib/components/motion/choreography';
	import { coordinateStyle, desktopCenter, mobileCenter } from './geometry';

	let { effects, motionScale = 1 }: { effects: ActiveEffect[]; motionScale?: number } = $props();

	function warpStyle(effect: ActiveEffect): string {
		if (effect.kind !== 'warp') return '';
		const duration = effectDuration('warp', motionScale, effect.durationMs);
		return `--warp-duration: ${duration}ms;--warp-streak-duration: ${duration}ms;`;
	}
</script>

<div
	class="effect-layer"
	aria-hidden="true"
	style={`--warp-duration: ${MOTION.warp * motionScale}ms;--exit-duration: ${MOTION.warpExit * motionScale}ms;--capture-duration: ${MOTION.capture * motionScale}ms;--earth-duration: ${MOTION.earth * motionScale}ms;`}
>
	{#each effects as effect (effect.key)}
		{#if effect.kind === 'warp'}
			<div class="warp-set" style={`${coordinateStyle(effect.from)};${warpStyle(effect)}`} data-effect-kind="warp" data-player={effect.playerId}>
				<span class="warp-portal"></span>
				<svg class="warp-vector desktop-vector" viewBox="0 0 100 100" preserveAspectRatio="none">
					<defs><linearGradient id={`warp-gradient-${effect.key}`}><stop stop-color="var(--signal-violet)" /><stop offset="1" stop-color="var(--signal-ion)" /></linearGradient></defs>
					<line pathLength="100" x1={desktopCenter(effect.from).x} y1={desktopCenter(effect.from).y} x2={desktopCenter(effect.to).x} y2={desktopCenter(effect.to).y} stroke={`url(#warp-gradient-${effect.key})`} />
				</svg>
				<svg class="warp-vector mobile-vector" viewBox="0 0 100 100" preserveAspectRatio="none">
					<line pathLength="100" x1={mobileCenter(effect.from).x} y1={mobileCenter(effect.from).y} x2={mobileCenter(effect.to).x} y2={mobileCenter(effect.to).y} stroke="var(--signal-ion)" />
				</svg>
			</div>
		{:else if effect.kind === 'warp-exit'}
			<span class="warp-shockwave" style={`${coordinateStyle(effect.to)};--exit-duration: ${effectDuration('warp-exit', motionScale, effect.durationMs)}ms;`} data-effect-kind="warp-exit" data-player={effect.playerId}></span>
		{:else if effect.kind === 'capture'}
			<div class="capture-set" style={coordinateStyle(14)} data-effect-kind="capture" data-player={effect.playerId}>
				<span class="accretion-disk"></span>
			</div>
		{:else if effect.kind === 'earth'}
			<div class="earth-set" style={coordinateStyle(0)} data-effect-kind="earth" data-player={effect.playerId}>
				<span class="earth-ring"></span>
				<strong class="earth-badge">+{effect.amount} CR</strong>
			</div>
		{/if}
	{/each}
</div>

<style>
	.effect-layer { position: absolute; inset: 9px; z-index: 5; overflow: hidden; pointer-events: none; transform-style: preserve-3d; perspective: 900px; }
	.warp-set { position: absolute; inset: 0; transform-style: preserve-3d; }
	.warp-portal, .warp-shockwave { position: absolute; left: var(--effect-x); top: var(--effect-y); width: 68px; height: 68px; margin: -34px; border: 2px solid var(--signal-violet); border-radius: 50%; box-shadow: 0 0 18px var(--signal-violet), inset 0 0 18px var(--signal-ion); }
	.warp-portal { animation: portal-spin var(--warp-duration) cubic-bezier(.2,.75,.25,1) both; }
	.warp-shockwave { border-color: var(--signal-ion); animation: shockwave var(--exit-duration) ease-out both; }
	.warp-vector { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; }
	.warp-vector line { fill: none; stroke-width: 3; stroke-linecap: round; stroke-dasharray: 18 82; stroke-dashoffset: 100; vector-effect: non-scaling-stroke; filter: drop-shadow(0 0 5px var(--signal-ion)); animation: warp-streak var(--warp-streak-duration, var(--warp-duration)) ease-in-out both; }
	.mobile-vector { display: none; }
	.capture-set, .earth-set { position: absolute; left: var(--effect-x); top: var(--effect-y); width: 96px; height: 96px; margin: -48px; transform-style: preserve-3d; }
	.accretion-disk { position: absolute; inset: 8px; border: 3px solid var(--signal-crimson); border-top-color: var(--signal-amber); border-radius: 50%; box-shadow: 0 0 20px var(--signal-crimson), inset 0 0 15px var(--signal-amber); animation: accretion var(--capture-duration) ease-in-out both; }
	.earth-ring { position: absolute; inset: 4px; border: 2px solid var(--signal-mint); border-radius: 50%; box-shadow: 0 0 20px var(--signal-mint); animation: earth-orbit var(--earth-duration) ease-out both; }
	.earth-badge { position: absolute; top: -12px; left: 50%; padding: 5px 8px; border: 1px solid var(--signal-mint); border-radius: 3px; background: rgb(6 10 19 / 90%); color: var(--signal-mint); font-family: var(--font-mono); font-size: 13px; font-variant-numeric: tabular-nums; white-space: nowrap; box-shadow: 0 0 16px rgb(79 227 165 / 25%); animation: earth-badge-rise var(--earth-duration) ease-out both; }
	@keyframes portal-spin { 0% { opacity: 0; transform: rotateY(75deg) rotateZ(0) scale(.55); } 35% { opacity: 1; transform: rotateY(0) rotateZ(160deg) scale(1.08); } 100% { opacity: 0; transform: rotateY(-65deg) rotateZ(420deg) scale(1.3); } }
	@keyframes warp-streak { 0% { stroke-dashoffset: 100; opacity: 0; } 25% { opacity: 1; } 75% { opacity: 1; } 100% { stroke-dashoffset: -100; opacity: 0; } }
	@keyframes shockwave { 0% { opacity: 0; transform: scale(.45) rotateY(45deg); } 35% { opacity: 1; } 100% { opacity: 0; transform: scale(1.65) rotateY(-35deg); } }
	@keyframes accretion { 0% { opacity: 0; transform: rotateX(68deg) rotateZ(0) scale(1.35); } 35% { opacity: 1; transform: rotateX(58deg) rotateZ(190deg) scale(.9); } 100% { opacity: 0; transform: rotateX(35deg) rotateZ(480deg) scale(.35); } }
	@keyframes earth-orbit { 0% { opacity: 0; transform: rotateX(65deg) scale(.55); } 35% { opacity: 1; } 100% { opacity: 0; transform: rotateX(20deg) scale(1.5); } }
	@keyframes earth-badge-rise { 0% { opacity: 0; transform: translate(-50%, 12px) rotateX(35deg) scale(.8); } 25% { opacity: 1; } 100% { opacity: 0; transform: translate(-50%, -48px) rotateX(0) scale(1.05); } }
	@media (max-width: 639px) {
		.effect-layer { inset: 0; }
		.warp-portal, .warp-shockwave { left: var(--mobile-effect-x); top: var(--mobile-effect-y); width: 42px; height: 42px; margin: -21px; }
		.capture-set, .earth-set { left: var(--mobile-effect-x); top: var(--mobile-effect-y); width: 64px; height: 64px; margin: -32px; }
		.desktop-vector { display: none; }
		.mobile-vector { display: block; }
		.earth-badge { font-size: 11px; }
	}
	@media (prefers-reduced-motion: reduce) { .effect-layer * { animation: none !important; } }
</style>
