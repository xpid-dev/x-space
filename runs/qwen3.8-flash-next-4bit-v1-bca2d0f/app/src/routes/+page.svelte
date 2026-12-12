<script lang="ts">
	import { MediaQuery } from 'svelte/reactivity';
	import { Board } from '$lib/components/board';
	import { CommandDeck, SetupConsole } from '$lib/components/hud';
	import { tokenSlotsMap } from '$lib/engine/placement';
	import { locationName } from '$lib/format';
	import { createGameSession, readHandedSession, type MatchConfig } from '$lib/stores/game.svelte';
	import { defaultVisuals } from '$lib/stores/graphics.svelte';

	/**
	 * The session is created once per page load (the engine is pure and knows
	 * nothing about Svelte). A session handed to the harness (a dice script, or
	 * a fixed seed) replays identically, which is what keeps the Playwright
	 * suite deterministic; a real session picks up wherever the auto-save shelf
	 * left the last match — or opens the setup console if there is no saved
	 * match to speak of.
	 */
	const session = readHandedSession() ?? createGameSession();

	const tokens = $derived(tokenSlotsMap(session.state));

	/**
	 * What this browser is *allowed* to paint behind the board, and for how long.
	 * Detected once per load from the platform's own evidence (reduced motion, core
	 * count, memory, the renderer it actually handed out), remembered from the last time
	 * it was told, and flipped mid-game by the Command Deck's Graphics Mode switch —
	 * which is decoration all the way down and so can come and go without a single
	 * credit, card or marker noticing.
	 */
	const visuals = defaultVisuals();

	/**
	 * On desktop the deck floats in the empty middle of the board; below a
	 * 64 rem window it reflows into a band under the ring, where there is always
	 * room for it — the two branches mount one panel, never two at a time.
	 */
	const wideDeck = new MediaQuery('(min-width: 64rem)');

	/**
	 * A handed-over session (a replay, or the browser suite) has already been
	 * configured, so it goes straight to the board. A real visitor with a saved
	 * match is asked whether to fly it again; without one, the setup console
	 * opens instead.
	 */
	let setting = $state(!session.skippedSetup && !session.resumed);

	/**
	 * While `true`, the stage dims under the resume prompt. A resumed match
	 * would otherwise start playing itself the moment the tab reopens: whoever
	 * is back at the keyboard deserves to say so first. Dismissing the prompt
	 * (either button, or Escape) means "carry on" — nothing behind it is
	 * blocked, so the Inspector and the board stay clickable underneath.
	 */
	let prompting = $state(session.resumed);

	function onresume(): void {
		prompting = false;
	}

	function onnewgame(): void {
		prompting = false;
		// Deal a fresh match (this also retires the abandoned auto-save), and
		// drop the crew at the setup console to pick crews and rules.
		session.restart();
		setting = true;
	}

	function onstart(config: MatchConfig): void {
		session.startMatch(config);
		setting = false;
	}
</script>

<svelte:window
	onkeydown={(e) => {
		if (prompting && e.key === 'Escape') onresume();
	}}
/>

{#if setting}
	<main class="stage" data-testid="setup-view" data-phase="setup">
		<SetupConsole class="min-h-0 flex-1" {session} {onstart} />
	</main>
{:else}
	<main class="stage" data-testid="stage" data-phase={session.state.phase}>
		<div class="board-area" data-testid="board-area">
			<Board {tokens} state={session.state} {visuals}>
				{#if wideDeck.current}
					{@render deck()}
				{/if}
			</Board>
		</div>

		{#if !wideDeck.current}
			<section class="hud-area" aria-label="Command deck">{@render deck()}</section>
		{/if}

		{#if prompting}
			<div class="resume-scrim" aria-hidden="true" data-testid="resume-scrim"></div>
			<div
				class="resume-prompt"
				role="dialog"
				aria-labelledby="resume-title"
				data-testid="resume-prompt"
			>
				<section class="resume-card">
					<h2 id="resume-title" class="text-[0.8rem] font-semibold uppercase tracking-[0.14em]">
						A flight is still airborne
					</h2>
					<p class="mt-1 text-[0.625rem] leading-snug text-muted-foreground">
						Round {session.state.round} · Turn {session.state.turn} ·
						{#if session.activeShip !== undefined}
							{session.activeShip.id} {session.activeShip.name} over
							{locationName(session.activeShip)}.
						{:else}
							No ship holds the die.
						{/if}
					</p>
					<div class="mt-2 flex flex-wrap items-center justify-end gap-2">
						<button
							type="button"
							class="text-[0.5625rem] uppercase tracking-[0.14em] text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
							data-action="start-new"
							onclick={onnewgame}
						>
							Start New Game
						</button>
						<button
							type="button"
							data-action="resume"
							class="border border-primary/50 bg-primary/15 px-2.5 py-1 text-[0.5625rem] font-semibold uppercase tracking-[0.14em] text-primary hover:bg-primary/25"
							onclick={onresume}
						>
							Resume Game
						</button>
					</div>
				</section>
			</div>
		{/if}
	</main>
{/if}

{#snippet deck()}
	<div class="deck-stack">
		<CommandDeck {session} {visuals} onsetup={() => (setting = true)} />
	</div>
{/snippet}
