<script lang="ts">
	import type { Player, SpaceIndex } from "$lib/engine/types";

	let {
		player,
		position,
		active = false,
		hopping = false,
		warping = false,
		capturing = false,
		captured = false,
		track = true,
	}: {
		player: Player;
		position: SpaceIndex;
		active?: boolean;
		hopping?: boolean;
		warping?: boolean;
		capturing?: boolean;
		captured?: boolean;
		track?: boolean;
	} = $props();
</script>

<div
	class="fleet-token"
	role="img"
	class:is-active={active}
	class:is-hopping={hopping}
	class:is-warping={warping}
	class:is-capturing={capturing}
	class:is-captured={captured}
	data-player-id={track ? player.id : undefined}
	data-position={track ? position : undefined}
	data-hull={track ? player.hull : undefined}
	data-active={track ? active : undefined}
	aria-label={`${player.name} ${player.hull} at sector ${position}`}
	style:color={player.color}
>
	<svg viewBox="0 0 48 48" fill="none" aria-hidden="true">
		<path class="token-thruster" d="M24 39v7" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
		{#if player.hull === "vanguard"}
			<path d="M24 4 40 39 24 32 8 39Z" fill="currentColor" fill-opacity=".2" stroke="currentColor" stroke-width="2" stroke-linejoin="round" />
			<path d="m24 10 5 17-5-3-5 3Z" fill="currentColor" />
			<path d="M12 34 24 29l12 5" stroke="currentColor" stroke-width="1.5" />
		{:else if player.hull === "cassini"}
			<ellipse cx="24" cy="15" rx="12" ry="6" stroke="currentColor" stroke-width="2" />
			<path d="M24 15v22M17 37h14M12 23h24" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
			<rect x="20" y="20" width="8" height="15" rx="3" fill="currentColor" fill-opacity=".25" stroke="currentColor" stroke-width="1.5" />
			<path d="M8 12 15 18M40 12l-7 6" stroke="currentColor" stroke-width="1.5" />
			<circle cx="24" cy="15" r="2.5" fill="currentColor" />
		{:else if player.hull === "helios"}
			<path d="M15 8h6v29h-6zM27 8h6v29h-6z" fill="currentColor" fill-opacity=".22" stroke="currentColor" stroke-width="2" />
			<path d="M21 13h6v22h-6z" fill="currentColor" fill-opacity=".35" stroke="currentColor" stroke-width="1.5" />
			<path d="m18 37 6 5 6-5M12 14h12M24 14h12" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" />
			<circle cx="24" cy="20" r="2" fill="currentColor" />
		{:else}
			<path d="m24 4 16 10v20L24 44 8 34V14Z" fill="currentColor" fill-opacity=".2" stroke="currentColor" stroke-width="2" stroke-linejoin="round" />
			<path d="m24 10 9 7v13l-9 7-9-7V17Z" stroke="currentColor" stroke-width="1.5" />
			<path d="M15 18h18M15 30h18M24 10v24" stroke="currentColor" stroke-width="1.2" opacity=".8" />
			<circle cx="24" cy="24" r="3" fill="currentColor" />
		{/if}
	</svg>
</div>
