<script lang="ts">
	import { cn } from '$lib/utils';
	import { SHIPS } from '$lib/engine/ships';
	import type { Occupant } from '$lib/engine/types';

	/**
	 * One crew's marker. The paint job and the hull silhouette are both read from
	 * `GameState`, so a marker on the board, the crew list and the setup screen
	 * always show the same ship — which is the whole point of a shared screen.
	 */
	let { marker, class: className }: { marker: Occupant; class?: string } = $props();
</script>

<span
	data-token={marker.playerId}
	data-token-kind={marker.kind}
	data-token-hull={marker.shipClass}
	data-slot={marker.slot}
	aria-hidden="true"
	class={cn('token', `token--${marker.hue}`, `token--${marker.kind}`, className)}
>
	<svg class="token__hull" viewBox="0 0 16 16" aria-hidden="true">
		<path d={SHIPS[marker.shipClass].silhouette} />
	</svg>
	<span class="token__label">{marker.label}</span>
</span>
