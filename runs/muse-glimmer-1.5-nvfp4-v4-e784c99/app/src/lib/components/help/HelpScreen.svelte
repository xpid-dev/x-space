<script lang="ts">
	import { Button } from "$lib/components/ui/button";
	import { Card, CardContent, CardHeader, CardTitle } from "$lib/components/ui/card";
	import { ANOMALY_CARDS, SUBSPACE_CARDS, effectSummary } from "$lib/engine/cards";
	import {
		GALAXY_RENT,
		RENT_ESCALATION_CAP,
		RENT_ESCALATION_PER_ROUND,
		RENT_ESCALATION_START_ROUND,
	} from "$lib/engine/economy";
	import { BLACK_HOLE_FUEL_COST, EARTH_GRANT, STARTING_CREDITS, TURN_LIMIT_ROUNDS } from "$lib/engine/types";
	import { ArrowLeft } from "@lucide/svelte";

	let { onBack }: { onBack: () => void } = $props();

	const sections: { title: string; body: string[] }[] = [
		{
			title: "Objective & Victory",
			body: [
				`Start with ${STARTING_CREDITS.toLocaleString()} CR. Buy sectors, collect rent, and build up.`,
				"Last commander standing wins: bankrupt players are eliminated and the match ends when one remains.",
				`With the Turn Limit modifier, the match ends after ${TURN_LIMIT_ROUNDS} rounds and the highest net worth (credits + property value; mortgaged sectors count half, upgrades do not count) wins. Ties go to the earliest player.`,
			],
		},
		{
			title: "Turn Structure",
			body: [
				"Roll the dice, fly clockwise tile by tile, then resolve the landing space. Press END TURN to hand the console to the next commander.",
				"Passing or landing on Earth (Sector 00) collects the Mission Grant of +" + EARTH_GRANT + " CR.",
			],
		},
		{
			title: "Special Spaces",
			body: [
				"Wormhole Alpha (07) warps you forward 14 sectors to Wormhole Beta (21); Beta warps back to Alpha and pays the Earth grant. Warps never chain.",
				`Black Hole (14): landing traps your ship. Roll doubles to escape and move, or pay ${BLACK_HOLE_FUEL_COST} CR fuel. Three failed rolls auto-burn the fuel if you can afford it.`,
				`Galaxies (Andromeda, Whirlpool, Sombrero, Triangulum) scale rent by galaxies owned: 1 → ${GALAXY_RENT[0]} CR · 2 → ${GALAXY_RENT[1]} CR · 3 → ${GALAXY_RENT[2]} CR · 4 → ${GALAXY_RENT[3]} CR. Galaxies never upgrade.`,
			],
		},
		{
			title: "Buying, Rent & Upgrades",
			body: [
				"Landing on an unowned property or galaxy offers a BUY / PASS choice (only when you can afford it). Passing — or landing without enough credits for the list price — opens an Orbital Auction instead of leaving the sector unowned.",
				"Owning both sectors of a pair doubles base rent (System Bonus) and unlocks the Starbase tier.",
				"Landing on your own property offers an upgrade: up to 3 Outposts, then a Starbase (pair only). Each build costs the sector's base rent.",
			`Late-round escalation (all matches): from round ${RENT_ESCALATION_START_ROUND}, rent grows ${Math.round(RENT_ESCALATION_PER_ROUND * 100)}% per round, capped at ×${RENT_ESCALATION_CAP} the printed schedule. This counters Mission Grant inflation so standard matches end by elimination without a hidden round cap.`,
			"Click any board tile for a Sector Tactical Dossier: full rent table, owner, upgrade and mortgage values. It never disturbs the active turn.",
				"If rent exceeds your credits, liquidate: sell upgrades for 50% of build cost or mortgage a level-0 sector for 50% of price. If you still cannot pay, declare bankruptcy.",
			],
		},
		{
			title: "Orbital Auctions & Trading",
			body: [
				"Orbital Auctions: when you pass on (or cannot afford) an unclaimed Planet or Galaxy, every solvent player with at least the opening bid (10% of list price, minimum 10 CR) bids in rotation. Bids rise in 10 CR steps — use QUICK BID or a custom amount, or DROP OUT. The last bidder standing wins and pays the bid; if everyone drops out, the sector stays unowned. AI Pilots bid only up to their valuation: pair completions up to list price (reserve-exempt), galaxies with a synergy premium, other sectors at 60% (Conservative) or 80% (Aggressive) of list price.",
				"Direct Trading: before rolling or while managing your turn, open TRADE and propose credits, un-upgraded and unmortgaged Planets/Galaxies, and held Escape Thrusters to any other solvent player. Upgraded or mortgaged sectors cannot be traded. Human recipients Accept or Decline; AI Pilots evaluate the offer deterministically — Conservative accepts only when what it receives is worth at least what it gives (pair completions count 1.5x, galaxies gain a synergy premium, thrusters count 100 CR), Aggressive tolerates up to 10% shortfall. Accepted trades apply atomically, so System Bonuses, Starbase eligibility and net worth update immediately.",
			],
		},
		{
			title: "Card Decks",
			body: [
				`Cosmic Anomaly spaces draw from a shuffled ${ANOMALY_CARDS.length}-card deck; Subspace Transmission spaces draw from a shuffled ${SUBSPACE_CARDS.length}-card deck. Drawn cards are discarded and reshuffled when the deck runs out, so no card repeats within a cycle.`,
				"Card moves never collect the Earth grant and never chain into another space's effect.",
				"Escape Thrusters (Subspace) is kept in hand: the next Black Hole trap is cancelled and you return to Earth free. It is not kept if you already hold one — no stacking.",
				"If a card payment exceeds your credits, the full amount becomes a liquidation debt owed to the void after you acknowledge the card.",
			],
		},
		{
			title: "Fast-Pace Modifiers (Setup)",
			body: [
				"Quick Start: deal 2 random distinct properties to each player at the start, free.",
				`Turn Limit: end the match after ${TURN_LIMIT_ROUNDS} rounds; highest net worth wins.`,
				"Hostile Takeover: landing on an opponent's un-upgraded, unmortgaged property offers to seize it for 2× its price (only when affordable). Accepting pays the owner; declining charges no rent.",
			],
		},
		{
			title: "AI Pilots",
			body: [
				"On the Setup screen, toggle any seat between HUMAN and AI PILOT, then pick a strategy profile. Mix human and AI commanders, or make all seats AI for a spectator match — AI turns play themselves with readable pauses.",
				"Conservative keeps a 400 CR reserve: it buys pair completions and cheap sectors when the buffer stays safe, upgrades only when at least 300 CR would remain, takes over only pair completions, and pays Black Hole fuel immediately.",
				"Aggressive keeps a 150 CR reserve: it buys early, upgrades when at least 100 CR would remain, takes over when the buffer allows, and rolls for doubles in the Black Hole before paying fuel.",
				"AI Pilots also liquidate lowest-impact assets first — selling the highest Outpost level, then mortgaging the lowest-rent sector — and declare bankruptcy only when nothing can be sold.",
				"The AI: NORMAL / AI: FAST toggle in the Command Deck changes the pause between AI actions (Fast is about 0.4×) and is remembered. With reduced motion enabled, AI turns step instantly.",
				"While an AI Pilot is acting, decision dialogs are hidden and ROLL / END TURN lock — use NEW GAME to stop a match at any time.",
			],
		},
		{
			title: "Controls",
			body: [
				"ROLL DICE to move, BUY / PASS and BUILD / DECLINE on landing prompts, QUICK BID / custom BID / DROP OUT in an Orbital Auction, TRADE to propose a deal, ACCEPT / DECLINE a pending offer, ACKNOWLEDGE for cards, TAKE OVER / DECLINE for hostile takeovers, and END TURN when finished.",
				"Use HELP any time — from Setup or the Command Deck — without disturbing the active turn. NEW GAME returns to Setup.",
			],
		},
	];
</script>

<main class="help-root">
	<div class="help-frame">
		<header class="flex flex-wrap items-center gap-3">
			<Button variant="outline" class="min-h-11" data-testid="help-back" onclick={onBack}>
				<ArrowLeft size={16} /> BACK
			</Button>
			<div>
				<p class="micro-label">Cassini Telemetry · Flight Manual</p>
				<h1 class="font-display text-3xl font-bold tracking-[0.1em]">HOW TO PLAY</h1>
			</div>
		</header>

		{#each sections as section (section.title)}
			<Card>
				<CardHeader><CardTitle class="font-display tracking-widest">{section.title.toUpperCase()}</CardTitle></CardHeader>
				<CardContent class="flex flex-col gap-2">
					{#each section.body as line (line)}
						<p class="font-mono text-xs leading-5 text-muted-foreground">{line}</p>
					{/each}
				</CardContent>
			</Card>
		{/each}

		<Card>
			<CardHeader><CardTitle class="font-display tracking-widest">COSMIC ANOMALY DECK</CardTitle></CardHeader>
			<CardContent class="grid gap-1.5 sm:grid-cols-2">
				{#each ANOMALY_CARDS as card (card.id)}
					<p class="font-mono text-[11px] leading-5"><span class="font-semibold" style="color: var(--space-anomaly)">{card.title}</span> — {effectSummary(card.effect)}</p>
				{/each}
			</CardContent>
		</Card>

		<Card>
			<CardHeader><CardTitle class="font-display tracking-widest">SUBSPACE TRANSMISSION DECK</CardTitle></CardHeader>
			<CardContent class="grid gap-1.5 sm:grid-cols-2">
				{#each SUBSPACE_CARDS as card (card.id)}
					<p class="font-mono text-[11px] leading-5"><span class="font-semibold" style="color: var(--space-subspace)">{card.title}</span> — {effectSummary(card.effect)}</p>
				{/each}
			</CardContent>
		</Card>
	</div>
</main>

<style>
	.help-root {
		min-height: 100dvh;
		overflow-y: auto;
		padding: 16px;
		background: var(--background);
	}
	.help-frame {
		width: min(100%, 860px);
		margin: 0 auto;
		display: flex;
		flex-direction: column;
		gap: 14px;
	}
	.micro-label {
		font-family: var(--font-mono);
		font-size: 10px;
		letter-spacing: 0.2em;
		text-transform: uppercase;
		color: var(--micro-foreground);
	}
</style>
