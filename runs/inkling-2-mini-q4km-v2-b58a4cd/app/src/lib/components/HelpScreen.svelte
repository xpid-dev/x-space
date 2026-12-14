<script lang="ts">
	import {
		Banana,
		Backpack,
		Coins,
		Dices,
		Eclipse,
		Flag,
		Gauge,
		Globe,
		Hammer,
		MoonStar,
		Rocket,
		ScrollText,
		Sparkles,
		Swords,
		Timer,
		TrendingUp,
		Zap,
		ArrowLeft,
		Hand,
		CircleAlert,
	} from '@lucide/svelte';
	import { Button } from '$lib/components/ui/button';

	interface Props {
		onBack: () => void;
	}

	let { onBack }: Props = $props();
</script>

<div class="help-root">
	<div class="help-shell">
		<header class="help-head">
			<div class="help-brand">
				<div class="help-disc" aria-hidden="true"><Rocket class="size-6" /></div>
				<p class="kicker">Field Manual</p>
				<h1>How to Play</h1>
				<p class="lede">
					28-space orbital loop, 2–4 ships. Build your enterprise, dodge the Black Hole,
					and be the last ship holding the loop.
				</p>
			</div>
			<Button variant="outline" onclick={onBack}>
				<ArrowLeft class="size-4" aria-hidden="true" />
				Back
			</Button>
		</header>

		<div class="help-grid">
			<section class="help-card help-card-wide" aria-labelledby="help-objective">
				<h2 id="help-objective"><Flag class="size-5" aria-hidden="true" /> Objective</h2>
				<p>
					The match ends when all ships are bankrupt except one — the <strong>last ship standing</strong>
					wins. With <strong>Turn Limit</strong> enabled, the match instead ends after <strong>20 rounds</strong>
					and the highest net worth (credits + property value) takes the crown.
				</p>
			</section>

			<section class="help-card" aria-labelledby="help-turn">
				<h2 id="help-turn"><Dices class="size-5" aria-hidden="true" /> How a Turn Works</h2>
				<ol>
					<li>Roll the two orbital dice with the active player.</li>
					<li>
						Follow the ship’s path along the loop — Earth’s grant (+200) and Wormhole warps apply on the way.
					</li>
					<li>Resolve the space the ship lands on — a property, a Galaxy, a Cosmic Anomaly or a Subspace Transmission.</li>
				</ol>
				<p class="note">Doubles escape the Black Hole for free — otherwise every space is resolved once.</p>
			</section>

			<section class="help-card" aria-labelledby="help-cards">
				<h2 id="help-cards"><ScrollText class="size-5" aria-hidden="true" /> Card Draws</h2>
				<p>
					Landing on a special space — two <strong>Cosmic Anomaly</strong> spaces (4 and 18) or two
					<strong>Subspace Transmission</strong> spaces (11 and 25) — draws a card from its deck. Two shuffled decks exist:
				</p>
				<ul class="deck-list">
					<li>
						<span class="deck-name">Cosmic Anomaly</span>
						<span class="deck-desc">High-variance events: gravity surges, teleports, damage sweeps, and booms of credit.</span>
					</li>
					<li>
						<span class="deck-name">Subspace Transmission</span>
						<span class="deck-desc">Economy and utility: grants, repairs, sweeps — plus the one keepable <strong>Escape Thrusters</strong> card.</span>
					</li>
				</ul>
				<p class="note">
					Cards draw without repeats; once the deck is empty, spent cards shuffle back in. Kept cards are never destroyed.
				</p>
			</section>

			<section class="help-card" aria-labelledby="help-special">
				<h2 id="help-special"><Eclipse class="size-5" aria-hidden="true" /> Special Spaces</h2>
				<ul class="special-list">
					<li><span class="special-kind">Earth (0)</span><span>Starting orbit — the loop grants +200 whenever you pass or land on it.</span></li>
					<li><span class="special-kind">Wormholes (7/21)</span><span>14-space warps — enter at one dock, the ship re-enters at the far dock, then the turn resolves there.</span></li>
					<li><span class="special-kind">Black Hole (14)</span><span>Trapped. Doubles, fuel for 150, or a kept Escape Thrusters card escape you — turn 1–2 you watch, then it auto-resolves.</span></li>
					<li><span class="special-kind">The Moon (27)</span><span>The loop’s farthest stop — the match ends by last-ship-standing or the Turn Limit, not by reaching it.</span></li>
				</ul>
			</section>

			<section class="help-card" aria-labelledby="help-economy">
				<h2 id="help-economy"><Coins class="size-5" aria-hidden="true" /> Economy &amp; Upgrades</h2>
				<ul>
					<li><strong>Planets &amp; Moons</strong> cost base prices from 60 to 640 — buy from the unowned prompt at landing.</li>
					<li><strong>Galaxies</strong> cost a flat 200 — buy one from the Warp Gate prompt at landing.</li>
					<li><strong>Outposts</strong> cost 40% of the property price — up to 3 per planet.</li>
					<li><strong>Starbases</strong> cost 100% of the price — require 3 Outposts and a full color pair — and earn the highest rent.</li>
					<li><strong>Full color pair</strong> — own both planets in a pair to double its rent vs rivals.</li>
					<li><strong>Mortgages</strong> — release a property to the bank for 50% of its price.</li>
					<li><strong>Bankruptcy</strong> — declare when you can’t pay a rival rent; your ship holds nothing and is skipped.</li>
				</ul>
				<p class="note">Rent tiers (Planet + Outposts + Starbase) scale from about a third to nearly 1.7× the base price.</p>
				<p class="note"><strong>Late-round escalation</strong> — rents rise each late round to close out long matches: 1.0× (rounds 1–20) · 1.5× (21–30) · 2.25× (31–40) · 3.25× (41+). Galaxies scale the same way — check the inspector to see today’s rate.</p>
			</section>

			<section class="help-card" aria-labelledby="help-modifiers">
				<h2 id="help-modifiers"><Gauge class="size-5" aria-hidden="true" /> Fast-Pace Modifiers</h2>
				<ul class="modifier-list">
					<li>
						<span class="modifier-tag"><TrendingUp class="size-3.5" aria-hidden="true" /> Quick Start</span>
						<span>Each ship is dealt 2 random unowned Planets at game start.</span>
					</li>
					<li>
						<span class="modifier-tag"><Timer class="size-3.5" aria-hidden="true" /> Turn Limit</span>
						<span>Match ends after 20 rounds. Highest net worth wins.</span>
					</li>
					<li>
						<span class="modifier-tag"><Swords class="size-3.5" aria-hidden="true" /> Hostile Takeover</span>
						<span>Landing on an <strong>un-upgraded</strong> enemy Planet prompts a takeover at 2× base price.</span>
					</li>
				</ul>
			</section>

			<section class="help-card" aria-labelledby="help-hotseat">
				<h2 id="help-hotseat"><Hand class="size-5" aria-hidden="true" /> Hotseat Controls</h2>
				<ul>
					<li>Pass the device to the active player. The <strong>handoff banner</strong> names who is up, and the glowing ship marker tracks them on the loop.</li>
					<li>On the board: <strong>Roll Dice</strong> or <strong>End Turn</strong> (after decisions resolve) — there is no hidden information.</li>
					<li><strong>Click any space</strong> to inspect it — full rent table, upgrade costs, and current owner. Inspection never disrupts the turn.</li>
					<li><strong>Mute</strong> the synthesized sound in the header — the choice persists across sessions.</li>
					<li>Matches auto-save — on reload, choose <strong>Resume</strong> to continue where you left off, or start a new game.</li>
					<li>Pass the device back when your ship’s turn ends.</li>
				</ul>
			</section>

			<section class="help-card help-card-wide" aria-labelledby="help-tips">
				<h2 id="help-tips"><Sparkles class="size-5" aria-hidden="true" /> Tips</h2>
				<ul class="tip-grid">
					<li><strong>Keep Escape Thrusters</strong> — they’re the one card that never goes back to the deck. Use them before fuel.</li>
					<li><strong>Warp runs</strong> — landing on Earth grants +200, and Wormholes jump the loop — both rewards push you into the loop’s edge spaces.</li>
					<li><strong>Black Hole</strong> — doubles, or burn 150 fuel, or let a kept card free you. Otherwise you wait in orbit.</li>
					<li><strong>Turn Limit ending?</strong> — bank credits and hold properties; net worth includes value, not just cash.</li>
				</ul>
			</section>
		</div>
	</div>
</div>

<style>
	.help-root {
		flex: 1;
		min-height: 0;
		overflow-y: auto;
		padding: clamp(18px, 3.5vw, 40px) clamp(18px, 4vw, 40px);
	}
	.help-shell {
		width: 100%;
		max-width: 1080px;
		margin: 0 auto;
		display: flex;
		flex-direction: column;
		gap: clamp(18px, 2.8vh, 28px);
	}
	.help-head {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 18px;
		text-align: center;
		position: relative;
	}
	.help-brand {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 12px;
	}
	.help-disc {
		width: 64px;
		height: 64px;
		border-radius: 20px;
		display: grid;
		place-items: center;
		color: #7ee7f9;
		background: linear-gradient(155deg, rgba(56, 189, 248, 0.22), rgba(8, 12, 26, 0.9) 60%);
		border: 1px solid rgba(125, 211, 252, 0.45);
		box-shadow: 0 0 40px rgba(34, 211, 238, 0.28), inset 0 1px 0 rgba(220, 240, 255, 0.22);
	}
	.kicker {
		font-size: 11px;
		font-weight: 800;
		letter-spacing: 0.32em;
		text-transform: uppercase;
		color: #7ee7f9;
		margin: 0;
	}
	h1 {
		font-size: clamp(1.9rem, 4.5vw, 2.8rem);
		line-height: 1;
		font-weight: 900;
		letter-spacing: -0.02em;
		text-transform: uppercase;
		color: #eef3ff;
		text-shadow: 0 0 34px rgba(56, 189, 248, 0.3);
		margin: 0;
	}
	.lede {
		max-width: 58ch;
		font-size: clamp(0.92rem, 1.4vw, 1.05rem);
		line-height: 1.55;
		color: #a9b4ca;
		margin: 0;
	}
	.help-head :global(.button) {
		position: absolute;
		top: 0;
		right: 0;
	}
	@media (max-width: 640px) {
		.help-head :global(.button) {
			position: static;
		}
	}

	.help-grid {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: clamp(14px, 2vw, 20px);
	}
	.help-card {
		display: flex;
		flex-direction: column;
		gap: 12px;
		padding: clamp(16px, 2.4vw, 24px);
		border-radius: 18px;
		border: 1px solid oklch(0.28 0.04 258);
		background: linear-gradient(170deg, rgba(16, 24, 42, 0.88), rgba(9, 13, 26, 0.94));
		box-shadow: 0 16px 44px -26px rgba(0, 0, 0, 0.8), inset 0 1px 0 rgba(220, 240, 255, 0.05);
	}
	.help-card-wide { grid-column: 1 / -1; }
	.help-card h2 {
		display: flex;
		align-items: center;
		gap: 9px;
		margin: 0;
		font-size: 12px;
		font-weight: 800;
		letter-spacing: 0.2em;
		text-transform: uppercase;
		color: #a7d4e8;
	}
	.help-card h2 :global(svg) { color: #7ee7f9; flex-shrink: 0; }
	.help-card p,
	.help-card li {
		font-size: 14px;
		line-height: 1.6;
		color: #aab6cd;
	}
	.help-card p { margin: 0; }
	.help-card ol {
		margin: 0;
		padding-left: 20px;
		display: flex;
		flex-direction: column;
		gap: 7px;
	}
	.help-card ul {
		margin: 0;
		padding-left: 20px;
		display: flex;
		flex-direction: column;
		gap: 7px;
	}
	.help-card strong { color: #e8f4ff; }
	.note {
		font-size: 12px;
		font-style: italic;
		color: #7f8da6;
		padding: 9px 12px;
		border-left: 2px solid rgba(125, 211, 252, 0.45);
		background: rgba(125, 211, 252, 0.05);
		border-radius: 0 10px 10px 0;
	}
	.deck-list,
	.special-list,
	.modifier-list {
		list-style: none;
		padding-left: 0;
		display: flex;
		flex-direction: column;
		gap: 9px;
	}
	.deck-list li,
	.special-list li,
	.modifier-list li {
		display: flex;
		flex-direction: column;
		gap: 3px;
	}
	.deck-name {
		font-size: 12px;
		font-weight: 800;
		letter-spacing: 0.14em;
		text-transform: uppercase;
		color: #a78bff;
	}
	.deck-desc { color: #aab6cd; font-size: 13px; line-height: 1.55; }
	.special-kind {
		font-size: 11px;
		font-weight: 800;
		letter-spacing: 0.14em;
		text-transform: uppercase;
		color: #7ee7f9;
	}
	.modifier-tag {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		font-size: 11px;
		font-weight: 800;
		letter-spacing: 0.14em;
		text-transform: uppercase;
		color: #fcd34d;
	}
	.tip-grid {
		list-style: none;
		padding-left: 0;
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 12px;
	}
	@media (max-width: 860px) {
		.help-grid { grid-template-columns: 1fr; }
	}
	@media (max-width: 640px) {
		.tip-grid { grid-template-columns: 1fr; }
	}
</style>
