<script lang="ts">
	import { Eclipse, Globe, Orbit, Rocket, Sparkles, Zap, Antenna, TowerControl } from '@lucide/svelte';
	import { Popover, PopoverTrigger, PopoverContent } from '$lib/components/ui/popover';
	import InspectorSheet from '$lib/components/board/InspectorSheet.svelte';
	import type { Space } from '$lib/engine/types';
	import { computeRent, purchasePrice } from '$lib/engine/economy';
	import { MAX_OUTPOSTS } from '$lib/engine/economy';
	import { game } from '$lib/stores/game-store.svelte';
	import { playerColor } from '$lib/utils';
	import { cn } from '$lib/utils';

	interface Props {
		space: Space;
		/** True when this tile owns the (single) open inspector. */
		inspectorOpen: boolean;
		/** Let the board know the inspector's open state changed. */
		onInspectorOpenChange: (open: boolean) => void;
	}

	let { space, inspectorOpen, onInspectorOpenChange }: Props = $props();

	const side = $derived(space.side);
	const isCorner = $derived(
		(space.row === 0 && space.col === 0) ||
			(space.row === 0 && space.col === 7) ||
			(space.row === 7 && space.col === 0) ||
			(space.row === 7 && space.col === 7)
	);

	const Icon = $derived(
		space.kind === 'go'
			? Globe
			: space.kind === 'wormhole'
				? Orbit
				: space.kind === 'blackhole'
					? Eclipse
					: space.kind === 'galaxy'
						? Sparkles
						: space.kind === 'card'
							? Zap
							: Rocket
	);

	// ── Ownership ────────────────────────────────────────────────────────────
	const ownership = $derived(
		game.state && (space.kind === 'property' || space.kind === 'galaxy')
			? game.state.properties[space.id]
			: null,
	);
	const ownerId = $derived(ownership?.ownerId ?? null);
	const ownerColor = $derived(ownerId !== null ? playerColor(ownerId, game.state?.players[ownerId]?.color) : null);
	const ownerName = $derived(ownerId !== null ? (game.state?.players[ownerId]?.name ?? null) : null);
	const rent = $derived(
		ownerId !== null && game.state
			? computeRent(game.state, space, ownerId)
			: null,
	);

	const outposts = $derived(ownership?.outposts ?? 0);
	const hasStarbase = $derived(ownership?.starbase ?? false);
	const outpostCount = $derived(Math.min(outposts, MAX_OUTPOSTS));

	const hint = $derived.by(() => {
		if (space.kind === 'go') return `+${space.grant} Cr`;
		if (space.kind === 'property') {
			if (ownerId !== null) {
				if (rent !== null && rent > 0) return `Rent ${rent} Cr`;
				return 'Owned';
			}
			return `${space.price} Cr`;
		}
		if (space.kind === 'galaxy') {
			if (ownerId !== null) {
				if (rent !== null && rent > 0) return `Rent ${rent} Cr`;
				return 'Owned';
			}
			return `${purchasePrice(space)} Cr`;
		}
		if (space.kind === 'card') return space.deck === 'cosmic-anomaly' ? 'Anomaly' : 'Transmit';
		if (space.kind === 'wormhole') return 'Warp ×14';
		if (space.kind === 'blackhole') return 'Event Horizon';
		return '';
	});

	const hintClass = $derived(
		ownerId !== null
			? 'text-slate-200'
			: space.kind === 'go'
				? 'text-emerald-300'
				: space.kind === 'property'
					? 'text-slate-300/75'
					: 'text-cyan-200/85'
	);

	// Accent bars on the two outer edges for corners; single edge otherwise.
	const bars = $derived.by(() => {
		const result: Array<'top' | 'bottom' | 'left' | 'right'> = [];
		if (space.row === 7) result.push('bottom');
		if (space.row === 0) result.push('top');
		if (space.col === 0) result.push('left');
		if (space.col === 7) result.push('right');
		return result;
	});
</script>

<Popover
	open={inspectorOpen}
	onOpenChange={onInspectorOpenChange}
>
	<PopoverTrigger
		type="button"
		class={cn(
			'tile',
			side === 0 ? 'tile-bottom' : '',
			side === 2 ? 'tile-top' : '',
			side === 1 ? 'tile-left' : '',
			side === 3 ? 'tile-right' : '',
			isCorner ? 'tile-corner' : '',
			ownerId !== null ? 'tile-owned' : ''
		)}
		style="grid-row: {space.row + 1}; grid-column: {space.col + 1}; --tile-accent: {space.accent}; {ownerColor ? `--owner-color: ${ownerColor}` : ''}"
		data-side={space.side}
		data-testid="tile-{space.id}"
		data-owner={ownerId !== null ? String(ownerId) : undefined}
		aria-label="Inspect {space.name}"
		aria-haspopup="dialog"
	>
		{#each bars as bar (bar)}
			<span class="accent-bar accent-{bar}" aria-hidden="true"></span>
		{/each}
		{#if ownerId !== null}
			<span class="owner-chip" data-testid="owner-chip-{space.id}" style="background: {ownerColor};" aria-label="Owned by {ownerName}" title="Owned by {ownerName}">
				{ownerId + 1}
			</span>
		{/if}
		<span class="slot-dots" aria-hidden="true">
			<span></span><span></span><span></span><span></span>
		</span>
		<span class="content">
			{#if space.kind !== 'property'}
				<Icon class="tile-icon" aria-hidden="true" />
			{/if}
			<span class={cn('tile-name', isCorner ? 'corner-name' : '')}>{space.shortName}</span>
			<span class={cn('tile-hint', hintClass)}>{hint}</span>
			{#if (space.kind === 'property' && (outpostCount > 0 || hasStarbase))}
				<span class="upgrades" data-testid="upgrades-{space.id}" aria-hidden="true">
					{#if hasStarbase}
						<TowerControl class="upgrade-starbase" aria-hidden="true" />
					{:else}
						{#each Array.from({ length: outpostCount }) as _, i (i)}
							<Antenna class="upgrade-antenna" aria-hidden="true" />
						{/each}
					{/if}
				</span>
			{/if}
		</span>
	</PopoverTrigger>
	<PopoverContent class="inspector-popover" sideOffset={9} data-testid="inspector-popover">
		<InspectorSheet
			{space}
			gameState={game.state}
			onClose={() => onInspectorOpenChange(false)}
		/>
	</PopoverContent>
</Popover>

<style>
	.tile {
		position: relative;
		background:
			linear-gradient(180deg, rgba(148, 163, 184, 0.05), rgba(10, 13, 24, 0.55) 55%),
			#0a0e1c;
		min-width: 0;
		min-height: 0;
		overflow: hidden;
		border: 0;
		padding: 0;
		font: inherit;
		color: inherit;
		cursor: pointer;
		text-align: center;
		-webkit-tap-highlight-color: transparent;
	}
	.tile-owned {
		background:
			linear-gradient(180deg, color-mix(in srgb, var(--owner-color) 18%, transparent), rgba(10, 13, 24, 0.55) 60%),
			#0a0e1c;
		box-shadow:
			inset 0 0 0 1.5px color-mix(in srgb, var(--owner-color) 65%, transparent),
			inset 0 0 22px color-mix(in srgb, var(--owner-color) 9%, transparent);
	}
	.tile-bottom { display: flex; flex-direction: column; align-items: center; justify-content: flex-end; padding: 4px 2px 4px; }
	.tile-top { display: flex; flex-direction: column; align-items: center; justify-content: flex-start; padding: 4px 2px; }
	.tile-left { display: flex; flex-direction: row; align-items: center; justify-content: flex-start; padding: 3px 2px; }
	.tile-right { display: flex; flex-direction: row; align-items: center; justify-content: flex-end; padding: 3px 2px; }

	.accent-bar {
		position: absolute;
		background: var(--tile-accent);
		box-shadow: 0 0 9px color-mix(in srgb, var(--tile-accent) 65%, transparent);
		z-index: 3;
	}
	.accent-bottom { bottom: 0; left: 0; right: 0; height: 3px; }
	.accent-top { top: 0; left: 0; right: 0; height: 3px; }
	.accent-left { left: 0; top: 0; bottom: 0; width: 3px; }
	.accent-right { right: 0; top: 0; bottom: 0; width: 3px; }

	.owner-chip {
		position: absolute;
		top: 3px;
		right: 3px;
		z-index: 4;
		width: 13px;
		height: 13px;
		border-radius: 999px;
		display: grid;
		place-items: center;
		font-size: 8.5px;
		font-weight: 900;
		color: #0a0e1c;
		border: 1.5px solid rgba(255, 255, 255, 0.55);
		box-shadow: 0 0 7px color-mix(in srgb, var(--owner-color, #7dd3fc) 70%, transparent);
		line-height: 1;
	}

	.slot-dots {
		position: absolute;
		left: 50%;
		top: 50%;
		transform: translate(-50%, -50%);
		display: grid;
		grid-template-columns: repeat(2, 4px);
		grid-template-rows: repeat(2, 4px);
		gap: 7px;
		opacity: 0.26;
		z-index: 0;
	}
	.slot-dots span {
		width: 4px;
		height: 4px;
		border-radius: 999px;
		background: #7b8496;
	}

	.content {
		position: relative;
		z-index: 2;
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 1px;
		max-width: 100%;
		text-align: center;
		padding: 2px 1px;
	}
	.tile-icon {
		width: 18px;
		height: 18px;
		color: var(--tile-accent);
		filter: drop-shadow(0 0 6px color-mix(in srgb, var(--tile-accent) 70%, transparent));
	}
	.tile-name {
		font-size: 9.5px;
		font-weight: 700;
		letter-spacing: 0.05em;
		text-transform: uppercase;
		line-height: 1.12;
		color: #e9edf7;
		max-width: 100%;
		overflow-wrap: anywhere;
	}
	.corner-name {
		font-size: 10px;
		letter-spacing: 0.07em;
	}
	.tile-hint {
		font-size: 7.5px;
		font-weight: 600;
		letter-spacing: 0.09em;
		text-transform: uppercase;
		line-height: 1.05;
	}
	.upgrades {
		display: inline-flex;
		align-items: center;
		gap: 2px;
		margin-top: 1px;
		color: #7ee7f9;
	}
	.upgrade-antenna {
		width: 8px;
		height: 8px;
		filter: drop-shadow(0 0 3px rgba(125, 231, 249, 0.7));
	}
	.upgrade-starbase {
		width: 11px;
		height: 11px;
		color: #fcd34d;
		filter: drop-shadow(0 0 4px rgba(252, 211, 77, 0.8));
	}


	.tile:focus-visible {
		outline: 2px solid var(--ring);
		outline-offset: -2px;
		z-index: 5;
	}

	@media (max-width: 900px) {
		.tile-icon { width: 14px; height: 14px; }
		.tile-name { font-size: 8px; }
		.corner-name { font-size: 8.5px; }
		.tile-hint { font-size: 6.5px; }
		.slot-dots span { width: 3px; height: 3px; }
		.slot-dots { grid-template-columns: repeat(2, 3px); grid-template-rows: repeat(2, 3px); gap: 5px; }
		.upgrade-antenna { width: 7px; height: 7px; }
		.upgrade-starbase { width: 9px; height: 9px; }
		.owner-chip { width: 12px; height: 12px; font-size: 7.5px; top: 2px; right: 2px; }
	}
</style>
