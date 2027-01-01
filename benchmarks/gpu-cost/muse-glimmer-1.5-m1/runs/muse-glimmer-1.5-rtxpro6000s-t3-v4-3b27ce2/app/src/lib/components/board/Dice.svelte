<script lang="ts">
	import { dieTransform } from "$lib/choreography";

	let {
		values = null,
		rolling = false,
	}: { values?: [number, number] | null; rolling?: boolean } = $props();
	const FACE_CLASS: Record<number, string> = {
		1: "front",
		6: "back",
		2: "right",
		5: "left",
		3: "top",
		4: "bottom",
	};
	const PIPS: Record<number, number[][]> = {
		1: [[2, 2]],
		2: [
			[0, 0],
			[2, 2],
		],
		3: [
			[0, 0],
			[1, 1],
			[2, 2],
		],
		4: [
			[0, 0],
			[0, 2],
			[2, 0],
			[2, 2],
		],
		5: [
			[0, 0],
			[0, 2],
			[1, 1],
			[2, 0],
			[2, 2],
		],
		6: [
			[0, 0],
			[0, 1],
			[0, 2],
			[2, 0],
			[2, 1],
			[2, 2],
		],
	};
	const SHOWN: readonly [number, number] = $derived(values ?? [1, 1]);
</script>

<div class="dice-tray" role="group" aria-label="Dice tray">
	{#each [0, 1] as dieIndex (dieIndex)}
		<div
			class="die"
			class:rolling
			role="img"
			data-testid="die-{dieIndex}"
			data-value={rolling ? "" : (SHOWN[dieIndex] ?? 1)}
			aria-label={rolling ? "Die rolling" : `Die showing ${SHOWN[dieIndex] ?? 1}`}
			style="--spin: {dieIndex === 0 ? 1 : -1}; transform: {dieTransform(rolling, SHOWN[dieIndex] ?? 1)};"
		>
			{#each [1, 2, 3, 4, 5, 6] as face (face)}
				<div class="face {FACE_CLASS[face]}" aria-hidden="true">
					{#each PIPS[face] ?? [] as pip (pip.join('-'))}
						<span class="pip" style="grid-area: {(pip[0] ?? 0) + 1} / {(pip[1] ?? 0) + 1};"></span>
					{/each}
				</div>
			{/each}
		</div>
	{/each}
	<p class="total" data-testid="dice-total">
		{#if rolling}
			ROLLING…
		{:else if values}
			{values[0]} + {values[1]} = {values[0] + values[1]}
		{:else}
			AWAITING ROLL
		{/if}
	</p>
</div>

<style>
	.dice-tray {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 14px;
		padding: 12px 10px 8px;
		background: linear-gradient(180deg, #0a101d, #060a13);
		border: 1px solid var(--border);
		border-radius: 6px;
		box-shadow: inset 0 2px 10px rgba(0, 0, 0, 0.8), inset 0 1px 0 rgba(233, 238, 251, 0.06);
		perspective: 500px;
	}
	.die {
		position: relative;
		width: 46px;
		height: 46px;
		transform-style: preserve-3d;
		transition: transform 0.22s ease-out;
	}
	.die.rolling {
		animation: tumble 0.7s linear infinite;
	}
	@keyframes tumble {
		from {
			transform: rotateX(0deg) rotateY(0deg) rotateZ(0deg) translateY(0);
		}
		25% {
			transform: rotateX(200deg) rotateY(120deg) rotateZ(40deg) translateY(-9px);
		}
		50% {
			transform: rotateX(430deg) rotateY(300deg) rotateZ(-30deg) translateY(0);
		}
		75% {
			transform: rotateX(640deg) rotateY(500deg) rotateZ(25deg) translateY(-7px);
		}
		to {
			transform: rotateX(810deg) rotateY(680deg) rotateZ(0deg) translateY(0);
		}
	}
	.face {
		position: absolute;
		inset: 0;
		display: grid;
		grid-template-columns: repeat(3, 1fr);
		grid-template-rows: repeat(3, 1fr);
		padding: 7px;
		background: #111b2f;
		border: 1px solid var(--border-strong);
		border-radius: 7px;
		backface-visibility: hidden;
		box-shadow: inset 0 1px 0 rgba(233, 238, 251, 0.12);
	}
	.face.front {
		transform: translateZ(23px);
	}
	.face.back {
		transform: rotateY(180deg) translateZ(23px);
	}
	.face.right {
		transform: rotateY(90deg) translateZ(23px);
	}
	.face.left {
		transform: rotateY(-90deg) translateZ(23px);
	}
	.face.top {
		transform: rotateX(90deg) translateZ(23px);
	}
	.face.bottom {
		transform: rotateX(-90deg) translateZ(23px);
	}
	.pip {
		width: 9px;
		height: 9px;
		margin: auto;
		border-radius: 50%;
		background: var(--signal-ion);
		box-shadow: 0 0 6px rgba(75, 225, 255, 0.55);
	}
	.total {
		font-family: var(--font-mono);
		font-size: 12px;
		font-weight: 700;
		letter-spacing: 0.12em;
		color: var(--foreground);
		min-width: 118px;
		text-align: center;
		font-variant-numeric: tabular-nums;
	}
	@media (max-width: 640px) {
		.dice-tray {
			padding: 6px 10px 5px;
		}
		.die {
			width: 38px;
			height: 38px;
		}
		.total {
			min-width: 0;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.die.rolling {
			animation: none;
		}
		.die {
			transition: none;
		}
	}
</style>
