<script lang="ts">
	import { Crown, Home } from "@lucide/svelte";
	import ActionDialogShell from "./action-dialog-shell.svelte";

	let {
		open = false,
		onOpenChange,
		winnerName,
		credits,
		properties,
		onRestart,
		onViewBoard,
	}: {
		open?: boolean;
		onOpenChange?: (open: boolean) => void;
		winnerName: string;
		credits: number;
		properties: number;
		onRestart: () => void;
		onViewBoard: () => void;
	} = $props();
</script>

<ActionDialogShell
	{open}
	{onOpenChange}
	title="Champion of the Galaxies"
	description="Only one survivor remains across the board."
	testid="victory-dialog"
>
	<div class="victory-shell">
		<span class="victory-badge">
			<Crown size={13} strokeWidth={2.4} aria-hidden="true" />
			Victory
		</span>
		<p class="victory-name" data-testid="victory-winner-name">{winnerName}</p>
		<div class="victory-stats">
			<div class="victory-stat">
				<strong data-testid="victory-credits">{credits}</strong>
				<span>CR</span>
			</div>
			<div class="victory-stat">
				<strong>{properties}</strong>
				<span>Properties</span>
			</div>
		</div>
		<div class="victory-buttons">
			<button class="dialog-btn dialog-btn-ghost" data-testid="victory-view-board-button" onclick={onViewBoard}>
				<Home size={14} strokeWidth={2.4} aria-hidden="true" />
				<span>View board</span>
			</button>
			<button class="dialog-btn dialog-btn-primary" data-testid="victory-restart-button" onclick={onRestart}>
				<Crown size={14} strokeWidth={2.4} aria-hidden="true" />
				<span>New game</span>
			</button>
		</div>
	</div>
</ActionDialogShell>
