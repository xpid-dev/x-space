<script lang="ts">
	import { SECTOR_META, SPACES } from "$lib/engine/board";
	import type { Player, Space } from "$lib/engine/types";
	import type { Snippet } from "svelte";
	import ShipToken from "./ShipToken.svelte";
	import SpaceEmblem from "./SpaceEmblem.svelte";

	interface Props {
		players: Player[];
		currentPlayerIndex: number;
		ghost: { playerIndex: number; position: number } | null;
		flashIndex: number | null;
		flashKind: "warp" | "capture" | "arrival" | null;
		earthPulse: boolean;
		children: Snippet;
	}

	let { players, currentPlayerIndex, ghost, flashIndex, flashKind, earthPulse, children }: Props = $props();

	let container: HTMLDivElement | undefined = $state();
	let dims = $state({ w: 1000, h: 800 });

	$effect(() => {
		if (container === undefined) return;
		const observer = new ResizeObserver((entries) => {
			const rect = entries[0]?.contentRect;
			if (rect) dims = { w: rect.width, h: rect.height };
		});
		observer.observe(container);
		return () => observer.disconnect();
	});

	// Ring needs W+H=16 so the perimeter always holds exactly 28 spaces.
	const grid = $derived.by(() => {
		const aspect = dims.w / Math.max(1, dims.h);
		if (aspect >= 2.1) return { cols: 11, rows: 5 };
		if (aspect >= 1.6) return { cols: 10, rows: 6 };
		if (aspect <= 0.45) return { cols: 5, rows: 11 };
		if (aspect <= 0.62) return { cols: 6, rows: 10 };
		return { cols: 8, rows: 8 };
	});

	const positions = $derived.by(() => {
		const { cols, rows } = grid;
		const out: { row: number; col: number }[] = [];
		for (let c = cols - 1; c >= 0; c--) out.push({ row: rows, col: c + 1 });
		for (let r = rows - 1; r >= 1; r--) out.push({ row: r, col: 1 });
		for (let c = 2; c <= cols; c++) out.push({ row: 1, col: c });
		for (let r = 2; r < rows; r++) out.push({ row: r, col: cols });
		return out.slice(0, 28);
	});

	function ribbonColor(space: Space): string {
		switch (space.kind) {
			case "property":
				return SECTOR_META[space.group].color;
			case "galaxy":
				return "#58b8ff";
			case "card":
				return space.deck === "anomaly" ? "#ff7a59" : "#4be1ff";
			case "corner":
				switch (space.corner) {
					case "earth":
						return "#4fe3a5";
					case "black-hole":
						return "#ff5c77";
					case "wormhole-alpha":
					case "wormhole-beta":
						return "#8f7bff";
				}
		}
	}

	function readout(space: Space): string {
		switch (space.kind) {
			case "property":
			case "galaxy":
				return `${space.price} CR`;
			case "card":
				return space.deck === "anomaly" ? "ANOMALY DECK" : "SUBSPACE DECK";
			case "corner":
				switch (space.corner) {
					case "earth":
						return "+200 CR GRANT";
					case "black-hole":
						return "EVENT HORIZON";
					case "wormhole-alpha":
					case "wormhole-beta":
						return "WARP +14";
				}
		}
	}
</script>

<div
	bind:this={container}
	class="board-frame"
	style:grid-template-columns={`repeat(${grid.cols}, minmax(0, 1fr))`}
	style:grid-template-rows={`repeat(${grid.rows}, minmax(0, 1fr))`}
>
	{#each SPACES as space (space.index)}
		{@const pos = positions[space.index]}
		{#if pos}
			<section
				class="tile"
				class:earth-pulse={earthPulse && space.index === 0}
				class:warp-flash={flashKind === "warp" && flashIndex === space.index}
				class:capture-flash={flashKind === "capture" && flashIndex === space.index}
				class:arrival-flash={flashKind === "arrival" && flashIndex === space.index}
				data-testid="tile"
				data-space={space.index}
				style:grid-column={pos.col}
				style:grid-row={pos.row}
			>
				<div class="ribbon" style:background-color={ribbonColor(space)}>
					<span class="index mono">{String(space.index).padStart(2, "0")}</span>
					<span class="emblem"><SpaceEmblem {space} /></span>
				</div>
				<div class="name">{space.name}</div>
				<div class="readout mono">{readout(space)}</div>
				<div class="dock" role="group" aria-label="Ship docking bay">
					{#each [0, 1, 2, 3] as slot (slot)}
						<span class="slot">
							{#each players as player (player.index)}
								{#if player.index === slot && player.position === space.index && !(ghost && ghost.playerIndex === player.index)}
									<ShipToken playerIndex={player.index} space={space.index} active={player.index === currentPlayerIndex} board />
								{/if}
							{/each}
							{#if ghost && ghost.playerIndex === slot && ghost.position === space.index}
								<ShipToken playerIndex={ghost.playerIndex} space={space.index} ghost board />
							{/if}
						</span>
					{/each}
				</div>
			</section>
		{/if}
	{/each}
	<div class="hud-slot" style:grid-column="2 / {grid.cols}" style:grid-row="2 / {grid.rows}">
		{@render children()}
	</div>
</div>

<style>
	.board-frame {
		display: grid;
		gap: 4px;
		width: 100%;
		height: 100%;
		min-height: 0;
		padding: 4px;
		background: linear-gradient(160deg, #0d1526, #070c17 60%, #0a1220);
		border: 1px solid #2a3852;
		border-radius: 10px;
		box-shadow:
			inset 0 1px 0 rgba(233, 238, 251, 0.08),
			0 18px 40px rgba(0, 0, 0, 0.65);
		perspective: 1200px;
	}
	.tile {
		position: relative;
		display: flex;
		flex-direction: column;
		min-width: 0;
		min-height: 0;
		overflow: hidden;
		background: #111b2f;
		border: 1px solid #1b2537;
		border-radius: 6px;
		box-shadow: inset 0 1px 0 rgba(233, 238, 251, 0.08);
	}
	.ribbon {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 4px;
		padding: 2px 5px;
		min-height: 0;
	}
	.index {
		font-size: clamp(8px, 1.4vw, 11px);
		font-weight: 700;
		letter-spacing: 0.08em;
		color: #060a13;
	}
	.emblem {
		display: block;
		width: clamp(12px, 2.2vw, 18px);
		height: clamp(12px, 2.2vw, 18px);
	}
	.name {
		padding: 3px 5px 0;
		font-family: "Chakra Petch", sans-serif;
		font-weight: 600;
		font-size: clamp(8px, 1.3vw, 13px);
		line-height: 1.1;
		color: #e9eefb;
		word-break: normal;
		overflow-wrap: break-word;
	}
	.readout {
		padding: 1px 5px;
		font-size: clamp(8px, 1.5vw, 11px);
		font-variant-numeric: tabular-nums;
		color: #9aa7c0;
	}
	.dock {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		grid-template-rows: repeat(2, minmax(0, 1fr));
		gap: 2px;
		margin-top: auto;
		padding: 3px;
		min-height: 34px;
	}
	.slot {
		display: flex;
		align-items: center;
		justify-content: center;
		min-width: 0;
		min-height: 0;
		background: rgba(6, 10, 19, 0.55);
		border: 1px solid rgba(27, 37, 55, 0.9);
		border-radius: 4px;
	}
	.hud-slot {
		min-width: 0;
		min-height: 0;
	}
	.tile.earth-pulse {
		animation: earth-pulse 700ms ease-out;
	}
	.tile.warp-flash {
		animation: warp-flash 850ms ease-out;
	}
	.tile.capture-flash {
		animation: capture-flash 800ms ease-out;
	}
	.tile.arrival-flash {
		animation: arrival-flash 260ms ease-out;
	}
	@media (prefers-reduced-motion: reduce) {
		.tile.earth-pulse,
		.tile.warp-flash,
		.tile.capture-flash,
		.tile.arrival-flash {
			animation: none;
		}
	}
	@keyframes earth-pulse {
		0% {
			box-shadow: 0 0 0 0 rgba(79, 227, 165, 0.8);
		}
		100% {
			box-shadow: 0 0 0 12px rgba(79, 227, 165, 0);
		}
	}
	@keyframes warp-flash {
		0% {
			box-shadow: 0 0 0 0 rgba(143, 123, 255, 0.9);
		}
		100% {
			box-shadow: 0 0 0 14px rgba(143, 123, 255, 0);
		}
	}
	@keyframes capture-flash {
		0% {
			box-shadow: 0 0 0 0 rgba(255, 92, 119, 0.9);
		}
		100% {
			box-shadow: 0 0 0 14px rgba(255, 92, 119, 0);
		}
	}
	@keyframes arrival-flash {
		0% {
			box-shadow: 0 0 0 0 rgba(75, 225, 255, 0.75);
		}
		100% {
			box-shadow: 0 0 0 10px rgba(75, 225, 255, 0);
		}
	}
</style>
