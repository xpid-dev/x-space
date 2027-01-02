<script lang="ts">
	import { Button } from '$lib/components/ui/button';
	import type { Player } from '$lib/engine/types';

	let { player, onDismiss }: { player: Player; onDismiss: () => void } = $props();
</script>

<aside
	class="decision-handoff"
	style={`--livery: ${player.livery};`}
	role="status"
	aria-live="polite"
	data-decision-handoff
	data-turn-handoff={player.id}
>
	<div><span>HOTSEAT HANDOFF</span><strong>{player.name} · YOUR DECISION</strong></div>
	<Button variant="ghost" aria-label="Dismiss turn handoff" onclick={onDismiss}>DISMISS</Button>
</aside>

<style>
	.decision-handoff { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin: 12px 0; padding: 8px 10px; border: 1px solid color-mix(in srgb, var(--livery) 65%, var(--border-strong)); border-left: 3px solid var(--livery); background: rgb(6 10 19 / 55%); }
	.decision-handoff div { display: flex; flex-direction: column; gap: 3px; min-width: 0; }
	.decision-handoff span { color: var(--micro-foreground); font: 8px var(--font-mono); letter-spacing: .1em; }
	.decision-handoff strong { color: var(--livery); font-size: 14px; }
	.decision-handoff :global(button) { flex: 0 0 auto; min-width: 44px; min-height: 44px; color: var(--muted-foreground); font: 9px var(--font-mono); }
</style>
