<script lang="ts">
	import { Sparkles } from '@lucide/svelte';
	import { graphics, type GraphicsState } from '$lib/stores/graphics';
	import { Switch } from '$lib/components/ui/switch';

	let state = $state<GraphicsState>({
		storedMode: 'classic',
		reducedMotion: false,
		supportsEnhanced: false,
		effectiveMode: 'classic',
	});
	const unsubscribe = graphics.subscribe((value) => (state = value));
	$effect(() => {
		return () => unsubscribe();
	});

	const locked = $derived(state.reducedMotion || !state.supportsEnhanced);
	const label = $derived(
		state.reducedMotion
			? 'Classic HUD (reduced motion)'
			: state.effectiveMode === 'enhanced'
				? 'Enhanced Visuals'
				: 'Classic HUD',
	);
</script>

<div class="flex items-center justify-center gap-2" data-testid="graphics-mode-control">
	<span class="flex items-center gap-1 text-xs font-semibold text-slate-300">
		<Sparkles class="h-4 w-4 text-cyan-300" /> Graphics:
	</span>
	<Switch
		data-testid="graphics-toggle"
		aria-label="Enhanced Visuals"
		checked={state.storedMode === 'enhanced'}
		disabled={locked}
		onCheckedChange={(checked) => graphics.setMode(checked ? 'enhanced' : 'classic')}
	/>
	<span class="text-xs font-semibold text-slate-200" aria-live="polite">{label}</span>
</div>
