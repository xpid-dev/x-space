<script lang="ts">
	import { Orbit } from "@lucide/svelte";
	import { BOARD } from "$lib/engine/board";
	import type { Player } from "$lib/engine/types";
	import { game } from "$lib/stores/game.svelte";
	import { graphics } from "$lib/stores/graphics.svelte";
	import PropertyInspector from "$lib/components/hud/PropertyInspector.svelte";
	import { cellForIndex } from "./layout";
	import EffectsLayer from "./EffectsLayer.svelte";
	import Starfield from "./Starfield.svelte";
	import Tile from "./Tile.svelte";

	// Static ring → cell mapping computed once; geometry is a view concern.
	const cells = BOARD.map((space, index) => ({ index, space, ...cellForIndex(index) }));

	// Property Inspector target — pure view state, never persisted.
	let inspected = $state<number | null>(null);

	const occupants = $derived.by(() => {
		const map = new Map<number, Player[]>();
		for (const player of game.state?.players ?? []) {
			const list = map.get(player.position);
			if (list) list.push(player);
			else map.set(player.position, [player]);
		}
		return map;
	});

	const activePlayer = $derived(game.active);
	const landedTile = $derived(game.lastMove?.to ?? -1);
	const landedNonce = $derived(game.lastMove?.nonce ?? 0);
	const ownership = $derived(game.state?.ownership);
	// Enhanced Visuals mount gate: the canvas backdrop and the effects layer
	// exist only while `graphics.effective` is Enhanced (reduced motion always
	// collapses to Classic, so heavy animation never runs against the OS
	// preference). Toggling mid-game unmounts them cleanly — their effects
	// cancel their own rAF loops and listeners.
	const enhanced = $derived(graphics.effective === "enhanced");
</script>

<div
	class="board"
	data-testid="board"
	data-animating={game.animations > 0 ? "true" : "false"}
	data-graphics={graphics.effective}
	data-graphics-mode={graphics.mode}
	style={activePlayer ? `--active-ship: ${activePlayer.ship.color}` : undefined}
>
	{#if enhanced}
		<Starfield />
	{/if}

	{#each cells as cell (cell.index)}
		<Tile
			space={cell.space}
			index={cell.index}
			row={cell.row}
			col={cell.col}
			occupants={occupants.get(cell.index) ?? []}
			record={ownership?.[cell.index] ?? null}
			active={activePlayer?.position === cell.index}
			landed={landedTile === cell.index}
			pulseNonce={landedNonce}
			onInspect={(index) => (inspected = index)}
		/>
	{/each}

	<div class="void-emblem" aria-hidden="true">
		<div class="emblem-rings">
			<span></span>
			<span></span>
			<span></span>
		</div>
		<div class="emblem-core">
			<Orbit class="emblem-icon" />
			<span class="emblem-title">Space Monopoly</span>
		</div>
	</div>

	{#if enhanced}
		<EffectsLayer />
	{/if}

	<PropertyInspector index={inspected} onClose={() => (inspected = null)} />
</div>