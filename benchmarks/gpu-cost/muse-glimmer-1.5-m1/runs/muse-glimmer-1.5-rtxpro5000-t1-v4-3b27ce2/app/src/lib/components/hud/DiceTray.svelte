<script lang="ts">
	import Die3D from './Die3D.svelte';

	let {
		dice,
		tumbling = false,
		reducedMotion = false,
	}: { dice: [number, number] | null; tumbling?: boolean; reducedMotion?: boolean } = $props();
</script>

<div
	class="flex items-center gap-3 rounded-lg border border-border-strong bg-black/40 px-4 py-2.5 shadow-inner"
	style="box-shadow: inset 0 3px 10px rgba(0,0,0,0.6), inset 0 1px 0 rgba(233,238,251,0.06)"
	role="group"
	aria-label="Dice tray"
>
	{#if dice}
		<Die3D face={dice[0]} {tumbling} {reducedMotion} />
		<Die3D face={dice[1]} {tumbling} {reducedMotion} />
		<span
			class="font-mono text-lg font-bold tracking-widest text-[var(--signal-ion)] tabular-nums"
			data-testid="dice-total"
		>
			{dice[0] + dice[1]}
		</span>
	{:else}
		<div class="opacity-40" aria-hidden="true">
			<Die3D face={6} {reducedMotion} />
		</div>
		<div class="opacity-40" aria-hidden="true">
			<Die3D face={1} {reducedMotion} />
		</div>
		<p class="font-mono text-[11px] tracking-[0.14em] text-[var(--micro-foreground)] uppercase">
			Awaiting roll
		</p>
	{/if}
</div>
