<script lang="ts">
	import type { Space } from '$lib/engine/types';
	import { baySlot, type TileRect } from './geometry';
	import type { TileFx } from './fx';
	import TileEmblem from './TileEmblem.svelte';

	let {
		space,
		rect,
		fx = null,
	}: {
		space: Space;
		rect: TileRect;
		fx?: TileFx | null;
	} = $props();

	const sectorColor = $derived.by(() => {
		switch (space.kind) {
			case 'property':
				return `var(--sector-${space.sector})`;
			case 'galaxy':
				return 'var(--space-galaxy)';
			case 'card':
				return space.deck === 'anomaly' ? 'var(--space-anomaly)' : 'var(--space-subspace)';
			case 'corner':
				return space.corner === 'earth'
					? 'var(--corner-earth)'
					: space.corner === 'black-hole'
						? 'var(--corner-blackhole)'
						: 'var(--corner-wormhole)';
		}
	});

	const readout = $derived.by(() => {
		switch (space.kind) {
			case 'property':
				return `${String(space.price)} CR`;
			case 'galaxy':
				return `GATE ${String(space.price)}`;
			case 'card':
				return space.deck === 'anomaly' ? 'ANOMALY DECK' : 'CARD DRAW';
			case 'corner':
				return space.note;
		}
	});

	const indexLabel = $derived(String(space.index).padStart(2, '0'));
	const showPrice = $derived(rect.w >= 58 && rect.h >= 58);
	const compact = $derived(rect.w < 58 || rect.h < 58);
	const nameSize = $derived(Math.max(7, Math.min(12, rect.w * 0.14)));
	const microSize = $derived(Math.max(7, Math.min(10, rect.w * 0.11)));
	const slots = $derived([0, 1, 2, 3].map((s) => baySlot(rect, s)));

	/** Corner tiles get compact diegetic labels that survive small tiles. */
	const cornerLabel = $derived.by(() => {
		if (space.kind !== 'corner') return null;
		switch (space.corner) {
			case 'earth':
				return 'GO · +200 CR';
			case 'wormhole-alpha':
				return 'WARP → 21';
			case 'wormhole-beta':
				return 'WARP → 07';
			case 'black-hole':
				return 'EVENT HORIZON';
		}
	});

	/** Single-word callsigns for corner tiles too small for full copy. */
	const cornerCallsign = $derived.by(() => {
		if (space.kind !== 'corner') return null;
		switch (space.corner) {
			case 'earth':
				return 'EARTH';
			case 'wormhole-alpha':
				return 'ALPHA';
			case 'wormhole-beta':
				return 'BETA';
			case 'black-hole':
				return 'HORIZON';
		}
	});

	/** Display name never overflows the tile: callsigns + short card labels
     *  on narrow tiles, full engine copy everywhere else. */
	const displayName = $derived.by(() => {
		if (compact) {
			const callsign = cornerCallsign;
			if (callsign) return callsign;
			if (space.kind === 'card' && space.deck === 'transmission') return 'Subspace TX';
		}
		return space.name;
	});

	/** Corner readouts only on roomy tiles (desktop corners). */
	const showCornerLabel = $derived(rect.w >= 92 && rect.h >= 92);
</script>

<div
	class="tile"
	class:tile--wide={rect.wide}
	class:tile--tall={rect.tall}
	class:tile--corner={space.kind === 'corner'}
	style:left="{rect.x}px"
	style:top="{rect.y}px"
	style:width="{rect.w}px"
	style:height="{rect.h}px"
	style:--sector={sectorColor}
	data-space={space.index}
	data-space-kind={space.kind}
>
	<!-- Sector header ribbon: orbital index + emblem -->
	<div class="ribbon">
		<span class="ribbon-index font-mono">{indexLabel}</span>
		<TileEmblem {space} />
	</div>

	<!-- Sector name + readout -->
	<div class="body">
		<span class="name" style:font-size="{nameSize}px">{displayName}</span>
		{#if space.kind === 'corner'}
			{#if cornerLabel && showCornerLabel}
				<span class="readout font-mono" style:font-size="{microSize}px">{cornerLabel}</span>
			{/if}
		{:else if showPrice}
			<span class="readout font-mono" style:font-size="{microSize}px">{readout}</span>
		{/if}
	</div>

	<!-- 2×2 ship docking bay reticles -->
	<div class="bay" aria-hidden="true">
		{#each slots as slot (slot)}
			<span class="dock-mark" style:left="{slot.cx - rect.x - slot.size / 2}px" style:top="{slot.cy - rect.y - slot.size / 2}px" style:width="{slot.size}px" style:height="{slot.size}px"></span>
		{/each}
	</div>

	<!-- Choreography FX overlay -->
	{#if fx}
		<div class="fx fx--{fx.kind}" data-fx={fx.kind} data-fx-seq={fx.seq}>
			{#if fx.kind === 'grant'}
				<span class="grant-badge font-mono">+200 CR</span>
			{/if}
			{#if fx.kind === 'capture'}
				<span class="accretion"></span>
			{/if}
			{#if fx.kind === 'portal'}
				<span class="portal-ring"></span>
			{/if}
		</div>
	{/if}
</div>

<style>
	.tile {
		position: absolute;
		display: flex;
		flex-direction: column;
		background:
			linear-gradient(180deg, rgb(233 238 251 / 0.05), transparent 26%),
			var(--surface-elevated);
		border: 1px solid var(--border);
		border-radius: 6px;
		overflow: hidden;
		box-shadow:
			inset 0 1px 0 rgb(233 238 251 / 0.08),
			0 4px 10px rgb(0 0 0 / 0.45);
	}

	.tile--corner {
		background:
			linear-gradient(180deg, rgb(233 238 251 / 0.06), transparent 30%),
			color-mix(in srgb, var(--sector) 9%, var(--surface-elevated));
		border-color: color-mix(in srgb, var(--sector) 45%, var(--border));
	}

	.tile--wide {
		flex-direction: row;
		flex-wrap: wrap;
		align-content: flex-start;
	}

	.tile--wide .ribbon {
		width: 100%;
	}

	.tile--wide .body {
		flex: 1;
		flex-direction: column;
		align-items: flex-start;
		padding-right: 4px;
	}

	.ribbon {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 2px;
		padding: 2px 4px 1px;
		background:
			linear-gradient(180deg, color-mix(in srgb, var(--sector) 85%, #ffffff), var(--sector));
		color: #060a13;
		min-height: 14px;
	}

	.ribbon-index {
		font-size: 8px;
		font-weight: 700;
		letter-spacing: 0.08em;
		line-height: 1.2;
	}

	.body {
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: flex-start;
		gap: 1px;
		padding: 2px 3px;
		min-height: 0;
		text-align: center;
	}

	.name {
		font-family: var(--font-display);
		font-weight: 600;
		letter-spacing: 0.02em;
		line-height: 1;
		color: var(--foreground);
		display: -webkit-box;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		-webkit-box-orient: vertical;
		overflow: hidden;
		max-width: 100%;
	}

	.readout {
		color: var(--muted-foreground);
		letter-spacing: 0.06em;
		line-height: 1.15;
		display: -webkit-box;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		-webkit-box-orient: vertical;
		overflow: hidden;
		max-width: 100%;
	}

	.bay {
		position: absolute;
		inset: 0;
		pointer-events: none;
	}

	.dock-mark {
		position: absolute;
		border: 1px dashed color-mix(in srgb, var(--foreground) 18%, transparent);
		border-radius: 999px;
	}

	/* ── Choreography FX ─────────────────────────────────────────── */
	.fx {
		position: absolute;
		inset: 0;
		pointer-events: none;
		display: grid;
		place-items: center;
	}

	.fx--portal .portal-ring,
	.fx--shock::before,
	.fx--grant::before,
	.fx--lock::before,
	.fx--hop::before {
		content: '';
		position: absolute;
		inset: 8%;
		border-radius: 8px;
		border: 2px solid var(--signal-violet);
		animation: fx-ring 650ms ease-out forwards;
	}

	.fx--shock::before {
		border-color: var(--signal-ion);
		animation-duration: 500ms;
	}

	.fx--grant::before {
		border-color: var(--corner-earth);
		animation-duration: 700ms;
	}

	.fx--lock::before {
		border-color: var(--corner-blackhole);
		animation-duration: 800ms;
	}

	.fx--hop::before {
		border-color: var(--signal-ion);
		opacity: 0.55;
		animation-duration: 320ms;
	}

	.portal-ring {
		position: absolute;
		inset: 10%;
		border-radius: 999px;
		border: 2px dashed var(--signal-violet);
		box-shadow: 0 0 14px color-mix(in srgb, var(--signal-violet) 60%, transparent);
		animation:
			fx-spin 900ms linear infinite,
			fx-ring 650ms ease-out forwards;
	}

	.accretion {
		position: absolute;
		inset: 4%;
		border-radius: 999px;
		border: 3px solid transparent;
		background:
			linear-gradient(var(--surface-elevated), var(--surface-elevated)) padding-box,
			conic-gradient(from 0deg, var(--corner-blackhole), var(--signal-amber), var(--corner-blackhole)) border-box;
		animation: fx-spin 1100ms linear infinite;
		filter: drop-shadow(0 0 8px color-mix(in srgb, var(--corner-blackhole) 55%, transparent));
	}

	.grant-badge {
		position: absolute;
		top: -4px;
		left: 50%;
		transform: translateX(-50%);
		font-size: 9px;
		font-weight: 700;
		letter-spacing: 0.08em;
		color: var(--signal-mint);
		text-shadow: 0 0 8px color-mix(in srgb, var(--signal-mint) 65%, transparent);
		animation: fx-float-up 700ms ease-out forwards;
		white-space: nowrap;
	}

	@keyframes fx-ring {
		0% {
			transform: scale(0.6);
			opacity: 0;
		}
		25% {
			opacity: 1;
		}
		100% {
			transform: scale(1.35);
			opacity: 0;
		}
	}

	@keyframes fx-spin {
		to {
			transform: rotate(360deg);
		}
	}

	@keyframes fx-float-up {
		0% {
			opacity: 0;
			transform: translate(-50%, 6px);
		}
		20% {
			opacity: 1;
		}
		100% {
			opacity: 0;
			transform: translate(-50%, -14px);
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.fx--portal .portal-ring,
		.accretion {
			animation: none;
		}
	}
</style>