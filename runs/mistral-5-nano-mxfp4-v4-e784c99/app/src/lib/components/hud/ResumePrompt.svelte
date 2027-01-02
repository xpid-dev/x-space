<script lang="ts">
	import { Button } from '$lib/components/ui/button';
	import { Dialog, DialogContent, DialogDescription, DialogTitle } from '$lib/components/ui/dialog';
	import type { GameState } from '$lib/engine/types';

	let { state, onResume, onNewGame }: {
		state: GameState;
		onResume: () => void;
		onNewGame: () => void;
	} = $props();
</script>

<Dialog open={true} onOpenChange={() => undefined}>
	<DialogContent
		showClose={false}
		class="resume-dialog"
		data-resume-prompt
		escapeKeydownBehavior="ignore"
		interactOutsideBehavior="ignore"
	>
		<div class="resume-kicker">CASSINI OPERATIONS · LOCAL SAVE</div>
		<DialogTitle>MISSION SAVE FOUND</DialogTitle>
		<DialogDescription>
			A flight deck is waiting. Resume the exact saved turn or begin a new mission.
		</DialogDescription>
		<div class="save-telemetry">
			<span>ROUND <b>{state.round}</b></span>
			<span>PILOTS <b>{state.players.length}</b></span>
			<span>PHASE <b>{state.phase.toUpperCase()}</b></span>
		</div>
		<div class="resume-actions">
			<Button onclick={onResume}>RESUME GAME</Button>
			<Button variant="outline" onclick={onNewGame}>START NEW GAME</Button>
		</div>
	</DialogContent>
</Dialog>

<style>
	:global(.resume-dialog) {
		width: min(480px, calc(100vw - 28px));
		padding: 24px;
		border-color: var(--border-strong);
		background: linear-gradient(155deg, var(--surface-elevated), var(--card));
		box-shadow: inset 0 1px 0 rgb(233 238 251 / 10%), 0 24px 80px rgb(0 0 0 / 70%);
	}
	.resume-kicker { color: var(--signal-ion); font-family: var(--font-mono); font-size: 9px; letter-spacing: .14em; }
	:global(.resume-dialog h2) { margin-top: 12px; font-size: 26px; }
	:global(.resume-dialog [data-dialog-description]) { color: var(--muted-foreground); line-height: 1.5; }
	.save-telemetry { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 18px; }
	.save-telemetry span { padding: 8px; border: 1px solid var(--border); color: var(--micro-foreground); font-family: var(--font-mono); font-size: 9px; }
	.save-telemetry b { color: var(--signal-mint); font-weight: 400; }
	.resume-actions { display: flex; flex-wrap: wrap; gap: 9px; margin-top: 22px; }
	.resume-actions :global(button) { min-height: 44px; flex: 1; }
	@media (max-width: 639px) { .resume-actions { flex-direction: column; } }
</style>
