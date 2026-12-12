<script lang="ts">
	import ShipIcon from '$lib/components/ShipIcon.svelte';
	import { Button } from '$lib/components/ui/button';
	import { getMatchResult, roundOf } from '$lib/engine/game';
	import type { GameState } from '$lib/engine/types';
	import { Pause, Play, RotateCcw } from '@lucide/svelte';
	import { cn } from '$lib/utils';

	let {
		saved,
		onResume,
		onStartNew,
	}: {
		saved: GameState;
		onResume: () => void;
		onStartNew: () => void;
	} = $props();

	const round = $derived(roundOf(saved));
	const matchOver = $derived(getMatchResult(saved) !== null);
	const alive = $derived(saved.players.filter((p) => !p.eliminated));
</script>

<div
	class="fixed inset-0 z-40 flex items-center justify-center overflow-y-auto bg-black/65 p-4 backdrop-blur-md"
	data-testid="resume-dialog"
	role="dialog"
	aria-modal="true"
	aria-labelledby="resume-dialog-title"
>
	<div class="relative w-full max-w-md rounded-2xl border border-border/60 bg-card/95 p-5 shadow-[0_0_80px_rgba(20,60,120,0.35)] sm:p-6">
		<!-- Header -->
		<div class="mb-4 flex flex-col items-center gap-2.5 text-center">
			<span class="flex size-14 items-center justify-center rounded-full bg-primary/15 text-primary shadow-[0_0_24px_rgba(34,211,238,0.3)]">
				<Pause class="size-7" aria-hidden="true" />
			</span>
			<div>
				<h2 id="resume-dialog-title" class="text-xl font-black tracking-[0.15em] text-foreground sm:text-2xl">
					RESUME MATCH?
				</h2>
				<p class="mt-1 text-xs text-muted-foreground">
					An in-progress match was found in this browser — round {round}, turn {saved.turn}.
					{#if matchOver}<span class="text-muted-foreground">The match has already ended — resuming replays the final state.</span>{/if}
				</p>
			</div>
		</div>

		<!-- Player summary -->
		<div class="flex flex-wrap justify-center gap-2">
			{#each saved.players as player (player.id)}
				<span
					class={cn(
						'flex items-center gap-1.5 rounded-lg border border-border/50 bg-secondary/40 px-2 py-1 text-xs',
						player.eliminated && 'opacity-50 grayscale',
					)}
				>
					<span class="size-2.5 rounded-full ring-1 ring-black/40" style={`background-color:${player.color}`}></span>
					<ShipIcon icon={player.icon} class="size-3 text-muted-foreground" aria-hidden="true" />
					<span class="font-semibold text-foreground">{player.name}</span>
					<span class="text-muted-foreground">Space {player.position}</span>
				</span>
			{/each}
		</div>

		{#if alive.length > 1}
			<p class="mt-2.5 text-center text-[11px] uppercase tracking-widest text-muted-foreground">
				{alive.length} ships still afloat
			</p>
		{/if}

		<!-- Actions -->
		<div class="mt-4 flex flex-col-reverse items-stretch justify-center gap-2 sm:flex-row">
			<Button
				type="button"
				variant="outline"
				class="h-11"
				onclick={onStartNew}
				data-testid="resume-start-new-button"
			>
				<RotateCcw class="size-4" aria-hidden="true" />
				Start New Game
			</Button>
			<Button
				type="button"
				class="h-11"
				onclick={onResume}
				data-testid="resume-game-button"
			>
				<Play class="size-4" aria-hidden="true" />
				Resume Game
			</Button>
		</div>
	</div>
</div>
