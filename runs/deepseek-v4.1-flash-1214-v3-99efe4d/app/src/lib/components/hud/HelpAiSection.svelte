<script lang="ts">
	import { Bot, Gauge, Shield } from "@lucide/svelte";
	import { AI_STRATEGIES } from "$lib/engine/ai";
	import {
		AI_PROFILE_DESCRIPTIONS,
		AI_PROFILE_LABELS,
		AI_PROFILES,
	} from "$lib/engine/setup";
	import { AI_STEP_DELAY_MS } from "$lib/stores/aiPrefs";
</script>

<section class="help-section" id="help-ai">
	<h3 class="help-heading">
		<Bot class="size-4" />
		AI Pilots & Auto-Pilot
	</h3>
	<p class="help-text">
		Every seat on the setup screen can be configured as <strong class="text-white">Human</strong> or
		<strong class="text-white">AI Pilot</strong>. Mix human and AI crews freely, or run an
		<strong class="text-white">All-AI spectator match</strong> and watch the ring play itself. AI
		Pilots act automatically on their turns using the same rules, Comms Log, audio cues, and
		auto-save as human commanders; their action dialogs stay visible but non-interactive while they
		decide.
	</p>
	<div class="help-grid">
		{#each AI_PROFILES as profile (profile)}
			{@const strategy = AI_STRATEGIES[profile]}
			<div class="help-card">
				<p class="help-card-title">
					{#if profile === "conservative"}
						<Shield class="mr-1 inline size-3.5" aria-hidden="true" />
					{/if}
					{AI_PROFILE_LABELS[profile]} profile
				</p>
				<p class="help-card-body">{AI_PROFILE_DESCRIPTIONS[profile]}</p>
				<p class="help-card-body">
					Buy reserve {strategy.baseReserve} CR (pair {strategy.pairReserve} CR, Galaxy
					{strategy.galaxyReserve} CR); build reserve {strategy.upgradeReserve} CR; Black Hole fuel
					reserve {strategy.blackHoleReserve} CR; takeover reserve {strategy.takeoverReserve} CR (pair
					{strategy.takeoverPairReserve} CR). Auction valuation ×{strategy.auctionValueMultiplier}
					(pair ×{strategy.auctionPairBonus}, Galaxy ×{strategy.auctionGalaxyBonus}) with a
					{strategy.auctionReserve} CR hold-back; each held Escape Thruster valued at
					{strategy.thrusterValue} CR in trade offers.
				</p>
			</div>
		{/each}
	</div>
	<p class="help-text">
		<strong class="text-white">AI Speed</strong>: the board HUD toggle switches between
		<strong class="text-white">Normal</strong> ({AI_STEP_DELAY_MS.normal} ms per AI step) and
		<strong class="text-white">Fast</strong> ({AI_STEP_DELAY_MS.fast} ms per step). The preference
		is stored locally and survives reloads and new games. When your system requests reduced motion,
		AI steps run <strong class="text-white">Instant</strong> ({AI_STEP_DELAY_MS.instant} ms) while
		your stored Normal/Fast choice is preserved.
	</p>
	<p class="help-text">
		<strong class="text-white">Auctions & Trades</strong>: AI Pilots bid deterministically up to
		their profile valuation (never above available credits) and drop out when the next bid exceeds
		it. As trade recipients they accept fair or strategically useful offers and decline lopsided
		ones; mid-auction and mid-trade decisions never stall.
	</p>
	<p class="help-text">
		<strong class="text-white">Liquidation</strong>: AI Pilots sell upgrades and mortgage assets to
		cover debt, ranking the cheapest and lowest-impact holdings first; the Conservative profile
		protects completed color pairs. An AI declares bankruptcy only when no legal asset action
		remains.
	</p>
	<p class="flex items-center gap-1.5 pt-1 font-mono text-[0.6rem] uppercase tracking-[0.14em] text-slate-400">
		<Gauge class="size-3.5" />
		Manual HUD and dialog controls lock while an AI Pilot is acting.
	</p>
</section>
