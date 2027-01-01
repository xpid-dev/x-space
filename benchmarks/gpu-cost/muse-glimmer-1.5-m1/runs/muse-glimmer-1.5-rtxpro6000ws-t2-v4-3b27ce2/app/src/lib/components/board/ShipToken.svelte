<script lang="ts">
	interface Props {
		id: number;
		name: string;
		color: string;
		position: number;
		active: boolean;
		inBlackHole: boolean;
		/** Step hop: when set, the token lifts/banks for one tile. */
		hopping: boolean;
		/** Decorative mini icons in HUD lists omit the ship-<id> testid (board docks own it). */
		testId?: boolean;
	}
	let {
		id,
		name,
		color,
		position,
		active,
		inBlackHole,
		hopping,
		testId = true,
	}: Props = $props();
</script>

<span
	class:ship-token={true}
	class:hopping
	class="ship-token"
	data-testid={testId ? `ship-${id}` : undefined}
	data-position={position}
	data-active={active}
	data-black-hole={inBlackHole}
	style="--ship-color: {color};"
	aria-label="{name} at sector {position}"
	role="img"
>
	<svg viewBox="0 0 32 32" aria-hidden="true">
		{#if id === 0}
			<!-- Vanguard: delta-wing interceptor -->
			<path d="M16 3 L22 21 L27 26 L20 24 L16 29 L12 24 L5 26 L10 21 Z" fill={color} stroke="#e9eefb" stroke-width="1" />
			<path d="M16 9 L18.5 19 L16 22 L13.5 19 Z" fill="#03121a" opacity="0.55" />
		{:else if id === 1}
			<!-- Cassini: dish-array probe -->
			<circle cx="16" cy="16" r="7" fill="none" stroke={color} stroke-width="2.5" />
			<circle cx="16" cy="16" r="3" fill={color} />
			<path d="M16 9 L16 4 M9 22 L5 26 M23 22 L27 26" stroke={color} stroke-width="2" stroke-linecap="round" />
		{:else if id === 2}
			<!-- Helios: twin-nacelle clipper -->
			<path d="M16 4 L19 16 L16 28 L13 16 Z" fill={color} stroke="#e9eefb" stroke-width="1" />
			<rect x="6" y="12" width="4" height="9" rx="2" fill={color} />
			<rect x="22" y="12" width="4" height="9" rx="2" fill={color} />
		{:else}
			<!-- Aegis: armored hexagonal cruiser -->
			<path d="M16 3 L26 9 L26 23 L16 29 L6 23 L6 9 Z" fill={color} stroke="#e9eefb" stroke-width="1.4" />
			<path d="M16 9 L21 12 L21 20 L16 23 L11 20 L11 12 Z" fill="#03121a" opacity="0.55" />
			<circle cx="16" cy="16" r="2.2" fill="#e9eefb" />
		{/if}
	</svg>
	<span class="ship-tag font-mono">{id + 1}</span>
</span>

<style>
	.ship-token {
		position: relative;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 100%;
		height: 100%;
		transform-style: preserve-3d;
	}
	.ship-token svg {
		width: 88%;
		height: 88%;
		filter: drop-shadow(0 2px 3px rgba(0, 0, 0, 0.7));
	}
	.ship-token[data-active='true'] svg {
		filter: drop-shadow(0 0 6px var(--ship-color)) drop-shadow(0 2px 3px rgba(0, 0, 0, 0.7));
	}
	.ship-tag {
		position: absolute;
		right: 1px;
		bottom: 1px;
		font-size: 8px;
		line-height: 1;
		padding: 1px 2px;
		color: #03121a;
		background: var(--ship-color);
		border-radius: 2px;
	}
	.ship-token[data-black-hole='true'] {
		filter: saturate(0.7) brightness(0.85);
	}
	.ship-token.hopping {
		transform: translateZ(14px) rotateX(-12deg) rotateZ(-8deg) scale(1.12);
	}
	.ship-token.hopping::after {
		content: '';
		position: absolute;
		left: 20%;
		right: 20%;
		bottom: -4px;
		height: 4px;
		border-radius: 50%;
		background: var(--ship-color);
		opacity: 0.55;
		filter: blur(2px);
	}
	@media (prefers-reduced-motion: no-preference) {
		.ship-token {
			transition: transform 165ms ease-out;
		}
	}
</style>
