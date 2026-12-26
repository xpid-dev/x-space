<script lang="ts">
	import { Play, PlusCircle, Clock } from "@lucide/svelte";
	import ActionDialogShell from "./action-dialog-shell.svelte";
	import { gameStore } from "$lib/stores/game.svelte";

	const save = $derived(gameStore.pendingSave);

	function formatSavedAt(timestamp: number): string {
		const seconds = Math.max(0, Math.round((Date.now() - timestamp) / 1000));
		if (seconds < 10) return "just now";
		if (seconds < 60) return `${seconds}s ago`;
		const minutes = Math.floor(seconds / 60);
		if (minutes < 60) return `${minutes}m ago`;
		const hours = Math.floor(minutes / 60);
		if (hours < 24) return `${hours}h ago`;
		return `${Math.floor(hours / 24)}d ago`;
	}
</script>

{#if save}
	<ActionDialogShell
		open={true}
		title="Resume your match?"
		description="A match was interrupted — restore it or start fresh."
		testid="resume-dialog"
		preventDismissal={true}
		onOpenChange={() => {}}
	>
		<div class="resume-shell">
			<div class="resume-meta" data-testid="resume-meta">
				<span class="resume-stat" data-testid="resume-round">Round {save.state.round}</span>
				<span class="resume-stat" data-testid="resume-players">{save.state.players.length} players</span>
				<span class="resume-stat resume-stat--muted" data-testid="resume-saved-at">
					<Clock size={11} strokeWidth={2.2} aria-hidden="true" />
					Saved {formatSavedAt(save.savedAt)}
				</span>
			</div>
			{#if save.state.winnerIndex === null}
				<p class="resume-note" data-testid="resume-active-player">
					Player {save.state.currentPlayerIndex + 1} · {save.state.players[save.state.currentPlayerIndex].name} to move
				</p>
			{/if}
			<div class="resume-buttons">
				<button
					type="button"
					class="dialog-btn dialog-btn-ghost"
					data-testid="resume-abandon-button"
					onclick={() => gameStore.abandonSave()}
				>
					<PlusCircle size={14} strokeWidth={2.4} aria-hidden="true" />
					<span>Start new game</span>
				</button>
				<button
					type="button"
					class="dialog-btn dialog-btn-primary"
					data-testid="resume-confirm-button"
					onclick={() => gameStore.resumeGame()}
				>
					<Play size={14} strokeWidth={2.4} aria-hidden="true" />
					<span>Resume match</span>
				</button>
			</div>
		</div>
	</ActionDialogShell>
{/if}
