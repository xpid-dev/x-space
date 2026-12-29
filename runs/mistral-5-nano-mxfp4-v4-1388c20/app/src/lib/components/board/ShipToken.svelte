<script lang="ts">
	import { onDestroy } from "svelte";
	import type { Player } from "$lib/engine/types";
	import type { MovementPlan } from "$lib/stores/motion";
	import { createMovementTimeline } from "$lib/stores/motion-timeline";
	import type { Coordinate } from "./layout";
	import ShipGlyph from "./ShipGlyph.svelte";

	let {
		player,
		space,
		row,
		column,
		columns,
		rows,
		slot,
		reducedMotion,
		enhanced,
		movement,
		coordinates,
	}: {
		player: Player;
		space: number;
		row: number;
		column: number;
		columns: number;
		rows: number;
		slot: number;
		reducedMotion: boolean;
		enhanced: boolean;
		movement: MovementPlan | null;
		coordinates: readonly Coordinate[];
	} = $props();

	let element: HTMLDivElement;
	let settledSpace = $state<number | null>(null);
	let moving = $state(false);
	let previousSpace: number | null = null;
	let previousRow: number | null = null;
	let previousColumn: number | null = null;
	let previousColumns: number | null = null;
	let previousRows: number | null = null;
	let previousEnhanced: boolean | null = null;
	let previousReducedMotion: boolean | null = null;
	let animation: Animation | null = null;

	function percentage(value: number, total: number): string {
		return `${((value - 1) / total) * 100}%`;
	}

	function coordinatePercentage(coordinate: Coordinate, total: number, axis: "row" | "column") {
		return percentage(axis === "row" ? coordinate.row : coordinate.column, total);
	}

	function cancelAnimations(): void {
		animation?.cancel();
		animation = null;
	}

	$effect(() => {
		const nextSpace = space;
		const nextRow = row;
		const nextColumn = column;
		const nextColumns = columns;
		const nextRows = rows;
		const nextEnhanced = enhanced;
		const nextReducedMotion = reducedMotion;
		const nextMovement = movement;
		const nextCoordinates = coordinates;
		if (!element) return;

		if (
			previousSpace === null ||
			previousRow === null ||
			previousColumn === null ||
			previousColumns === null ||
			previousRows === null
		) {
			previousSpace = nextSpace;
			previousRow = nextRow;
			previousColumn = nextColumn;
			previousColumns = nextColumns;
			previousRows = nextRows;
			previousEnhanced = nextEnhanced;
			previousReducedMotion = nextReducedMotion;
			settledSpace = nextSpace;
			return;
		}

		const modeChanged =
			nextEnhanced !== previousEnhanced || nextReducedMotion !== previousReducedMotion;
		previousEnhanced = nextEnhanced;
		previousReducedMotion = nextReducedMotion;
		if (modeChanged || nextReducedMotion) {
			cancelAnimations();
			settledSpace = nextSpace;
			moving = false;
			previousSpace = nextSpace;
			previousRow = nextRow;
			previousColumn = nextColumn;
			previousColumns = nextColumns;
			previousRows = nextRows;
			return;
		}

		if (
			nextSpace === previousSpace &&
			nextRow === previousRow &&
			nextColumn === previousColumn &&
			nextColumns === previousColumns &&
			nextRows === previousRows
		) {
			return;
		}

		const fromLeft = animation
			? getComputedStyle(element).left
			: percentage(previousColumn, previousColumns);
		const fromTop = animation ? getComputedStyle(element).top : percentage(previousRow, previousRows);
		const verticalDetour = nextColumn !== previousColumn;
		const toLeft = percentage(nextColumn, nextColumns);
		const toTop = percentage(nextRow, nextRows);
		previousSpace = nextSpace;
		previousRow = nextRow;
		previousColumn = nextColumn;
		previousColumns = nextColumns;
		previousRows = nextRows;
		cancelAnimations();

		if (nextReducedMotion) {
			settledSpace = nextSpace;
			moving = false;
			return;
		}

		const timeline =
			nextEnhanced && nextMovement?.playerId === player.id
				? createMovementTimeline(nextMovement, true)
				: null;
		if (timeline?.path === "tile") {
			const clearanceOffset = timeline.clearanceDuration / timeline.duration;
			const frames: Keyframe[] = [
				{ left: fromLeft, top: fromTop, offset: 0 },
				{ left: fromLeft, top: fromTop, offset: clearanceOffset },
			];
			for (const frame of timeline.frames) {
				const coordinate = nextCoordinates[frame.event.to];
				frames.push({
					left: coordinatePercentage(coordinate, nextColumns, "column"),
					top: coordinatePercentage(coordinate, nextRows, "row"),
					offset: frame.at / timeline.duration,
					easing: frame.event.type === "wormhole" ? "cubic-bezier(0.16, 1, 0.3, 1)" : "ease-in-out",
				});
			}
			frames.push({ left: toLeft, top: toTop, offset: 1 });
			moving = true;
			const instance = element.animate(frames, {
				duration: timeline.duration,
				easing: "linear",
				fill: "none",
			});
			animation = instance;
			instance.onfinish = () => {
				if (animation !== instance) return;
				settledSpace = nextSpace;
				moving = false;
				animation = null;
			};
			instance.oncancel = () => {
				if (animation === instance) animation = null;
			};
			return;
		}

		moving = true;
		const laneTop = `calc(${fromTop} ${slot < 2 ? "-" : "+"} ${100 / nextRows}%)`;
		const laneLeft = `calc(${fromLeft} ${slot % 2 === 0 ? "-" : "+"} ${100 / nextColumns}%)`;
		const frames = verticalDetour
			? [
					{ left: fromLeft, top: fromTop, offset: 0 },
					{ left: fromLeft, top: laneTop, offset: 0.33 },
					{ left: toLeft, top: laneTop, offset: 0.66 },
					{ left: toLeft, top: toTop, offset: 1 },
				]
			: [
					{ left: fromLeft, top: fromTop, offset: 0 },
					{ left: laneLeft, top: fromTop, offset: 0.33 },
					{ left: laneLeft, top: toTop, offset: 0.66 },
					{ left: toLeft, top: toTop, offset: 1 },
				];
		const instance = element.animate(frames, {
			duration: 420,
			easing: "cubic-bezier(0.22, 1, 0.36, 1)",
			fill: "none",
		});
		animation = instance;
		instance.onfinish = () => {
			if (animation !== instance) return;
			settledSpace = nextSpace;
			moving = false;
			animation = null;
		};
		instance.oncancel = () => {
			if (animation === instance) animation = null;
		};
	});

	onDestroy(cancelAnimations);
</script>

<div
	bind:this={element}
	class="ship-token"
	class:enhanced
	role="img"
	aria-label={`${player.name} ship at space ${space}`}
	data-player={player.id}
	data-space={settledSpace ?? space}
	data-moving={moving}
	data-enhanced={enhanced ? "true" : "false"}
	data-motion-path={enhanced && movement?.playerId === player.id ? "tile" : "baseline"}
	style:left={percentage(column, columns)}
	style:top={percentage(row, rows)}
	style:width={`${100 / columns}%`}
	style:height={`${100 / rows}%`}
	style:--player-color={`var(--ship-${player.color})`}
	title={`${player.name} · Space ${space}`}
>
	<div class="token-dock ship-dock" aria-hidden="true">
		<span
			class="ship-marker"
			data-player={player.id}
			style:grid-column={(slot % 2) + 1}
			style:grid-row={Math.floor(slot / 2) + 1}
		>
			<ShipGlyph icon={player.icon} />
			<span class="ship-number">{player.id + 1}</span>
		</span>
	</div>
</div>
