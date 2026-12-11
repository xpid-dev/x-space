<script lang="ts">
	import Play from '@lucide/svelte/icons/play';
	import Rocket from '@lucide/svelte/icons/rocket';
	import { Button } from '$lib/components/ui/button';
	import {
		Content,
		Description,
		Footer,
		Header,
		Root as Dialog,
		Title,
	} from '$lib/components/ui/dialog';
	import { getSpace } from '$lib/engine/board';
	import {
		gameState,
		resumeCandidate,
		resumePrompt,
		resumeSavedGameAction,
		startNewFromPrompt,
	} from '$lib/stores/game.svelte';

	const open = $derived(resumePrompt());
	const saved = $derived(resumeCandidate() ?? gameState());
	const summary = $derived(
		saved.players
			.filter((player) => !player.bankrupt)
			.map((player) => `${player.name}: ${player.credits}¢ at ${getSpace(player.position).name}`)
			.join(' · ')
	);
</script>

<!-- Shown on load when a valid in-progress auto-save exists. -->
<Dialog {open} onOpenChange={() => {}}>
	<Content showClose={false} class="max-w-sm text-center" data-testid="resume-dialog">
		<div class="flex flex-col items-center gap-3 py-2">
			<span
				class="flex size-14 items-center justify-center rounded-full bg-primary/15 text-primary"
				aria-hidden="true"
			>
				<Rocket class="size-7" />
			</span>
			<Title class="text-xl tracking-tight uppercase">Mission in progress</Title>
			<Description class="text-sm">
				A saved match from round {saved.turnNumber} was found.
				{#if summary}
					<span class="mt-1 block text-xs text-muted-foreground">{summary}</span>
				{/if}
				Resume where you left off, or launch a fresh mission?
			</Description>
		</div>
		<Footer class="sm:justify-center">
			<Button variant="outline" onclick={startNewFromPrompt} data-testid="resume-new-game-button">
				Start New Game
			</Button>
			<Button onclick={resumeSavedGameAction} data-testid="resume-load-button">
				<Play class="size-4" />
				Resume Game
			</Button>
		</Footer>
	</Content>
</Dialog>