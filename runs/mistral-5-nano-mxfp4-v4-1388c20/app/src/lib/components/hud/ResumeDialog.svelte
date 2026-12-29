<script lang="ts">
	import { Button } from "$lib/components/ui/button";
	import {
		Content as DialogContent,
		Dialog,
		DialogDescription,
		DialogFooter,
		DialogHeader,
		DialogTitle,
	} from "$lib/components/ui/dialog";
	import type { SaveEnvelope } from "$lib/stores/persistence";

	let {
		save,
		onResume,
		onStartNew,
	}: {
		save: SaveEnvelope;
		onResume: () => void;
		onStartNew: () => void;
	} = $props();

	const playerCount = $derived(save.state.players.length);
	const round = $derived(save.state.round);
</script>

<Dialog open={true} onOpenChange={() => undefined}>
	<DialogContent
		showClose={false}
		class="resume-dialog"
		data-testid="resume-dialog"
		escapeKeydownBehavior="ignore"
		interactOutsideBehavior="ignore"
	>
		<DialogHeader>
			<DialogTitle>Resume your mission?</DialogTitle>
			<DialogDescription>
				A saved {playerCount}-player match is waiting at round {round + 1}. Continue the exact turn,
				including any pending decision.
			</DialogDescription>
		</DialogHeader>
		<div class="resume-facts">
			<span>Save schema <strong>v{save.schemaVersion}</strong></span>
			<span>Local only <strong>No account required</strong></span>
		</div>
		<DialogFooter>
			<Button class="resume-action" data-testid="start-new-game" variant="outline" onclick={onStartNew}>Start New Game</Button>
			<Button class="resume-action" data-testid="resume-game" onclick={onResume}>Resume Game</Button>
		</DialogFooter>
	</DialogContent>
</Dialog>

<style>
	:global(.resume-dialog) {
		border-color: color-mix(in oklab, var(--primary) 45%, var(--border));
		background: var(--card);
	}

	:global(.resume-facts) {
		display: grid;
		gap: 8px;
		padding: 12px;
		border: 1px solid var(--border);
		border-radius: 10px;
		color: var(--muted-foreground);
		font-size: 12px;
	}

	:global(.resume-facts strong) {
		color: var(--foreground);
	}

	:global(.resume-action) {
		min-height: 44px;
	}
</style>
