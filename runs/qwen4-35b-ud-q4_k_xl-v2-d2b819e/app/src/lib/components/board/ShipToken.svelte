<script lang="ts">
	import type { Player } from '$lib/engine/types';
	import { graphics } from '$lib/stores/graphics.svelte';
	import { SHIP_COLORS } from '$lib/ship-colors';
	import { SHIP_ICONS } from '$lib/ship-icons';
	import { game } from '$lib/stores/game.svelte';

	let {
		player,
		registerEl,
	}: {
		player: Player;
		registerEl: (el: HTMLElement | null) => void;
	} = $props();

	const ship = $derived(SHIP_COLORS[player.shipColor]);
	const silhouette = $derived(SHIP_ICONS[player.shipIcon]);
	const Glyph = $derived(silhouette.Icon);
	const isActive = $derived(
		game.state !== null && game.state.players[game.state.currentPlayerIndex]?.id === player.id,
	);
	/** Enhanced Visuals add a pulsing halo ring to free-flying ships. */
	const enhanced = $derived(graphics.effective === 'enhanced');

	/** Mount/unmount hook: keeps Board's token registry current. */
	function tokenAction(node: HTMLElement) {
		registerEl(node);
		return { destroy: () => registerEl(null) };
	}
</script>

<div
	use:tokenAction
	class="token"
	class:token--active={isActive}
	class:token--captured={player.inBlackHole}
	class:token--enhanced={enhanced && !player.inBlackHole}
	data-player={player.id}
	style="--ship: {ship.css}; --ship-glow: {ship.glow};"
	title={player.name}
	aria-label="{player.name}'s ship ({silhouette.label})"
>
	<Glyph size={9} aria-hidden="true" />
</div>

<style>
	.token {
		position: relative;
		display: grid;
		place-items: center;
		width: 15px;
		height: 15px;
		border-radius: 999px;
		color: var(--ship);
		background:
			radial-gradient(circle at 35% 28%, color-mix(in srgb, var(--ship) 42%, transparent), transparent 62%),
			oklch(0.15 0.02 260);
		border: 1.5px solid var(--ship);
		box-shadow:
			0 0 9px -1px var(--ship-glow),
			inset 0 0 4px rgb(0 0 0 / 0.65);
		will-change: transform;
	}

	.token--captured {
		border-style: dashed;
		filter: grayscale(0.55) brightness(0.82);
	}

	/* Enhanced Visuals: hotter engine glow + a breathing halo ring
	   (the ring animation itself lives in app.css behind reduced-motion). */
	.token--enhanced {
		box-shadow:
			0 0 15px -1px var(--ship-glow),
			0 0 5px -1px var(--ship),
			inset 0 0 4px rgb(0 0 0 / 0.65);
	}

	.token--enhanced::after {
		content: '';
		position: absolute;
		inset: -3.5px;
		border-radius: 999px;
		border: 1px solid color-mix(in srgb, var(--ship) 60%, transparent);
		opacity: 0;
		pointer-events: none;
	}
</style>