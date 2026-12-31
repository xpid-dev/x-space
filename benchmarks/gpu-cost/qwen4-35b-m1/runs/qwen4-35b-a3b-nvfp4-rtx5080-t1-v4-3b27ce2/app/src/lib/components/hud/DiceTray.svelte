<script lang="ts">
	/**
	 * Recessed tactical dice tray: two 3D cubes inside a dark bezel with a
	 * mono total badge that locks in after the tumble settles.
	 */
	import type { DieValue } from '$lib/engine/types';

	import DiceCube from './DiceCube.svelte';

	let {
		faces,
		phase,
		tumbleKey,
		durationMs,
	}: {
		faces: readonly [DieValue, DieValue] | null;
		phase: 'idle' | 'tumbling' | 'settled';
		tumbleKey: number;
		durationMs: number;
	} = $props();

	// Standby faces before the first roll of a match.
	const dieA = $derived<DieValue>(faces ? faces[0] : 5);
	const dieB = $derived<DieValue>(faces ? faces[1] : 2);
	const total = $derived(faces ? faces[0] + faces[1] : null);
	const tumbling = $derived(phase === 'tumbling');
</script>

<div class="dice-tray" data-dice-phase={phase}>
	<div class="tray-bezel" aria-hidden="true"></div>
	<div class="tray-cubes">
		<DiceCube face={dieA} tumbling={tumbling} tumbleKey={tumbleKey} durationMs={durationMs} />
		<DiceCube face={dieB} tumbling={tumbling} tumbleKey={tumbleKey} durationMs={durationMs} />
	</div>
	<div class="tray-badge" data-dice-total={total ?? ''}>
		{phase === 'settled' && total !== null ? `TOTAL ${total}` : 'STANDBY'}
	</div>
</div>

<style>
	.dice-tray {
		position: relative;
		--dice-size: 50px;
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 8px;
		padding: 14px 18px 10px;
		border-radius: 10px;
		background:
			radial-gradient(90% 80% at 50% 20%, rgba(75, 225, 255, 0.05), rgba(6, 10, 19, 0) 60%),
			color-mix(in srgb, var(--background) 82%, var(--card));
		border: 1px solid var(--border-strong);
		box-shadow:
			inset 0 2px 10px rgba(0, 0, 0, 0.7),
			inset 0 -1px 0 rgba(233, 238, 251, 0.06),
			0 1px 0 rgba(233, 238, 251, 0.05);
	}

	@media (max-width: 640px) {
		.dice-tray {
			--dice-size: 40px;
			padding: 10px 14px 8px;
		}
	}

	.tray-bezel {
		position: absolute;
		inset: 4px;
		border-radius: 8px;
		border: 1px solid color-mix(in srgb, var(--signal-ion) 14%, transparent);
		pointer-events: none;
		background-image: repeating-linear-gradient(
			0deg,
			rgba(233, 238, 251, 0.025) 0px,
			rgba(233, 238, 251, 0.025) 1px,
			transparent 1px,
			transparent 7px
		);
	}

	.tray-cubes {
		position: relative;
		display: flex;
		gap: 18px;
		perspective: 460px;
		padding: 4px 6px;
	}

	.tray-badge {
		font-family: var(--font-mono);
		font-variant-numeric: tabular-nums;
		font-size: 11px;
		font-weight: 600;
		letter-spacing: 0.14em;
		color: var(--signal-amber);
		text-shadow: 0 0 8px rgba(255, 184, 77, 0.4);
	}
</style>