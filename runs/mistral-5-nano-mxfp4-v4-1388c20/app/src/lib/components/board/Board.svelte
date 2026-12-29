<script lang="ts">
	import { onMount } from "svelte";
	import GameHud from "$lib/components/hud/GameHud.svelte";
	import { BOARD } from "$lib/engine/board";
	import type { GameState } from "$lib/engine/types";
	import BoardTile from "./BoardTile.svelte";
	import { getBoardMode, getRingLayout, type BoardMode } from "./layout";
	import ShipToken from "./ShipToken.svelte";
	import SpaceEffects from "./SpaceEffects.svelte";
	import { graphics } from "$lib/stores/graphics.svelte";
	import { motion } from "$lib/stores/motion.svelte";

	let {
		game,
		reducedMotion,
		onRoll,
		onTrade,
		onEndTurn,
		onPayFuel,
		onHelp,
		onUseThrusters,
		canRoll,
		canPay,
		canUseThrusters,
		diceExhausted,
		error,
		activity,
		onInspect,
		humanLocked,
		inspectedSpace,
		muted,
		onToggleMute,
	}: {
		game: GameState;
		reducedMotion: boolean;
		onRoll: () => void;
		onTrade: () => void;
		onEndTurn: () => void;
		onPayFuel: () => void;
		onHelp: () => void;
		onUseThrusters: () => void;
		canRoll: boolean;
		canPay: boolean;
		canUseThrusters: boolean;
		diceExhausted: boolean;
		error: string | null;
		activity: readonly string[];
		onInspect: (spaceIndex: number) => void;
		humanLocked: boolean;
		inspectedSpace: number | null;
		muted: boolean;
		onToggleMute: () => void;
	} = $props();

	let mode = $state<BoardMode>(
		getBoardMode(typeof window === "undefined" ? 1440 : window.innerWidth),
	);
	const layout = $derived(getRingLayout(mode));
	const activePlayers = $derived(game.players.filter((player) => !player.bankrupt));
	const enhanced = $derived(graphics.enhanced);

	onMount(() => {
		const updateLayout = () => {
			mode = getBoardMode(window.innerWidth);
		};
		updateLayout();
		window.addEventListener("resize", updateLayout);
		return () => window.removeEventListener("resize", updateLayout);
	});
</script>

<section
	class="board-shell"
	class:reflow={layout.mode === "reflow"}
	data-testid="board"
	data-layout={layout.mode}
>
	<div class="hud-slot">
		<GameHud
			{game}
			{onRoll}
			{onTrade}
			{onEndTurn}
			{onPayFuel}
			{onHelp}
			{onUseThrusters}
			{canRoll}
			{canPay}
			{canUseThrusters}
			{diceExhausted}
			{error}
			{activity}
			{muted}
			{onToggleMute}
			{humanLocked}
		/>
	</div>
	<div class="board-scroll">
		<div
			class="board-grid"
		style:--board-columns={layout.columns}
		style:--board-rows={layout.rows}
	>
		{#each BOARD as space (space.index)}
			{@const coordinate = layout.coordinates[space.index]}
			{@const asset = game.assets.find((candidate) => candidate.spaceIndex === space.index) ?? null}
			{@const owner = asset?.ownerId == null ? null : game.players.find((player) => player.id === asset.ownerId) ?? null}
			<div
				class="tile-position"
				data-space={space.index}
				style:grid-column={coordinate.column}
				style:grid-row={coordinate.row}
			>
				<BoardTile
					{game}
					{space}
					{asset}
					{owner}
					occupants={activePlayers.filter((player) => player.position === space.index)}
					onInspect={() => onInspect(space.index)}
					inspected={inspectedSpace === space.index}
				/>
			</div>
		{/each}
		<div class="token-layer" aria-label="Player ships">
			{#each activePlayers as player (player.id)}
				{@const coordinate = layout.coordinates[player.position]}
				<ShipToken
					{player}
					space={player.position}
					row={coordinate.row}
					column={coordinate.column}
					columns={layout.columns}
					rows={layout.rows}
					slot={player.id % 4}
					{reducedMotion}
					{enhanced}
					movement={motion.plan}
					coordinates={layout.coordinates}
				/>
			{/each}
		</div>
		<SpaceEffects
			plan={motion.plan}
			motionId={motion.id}
			coordinates={layout.coordinates}
			columns={layout.columns}
			rows={layout.rows}
			active={enhanced}
			{reducedMotion}
		/>
		</div>
	</div>
</section>
