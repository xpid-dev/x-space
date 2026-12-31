<script lang="ts">
	import { SECTOR_TOKEN } from '../../engine/board';
	import type { Space } from '../../engine/types';
	import SpaceEmblem from './SpaceEmblem.svelte';

	interface Props {
		space: Space;
		/** Portal pulse while a wormhole streak is playing. */
		warping: boolean;
		/** Increments when an Earth grant fires (Earth tile only). */
		grantSeq: number;
		/** Accretion flare while the Black Hole capture flourish plays. */
		captureSeq: number;
	}

	let { space, warping, grantSeq, captureSeq }: Props = $props();

	function accent(): string {
		switch (space.kind) {
			case 'corner':
				if (space.corner === 'earth') return 'var(--corner-earth)';
				if (space.corner === 'blackhole') return 'var(--corner-blackhole)';
				return 'var(--corner-wormhole)';
			case 'galaxy':
				return 'var(--space-galaxy)';
			case 'card':
				return space.deck === 'anomaly' ? 'var(--space-anomaly)' : 'var(--space-subspace)';
			case 'property':
				return `var(${SECTOR_TOKEN[space.group]})`;
		}
	}

	function readout(): string {
		switch (space.kind) {
			case 'corner':
				switch (space.corner) {
					case 'earth':
						return '+200 CR';
					case 'wormhole-alpha':
						return 'WARP → 21';
					case 'wormhole-beta':
						return 'WARP → 07';
					case 'blackhole':
						return 'EVENT HORIZON';
				}
				break;
			case 'galaxy':
				return 'GALAXY GATE';
			case 'card':
				return space.deck === 'anomaly' ? 'ANOMALY DECK' : 'DRAW A CARD';
			case 'property':
				return `${space.price} CR`;
		}
		return '';
	}

	const isCorner = $derived(space.kind === 'corner');
	const indexLabel = $derived(String(space.index).padStart(2, '0'));
	const isWormhole = $derived(
		space.kind === 'corner' && (space.corner === 'wormhole-alpha' || space.corner === 'wormhole-beta')
	);
	const cornerKind = $derived(space.kind === 'corner' ? space.corner : null);
</script>

<div data-space={space.index} class="tile" class:corner={isCorner} class:warping style:--tile-accent={accent()}>
	<div class="ribbon">
		<span class="index">{indexLabel}</span>
		<span class="emblem"><SpaceEmblem {space} /></span>
	</div>
	<div class="body">
		<span class="name" style="--name-len: {space.name.length}">{space.name}</span>
		<span class="readout">{readout()}</span>
	</div>
	<div class="dock" aria-hidden="true">
		<span class="slot"></span><span class="slot"></span><span class="slot"></span><span class="slot"></span>
	</div>
	{#if cornerKind === 'earth' && grantSeq > 0}
		{#key grantSeq}
			<div class="grant-badge">+200 CR</div>
		{/key}
	{/if}
	{#if cornerKind === 'blackhole'}
		{#key captureSeq}
			<div class="accretion" class:flare={captureSeq > 0} aria-hidden="true"></div>
		{/key}
	{/if}
	{#if warping && isWormhole}
		<div class="portal" aria-hidden="true"></div>
	{/if}
</div>

<style>
	.tile {
		position: relative;
		display: flex;
		flex-direction: column;
		min-width: 0;
		min-height: 0;
		overflow: hidden;
		border: 1px solid var(--border);
		border-radius: calc(var(--radius) - 2px);
		background:
			linear-gradient(180deg, rgba(233, 238, 251, 0.05), transparent 26%),
			var(--card);
		box-shadow:
			inset 0 1px 0 rgba(233, 238, 251, 0.08),
			0 4px 10px rgba(0, 0, 0, 0.45);
	}

	.tile.corner {
		background:
			linear-gradient(180deg, rgba(233, 238, 251, 0.06), transparent 30%),
			var(--surface-elevated);
		border-color: var(--border-strong);
	}

	.ribbon {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 2px;
		height: 20%;
		flex: none;
		padding: 1px 4px;
		background:
			linear-gradient(90deg, color-mix(in srgb, var(--tile-accent) 82%, transparent), color-mix(in srgb, var(--tile-accent) 38%, transparent));
		border-bottom: 1px solid rgba(6, 10, 19, 0.55);
	}

	.index {
		font-family: var(--font-mono);
		font-size: clamp(8px, 1.5cqw, 11px);
		font-weight: 600;
		letter-spacing: 0.08em;
		color: #060a13;
		font-variant-numeric: tabular-nums;
	}

	.emblem {
		width: clamp(10px, 10cqw, 16px);
		height: clamp(10px, 10cqw, 16px);
		color: #060a13;
		opacity: 0.9;
		flex: none;
	}

	.body {
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 1px;
		height: 34%;
		flex: none;
		padding: 1px 2px 0;
		min-height: 0;
		text-align: center;
	}

	/* Fit-to-width single line: shrink the font just enough that the full name
	   fits one line at this tile's width (--name-len = character count). The
	   0.74 factor upper-bounds Chakra Petch 600 uppercase advance width incl.
	   0.06em letter-spacing (measured max across all 28 board names), so names
	   never wrap past the two-line clamp; the 7px floor keeps the longest
	   names legible when the tile is too narrow for even that. */
	.name {
		font-size: clamp(7px, calc((100cqw - 8px) / (var(--name-len) * 0.74)), 12px);
		font-weight: 600;
		letter-spacing: 0.06em;
		text-transform: uppercase;
		line-height: 1.15;
		color: var(--foreground);
		overflow: hidden;
		display: -webkit-box;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		-webkit-box-orient: vertical;
		overflow-wrap: anywhere;
		max-width: 100%;
	}

	.readout {
		font-family: var(--font-mono);
		font-size: clamp(7px, 6cqw, 10px);
		letter-spacing: 0.1em;
		color: var(--micro-foreground);
		font-variant-numeric: tabular-nums;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
		max-width: 100%;
	}

	/* Compact (phone) tile variant — mirrors COMPACT_TILE in geometry.ts and
	   the Board compact flag. Slimmer ribbon + dock give the name body the
	   height for full names at a legible fixed size; readouts wrap instead of
	   hiding so every tile keeps its price/telemetry. Breakpoint must match
	   COMPACT_VIEWPORT_PX. */
	@media (max-width: 540px) {
		.ribbon {
			height: 14%;
		}
		.body {
			height: 52%;
			padding: 0;
			gap: 1px;
		}
		.name {
			font-size: 8px;
			letter-spacing: 0.02em;
			line-height: 1.15;
			/* Dictionary hyphenation softens mid-word wraps on 45px tiles where
			   available (html lang="en"; dictionary-less headless builds fall
			   back to plain overflow-wrap: anywhere). */
			hyphens: auto;
			-webkit-line-clamp: 3;
			line-clamp: 3;
		}
		.readout {
			font-size: 7px;
			letter-spacing: 0.04em;
			white-space: normal;
			overflow: hidden;
			text-overflow: clip;
			display: -webkit-box;
			-webkit-line-clamp: 2;
			line-clamp: 2;
			-webkit-box-orient: vertical;
			overflow-wrap: anywhere;
		}
	}

	.dock {
		display: grid;
		grid-template-columns: 1fr 1fr;
		grid-template-rows: 1fr 1fr;
		gap: 6%;
		flex: 1;
		min-height: 0;
		padding: 4%;
	}

	.slot {
		border: 1px dashed rgba(154, 167, 192, 0.22);
		border-radius: 9999px;
	}

	.tile.corner .slot {
		border-color: rgba(154, 167, 192, 0.3);
	}

	.grant-badge {
		position: absolute;
		left: 50%;
		top: 40%;
		transform: translateX(-50%);
		font-family: var(--font-mono);
		font-size: clamp(8px, 1.6cqw, 12px);
		font-weight: 700;
		color: var(--signal-mint);
		text-shadow: 0 0 8px rgba(79, 227, 165, 0.6);
		pointer-events: none;
		animation: grant-float 1.4s ease-out forwards;
	}

	@keyframes grant-float {
		0% {
			opacity: 0;
			transform: translate(-50%, 10px);
		}
		18% {
			opacity: 1;
		}
		100% {
			opacity: 0;
			transform: translate(-50%, -26px);
		}
	}

	.accretion {
		position: absolute;
		inset: 8%;
		border-radius: 9999px;
		border: 2px solid transparent;
		pointer-events: none;
	}

	.accretion.flare {
		animation: accretion-flare 0.9s ease-out forwards;
	}

	@keyframes accretion-flare {
		0% {
			border-color: rgba(255, 92, 119, 0.9);
			box-shadow: 0 0 0 0 rgba(255, 184, 77, 0.5);
			transform: scale(1.15);
			opacity: 1;
		}
		100% {
			border-color: transparent;
			box-shadow: 0 0 14px 6px rgba(255, 92, 119, 0);
			transform: scale(0.9);
			opacity: 0;
		}
	}

	.portal {
		position: absolute;
		inset: 6%;
		border-radius: 9999px;
		border: 2px solid var(--signal-violet);
		box-shadow:
			0 0 12px rgba(143, 123, 255, 0.7),
			inset 0 0 10px rgba(75, 225, 255, 0.5);
		animation: portal-spin 0.7s linear infinite;
		pointer-events: none;
	}

	@keyframes portal-spin {
		from {
			transform: rotate(0deg) scale(1);
		}
		50% {
			transform: rotate(180deg) scale(1.06);
		}
		to {
			transform: rotate(360deg) scale(1);
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.grant-badge,
		.accretion.flare {
			animation-duration: 0.01s;
		}
		.portal {
			animation: none;
		}
	}
</style>
