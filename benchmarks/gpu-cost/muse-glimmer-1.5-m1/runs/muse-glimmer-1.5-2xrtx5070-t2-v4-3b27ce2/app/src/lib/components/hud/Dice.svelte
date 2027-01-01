<script lang="ts">
	import { PIPS, faceTransformCss, settleTransformCss } from "$lib/dice-faces.js";

	interface Props {
		dice: [number, number] | null;
		rolling: boolean;
	}

	let { dice, rolling }: Props = $props();

	function cubeStyle(value: number, rolling: boolean): string {
		if (rolling) return "animation: tumble 700ms cubic-bezier(0.3, 0.7, 0.4, 1) forwards;";
		return `transform: ${settleTransformCss(value)}; transition: transform 180ms ease-out;`;
	}
</script>

<div class="tray" aria-live="polite">
	{#each [0, 1] as slot (slot)}
		<div class="cube-wrap">
			<div class="cube" style={cubeStyle(dice?.[slot] ?? 1, rolling)} data-face={dice?.[slot] ?? 1}>
				{#each [1, 2, 3, 4, 5, 6] as face (face)}
					<div class="face" style="transform: {faceTransformCss(face)}">
						<div class="pips">
							{#each PIPS[face] ?? [] as pip (pip.join(','))}
								<span class="pip" style="grid-column: {pip[0] + 1}; grid-row: {pip[1] + 1}"></span>
							{/each}
						</div>
					</div>
				{/each}
			</div>
		</div>
	{/each}
	{#if dice}
		<div class="total" data-dice-total={dice[0] + dice[1]}>TOTAL {dice[0] + dice[1]}</div>
	{/if}
</div>

<style>
	.tray {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 14px;
		padding: 12px;
		background: #05090f;
		border: 1px solid var(--border);
		border-radius: 8px;
		box-shadow: inset 0 2px 10px rgba(0, 0, 0, 0.8);
		perspective: 600px;
	}
	.cube-wrap {
		width: 52px;
		height: 52px;
		perspective: 600px;
	}
	.cube {
		position: relative;
		width: 52px;
		height: 52px;
		transform-style: preserve-3d;
	}
	.face {
		position: absolute;
		inset: 0;
		display: grid;
		place-items: center;
		background: #0e1628;
		border: 1px solid var(--border-strong);
		border-radius: 6px;
		backface-visibility: hidden;
		box-shadow: inset 0 1px 0 rgba(233, 238, 251, 0.12);
	}
	.pips {
		display: grid;
		grid-template-columns: repeat(3, 9px);
		grid-template-rows: repeat(3, 9px);
		gap: 2px;
	}
	.pip {
		width: 9px;
		height: 9px;
		border-radius: 50%;
		background: var(--signal-ion);
		box-shadow: 0 0 4px rgba(75, 225, 255, 0.7);
	}
	.total {
		font-family: var(--font-mono);
		font-weight: 700;
		font-size: 18px;
		letter-spacing: 0.1em;
		color: var(--signal-amber);
	}
	@keyframes tumble {
		0% {
			transform: rotateX(0deg) rotateY(0deg) rotateZ(0deg);
		}
		35% {
			transform: rotateX(420deg) rotateY(300deg) rotateZ(140deg);
		}
		70% {
			transform: rotateX(680deg) rotateY(620deg) rotateZ(320deg);
		}
		100% {
			transform: rotateX(720deg) rotateY(720deg) rotateZ(360deg);
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.cube {
			animation: none !important;
		}
	}
</style>
