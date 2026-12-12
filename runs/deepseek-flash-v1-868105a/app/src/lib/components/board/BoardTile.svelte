<script lang="ts">
	import { Aperture, Globe, Orbit, Radio, Sparkles, Waypoints } from '@lucide/svelte';
	import { getGroupLabel } from '$lib/engine/board';
	import { STARBASE_TIER } from '$lib/engine/economy';
	import type { Player, PropertyOwnership, Space } from '$lib/engine/types';
	import TokenGrid from './TokenGrid.svelte';
	import { BLACK_HOLE_COLOR, PLAYER_HEX, spaceColor } from './theme';

	let {
		space,
		players,
		activePlayerId,
		owner = null,
		ownership = undefined,
		inspected = false,
		blackHoleActive = false,
		style,
		onInspect
	}: {
		space: Space;
		players: Player[];
		activePlayerId: number;
		owner?: Player | null;
		ownership?: PropertyOwnership;
		inspected?: boolean;
		blackHoleActive?: boolean;
		style?: string;
		onInspect: (index: number) => void;
	} = $props();

	let accent = $derived(spaceColor(space.kind === 'property' ? space.group : null, space.kind));
	let isActive = $derived(players.some((player) => player.id === activePlayerId));
	let cornerTone = $derived(space.kind === 'corner' && space.corner === 'black-hole');
	let ownerTone = $derived(owner ? PLAYER_HEX[owner.color] : null);
	let upgradeLevel = $derived(ownership?.upgrades ?? 0);
	let upgradeCount = $derived(
		upgradeLevel >= STARBASE_TIER ? STARBASE_TIER : Math.max(upgradeLevel, 0)
	);
	let upgradeLabel = $derived(
		upgradeLevel >= STARBASE_TIER
			? 'Starbase'
			: upgradeLevel > 0
				? `${upgradeLevel} Outpost${upgradeLevel === 1 ? '' : 's'}`
				: 'No upgrades'
	);
</script>

<button
	type="button"
	class={[
		'tile',
		{
			'tile-corner': space.kind === 'corner',
			'tile-galaxy': space.kind === 'galaxy',
			'tile-card': space.kind === 'card',
			'tile-black-hole': cornerTone,
			'tile-black-hole-active': cornerTone && blackHoleActive,
			'tile-owned': Boolean(owner),
			'tile-mortgaged': Boolean(ownership?.mortgaged),
			'tile-active': isActive,
			'tile-inspected': inspected
		}
	]}
	style:--accent={cornerTone ? BLACK_HOLE_COLOR : accent}
	style:--owner={ownerTone ?? 'transparent'}
	data-space-index={space.index}
	data-space-kind={space.kind}
	data-space-name={space.name}
	data-active={isActive ? 'true' : undefined}
	data-owner-id={owner?.id ?? ''}
	data-upgrades={upgradeLevel}
	data-mortgaged={ownership?.mortgaged ? 'true' : undefined}
	data-black-hole-active={cornerTone && blackHoleActive ? 'true' : undefined}
	data-testid={`tile-${space.index}`}
	aria-expanded={inspected}
	aria-label={`Inspect ${space.name}${owner ? `, owned by ${owner.name}` : ''}`}
	{style}
	title={`${space.index}. ${space.name} — ${space.description}${
		owner ? ` Owned by ${owner.name}. ${upgradeLabel}.` : ''
	}`}
	onclick={() => onInspect(space.index)}
>
	<div class="tile-top">
		<span class="tile-index">{String(space.index).padStart(2, '0')}</span>
		{#if space.kind === 'property'}
			<span class="tile-group">{getGroupLabel(space.group)}</span>
		{:else if space.kind === 'galaxy'}
			<span class="tile-group">Galaxy</span>
		{:else if space.kind === 'card'}
			<span class="tile-group">{space.deck === 'cosmic-anomaly' ? 'Anomaly' : 'Transmission'}</span>
		{:else if space.corner === 'earth'}
			<span class="tile-group">GO</span>
		{:else if space.corner === 'black-hole'}
			<span class="tile-group">Jail</span>
		{:else}
			<span class="tile-group">Warp</span>
		{/if}
	</div>

	<div class="tile-main">
		{#if space.kind === 'corner'}
			{#if space.corner === 'earth'}
				<Globe class="tile-icon" size={18} strokeWidth={1.5} aria-hidden="true" />
			{:else if space.corner === 'black-hole'}
				<Aperture class="tile-icon tile-icon-alert" size={18} strokeWidth={1.5} aria-hidden="true" />
			{:else}
				<Waypoints class="tile-icon" size={18} strokeWidth={1.5} aria-hidden="true" />
			{/if}
		{:else if space.kind === 'galaxy'}
			<Orbit class="tile-icon" size={16} strokeWidth={1.5} aria-hidden="true" />
		{:else if space.kind === 'card'}
			{#if space.deck === 'cosmic-anomaly'}
				<Sparkles class="tile-icon" size={16} strokeWidth={1.5} aria-hidden="true" />
			{:else}
				<Radio class="tile-icon" size={16} strokeWidth={1.5} aria-hidden="true" />
			{/if}
		{/if}
		<span class="tile-name">{space.shortName ?? space.name}</span>
		{#if ownership && space.kind === 'property' && upgradeCount > 0}
			<span
				class="upgrade-track"
				data-testid={`upgrades-${space.index}`}
				data-level={upgradeLevel}
				aria-label={`${space.name}: ${upgradeLabel}`}
			>
				{#each [1, 2, 3, 4] as level (level)}
					<span
						class={[
							'upgrade-pip',
							{
								'is-filled': level <= upgradeCount,
								'is-starbase': level === STARBASE_TIER
							}
						]}
					></span>
				{/each}
			</span>
		{/if}
	</div>

	<div class="tile-foot">
		{#if space.kind === 'property'}
			<span class="tile-price">{space.price} CR</span>
		{:else if space.kind === 'galaxy'}
			<span class="tile-price">{space.price} CR</span>
		{:else if space.kind === 'card'}
			<span class="tile-mechanic">DRAW</span>
		{:else if space.corner === 'earth'}
			<span class="tile-mechanic tile-mechanic-strong">+200 CR</span>
		{:else if space.corner === 'black-hole'}
			<span class="tile-mechanic">EVENT HORIZON</span>
		{:else}
			<span class="tile-mechanic">WARP 14</span>
		{/if}

		{#if ownership?.mortgaged}
			<span class="mortgage-tag" data-testid={`mortgaged-badge-${space.index}`}>MTG</span>
		{/if}

		{#if owner}
			<span
				class="owner-chip"
				style:--owner={PLAYER_HEX[owner.color]}
				data-testid={`owner-${space.index}`}
				data-owner-id={owner.id}
				title={`Owned by ${owner.name}`}
			>
				<span class="owner-dot" aria-hidden="true"></span>
				P{owner.id + 1}
			</span>
		{/if}
	</div>

	<TokenGrid {players} {activePlayerId} />
</button>

<style>
	.tile {
		position: relative;
		display: flex;
		min-width: 0;
		min-height: 0;
		appearance: none;
		text-align: left;
		font: inherit;
		color: inherit;
		cursor: pointer;
		flex-direction: column;
		justify-content: space-between;
		overflow: hidden;
		border: 1px solid color-mix(in srgb, var(--accent) 42%, var(--border));
		border-radius: 0.35rem;
		padding: clamp(2px, 0.36vw, 6px);
		background:
			linear-gradient(155deg, color-mix(in srgb, var(--accent) 17%, #0b1326), #0b1326 72%),
			var(--card);
		box-shadow: inset 0 1px 0 rgb(255 255 255 / 0.045);
		transition:
			border-color 160ms ease,
			box-shadow 160ms ease,
			transform 160ms ease;
	}

	.tile:hover {
		border-color: color-mix(in srgb, var(--accent) 72%, #ffffff 8%);
		box-shadow:
			inset 0 1px 0 rgb(255 255 255 / 0.07),
			0 0 16px -7px var(--accent);
		transform: translateY(-1px);
	}

	.tile:focus-visible {
		outline: 2px solid color-mix(in srgb, var(--accent) 82%, #ffffff);
		outline-offset: 1px;
		z-index: 4;
	}

	.tile-inspected {
		border-color: color-mix(in srgb, var(--accent) 90%, #ffffff 10%);
		box-shadow:
			inset 0 0 0 1px color-mix(in srgb, var(--accent) 75%, transparent),
			0 0 20px -5px var(--accent);
	}

	@media (prefers-reduced-motion: reduce) {
		.tile {
			transition: none;
		}

		.tile:hover {
			transform: none;
		}
	}

	.tile-owned {
		border-color: color-mix(in srgb, var(--owner) 58%, var(--border));
		background:
			linear-gradient(
				155deg,
				color-mix(in srgb, var(--owner) 16%, color-mix(in srgb, var(--accent) 12%, #0b1326)),
				#0b1326 74%
			),
			var(--card);
		box-shadow:
			inset 0 0 0 1px color-mix(in srgb, var(--owner) 24%, transparent),
			inset 0 1px 0 rgb(255 255 255 / 0.05);
	}

	.tile-mortgaged .tile-main,
	.tile-mortgaged .tile-price {
		opacity: 0.5;
	}

	.tile-mortgaged::before {
		position: absolute;
		inset: 0;
		z-index: 1;
		background: repeating-linear-gradient(
			-45deg,
			transparent 0 5px,
			rgb(2 6 23 / 0.22) 5px 10px
		);
		content: '';
		pointer-events: none;
	}

	.tile-active {
		border-color: var(--accent);
		box-shadow:
			inset 0 0 0 1px color-mix(in srgb, var(--accent) 65%, transparent),
			0 0 18px -6px var(--accent);
	}

	.tile-corner {
		background:
			linear-gradient(150deg, color-mix(in srgb, var(--accent) 22%, #0b1326), #070d1d 78%),
			var(--card);
	}

	.tile-black-hole {
		background:
			radial-gradient(circle at 50% 62%, rgb(249 115 22 / 0.28), transparent 42%),
			radial-gradient(circle at 50% 50%, #05070f 0 18%, #0b1326 66%);
	}

	.tile-black-hole-active::after {
		position: absolute;
		z-index: 1;
		inset: 12%;
		border-radius: 50%;
		background: conic-gradient(
			from 0deg,
			transparent 0deg,
			rgb(249 115 22 / 0.42) 80deg,
			rgb(253 186 116 / 0.16) 150deg,
			transparent 230deg
		);
		content: '';
		filter: blur(2px);
		pointer-events: none;
		animation: event-horizon-spin 6s linear infinite;
	}

	@keyframes event-horizon-spin {
		to {
			transform: rotate(360deg);
		}
	}

	.tile-galaxy {
		border-style: dashed;
	}

	.tile-owned.tile-galaxy {
		border-style: solid;
	}

	.tile-card {
		border-color: color-mix(in srgb, var(--accent) 55%, var(--border));
	}

	.tile-top,
	.tile-foot {
		position: relative;
		z-index: 2;
		display: flex;
		min-width: 0;
		align-items: center;
		justify-content: space-between;
		gap: 2px;
	}

	.tile-foot {
		justify-content: flex-start;
		gap: clamp(2px, 0.35vw, 4px);
	}

	.tile-index {
		color: color-mix(in srgb, var(--accent) 72%, #ffffff);
		font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
		font-size: clamp(0.38rem, 0.52vw, 0.62rem);
		line-height: 1;
		letter-spacing: 0.04em;
		opacity: 0.9;
	}

	.tile-group,
	.tile-mechanic {
		overflow: hidden;
		color: color-mix(in srgb, var(--accent) 52%, var(--muted-foreground));
		font-size: clamp(0.3rem, 0.42vw, 0.52rem);
		font-weight: 700;
		line-height: 1;
		letter-spacing: 0.08em;
		text-overflow: ellipsis;
		text-transform: uppercase;
		white-space: nowrap;
	}

	.tile-main {
		position: relative;
		z-index: 2;
		display: flex;
		min-height: 0;
		flex: 1;
		flex-direction: column;
		justify-content: center;
		gap: clamp(1px, 0.2vw, 3px);
		padding-right: clamp(4px, 0.7vw, 14px);
	}

	:global(.tile-icon) {
		flex: none;
		color: var(--accent);
		filter: drop-shadow(0 1px 2px rgb(0 0 0 / 0.6));
	}

	:global(.tile-icon-alert) {
		color: #fb923c;
	}

	.tile-name {
		overflow: hidden;
		color: #f4f7ff;
		font-size: clamp(0.38rem, 0.7vw, 0.78rem);
		font-weight: 650;
		hyphens: auto;
		line-height: 1.02;
		letter-spacing: -0.015em;
		overflow-wrap: break-word;
		text-wrap: balance;
	}

	.upgrade-track {
		display: flex;
		gap: clamp(1px, 0.14vw, 2px);
		align-items: center;
		margin-top: clamp(1px, 0.18vw, 2px);
	}

	.upgrade-pip {
		width: clamp(3px, 0.46vw, 6px);
		aspect-ratio: 1;
		border: 1px solid color-mix(in srgb, var(--accent) 38%, transparent);
		border-radius: 1px;
		background: rgb(2 6 23 / 0.55);
	}

	.upgrade-pip.is-filled {
		border-color: color-mix(in srgb, var(--accent) 82%, #ffffff);
		background: var(--accent);
		box-shadow: 0 0 4px color-mix(in srgb, var(--accent) 72%, transparent);
	}

	.upgrade-pip.is-starbase.is-filled {
		border-color: #fff7ed;
		border-radius: 0;
		background: #fde68a;
		box-shadow: 0 0 7px rgb(251 191 36 / 0.85);
		transform: rotate(45deg);
	}

	.tile-price {
		overflow: hidden;
		color: #c7d2e8;
		font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
		font-size: clamp(0.31rem, 0.46vw, 0.56rem);
		letter-spacing: 0.01em;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.tile-mechanic-strong {
		color: #fde68a;
	}

	.owner-chip {
		display: inline-flex;
		flex: none;
		align-items: center;
		gap: 2px;
		padding: 0 clamp(2px, 0.28vw, 4px);
		border: 1px solid color-mix(in srgb, var(--owner) 58%, transparent);
		border-radius: 999px;
		background: color-mix(in srgb, var(--owner) 16%, rgb(2 6 23 / 0.8));
		color: color-mix(in srgb, var(--owner) 72%, #ffffff);
		font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
		font-size: clamp(0.29rem, 0.4vw, 0.5rem);
		font-weight: 700;
		line-height: 1.35;
		letter-spacing: 0.02em;
	}

	.owner-dot {
		width: clamp(2px, 0.26vw, 4px);
		aspect-ratio: 1;
		border-radius: 999px;
		background: var(--owner);
	}

	.mortgage-tag {
		flex: none;
		color: #fca5a5;
		font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
		font-size: clamp(0.29rem, 0.4vw, 0.5rem);
		font-weight: 700;
		letter-spacing: 0.04em;
	}

	.tile-active .tile-name {
		color: #ffffff;
	}

	@container board (max-width: 700px) {
		.tile-group {
			display: none;
		}

		.tile-main {
			padding-right: 4px;
		}
	}

	@media (max-width: 720px) {
		.tile-group {
			display: none;
		}

		.tile-mechanic {
			font-size: 0.3rem;
			letter-spacing: 0.04em;
		}

		.tile-main {
			padding-right: 4px;
		}
	}
</style>
