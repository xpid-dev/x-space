<script lang="ts">
	import { DICE_HOLD_MS, DICE_TUMBLE_MS, useChoreographer } from './choreography';

	let { faces }: { faces: readonly [number, number] | null } = $props();

	const choreo = useChoreographer();
	let cubeA = $state<HTMLDivElement | undefined>();
	let cubeB = $state<HTMLDivElement | undefined>();
	let trayEl = $state<HTMLDivElement | undefined>();
	/** Total badge locks in after the tumble + settle hold (mirrors choreography). */
	let locked = $state(false);

	$effect(() => {
		if (cubeA && cubeB && trayEl) {
			choreo.registerDice([cubeA, cubeB]);
		}
	});

	$effect(() => {
		if (!faces) {
			locked = false;
			return;
		}
		if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
			locked = true;
			return;
		}
		locked = false;
		const id = window.setTimeout(() => {
			locked = true;
		}, DICE_TUMBLE_MS + DICE_HOLD_MS);
		return () => window.clearTimeout(id);
	});

	const PIPS: Record<number, readonly (readonly [number, number])[]> = {
		1: [[50, 50]],
		2: [
			[28, 28],
			[72, 72],
		],
		3: [
			[26, 26],
			[50, 50],
			[74, 74],
		],
		4: [
			[28, 28],
			[72, 28],
			[28, 72],
			[72, 72],
		],
		5: [
			[28, 28],
			[72, 28],
			[50, 50],
			[28, 72],
			[72, 72],
		],
		6: [
			[28, 24],
			[72, 24],
			[28, 50],
			[72, 50],
			[28, 76],
			[72, 76],
		],
	};

	const FACE_PLACEMENT: Record<number, string> = {
		1: 'translateZ(var(--die-half))',
		2: 'rotateX(90deg) translateZ(var(--die-half))',
		3: 'rotateY(90deg) translateZ(var(--die-half))',
		4: 'rotateY(-90deg) translateZ(var(--die-half))',
		5: 'rotateX(-90deg) translateZ(var(--die-half))',
		6: 'rotateY(180deg) translateZ(var(--die-half))',
	};

	const total = $derived(faces ? faces[0] + faces[1] : 0);
</script>

<div class="dice-tray" class:tray-idle={!faces} class:total-lock={locked} bind:this={trayEl} role="img" aria-label={faces ? `Dice showing ${faces[0]} and ${faces[1]}` : 'Dice tray'}>
	<div class="die-slot">
		<div class="die" bind:this={cubeA}>
			{#each [1, 2, 3, 4, 5, 6] as face (face)}
				<div class="die-face" style="transform: {FACE_PLACEMENT[face]};">
					{#each PIPS[face] ?? [] as pip, pipIndex (pipIndex)}
						<span class="pip" class:pip-amber={face === 1} style="left: {pip[0]}%; top: {pip[1]}%;"></span>
					{/each}
				</div>
			{/each}
		</div>
	</div>
	<div class="die-slot">
		<div class="die" bind:this={cubeB}>
			{#each [1, 2, 3, 4, 5, 6] as face (face)}
				<div class="die-face" style="transform: {FACE_PLACEMENT[face]};">
					{#each PIPS[face] ?? [] as pip, pipIndex (pipIndex)}
						<span class="pip" class:pip-amber={face === 1} style="left: {pip[0]}%; top: {pip[1]}%;"></span>
					{/each}
				</div>
			{/each}
		</div>
	</div>
	<div class="dice-total" aria-hidden="true">
		<span class="total-value">{total}</span>
		<span class="total-label">TOTAL</span>
	</div>
</div>

<style>
	.dice-tray {
		--die-size: clamp(30px, 5.2vmin, 46px);
		--die-half: calc(var(--die-size) / 2);
		position: relative;
		display: flex;
		align-items: center;
		justify-content: center;
		gap: calc(var(--die-size) * 0.42);
		padding: calc(var(--die-size) * 0.34) calc(var(--die-size) * 0.5);
		border: 1px solid var(--border-strong);
		border-radius: var(--radius-md);
		background:
			radial-gradient(120% 90% at 50% 0%, rgba(75, 225, 255, 0.05), transparent 60%),
			linear-gradient(180deg, #05080f, #0a101d);
		box-shadow:
			inset 0 3px 10px rgba(0, 0, 0, 0.75),
			inset 0 -1px 0 rgba(233, 238, 251, 0.06),
			0 1px 0 rgba(233, 238, 251, 0.04);
		perspective: 460px;
	}

	.dice-tray::before,
	.dice-tray::after {
		content: '';
		position: absolute;
		width: 9px;
		height: 9px;
		border-color: var(--signal-ion);
		border-style: solid;
		opacity: 0.55;
		pointer-events: none;
	}

	.dice-tray::before {
		top: -1px;
		left: -1px;
		border-width: 1px 0 0 1px;
	}

	.dice-tray::after {
		bottom: -1px;
		right: -1px;
		border-width: 0 1px 1px 0;
	}

	.tray-idle {
		opacity: 0.55;
	}

	.die-slot {
		width: var(--die-size);
		height: var(--die-size);
	}

	.die {
		position: relative;
		width: 100%;
		height: 100%;
		transform-style: preserve-3d;
		will-change: transform;
	}

	.die-face {
		position: absolute;
		inset: 0;
		border: 1px solid var(--border-strong);
		border-radius: calc(var(--die-size) * 0.16);
		background: linear-gradient(160deg, #16233b, #0a101d 70%);
		box-shadow: inset 0 0 6px rgba(0, 0, 0, 0.6);
		backface-visibility: hidden;
	}

	.pip {
		position: absolute;
		width: 17%;
		height: 17%;
		border-radius: 50%;
		transform: translate(-50%, -50%);
		background: var(--signal-ion);
		box-shadow: 0 0 4px rgba(75, 225, 255, 0.7);
	}

	.pip-amber {
		background: var(--signal-amber);
		box-shadow: 0 0 4px rgba(255, 184, 77, 0.7);
	}

	.dice-total {
		position: absolute;
		right: calc(var(--die-size) * -0.18);
		top: 50%;
		transform: translateY(-50%);
		display: flex;
		flex-direction: column;
		align-items: center;
		opacity: 0;
		pointer-events: none;
	}

	.dice-tray.total-lock .dice-total {
		opacity: 1;
		animation: xs-total-pop 280ms cubic-bezier(0.2, 0.9, 0.3, 1.2);
	}

	@media (prefers-reduced-motion: reduce) {
		.dice-tray.total-lock .dice-total {
			animation: none;
		}
	}

	.total-value {
		font-family: var(--font-mono);
		font-variant-numeric: tabular-nums;
		font-size: calc(var(--die-size) * 0.52);
		font-weight: 700;
		line-height: 1;
		color: var(--signal-ion);
		text-shadow: 0 0 8px rgba(75, 225, 255, 0.45);
	}

	.total-label {
		font-family: var(--font-mono);
		font-size: max(6px, calc(var(--die-size) * 0.18));
		letter-spacing: 0.14em;
		color: var(--micro-foreground);
	}
</style>
