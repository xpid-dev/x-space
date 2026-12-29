<script lang="ts">
	import { Gauge } from '@lucide/svelte';
	import { aiSpeed } from '$lib/stores/ai-speed';
	import { Button } from '$lib/components/ui/button';

	const speeds = [
		{ id: 'normal', label: 'Normal', testid: 'ai-speed-normal' },
		{ id: 'fast', label: 'Fast', testid: 'ai-speed-fast' },
	] as const;
</script>

<div class="flex items-center justify-center gap-1" role="group" aria-label="AI speed" data-testid="ai-speed-toggle">
	<Gauge class="h-4 w-4 text-cyan-300" />
	{#each speeds as speed (speed.id)}
		<Button
			variant={$aiSpeed === speed.id ? 'default' : 'ghost'}
			size="sm"
			class="min-h-11"
			aria-pressed={$aiSpeed === speed.id}
			data-testid={speed.testid}
			onclick={() => aiSpeed.setSpeed(speed.id)}
		>
			AI {speed.label}
		</Button>
	{/each}
</div>
