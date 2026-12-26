<script lang="ts">
	import {
		ArrowRight,
		BookOpen,
		Dices,
		Fuel,
		Globe,
		HelpCircle,
		Keyboard,
		Orbit,
		Rocket,
		Shield,
		Sparkles,
		Trophy,
		X,
		Zap,
		Coins,
		Bot,
	} from "@lucide/svelte";
	import {
		EARTH_CREDITS,
		STARTING_CREDITS,
		FUEL_COST,
		TURN_LIMIT_ROUNDS,
	} from "$lib/engine/game";
	import {
		MAX_OUTPOSTS,
		GALAXY_RENT_TIERS,
		OUTPOST_COST_RATIO,
		STARBASE_COST_RATIO,
		SYSTEM_BONUS_MULTIPLIER,
		MORTGAGE_RATIO,
		RESELL_RATIO,
		TAKEOVER_MULTIPLIER,
	} from "$lib/engine/economy";

	let { open = false, onClose }: { open?: boolean; onClose: () => void } = $props();

	const galaxyTiers = GALAXY_RENT_TIERS.slice(1).join(" / ");
</script>

<svelte:window onkeydown={(event) => { if (event.key === "Escape" && open) onClose(); }} />

{#if open}
	<div
		class="help-overlay"
		data-testid="help-screen"
		role="dialog"
		aria-modal="true"
		aria-label="How to play"
		tabindex="-1"
		onclick={(event) => { if (event.target === event.currentTarget) onClose(); }}
		onkeydown={(event) => { if (event.key === "Escape") onClose(); }}
	>
		<div class="help-panel" data-testid="help-panel">
			<header class="help-header">
				<p class="help-eyebrow"><BookOpen size={14} aria-hidden="true" /><span>How the game works</span></p>
				<div class="help-header-actions">
					<button class="help-close-button" data-testid="help-close-button" onclick={onClose} aria-label="Close how-to-play">
						<X size={16} strokeWidth={2.4} aria-hidden="true" />
					</button>
				</div>
			</header>

			<div class="help-body">
				<section class="help-section" data-testid="help-section-objective">
					<div class="help-section-head">
						<Trophy size={16} strokeWidth={2.2} aria-hidden="true" />
						<h2 class="help-section-title">Objective</h2>
					</div>
					<p>
						Own the galaxy. Earn rent, upgrades and galaxies, and bleed rival crews dry — the <strong>last ship
						standing</strong> wins the match. Every player starts with
						<strong>{STARTING_CREDITS} CR</strong>; landing on or passing Earth grants a <strong>{EARTH_CREDITS} CR</strong>
						Mission Grant.
					</p>
					<p>
						With the <strong>Turn Limit</strong> modifier enabled, the match ends after {TURN_LIMIT_ROUNDS} rounds — the
						highest net worth (credits + property value) wins, or the lowest player index on a tie.
					</p>
				</section>

				<section class="help-section" data-testid="help-section-turn">
					<div class="help-section-head">
						<Dices size={16} strokeWidth={2.2} aria-hidden="true" />
						<h2 class="help-section-title">Turn structure</h2>
					</div>
					<ol class="help-steps">
						<li><strong>Roll</strong> — two six-sided dice are thrown and the active ship moves clockwise around the 28-space ring.</li>
						<li><strong>Resolve</strong> — landing on a property or galaxy opens the Buy prompt; landing on an owned space pays rent (or opens Upgrades for your own). Card decks trigger their card the moment you land.</li>
						<li><strong>End turn</strong> — the handoff banner passes the controls to the next active player. Bankrupt players are skipped.</li>
					</ol>
				</section>

				<section class="help-section" data-testid="help-section-special">
					<div class="help-section-head">
						<Globe size={16} strokeWidth={2.2} aria-hidden="true" />
						<h2 class="help-section-title">Special spaces</h2>
					</div>
					<ul class="help-list">
						<li><strong>Earth (GO)</strong> — passing or landing grants <strong>{EARTH_CREDITS} CR</strong>.</li>
						<li><strong>Wormhole Alpha</strong> — landing warps you 14 spaces forward to Wormhole Beta.</li>
						<li><strong>Wormhole Beta</strong> — warps you 14 spaces forward to Wormhole Alpha, crossing Earth: <strong>+{EARTH_CREDITS} CR</strong>.</li>
						<li><strong>Black Hole</strong> — landing (or being sent there by a card) traps the ship in the Event Horizon. Roll doubles to escape and move, or pay <strong>{FUEL_COST} CR</strong> in fuel. On the 3rd trapped turn, the ship pays fuel automatically if it can afford it. An <strong>Escape Thrusters</strong> card held by a trapped player frees it for free.</li>
						<li><strong>Galaxies / Warp Gates</strong> — top-tier buyable spaces. Rent scales with the number of Galaxies owned: {galaxyTiers} CR (tier = your galaxy count).</li>
						<li><strong>Card decks</strong> — landing on a Cosmic Anomaly or Subspace Transmission space draws from that deck (see below).</li>
					</ul>
				</section>

				<section class="help-section" data-testid="help-section-economy">
					<div class="help-section-head">
						<Coins size={16} strokeWidth={2.2} aria-hidden="true" />
						<h2 class="help-section-title">Buying · rent · upgrades</h2>
					</div>
					<ul class="help-list">
						<li><strong>Buy</strong> — any property or galaxy is open to purchase on your landing. Galaxies cost <strong>300 CR</strong> (fixed).</li>
						<li><strong>Rent</strong> — landing on an opponent's space pays rent: unbuilt properties pay half of the first tier; Outposts and Starbases raise it.</li>
						<li><strong>System Bonus</strong> — owning both properties of a color pair <strong>doubles the rent</strong> and unlocks the Starbase tier.</li>
						<li><strong>Upgrades</strong> — build Outposts (≈<strong>{OUTPOST_COST_RATIO * 100}%</strong> of the base price each, up to {MAX_OUTPOSTS}) or a Starbase (≈<strong>{STARBASE_COST_RATIO * 100}%</strong>, requires the full color pair). Upgrades can be sold back at <strong>{RESELL_RATIO * 100}%</strong> or mortgaged at <strong>{MORTGAGE_RATIO * 100}%</strong> of base price.</li>
						<li><strong>Liquidation</strong> — if you cannot pay rent, sell upgrades, mortgage properties, or go bankrupt.</li>
						<li><strong>Bankruptcy</strong> — all your spaces return to unowned, your remaining credits pass to the creditor, and you are skipped until the match ends.</li>
						<li><strong>Late-round rent scaling</strong> — past Round 20, rents escalate <strong>+25% every 2 rounds</strong> (capped at 8×) so inflation never stalls the match. Base prices never change; the multiplier only grows.</li>
					</ul>
				</section>

				<section class="help-section" data-testid="help-section-inspector">
					<div class="help-section-head">
						<Globe size={16} strokeWidth={2.2} aria-hidden="true" />
						<h2 class="help-section-title">Inspector · auto-save · sound · graphics</h2>
					</div>
					<ul class="help-list">
						<li><strong>Property Inspector</strong> — click any board tile for the full rent table, upgrade cost, owner, and mortgage value. It is a view-only overlay and never disrupts the active turn.</li>
						<li><strong>Auto-save</strong> — the match saves itself after every transition. On reload you get a Resume prompt — restore the match or start fresh. Corrupt or incompatible saves are discarded automatically.</li>
						<li><strong>Sound</strong> — all SFX are synthesized live (no audio files). The mute toggle — top-right on every screen — persists across reloads.</li>
						<li><strong>Graphics Mode</strong> — <strong>Classic HUD</strong> keeps the crisp baseline board; <strong>Enhanced Visuals</strong> adds a living starfield backdrop, glowing tile-by-tile ship stepping, and Wormhole Warp / Black Hole Pull / Earth Flyby effects. Toggle it any time — mid-game — without losing progress. It defaults from your device's capabilities, and the OS <strong>prefers-reduced-motion</strong> setting always forces Classic HUD.</li>
					</ul>
				</section>

				<section class="help-section" data-testid="help-section-cards">
					<div class="help-section-head">
						<Sparkles size={16} strokeWidth={2.2} aria-hidden="true" />
						<h2 class="help-section-title">Interstellar Card Decks</h2>
					</div>
					<p>
						Two decks sit on the board. Each card is drawn from its landing space's deck, applied in full, and
						re-entered into the cycle for the next landing.
					</p>
					<ul class="help-list">
						<li><strong>Cosmic Anomaly</strong> — high-variance events: gravity pulls into the Black Hole, solar flares that burn Outposts, hyperjumps to The Moon, asteroid fields that push you back.</li>
						<li><strong>Subspace Transmission</strong> — economy and utility: dividends, grants, repair fees, thrusters.</li>
						<li><strong>Escape Thrusters</strong> — a keepable card. The holder keeps one free Black Hole exit (one use per card held). The card is never re-drawn.</li>
					</ul>
				</section>

				<section class="help-section" data-testid="help-section-modifiers">
					<div class="help-section-head">
						<Zap size={16} strokeWidth={2.2} aria-hidden="true" />
						<h2 class="help-section-title">Fast-Pace Modifiers</h2>
					</div>
					<ul class="help-list">
						<li><strong>Quick Start</strong> — 2 random unowned properties are dealt to each player at game start.</li>
						<li><strong>Turn Limit</strong> — the match ends after {TURN_LIMIT_ROUNDS} rounds; highest net worth wins (tie → lowest index).</li>
						<li><strong>Hostile Takeover</strong> — landing on an opponent's un-upgraded planet offers a 2× takeover; Pass pays rent instead.</li>
					</ul>
				</section>

				<section class="help-section" data-testid="help-section-ai">
					<div class="help-section-head">
						<Bot size={16} strokeWidth={2.2} aria-hidden="true" />
						<h2 class="help-section-title">AI Pilots</h2>
					</div>
					<ul class="help-list">
						<li><strong>Seat types</strong> — every seat can be a <strong>Human</strong> or an <strong>AI Pilot</strong>. Mix Human and AI seats, or set every seat to AI for a spectator match.</li>
						<li><strong>Conservative</strong> — protects a cash cushion: buys pair-completing or galaxy spaces, builds only with a safe buffer, mortgages only when it closes the gap.</li>
						<li><strong>Aggressive</strong> — buys and builds whatever is affordable, takes over hostile spaces, mortgages freely.</li>
						<li><strong>AI Speed</strong> — toggle <strong>Normal</strong> or <strong>Fast</strong> pacing in the header (persisted). Under <strong>prefers-reduced-motion</strong>, AI steps instantly.</li>
						<li><strong>Same engine</strong> — AI seats act through the same canonical engine transitions as humans, so no rule can change between the two.</li>
					</ul>
				</section>

				<section class="help-section" data-testid="help-section-controls">
					<div class="help-section-head">
						<Keyboard size={16} strokeWidth={2.2} aria-hidden="true" />
						<h2 class="help-section-title">Controls</h2>
					</div>
					<ol class="help-steps">
						<li><strong>Roll</strong> — throw 2d6 and move the active ship.</li>
						<li><strong>End turn</strong> — pass the handoff (and the banner with it) to the next player.</li>
						<li><strong>Pay fuel</strong> — freed from the Black Hole for {FUEL_COST} CR (or auto-paid on the 3rd trapped turn).</li>
						<li><strong>Escape Thrusters</strong> — freed for free while holding the card.</li>
						<li><strong>Help</strong> — this screen; open anytime from the Setup or the board HUD.</li>
					</ol>
					<p class="help-tip"><ArrowRight size={12} aria-hidden="true" /> Hotseat: players take turns together — the banner and panel names always tell you whose ship is active. AI Pilot seats take their turns automatically — the header AI Speed toggle controls the pacing.</p>
				</section>
			</div>

			<footer class="help-footer">
				<button class="help-start-button" data-testid="help-close-footer" onclick={onClose}>
					<Rocket size={15} strokeWidth={2.4} aria-hidden="true" />
					<span>Get in the cockpit</span>
				</button>
			</footer>
		</div>
	</div>
{/if}
