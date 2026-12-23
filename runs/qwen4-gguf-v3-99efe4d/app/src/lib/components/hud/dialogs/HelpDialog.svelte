<script lang="ts">
	import { Dialog as DialogPrimitive } from "bits-ui";
	import { BookOpen, X } from "@lucide/svelte";
	import { AUCTION_MIN_INCREMENT } from "$lib/engine/auction";
	import {
		GALAXY_PRICE,
		GALAXY_RENT,
		LIQUIDATION_RATE,
		PRESSURE_START_ROUND,
		PRESSURE_STEP,
	} from "$lib/engine/economy";
	import { BLACK_HOLE_FUEL_COST, EARTH_GRANT, TURN_LIMIT_ROUNDS } from "$lib/engine/game";
	import { AI_PROFILE_LABELS, AI_PROFILE_TIPS } from "$lib/components/setup/aiProfiles";
	import { gameStore } from "$lib/stores/game.svelte";
	import { cn } from "$lib/utils";

	/**
	 * The Help screen — a full briefing overlay reachable from the Setup screen
	 * and the board HUD without disrupting an active turn. Built directly on
	 * the bits-ui primitives (same motion language as the M2 action dialogs;
	 * the shadcn wrapper would double the backdrop). Copy matches the
	 * implemented rules exactly.
	 */
	function blockDismissal(event: Event): void {
		event.preventDefault();
	}
</script>

<DialogPrimitive.Root open={gameStore.helpOpen} onOpenChange={(next) => !next && gameStore.closeHelp()}>
	<DialogPrimitive.Portal>
		<DialogPrimitive.Overlay class="sm-overlay" data-testid="help-overlay" />
		<DialogPrimitive.Content
			class={cn(
				"sm-panel sm-panel--help",
				"fixed top-1/2 left-1/2 z-50 flex max-h-[86dvh] w-[calc(100%-2rem)] max-w-2xl -translate-x-1/2 -translate-y-1/2 flex-col gap-4 rounded-xl border p-5 sm:p-7",
			)}
			data-testid="help-dialog"
			onEscapeKeydown={blockDismissal}
		>
			<header class="help-header">
				<div>
					<p class="sm-kicker">Mission briefing</p>
					<DialogPrimitive.Title class="sm-title" data-testid="help-title">
						<BookOpen class="help-title-icon" aria-hidden="true" />
						How Space Monopoly works
					</DialogPrimitive.Title>
				</div>
				<button
					type="button"
					class="help-close"
					onclick={gameStore.closeHelp}
					data-testid="help-close-button"
				>
					<X class="size-5" aria-hidden="true" />
					<span class="sr-only">Close help</span>
				</button>
			</header>

			<DialogPrimitive.Description class="sm-desc">
				A complete briefing on the ring, the economy, the decks, and the controls.
			</DialogPrimitive.Description>

			<div class="help-scroll" data-testid="help-body">
				<section class="help-section">
					<h3>Objective</h3>
					<p>
						Be the last pilot standing. Buy planets, charge rent, and bankrupt your
						rivals — a bankrupt pilot leaves the game and their holdings go back up
						for grabs. If the <strong>Turn Limit</strong> modifier is on, the match
						instead ends after {TURN_LIMIT_ROUNDS} rounds and the highest net worth wins.
					</p>
				</section>

				<section class="help-section">
					<h3>Your turn</h3>
					<p>
						Roll 2d6, move clockwise around the 28-space ring, resolve whatever you
						land on, then press <strong>End Turn</strong>. In hotseat, hand the
						controls over — the banner always tells you whose turn is active.
					</p>
				</section>

				<section class="help-section">
					<h3>Special spaces</h3>
					<ul>
						<li>
							<strong>Earth (GO):</strong> collect a {EARTH_GRANT}₡ Mission Grant whenever you
							pass or land on it.
						</li>
						<li>
							<strong>Wormholes:</strong> landing on Wormhole Alpha (7) warps you to
							Wormhole Beta (21). Landing on Beta warps you back to Alpha — and the
							hop crosses Earth, so you collect the grant.
						</li>
						<li>
							<strong>Black Hole (14):</strong> landing here traps your ship in the
							Event Horizon. Escape by rolling doubles (you then move normally), paying
							{BLACK_HOLE_FUEL_COST}₡ fuel, or burning a kept <strong>Escape Thrusters</strong> card for a
							free release. On the 3rd trapped turn the fuel is paid automatically —
							or becomes a debt you must settle.
						</li>
						<li>
							<strong>Galaxies / Warp Gates:</strong> flat {GALAXY_PRICE}₡ to buy; rent scales with
							how many galaxies the owner controls — {GALAXY_RENT.join("₡ / ")}₡.
						</li>
					</ul>
				</section>

				<section class="help-section">
					<h3>Buying, rent &amp; upgrades</h3>
					<ul>
						<li>
							Land on an <strong>unowned</strong> planet or galaxy: buy it at its printed
							price, or pass — passing raises an <strong>Orbital Auction</strong> (below).
						</li>
						<li>
							Land on a <strong>rival's</strong> holding: rent is paid automatically.
						</li>
						<li>
							Own <strong>both</strong> planets of a color pair: base rent doubles and the
							Starbase tier unlocks.
						</li>
						<li>
							Land on <strong>your own</strong> planet: build Upgrades. An Outpost costs
							half the base price (up to 3) and climbs the rent ladder — base, ×4, ×10,
							×20. The Starbase costs the full base price, requires the full pair and 3
							Outposts, and collects the top tier.
						</li>
						<li>
							Selling an Outpost or mortgaging a property raises {Math.round(LIQUIDATION_RATE * 100)}% of its cost; proceeds
							pay any debt first.
						</li>
					</ul>
				</section>

				<section class="help-section">
					<h3>Orbital Auctions</h3>
					<p>
						Pass on an <strong>unowned</strong> planet or galaxy — or be unable to afford
						it — and the deed doesn't sit idle: an <strong>Orbital Auction</strong> opens
						where your ship landed.
					</p>
					<ul>
						<li>
							Every funded pilot joins the roster (anyone who can cover the opening bid, a
							small slice of the list price). Bids climb in <strong>{AUCTION_MIN_INCREMENT}₡ steps</strong>; the
							highest bid wins the deed at exactly that price.
						</li>
						<li>
							When one bidder remains they get a <strong>final call</strong> — bid the
							minimum to win outright, or drop too. If everyone drops, the space stays
							<strong>unclaimed</strong>.
						</li>
						<li>
							A bid is never overbid: the gavel is cash-gated, so no balance can go
							negative. While an AI Pilot is weighing a bid your controls lock, just like
							during an AI turn.
						</li>
					</ul>
				</section>

				<section class="help-section">
					<h3>Direct Asset Trading</h3>
					<p>
						On your turn, open the <strong>Trade</strong> control in the HUD header to propose
						a swap: <strong>credits</strong>, un-upgraded planets and galaxies, and kept
						<strong>Escape Thrusters</strong>.
					</p>
					<ul>
						<li>
							<strong>Tradable vs. non-tradable:</strong> only bare holdings change hands —
							anything you've upgraded or mortgaged is locked out, so a debt can never be
							passed off as an asset.
						</li>
						<li>
							Offers are <strong>non-blocking</strong>: one offer is in flight at a time and
							the recipient answers from their inbox — the Trade control lights up with a gold
							badge. You may withdraw your own pitch; an offer is only voided if a pilot is
							eliminated or the match ends.
						</li>
						<li>
							An offer <strong>survives reloads and turns</strong>, and accepting re-validates
							it against the live board — a stale deal is declined, never executed.
						</li>
						<li>
							<strong>AI Pilots</strong> answer from their profile: a conservative pilot
							demands a healthy net surplus before it accepts, and caps any auction bid below
							its own valuation and cash reserve.
						</li>
					</ul>
				</section>

				<section class="help-section">
					<h3>Sector Pressure (escalation rule)</h3>
					<p>
						Mission Grants keep injecting {EARTH_GRANT}₡ per lap, so a standard match can
						stall in a rent stalemate. From <strong>round
						{PRESSURE_START_ROUND}</strong> onward, every rent climbs
						<strong>+{Math.round(PRESSURE_STEP * 100)}% per completed round</strong> —
						announced in the activity log when it kicks in and shown live in the
						Property Inspector. The first rounds still play at the base curve, and
						matches always end by elimination — there is no hidden turn cap.
					</p>
				</section>

				<section class="help-section">
					<h3>When credits run short</h3>
					<p>
						Unpayable rent, fuel, or card costs open a <strong>liquidation</strong>: sell
						Upgrades and mortgage properties to raise credits, or declare
						<strong>bankruptcy</strong> — you're eliminated, your holdings release to
						unowned, and your remaining credits go to your creditor.
					</p>
				</section>

				<section class="help-section">
					<h3>The card decks</h3>
					<ul>
						<li>
							<strong>Cosmic Anomaly</strong> (spaces 4 &amp; 18): high-variance events —
							gravity surges, solar flares, hyperjumps, windfalls.
						</li>
						<li>
							<strong>Subspace Transmission</strong> (spaces 11 &amp; 25): economy and
							utility — dividends, fees, repairs, and keepable Escape Thrusters.
						</li>
						<li>
							Each deck shuffles before play; no card repeats until the discard pile is
							reshuffled back in.
						</li>
						<li>
							<strong>Escape Thrusters</strong> are kept, not discarded: burn one to leave
							the Black Hole without fuel. It re-enters its deck once burned.
						</li>
						<li>
							A card that moves your ship never collects the Earth grant, and landing on
							another card space via a card does not draw again.
						</li>
					</ul>
				</section>

				<section class="help-section">
					<h3>Fast-Pace Modifiers (optional)</h3>
					<ul>
						<li>
							<strong>Quick Start:</strong> deal 2 random unowned planets to each pilot at
							game start.
						</li>
						<li>
							<strong>Turn Limit:</strong> end the match after {TURN_LIMIT_ROUNDS} rounds; highest net worth
							(credits + holdings, mortgaged at {Math.round(LIQUIDATION_RATE * 100)}%) wins.
						</li>
						<li>
							<strong>Hostile Takeover:</strong> landing on a rival's un-upgraded,
							un-mortgaged planet lets you seize it for 2× its base price — or decline and
							pay the rent as usual.
						</li>
					</ul>
				</section>

				<section class="help-section">
					<h3>AI Pilots</h3>
					<p>
						Every seat on the Setup screen can be flown by a <strong>Human</strong> or an
						<strong>AI Pilot</strong> — mix and match, or set every seat to AI for a
						spectator match. AI Pilots are deterministic: the same board state always
						produces the same decision, and their moves appear in the activity log and
						the board highlights just like yours.
					</p>
					<ul>
						<li>
							<strong>{AI_PROFILE_LABELS.conservative}:</strong> {AI_PROFILE_TIPS.conservative}
						</li>
						<li>
							<strong>{AI_PROFILE_LABELS.aggressive}:</strong> {AI_PROFILE_TIPS.aggressive}
						</li>
						<li>
						<strong>AI Speed</strong> (HUD header, gauge icon): Normal paces each AI
						action at a readable ~1s beat; Fast snaps through at ~0.35s. The preference
						persists across reloads, and reduced-motion players get instant stepping.
					</li>
						<li>
						While an AI Pilot flies, your controls lock automatically — the banner and
						the HUD always show whose turn it is.
					</li>
					</ul>
				</section>

				<section class="help-section">
					<h3>Controls</h3>
					<ul>
						<li><strong>Roll Dice</strong> — take your turn; <strong>End Turn</strong> — hand over.</li>
						<li>Dialogs resolve with a click; the card deck presents each draw once.</li>
						<li><strong>Tap any tile</strong> to open the Property Inspector — full rent table, upgrade ladder, and owner — without ending your turn. Escape closes it.</li>
						<li>
						<strong>Trade</strong> (arrows icon in the HUD header) proposes a swap or, when an
						offer is waiting, reviews it — a gold badge marks an incoming pitch. Passing on an
						unowned landing raises an <strong>Orbital Auction</strong> instead.
					</li>
						<li><strong>Sound</strong> toggles in the HUD header; the preference survives reloads. Every sound is synthesized live — no assets.</li>
						<li><strong>AI Speed</strong> (gauge icon in the HUD header) paces AI Pilot turns; it only appears in matches with an AI seat.</li>
						<li>Matches <strong>autosave</strong> after every move: reload and choose Resume Mission, or start fresh.</li>
						<li>Help is always one tap away — from Setup and from the board HUD.</li>
					</ul>
				</section>
			</div>
		</DialogPrimitive.Content>
	</DialogPrimitive.Portal>
</DialogPrimitive.Root>