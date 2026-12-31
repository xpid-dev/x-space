<script lang="ts">
	import type { HullId, LiveryId } from '$lib/engine/types';

	interface Props {
		hull: HullId;
		livery: LiveryId;
		name: string;
		playerId?: string;
		position?: number;
		settled?: boolean;
		trapped?: boolean;
		capturing?: boolean;
		active?: boolean;
		size?: 'token' | 'seat';
	}

	let {
		hull,
		livery,
		name,
		playerId = undefined,
		position = 0,
		settled = true,
		trapped = false,
		capturing = false,
		active = false,
		size = 'token',
	}: Props = $props();
</script>

<div
	class={`ship-token livery-${livery} ${size === 'seat' ? 'ship-token-seat' : ''} ${trapped ? 'is-trapped' : ''} ${capturing ? 'is-capturing' : ''} ${active ? 'is-active' : ''}`}
	data-player-id={playerId}
	data-position={position}
	data-settled={settled ? 'true' : 'false'}
	data-trapped={trapped ? 'true' : 'false'}
	data-capturing={capturing ? 'true' : 'false'}
	role="img"
	aria-label={name}
>
	<svg viewBox="0 0 48 48" aria-hidden="true">
		{#if hull === 'vanguard'}
			<path class="hull-shadow" d="M24 3 43 41 24 33 5 41Z" />
			<path class="hull-main" d="M24 4 39 37 24 30 9 37Z" />
			<path class="hull-detail" d="m24 10 7 20-7-4-7 4Z" />
			<path class="hull-glass" d="m24 13 3 8h-6Z" />
		{:else if hull === 'cassini'}
			<path class="hull-shadow" d="M13 12h22v25H13z" />
			<path class="hull-main" d="M15 14h18v21H15z" />
			<path class="hull-detail" d="M11 9h26v5H11zM20 35h8v7h-8z" />
			<circle class="hull-glass" cx="24" cy="23" r="6" />
			<path class="hull-line" d="M24 4v8M7 17l8 3M41 17l-8 3" />
		{:else if hull === 'helios'}
			<path class="hull-shadow" d="M8 10h10v29H8zM30 10h10v29H30zM19 7h10v34H19z" />
			<path class="hull-main" d="M10 12h6v25h-6zM32 12h6v25h-6zM21 9h6v30h-6z" />
			<path class="hull-detail" d="M7 35h12v5H7zM29 35h12v5H29z" />
			<path class="hull-glass" d="m24 13 3 7-3 7-3-7Z" />
		{:else}
			<path class="hull-shadow" d="m24 3 18 10v21L24 45 6 34V13Z" />
			<path class="hull-main" d="m24 6 15 9v18l-15 9-15-9V15Z" />
			<path class="hull-detail" d="m24 11 9 6v12l-9 6-9-6V17Z" />
			<path class="hull-glass" d="m24 15 5 4v7l-5 4-5-4v-7Z" />
		{/if}
		<path class="engine-glow" d="M20 43h3v3h-3zM25 43h3v3h-3z" />
	</svg>
</div>

<style>
	.ship-token {
		position: relative;
		display: block;
		width: 100%;
		height: 100%;
		min-width: 0;
		min-height: 0;
		color: var(--signal-ion);
		filter: drop-shadow(0 3px 3px rgb(0 0 0 / 65%));
		transform-style: preserve-3d;
	}
	.ship-token.livery-ion { color: var(--signal-ion); }
	.ship-token.livery-amber { color: var(--signal-amber); }
	.ship-token.livery-violet { color: var(--signal-violet); }
	.ship-token.livery-mint { color: var(--signal-mint); }
	.ship-token svg { display: block; width: 100%; height: 100%; overflow: visible; }
	.hull-shadow { fill: rgb(0 0 0 / 65%); transform: translate(1px, 2px); }
	.hull-main { fill: currentColor; stroke: rgb(233 238 251 / 65%); stroke-width: 1; }
	.hull-detail { fill: var(--card); stroke: currentColor; stroke-width: 1; }
	.hull-glass { fill: var(--foreground); opacity: 0.85; }
	.hull-line { fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; }
	.engine-glow { fill: var(--signal-ion); opacity: 0.9; }
	.ship-token.is-active { filter: drop-shadow(0 0 5px currentColor) drop-shadow(0 3px 3px rgb(0 0 0 / 65%)); }
	.ship-token.is-trapped[data-settled='true'] { animation: trapped-hover 2.4s ease-in-out infinite; }
	.ship-token.is-capturing { animation: capture-spiral 700ms cubic-bezier(0.4, 0, 0.2, 1) both; }
	.ship-token-seat { width: 76px; height: 76px; margin: 0 auto; }
	@keyframes trapped-hover {
		0%, 100% { transform: rotateX(58deg) rotateZ(-18deg) scale(0.78) translateZ(5px); }
		50% { transform: rotateX(52deg) rotateZ(-10deg) scale(0.82) translateZ(9px); }
	}
	@keyframes capture-spiral {
		0% { transform: rotateX(0) rotateZ(0) scale(1); }
		45% { transform: rotateX(28deg) rotateZ(220deg) scale(0.72); }
		100% { transform: rotateX(58deg) rotateZ(540deg) scale(0.78); }
	}
	@media (prefers-reduced-motion: reduce) {
		.ship-token.is-trapped[data-settled='true'], .ship-token.is-capturing { animation: none; transform: rotateX(58deg) rotateZ(-18deg) scale(0.78); }
	}
</style>
