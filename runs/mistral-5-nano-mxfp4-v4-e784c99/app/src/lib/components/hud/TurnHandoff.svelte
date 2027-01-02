<script lang="ts">
	import { fly } from 'svelte/transition';
	import { MediaQuery } from 'svelte/reactivity';
	import ShipToken from '$lib/components/board/ShipToken.svelte';
	import { Button } from '$lib/components/ui/button';
	import type { Player } from '$lib/engine/types';

	let { player, onDismiss }: { player: Player; onDismiss: () => void } = $props();
	const reducedMotion = new MediaQuery('(prefers-reduced-motion: reduce)', false);
</script>

<aside
	class="turn-handoff"
	style={`--livery: ${player.livery};`}
	role="status"
	aria-live="polite"
	data-turn-handoff={player.id}
	in:fly={{ y: -24, duration: reducedMotion.current ? 0 : 320 }}
	out:fly={{ y: -16, duration: reducedMotion.current ? 0 : 260 }}
>
	<div class="livery-bar"></div>
	<div class="handoff-ship"><ShipToken {player} space={player.position} active context="handoff" /></div>
	<div class="handoff-copy"><span>COMMAND HANDOFF</span><strong>{player.name} · YOUR TURN</strong><small>SECTOR {String(player.position).padStart(2, '0')} · {player.credits.toLocaleString()} CR</small></div>
	<Button variant="ghost" aria-label="Dismiss turn handoff" onclick={onDismiss}>DISMISS</Button>
</aside>

<style>
	.turn-handoff { position: fixed; z-index: 40; top: 14px; left: 50%; display: flex; align-items: center; gap: 10px; width: min(520px, calc(100vw - 28px)); min-height: 58px; padding: 6px 10px; border: 1px solid color-mix(in srgb, var(--livery) 65%, var(--border-strong)); border-radius: 6px; background: linear-gradient(145deg, var(--surface-elevated), var(--card)); box-shadow: 0 12px 35px rgb(0 0 0 / 55%); translate: -50% 0; }
	.livery-bar { align-self: stretch; flex: 0 0 4px; border-radius: 2px; background: var(--livery); }
	.handoff-ship { flex: 0 0 44px; width: 44px; height: 44px; }
	.handoff-copy { display: flex; flex: 1; flex-direction: column; min-width: 0; gap: 2px; }
	.handoff-copy span, .handoff-copy small { color: var(--micro-foreground); font-family: var(--font-mono); font-size: 9px; letter-spacing: .1em; }
	.handoff-copy strong { overflow: visible; color: var(--livery); font-size: 16px; overflow-wrap: anywhere; text-overflow: clip; white-space: normal; }
	.turn-handoff :global(button) { flex: 0 0 auto; min-width: 44px; min-height: 44px; padding: 0 8px; color: var(--muted-foreground); font-family: var(--font-mono); font-size: 9px; }
	@media (max-width: 639px) { .turn-handoff { top: 8px; gap: 6px; min-height: 56px; padding: 4px 7px; } .handoff-ship { flex-basis: 38px; width: 38px; height: 38px; } .handoff-copy strong { overflow: visible; font-size: 14px; text-overflow: clip; white-space: normal; overflow-wrap: anywhere; } .handoff-copy small { font-size: 9px; } .turn-handoff :global(button) { font-size: 9px; } }
</style>
