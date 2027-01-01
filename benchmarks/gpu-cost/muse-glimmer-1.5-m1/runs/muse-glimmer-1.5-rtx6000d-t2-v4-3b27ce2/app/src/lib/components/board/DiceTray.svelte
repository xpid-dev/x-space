<script lang="ts">
	import { FACE_TRANSFORM, SHOW } from "./diceGeometry";

	let { dice, rolling }: { dice: readonly [number, number] | null; rolling: boolean } = $props();

	const PIPS: Record<number, readonly [number, number][]> = {
		1: [[1, 1]],
		2: [[0, 0], [2, 2]],
		3: [[0, 0], [1, 1], [2, 2]],
		4: [[0, 0], [2, 0], [0, 2], [2, 2]],
		5: [[0, 0], [2, 0], [1, 1], [0, 2], [2, 2]],
		6: [[0, 0], [2, 0], [0, 1], [2, 1], [0, 2], [2, 2]],
	};


	const shown = $derived(dice ?? ([1, 1] as const));
	const total = $derived(dice ? dice[0] + dice[1] : null);
</script>

<div class="dice-tray" role="group" data-rolling={rolling} aria-label={dice ? `Dice showing ${dice[0]} and ${dice[1]}${total ? `, total ${total}` : ""}` : "Dice tray"}>
	{#each shown as value, dieIdx (dieIdx)}
		<div class="die-orient" style="transform: {SHOW[value] ?? 'none'}">
			<div class="die-cube {rolling ? 'die-cube--rolling' : ''}">
				{#each [1, 2, 3, 4, 5, 6] as face (face)}
					<div class="die-face" style="transform: {FACE_TRANSFORM[face]}">
						<div class="pips">
							{#each [0, 1, 2] as row (row)}
								{#each [0, 1, 2] as col (col)}
									<span class="pip {PIPS[face]?.some(([r, c]) => r === row && c === col) ? 'pip--on' : ''}"></span>
								{/each}
							{/each}
						</div>
						<span class="die-value">{face}</span>
					</div>
				{/each}
			</div>
		</div>
	{/each}
	{#if total !== null}
		<span class="total-badge" data-dice-total={total}>TOTAL {total}</span>
	{/if}
</div>

<style>
	.dice-tray {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 1rem;
		flex-wrap: wrap;
		padding: 0.9rem;
		border: 1px inset #2a3852;
		border-radius: 0.6rem;
		background: radial-gradient(ellipse at 50% 0%, #141f35 0%, #060a13 75%);
		perspective: 500px;
	}
	.die-orient {
		width: 56px;
		height: 56px;
		transform-style: preserve-3d;
	}
	.die-cube {
		position: relative;
		width: 56px;
		height: 56px;
		transform-style: preserve-3d;
	}
	.die-cube--rolling {
		animation: tumble 650ms cubic-bezier(0.2, 0.7, 0.3, 1) forwards;
	}
	@keyframes tumble {
		from {
			transform: rotateX(-720deg) rotateY(-540deg) rotateZ(360deg);
		}
		to {
			transform: rotateX(0deg) rotateY(0deg) rotateZ(0deg);
		}
	}
	.die-face {
		position: absolute;
		inset: 0;
		display: grid;
		place-items: center;
		background: linear-gradient(145deg, #16233b, #0a101d);
		border: 1px solid #2a3852;
		backface-visibility: hidden;
	}
	.pips {
		display: grid;
		grid-template-columns: repeat(3, 10px);
		grid-template-rows: repeat(3, 10px);
		gap: 2px;
	}
	.pip {
		width: 8px;
		height: 8px;
		border-radius: 999px;
		background: transparent;
	}
	.pip--on {
		background: #4be1ff;
		box-shadow: 0 0 5px rgba(75, 225, 255, 0.8);
	}
	.die-value {
		position: absolute;
		right: 4px;
		bottom: 2px;
		font-family: "Spline Sans Mono", monospace;
		font-size: 9px;
		color: #8493ad;
	}
	.total-badge {
		font-family: "Spline Sans Mono", monospace;
		font-size: 0.8rem;
		letter-spacing: 0.14em;
		color: #4be1ff;
		border: 1px solid #4be1ff;
		padding: 0.25rem 0.55rem;
		border-radius: 0.3rem;
	}
	@media (prefers-reduced-motion: reduce) {
		.die-cube--rolling {
			animation: none;
		}
	}
</style>
