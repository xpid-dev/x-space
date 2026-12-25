<script lang="ts">
	import { Building2, Compass, Dices, Gauge, Layers, Target } from "@lucide/svelte";
	import { Badge } from "$lib/components/ui/badge";
	import { getSpace } from "$lib/engine/board";
	import { cardsForDeck, DECK_LABELS } from "$lib/engine/cards";
	import {
		MAX_OUTPOST_LEVEL,
		STARBASE_LEVEL,
		SYSTEM_BONUS_MULTIPLIER,
		upgradeCost,
	} from "$lib/engine/economy";
	import { RENT_SURGE_INTERVAL, RENT_SURGE_START_ROUND } from "$lib/engine/escalation";
	import { BLACK_HOLE_FUEL_COST, EARTH_GRANT, STARTING_CREDITS } from "$lib/engine/game";
	import {
		HOSTILE_TAKEOVER_MULTIPLIER,
		QUICK_START_PROPERTIES,
		TURN_LIMIT_ROUNDS,
	} from "$lib/engine/modifiers";
	import HelpAiSection from "./HelpAiSection.svelte";
	import HelpControlsSection from "./HelpControlsSection.svelte";
	import HelpTradingSection from "./HelpTradingSection.svelte";

	const cosmicCards = cardsForDeck("cosmic-anomaly");
	const subspaceCards = cardsForDeck("subspace-transmission");
	const mercury = getSpace(1);
	const mercuryBuild = mercury.kind === "property" ? upgradeCost(mercury) : 0;
	const moon = getSpace(27);
	const moonBuild = moon.kind === "property" ? upgradeCost(moon) : 0;

	const specialSpaces = [
		{
			name: "Earth (0)",
			body: `Passing or landing on Earth pays the ${EARTH_GRANT} CR Mission Grant.`,
		},
		{
			name: "Wormhole Alpha (7) → Beta (21)",
			body: "Instantly warps 14 spaces forward. Warps never chain.",
		},
		{
			name: "Wormhole Beta (21) → Alpha (7)",
			body: `Warps 14 spaces forward, crossing Earth and collecting the +${EARTH_GRANT} CR grant.`,
		},
		{
			name: "Black Hole (14)",
			body: `Traps your ship. Roll doubles to escape free, or pay ${BLACK_HOLE_FUEL_COST} CR fuel to launch using your rolled total. Staying keeps you trapped. A third trapped non-double auto-launches for ${BLACK_HOLE_FUEL_COST} CR (or spends a held Escape Thruster).`,
		},
		{
			name: "Galaxies / Warp Gates (4)",
			body: "Andromeda, Whirlpool, Sombrero and Triangulum. Rent scales with how many Galaxies the owner controls (1–4), including mortgaged Galaxies.",
		},
		{
			name: "Cosmic Anomaly & Subspace Transmission",
			body: "Two card spaces per deck. Space 4 and 18 draw Cosmic Anomaly; space 11 and 25 draw Subspace Transmission.",
		},
	];

	const modifiers = [
		{
			name: "Quick Start",
			body: `Each commander starts owning ${QUICK_START_PROPERTIES} random, distinct unowned planets (never Galaxies) for free at level 0. No credits are spent; color-pair bonuses apply if a player receives a pair.`,
		},
		{
			name: "Turn Limit",
			body: `The match ends after ${TURN_LIMIT_ROUNDS} completed rounds. A round completes when the turn passes the last active seat. Highest net worth (credits + base price of owned planets and galaxies) wins; ties break on credits, then lowest seat number.`,
		},
		{
			name: "Hostile Takeover",
			body: `Landing on an opponent's un-upgraded (level 0), unmortgaged planet offers to buy it for ${HOSTILE_TAKEOVER_MULTIPLIER}× base price before rent. Accept to transfer the title and waive rent; decline or fall short and normal rent applies. Galaxies are excluded.`,
		},
	];
</script>

<div class="space-y-4 sm:space-y-5">
	<section class="help-section" id="help-objective">
		<h3 class="help-heading">
			<Target class="size-4" />
			Objective & Victory
		</h3>
		<p class="help-text">
			Start with <strong class="text-white">{STARTING_CREDITS.toLocaleString("en-US")} CR</strong>. Each
			seat is a Human commander or an AI Pilot — see AI Pilots below.
			Claim planets and Galaxies, charge rent when rivals land on them, and build Outposts and
			Starbases for leverage. The last active commander standing wins.
		</p>
		<p class="help-text">
			With the <strong class="text-white">Turn Limit</strong> modifier enabled, the match instead
			ends after {TURN_LIMIT_ROUNDS} completed rounds and the highest net worth wins.
		</p>
	</section>

	<section class="help-section" id="help-turn">
		<h3 class="help-heading">
			<Dices class="size-4" />
			Turn Structure — Roll → Move → Resolve
		</h3>
		<ol class="help-list list-decimal">
			<li>
				<strong class="text-white">Roll</strong>: roll 2d6 on your turn. If trapped in the Black
				Hole, resolve the Event Horizon rule below.
			</li>
			<li>
				<strong class="text-white">Move</strong>: advance clockwise that many spaces, collecting
				{EARTH_GRANT} CR each time you pass or land on Earth. Wormholes warp immediately.
			</li>
			<li>
				<strong class="text-white">Resolve</strong>: resolve the destination — buy or pass an
				unclaimed space, upgrade an owned planet, pay rent, draw a card, or enter liquidation.
			</li>
			<li>
				<strong class="text-white">End Turn</strong>: hand the console to the next active
				commander. The turn-handoff banner announces who is up.
			</li>
		</ol>
	</section>

	<section class="help-section" id="help-spaces">
		<h3 class="help-heading">
			<Compass class="size-4" />
			Special Spaces
		</h3>
		<div class="help-grid">
			{#each specialSpaces as space (space.name)}
				<div class="help-card">
					<p class="help-card-title">{space.name}</p>
					<p class="help-card-body">{space.body}</p>
				</div>
			{/each}
		</div>
		<p class="help-text">
			<strong class="text-white">Black Hole choice details</strong>: a non-double roll while trapped
			lets you pay {BLACK_HOLE_FUEL_COST} CR fuel to launch with that roll or stay. If you cannot
			cover the full {BLACK_HOLE_FUEL_COST} CR fee, paying enters liquidation for the full amount
			(never clamped). Doubles always escape free. On the third trapped launch attempt, a held
			Escape Thruster is spent automatically before any fuel fee is charged.
		</p>
	</section>

	<section class="help-section" id="help-economy">
		<h3 class="help-heading">
			<Building2 class="size-4" />
			Economy, Rent & Upgrades
		</h3>
		<div class="help-grid">
			<div class="help-card">
				<p class="help-card-title">Buying & Rent</p>
				<p class="help-card-body">
					Landing on an unclaimed space you can afford offers a buy prompt; pass to send it to an
					Orbital Auction among remaining solvent players. If you cannot afford it, it goes straight
					to auction. Landing on a rival's space pays rent automatically from your treasury.
				</p>
			</div>
			<div class="help-card">
				<p class="help-card-title">System Bonus</p>
				<p class="help-card-body">
					Owning both planets in a color pair multiplies the active rent tier by
					{SYSTEM_BONUS_MULTIPLIER}× and unlocks the Starbase tier. Mortgaged spaces charge 0 rent
					but still count as owned for pairs and Galaxy scaling.
				</p>
			</div>
			<div class="help-card">
				<p class="help-card-title">On-Landing Upgrades</p>
				<p class="help-card-body">
					When you land on a planet you own, you may build while you remain there. Outposts go up
					to tier {MAX_OUTPOST_LEVEL}; tier {STARBASE_LEVEL} is a Starbase and requires the full
					color pair. Each build costs half the planet's base price (rounded), e.g.{" "}
					{mercuryBuild} CR on Mercury and {moonBuild} CR on The Moon.
				</p>
			</div>
			<div class="help-card">
				<p class="help-card-title">Market Surge</p>
				<p class="help-card-body">
					Charged rents escalate as a match runs long: ×1 in rounds 1–2, then +1× every
					{RENT_SURGE_INTERVAL} rounds starting at round {RENT_SURGE_START_ROUND} (×2 in rounds 3–4,
					×3 in rounds 5–6, and so on). Base tables in the Sector Inspector preview the surged
					amount, keeping endgames decisive without a hidden round cap.
				</p>
			</div>
			<div class="help-card">
				<p class="help-card-title">Liquidation & Bankruptcy</p>
				<p class="help-card-body">
					If a rent or card fee exceeds your credits, liquidation opens for the full debt. Sell
					upgrade levels for half their build cost, or mortgage bare assets for half base price.
					Mortgaging requires level 0. Once credits cover the debt it settles automatically.
					Declaring bankruptcy eliminates you: remaining credits go to the creditor (or bank) and
					your assets return unowned.
				</p>
			</div>
		</div>
		<HelpTradingSection />
	</section>

	<section class="help-section" id="help-cards">
		<h3 class="help-heading">
			<Layers class="size-4" />
			Card Decks
		</h3>
		<p class="help-text">
			Each deck has {cosmicCards.length} unique cards. Draws never repeat until the draw pile is
			exhausted; then the discard pile is shuffled into a fresh draw pile. Effects apply when you
			press Continue. Relocation cards (Hyperjump, Gravity Surge) move your ship and resolve the
			new landing — including purchase, rent, upgrade or Hostile Takeover prompts.
		</p>
		<div class="grid gap-3 sm:grid-cols-2">
			<div class="help-deck help-deck-anomaly">
				<div class="flex items-center justify-between gap-2">
					<p class="help-card-title text-rose-200">{DECK_LABELS["cosmic-anomaly"]}</p>
					<Badge variant="outline" class="border-rose-300/30 bg-rose-400/10 font-mono text-[0.55rem] uppercase text-rose-200">
						{cosmicCards.length} cards
					</Badge>
				</div>
				<ul class="mt-2 space-y-1.5">
					{#each cosmicCards as card (card.id)}
						<li class="help-card-row">
							<span class="help-card-name">{card.name}</span>
							<span class="help-card-summary">{card.summary}</span>
						</li>
					{/each}
				</ul>
			</div>
			<div class="help-deck help-deck-subspace">
				<div class="flex items-center justify-between gap-2">
					<p class="help-card-title text-cyan-200">{DECK_LABELS["subspace-transmission"]}</p>
					<Badge variant="outline" class="border-cyan-300/30 bg-cyan-400/10 font-mono text-[0.55rem] uppercase text-cyan-200">
						{subspaceCards.length} cards
					</Badge>
				</div>
				<ul class="mt-2 space-y-1.5">
					{#each subspaceCards as card (card.id)}
						<li class="help-card-row">
							<span class="help-card-name">{card.name}</span>
							<span class="help-card-summary">{card.summary}</span>
						</li>
					{/each}
				</ul>
			</div>
		</div>
		<p class="help-text">
			<strong class="text-white">Escape Thrusters</strong>: when drawn you choose Keep or Discard.
			Keeping it removes it from the deck cycle and stores it on your ship. Spend it from the
			Black Hole choice to launch free (no fuel), or let it auto-launch you on a third trapped
			attempt. A spent Thruster returns to the discard pile; held Thrusters return to the discard
			pile if you go bankrupt.
		</p>
	</section>

	<section class="help-section" id="help-modifiers">
		<h3 class="help-heading">
			<Gauge class="size-4" />
			Optional Fast-Pace Modifiers
		</h3>
		<p class="help-text">
			All three modifiers are off by default and are selected on the setup screen before launch.
		</p>
		<div class="help-grid">
			{#each modifiers as modifier (modifier.name)}
				<div class="help-card">
					<p class="help-card-title">{modifier.name}</p>
					<p class="help-card-body">{modifier.body}</p>
				</div>
			{/each}
		</div>
		<p class="help-text">
			Hostile Takeover applies to card-driven landings too (for example, Hyperjump onto The Moon).
			Turn Limit finalizes immediately when a bankruptcy hand-off wraps past round{" "}
			{TURN_LIMIT_ROUNDS}.
		</p>
	</section>

	<HelpAiSection />
	<HelpControlsSection />
</div>
