<script lang="ts">
	/**
	 * Flight Manual — the Help screen (docs/4-milestone-twists.md §3, DESIGN-BRIEF §6.5).
	 * Structured tactical reference panels covering objective, turn structure, special
	 * spaces, economy, card decks, Fast-Pace Modifiers, and controls. Copy is pinned to
	 * the implemented engine rules (no aspirational text). Reachable from the Setup
	 * screen and the board HUD without disrupting the active turn; Escape/outside-click
	 * closes it and the board stays mounted underneath.
	 */
	import { Dialog, DialogContent } from '$lib/components/ui/dialog';
	import { Button } from '$lib/components/ui/button';
	import Emblem from '$lib/components/board/Emblem.svelte';
	import { game } from '$lib/stores/game.svelte';
	import { ANOMALY_CARDS, SUBSPACE_CARDS } from '$lib/engine/game';

	function close(): void {
		game.closeHelp();
	}
</script>

<Dialog bind:open={game.helpOpen}>
	<DialogContent
		class="od-dialog grid-rows-[auto_minmax(0,1fr)_auto] w-[min(94vw,720px)] max-h-[min(88dvh,780px)] gap-3 p-[clamp(14px,3vw,24px)]"
		data-testid="help-screen"
		aria-describedby={undefined}
	>
		<header class="help-head">
			<span class="help-kicker font-mono">ORBITAL OPERATIONS · CASSINI TELEMETRY</span>
			<h2 class="help-title">FLIGHT MANUAL</h2>
			<span class="help-accent" aria-hidden="true"></span>
		</header>

		<div class="help-scroll">
			<section class="help-section">
				<h3 class="help-h"><span class="help-icon"><Emblem emblem="earth" /></span> Objective</h3>
				<p>
					Be the last commander solvent in the 28-sector ring — every rival bankrupted out of
					credits and holdings wins the sector net. Under the <strong>Turn Limit</strong>
					modifier the match instead ends after round 20: the highest net worth
					(credits + list prices of unmortgaged holdings; built infrastructure excluded)
					wins, ties broken by lowest commander id.
				</p>
			</section>

			<section class="help-section">
				<h3 class="help-h"><span class="help-icon"><Emblem emblem="gateway" /></span> Turn Structure</h3>
				<p>
					Roll 2d6 → fly clockwise tile-by-tile → resolve the landing space → end turn.
					Passing or landing on Earth pays the +200 CR Mission Grant. Doubles grant
					<strong>no</strong> extra roll. Cards, purchases, and rent resolve on landing;
					buy/upgrade/liquidation decisions pause the turn until you answer the dialog.
				</p>
			</section>

			<section class="help-section">
				<h3 class="help-h"><span class="help-icon"><Emblem emblem="wormhole" /></span> Special Spaces</h3>
				<ul>
					<li><strong>Earth (S00):</strong> +200 CR when you pass or land.</li>
					<li>
						<strong>Wormholes (S07 ↔ S21):</strong> landing warps you forward 14 sectors —
						Alpha → Beta, or Beta → Alpha across Earth (the flyby grant still pays).
					</li>
					<li>
						<strong>Black Hole (S14):</strong> landing traps your ship at the Event Horizon.
						Freed by doubles, a kept <strong>Escape Thrusters</strong> card (free), 50 CR
						thruster fuel, or — on the 3rd trapped turn — an auto-paid bank burn.
					</li>
					<li>
						<strong>Galaxies / Warp Gates:</strong> rent scales with the galaxies the owner
						controls (1→25, 2→50, 3→100, 4→200 CR).
					</li>
				</ul>
			</section>

			<section class="help-section">
				<h3 class="help-h"><span class="help-icon"><Emblem emblem="planet" /></span> Economy &amp; Upgrades</h3>
				<ul>
					<li>
						Land on an unowned sector to claim it at list price — or pass it into an
						<strong>Orbital Auction</strong> (below). Land on your own sector to build:
						Outposts cost the list price, up to 3, then a Starbase once you hold the full
						color pair.
					</li>
					<li>
						<strong>System Bonus:</strong> holding both sectors of a color pair doubles base
						rent and unlocks the Starbase tier.
					</li>
					<li>
						Land on a rival's sector to pay rent (tier × Outposts/Starbase, ×2 under System
						Bonus, galaxy-scaled for warp gates). Mortgaged sectors collect nothing.
					</li>
					<li>
						<strong>Deep-Space Tariff:</strong> from round 25 onward every rent scales
						<strong>+5% per round</strong> — the sector net tightens so standard matches always
						converge by elimination. No hidden turn caps.
					</li>
					<li>
						Short on credits? During a debt collection you may decommission Outposts or
						mortgage sectors at 50% value — or declare bankruptcy: holdings transfer to the
						creditor (or release to unowned) and your fleet is eliminated.
					</li>
				</ul>
			</section>

			<section class="help-section">
				<h3 class="help-h"><span class="help-icon"><Emblem emblem="gateway" /></span> Auctions &amp; Trading</h3>
				<ul>
					<li>
						<strong>Orbital Auctions:</strong> pass on an unclaimed Planet/Galaxy — or land
						without enough credits to claim it — and the fleet auctions it instead of leaving
						it dark. Bidding opens at 10% of list price (floor 10 CR) and steps around every
						solvent commander, the landing player included. Raise, set a custom bid, or drop
						out; the last bidder standing wins and pays exactly their bid. If everyone drops,
						the sector stays unowned.
					</li>
					<li>
						<strong>Direct Asset Trading:</strong> before rolling, open the TRADE commission
						and propose any mix of credits, un-upgraded/un-mortgaged Planets &amp; Galaxies,
						and kept Escape Thrusters cards. The counterparty reviews, accepts, or declines —
						accepted exchanges settle atomically (ownership, rent tiers, and net worth update
						instantly). Upgraded or mortgaged sectors can't be traded.
					</li>
					<li>
						<strong>AI Pilots</strong> bid within their cash reserves and strategic worth
						(never overbidding) and evaluate incoming proposals deterministically — fair or
						set-completing trades are accepted, lopsided ones declined. AI seats never
						initiate trades.
					</li>
				</ul>
			</section>

			<section class="help-section">
				<h3 class="help-h"><span class="help-icon"><Emblem emblem="anomaly" /></span> Card Decks</h3>
				<p>
					Four card spaces deal two shuffled decks (14 cards each). Cards never repeat until
					the discard pile is reshuffled. Card-forced moves are terminal for the turn — no
					rent or claim prompts follow — and a forward flight crossing Earth still pays the
					grant; backward drifts never do.
				</p>
				<ul>
					<li>
						<strong>Cosmic Anomaly</strong> ({ANOMALY_CARDS.length} cards) — high-variance
						flares: {ANOMALY_CARDS.slice(0, 3).map((card) => card.title).join(', ')}, and more.
					</li>
					<li>
						<strong>Subspace Transmission</strong> ({SUBSPACE_CARDS.length} cards) — economy
						&amp; utility: {SUBSPACE_CARDS.slice(0, 3).map((card) => card.title).join(
							', ',
						)}, and more. Contains the single keepable
						<strong>Escape Thrusters</strong> card — hold it to break the Event Horizon lock
						for free.
					</li>
				</ul>
			</section>

			<section class="help-section">
				<h3 class="help-h"><span class="help-icon"><Emblem emblem="asteroid" /></span> Fast-Pace Modifiers</h3>
				<ul>
					<li>
						<strong>Quick Start:</strong> every commander is dealt 2 random unowned sectors
						at launch.
					</li>
					<li>
						<strong>Turn Limit:</strong> the match ends after round 20 — highest net worth
						wins (see Objective).
					</li>
					<li>
						<strong>Hostile Takeover:</strong> landing on a rival's un-upgraded, unmortgaged
						planet lets you buy them out at 2× list price — or decline and pay standard rent.
						Galaxies are not takeover-eligible.
					</li>
				</ul>
			</section>

			<section class="help-section">
				<h3 class="help-h"><span class="help-icon"><Emblem emblem="subspace" /></span> AI Pilots</h3>
				<p>
					Every fleet seat is configurable at launch as <strong>Human</strong> or
					<strong>AI Pilot</strong> — mix the two freely, or fly an All-AI spectator
					match. AI Pilots run the same rules as a human commander (no hidden
					advantages) and pick two deterministic strategy profiles:
				</p>
				<ul>
					<li>
						<strong>Conservative</strong> — holds a 250+ CR claim reserve, garrisons
						only with a fat buffer, seizes only pair-completing takeovers, and
						liquidates lowest-impact assets first.
					</li>
					<li>
						<strong>Aggressive</strong> — claims every affordable sector, builds
						hard on thin margins, and buys out rivals without hesitation.
					</li>
				</ul>
				<p>
					AI turns are paced so you can follow every command in the board highlights
					and the Mission Dispatch log: the <strong>AI Speed</strong> toggle in the
					Command Deck header switches between Normal (readable 450–750ms beats)
					and Fast (~0.4×), and the preference persists. Under
					<strong>reduced motion</strong> AI turns step instantly. Bridge controls
					lock while an AI Pilot is executing — it can never be interrupted
					mid-turn. Black Hole escapes follow the engine priority (doubles →
					kept thrusters → fuel burn → bank auto-pay); the AI does not choose the
					method.
				</p>
			</section>

			<section class="help-section">
				<h3 class="help-h"><span class="help-icon"><Emblem emblem="moon" /></span> Controls</h3>
				<ul>
					<li><strong>ROLL DICE / END TURN</strong> — the single primary command CTA.</li>
					<li>
						<strong>TRADE</strong> — open the trade commission before rolling (human bridge
						only; AI recipients answer instantly).
					</li>
					<li>Dialogs are mandatory decisions — answer them to continue the turn.</li>
					<li>
						<strong>Sector Dossier</strong> — click or tap any board tile to open its full
						rent schedule, System Bonus state, upgrade/mortgage values, and owner. Read-only:
						it never disrupts the active turn. Escape or ✕ closes it.
					</li>
					<li>
						<strong>Mute / Unmute</strong> — the Command Deck header toggle; the preference
						persists across reloads.
					</li>
					<li>
						<strong>AI Speed</strong> — the Command Deck header speedometer toggles AI
						Pilot pacing between Normal and Fast (~0.4×); the preference persists.
					</li>
					<li>
						<strong>Auto-save</strong> — the mission saves after every command; reload the
						browser and Setup offers Resume Mission or Start New Game.
					</li>
					<li>
						<strong>Flight Manual</strong> — opens from Setup and the Command Deck (this
						sheet); Escape or the ✕ closes it.
					</li>
					<li>
						Turn-handoff banner announces the incoming commander; tap it to dismiss early.
					</li>
				</ul>
			</section>
		</div>

		<footer class="help-foot">
			<Button
				class="min-h-11 w-full font-bold tracking-[0.16em] shadow-[0_0_16px_rgba(75,225,255,0.3)]"
				data-testid="help-close"
				onclick={close}
			>
				RESUME MISSION
			</Button>
		</footer>
	</DialogContent>
</Dialog>

<style>
	.help-head {
		display: flex;
		flex-direction: column;
		gap: 2px;
		padding-right: 24px;
	}

	.help-kicker {
		font-size: clamp(8px, 1.8vw, 10px);
		letter-spacing: 0.3em;
		color: var(--signal-ion);
	}

	.help-title {
		margin: 0;
		font-family: var(--font-display);
		font-weight: 700;
		font-size: clamp(20px, 5vw, 28px);
		letter-spacing: 0.08em;
		color: var(--foreground);
	}

	.help-accent {
		display: block;
		height: 2px;
		margin-top: 4px;
		background: linear-gradient(90deg, var(--signal-ion), transparent 85%);
	}

	.help-scroll {
		display: flex;
		flex-direction: column;
		gap: 14px;
		overflow-y: auto;
		min-height: 0;
		padding-right: 6px;
		margin-top: 4px;
	}

	.help-section {
		display: flex;
		flex-direction: column;
		gap: 6px;
		padding: 10px 12px;
		border: 1px solid var(--border);
		border-radius: var(--radius);
		background: rgba(16, 25, 43, 0.55);
	}

	.help-h {
		display: flex;
		align-items: center;
		gap: 8px;
		margin: 0;
		font-family: var(--font-display);
		font-size: clamp(12px, 2.6vw, 14px);
		font-weight: 700;
		letter-spacing: 0.16em;
		color: var(--signal-ion);
	}

	.help-icon {
		display: inline-flex;
		width: 18px;
		height: 18px;
		flex: none;
	}

	.help-icon :global(svg) {
		width: 100%;
		height: 100%;
	}

	.help-section p,
	.help-section li {
		margin: 0;
		font-size: clamp(11px, 2.4vw, 13px);
		line-height: 1.5;
		color: var(--muted-foreground);
	}

	.help-section ul {
		margin: 0;
		padding-left: 18px;
		display: flex;
		flex-direction: column;
		gap: 4px;
		list-style: disc;
	}

	.help-section strong {
		color: var(--foreground);
	}

	.help-foot {
		margin-top: 2px;
	}
</style>