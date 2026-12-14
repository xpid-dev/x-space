<script lang="ts">
	import { onMount } from 'svelte';
	import BoardScreen from '$lib/components/board/BoardScreen.svelte';
	import SetupScreen from '$lib/components/setup/SetupScreen.svelte';
	import HelpScreen from '$lib/components/help/HelpScreen.svelte';
	import TurnHandoff from '$lib/components/hud/TurnHandoff.svelte';
	import GraphicsToggle from '$lib/components/hud/GraphicsToggle.svelte';
	import { sfx } from '$lib/audio/sfx';
	import { createSession } from '$lib/stores/session.svelte';
	import { graphics } from '$lib/stores/graphics.svelte';
	import { mountTestSeam, unmountTestSeam } from '$lib/stores/testSeam';
	import type { GameState } from '$lib/engine/types';

	/** One match session per page mount; the board renders only while a match exists. */
	const session = createSession();
	let game = $derived(session.game);

	/** Quiet the audio engine while the tab is hidden (restored when it returns). */
	function onVisibility(): void {
		sfx.setTabVisible(document.visibilityState === 'visible');
	}

	/**
	 * Cross-screen sound bridge: when the ACTIVE pilot's balance shifts by a
	 * meaningful amount, that transition's money cue fires (rising = credit
	 * chime, falling = debit sting). It watches the rendered snapshot, so
	 * gameplay never waits on audio — the cue scores a move already settled.
	 */
	let heardCash: string | null = null;
	$effect(() => {
		const g = game;
		if (g === null) return;
		const ev = session.moneyDelta();
		if (ev === null) return;
		const key = `${g.turn}:${g.currentPlayerIndex}:${Math.round(ev.delta)}`;
		if (key === heardCash) return;
		heardCash = key;
		if (ev.delta >= 25) sfx.play('credit');
		else if (ev.delta <= -25) sfx.play('pay');
	});

	onMount(() => {
		mountTestSeam(session); // no-ops unless the page was opened with ?e2e=1
		document.addEventListener('visibilitychange', onVisibility);
		return () => {
			unmountTestSeam();
			document.removeEventListener('visibilitychange', onVisibility);
		};
	});
</script>

{#if session.screen === 'help'}
	<main class="page-shell help-page" data-testid="page-shell" data-screen="help">
		<HelpScreen {session} {game} />
	</main>
{:else if game}
		<!-- One `main` for the whole match; the money cue bridge lives in the
		     $effect above and watches every settled snapshot. -->
	<main
		class="page-shell board-page"
		data-testid="page-shell"
		data-phase={game.phase}
		data-screen="board"
		data-graphics={graphics.enhanced ? 'enhanced' : 'classic'}
	>
		<header class="page-top">
			<h1 class="page-title">Space Monopoly</h1>
			<div class="page-tail">
				<div class="page-tail-row">
					<GraphicsToggle compact />
				</div>
				<div class="page-meta">
					{#each game.players as player (player.id)}
					<span
						class="mini"
						class:is-active={game.currentPlayerIndex === game.players.indexOf(player)}
						class:is-out={player.bankrupt}
						style={`--ship: ${player.color}`}
						title={player.bankrupt
							? `${player.name} — eliminated (bankrupt)`
							: `${player.name} — ${player.credits.toLocaleString('en-US')} ₡`}
					>
						{player.bankrupt ? `${player.name} · OUT` : player.name}
					</span>
					{/each}
				</div>
			</div>
		</header>

		<BoardScreen {session} {game} />
		<TurnHandoff {game} />
	</main>
{:else}
	<main class="page-shell setup-page" data-testid="page-shell" data-screen="setup">
		<SetupScreen {session} />
	</main>
{/if}

<style>
	/* Whole app fits one viewport per screen — no horizontal overflow ever.
	   The starfield vignette (a shared shell identity across Setup / Help /
	   Board) keeps the black space around the board reading as a cockpit. */
	.page-shell {
		padding-inline: 0.75rem;
		padding-block: 0.45rem 0.75rem;
		background:
			radial-gradient(1.5px 1.5px at 18% 24%, rgba(255, 255, 255, 0.42), transparent 60%),
			radial-gradient(1px 1px at 68% 14%, rgba(255, 255, 255, 0.34), transparent 60%),
			radial-gradient(1.5px 1.5px at 84% 62%, rgba(255, 255, 255, 0.3), transparent 60%),
			radial-gradient(1px 1px at 38% 76%, rgba(255, 255, 255, 0.3), transparent 60%),
			radial-gradient(75% 55% at 50% 40%, #0a1122, transparent 72%),
			radial-gradient(120% 40% at 50% 100%, #0a1424, transparent 60%);
	}
	/* Header tail column on the right: the Graphics Mode toggle floats above
	   the player chips (same `--font-data` micro-type family, right-aligned;
	   both rows shrink-wrap so they can never collide with the title). */
	.page-tail {
		display: flex;
		flex-direction: column;
		align-items: flex-end;
		gap: 0.45rem;
		min-width: 0;
	}
	.page-tail-row {
		display: flex;
		justify-content: flex-end;
	}
	.page-top {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: 1rem;
		max-width: min(calc(100vw - 1.5rem), calc(100vh - 7.5rem));
		margin-inline: auto;
		padding: 0.45rem 0.25rem 0.35rem;
	}
	.page-title {
		font-family: var(--font-data);
		font-size: 0.98rem;
		font-weight: 700;
		letter-spacing: 0.3em;
		text-transform: uppercase;
		color: color-mix(in oklab, white 82%, var(--primary));
		text-shadow: 0 0 16px color-mix(in oklab, var(--primary) 45%, transparent);
	}
	.page-meta {
		display: flex;
		flex-wrap: wrap;
		justify-content: flex-end;
		gap: 0.4rem 0.55rem;
		font-family: var(--font-data);
		font-size: 0.66rem;
		letter-spacing: 0.1em;
	}
	.mini {
		padding: 0.16rem 0.5rem;
		border: 1px solid color-mix(in oklab, var(--ship) 40%, transparent);
		border-radius: 9999px;
		background: color-mix(in oklab, var(--ship) 12%, transparent);
		color: color-mix(in oklab, var(--ship) 72%, white);
		transition: box-shadow 160ms linear;
	}
	.mini.is-active {
		box-shadow:
			0 0 10px color-mix(in oklab, var(--ship) 55%, transparent),
			inset 0 0 6px color-mix(in oklab, var(--ship) 30%, transparent);
		color: white;
	}
	.mini.is-out {
		opacity: 0.45;
		filter: saturate(0.4);
	}
	/* Handoff + HUD anchors stay clear of the fixed handoff toast. */
	@media (max-width: 640px) {
		.page-tail {
			display: none;
		}
	}
</style>
