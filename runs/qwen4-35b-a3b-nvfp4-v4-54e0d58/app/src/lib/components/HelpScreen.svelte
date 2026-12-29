<script lang="ts">
	import { Button } from "$lib/components/ui/button";
	import {
		Bomb,
		Bot,
		CircleQuestionMark,
		Coins,
		Dices,
		Flag,
		Gauge,
		Gavel,
		Handshake,
		Orbit,
		Rocket,
		ScrollText,
		Sparkles,
		Swords,
		X,
	} from "@lucide/svelte";
	import { DECK_LABELS, describeEffect } from "$lib/card-copy";
	import { ANOMALY_DECK, CARDS, TRANSMISSION_DECK } from "$lib/engine/cards";
	import { BLACK_HOLE_RELEASE_TURNS, FUEL_COST, STARTING_CREDITS, TURN_LIMIT_ROUNDS } from "$lib/engine/game";
	import {
		PRESSURE_GRACE_ROUNDS,
		PRESSURE_MAX,
		PRESSURE_STEP,
	} from "$lib/engine/escalation";
	import { REDEMPTION_INTEREST } from "$lib/engine/economy";
	import { game } from "$lib/stores/game.svelte";

	/**
	 * Help screen (docs/4-milestone-twists.md §3): reachable from Setup and the
	 * board HUD without disrupting the active turn. Card lists are generated
	 * from the engine registry, so copy can never drift from implemented rules.
	 */
	let visible = $state(false);
	let leaving = $state(false);

	// Two-phase visibility: play the exit animation before unmounting.
	$effect(() => {
		if (game.helpOpen) {
			visible = true;
			leaving = false;
			return;
		}
		if (!visible) return;
		leaving = true;
		const t = setTimeout(() => {
			visible = false;
			leaving = false;
		}, 200);
		return () => clearTimeout(t);
	});

	// Esc closes the overlay (cleanup on unmount / reopen).
	$effect(() => {
		if (!visible || leaving) return;
		const onKey = (e: KeyboardEvent): void => {
			if (e.key === "Escape") game.closeHelp();
		};
		window.addEventListener("keydown", onKey);
		return () => window.removeEventListener("keydown", onKey);
	});

	const deckRows = (deck: "anomaly" | "transmission"): readonly (readonly [string, string])[] =>
		(deck === "anomaly" ? ANOMALY_DECK : TRANSMISSION_DECK).map((id) => {
			const def = CARDS[id];
			return [def.name, describeEffect(def.effect)] as const;
		});

	const anomalyRows = $derived(deckRows("anomaly"));
	const transmissionRows = $derived(deckRows("transmission"));
</script>

{#if visible}
	<div
		class="help-overlay"
		class:help-overlay--leaving={leaving}
		data-testid="help-screen"
		role="dialog"
		aria-modal="true"
		aria-label="How to play Space Monopoly"
		tabindex="-1"
		onclick={(e) => {
			if (e.target === e.currentTarget) game.closeHelp();
		}}
		onkeydown={(e) => {
			if (e.key === "Escape") game.closeHelp();
		}}
	>
		<div class="help-panel">
			<header class="help-header">
				<div>
					<h2 class="help-title">
						<CircleQuestionMark class="help-title-icon" aria-hidden="true" /> How to Play
					</h2>
					<p class="help-subtitle">
						{String(STARTING_CREDITS)} cr each · 28 spaces · last solvent crew wins
					</p>
				</div>
				<Button
					variant="ghost"
					size="icon"
					class="help-close"
					aria-label="Close help"
					onclick={() => game.closeHelp()}
				>
					<X aria-hidden="true" />
				</Button>
			</header>

			<!-- The help body is a text-only scrollable region: tabindex="0" is the
			     axe-recommended affordance (scrollable-region-focusable) so keyboard
			     users can scroll it; there is no interactive element to tab into. -->
			<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
			<div class="help-body" tabindex="0">
				<section class="help-section">
					<h3 class="help-section-title"><Flag aria-hidden="true" /> Objective</h3>
					<p>
						Bankroll every rival. Rent, card fees and hostile takeovers drain their credits;
						when a crew cannot pay, they liquidate or go bankrupt. The last solvent player
						wins the sector — or, with the Turn Limit modifier on, the highest net worth
						wins when {String(TURN_LIMIT_ROUNDS)} rounds complete.
					</p>
				</section>

				<section class="help-section">
					<h3 class="help-section-title"><Dices aria-hidden="true" /> Your Turn</h3>
					<ul class="help-list">
						<li>Roll two dice and move clockwise that many spaces.</li>
						<li>Resolve the landing: buy, upgrade, pay rent, draw a card, or hit a special space.</li>
						<li>One roll (or one Black Hole escape) per turn — then End Turn and pass the device.</li>
						<li>A banner announces whose move it is; the activity log records every event.</li>
					</ul>
				</section>

				<section class="help-section">
					<h3 class="help-section-title"><Orbit aria-hidden="true" /> Special Spaces</h3>
					<ul class="help-list">
						<li>
							<strong>Earth (GO):</strong> collect 200 cr whenever you pass or land on it.
						</li>
						<li>
							<strong>Wormholes:</strong> Alpha (7) warps you 14 forward to Beta (21) — no
							grant. Beta (21) warps to Alpha past Earth — grant collected. Warps never chain.
						</li>
						<li>
							<strong>Black Hole (14):</strong> landing here (or being pulled by a card) traps
							you. Escape by rolling doubles, paying {String(FUEL_COST)} cr fuel, surviving
							{String(BLACK_HOLE_RELEASE_TURNS)} trapped rolls (fuel auto-pays on the last),
							or spending a held Escape Thrusters card — free.
						</li>
						<li>
							<strong>Galaxies / Warp Gates:</strong> owned like planets, but rent scales with
							how many galaxies the owner holds: 25 / 50 / 100 / 200 cr.
						</li>
						<li>
							<strong>Card spaces:</strong> draw the top card of Cosmic Anomaly or Subspace
							Transmission — the effect applies immediately, and exhausted decks reshuffle
							their discard.
						</li>
					</ul>
				</section>

				<section class="help-section">
					<h3 class="help-section-title"><Coins aria-hidden="true" /> Planets, Rent &amp; Upgrades</h3>
					<ul class="help-list">
						<li>Land on an unowned planet or galaxy to buy it — or Pass it into an Orbital Auction.</li>
						<li>
							Rent climbs with structures: base → ×3 (1 outpost) → ×6 (2) → ×8 (3) → ×10
							(Starbase). Outposts cost 100 cr and can be built when you land on your own
							planet.
						</li>
						<li>
							<strong>System Bonus:</strong> own both planets of a color pair and rent doubles
							at every tier. A Starbase (400 cr) needs the full pair plus 3 outposts.
						</li>
						<li>
							Mortgage raises 50% of price (no structures allowed first); mortgaged worlds
							pay no rent and don't count toward pairs or galaxies. Selling a structure
							refunds 50% of its build cost. Redeem a mortgage any time on your turn for
							its value + {Math.round(REDEMPTION_INTEREST * 100)}% interest — the button
							lives in the planet inspector.
						</li>
						<li>
							<strong>Deep Orbit Pressure:</strong> after round
							{String(PRESSURE_GRACE_ROUNDS)}, every rent on the board climbs
							+{String(PRESSURE_STEP * 100)}% per round (capped at ×{String(PRESSURE_MAX)})
							so Mission Grant income can never out-run rent forever — stalemates always
							resolve. There is no hidden turn cap.
						</li>
					</ul>
				</section>

				<section class="help-section">
					<h3 class="help-section-title"><ScrollText aria-hidden="true" /> Debt &amp; Bankruptcy</h3>
					<ul class="help-list">
						<li>
							Unpayable rent or card fees become debt: sell structures or mortgage to settle
							it, or declare bankruptcy.
						</li>
						<li>
							Bankruptcy hands your remaining credits and estate to the creditor (the bank
							releases it as unowned). Eliminated crews are skipped in turn order.
						</li>
					</ul>
				</section>

				<section class="help-section">
					<h3 class="help-section-title"><Gavel aria-hidden="true" /> Orbital Auctions</h3>
					<ul class="help-list">
						<li>
							Passing on an unclaimed Planet or Galaxy — or being unable to afford it — sends
							the world to a fast <strong>Orbital Auction</strong> open to every solvent crew,
							the passer included.
						</li>
						<li>
							Bidding starts at 10% of the list price (minimum 10 cr) and climbs in steps of at
							least 10 cr; every bid must stay within your credits. Bid or Drop Out when the
							rotation reaches you.
						</li>
						<li>
							The last crew standing wins the world at their bid. If every bidder drops out, it
							stays unclaimed.
						</li>
						<li>
							AI Pilots bid by their strategy profile: completing a color pair or growing the
							warp-gate fleet is worth a premium — and no pilot ever bids past its credits.
						</li>
					</ul>
				</section>

				<section class="help-section">
					<h3 class="help-section-title"><Handshake aria-hidden="true" /> Trading</h3>
					<ul class="help-list">
						<li>
							On your turn, the <strong>Trade</strong> button opens an offer composer: swap
							credits, un-upgraded Planets &amp; Galaxies, and Escape Thrusters with any solvent
							rival.
						</li>
						<li>
							Upgraded worlds (outposts or a Starbase) cannot be traded — sell the structures
							first. Mortgaged worlds CAN trade: the mortgage travels with the estate.
						</li>
						<li>
							Human rivals review your offer and Accept or Decline; AI Pilots evaluate it
							instantly — fair or strategically useful deals pass, lopsided ones are rejected.
						</li>
						<li>
							Accepted trades execute atomically: ownership, System Bonuses, Starbase
							eligibility, and net worth all update at once, and the activity log records the
							deal.
						</li>
					</ul>
				</section>

				<section class="help-section">
					<h3 class="help-section-title"><Rocket aria-hidden="true" /> Card Decks</h3>
					<p class="help-card-note">
						Teleports never collect the Mission Grant; forward advances that pass Earth do,
						retreats never pay. Card landings charge rent like any other landing.
					</p>
					<div class="help-decks">
						<div class="help-deck">
							<h4 class="help-deck-title" data-deck="anomaly">{DECK_LABELS.anomaly}</h4>
							<ul class="help-card-list">
								{#each anomalyRows as [name, effect] (name)}
									<li class="help-card">
										<span class="help-card-name">{name}</span>
										<span class="help-card-effect">{effect}</span>
									</li>
								{/each}
							</ul>
						</div>
						<div class="help-deck">
							<h4 class="help-deck-title" data-deck="transmission">{DECK_LABELS.transmission}</h4>
							<ul class="help-card-list">
								{#each transmissionRows as [name, effect] (name)}
									<li class="help-card">
										<span class="help-card-name">{name}</span>
										<span class="help-card-effect">{effect}</span>
									</li>
								{/each}
							</ul>
						</div>
					</div>
					<p class="help-card-note">
						<strong>Escape Thrusters</strong> are keepable: they leave the deck for your hand
						and are spent to escape the Black Hole free, once each.
					</p>
				</section>

				<section class="help-section">
					<h3 class="help-section-title"><Swords aria-hidden="true" /> Fast-Pace Modifiers</h3>
					<ul class="help-list">
						<li>
							<strong>Quick Start:</strong> deal 2 random unowned properties (planets and
							galaxies) to each player at game start.
						</li>
						<li>
							<strong>Turn Limit:</strong> after {String(TURN_LIMIT_ROUNDS)} completed rounds
							the match ends — highest net worth (credits + base price of owned properties;
							mortgaged estates count, structures don't) wins, ties go to the earliest seat.
						</li>
						<li>
							<strong>Hostile Takeover:</strong> landing on an opponent's un-upgraded,
							un-mortgaged planet offers it to you for 2× base price — paying the owner
							directly and replacing rent. Decline, and the rent is charged instead.
							Galaxies and upgraded or mortgaged planets are immune.
						</li>
					</ul>
				</section>

				<section class="help-section">
					<h3 class="help-section-title"><Bot aria-hidden="true" /> AI Pilots</h3>
					<ul class="help-list">
						<li>
							Every seat can be flown by a person or by an <strong>AI Pilot</strong> — set it on
							the Setup screen. Mix humans and AI, or hand every seat to the AI and spectate.
						</li>
						<li>
							Two strategy profiles: <strong>Conservative</strong> keeps a credit cushion, buys
							safely, and rides out Black Hole traps; <strong>Aggressive</strong> spends down to a
							thin buffer, seizes undefended planets, and buys its way out of trouble.
						</li>
						<li>
							AI turns play out at a readable pace so you can follow the board, dialogs, and the
							activity log. The <strong>AI Speed</strong> toggle in the HUD header switches between
							<strong>Normal</strong> and <strong>Fast</strong> pacing (your choice is remembered);
							systems that prefer reduced motion step instantly.
						</li>
						<li>
							While an AI Pilot acts, human controls lock so nobody can spend the AI's credits —
							New Match, Help, sound, and the speed toggle stay live.
						</li>
					</ul>
				</section>

				<section class="help-section">
					<h3 class="help-section-title"><Bomb aria-hidden="true" /> Controls</h3>
					<ul class="help-list">
						<li><strong>Roll Dice</strong> moves you; <strong>End Turn</strong> hands over.</li>
						<li>
							Dialogs: Buy / Seize / Pass decide the landing — passing an unclaimed world
							opens an Orbital Auction. Esc or clicking outside passes on dismissible
							dialogs (the hint on each dialog says which); the auction dialog is never
							dismissible.
						</li>
						<li>
							<strong>Trade</strong> (your turn) composes credit / estate / thruster offers;
							the recipient reviews, accepts, or declines.
						</li>
						<li>
							Trapped in the Black Hole? <strong>Pay Fuel</strong> or
							<strong>Use Thrusters</strong> escape in place and end the turn.
						</li>
						<li><strong>New Match</strong> returns to setup; <strong>Help</strong> opens here.</li>
						<li>
							The <Sparkles class="help-inline-icon" aria-hidden="true" /> toggle in the HUD header
							switches between <strong>Classic HUD</strong> and <strong>Enhanced Visuals</strong>
							(animated starfield, tile-by-tile ship stepping, warp streaks) mid-game without
							losing your place. Your choice is remembered; systems that prefer reduced motion
							stay Classic.
						</li>
						<li>
							The <Gauge class="help-inline-icon" aria-hidden="true" /> toggle (AI matches only)
							switches AI Pilot pacing between <strong>Normal</strong> and <strong>Fast</strong>.
						</li>
					</ul>
				</section>
			</div>
		</div>
	</div>
{/if}
