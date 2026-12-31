<script lang="ts">
	import type { Accent, Player, Space } from '$lib/engine/types';
	import type { MotionState } from '$lib/stores/game.svelte';
	import ShipToken from './ShipToken.svelte';
	import SpaceIcon from './SpaceIcon.svelte';

	let {
		space,
		occupants,
		activePlayerId,
		column,
		row,
		earthPulse = false,
		motion = null,
	}: {
		space: Space;
		occupants: readonly Player[];
		activePlayerId: number;
		column: number;
		row: number;
		earthPulse?: boolean;
		motion?: MotionState | null;
	} = $props();

	const accentTokens: Record<Accent, string> = {
		'inner-rock': 'var(--sector-inner-rock)',
		'red-frontier': 'var(--sector-red-frontier)',
		'asteroid-belt': 'var(--sector-asteroid-belt)',
		'jovian-system': 'var(--sector-jovian-system)',
		'ringed-sector': 'var(--sector-ringed-sector)',
		'ice-giants': 'var(--sector-ice-giants)',
		'kuiper-edge': 'var(--sector-kuiper-edge)',
		'home-orbit': 'var(--sector-home-orbit)',
		earth: 'var(--corner-earth)',
		wormhole: 'var(--corner-wormhole)',
		'black-hole': 'var(--corner-blackhole)',
		galaxy: 'var(--space-galaxy)',
		anomaly: 'var(--space-anomaly)',
		subspace: 'var(--space-subspace)',
	};
	const slots = [0, 1, 2, 3] as const;
	const accent = $derived(accentTokens[space.accent]);
	const active = $derived(occupants.some((player) => player.id === activePlayerId));
	const indexLabel = $derived(String(space.index).padStart(2, '0'));
	const readout = $derived.by(() => {
		if (space.kind === 'property') return `${space.price} CR`;
		if (space.kind === 'galaxy') return `GATE · ${space.price} CR`;
		if (space.kind === 'card') return space.deck === 'anomaly' ? 'EVENT DECK' : 'SIGNAL DECK';
		if (space.corner === 'earth') return '+200 CR GRANT';
		if (space.corner === 'black-hole') return 'FUEL · 50 CR';
		return 'WARP · 14 SPACES';
	});
</script>

<article
	class="tile"
	class:active
	class:earth-flyby={earthPulse && space.index === 0}
	class:warp-fx={motion?.fx === 'warp' && (motion.phase === 'portal' || motion.phase === 'warp' || motion.phase === 'earth' || motion.phase === 'exit') && (motion.fxPosition === space.index || motion.flight?.from === space.index)}
	class:warp-exit={(motion?.phase === 'exit' || motion?.phase === 'earth' || motion?.phase === 'arrival') && motion.fx === 'warp' && motion.fxPosition === space.index && (motion.phase === 'arrival' || motion.flight?.to === space.index)}
	class:capture-fx={motion?.fx === 'capture' && (motion.phase === 'accretion' || motion.phase === 'capture' || motion.phase === 'arrival') && motion.fxPosition === space.index}
	style={`--grid-column: ${column}; --grid-row: ${row}; --space-accent: ${accent};`}
	data-testid={`tile-${space.index}`}
	data-space-index={space.index}
	aria-label={`Sector ${space.index}, ${space.name}`}
>
	<header class="tile-header">
		<span class="orbital-index">{indexLabel}</span>
		<SpaceIcon {space} />
	</header>
	<div class="tile-name">{space.name}</div>
	<div class="tile-readout">{readout}</div>
	{#if earthPulse && space.index === 0}
		<span class="earth-grant" aria-label="Earth mission grant">+200 CR</span>
	{/if}
	<div class="docking-bay" role="group" aria-label="2 by 2 ship docking bay">
		{#each slots as slot (slot)}
			{@const occupant = occupants[slot]}
			<div class="dock-slot">
				{#if occupant}
					<ShipToken
						player={occupant}
						position={space.index}
						active={occupant.id === activePlayerId}
						trapped={occupant.blackHole.status === 'trapped' && (motion?.playerId !== occupant.id || motion.captured)}
						hidden={motion?.playerId === occupant.id && motion.flight != null}
						motionPhase={motion?.playerId === occupant.id
							? motion.fx !== 'none'
								? motion.fx
								: motion.phase
							: undefined}
					/>
				{/if}
			</div>
		{/each}
	</div>
</article>

<style>
	.tile {
		position: relative;
		display: flex;
		grid-column: var(--grid-column);
		grid-row: var(--grid-row);
		flex-direction: column;
		min-width: 0;
		min-height: 0;
		padding: 3px 4px;
		overflow: hidden;
		background: linear-gradient(145deg, var(--surface-elevated), var(--card));
		border: 1px solid var(--border-strong);
		border-top: 3px solid var(--space-accent);
		box-shadow: inset 0 1px rgb(233 238 251 / 7%), 0 4px 10px rgb(0 0 0 / 35%);
		transform: translateZ(0);
		transition: transform 160ms ease, border-color 160ms ease;
	}

	.tile:hover {
		z-index: 2;
		transform: translateZ(8px);
		border-color: var(--space-accent);
	}

	.tile.active {
		border-color: var(--signal-ion);
		box-shadow: inset 0 1px rgb(233 238 251 / 9%), 0 0 0 1px rgb(75 225 255 / 18%);
	}

	.tile-header {
		display: flex;
		align-items: center;
		justify-content: space-between;
		min-height: 18px;
		gap: 2px;
	}

	.orbital-index {
		color: var(--space-accent);
		font-family: var(--font-mono);
		font-size: 9px;
		font-variant-numeric: tabular-nums;
		letter-spacing: 0.12em;
	}

	.tile-name {
		min-height: 22px;
		color: var(--foreground);
		font-size: 10px;
		font-weight: 600;
		line-height: 1.05;
		overflow-wrap: break-word;
	}

	.tile-readout {
		margin-top: 2px;
		color: var(--muted-foreground);
		font-family: var(--font-mono);
		font-size: 9px;
		font-variant-numeric: tabular-nums;
		line-height: 1.1;
		letter-spacing: 0.04em;
		white-space: normal;
	}

	.docking-bay {
		display: grid;
		perspective: 300px;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		grid-template-rows: repeat(2, 18px);
		gap: 1px;
		margin-top: auto;
		padding-top: 2px;
	}

	.dock-slot {
		display: grid;
		place-items: center;
		min-width: 0;
		min-height: 18px;
		border: 1px solid rgb(42 56 82 / 45%);
		background: rgb(6 10 19 / 35%);
	}

	.dock-slot :global(.ship-token) {
		width: 16px;
		height: 16px;
	}

	.earth-grant {
		position: absolute;
		z-index: 4;
		top: 22px;
		left: 50%;
		padding: 2px 4px;
		color: var(--primary-foreground);
		background: var(--signal-mint);
		font-family: var(--font-mono);
		font-size: 8px;
		font-weight: 700;
		white-space: nowrap;
		transform: translateX(-50%) rotateX(12deg);
		animation: grant-drift 650ms ease-out both;
		pointer-events: none;
	}

	.earth-flyby {
		animation: earth-pulse 650ms ease-out;
	}

	.warp-fx {
		animation: warp-portal 750ms ease-in-out;
	}

	.warp-exit {
		animation: warp-shockwave 180ms ease-out;
	}

	.capture-fx {
		animation: accretion-flare 750ms ease-in-out;
	}

	@keyframes earth-pulse {
		0% { box-shadow: inset 0 0 0 rgb(79 227 165 / 0%); }
		45% { box-shadow: inset 0 0 24px rgb(79 227 165 / 55%), 0 0 18px rgb(79 227 165 / 35%); }
		100% { box-shadow: inset 0 0 0 rgb(79 227 165 / 0%); }
	}

	@keyframes grant-drift {
		0% { opacity: 0; transform: translate(-50%, 8px) rotateX(12deg); }
		30% { opacity: 1; }
		100% { opacity: 0; transform: translate(-50%, -12px) rotateX(12deg); }
	}

	@keyframes accretion-flare {
		0%, 100% { border-color: var(--border-strong); }
		50% { border-color: var(--signal-crimson); box-shadow: 0 0 22px rgb(255 92 119 / 45%); }
	}

	@keyframes warp-portal {
		0%, 100% { border-color: var(--border-strong); }
		50% { border-color: var(--signal-violet); box-shadow: 0 0 24px rgb(143 123 255 / 55%); }
	}

	@keyframes warp-shockwave {
		0% { box-shadow: 0 0 0 rgb(75 225 255 / 0%); }
		45% { box-shadow: 0 0 26px rgb(75 225 255 / 65%); }
		100% { box-shadow: 0 0 0 rgb(75 225 255 / 0%); }
	}

	@media (max-width: 700px) {
		.tile {
			min-height: 210px;
			padding: 4px 3px;
			overflow: hidden;
		}

		.tile:hover {
			transform: none;
		}

		.tile-header {
			min-height: 20px;
			gap: 1px;
		}

		.tile-header :global(.space-icon) {
			width: 18px;
			height: 18px;
		}

		.orbital-index {
			font-size: 11px;
			letter-spacing: 0.04em;
		}

		.tile-name {
			align-self: center;
			max-height: 82px;
			min-height: 0;
			font-size: 11px;
			line-height: 1;
			writing-mode: vertical-rl;
			text-orientation: mixed;
			overflow-wrap: normal;
		}

		.tile-readout {
			align-self: center;
			max-height: 82px;
			margin-top: 4px;
			font-size: 11px;
			line-height: 1;
			letter-spacing: 0;
			white-space: normal;
			writing-mode: vertical-rl;
			text-orientation: mixed;
		}

		.docking-bay {
			grid-template-rows: repeat(2, 18px);
			gap: 1px;
			margin-top: 6px;
		}

		.dock-slot {
			min-height: 18px;
		}

		.dock-slot :global(.ship-token) {
			width: 16px;
			height: 16px;
		}

		.earth-grant {
			font-size: 11px;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.tile,
		.earth-flyby,
		.warp-fx,
		.warp-exit,
		.capture-fx,
		.earth-grant {
			animation: none !important;
			transition: none !important;
		}
	}
</style>
