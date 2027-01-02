<script lang="ts">
	import type { AiSpeed } from '$lib/stores/ai';

	let { mode, onChange }: { mode: AiSpeed; onChange: (speed: AiSpeed) => void } = $props();

	function toggle(): void {
		onChange(mode === 'normal' ? 'fast' : 'normal');
	}
</script>

<button
	type="button"
	class="ai-speed-control"
	aria-label={`AI SPEED ${mode === 'normal' ? 'NORMAL' : 'FAST'}`}
	aria-pressed={mode === 'fast'}
	data-ai-speed={mode}
	title="AI turn pacing: Normal 600 ms pauses; Fast 0.4×; reduced motion is instant"
	onclick={toggle}
>
	<span>AI SPEED</span> <strong>{mode === 'normal' ? 'NORMAL' : 'FAST'}</strong>
</button>

<style>
	.ai-speed-control { display: flex; align-items: center; justify-content: center; gap: 5px; min-width: 44px; min-height: 44px; padding: 0 8px; border: 1px solid transparent; border-radius: 4px; background: transparent; color: var(--muted-foreground); cursor: pointer; font-family: var(--font-mono); }
	.ai-speed-control:hover, .ai-speed-control:focus-visible { border-color: var(--signal-ion); color: var(--signal-ion); outline: none; }
	.ai-speed-control span { font-size: 9px; letter-spacing: .08em; }
	.ai-speed-control strong { color: var(--signal-ion); font-size: 10px; font-weight: 400; }
	@media (max-width: 639px) { .ai-speed-control { width: 100%; padding: 0 6px; } }
</style>
