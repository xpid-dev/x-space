<script lang="ts">
	import { EARTH_GRANT, FUEL_ESCAPE_COST } from '$lib/engine/board';
	import { currentRound, LIQUIDATION_RATE, SIEGE_MAX_SCALE, SIEGE_START_ROUND } from '$lib/engine/economy';
	import { TURN_LIMIT_ROUNDS } from '$lib/engine/cards';
	import { Button } from '$lib/components/ui/button';
	import SoundToggle from '$lib/components/hud/SoundToggle.svelte';
	import type { GameSession } from '$lib/stores/session.svelte';
	import type { GameState } from '$lib/engine/types';

	let { session, game }: { session: GameSession; game: GameState | null } = $props();

	const liquidationPct = $derived(Math.round(LIQUIDATION_RATE * 100) + ' %');
	const siegeCapPct = $derived(Math.round(SIEGE_MAX_SCALE * 100) + ' %');
	const activeMods = $derived.by(() => {
		if (game === null) return [];
		return (
			[
				['quickStart', 'Quick Start'],
				['turnLimit', 'Turn Limit'],
				['hostileTakeover', 'Hostile Takeover'],
			] as const
		)
			.filter(([on]) => game !== null && game.modifiers[on])
			.map(([, label]) => label);
	});

	/** Net-worth wording only exists because Turn Limit runs on it. */
	const roundNow = $derived(game === null ? null : currentRound(game));
</script>

<div class="help" data-testid="help-screen">
	<div class="help-panel">
		<header class="help-head">
			<Button
				variant="secondary"
				size="sm"
				data-testid="help-back"
				onclick={() => session.closeHelp()}
			>
				◀ Back
			</Button>
			<span class="head-tail"><SoundToggle /></span>
			<div class="head-text">
				<h2>Field Manual</h2>
				<p>
					Rules exactly as this build enforces them{#if game !== null}
						— the Field Manual never advances the game; close it to hand the controls
						back.
					{:else}
						— read up before the land rush begins.
					{/if}
				</p>
			</div>
		</header>

		{#if game !== null}
			<p class="mod-chips" data-testid="help-active-mods">
				{#if activeMods.length === 0}
					<span class="chip">No Speed Modifiers — standard rules</span>
				{:else}
					{#each activeMods as label (label)}
						<span class="chip is-on">{label}</span>
					{/each}
				{/if}
			</p>
		{/if}

		<div class="cols">
			<section class="col">
				<article>
					<h3>How a match ends</h3>
					<p>
						<strong>Bankrupt every rival.</strong> When a crew cannot (or will not) pay rent,
						it strikes its colours — fewer than two crews left flying ends the match and the
						last crew standing takes the rim.
					</p>
					<p>
						<strong>Or beat the Turn Limit clock.</strong> With Turn Limit on, the match also
						ends once every active crew has flown {TURN_LIMIT_ROUNDS} rounds —
						{#if game !== null && roundNow !== null}
							you are in round {roundNow} of {TURN_LIMIT_ROUNDS} right now.
						{/if}
						Then the highest <em>net worth</em> wins: credits + what the crew's deeds and
						towers cost (cash alone can lose).
					</p>
				</article>

				<article>
					<h3>A turn, start to finish</h3>
					<ol>
						<li>
							Roll 2d6 — unless trapped in the Event Horizon (roll doubles to break free,
							burn {FUEL_ESCAPE_COST} ₡ of fuel first, spend an Escape Thrusters card, or
							auto-escape on your third trapped turn).
						</li>
						<li>
							Fly exactly that many spaces clockwise. Passing <em>or</em> landing on Earth
							pays the +{EARTH_GRANT} ₡ Mission Grant — retreats never do.
						</li>
						<li>Resolve the space you stopped on: claim/upgrade prompts, rent, card draws.</li>
						<li>
							End Turn stays locked until any prompt is answered — then the handoff banner
							names the next pilot at the controls.
						</li>
					</ol>
				</article>

				<article>
					<h3>Special spaces</h3>
					<p>
						<strong>Wormhole gates.</strong> Stopping on either Wormhole hurls you +14 spaces
						to the opposite gate — the chain never loops. Exiting via Beta crosses Earth's
						orbit, so the +{EARTH_GRANT} ₡ Mission Grant pays on the way through.
					</p>
					<p>
						<strong>The Black Hole (14).</strong> Stopping on the Event Horizon traps the
						ship: doubles to break free, or the escape options above.
					</p>
					<p>
						<strong>Warp gates &amp; galaxies.</strong> Andromeda, Whirlpool, Sombrero and
						Triangulum are buyable (150 ₡ each) and rent at 25 / 50 / 100 / 200 ₡ depending
						how many of the four gates their owner controls (1 → 4).
					</p>
				</article>
			</section>

			<section class="col">
				<article>
					<h3>The economy</h3>
					<p>
						<strong>Deeds.</strong> Stopping on an unclaimed deed lets you annex it at list
						price; Pass (or a short wallet) leaves it on the open market — no auctions, no
						trades, it can be bought another turn.
					</p>
					<p>
						<strong>Rent.</strong> Stopping on an enemy deed pays its owner automatically —
						unless Hostile Takeover is on and the estate is undefended (see Modifiers).
					</p>
					<p>
						<strong>Sector Siege.</strong> Once every surviving crew has flown
						{SIEGE_START_ROUND} rounds, rent charged anywhere inflates +10 % of base per
						round flown, capping at {siegeCapPct} of base (the HUD tag shows the live
						multiplier, e.g. <em>Siege ×1.4</em>). A credit-inflated stalemate bleeds faster
						every round — there is still no turn cap; elimination is the only ending.
					</p>
					<p>
						<strong>System Bonus.</strong> Own both members of a colour pair and their rents
						double — and Starbase construction unlocks for that pair.
					</p>
					<p>
						<strong>Upgrades.</strong> Stopping on your own estate lets you build (or skip):
						Outposts cost ½ × deed price, up to three per planet; the Starbase costs 2 × deed
						price and needs the full colour pair.
					</p>
					<p>
						<strong>Liquidation.</strong> Owe rent you cannot cover? Sell the top tower,
						mortgage deeds — everything liquidates at exactly {liquidationPct} of cost — or
						strike your colours and exit.
					</p>
				</article>

				<article>
					<h3>Card decks</h3>
					<p>
						Stopping on a <em>Cosmic Anomaly</em> (×2) or <em>Subspace Transmission</em> (×2)
						space draws that deck's top card; the effect resolves the instant it is read, and
						the dialog just keeps the memory.
					</p>
					<p>
						Fourteen cards per deck, shuffled at match start. A used card
						slides into the discard pile and only reshuffles back when the draw stack runs
						empty — no card repeats until the whole deck has cycled once.
					</p>
					<p>
						<em>Anomaly</em> is the chaos deck (Black Hole pulls, retreats, warp echoes,
						bills per deed). <em>Transmission</em> runs the economy (dividends, tithes, ship
						repairs) and holds the two keepable <strong>Escape Thrusters</strong> cards — keep
						one and the Event Horizon can never fully hold you.
					</p>
				</article>

				<article>
					<h3>Fast-Pace Modifiers</h3>
					<p class="lead">All three are off unless toggled on at Setup — a match runs the standard rules by default.</p>
					<ul>
						<li><strong>Quick Start</strong> — every pilot begins owning two random unowned planets, free of charge.</li>
						<li><strong>Turn Limit</strong> — the match ends after {TURN_LIMIT_ROUNDS} rounds per crew; highest net worth takes the crown if nobody broke first.</li>
						<li><strong>Hostile Takeover</strong> — stopping on an enemy planet with no towers prompts a buy-out at double base price (paid to the owner) or a quiet rent payment instead.</li>
					</ul>
				</article>

				<article>
					<h3>Controls</h3>
					<p>
						Mouse or touch, one device, pass-and-play. Board centre: <em>Roll Dice</em>,
						<em>End Turn</em>, <em>Burn fuel</em> / <em>Escape Thrusters</em> (only while
						trapped), <em>Manual</em>. <strong>Click any tile</strong> to open the
						<strong>Property Inspector</strong> — rent table, upgrade cost and owner;
						dismiss it with Esc, an outside click, or by clicking a tile again. Dialogs
						answer through their own buttons only — Buy / Pass, Build / Skip, Rent /
						Annex, Continue, Pay / Bankruptcy; Esc and outside clicks deliberately do
						nothing inside dialogs, so no pilot ever answers for another.
					</p>
					<p>
						<strong>Autosave.</strong> Every settled turn is mirrored to this device
						(schema versioned). Reopen the browser mid-match and the Setup screen offers
						<em>Resume Game</em> (exact position) or <em>New Match</em>; stale or corrupt
						autosaves reset themselves instead of loading.
					</p>
					<p>
						<strong>Sound.</strong> Fully synthesized Web-Audio cues — dice rattle, ship
						step blips, warp whoosh, Event Horizon rumble, credit chimes and build
						confirmations. The <em>Sound</em> button (board HUD, Setup and this screen)
						mutes or unmutes, and remembers your choice between visits.
					</p>
				</article>
			</section>
		</div>
	</div>
</div>

<style>
	.help {
		display: grid;
		place-items: center;
		min-height: calc(100vh - 1.5rem);
		padding: 0.75rem;
	}
	.help-panel {
		width: min(68rem, 100%);
		max-height: calc(100vh - 3.25rem);
		overflow-y: auto;
		overscroll-behavior: contain;
		padding: clamp(0.9rem, 2.2vw, 1.4rem);
		background: color-mix(in oklab, #0b1120 92%, var(--primary));
		border: 1px solid color-mix(in oklab, var(--ring) 45%, transparent);
		border-radius: 0.75rem;
		box-shadow:
			inset 0 0 40px rgba(45, 212, 191, 0.05),
			0 18px 60px rgba(0, 0, 0, 0.6);
	}
	.help-head {
		display: flex;
		align-items: flex-start;
		gap: 0.9rem;
		padding-bottom: 0.7rem;
		border-bottom: 1px dashed color-mix(in oklab, var(--ring) 30%, transparent);
	}
	.head-text h2 {
		font-family: var(--font-data);
		font-size: 1.02rem;
		font-weight: 700;
		letter-spacing: 0.22em;
		text-transform: uppercase;
		color: color-mix(in oklab, white 85%, var(--primary));
	}
	.head-text p {
		margin-top: 0.22rem;
		font-size: 0.72rem;
		color: var(--muted-foreground);
	}
	.head-tail {
		margin-inline-start: auto;
		align-self: flex-start;
	}
	.mod-chips {
		display: flex;
		flex-wrap: wrap;
		gap: 0.4rem;
		margin-top: 0.6rem;
	}
	.chip {
		display: inline-block;
		padding: 0.18rem 0.6rem;
		border-radius: 9999px;
		border: 1px solid color-mix(in oklab, var(--border) 75%, transparent);
		font-family: var(--font-data);
		font-size: 0.62rem;
		letter-spacing: 0.12em;
		text-transform: uppercase;
		color: var(--muted-foreground);
	}
	.chip.is-on {
		border-color: color-mix(in oklab, var(--primary) 60%, transparent);
		background: color-mix(in oklab, var(--primary) 14%, transparent);
		color: color-mix(in oklab, var(--primary) 65%, white);
	}
	.cols {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 0.4rem 1.6rem;
		margin-top: 0.75rem;
	}
	.col {
		min-width: 0;
	}
	article + article {
		margin-top: 0.9rem;
		padding-top: 0.9rem;
		border-top: 1px dashed color-mix(in oklab, var(--ring) 24%, transparent);
	}
	h3 {
		font-family: var(--font-data);
		font-size: 0.66rem;
		font-weight: 700;
		letter-spacing: 0.24em;
		text-transform: uppercase;
		color: var(--primary);
	}
	article p,
	article ol,
	article ul {
		margin-top: 0.4rem;
		font-size: 0.72rem;
		line-height: 1.6;
		color: color-mix(in oklab, var(--muted-foreground) 82%, white);
	}
	article p.lead {
		color: var(--muted-foreground);
		font-style: italic;
	}
	article ol,
	article ul {
		padding-inline-start: 1.05rem;
	}
	article li + li {
		margin-top: 0.22rem;
	}
	article strong {
		color: color-mix(in oklab, white 88%, var(--primary));
	}
	@media (max-width: 860px) {
		.cols {
			grid-template-columns: 1fr;
			gap: 0 0;
		}
	}
</style>
