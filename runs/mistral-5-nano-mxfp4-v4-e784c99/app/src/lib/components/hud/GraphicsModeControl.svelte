<script lang="ts">
	import type { GraphicsMode } from '$lib/stores/graphics';

	let {
		mode,
		onChange,
		disabled = false,
		disabledReason = '',
		compact = false,
	}: {
		mode: GraphicsMode;
		onChange: (mode: GraphicsMode) => void;
		disabled?: boolean;
		disabledReason?: string;
		compact?: boolean;
	} = $props();

	function toggle(): void {
		if (!disabled) onChange(mode === 'classic' ? 'enhanced' : 'classic');
	}
</script>

<button
	type="button"
	class="graphics-mode-control"
	class:compact
	role="switch"
	aria-checked={mode === 'enhanced'}
	aria-label="Graphics Mode"
	data-graphics-mode={mode}
	disabled={disabled}
	title={disabledReason || `Graphics Mode: ${mode === 'enhanced' ? 'Enhanced Visuals' : 'Classic HUD'}`}
	onclick={toggle}
>
	<span class="graphics-control-label">
		<span>GRAPHICS MODE</span>
		<strong>{compact ? (mode === 'enhanced' ? 'ENHANCED' : 'CLASSIC') : mode === 'enhanced' ? 'ENHANCED VISUALS' : 'CLASSIC HUD'}</strong>
	</span>
	<span class="graphics-track" aria-hidden="true"><span></span></span>
</button>

<style>
	.graphics-mode-control {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		width: 100%;
		min-height: 44px;
		padding: 7px 10px;
		border: 1px solid var(--border-strong);
		border-radius: 4px;
		background: rgb(6 10 19 / 55%);
		color: var(--foreground);
		cursor: pointer;
		text-align: left;
	}
	.graphics-mode-control:hover:not(:disabled) { border-color: var(--signal-ion); }
	.graphics-mode-control:focus-visible { outline: 2px solid var(--signal-ion); outline-offset: 2px; }
	.graphics-mode-control:disabled { cursor: not-allowed; opacity: .68; }
	.graphics-control-label { display: flex; flex-direction: column; gap: 3px; min-width: 0; }
	.graphics-control-label > span { color: var(--micro-foreground); font-family: var(--font-mono); font-size: 9px; letter-spacing: .12em; }
	.graphics-control-label strong { color: var(--signal-ion); font-family: var(--font-mono); font-size: 11px; font-weight: 400; letter-spacing: .04em; }
	.graphics-track { position: relative; flex: 0 0 40px; width: 40px; height: 22px; border: 1px solid var(--border-strong); border-radius: 999px; background: var(--surface-elevated); }
	.graphics-track > span { position: absolute; top: 3px; left: 3px; width: 14px; height: 14px; border-radius: 50%; background: var(--muted-foreground); transition: transform 160ms ease, background 160ms ease; }
	.graphics-mode-control[aria-checked='true'] .graphics-track { border-color: var(--signal-ion); background: rgb(75 225 255 / 18%); }
	.graphics-mode-control[aria-checked='true'] .graphics-track > span { background: var(--signal-ion); transform: translateX(18px); }
	.graphics-mode-control.compact { width: auto; min-width: 44px; height: 44px; padding: 0 8px; gap: 5px; border-color: transparent; background: transparent; }
	.graphics-mode-control.compact .graphics-control-label > span { display: none; }
	.graphics-mode-control.compact .graphics-control-label strong { font-size: 10px; white-space: nowrap; }
	.graphics-mode-control.compact .graphics-track { flex-basis: 28px; width: 28px; height: 18px; }
	.graphics-mode-control.compact .graphics-track > span { top: 2px; left: 2px; width: 12px; height: 12px; }
	.graphics-mode-control.compact[aria-checked='true'] .graphics-track > span { transform: translateX(10px); }
	@media (prefers-reduced-motion: reduce) { .graphics-track > span { transition: none; } }
</style>
