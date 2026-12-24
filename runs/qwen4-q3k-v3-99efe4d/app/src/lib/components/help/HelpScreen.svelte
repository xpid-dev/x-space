<script lang="ts">
	import { ArrowLeft, Bot, CircleQuestionMark } from "@lucide/svelte";
	import { Button } from "$lib/components/ui/button";
	import { ScrollArea } from "$lib/components/ui/scroll-area";
	import { AI_PROFILES } from "$lib/engine/ai";
	import {
		PRESSURE_GROWTH,
		PRESSURE_START_ROUND,
		pressureMultiplier,
	} from "$lib/engine/economy";

	/**
	 * The Mission Manual — how the game works, reachable from the Setup screen
	 * and the board HUD without disturbing an active turn. Copy mirrors the
	 * implemented rules exactly (engine constants included).
	 */
	let { onBack }: { onBack: () => void } = $props();
</script>

<main class="help" data-testid="help">
	<div class="help-inner">
		<header class="help-header">
			<div class="help-heading">
				<p class="help-kicker">Mission Manual</p>
				<h1 class="help-title">How to Play</h1>
			</div>
			<Button
				variant="outline"
				size="lg"
				class="help-back"
				onclick={() => onBack()}
				data-testid="help-back"
			>
				<ArrowLeft class="btn-icon" aria-hidden="true" /> Back
			</Button>
		</header>

		<ScrollArea class="help-scroll" data-testid="help-scroll">
			<div class="help-grid">
				<section class="help-section" aria-labelledby="help-objective">
					<h2 class="help-h2" id="help-objective">Objective</h2>
					<p>
						Outlast or out-earn your rivals. Every ship launches from Earth with 1,500 CR. A
						match ends when every opponent has gone bankrupt — or, with the Turn Limit
						modifier on, after 20 rounds, when the highest <strong>net worth</strong> wins
						(credits + unmortgaged planet values + upgrade resale values; ties go to the
						lowest player number).
					</p>
				</section>

				<section class="help-section" aria-labelledby="help-turn">
					<h2 class="help-h2" id="help-turn">Turn Structure</h2>
					<p>
						Roll 2d6 → move clockwise → resolve the landing space → End Turn. Landing on
						or passing Earth pays the 200 CR Mission Grant. On landing:
					</p>
					<ul>
						<li><strong>Unclaimed planet / galaxy</strong> — Buy, or Pass to hand it to an <a href="#help-negotiation">Orbital Auction</a>.</li>
						<li><strong>Opponent's planet</strong> — rent is charged automatically (a debt if you can't pay).</li>
						<li><strong>Your planet</strong> — you may build an upgrade.</li>
						<li><strong>Card space</strong> — draw a Cosmic Anomaly or Subspace Transmission card.</li>
					</ul>
				</section>

				<section class="help-section" aria-labelledby="help-spaces">
					<h2 class="help-h2" id="help-spaces">Special Spaces</h2>
					<ul>
						<li><strong>Earth (GO)</strong> — +200 CR when you pass or land.</li>
						<li><strong>Wormhole Alpha</strong> — warps 14 forward to Wormhole Beta. No grant.</li>
						<li><strong>Wormhole Beta</strong> — warps 14 forward to Wormhole Alpha, passing Earth (+200 CR). Warps never chain.</li>
						<li><strong>Black Hole</strong> — traps your ship in the Event Horizon. Escape by rolling doubles, paying 50 CR fuel before you roll, or holding an Escape Thrusters card (burns automatically, free). On trapped turn 3 the engine auto-pays fuel — if you can't afford it, it becomes a bank debt.</li>
						<li><strong>Galaxies</strong> — Andromeda, Whirlpool, Sombrero, Triangulum (200 CR). Base rent 25, CR doubling per galaxy the owner controls (25 CR / 50 / 100 / 200).</li>
						<li><strong>Card spaces</strong> — Cosmic Anomaly (spaces 4 &amp; 18) and Subspace Transmission (spaces 11 &amp; 25).</li>
					</ul>
				</section>

				<section class="help-section" aria-labelledby="help-economy">
					<h2 class="help-h2" id="help-economy">Economy &amp; Upgrades</h2>
					<p>
						16 planets in 8 color pairs. Rent climbs ×1 / ×5 / ×15 / ×25 / ×40 from bare
						land through 3 Outposts to a Starbase. <strong>System Bonus:</strong> own both
						halves of a color pair and rent doubles — and the Starbase tier unlocks.
						Outposts cost half the purchase price; selling one refunds half of that.
						Mortgaging pays 50% of price, but upgrades must be sold first.
					</p>
					<p>
						Can't pay a debt? Liquidate — sell upgrades, mortgage worlds — or declare
						bankruptcy: your worlds return to unowned. The last solvent crew wins.
					</p>
					<p>
						<strong>Sector Pressure:</strong> from round {PRESSURE_START_ROUND}, rents escalate
						×{PRESSURE_GROWTH} every round (so round 12 rents are ×{pressureMultiplier(12).toFixed(2)}).
						Stalemate is not an option — the escalating
						pressure forces a decision, and elimination remains the only way to end a match.
					</p>
				</section>

				<section class="help-section" aria-labelledby="help-negotiation">
					<h2 class="help-h2" id="help-negotiation">Auctions &amp; Trading</h2>
					<p>
						<strong>Orbital Auctions:</strong> when a pilot passes on (or cannot afford) an
						unclaimed planet or galaxy, it goes up for auction instead of staying unowned.
						Bidding starts clockwise after the passer — the passer may bid too — at 10% of
						list price (minimum 10 CR). Quick-bid or type a custom amount; every bid must
						beat the last by the increment. <strong>Drop Out</strong> at any time — dropping
						voids your bid. The auction ends when one bidder remains, but only a pilot who
						<strong>actually bid</strong> wins: if everyone drops, the world stays unowned.
					</p>
					<p>
						<strong>Direct Asset Trading:</strong> before rolling, any solvent pilot may offer
						credits, un-upgraded Planets &amp; Galaxies, and Escape Thrusters to any rival —
						human or AI. Upgraded worlds (Outposts / Starbases) and mortgaged deeds cannot
						transfer. A pending offer blocks the turn until the recipient accepts, declines,
						or the proposer withdraws.
					</p>
					<p>
						AI Pilots never <em>propose</em> trades — they evaluate offers against their cash
						reserve and their appetite for color pairs and galaxies, then accept or decline.
						At auctions they bid only up to a profile-aware ceiling, so an AI can never
						overbid itself into bankruptcy.
					</p>
				</section>

				<section class="help-section" aria-labelledby="help-cards">
					<h2 class="help-h2" id="help-cards">Card Decks</h2>
					<p>
						Each deck shuffles before play; no card repeats within a cycle, and the discard
						pile reshuffles when the draw pile runs out.
					</p>
					<ul>
						<li><strong>Cosmic Anomaly</strong> — high-variance hits: Gravity Surge (straight to the Black Hole), Solar Flare (25 CR per upgrade tier you control), Hyperjump (straight to The Moon), pirate tithes, drifts, and stardust windfalls.</li>
						<li><strong>Subspace Transmission</strong> — economy &amp; utility: Mining Dividend (+100 CR), Hull Repair (−50 CR), supply runs, and <strong>Escape Thrusters</strong> — keep the card; it burns automatically for a free Black Hole exit.</li>
						<li>Both decks carry one card where nothing happens.</li>
					</ul>
				</section>

				<section class="help-section" aria-labelledby="help-mods">
					<h2 class="help-h2" id="help-mods">Fast-Pace Modifiers</h2>
					<p>Optional, off by default, chosen at setup:</p>
					<ul>
						<li><strong>Quick Start</strong> — deal 2 random unowned planets to each ship at launch.</li>
						<li><strong>Turn Limit</strong> — the match ends after 20 rounds; highest net worth wins (ties → lowest player number).</li>
						<li><strong>Hostile Takeover</strong> — land on an opponent's un-upgraded, unmortgaged planet and buy it from them for 2× its price. Only offered when you can afford it; decline and normal rent applies.</li>
					</ul>
				</section>

				<section class="help-section" aria-labelledby="help-ai">
					<h2 class="help-h2" id="help-ai">
						<Bot class="help-h2-icon" aria-hidden="true" /> AI Pilots
					</h2>
					<p>
						Every seat can be flown by a Human or handed to an autonomous <strong>AI Pilot</strong>
						at setup — mix the two, or set every seat to AI for a spectator match. AI Pilots play by
						the same rules as you: they buy, build, escape the Black Hole, seize planets under
						Hostile Takeover, and liquidate to avoid bankruptcy. Each pilot runs one of two
						strategy profiles:
					</p>
					<ul>
						{#each AI_PROFILES as profile (profile.id)}
							<li>
								<strong>{profile.label}</strong> — {profile.blurb}
							</li>
						{/each}
					</ul>
					<p>
						<strong>AI Speed</strong> — the gauge button in the HUD (visible when an AI seat is in
						the match) toggles turn pacing between <strong>Normal</strong> and <strong>Fast</strong>;
						the choice persists across sessions. Under <em>reduced motion</em> the AI steps instantly.
						While an AI Pilot is flying, its buttons and dialogs lock so you can watch without
						accidentally playing its turn — the activity log narrates every decision.
					</p>
				</section>

				<section class="help-section" aria-labelledby="help-controls">
					<h2 class="help-h2" id="help-controls">Controls</h2>
					<p>
						Roll Dice and End Turn drive the turn. Buy &amp; Pass, Build &amp; Skip, and
						Pay Fuel appear when relevant. <strong>Trade</strong> opens the offer form before
						you roll. The liquidation panel opens when a debt comes
						due: sell upgrades, mortgage worlds, settle, or declare bankruptcy. This manual
						is reachable from setup and the HUD without disturbing the active turn.
						Hotseat play: pass the device — the turn banner always announces whose move it
						is, and AI seats announce themselves as engaged pilots.
					</p>
				</section>

				<section class="help-section" aria-labelledby="help-cockpit">
					<h2 class="help-h2" id="help-cockpit">Cockpit &amp; Session</h2>
					<ul>
						<li><strong>Property Inspector</strong> — click or tap any tile (or focus it and press Enter) to survey its full rent table, upgrade cost, mortgage value, and owner. It never disrupts the active turn.</li>
						<li><strong>Sound</strong> — synthesized dice, thrusters, and warp effects. Toggle mute with the speaker button in the HUD; the preference persists.</li>
						<li><strong>Autosave</strong> — every turn is saved automatically. Leave and return: the Setup screen offers to resume your mission, or start a new one.</li>
					</ul>
				</section>
			</div>
			<p class="help-footer">
				<CircleQuestionMark class="help-footer-icon" aria-hidden="true" />
				Copy verified against the engine — no stale rules here.
			</p>
		</ScrollArea>
	</div>
</main>