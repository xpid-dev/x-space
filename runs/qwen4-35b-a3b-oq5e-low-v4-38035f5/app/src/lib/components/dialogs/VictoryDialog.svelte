<script lang="ts">
	/**
	 * Victory debrief (docs/3-milestone-economy.md §4): the last commander standing takes
	 * the sector net. Celebratory mission-debrief presentation with the winner's hull
	 * crest and final holdings breakdown (DESIGN-BRIEF §6.3), sharing the 3D depth-settle
	 * motion language. Dismissable to a frozen board; the deck CTA re-opens it.
	 */
	import { Button } from '$lib/components/ui/button';
	import { Dialog, DialogContent } from '$lib/components/ui/dialog';
	import ShipToken from '$lib/components/board/ShipToken.svelte';
	import { spaceAt } from '$lib/engine/board';
	import { computeNetWorth, tierLabel } from '$lib/engine/economy';
	import { play as playSfx } from '$lib/audio/sfx';
	import { game } from '$lib/stores/game.svelte';

	let open = $state(false);

	$effect(() => {
		const current = game.state;
		open = current !== null && current.winnerId !== null && !game.victoryAcked;
	});

	// Mission-complete fanfare fires once per open (resume of an unacked match included).
	$effect(() => {
		if (open) {
			playSfx('victory');
		}
	});

	// NOTE: never name this derived `state` — svelte2tsx collides it with the $state rune.
	const match = $derived(game.state);
	const winner = $derived.by(() => {
		if (!match || match.winnerId === null) {
			return null;
		}
		return match.players[match.winnerId] ?? null;
	});
	const holdings = $derived.by(() => {
		if (!match || !winner) {
			return [];
		}
		return Object.entries(match.ownership)
			.filter(([, owned]) => owned.ownerId === winner.id)
			.map(([key, owned]) => ({ space: spaceAt(Number(key)), owned }))
			.sort((a, b) => a.space.index - b.space.index);
	});
	const starbases = $derived(
		holdings.filter((holding) => holding.owned.outposts === 4).length,
	);
	/** Final net worth: the canonical engine formula (credits + unmortgaged list
	 * prices) — the same single source of truth as Turn-Limit scoring and AI valuation. */
	const netWorth = $derived.by(() => {
		if (!match || !winner) {
			return 0;
		}
		return computeNetWorth(match, winner.id);
	});

	function preventDismiss(event: Event): void {
		event.preventDefault();
	}
</script>

<Dialog bind:open>
	{#if match && winner}
		<DialogContent
			class="od-dialog w-[min(92vw,440px)] gap-4 p-[clamp(16px,3.4vw,26px)] text-center"
			showClose={false}
			onEscapeKeydown={preventDismiss}
			onInteractOutside={preventDismiss}
			data-testid="victory-dialog"
		>
			<span class="victory-kind font-mono">MISSION COMPLETE</span>
			<span class="victory-crest" style:--livery={winner.livery}>
				<ShipToken hull={winner.hull} livery={winner.livery} class="glow" />
			</span>
			<h2 class="victory-name font-display" style:--livery={winner.livery} data-testid="victory-name">
				{winner.name}
			</h2>
			<p class="victory-copy">
			 controls the sector net — rival fleets eliminated, all orbital holdings secured.
			</p>
			<div class="victory-stats font-mono" data-testid="victory-stats">
				<span class="vstat"><span class="vstat-label">NET WORTH</span>{netWorth.toLocaleString('en-US')} CR</span>
				<span class="vstat"><span class="vstat-label">CREDITS</span>{winner.credits.toLocaleString('en-US')} CR</span>
				<span class="vstat"><span class="vstat-label">SECTORS</span>{String(holdings.length).padStart(2, '0')}</span>
				<span class="vstat"><span class="vstat-label">STARBASES</span>{String(starbases).padStart(2, '0')}</span>
				<span class="vstat"><span class="vstat-label">ROUNDS</span>{String(match.round).padStart(2, '0')}</span>
				<span class="vstat"><span class="vstat-label">FLEET</span>{match.players.filter((player) => !player.bankrupt).length} STANDING</span>
			</div>
			{#if holdings.length > 0}
				<ul class="victory-holdings font-mono" aria-label="Winner sector holdings" data-testid="victory-holdings">
					{#each holdings as holding (holding.space.index)}
						<li class="vholding">
							<span class="vholding-name">{holding.space.name}</span>
							<span class="vholding-tier">{holding.owned.mortgaged ? 'MORTGAGED' : tierLabel(holding.owned.outposts).toUpperCase()}</span>
						</li>
					{/each}
				</ul>
			{/if}
			<footer class="victory-actions">
				<Button
					variant="outline"
					class="min-h-11 flex-1 tracking-[0.12em]"
					data-testid="victory-review"
					onclick={() => game.ackVictory()}
				>
					REVIEW BOARD
				</Button>
				<Button
					class="min-h-11 flex-1 font-bold tracking-[0.12em] shadow-[0_0_18px_rgba(75,225,255,0.4)]"
					data-testid="victory-launch"
					onclick={() => game.newGame()}
				>
					LAUNCH NEW MISSION
				</Button>
			</footer>
		</DialogContent>
	{/if}
</Dialog>

<style>
	.victory-kind {
		font-size: clamp(9px, 2.2vw, 11px);
		letter-spacing: 0.34em;
		color: var(--signal-mint);
		text-shadow: 0 0 12px rgba(79, 227, 165, 0.45);
	}

	.victory-crest {
		justify-self: center;
		width: clamp(52px, 14vw, 76px);
		height: clamp(52px, 14vw, 76px);
		border-radius: 50%;
		border: 1px solid color-mix(in srgb, var(--livery) 55%, var(--border-strong));
		background:
			radial-gradient(80% 80% at 50% 30%, color-mix(in srgb, var(--livery) 18%, transparent), transparent 70%),
			rgba(16, 25, 43, 0.7);
		box-shadow: 0 0 24px color-mix(in srgb, var(--livery) 35%, transparent);
		display: flex;
		align-items: center;
		justify-content: center;
		/* Fixed padding: percentage padding would resolve against the dialog's
		   grid column (~387px), collapsing the crest content box to ~0px. */
		padding: 11px;
	}

	.victory-name {
		margin: 0;
		font-weight: 700;
		font-size: clamp(20px, 5.4vw, 30px);
		letter-spacing: 0.08em;
		color: var(--livery);
		text-shadow: 0 0 18px color-mix(in srgb, var(--livery) 45%, transparent);
	}

	.victory-copy {
		margin: 0;
		font-size: clamp(11px, 2.8vw, 13px);
		line-height: 1.45;
		color: var(--muted-foreground);
	}

	.victory-stats {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 6px;
	}

	.victory-holdings {
		display: flex;
		flex-wrap: wrap;
		gap: 4px;
		max-height: 120px;
		overflow-y: auto;
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.vholding {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		padding: 3px 7px;
		border-radius: calc(var(--radius) - 2px);
		border: 1px solid var(--border);
		background: rgba(16, 25, 43, 0.6);
		font-size: clamp(9px, 2.2vw, 11px);
		letter-spacing: 0.06em;
		color: var(--muted-foreground);
	}

	.vholding-name {
		color: var(--foreground);
		font-family: var(--font-display);
		font-weight: 600;
		letter-spacing: 0.04em;
	}

	.vholding-tier {
		color: var(--signal-mint);
	}

	.vstat {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 6px;
		padding: 5px 9px;
		border: 1px solid var(--border);
		border-radius: calc(var(--radius) - 2px);
		background: rgba(16, 25, 43, 0.7);
		font-size: clamp(10px, 2.5vw, 12px);
		font-weight: 600;
		color: var(--foreground);
	}

	.vstat-label {
		font-size: 0.8em;
		letter-spacing: 0.14em;
		color: var(--micro-foreground);
	}

	.victory-actions {
		display: flex;
		gap: 8px;
	}
</style>