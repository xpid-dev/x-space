<script lang="ts">
	import type { Dice } from '$lib/engine/types';

	let { dice, tumbling }: { dice: Dice | null; tumbling: boolean } = $props();
	const faces = [1, 2, 3, 4, 5, 6] as const;
	const rotations: Record<number, string> = {
		1: 'rotateX(0deg) rotateY(0deg)',
		2: 'rotateX(-90deg) rotateY(0deg)',
		3: 'rotateX(0deg) rotateY(-90deg)',
		4: 'rotateX(0deg) rotateY(90deg)',
		5: 'rotateX(90deg) rotateY(0deg)',
		6: 'rotateX(0deg) rotateY(180deg)',
	};

	function rotation(value: number): string {
		return rotations[value] ?? rotations[1] ?? 'rotateX(0deg)';
	}
</script>

<div class="dice-tray" data-tumbling={tumbling ? 'true' : 'false'}>
	<div class="dice-pair" aria-label={dice ? `Dice ${dice.first} and ${dice.second}` : 'Dice awaiting roll'}>
		{#each [0, 1] as die (die)}
			{@const value = dice ? (die === 0 ? dice.first : dice.second) : 1}
			<div class="cube-scene">
				<div
					class="cube"
					class:tumbling
					style={`transform: ${tumbling ? 'rotateX(0deg) rotateY(0deg)' : rotation(value)}`}
					data-die={value}
				>
					{#each faces as face (face)}
						<div class={`cube-face face-${face}`}>
							<span>{face}</span>
							<i></i><i></i><i></i>
						</div>
					{/each}
				</div>
			</div>
		{/each}
	</div>
	<div class="total-lock" class:locked={dice !== null && !tumbling}>
		<span class="total-value">{dice ? String(dice.total).padStart(2, '0') : '--'}</span>
		<span class="total-label">TOTAL</span>
	</div>
</div>

<style>
	.dice-tray {
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 14px;
		min-height: 92px;
		padding: 10px;
		border: 1px solid var(--border-strong);
		border-radius: 7px;
		background: radial-gradient(circle at 50% 20%, rgb(75 225 255 / 7%), transparent 65%), #050a12;
		box-shadow: inset 0 4px 14px rgb(0 0 0 / 70%), inset 0 1px 0 rgb(233 238 251 / 6%);
		perspective: 420px;
	}
	.dice-pair {
		display: flex;
		gap: 13px;
		transform-style: preserve-3d;
	}
	.cube-scene {
		width: 48px;
		height: 48px;
		perspective: 240px;
	}
	.cube {
		position: relative;
		width: 48px;
		height: 48px;
		transform-style: preserve-3d;
		transition: transform 180ms cubic-bezier(.2, .8, .2, 1);
	}
	.cube.tumbling {
		animation: dice-tumble 650ms cubic-bezier(.25, .7, .25, 1) both;
	}
	.cube-face {
		position: absolute;
		display: flex;
		align-items: center;
		justify-content: center;
		width: 48px;
		height: 48px;
		border: 1px solid #2a3852;
		border-radius: 6px;
		background: linear-gradient(145deg, #1b2942, #0a101d 70%);
		box-shadow: inset 0 1px 0 rgb(233 238 251 / 15%), inset 0 -4px 8px rgb(0 0 0 / 45%);
		backface-visibility: hidden;
		color: var(--signal-amber);
		font-family: var(--font-mono);
		font-size: 21px;
		font-weight: 700;
	}
	.cube-face span { transform: translateZ(1px); }
	.cube-face i {
		position: absolute;
		bottom: 5px;
		width: 3px;
		height: 3px;
		border-radius: 50%;
		background: var(--signal-ion);
		opacity: .65;
	}
	.cube-face i:nth-of-type(1) { left: 6px; }
	.cube-face i:nth-of-type(2) { left: 50%; }
	.cube-face i:nth-of-type(3) { right: 6px; }
	.face-1 { transform: translateZ(24px); }
	.face-2 { transform: rotateX(90deg) translateZ(24px); }
	.face-3 { transform: rotateY(90deg) translateZ(24px); }
	.face-4 { transform: rotateY(-90deg) translateZ(24px); }
	.face-5 { transform: rotateX(-90deg) translateZ(24px); }
	.face-6 { transform: rotateY(180deg) translateZ(24px); }
	.total-lock {
		display: flex;
		min-width: 48px;
		flex-direction: column;
		align-items: center;
		padding-left: 12px;
		border-left: 1px solid var(--border);
		color: var(--muted-foreground);
	}
	.total-lock.locked { color: var(--signal-ion); }
	.total-value {
		font-family: var(--font-mono);
		font-size: 25px;
		font-variant-numeric: tabular-nums;
		line-height: 1;
	}
	.total-label {
		margin-top: 5px;
		font-family: var(--font-mono);
		font-size: 8px;
		letter-spacing: .16em;
	}
	@keyframes dice-tumble {
		0% { transform: rotateX(0) rotateY(0) rotateZ(0) translateZ(0); }
		35% { transform: rotateX(190deg) rotateY(125deg) rotateZ(18deg) translateZ(18px); }
		70% { transform: rotateX(410deg) rotateY(310deg) rotateZ(-12deg) translateZ(8px); }
		100% { transform: rotateX(720deg) rotateY(720deg) rotateZ(0) translateZ(0); }
	}
	@media (max-width: 599px) {
		.dice-tray { min-height: 82px; gap: 6px; padding: 6px; }
		.dice-pair { gap: 7px; }
		.cube-scene, .cube, .cube-face { width: 38px; height: 38px; }
		.cube-face { font-size: 18px; }
		.face-1 { transform: translateZ(19px); }
		.face-2 { transform: rotateX(90deg) translateZ(19px); }
		.face-3 { transform: rotateY(90deg) translateZ(19px); }
		.face-4 { transform: rotateY(-90deg) translateZ(19px); }
		.face-5 { transform: rotateX(-90deg) translateZ(19px); }
		.face-6 { transform: rotateY(180deg) translateZ(19px); }
		.total-lock { min-width: 36px; padding-left: 6px; }
		.total-value { font-size: 20px; }
		.total-label { font-size: 7px; }
	}
	@media (prefers-reduced-motion: reduce) {
		.cube, .cube.tumbling { animation: none; transition: none; }
	}
</style>
