<script lang="ts">
	import type { DieFace } from '$lib/engine/types';

	let { value, tumbling, label }: { value: DieFace; tumbling: boolean; label: string } = $props();
	const faces = [1, 2, 3, 4, 5, 6] as const;
	const finalRotations: Record<DieFace, string> = {
		1: 'rotateX(0deg) rotateY(0deg)',
		2: 'rotateX(0deg) rotateY(-90deg)',
		3: 'rotateX(0deg) rotateY(180deg)',
		4: 'rotateX(0deg) rotateY(90deg)',
		5: 'rotateX(-90deg) rotateY(0deg)',
		6: 'rotateX(90deg) rotateY(0deg)',
	};
</script>

<div class="dice-unit">
	<div
		class={`dice-cube ${tumbling ? 'is-tumbling' : ''}`}
		style:--final-transform={finalRotations[value]}
		data-die={label}
		data-value={value}
		role="img"
		aria-label={`${label} die showing ${value}`}
	>
		{#each faces as face (face)}
			<div class={`cube-face cube-face-${face}`}>
				<span class="face-number">{face}</span>
				<span class="face-serial">D{face}</span>
			</div>
		{/each}
	</div>
</div>

<style>
	.dice-unit { width: 48px; height: 48px; perspective: 240px; }
	.dice-cube { position: relative; width: 48px; height: 48px; transform: var(--final-transform); transform-style: preserve-3d; transition: transform 180ms cubic-bezier(0.2, 0.8, 0.2, 1); }
	.dice-cube.is-tumbling { animation: dice-tumble 650ms cubic-bezier(0.15, 0.75, 0.25, 1) both; }
	.cube-face { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; border: 1px solid var(--border-strong); border-radius: 5px; background: linear-gradient(145deg, var(--surface-bezel), var(--card)); box-shadow: inset 0 1px 0 rgb(233 238 251 / 14%), inset 0 -5px 10px rgb(0 0 0 / 35%); backface-visibility: hidden; color: var(--signal-amber); }
	.cube-face-1 { transform: translateZ(24px); }
	.cube-face-2 { transform: rotateY(90deg) translateZ(24px); }
	.cube-face-3 { transform: rotateY(180deg) translateZ(24px); }
	.cube-face-4 { transform: rotateY(-90deg) translateZ(24px); }
	.cube-face-5 { transform: rotateX(90deg) translateZ(24px); }
	.cube-face-6 { transform: rotateX(-90deg) translateZ(24px); }
	.face-number { font: 700 23px/1 var(--font-mono); text-shadow: 0 0 6px rgb(255 184 77 / 35%); }
	.face-serial { margin-top: 4px; color: var(--micro-foreground); font: 500 7px/1 var(--font-mono); letter-spacing: 0.12em; }
	@keyframes dice-tumble {
		0% { transform: rotateX(0) rotateY(0) rotateZ(0) translateZ(0); }
		25% { transform: rotateX(190deg) rotateY(125deg) rotateZ(24deg) translateZ(16px); }
		50% { transform: rotateX(370deg) rotateY(285deg) rotateZ(-18deg) translateZ(22px); }
		75% { transform: rotateX(570deg) rotateY(430deg) rotateZ(12deg) translateZ(8px); }
		100% { transform: var(--final-transform) rotateX(720deg) rotateY(720deg) rotateZ(0) translateZ(0); }
	}
	@media (prefers-reduced-motion: reduce) {
		.dice-cube, .dice-cube.is-tumbling { animation: none; transition: none; }
	}
</style>
