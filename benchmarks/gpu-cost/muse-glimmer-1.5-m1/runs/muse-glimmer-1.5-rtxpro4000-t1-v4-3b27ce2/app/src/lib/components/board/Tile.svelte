<script lang="ts">
	import type { Player, Space } from '$lib/engine/types';
	import { SECTOR_COLORS, cellForIndex } from './geometry';
	import ShipToken from './ShipToken.svelte';
	import SpaceEmblem from './SpaceEmblem.svelte';

	let { space, occupants, activePlayerId, hoppingPlayerId }: {
		space: Space;
		occupants: Player[];
		activePlayerId: number;
		hoppingPlayerId?: number;
	} = $props();

	const cell = $derived(cellForIndex(space.index));
	const ribbon = $derived(
		space.kind === 'property'
			? SECTOR_COLORS[space.group]
			: space.kind === 'galaxy'
				? 'var(--space-galaxy)'
				: space.kind === 'card'
					? space.deck === 'anomaly'
						? 'var(--space-anomaly)'
						: 'var(--space-subspace)'
					: space.corner === 'earth'
						? 'var(--corner-earth)'
						: space.corner === 'black-hole'
							? 'var(--corner-blackhole)'
							: 'var(--corner-wormhole)',
	);
	// Every space has a <= 7-char short form so abbreviated tiles never
	// fall back to a full name that truncates in a narrow cell.
	const SHORT_NAMES: Record<string, string> = {
		Earth: 'EARTH',
		Mercury: 'MERCURY',
		Venus: 'VENUS',
		Andromeda: 'ANDRO',
		'Cosmic Anomaly': 'ANOM',
		Mars: 'MARS',
		Phobos: 'PHOBOS',
		'Wormhole Alpha': 'WORM A',
		Ceres: 'CERES',
		Vesta: 'VESTA',
		Whirlpool: 'WHIRL',
		'Subspace Transmission': 'SUBSP',
		Jupiter: 'JUPITER',
		Europa: 'EUROPA',
		'Black Hole': 'B-HOLE',
		Saturn: 'SATURN',
		Titan: 'TITAN',
		Sombrero: 'SOMBR',
		Uranus: 'URANUS',
		Neptune: 'NEPTUNE',
		'Wormhole Beta': 'WORM B',
		Pluto: 'PLUTO',
		Eris: 'ERIS',
		Triangulum: 'TRIANG',
		'Orbital Gateway': 'ORBIT',
		'The Moon': 'MOON',
	};
	const shortName = $derived(SHORT_NAMES[space.name] ?? space.name.toUpperCase());
	const price = $derived(space.kind === 'property' ? space.basePrice : space.kind === 'galaxy' ? space.price : undefined);
	const readout = $derived(
		price !== undefined
			? `${price} CR`
			: space.kind === 'card'
				? space.deck === 'anomaly'
					? 'ANOMALY'
					: 'SUBSPACE'
				: space.kind === 'corner' && space.corner === 'earth'
					? '+200 CR'
					: space.kind === 'corner' && space.corner === 'black-hole'
						? 'TRAPPED'
						: 'WARP +14',
	);
	// <= 5-char forms so the readout never ellipsizes in a narrow cell.
	const shortReadout = $derived(
		readout.startsWith('+')
			? '+200'
			: readout === 'ANOMALY'
				? 'ANOM'
				: readout === 'SUBSPACE'
					? 'SUBSP'
					: readout === 'TRAPPED'
						? 'TRAP'
						: readout === 'WARP +14'
							? 'WARP'
							: readout,
	);
	const pad = $derived(String(space.index).padStart(2, '0'));
</script>

<div
	class="tile"
	class:active={occupants.some((p) => p.id === activePlayerId)}
	data-tile={space.index}
	data-pos={space.index}
	style="grid-column: {cell.col}; grid-row: {cell.row}; --ribbon: {ribbon}"
	aria-label="Space {pad} {space.name}"
>
	<div class="ribbon"><span class="idx">{pad}</span><SpaceEmblem {space} /></div>
	<p class="name"><span class="name-full">{space.name}</span><span class="name-short">{shortName}</span></p>
	<p class="readout"><span class="readout-full">{readout}</span><span class="readout-short">{shortReadout}</span></p>
	<div class="dock" aria-hidden={occupants.length === 0}>
		{#each occupants as p (p.id)}
			<ShipToken hull={p.hull} color={p.color} name={p.name} active={p.id === activePlayerId} hopping={p.id === hoppingPlayerId} />
		{/each}
	</div>
</div>

<style>
	.tile {
		position: relative;
		display: flex;
		flex-direction: column;
		min-width: 0;
		min-height: 0;
		overflow: hidden;
		background: linear-gradient(180deg, var(--surface-elevated), #0b1220);
		border: 1px solid var(--border);
		border-top: 3px solid var(--ribbon);
		padding: 0.25rem 0.3rem;
		box-shadow: inset 0 1px 0 rgba(233, 238, 251, 0.08), 0 4px 10px rgba(0, 0, 0, 0.45);
	}
	.tile.active { border-color: var(--signal-ion); box-shadow: inset 0 1px 0 rgba(233,238,251,.08), 0 0 0 1px var(--signal-ion), 0 0 14px rgba(75,225,255,.35); }
	.ribbon { display: flex; align-items: center; gap: 0.3rem; color: var(--ribbon); min-height: 1.3rem; }
	.idx { font-family: var(--font-mono); font-size: 0.62rem; letter-spacing: 0.12em; color: var(--micro-foreground); font-variant-numeric: tabular-nums; }
	.name { font-family: var(--font-display); font-weight: 600; font-size: clamp(0.55rem, 1.1vw + 0.4rem, 0.85rem); line-height: 1.1; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
	.name-short { display: none; }
	.readout { font-family: var(--font-mono); font-size: clamp(0.55rem, 1vw + 0.35rem, 0.72rem); color: var(--muted-foreground); font-variant-numeric: tabular-nums; }
	.readout-short { display: none; }
	.dock { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); grid-template-rows: repeat(2, minmax(0, 1fr)); gap: 2px; flex: 1; min-height: 0; margin-top: 0.2rem; }
	/* Abbreviated names/readouts below desktop widths: full text truncates in ~90px cells. */
	@media (max-width: 1023px) {
		.name-full, .readout-full { display: none; }
		.name-short, .readout-short { display: inline; }
	}
	@media (max-width: 767px) {
		/* Compact stack so ribbon + name + readout + dock fit a ~72px row:
		   fixed rows ~41px, the flex dock keeps the remaining ~30px. */
		.tile { padding: 0.15rem 0.2rem; border-top-width: 2px; }
		.ribbon { min-height: 1.05rem; gap: 0.2rem; }
		.idx { font-size: 0.55rem; letter-spacing: 0.04em; }
		.name { font-size: 0.46rem; letter-spacing: 0; line-height: 1.15; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
		.readout { font-size: 0.46rem; letter-spacing: 0; line-height: 1.15; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
		.ribbon :global(.emblem) { display: none; }
		.dock { min-height: 0; }
	}
</style>
