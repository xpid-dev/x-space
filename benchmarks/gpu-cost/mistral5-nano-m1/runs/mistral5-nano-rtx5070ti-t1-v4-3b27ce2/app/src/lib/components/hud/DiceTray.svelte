<script lang="ts">
	import type { MotionPhase } from '$lib/choreography/types';
	import type { Dice } from '$lib/engine/types';

	let { dice, phase = 'idle' }: { dice: Dice | null; phase?: MotionPhase } = $props();

	const FACES = [1, 2, 3, 4, 5, 6] as const;
	const scenes = $derived([
		{ index: 0, value: dice?.[0] ?? 1 },
		{ index: 1, value: dice?.[1] ?? 1 },
	]);

	function faceTransform(face: number): string {
		switch (face) {
			case 1:
				return 'rotateY(0deg) translateZ(19px)';
			case 2:
				return 'rotateY(180deg) translateZ(19px)';
			case 3:
				return 'rotateY(90deg) translateZ(19px)';
			case 4:
				return 'rotateY(-90deg) translateZ(19px)';
			case 5:
				return 'rotateX(90deg) translateZ(19px)';
			case 6:
				return 'rotateX(-90deg) translateZ(19px)';
			default:
				throw new RangeError(`Invalid die face: ${face}`);
		}
	}

	function totalLabel(): string {
		if (!dice || phase === 'dice' || phase === 'settle') return '—';
		return String(dice[0] + dice[1]);
	}

	function cubeTransform(value: number): string {
		switch (value) {
			case 1:
				return 'rotateX(0deg) rotateY(0deg)';
			case 2:
				return 'rotateX(0deg) rotateY(180deg)';
			case 3:
				return 'rotateX(0deg) rotateY(-90deg)';
			case 4:
				return 'rotateX(0deg) rotateY(90deg)';
			case 5:
				return 'rotateX(-90deg) rotateY(0deg)';
			case 6:
				return 'rotateX(90deg) rotateY(0deg)';
			default:
				throw new RangeError(`Invalid die value: ${value}`);
		}
	}
</script>

<div class="dice-tray" role="group" aria-label="Tactical dice tray">
	<div class="tray-label"><span>{dice ? '2D6' : 'STANDBY'}</span><span>FLIGHT COMPUTER</span></div>
	<div class="dice-scenes">
		{#each scenes as scene (scene.index)}
			<div class="die-scene">
				<div
					class="die-cube"
					class:tumbling={phase === 'dice'}
					class:settling={phase === 'settle'}
					style={`--cube-transform: ${cubeTransform(scene.value)}`}
					data-die={scene.index + 1}
				>
					{#each FACES as face (face)}
						<div class="die-face" style={`transform: ${faceTransform(face)}`} data-face={face}>
							<span>{face}</span><i></i>
						</div>
					{/each}
				</div>
			</div>
		{/each}
	</div>
	<div class="dice-total"><span>TOTAL</span><strong>{totalLabel()}</strong></div>
</div>

<style>
	.dice-tray { position: relative; display: grid; grid-template-columns: 1fr auto; grid-template-rows: auto 1fr; align-items: center; gap: 4px 8px; min-height: 92px; padding: 8px; border: 1px solid var(--border-strong); border-radius: 6px; background: radial-gradient(circle at 50% 40%, var(--surface-bezel), var(--background) 75%); box-shadow: inset 0 3px 12px rgb(0 0 0 / 65%); }
	.tray-label { grid-column: 1 / -1; display: flex; justify-content: space-between; font-family: var(--font-mono); font-size: 8px; letter-spacing: .12em; color: var(--micro-foreground); }
	.tray-label span:first-child { color: var(--primary); }
	.dice-scenes { display: flex; gap: 10px; align-items: center; padding-left: 4px; }
	.die-scene { width: 48px; height: 48px; display: grid; place-items: center; perspective: 180px; }
	.die-cube { position: relative; width: 38px; height: 38px; transform: var(--cube-transform); transform-style: preserve-3d; }
	.die-cube.tumbling { animation: dice-tumble 650ms cubic-bezier(.2,.7,.3,1) both; }
	.die-cube.settling { animation: dice-lock 180ms ease-out both; }
	.die-face { position: absolute; inset: 0; display: grid; place-items: center; border: 1px solid #41516b; border-radius: 5px; background: linear-gradient(145deg, #26364f, #0b1320); box-shadow: inset 0 1px rgb(233 238 251 / 16%), inset 0 -4px 8px rgb(0 0 0 / 45%); backface-visibility: hidden; color: var(--foreground); font-family: var(--font-mono); font-size: 17px; font-weight: 700; }
	.die-face i { position: absolute; right: 5px; bottom: 5px; width: 4px; height: 4px; border-radius: 50%; background: var(--signal-amber); box-shadow: 0 0 4px var(--signal-amber); }
	.dice-total { display: flex; flex-direction: column; align-items: flex-end; padding-right: 3px; font-family: var(--font-mono); color: var(--muted-foreground); }
	.dice-total span { font-size: 8px; letter-spacing: .14em; }
	.dice-total strong { color: var(--primary); font-size: 25px; line-height: 1; font-variant-numeric: tabular-nums; }
	@keyframes dice-tumble { 0% { transform: rotateX(0) rotateY(0) rotateZ(0) translateZ(0); } 35% { transform: rotateX(210deg) rotateY(160deg) rotateZ(18deg) translateZ(12px); } 70% { transform: rotateX(430deg) rotateY(310deg) rotateZ(-12deg) translateZ(5px); } 100% { transform: var(--cube-transform); } }
	@keyframes dice-lock { 0% { transform: var(--cube-transform) scale(1.12); } 100% { transform: var(--cube-transform) scale(1); } }
	@media (prefers-reduced-motion: reduce) {
		.die-cube.tumbling, .die-cube.settling { animation: none; }
	}
</style>
