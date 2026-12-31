<script lang="ts">
	import Board from "./board/Board.svelte";
	import CommandDeck from "./hud/CommandDeck.svelte";
	import { computeGeometry, GRID_GAP, GRID_PAD, type BoardGeometry } from "./board/geometry";

	let boardArea = $state<HTMLDivElement | null>(null);
	let geometry = $state<BoardGeometry | null>(null);

	// Measure the board region; CSS (orientation media query) decides whether
	// the Command Deck docks below (portrait) or reserves the center void.
	// The border box is what `.board-root` (absolute inset: 0) actually fills,
	// so geometry must be derived from it — not the padded content box.
	$effect(() => {
		const el = boardArea;
		if (!el) return;
		const observer = new ResizeObserver(() => {
			// offsetWidth/Height are layout boxes: immune to the in-flight
			// screen-enter transform (getBoundingClientRect would sample it).
			const width = el.offsetWidth;
			const height = el.offsetHeight;
			if (width < 40 || height < 40) return;
			geometry = computeGeometry(width, height);
		});
		observer.observe(el);
		return () => observer.disconnect();
	});

	const voidVars = $derived(
		geometry
			? `--void-x: ${GRID_PAD + (GRID_PAD + geometry.cellW + GRID_GAP)}px; --void-y: ${GRID_PAD + (GRID_PAD + geometry.cellH + GRID_GAP)}px; --void-w: ${6 * geometry.cellW + 5 * GRID_GAP}px; --void-h: ${6 * geometry.cellH + 5 * GRID_GAP}px;`
			: undefined,
	);
</script>

<div class="board-screen" style={voidVars} data-board-screen>
	<div class="board-area" bind:this={boardArea} data-board-area>
		{#if geometry}
			<Board geometry={geometry} />
		{/if}
	</div>
	<div class="deck-slot">
		<div class="deck-slot-inner">
			<CommandDeck />
		</div>
	</div>
</div>

<style>
	.board-screen {
		position: relative;
		display: flex;
		flex-direction: column;
		height: 100dvh;
		overflow: hidden;
		background:
			radial-gradient(130% 70% at 50% 0%, rgba(75, 225, 255, 0.035), transparent 55%),
			linear-gradient(180deg, var(--background) 0%, #060a12 100%);
		animation: screen-enter 340ms ease-out;
	}

	@keyframes screen-enter {
		0% {
			opacity: 0;
			/* Depth settle via translateZ only — rotateX + perspective would
			   project the near edge wider than the viewport mid-flight. */
			transform: perspective(1100px) translateZ(-70px) scale(0.995);
		}
		100% {
			opacity: 1;
			transform: perspective(1100px) translateZ(0) scale(1);
		}
	}

	.board-area {
		position: relative;
		flex: 1 1 auto;
		min-height: 0;
		padding: 6px;
	}

	.deck-slot {
		flex: 0 0 auto;
		padding: 6px;
		padding-top: 0;
		border-top: 1px solid var(--border);
		background: linear-gradient(180deg, rgba(75, 225, 255, 0.035), transparent 34%);
	}

	/* Landscape desktop/tablet: board fills the viewport and the Command Deck
	   reserves the center void (never overlapping tiles). */
	@media (orientation: landscape) and (min-width: 700px) {
		.board-area {
			position: absolute;
			inset: 0;
			padding: 8px;
		}

		.deck-slot {
			position: absolute;
			left: var(--void-x, 12.5%);
			top: var(--void-y, 12.5%);
			width: var(--void-w, 75%);
			height: var(--void-h, 75%);
			padding: clamp(8px, 2vh, 20px);
			border-top: none;
			background: none;
			pointer-events: none;
		}

		.deck-slot-inner {
			pointer-events: auto;
			width: 100%;
			max-width: 560px;
			height: 100%;
			margin: 0 auto;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.board-screen {
			animation: none;
		}
	}
</style>