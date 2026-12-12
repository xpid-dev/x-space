<script lang="ts">
	import {
		BLACK_HOLE_INDEX,
		DICE_FACES,
		FUEL_ESCAPE_COST,
		MISSION_GRANT,
		WHIRLPOOL_INDEX,
		WORMHOLE_ALPHA_INDEX,
		WORMHOLE_BETA_INDEX,
		WORMHOLE_WARP_DISTANCE,
	} from '$lib/engine/board';
	import { holdingView } from '$lib/engine/economy';
	import type { GameState, Occupant, Space } from '$lib/engine/types';
	import { cn } from '$lib/utils';
	import { Popover, PopoverContent, PopoverTrigger } from '$lib/components/ui/popover';
	import PropertyInspector from './property-inspector.svelte';
	import ShipToken from './ship-token.svelte';

	/**
	 * One space of the perimeter. It is a button: clicking (or focusing and
	 * pressing Enter) opens the Property Inspector, which quotes the space's
	 * full rent ladder, upgrade costs and current owner. Inspecting is pure
	 * reading — it never spends the die, never spends credits, and closes on
	 * Escape or any click outside, so a shared screen can weigh a planet up
	 * without pausing the crew whose turn it is.
	 */
	let {
		space,
		occupants = [],
		state = undefined,
		class: className,
	}: {
		space: Space;
		/** Markers painted in this space's 2×2 sub-grid (four at the most). */
		occupants?: readonly Occupant[];
		/** The live match, or `undefined` while nothing can be owned yet. */
		state?: GameState;
		class?: string;
	} = $props();

	/** Whose deed this space carries right now (id, rent marker, pair bonus). */
	const deed = $derived(state === undefined ? undefined : holdingView(state, space.index));

	/** `P2 ★ 2×` — landlord, build tier and the pair bonus, at tile scale. */
	const deedLabel = $derived.by(() => {
		if (state === undefined || deed === undefined || deed.ownerId === '') return '';

		const marker = `${deed.marker === '' ? '' : ` ${deed.marker}`}${deed.systemOwned ? ' 2×' : ''}`;

		return `${deed.ownerId}${marker}`;
	});

	/** The landlord's paint job, so a claimed space borrows its colour. */
	const ownerHue = $derived(
		state === undefined
			? undefined
			: state.players.find((ship) => ship.id === (deed?.ownerId ?? ''))?.hue,
	);

	/**
	 * The micro-copy under a space name. Once a space is held, the same line
	 * carries the deed instead (who to pay, and what the rent number reads); the
	 * full sentence goes into the `title` tooltip and the Inspector instead.
	 */
	const hint = $derived.by(() => {
		if (deedLabel !== '') return deedLabel;

		switch (space.kind) {
			case 'planet':
				return `${space.basePrice} · +${space.rentTiers[0]}`;
			case 'warpGate':
				return `Warp +${WORMHOLE_WARP_DISTANCE}`;
			case 'anomaly':
				return 'Rent ×2';
			case 'transmission':
				return space.index === WHIRLPOOL_INDEX ? `Link ${DICE_FACES - 2}-${DICE_FACES} back` : `Link ${DICE_FACES - 2}-${DICE_FACES} on`;
			case 'corner':
				if (space.index === 0) return `Launch +${MISSION_GRANT}`;
				if (space.index === WORMHOLE_ALPHA_INDEX || space.index === WORMHOLE_BETA_INDEX) {
					return `Warp +${WORMHOLE_WARP_DISTANCE}`;
				}
				return `Detain ${FUEL_ESCAPE_COST}`;
			default:
				return '';
		}
	});

	/** The same facts, spelled out for the hover tooltip and screen readers. */
	const tooltip = $derived.by(() => {
		switch (space.kind) {
			case 'corner':
				if (space.index === 0) {
					return `Launch pad. Pass or land here for +${MISSION_GRANT} CR.`;
				}
				if (space.index === BLACK_HOLE_INDEX) {
					return `The Event Horizon. Roll doubles or burn ${FUEL_ESCAPE_COST} CR to fly again.`;
				}
				return `Wormhole. Ships that land here jump ${WORMHOLE_WARP_DISTANCE} spaces forward.`;
			case 'warpGate':
				return `${space.name}. Ships that land here jump ${WORMHOLE_WARP_DISTANCE} spaces forward.`;
			case 'anomaly':
				return `${space.name}. Rent is doubled here.`;
			case 'transmission':
				return space.index === WHIRLPOOL_INDEX
					? `Relay link. Roll ${DICE_FACES - 2}-${DICE_FACES} to move back by the same pips.`
					: `Relay link. Roll ${DICE_FACES - 2}-${DICE_FACES} to keep going by the same pips.`;
			case 'planet':
				return `${space.name}. Buy for ${space.basePrice} CR; rent starts at +${space.rentTiers[0]} CR.`;
			default:
				return '';
		}
	});
</script>

<Popover>
	<PopoverTrigger
		class={cn('tile', deedLabel !== '' && 'tile--held', className)}
		title={deedLabel === '' ? tooltip : `${tooltip} · rent to ${deedLabel}`}
		aria-label={`${space.name}: ${tooltip}. Open Property Inspector.`}
		data-action="inspect"
		data-group={space.group}
		data-tile={space.index}
		data-owner={deedLabel === '' ? undefined : deed?.ownerId}
		data-deed={deedLabel === '' ? undefined : deedLabel}
		style={`grid-column: ${space.col}; grid-row: ${space.row}; --tile-accent: ${space.color};${
			ownerHue === undefined ? '' : ` --tile-deed: var(--color-${ownerHue});`
		}`}
	>
		{#if occupants.length > 0}
			<div class="tile__cluster">
				{#each [0, 1, 2, 3] as slot (slot)}
					{#each occupants.filter((mark) => mark.slot === slot) as mark (mark.playerId + mark.kind)}
						<ShipToken marker={mark} />
					{/each}
				{/each}
			</div>
		{/if}

		<div class="tile__label">
			<span class="tile__name">{space.name}</span>
			<span class="tile__hint" class:tile__hint--deed={deedLabel !== ''}>{hint}</span>
		</div>
	</PopoverTrigger>

	<PopoverContent side="top" align="center" sideOffset={4} class="w-64 max-w-[calc(100vw-2rem)] p-2.5 leading-snug tabular-nums">
		<PropertyInspector {space} {state} />
	</PopoverContent>
</Popover>
