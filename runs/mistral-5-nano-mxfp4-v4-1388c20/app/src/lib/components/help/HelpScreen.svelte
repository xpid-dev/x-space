<script lang="ts">
	import { onMount } from "svelte";
	import { fade } from "svelte/transition";
	import { Button } from "$lib/components/ui/button";
	import { BOARD } from "$lib/engine/board";
	import { CARD_CATALOG, cardEffectSummary, cardsForKind } from "$lib/engine/cards";
	import {
		AUCTION_INCREMENT_PERCENT,
		AUCTION_MIN_INCREMENT,
		BLACK_HOLE_MAX_TURNS,
		DICE_COUNT,
		EARTH_GRANT,
		FUEL_COST,
		HOSTILE_TAKEOVER_MULTIPLIER,
		MAX_OUTPOSTS,
		QUICK_START_PROPERTIES_PER_PLAYER,
		RENT_ESCALATION_INTERVAL,
		RENT_ESCALATION_START_ROUND,
		RENT_ESCALATION_STEP,
		STARBASE_TIER,
		SYSTEM_BONUS_MULTIPLIER,
		TURN_LIMIT_ROUNDS,
		WORMHOLE_DISTANCE,
	} from "$lib/engine/rules";

	let { onClose, reducedMotion }: { onClose: () => void; reducedMotion: boolean } = $props();
	let panel: HTMLElement;
	const deckKinds = ["cosmic-anomaly", "subspace-transmission"] as const;

	onMount(() => {
		const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
		panel.querySelector<HTMLButtonElement>("button")?.focus();
		const handleKeydown = (event: KeyboardEvent) => {
			if (event.key === "Escape") {
				event.preventDefault();
				onClose();
				return;
			}
			if (event.key !== "Tab") return;
			const focusable = Array.from(
				panel.querySelectorAll<HTMLElement>('button, [href], input, [tabindex]:not([tabindex="-1"])'),
			).filter((element) => !element.hasAttribute("disabled"));
			const first = focusable[0];
			const last = focusable[focusable.length - 1];
			if (!first || !last) return;
			if (event.shiftKey && document.activeElement === first) {
				event.preventDefault();
				last.focus();
			} else if (!event.shiftKey && document.activeElement === last) {
				event.preventDefault();
				first.focus();
			}
		};
		window.addEventListener("keydown", handleKeydown);
		return () => {
			window.removeEventListener("keydown", handleKeydown);
			previous?.focus();
		};
	});
</script>

<div
	bind:this={panel}
	class="help-screen"
	role="dialog"
	aria-modal="true"
	aria-labelledby="help-title"
	data-testid="help-screen"
	transition:fade={{ duration: reducedMotion ? 0 : 160 }}
>
	<div class="help-panel">
		<header class="help-header">
			<div>
				<p class="help-kicker">MISSION CONTROL / FIELD MANUAL</p>
				<h1 id="help-title">How to play</h1>
				<p>Everything you need to command a ship, claim an orbit, and outlast the void.</p>
			</div>
			<Button data-testid="close-help" variant="outline" onclick={onClose}>Close</Button>
		</header>

		<div class="help-grid">
			<section class="help-section help-feature">
				<h2>Objective &amp; victory</h2>
				<p>Be the last active ship. A bankrupt player is eliminated and their assets return to orbit. With <strong>Turn Limit</strong>, the match ends after {TURN_LIMIT_ROUNDS} completed rounds; highest net worth wins, with the lowest player ID breaking a tie.</p>
				<p>Net worth is credits + each owned asset’s base value + invested upgrade cost. Elimination still takes priority over the round cap.</p>
			</section>
			<section class="help-section">
				<h2>Your turn</h2>
				<ol>
					<li><strong>Roll</strong> {DICE_COUNT} dice and move clockwise.</li>
					<li><strong>Resolve</strong> the landing: buy, pay rent, draw a card, or make a decision.</li>
					<li><strong>End Turn</strong> when the HUD offers it. For Human seats, pass the device to the named player; AI Pilots play automatically.</li>
				</ol>
				<p>Earth awards {EARTH_GRANT} CR when passed or landed on. Wormholes warp {WORMHOLE_DISTANCE} spaces once; Beta also crosses Earth.</p>
			</section>
			<section class="help-section">
				<h2>AI Pilots</h2>
				<p>Choose Human or AI for each seat during setup. <strong>Conservative</strong> keeps a larger credit reserve; <strong>Aggressive</strong> buys and develops assets sooner. AI Pilots bid within their cash and profile reserves, considering pair/Galaxy synergy, and review incoming trades by comparing deterministic post-trade value. AI Speed in the HUD switches between Normal and Fast pacing and is saved on this device. Reduced-motion preferences make AI turns step immediately.</p>
			</section>
			<section class="help-section">
				<h2>Special spaces</h2>
				<ul>
					<li><strong>Black Hole:</strong> roll doubles to escape, or pay {FUEL_COST} CR fuel during the payment decision. After {BLACK_HOLE_MAX_TURNS} failed trapped rolls, held Escape Thrusters can escape free; without it, fuel is paid automatically when affordable or the turn ends without debt.</li>
					<li><strong>Galaxies / Warp Gates:</strong> rent scales with the number of Galaxies their owner controls.</li>
					<li><strong>Card spaces:</strong> draw from Cosmic Anomaly or Subspace Transmission. Card movement does not recursively draw another card.</li>
				</ul>
			</section>
			<section class="help-section">
				<h2>Economy &amp; upgrades</h2>
				<p>Buy unowned assets at base price. Rent is paid to the owner; a complete property pair doubles base rent for the <strong>System Bonus</strong> (×{SYSTEM_BONUS_MULTIPLIER}). Land on your property to build up to {MAX_OUTPOSTS} Outposts, then a Starbase (tier {STARBASE_TIER}) when you own the pair.</p>
				<p>If you cannot pay, liquidate by selling upgrades at half value or mortgaging unupgraded assets. Pay the debt or declare bankruptcy only when no legal settlement remains. During an upgrade-fee liquidation, cancelling is available only before any sale or mortgage; after mutation you must pay or declare bankruptcy if insolvent.</p>
				<p><strong>Deep Space Escalation:</strong> after {RENT_ESCALATION_START_ROUND} completed rounds, rent gains +{RENT_ESCALATION_STEP * 100}%. This escalation repeats every {RENT_ESCALATION_INTERVAL} completed round; it is a visible economy rule, not a turn limit.</p>
			</section>
			<section class="help-section">
				<h2>Orbital Auctions &amp; Direct Trading</h2>
				<p>Pass on an unclaimed Planet or Galaxy—or land without enough credits for list price—to open an Orbital Auction among the other solvent players. Bids start at {AUCTION_INCREMENT_PERCENT}% of base price (minimum {AUCTION_MIN_INCREMENT} CR) and must increase by the same increment. Bid or Drop Out; the last highest bidder pays and takes ownership, while all-pass leaves it unowned.</p>
				<p>Before rolling, use <strong>Trade</strong> to offer credits, un-upgraded Planets/Galaxies, and kept Escape Thrusters to another solvent player. Upgraded assets and Starbases cannot be traded directly, and a trade cannot break an existing Starbase’s System Bonus pair. The recipient may Accept or Decline; accepted exchanges update ownership, rent eligibility, cards, and net worth together.</p>
			</section>
			<section class="help-section help-cards">
				<h2>Interstellar cards</h2>
				<p>Each deck has {cardsForKind("cosmic-anomaly").length} Cosmic Anomaly cards and {cardsForKind("subspace-transmission").length} Subspace Transmission cards. Cards are drawn without repeats; the discard pile is shuffled when the draw pile is exhausted.</p>
				<div class="help-deck-grid">
					{#each deckKinds as kind (kind)}
						<div>
							<h3>{kind === "cosmic-anomaly" ? "Cosmic Anomaly" : "Subspace Transmission"}</h3>
							<ul>
								{#each cardsForKind(kind) as card (card.id)}
									<li><strong>{card.name}</strong> — {cardEffectSummary(card.effect)}</li>
								{/each}
							</ul>
						</div>
					{/each}
				</div>
				<p>Escape Thrusters can be kept. During any trapped roll’s payment decision, including the final failed roll, use a kept copy to escape and move by that roll without paying fuel; the card returns to its discard pile.</p>
			</section>
			<section class="help-section">
				<h2>Fast-Pace Modifiers</h2>
				<ul>
					<li><strong>Quick Start:</strong> deal {QUICK_START_PROPERTIES_PER_PLAYER} random unowned planets to each player at setup, without charging credits.</li>
					<li><strong>Turn Limit:</strong> end after {TURN_LIMIT_ROUNDS} completed rounds by net worth.</li>
					<li><strong>Hostile Takeover:</strong> on an opponent’s unupgraded planet, buy it for {HOSTILE_TAKEOVER_MULTIPLIER}× base price. Mortgages are cleared on transfer. Passing takes the normal rent outcome.</li>
				</ul>
			</section>
			<section class="help-section">
				<h2>Controls</h2>
				<p>Use <strong>Roll Dice</strong>, <strong>End Turn</strong>, and the dialog actions. Click any tile for its read-only Property Inspector, or use Inspect any tile inside an action dialog. Purchase, upgrade, and takeover dialogs can be dismissed with Escape to Pass/Skip. Auction and trade decisions require an explicit resolution; the trade composer can be canceled before sending. Card and liquidation decisions require an explicit resolution. Help is available here and in the board HUD without pausing or changing the game. The HUD Mute and AI Speed controls persist your preferences. During an AI turn, human action controls are locked until the turn hands back.</p>
			</section>
		</div>
		<footer class="help-footer"><span>{CARD_CATALOG.length} cards · {BOARD.length} spaces · one hotseat crew</span><Button onclick={onClose}>Back to the mission</Button></footer>
	</div>
</div>
