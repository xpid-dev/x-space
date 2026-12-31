<script lang="ts">
	import type { Die, DiceRoll } from '$lib/engine/types';

	let {
		dice,
		rolling = false,
		busy = false,
	}: { dice: DiceRoll | null; rolling?: boolean; busy?: boolean } = $props();
	const faces = [1, 2, 3, 4, 5, 6] as const;

	function faceTransform(value: Die): string {
		switch (value) {
			case 1:
				return 'translateZ(21px)';
			case 2:
				return 'rotateY(90deg) translateZ(21px)';
			case 3:
				return 'rotateY(-90deg) translateZ(21px)';
			case 4:
				return 'rotateX(90deg) translateZ(21px)';
			case 5:
				return 'rotateX(-90deg) translateZ(21px)';
			case 6:
				return 'rotateY(180deg) translateZ(21px)';
		}
	}

	function cubeRotation(value: Die): string {
		switch (value) {
			case 1:
				return 'rotateX(0deg) rotateY(0deg)';
			case 2:
				return 'rotateX(0deg) rotateY(-90deg)';
			case 3:
				return 'rotateX(0deg) rotateY(90deg)';
			case 4:
				return 'rotateX(-90deg) rotateY(0deg)';
			case 5:
				return 'rotateX(90deg) rotateY(0deg)';
			case 6:
				return 'rotateX(0deg) rotateY(180deg)';
		}
	}
</script>

<div
	class="dice-tray"
	class:is-rolling={rolling}
	data-dice={dice ? `${dice.a}-${dice.b}` : 'pending'}
	data-rolling={rolling}
	aria-label={dice ? `Dice showing ${dice.a} and ${dice.b}` : 'Dice awaiting roll'}
>
	<div class="tray-label"><span>2D6 / FLIGHT COMPUTER</span><strong>{dice ? dice.a + dice.b : '—'}</strong></div>
	<div class="dice-cubes">
		{#each [dice?.a ?? null, dice?.b ?? null] as value, index (index)}
			<div class="die-scene">
				{#if value}
					<div class="die-cube" style={`transform: ${cubeRotation(value)}`}>
						{#each faces as face (face)}
							<div class="die-face" data-face={face} style={`transform: ${faceTransform(face)}`}>
								<span>{face}</span>
							</div>
						{/each}
					</div>
				{:else}
					<div class="die-placeholder" aria-hidden="true">?</div>
				{/if}
			</div>
		{/each}
	</div>
	<div class="tray-status">{rolling ? 'TUMBLING…' : busy ? 'IN FLIGHT' : dice ? 'LOCKED / READY' : 'AWAITING ROLL'}</div>
</div>

<style>
	.dice-tray {
		position: relative;
		display: grid;
		grid-template-columns: 1fr auto;
		align-items: center;
		gap: 0.35rem;
		min-height: 6.5rem;
		padding: 0.55rem 0.7rem;
		overflow: hidden;
		border: 1px solid var(--border-strong);
		background: radial-gradient(circle at 50% 40%, #14243a, #050a12 72%);
		box-shadow: inset 0 5px 16px rgba(0, 0, 0, 0.7), 0 1px rgba(233, 238, 251, 0.06);
		perspective: 500px;
	}
	.tray-label,
	.tray-status {
		font-family: var(--font-mono);
		font-size: 0.54rem;
		letter-spacing: 0.1em;
		color: var(--muted-foreground);
	}
	.tray-label {
		display: flex;
		flex-direction: column;
		gap: 0.35rem;
	}
	.tray-label strong {
		color: var(--signal-ion);
		font-size: 1.5rem;
		font-weight: 400;
	}
	.dice-cubes {
		display: flex;
		gap: 0.65rem;
		padding: 0.35rem;
	}
	.die-scene {
		width: 42px;
		height: 42px;
		perspective: 180px;
	}
	.die-cube {
		position: relative;
		width: 42px;
		height: 42px;
		transform-style: preserve-3d;
		transition: transform 220ms cubic-bezier(0.2, 0.8, 0.2, 1);
	}
	.die-face {
		position: absolute;
		inset: 0;
		display: grid;
		place-items: center;
		backface-visibility: hidden;
		border: 1px solid #385069;
		background: linear-gradient(135deg, #1c2c42, #080e19);
		box-shadow: inset 0 1px rgba(233, 238, 251, 0.16), inset 0 -4px 8px rgba(0, 0, 0, 0.45);
		color: var(--signal-ion);
		font-family: var(--font-mono);
		font-size: 1.1rem;
	}
	.die-face:nth-child(2n) {
		color: var(--signal-amber);
	}
	.die-placeholder {
		display: grid;
		place-items: center;
		width: 42px;
		height: 42px;
		border: 1px dashed var(--border-strong);
		background: rgba(5, 10, 18, 0.65);
		color: var(--micro-foreground);
		font-family: var(--font-mono);
		font-size: 1.1rem;
	}
	.tray-status {
		grid-column: 1 / -1;
		text-align: right;
		color: var(--signal-mint);
	}
	.is-rolling .die-cube {
		animation: dice-tumble 650ms cubic-bezier(0.45, 0.05, 0.55, 0.95) infinite;
	}
	.is-rolling .tray-status {
		color: var(--signal-amber);
	}
	@keyframes dice-tumble {
		0% { transform: rotateX(0deg) rotateY(0deg) rotateZ(0deg) translateZ(0); }
		25% { transform: rotateX(190deg) rotateY(125deg) rotateZ(35deg) translateZ(18px); }
		50% { transform: rotateX(370deg) rotateY(265deg) rotateZ(-30deg) translateZ(5px); }
		75% { transform: rotateX(510deg) rotateY(390deg) rotateZ(20deg) translateZ(14px); }
		100% { transform: rotateX(720deg) rotateY(540deg) rotateZ(0deg) translateZ(0); }
	}

@media (prefers-reduced-motion: reduce) {
	.is-rolling .die-cube {
		animation: none;
	}
	.die-cube {
		transition: none;
	}
}
</style>
