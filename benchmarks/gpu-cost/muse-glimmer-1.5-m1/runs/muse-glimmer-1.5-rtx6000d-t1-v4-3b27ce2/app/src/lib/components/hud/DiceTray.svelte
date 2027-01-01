<script lang="ts">
	const FACE_ROTATIONS: Record<number, string> = {
		1: 'rotateX(0deg) rotateY(0deg)',
		2: 'rotateX(0deg) rotateY(-90deg)',
		3: 'rotateX(-90deg) rotateY(0deg)',
		4: 'rotateX(90deg) rotateY(0deg)',
		5: 'rotateX(0deg) rotateY(90deg)',
		6: 'rotateX(0deg) rotateY(180deg)',
	};
	const FACE_PLACEMENT: Record<number, string> = {
		1: 'translateZ(var(--die-size))',
		2: 'rotateY(90deg) translateZ(var(--die-size))',
		3: 'rotateX(90deg) translateZ(var(--die-size))',
		4: 'rotateX(-90deg) translateZ(var(--die-size))',
		5: 'rotateY(-90deg) translateZ(var(--die-size))',
		6: 'rotateY(180deg) translateZ(var(--die-size))',
	};
	const PIPS: Record<number, number[]> = {
		1: [4],
		2: [0, 8],
		3: [0, 4, 8],
		4: [0, 2, 6, 8],
		5: [0, 2, 4, 6, 8],
		6: [0, 2, 3, 5, 6, 8],
	};

	let {
		values,
		rolling,
	}: {
		values: readonly [number, number] | null;
		rolling: boolean;
	} = $props();
</script>

<div
	class="dice-tray flex items-center justify-center gap-3 rounded-lg border border-[var(--border-strong)] bg-[var(--background)] px-4 py-3 shadow-[inset_0_2px_10px_rgba(0,0,0,0.7)]"
	data-roll={values ? `${values[0]},${values[1]}` : ''}
>
	{#each [0, 1] as i (i)}
		<div class="dice-scene">
			<div
				class="dice-cube"
				class:tumble={rolling}
				data-die={i + 1}
				data-value={values?.[i] ?? ''}
				style="transform: {rolling ? 'none' : (FACE_ROTATIONS[values?.[i] ?? 1] ?? '')};"
			>
				{#each [1, 2, 3, 4, 5, 6] as face (face)}
					<div class="dice-face" style="transform: {FACE_PLACEMENT[face] ?? ''};">
						<div class="grid h-full w-full grid-cols-3 grid-rows-3 p-[18%]">
							{#each [0, 1, 2, 3, 4, 5, 6, 7, 8] as cell (cell)}
								<span class="flex items-center justify-center">
									{#if (PIPS[face] ?? []).includes(cell)}
										<span
											class="block h-[70%] w-[70%] rounded-full"
											style="background: {face === 1 ? 'var(--signal-amber)' : 'var(--signal-ion)'}"
										></span>
									{/if}
								</span>
							{/each}
						</div>
					</div>
				{/each}
			</div>
		</div>
	{/each}
	{#if values}
		<span class="font-mono text-lg font-bold tabular-nums text-[var(--signal-ion)]">
			{values[0]}+{values[1]}<span class="text-[var(--micro-foreground)]">={values[0] + values[1]}</span>
		</span>
	{/if}
</div>

<style>
	.dice-scene {
		--die-size: 22px;
		perspective: 300px;
		width: calc(var(--die-size) * 2);
		height: calc(var(--die-size) * 2);
	}
	.dice-cube {
		position: relative;
		width: 100%;
		height: 100%;
		transform-style: preserve-3d;
		transition: transform 320ms cubic-bezier(0.2, 0.9, 0.3, 1.2);
	}
	.dice-cube.tumble {
		animation: dice-tumble 750ms ease-in-out;
		transition: none;
	}
	.dice-face {
		position: absolute;
		inset: 0;
		backface-visibility: hidden;
		border: 1px solid var(--border-strong);
		border-radius: 8px;
		background: linear-gradient(145deg, #16233b, #0a101d);
		box-shadow: inset 0 1px 0 rgba(233, 238, 251, 0.12);
	}
	@keyframes dice-tumble {
		0% {
			transform: rotateX(0deg) rotateY(0deg) rotateZ(0deg) translateY(0);
		}
		25% {
			transform: rotateX(420deg) rotateY(180deg) rotateZ(40deg) translateY(-10px);
		}
		50% {
			transform: rotateX(720deg) rotateY(420deg) rotateZ(-30deg) translateY(0);
		}
		75% {
			transform: rotateX(1020deg) rotateY(720deg) rotateZ(20deg) translateY(-6px);
		}
		100% {
			transform: rotateX(1260deg) rotateY(1080deg) rotateZ(0deg) translateY(0);
		}
	}
	@media (max-width: 639px) {
		.dice-scene {
			--die-size: 17px;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.dice-cube {
			transition: none;
		}
		.dice-cube.tumble {
			animation: none;
		}
	}
</style>
