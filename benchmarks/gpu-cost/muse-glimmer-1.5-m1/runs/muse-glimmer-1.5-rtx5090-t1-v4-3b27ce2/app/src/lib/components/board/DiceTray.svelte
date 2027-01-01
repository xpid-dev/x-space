<script lang="ts">
	import { FACE_TRANSFORM, ORIENTATION, PIPS } from "$lib/view/dice-geometry";

	let {
		dice,
		rolling = false,
		reducedMotion = false,
	}: {
		dice: readonly [number, number] | null;
		rolling?: boolean;
		reducedMotion?: boolean;
	} = $props();

	function orient(face: number, spin: number): string {
		const o = ORIENTATION[face] ?? ORIENTATION[1];
		if (!o) return 'rotateX(0deg) rotateY(0deg)';
		const extra = reducedMotion ? 0 : spin * 360;
		return `rotateX(${o.rx + extra}deg) rotateY(${o.ry + extra}deg)`;
	}

	// Incremented each new roll so the cube always travels (at least) two
	// extra full turns even when the same face comes up again.
	let spins = $state([2, 2]);
	$effect(() => {
		if (dice) {
			spins = [(spins[0] ?? 2) + 2, (spins[1] ?? 2) + 2];
		}
	});
	function orientFor(face: number, idx: number): string {
		return orient(face, spins[idx] ?? 2);
	}
</script>

<div
	class="dice-tray"
	role="status"
	data-dice={dice && !rolling ? dice.join(',') : undefined}
	data-rolling={rolling ? 'true' : undefined}
	aria-label={dice && !rolling ? `Dice rolled ${dice[0]} and ${dice[1]}` : 'Dice tray'}
>
	{#each [0, 1] as idx (idx)}
		{@const face = dice?.[idx] ?? 1}
		<div class="dice-scene">
			<div
				class="dice-cube"
				style="transform: {orientFor(face, idx)}; transition-duration: {reducedMotion ? '0ms' : rolling ? '650ms' : '0ms'};"
			>
				{#each [1, 2, 3, 4, 5, 6] as f (f)}
					<div class="dice-face" style="transform: {FACE_TRANSFORM[f]};">
						<div class="pips">
							{#each [0, 1, 2, 3, 4, 5, 6, 7, 8] as cell (cell)}
								<span class="pip {PIPS[f]?.includes(cell) ? 'pip--on' : ''}"></span>
							{/each}
						</div>
					</div>
				{/each}
			</div>
		</div>
	{/each}
	{#if dice && !rolling}
		<p class="dice-total" aria-hidden="true">TOTAL {dice[0] + dice[1]}</p>
	{/if}
</div>

<style>
	.dice-tray {
		--cube: clamp(28px, 4.2vw, 36px);
		display: flex;
		align-items: center;
		justify-content: center;
		gap: clamp(10px, 1.5vw, 18px);
		padding: 10px;
		background: radial-gradient(circle at 50% 30%, #16233b, #0a101d 75%);
		border: 1px solid var(--border-strong);
		box-shadow: inset 0 3px 10px rgba(0, 0, 0, 0.65), inset 0 1px 0 rgba(233, 238, 251, 0.08);
		border-radius: 8px;
		perspective: 500px;
	}
	.dice-scene {
		width: calc(var(--cube) * 2);
		height: calc(var(--cube) * 2);
		perspective: 500px;
	}
	.dice-cube {
		position: relative;
		width: 100%;
		height: 100%;
		transform-style: preserve-3d;
		transition-timing-function: cubic-bezier(0.22, 0.9, 0.3, 1);
	}
	.dice-face {
		position: absolute;
		inset: 0;
		display: flex;
		align-items: center;
		justify-content: center;
		background: linear-gradient(145deg, #f2f5fc, #c9d3e6);
		border: 2px solid #2a3852;
		backface-visibility: hidden;
		box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.7);
	}
	.pips {
		display: grid;
		grid-template-columns: repeat(3, 1fr);
		grid-template-rows: repeat(3, 1fr);
		width: 68%;
		height: 68%;
	}
	.pip {
		width: 78%;
		height: 78%;
		margin: auto;
		border-radius: 50%;
	}
	.pip--on {
		background: #0a3a4d;
		box-shadow: inset 0 1px 2px rgba(0, 0, 0, 0.5);
	}
	.dice-total {
		font-family: var(--font-mono);
		font-size: 13px;
		font-weight: 700;
		letter-spacing: 0.14em;
		color: var(--signal-ion);
		font-variant-numeric: tabular-nums;
	}
	@media (prefers-reduced-motion: reduce) {
		.dice-cube {
			transition: none !important;
		}
	}
</style>
