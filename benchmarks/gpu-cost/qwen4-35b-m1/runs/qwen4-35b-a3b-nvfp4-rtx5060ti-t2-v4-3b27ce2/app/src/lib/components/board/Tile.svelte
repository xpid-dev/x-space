<script lang="ts">
	import type { Player, Space } from '$lib/engine/types';
	import { EARTH_GRANT } from '$lib/engine/board';
	import { choreography } from '$lib/stores/choreography.svelte';
	import { LIVERY_VARS, sectorColorVar } from './palette';
	import Emblem from './Emblem.svelte';
	import ShipToken from './ShipToken.svelte';

	export interface DockedShip {
		player: Player;
		slot: number;
		active: boolean;
		hopping: boolean;
	}

	let {
		space,
		ships = [],
		compact = false,
		style = '',
	}: {
		space: Space;
		ships?: readonly DockedShip[];
		compact?: boolean;
		style?: string;
	} = $props();

	const color = $derived(sectorColorVar(space));
	const indexLabel = $derived(String(space.index).padStart(2, '0'));
	const grant = $derived(
		space.index === 0 && choreography.grantFlash !== null ? choreography.grantFlash : null,
	);
	const capture = $derived(
		space.index === 14 && choreography.captureFlash !== null ? choreography.captureFlash : null,
	);
	const portal = $derived(choreography.warp);
	const readout = $derived(
		space.price > 0 ? `${space.price.toLocaleString('en-US')} CR` : space.kind.toUpperCase(),
	);
	const ariaLabel = $derived(
		`Sector ${indexLabel} · ${space.name}${space.price > 0 ? ` · ${space.price} CR` : ''}`,
	);
</script>

<div
	class="tile"
	class:tile-compact={compact}
	class:tile-active={ships.some((ship) => ship.active)}
	class:tile-grant={grant !== null}
	class:tile-capture={capture !== null}
	class:tile-portal-in={portal !== null && portal.from === space.index}
	class:tile-portal-out={portal !== null && portal.to === space.index}
	data-space-index={space.index}
	data-space-kind={space.kind}
	aria-label={ariaLabel}
	style={style}
	style:--sector={color}
>
	<div class="tile-ribbon">
		<span class="tile-index">{indexLabel}</span>
		<Emblem emblem={space.emblem} class="tile-emblem" />
	</div>
	<div class="tile-body">
		<span class="tile-name">{space.name}</span>
		<span class="tile-readout">{readout}</span>
	</div>
	<div class="dock-grid" aria-hidden="true">
		{#each [0, 1, 2, 3] as slot (slot)}
			{@const ship = ships.find((candidate) => candidate.slot === slot)}
			<div class="dock-slot">
				{#if ship}
					<div
						class="dock-ship"
						class:hopping={ship.hopping}
						class:active={ship.active}
						class:trapped={ship.player.inBlackHole}
						data-token-player={ship.player.id}
						data-space-index={space.index}
						data-trapped={ship.player.inBlackHole ? "true" : "false"}
						style:--livery={LIVERY_VARS[ship.player.hull]}
					>
						<ShipToken hull={ship.player.hull} class="ship-svg" />
					</div>
				{/if}
			</div>
		{/each}
	</div>
	{#if grant !== null}
		{#key grant.nonce}
			<div class="grant-badge">+{EARTH_GRANT} CR</div>
		{/key}
	{/if}
</div>