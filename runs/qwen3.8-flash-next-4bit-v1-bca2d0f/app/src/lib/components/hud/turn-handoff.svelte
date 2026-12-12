<script lang="ts">
	import { Badge } from '$lib/components/ui/badge';
	import { sectorAt, spaceAtWrapped, WORMHOLE_WARP_DISTANCE } from '$lib/engine/board';
	import type { GameState } from '$lib/engine/types';
	import { cn } from '$lib/utils';

	/**
	 * Hotseat handoff. Whoever reads this screen is *not* the pilot who flew last
	 * turn, so one quiet line keeps both facts a shared screen needs: what the
	 * previous flight did, and who holds the die now.
	 *
	 * It is deliberately not a modal, and it is `aria-hidden` because the same
	 * sentence is repeated verbatim in the live region underneath it — a handoff
	 * that has to be dismissed before play can continue is not a handoff, it is a
	 * chore.
	 */
	let { state, class: className }: { state: GameState; class?: string } = $props();

	/** Whose turn it is (nobody, once the match has been called). */
	const pilot = $derived(state.players[state.currentPlayerIndex]);

	/** The flight that got this pilot here, or `null` while the die is cold. */
	const flight = $derived(pilot?.path ?? null);

	/** The next crew in seat order, once this one has spent its roll. */
	const successor = $derived(
		state.players[(state.currentPlayerIndex + 1) % state.players.length]?.id ?? '',
	);

	const handoff = $derived.by(() => {
		if (pilot === undefined) return '';

		if (flight === null) {
			return pilot.escapedThisTurn
				? `burned fuel to slip out of the Event Horizon and is still flying. ${pilot.id} still has the die.`
				: `is up at ${spaceAtWrapped(pilot.position).name} (Sector ${sectorAt(pilot.position)}).`;
		}

		const distance = flight.stride + (flight.warpTo === null ? 0 : WORMHOLE_WARP_DISTANCE);
		const verb = flight.backwards ? 'Fell back' : 'Flew';
		const route = `${sectorAt(flight.start)} → ${sectorAt(flight.position)}`;

		return `${verb} ${distance} spaces to ${spaceAtWrapped(flight.position).name} (Sector ${route}). ${
			pilot.bankrupt ? `${pilot.id} is out of the match` : `${pilot.id} still has the die`
		}.`;
	});
</script>

<div
	data-testid="turn-handoff"
	data-handoff={pilot?.id}
	data-handoff-turn={state.turn}
	aria-hidden="true"
	class={cn(
		'flex shrink-0 select-none items-baseline gap-1.5 text-[0.5625rem] leading-snug text-muted-foreground',
		className,
	)}
>
	<Badge variant="outline" class="shrink-0 px-1 py-0 text-[0.5rem]">
		Turn {state.turn}
	</Badge>
	{#if pilot !== undefined}
		<p class="min-w-0 truncate">
			<span class="font-semibold text-foreground">{pilot.id} · {pilot.name}</span> · {handoff}
		</p>
	{/if}
</div>
