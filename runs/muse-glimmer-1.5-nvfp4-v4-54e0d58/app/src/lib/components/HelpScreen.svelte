<script lang="ts">
	import { X } from '@lucide/svelte';
	import { COSMIC_CARDS, SUBSPACE_CARDS } from '$lib/engine/cards';
	import { AI_PROFILES } from '$lib/engine/ai';
	import { AI_PROFILE_IDS } from '$lib/engine/players';
	import { Button } from '$lib/components/ui/button';
	import { Card, CardContent, CardHeader, CardTitle } from '$lib/components/ui/card';

	interface Props {
		onClose: () => void;
	}

	let { onClose }: Props = $props();

	const sections = [
		{
			title: 'Objective',
			body: 'Be the last fleet standing. Land on unowned planets and Galaxies to claim them, build Outposts and Starbases to raise rent, and charge opponents rent when they land on your territory. A player who cannot cover rent after selling and mortgaging goes bankrupt and is eliminated. With the Turn Limit modifier, the highest net worth after 20 rounds wins instead.',
		},
		{
			title: 'Your Turn',
			body: 'Roll the dice, then move forward that many spaces. Passing Earth (space 0) or landing on it grants 200 CR. Resolve whatever you land on — buy, build, pay rent, draw a card, or take a wormhole — then End Turn. Pass the screen to the next captain: the banner at the top always names whose turn it is.',
		},
		{
			title: 'Special Spaces',
			body: 'Earth (0): +200 CR when passing or landing. Wormhole Alpha (7): warp forward 14 spaces to Wormhole Beta (21). Wormhole Beta (21): warp forward 14 spaces to Wormhole Alpha, passing Earth for +200 CR. Black Hole (14): landing traps your ship. Escape by rolling doubles, paying 50 CR of fuel, or surviving three failed attempts (the third attempt auto-pays 50 CR if you can afford it). A kept Escape Thrusters card escapes free.',
		},
		{
			title: 'Buying, Rent & Upgrades',
			body: 'Unowned properties and Galaxies open a Buy/Pass prompt. Passing — or passing because you cannot afford the list price — opens an Orbital Auction instead (see below). Rent: properties charge by build tier; owning both properties in a color pair (the System Bonus) doubles base rent. Galaxies charge more the more Galaxies you own (1–4). When you land on your own property, you may build: Outposts cost half the price (up to 3), then a Starbase — but only with the full color pair. Mortgaged properties collect no rent, cannot be upgraded, and break pair and Galaxy counts. Late-round rent escalation: rent grows ×1.6 each round (round 1 ×1, round 2 ×1.6, …) and caps at ×20 from round 8 — so matches end by elimination in 10–20 minutes without a round cap. Click any tile to inspect its rent table, upgrade cost, and owner.'
		},
		{
			title: 'Orbital Auctions',
			body: 'Passing on an unclaimed Planet or Galaxy does not leave it unowned by default: an Orbital Auction opens among the other solvent players. Bidding starts at 10% of the list price (minimum 10 CR) and rises in 10 CR increments around active bidders. Bid with the quick-increment button or a custom amount, or drop out — once you are the high bidder you cannot drop, but if everyone else drops out you win at your current bid. If every bidder drops out, the space stays unowned. AI Pilots bid only when the next bid keeps their cash reserve and the asset is worth it to their strategy — pair completions and Galaxy collections score highest.'
		},
		{
			title: 'Direct Trading',
			body: 'Use the Trade button in Mission Control (before or during turn management, while no decision is pending) to propose a deal with any other solvent player. You can trade credits, un-upgraded and un-mortgaged Planets and Galaxies, and kept Escape Thrusters cards. Upgraded Planets (with Outposts or a Starbase) and mortgaged assets cannot be traded — they stay disabled in the dialog. Human recipients review, accept, or decline; accepted trades apply atomically, re-owning assets and recalculating System Bonus and Starbase eligibility. AI Pilots value a trade by list price plus pair-completion and Galaxy synergy bonuses (thrusters are worth 50 CR): Conservative pilots accept only fair-or-better deals, Aggressive pilots accept slightly lopsided ones. Trades cannot be made while a decision, auction, or another trade is pending.'
		},
		{
			title: 'Liquidation & Bankruptcy',
			body: 'If rent exceeds your credits, sell built tiers for half their build cost or mortgage unbuilt property for half its price. The debt settles automatically once covered. If you still cannot pay, declare bankruptcy: the creditor takes your remaining credits and your properties return to unowned.',
		},
		{
			title: 'Cosmic Anomaly Cards',
			body: 'High-variance events. Drawn cards apply immediately; card payments floor at 0 and never bankrupt you. Move cards land you on the new space, which resolves normally (buy, build, rent) — but never draws a second card.',
		},
		{
			title: 'Subspace Transmission Cards',
			body: 'Economy and utility events, including Escape Thrusters: keep the card, then use it from Mission Control to leave the Black Hole free. Card payments floor at 0 and never bankrupt you.',
		},
		{
			title: 'Fast-Pace Modifiers (optional)',
			body: 'Quick Start: each captain is dealt 2 random properties free at launch. Turn Limit: the match ends after 20 rounds; highest net worth (credits + full price of owned properties and Galaxies) wins. Hostile Takeover: landing on an opponent\u2019s un-upgraded, un-mortgaged property offers a buyout at 2× price — passing owes no rent either. All modifiers are off unless you enable them in Setup.',
		},
		{
			title: 'AI Pilots',
			body: 'In Setup, switch any seat to AI Pilot and it plays itself — mix humans and pilots freely, or make every seat an AI for a hands-free spectator match. AI Pilots decide by fixed rules: they keep a cash reserve, chase color-pair completions and Galaxy collections, build Outposts and Starbases when their buffer stays safe, escape the Black Hole with thrusters or fuel when it is worth it, take over pair-completing planets, and liquidate their cheapest assets first before ever going bankrupt. In auctions they bid only within their reserve; in trades they accept fair or strategically useful offers and decline lopsided ones. They are fully deterministic given the dice. AI Speed (Normal or Fast, in Mission Control) paces how quickly an AI turn steps through its decisions; with reduced motion enabled, AI turns step instantly.',
		},
		{
			title: 'AI Strategies',
			body: AI_PROFILE_IDS.map((id) => `${AI_PROFILES[id].label}: ${AI_PROFILES[id].description}`).join(' '),
		},
		{
			title: 'Controls',
			body: 'Roll Dice to move. Pay 50 Fuel or Use Escape Thrusters while trapped. Buy / Pass and Build / Skip appear on landing; passing opens an Orbital Auction. Trade from Mission Control to propose deals. During liquidation, sell upgrades or mortgage properties, or declare bankruptcy. End Turn passes play. Help is available here and from the Mission Control HUD without interrupting the active turn.',
		},
	];
</script>

<div
	class="fixed inset-0 z-[60] overflow-y-auto bg-slate-950/90 p-4 backdrop-blur-sm"
	data-testid="help-screen"
	role="dialog"
	aria-modal="true"
	aria-label="How to play"
>
	<div class="mx-auto flex min-h-full w-full max-w-3xl flex-col justify-center py-6">
		<Card class="border-cyan-300/20 bg-slate-950/95 shadow-[0_0_60px_rgba(34,211,238,0.15)]">
			<CardHeader class="flex flex-row items-start justify-between gap-4">
				<div>
					<CardTitle class="text-2xl font-black tracking-tight text-white">HOW TO <span class="text-cyan-300">PLAY</span></CardTitle>
					<p class="mt-1 text-sm text-slate-400">Space Monopoly — hotseat fleet command for 2–4 captains.</p>
				</div>
				<Button variant="outline" size="sm" class="min-h-11 min-w-11 shrink-0" data-testid="help-close" onclick={onClose} aria-label="Close help">
					<X class="h-5 w-5" />
				</Button>
			</CardHeader>
			<CardContent class="flex flex-col gap-5">
				{#each sections as section (section.title)}
					<section>
						<h2 class="mb-1 text-sm font-black tracking-[0.2em] text-cyan-300 uppercase">{section.title}</h2>
						<p class="text-sm leading-relaxed text-slate-300">{section.body}</p>
					</section>
				{/each}

				<section>
					<h2 class="mb-2 text-sm font-black tracking-[0.2em] text-amber-300 uppercase">Cosmic Anomaly Deck ({COSMIC_CARDS.length} cards)</h2>
					<ul class="grid gap-1.5 sm:grid-cols-2">
						{#each COSMIC_CARDS as card (card.id)}
							<li class="rounded-lg border border-amber-300/20 bg-slate-900/70 px-3 py-2 text-xs text-slate-300">
								<strong class="text-amber-200">{card.name}</strong> — {card.description}
							</li>
						{/each}
					</ul>
				</section>

				<section>
					<h2 class="mb-2 text-sm font-black tracking-[0.2em] text-cyan-300 uppercase">Subspace Transmission Deck ({SUBSPACE_CARDS.length} cards)</h2>
					<ul class="grid gap-1.5 sm:grid-cols-2">
						{#each SUBSPACE_CARDS as card (card.id)}
							<li class="rounded-lg border border-cyan-300/20 bg-slate-900/70 px-3 py-2 text-xs text-slate-300">
								<strong class="text-cyan-200">{card.name}</strong> — {card.description}
							</li>
						{/each}
					</ul>
				</section>

				<Button class="min-h-12 w-full text-base font-bold" data-testid="help-done" onclick={onClose}>Back to the Game</Button>
			</CardContent>
		</Card>
	</div>
</div>
