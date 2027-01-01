<script lang="ts">
	const PIPS: Record<number, number[]> = {
		1: [4],
		2: [0, 8],
		3: [0, 4, 8],
		4: [0, 2, 6, 8],
		5: [0, 2, 4, 6, 8],
		6: [0, 2, 3, 5, 6, 8],
	};
	// Face orientations: front 1, back 6, right 3, left 4, top 2, bottom 5.
	const FACE_TRANSFORMS: Record<number, string> = {
		1: "rotateX(0deg) rotateY(0deg)",
		2: "rotateX(-90deg)",
		3: "rotateY(-90deg)",
		4: "rotateY(90deg)",
		5: "rotateX(90deg)",
		6: "rotateY(180deg)",
	};
	const FACES = [
		{ value: 1, transform: "rotateY(0deg) translateZ(26px)" },
		{ value: 6, transform: "rotateY(180deg) translateZ(26px)" },
		{ value: 3, transform: "rotateY(90deg) translateZ(26px)" },
		{ value: 4, transform: "rotateY(-90deg) translateZ(26px)" },
		{ value: 2, transform: "rotateX(90deg) translateZ(26px)" },
		{ value: 5, transform: "rotateX(-90deg) translateZ(26px)" },
	];

	let {
		values,
		rolling = false,
		rollToken = 0,
	}: {
		values: readonly [number, number] | null;
		rolling?: boolean;
		rollToken?: number;
	} = $props();
</script>

<div class="tray" role="group" aria-label="Dice tray" aria-live="polite">
	{#each [0, 1] as i (i)}
		{#key rollToken + "-" + i}
			<div
				class="die"
				class:rolling
				style="--final: {FACE_TRANSFORMS[values?.[i] ?? 1] ?? 'rotateX(0deg) rotateY(0deg)'}"
			>
				{#each FACES as face (face.value)}
					<div class="face" style="transform: {face.transform}" aria-hidden="true">
						<div class="pips">
							{#each Array.from({ length: 9 }, (_, n) => n) as cell (cell)}
								<span class="pip" class:on={(PIPS[face.value] ?? []).includes(cell)}></span>
							{/each}
						</div>
					</div>
				{/each}
			</div>
		{/key}
	{/each}
	<div class="total" aria-live="polite">
		{#if values}
			<span class="mono">TOTAL {values[0] + values[1]}</span>
			{#if values[0] === values[1]}<span class="doubles">DOUBLES</span>{/if}
		{:else}
			<span class="mono">AWAITING ROLL</span>
		{/if}
	</div>
</div>

<style>
	.tray {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: clamp(10px, 2vw, 20px);
		perspective: 500px;
		padding: clamp(8px, 1.5vw, 14px);
		border: 1px solid var(--border);
		background:
			radial-gradient(ellipse at 50% 120%, rgba(75, 225, 255, 0.12), transparent 60%),
			var(--muted);
		box-shadow: inset 0 3px 10px rgba(0, 0, 0, 0.6);
	}
	.die {
		position: relative;
		width: 52px;
		height: 52px;
		transform-style: preserve-3d;
		transform: var(--final);
	}
	.die.rolling {
		animation: die-tumble 880ms cubic-bezier(0.2, 0.7, 0.3, 1) forwards;
	}
	.face {
		position: absolute;
		inset: 0;
		display: flex;
		align-items: center;
		justify-content: center;
		background: linear-gradient(160deg, #1c2c4a, #0e1628 70%);
		border: 1px solid var(--border-strong);
		backface-visibility: hidden;
		box-shadow: inset 0 1px 0 rgba(233, 238, 251, 0.12);
	}
	.pips {
		display: grid;
		grid-template-columns: repeat(3, 1fr);
		width: 34px;
		height: 34px;
	}
	.pip {
		width: 7px;
		height: 7px;
		border-radius: 50%;
		margin: auto;
		background: transparent;
	}
	.pip.on {
		background: var(--signal-ion);
		box-shadow: 0 0 4px rgba(75, 225, 255, 0.8);
	}
	.total {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 2px;
	}
	.mono {
		font-family: var(--font-mono);
		font-size: 13px;
		font-variant-numeric: tabular-nums;
		color: var(--signal-ion);
	}
	.doubles {
		font-family: var(--font-mono);
		font-size: 11px;
		color: var(--signal-amber);
		letter-spacing: 0.14em;
	}
	@keyframes die-tumble {
		0% {
			transform: var(--final) rotateX(0deg) rotateY(0deg) rotateZ(0deg) translateZ(0);
		}
		55% {
			transform: rotateX(540deg) rotateY(720deg) rotateZ(180deg) translateZ(14px);
		}
		80% {
			transform: var(--final);
		}
		100% {
			transform: var(--final) translateZ(0);
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.die.rolling {
			animation: none;
		}
	}
</style>
