<script lang="ts">
	import { Button } from "$lib/components/ui/button";
	import { Card, CardContent, CardHeader, CardTitle } from "$lib/components/ui/card";
	import { AI_PROFILES } from "$lib/engine/setup";
	import {
		ArrowLeft,
		ArrowLeftRight,
		Bookmark,
		Bot,
		Crown,
		Dices,
		Flame,
		Gauge,
		Orbit,
		Radio,
		Ship,
		Trophy,
		Wallet,
		Zap,
	} from "@lucide/svelte";

	interface Props {
		onBack: () => void;
	}

	let { onBack }: Props = $props();
</script>

<!-- Document-flow scroll, same as Setup: a fixed h-dvh main would trap
     scrolling inside the card instead of letting the page scroll. -->
<main class="min-h-dvh w-full bg-[radial-gradient(ellipse_at_top,#13203d_0%,#05070f_65%)] p-4 pb-6">
	<div class="mx-auto flex max-w-3xl flex-col gap-4 py-2">
		<div class="flex items-center justify-between gap-3">
			<Button variant="secondary" class="min-h-11 shrink-0" onclick={onBack}>
				<ArrowLeft class="h-4 w-4" /> Back
			</Button>
			<h1 class="text-right text-xl font-black tracking-tight sm:text-2xl">HOW TO PLAY</h1>
		</div>

			<div class="flex flex-col gap-4">
				<Card class="border-primary/25 bg-card/90">
					<CardHeader class="pb-2">
						<CardTitle class="flex items-center gap-2 text-base"><Trophy class="h-5 w-5 text-amber-300" /> Objective</CardTitle>
					</CardHeader>
					<CardContent class="text-sm leading-relaxed text-muted-foreground">
						Buy planets and Galaxies, develop them, and charge rent when rivals land on your
						territory. Eliminate every rival — the last captain standing wins. If the Turn
						Limit modifier is on, the match ends after 20 full rounds and the richest captain
						(credits + property value, mortgaged at half price) wins.
					</CardContent>
				</Card>

				<Card class="border-primary/25 bg-card/90">
					<CardHeader class="pb-2">
						<CardTitle class="flex items-center gap-2 text-base"><Dices class="h-5 w-5 text-primary" /> Turn structure</CardTitle>
					</CardHeader>
					<CardContent class="text-sm leading-relaxed text-muted-foreground">
						Each turn: <strong class="text-foreground">Roll Dice</strong> → your ship steps
						clockwise around the 28-space ring → resolve the landing (buy, build, pay rent,
						draw a card, or a special space). Then <strong class="text-foreground">End Turn</strong>
						passes play to the next captain. Passing Earth collects a ¢200 Mission Grant —
						including when you wrap around or warp through Wormhole Beta. Doubles do not
						grant an extra roll, except to escape the Black Hole.
					</CardContent>
				</Card>

				<Card class="border-primary/25 bg-card/90">
					<CardHeader class="pb-2">
						<CardTitle class="flex items-center gap-2 text-base"><Orbit class="h-5 w-5 text-primary" /> Special spaces</CardTitle>
					</CardHeader>
					<CardContent class="flex flex-col gap-2 text-sm leading-relaxed text-muted-foreground">
						<p><strong class="text-foreground">Earth (space 0)</strong> — ¢200 Mission Grant when you pass or land on it.</p>
						<p><strong class="text-foreground">Wormhole Alpha (7)</strong> — warps you forward 14 spaces to space 21. <strong class="text-foreground">Wormhole Beta (21)</strong> — warps you to space 7 and pays the ¢200 Grant.</p>
						<p><strong class="text-foreground">Black Hole (14)</strong> — traps your ship. Roll doubles to escape and move, or pay ¢50 fuel. On your third trapped turn the ¢50 fuel is auto-paid if you can afford it. Held Escape Thrusters (see cards) consume automatically instead of trapping you.</p>
						<p><strong class="text-foreground">Galaxies / Warp Gates</strong> — Andromeda, Whirlpool, Sombrero and Triangulum. Rent scales with how many unmortgaged Galaxies you own (1 to 4), and the 4-Galaxy tier pays more than 3.</p>
					</CardContent>
				</Card>

				<Card class="border-primary/25 bg-card/90">
					<CardHeader class="pb-2">
						<CardTitle class="flex items-center gap-2 text-base"><Wallet class="h-5 w-5 text-primary" /> Buying, rent &amp; upgrades</CardTitle>
					</CardHeader>
					<CardContent class="flex flex-col gap-2 text-sm leading-relaxed text-muted-foreground">
						<p>Land on an unowned planet or Galaxy and buy it for its listed price. Land on a rival's property and pay rent — affordable rent is paid automatically; otherwise a Liquidation panel lets you sell developments (50% back), mortgage properties (half price), or redeem mortgages, then pay, or declare bankruptcy.</p>
						<p>Land on your own planet to build: Outposts cost half the price (up to 3), then a Starbase costs the full price and needs both planets in the color pair. Owning both unmortgaged planets in a pair <strong class="text-foreground">doubles base rent</strong>.</p>
					<p><strong class="text-foreground">Late-round rent escalation:</strong> rent is ×1 through round 5, then rises by +1 every 3 rounds (×2 in rounds 8–10, ×3 in 11–13, …), capped at ×8 from round 26. This keeps long matches decisive — matches still end only when one captain remains, never by a turn cap.</p>
					<p><strong class="text-foreground">Property Inspector:</strong> click (or tap / focus + Enter) any board tile to see its full rent table, upgrade cost, mortgage value, and current owner — without disturbing the active turn.</p>
						<p>Bankruptcy gives your credits and properties to the player you owed rent to, and eliminates you. Only one captain may remain.</p>
					</CardContent>
				</Card>

				<Card class="border-primary/25 bg-card/90">
					<CardHeader class="pb-2">
						<CardTitle class="flex items-center gap-2 text-base"><Zap class="h-5 w-5 text-red-300" /> Card decks</CardTitle>
					</CardHeader>
					<CardContent class="flex flex-col gap-2 text-sm leading-relaxed text-muted-foreground">
						<p><strong class="text-foreground">Cosmic Anomaly</strong> (14 cards) — high-variance events: Gravity Surge pulls you into the Black Hole, Solar Flare charges ¢25 per Outpost tier, Hyperjump sends you to The Moon, and more. <strong class="text-foreground">Subspace Transmission</strong> (14 cards) — dividends, grants and fees, including <strong class="text-foreground">Escape Thrusters</strong>.</p>
						<p>Decks are shuffled and drawn without replacement; an exhausted deck reshuffles its discard pile. Money effects never take you below ¢0 — cards cannot bankrupt you. Card moves set your position only: no Earth payout, no wormhole warp, and no buy/upgrade offer.</p>
						<p class="flex items-start gap-2"><Bookmark class="mt-0.5 h-4 w-4 shrink-0 text-primary" /> <span><strong class="text-foreground">Escape Thrusters</strong> is keepable: it stays in your fleet and is consumed automatically the next time you land on (or are pulled into) the Black Hole.</span></p>
					</CardContent>
				</Card>

				<Card class="border-primary/25 bg-card/90">
					<CardHeader class="pb-2">
						<CardTitle class="flex items-center gap-2 text-base"><ArrowLeftRight class="h-5 w-5 text-primary" /> Orbital Auctions &amp; Trading</CardTitle>
					</CardHeader>
					<CardContent class="flex flex-col gap-2 text-sm leading-relaxed text-muted-foreground">
						<p><strong class="text-foreground">Orbital Auctions:</strong> pass on an unclaimed Planet or Galaxy — or land on one you cannot afford — and every solvent captain, including you, enters an auction. Bidding starts at 10% of list price and advances around the table; bid the quick increment or a custom amount, or drop out. The last bidder standing wins and pays their bid. If everyone drops out, the space stays unclaimed. The auction panel cannot be dismissed — it settles by itself.</p>
						<p><strong class="text-foreground">Direct Asset Trading:</strong> before rolling, the active captain can open <strong class="text-foreground">Trade</strong> and offer any mix of credits, un-upgraded unmortgaged Planets/Galaxies, and Escape Thrusters to any solvent captain. Upgraded and mortgaged properties cannot be traded. A human recipient accepts or declines; an AI Pilot evaluates the offer against its strategy profile and rejects lopsided deals.</p>
					</CardContent>
				</Card>

				<Card class="border-primary/25 bg-card/90">
					<CardHeader class="pb-2">
						<CardTitle class="flex items-center gap-2 text-base"><Flame class="h-5 w-5 text-amber-300" /> Fast-Pace Modifiers</CardTitle>
					</CardHeader>
					<CardContent class="flex flex-col gap-2 text-sm leading-relaxed text-muted-foreground">
						<p>All modifiers are off by default and toggled on the Setup screen.</p>
						<p><strong class="text-foreground">Quick Start</strong> — 2 random unowned properties (planets and Galaxies) are dealt free to each player at game start.</p>
						<p><strong class="text-foreground">Turn Limit</strong> — the match ends after 20 full rounds; highest net worth (credits + property value, mortgaged at half) wins, ties to the earliest captain.</p>
						<p><strong class="text-foreground">Hostile Takeover</strong> — landing on a rival's un-upgraded, unmortgaged planet (when you can afford the 2× price) offers to buy it from them for 2× its base price (they keep the payment). Galaxies and upgraded properties still charge normal rent; mortgaged properties charge no rent.</p>
					</CardContent>
				</Card>

				<Card class="border-primary/25 bg-card/90">
					<CardHeader class="pb-2">
						<CardTitle class="flex items-center gap-2 text-base"><Bot class="h-5 w-5 text-primary" /> AI Pilots</CardTitle>
					</CardHeader>
					<CardContent class="flex flex-col gap-2 text-sm leading-relaxed text-muted-foreground">
						<p>Each seat on the Setup screen can be a <strong class="text-foreground">Human</strong> or an autonomous <strong class="text-foreground">AI Pilot</strong>. Mixed Human + AI matches and all-AI spectator matches both play cleanly: the Pilot rolls, buys, builds, escapes the Black Hole, takes over planets, bids in Orbital Auctions, evaluates trade offers, and liquidates to pay rent — narrated in the mission log — while the controls lock so a human click cannot corrupt the turn.</p>
						{#each AI_PROFILES as profile (profile.id)}
							<p><strong class="text-foreground">{profile.label}</strong> — {profile.description}</p>
						{/each}
						<p class="flex items-start gap-2"><Gauge class="mt-0.5 h-4 w-4 shrink-0 text-primary" /> <span><strong class="text-foreground">AI Speed</strong> (Mission Control): <strong class="text-foreground">Normal</strong> pauses ~700ms between AI steps, <strong class="text-foreground">Fast</strong> ~250ms. The choice persists across matches and reloads. With <strong class="text-foreground">prefers-reduced-motion</strong> enabled, AI steps are instant.</span></p>
					</CardContent>
				</Card>

				<Card class="border-primary/25 bg-card/90">
					<CardHeader class="pb-2">
						<CardTitle class="flex items-center gap-2 text-base"><Ship class="h-5 w-5 text-primary" /> Controls</CardTitle>
					</CardHeader>
					<CardContent class="flex flex-col gap-2 text-sm leading-relaxed text-muted-foreground">
						<p><strong class="text-foreground">Roll Dice</strong> moves the active ship. <strong class="text-foreground">End Turn</strong> passes play. <strong class="text-foreground">Pay ¢50 Fuel</strong> frees a trapped ship early. Dialogs can be dismissed with Escape or by tapping outside (except Liquidation, Victory, and Orbital Auctions, which need a button; dismissing a Trade review counts as declining it). The turn-handoff banner names whose turn it is after every pass. This help can be opened from Setup or from Mission Control without disturbing the active turn.</p>
					<p><strong class="text-foreground">Auto-save &amp; sound:</strong> your match is saved after every move — refresh or close the browser and choose <strong class="text-foreground">Resume Game</strong> on Setup to pick up exactly where you left off. The speaker button in Mission Control mutes or unmutes sound effects; your preference persists across matches.</p>
						<p class="flex items-start gap-2"><Radio class="mt-0.5 h-4 w-4 shrink-0 text-primary" /> Pass one device between players — every roll, buy and build is confirmed on screen before the turn moves on.</p>
						<p class="flex items-start gap-2"><Crown class="mt-0.5 h-4 w-4 shrink-0 text-amber-300" /> Starting treasury: ¢1500 per captain. Player count: 2–4.</p>
					</CardContent>
				</Card>
			</div>
		</div>
</main>
