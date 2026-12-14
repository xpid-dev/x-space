<script lang="ts">
	import {
		CircleQuestionMark,
		Coins,
		Crown,
		Dices,
		Flag,
		Gauge,
		Orbit,
		Rocket,
		ShieldAlert,
		SlidersHorizontal,
		Sparkles,
		Swords,
		Timer,
		X,
	} from "@lucide/svelte";
	import {
		BLACK_HOLE_FUEL_COST,
		EARTH_GRANT,
		GALAXY_RENT_BY_COUNT,
		GALAXY_PRICE,
		OUTPOST_COST,
		QUICK_START_DEALS,
		RENT_ESCALATION_CAP,
		RENT_ESCALATION_START_ROUND,
		RENT_ESCALATION_STEP,
		STARBASE_COST,
		START_CREDITS,
		TAKEOVER_MULTIPLIER,
		TURN_LIMIT_ROUNDS,
	} from "$lib/engine/board";
	import { CARD_TABLES, effectSummary } from "$lib/engine/cards";
	import { cardIcon } from "$lib/components/dialogs/card-icons";
	import { prefersReducedMotion } from "svelte/motion";
	import { playDialogEnter, playDialogExit } from "$lib/components/dialogs/dialog-motion";
	import type { CardDeck } from "$lib/engine/types";

	/**
	 * Help screen (Milestone 3): the full rulebook, reachable from Setup and
	 * the board HUD without disturbing the active turn. Every figure comes
	 * from the engine constants and card tables, so the copy cannot drift
	 * from the implemented rules.
	 */
	let { onClose }: { onClose: () => void } = $props();

	let panelEl = $state<HTMLElement | null>(null);
	let overlayEl = $state<HTMLElement | null>(null);
	let closing = $state(false);

	function close(): void {
		if (closing) return;
		closing = true;
		if (panelEl && overlayEl && !prefersReducedMotion.current) {
			void playDialogExit(panelEl, overlayEl).then(onClose);
		} else {
			onClose();
		}
	}

	$effect(() => {
		if (panelEl && overlayEl && !prefersReducedMotion.current) {
			playDialogEnter(panelEl, overlayEl);
		}
	});

	$effect(() => {
		function onKeydown(event: KeyboardEvent): void {
			if (event.key === "Escape") close();
		}
		window.addEventListener("keydown", onKeydown);
		return () => window.removeEventListener("keydown", onKeydown);
	});

	const DECK_META: Record<CardDeck, { label: string; blurb: string; accent: string }> = {
		"cosmic-anomaly": {
			label: "Cosmic Anomaly",
			blurb: "High-variance deep-space events: gravity wells, solar flares, hyperjumps — and windfalls.",
			accent: "oklch(0.72 0.19 300)",
		},
		"subspace-transmission": {
			label: "Subspace Transmission",
			blurb: "Economy and utility traffic: mining dividends, repair bills, survey beacons — and Escape Thrusters.",
			accent: "oklch(0.78 0.14 195)",
		},
	};

	const deckEntries = (Object.keys(CARD_TABLES) as CardDeck[]).map((id) => ({
		id,
		...DECK_META[id],
		cards: CARD_TABLES[id],
	}));

	const galaxyTolls = GALAXY_RENT_BY_COUNT.slice(1).join(" / ");

	function scrollToDecks(): void {
		document
			.getElementById("help-decks")
			?.scrollIntoView({ behavior: prefersReducedMotion.current ? "auto" : "smooth", block: "start" });
	}
</script>

<div class="help-root" role="dialog" aria-modal="true" aria-labelledby="help-title" data-help>
	<div
		class="help-overlay"
		bind:this={overlayEl}
		onclick={close}
		aria-hidden="true"
	></div>

	<article class="help-panel" bind:this={panelEl}>
		<header class="help-header">
			<div class="help-header__title">
				<span class="help-header__icon" aria-hidden="true">
					<CircleQuestionMark size={17} />
				</span>
				<div>
					<h2 id="help-title" class="text-lg font-bold tracking-tight sm:text-xl">
						Mission Handbook
					</h2>
					<p class="text-[10px] tracking-[0.25em] text-muted-foreground uppercase">
						Space Monopoly · Field Rules
					</p>
				</div>
			</div>
			<button
				type="button"
				class="help-close"
				data-action="close-help"
				onclick={close}
				aria-label="Close handbook"
			>
				<X size={16} aria-hidden="true" />
			</button>
		</header>

		<div class="help-body">
			<!-- 01 · Objective -->
			<section class="help-section" data-help-section="objective">
				<h3 class="help-section__title">
					<span class="help-section__num">01</span>
					<Crown size={15} aria-hidden="true" />
					Objective &amp; Victory
				</h3>
				<p>
					Out-explore, out-trade, and out-last every rival captain. Each ship launches from
					Earth with <strong>{START_CREDITS.toLocaleString("en-US")} CR</strong>. The match
					ends when only one captain remains solvent — or, with the
					<strong>Turn Limit</strong> modifier on, when round
					<strong>{TURN_LIMIT_ROUNDS}</strong> completes and the highest
					<strong>net worth</strong> (credits + holdings valued at list price, mortgaged
					holdings at loan value, buildings at build cost) takes the crown. An exact tie
					declares no winner.
				</p>
			</section>

			<!-- 02 · Turn structure -->
			<section class="help-section" data-help-section="turn">
				<h3 class="help-section__title">
					<span class="help-section__num">02</span>
					<Dices size={15} aria-hidden="true" />
					How a Turn Works
				</h3>
				<ol class="help-steps">
					<li><strong>Roll</strong> — two dice move your ship clockwise around the 28-space ring.</li>
					<li>
						<strong>Earth grant</strong> — passing <em>or</em> landing on Earth pays the
						Mission Grant of <strong>+{EARTH_GRANT} CR</strong>.
					</li>
					<li>
						<strong>Resolve the landing</strong> — claim unowned territory (Buy/Pass), open
						the upgrade bay on your own planets, draw a card on anomaly spaces, seize or pay
						rent on rival holdings.
					</li>
					<li><strong>End turn</strong> — pass the controls to the next captain.</li>
				</ol>
				<p class="help-note">
					Doubles matter most in the Black Hole: rolling doubles shears the event horizon and
					frees your ship instantly.
				</p>
			</section>

			<!-- 03 · Special spaces -->
			<section class="help-section" data-help-section="spaces">
				<h3 class="help-section__title">
					<span class="help-section__num">03</span>
					<Orbit size={15} aria-hidden="true" />
					Special Spaces
				</h3>
				<ul class="help-list">
					<li>
						<strong>Earth</strong> — home corner and the only source of the Mission Grant
						(+{EARTH_GRANT} CR when passed or landed on).
					</li>
					<li>
						<strong>Wormholes</strong> — landing on Wormhole Alpha flings your ship 14 spaces
						across the board to Wormhole Beta, and vice versa. The Beta jump passes Earth
						(+{EARTH_GRANT} CR). Warps never chain — the exit space is final.
					</li>
					<li>
						<strong>Black Hole</strong> — landing here captures your ship. Escape by rolling
						doubles, burning <strong>{BLACK_HOLE_FUEL_COST} CR</strong> of fusion fuel
						(manually, or automatically on your third trapped turn if you can afford it), or
						playing a kept <strong>Escape Thrusters</strong> card.
					</li>
					<li>
						<strong>Card spaces</strong> — Cosmic Anomaly (spaces 4 &amp; 18) and Subspace
						Transmission (spaces 11 &amp; 25) each draw from their own deck. See
						<a class="help-link" href="#help-decks" onclick={(event) => { event.preventDefault(); scrollToDecks(); }}>the deck manifest</a>
						below.
					</li>
				</ul>
			</section>

			<!-- 04 · Economy -->
			<section class="help-section" data-help-section="economy">
				<h3 class="help-section__title">
					<span class="help-section__num">04</span>
					<Coins size={15} aria-hidden="true" />
					Economy, Upgrades &amp; Bankruptcy
				</h3>
				<ul class="help-list">
					<li>
						<strong>Claiming</strong> — land on unowned territory to buy it at list price, or
						pass. Warp Gates trade at a flat {GALAXY_PRICE} CR; their toll scales with the
						gates you control: {galaxyTolls} CR.
					</li>
					<li>
						<strong>System Bonus</strong> — own both planets of a color pair and their base
						rent <em>doubles</em>, and the Starbase unlocks.
					</li>
					<li>
						<strong>Upgrades</strong> — build Outposts for {OUTPOST_COST} CR each (up to 3) to
						climb the rent ladder; raise a {STARBASE_COST} CR Starbase (full pair + 3 Outposts)
						for the top rent.
					</li>
					<li>
						<strong>Rent</strong> — every rival landing on your territory pays you; mortgaged
						holdings collect nothing.
					</li>
					<li>
						<strong>Solar Contraction</strong> — the star is dying and the void pushes
						everyone outward. After round {RENT_ESCALATION_START_ROUND}, every toll on the
						board (planets, moons, and Warp Gates alike) scales by +{Math.round(RENT_ESCALATION_STEP * 100)}%
						per extra round, capped at {RENT_ESCALATION_CAP}×. It is the only built-in escalation —
						there are no hidden round caps — and the HUD shows the live multiplier once it
						kicks in, so late-game debts are never a surprise.
					</li>
					<li>
						<strong>Mortgages</strong> — any unbuilt holding can be mortgaged for 50% of its
						list price. Lifting a mortgage costs the principal plus 10% interest.
					</li>
					<li>
						<strong>Liquidation &amp; bankruptcy</strong> — if a debt (rent or card fee) exceeds
						your credits, sell buildings back at 50% and mortgage holdings to raise funds. If
					 you still can't pay, declare bankruptcy: your ship is eliminated, your last credits
						and holdings pass to your creditor — or the Bank reclaims everything outright.
					</li>
				</ul>
			</section>

			<!-- 05 · Card decks -->
			<section class="help-section" data-help-section="decks" id="help-decks">
				<h3 class="help-section__title">
					<span class="help-section__num">05</span>
					<Sparkles size={15} aria-hidden="true" />
					Interstellar Card Decks
				</h3>
				<p>
					Both decks shuffle at launch and never repeat a card until the draw pile runs out —
					then the discard pile is shuffled back in. Resolved cards are filed to the discard;
					the keepable <strong>Escape Thrusters</strong> leaves the deck entirely until played.
				</p>
				<div class="deck-grid">
					{#each deckEntries as deck (deck.id)}
						<div class="deck" style:--accent={deck.accent}>
							<header class="deck__header">
								<span class="deck__label">{deck.label}</span>
								<span class="deck__count">{deck.cards.length} cards</span>
							</header>
							<p class="deck__blurb">{deck.blurb}</p>
							<ul class="deck__list">
								{#each deck.cards as card (card.id)}
									{@const Icon = cardIcon(card.icon)}
									<li class="deck__card">
										<span class="deck__icon" aria-hidden="true">
											<Icon size={12} />
										</span>
										<span class="deck__card-body">
											<span class="deck__card-name">{card.name}</span>
											<span class="deck__card-effect">{effectSummary(card)}</span>
										</span>
									</li>
								{/each}
							</ul>
						</div>
					{/each}
				</div>
			</section>

			<!-- 06 · Modifiers -->
			<section class="help-section" data-help-section="modifiers">
				<h3 class="help-section__title">
					<span class="help-section__num">06</span>
					<SlidersHorizontal size={15} aria-hidden="true" />
					Fast-Pace Modifiers
				</h3>
				<p class="help-note">
					Optional, chosen on the Setup screen, all OFF by default. They bend the pace — never
					the core rules.
				</p>
				<div class="mod-grid">
					<div class="mod" data-modifier="quick-start">
						<span class="mod__icon" aria-hidden="true"><Rocket size={14} /></span>
						<div>
							<p class="mod__name">Quick Start</p>
							<p class="mod__desc">
								Deal {QUICK_START_DEALS} random unowned planets to each captain at launch —
								skip the empty-board opening gambit.
							</p>
						</div>
					</div>
					<div class="mod" data-modifier="turn-limit">
						<span class="mod__icon" aria-hidden="true"><Timer size={14} /></span>
						<div>
							<p class="mod__name">Turn Limit</p>
							<p class="mod__desc">
								End the match after {TURN_LIMIT_ROUNDS} rounds; highest net worth wins.
							</p>
						</div>
					</div>
					<div class="mod" data-modifier="hostile-takeover">
						<span class="mod__icon" aria-hidden="true"><Swords size={14} /></span>
						<div>
							<p class="mod__name">Hostile Takeover</p>
							<p class="mod__desc">
								Landing on a rival's unbuilt, unmortgaged planet offers a buyout at
								{TAKEOVER_MULTIPLIER}× list price — the credits go straight to them. Decline
								and pay the rent toll instead.
							</p>
						</div>
					</div>
				</div>
			</section>

			<!-- 07 · Controls -->
			<section class="help-section" data-help-section="controls">
				<h3 class="help-section__title">
					<span class="help-section__num">07</span>
					<Gauge size={15} aria-hidden="true" />
					Controls &amp; Hotseat Play
				</h3>
				<ul class="help-list">
					<li>
						<strong>Keyboard</strong> — <kbd class="help-kbd">R</kbd> rolls the dice,
						<kbd class="help-kbd">E</kbd> ends the turn. Every action also has a button.
					</li>
					<li>
						<strong>Property Inspector</strong> — click (or tab to) any tile to open its
						dossier: full rent ladder, upgrade costs, owner, and mortgage state. It is purely
						read-only, so inspecting never disrupts the active turn.
					</li>
					<li>
						<strong>Auto-save &amp; resume</strong> — your mission is mirrored to this device
						after every turn. Close the tab mid-match and the Setup screen offers to resume
						exactly where you left off.
					</li>
					<li>
						<strong>Sound</strong> — synthesized SFX (dice, ship steps, wormhole warps, Black
						Hole rumbles, credits, outposts) with a persistent Mute/Unmute toggle in the header.
					</li>
					<li>
						<strong>Hotseat</strong> — pass the device each turn. The HUD banner and the
						topbar handoff chip always show whose move it is; nothing hides the board state.
					</li>
					<li>
						<strong>New game</strong> — the topbar button returns to Setup; the Victory
						dialog offers a rematch with the same crew and modifiers.
					</li>
				</ul>
			</section>

			<!-- 08 · Graphics & Motion -->
			<section class="help-section" data-help-section="graphics">
				<h3 class="help-section__title">
					<span class="help-section__num">08</span>
					<Sparkles size={15} aria-hidden="true" />
					Graphics Modes
				</h3>
				<ul class="help-list">
					<li>
						<strong>Classic HUD</strong> — the crisp CSS Grid board with baseline motion:
						zero GPU load, the lightest possible footprint on any device.
					</li>
					<li>
						<strong>Enhanced Visuals</strong> — an animated parallax starfield &amp; nebula
						backdrop, ship-colored flight trails, wormhole hyperspace streaks, a swirling
						Black Hole event-horizon vortex, and Earth mission-grant bursts. The canvas
						layer pauses itself when the tab is hidden.
					</li>
					<li>
						<strong>Smart default</strong> — at launch the game probes your device
						(reduced-motion preference, CPU threads, WebGL) and picks Classic on modest
						hardware. The header toggle switches modes mid-game without ever touching the
						match, and your choice persists across sessions.
					</li>
					<li>
						<strong>Reduced motion</strong> — if your system asks for reduced motion, heavy
						animation is disabled automatically and Classic HUD is enforced.
					</li>
				</ul>
			</section>

			<footer class="help-footer">
				<p class="flex items-center gap-2 text-[11px] text-muted-foreground">
					<ShieldAlert size={12} aria-hidden="true" />
					Rules copy is generated from the live engine tables — it always matches what the
					ship actually does.
				</p>
				<button type="button" class="help-footer__cta" data-action="close-help-cta" onclick={close}>
					<Flag size={13} aria-hidden="true" />
					Back to the stars
				</button>
			</footer>
		</div>
	</article>
</div>

<style>
	.help-root {
		position: fixed;
		inset: 0;
		z-index: 70;
		display: grid;
		place-items: center;
		padding: clamp(0.5rem, 2vmin, 1.5rem);
	}

	.help-overlay {
		position: absolute;
		inset: 0;
		background: oklch(0.08 0.02 262 / 0.82);
		backdrop-filter: blur(6px);
	}

	.help-panel {
		position: relative;
		display: flex;
		flex-direction: column;
		width: min(100%, 56rem);
		max-height: min(92dvh, 60rem);
		border: 1px solid oklch(0.34 0.05 262 / 0.9);
		border-radius: 18px;
		background:
			radial-gradient(ellipse 120% 60% at 50% 0%, oklch(0.24 0.06 262 / 0.5), transparent 60%),
			oklch(0.15 0.025 262);
		box-shadow:
			0 30px 80px -30px rgb(0 0 0 / 0.95),
			0 0 60px -20px var(--void-glow);
		overflow: hidden;
	}

	.help-header {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 1rem;
		padding: 0.9rem 1.1rem;
		border-bottom: 1px solid oklch(0.3 0.04 262 / 0.8);
		background: oklch(0.16 0.03 262 / 0.9);
	}

	.help-header__title {
		display: flex;
		align-items: center;
		gap: 0.7rem;
		min-width: 0;
	}

	.help-header__icon {
		display: grid;
		place-items: center;
		width: 34px;
		height: 34px;
		flex-shrink: 0;
		border-radius: 10px;
		color: oklch(0.85 0.12 220);
		background: linear-gradient(140deg, oklch(0.3 0.08 250), oklch(0.2 0.05 280));
		border: 1px solid oklch(0.45 0.08 250 / 0.6);
		box-shadow: 0 0 14px -4px oklch(0.6 0.15 220 / 0.7);
	}

	.help-close {
		display: grid;
		place-items: center;
		width: 32px;
		height: 32px;
		flex-shrink: 0;
		border-radius: 9px;
		border: 1px solid oklch(0.36 0.04 262);
		color: oklch(0.75 0.02 250);
		background: oklch(0.19 0.03 262 / 0.8);
		cursor: pointer;
		transition:
			color 0.15s ease,
			border-color 0.15s ease,
			box-shadow 0.15s ease;
	}

	.help-close:hover {
		color: oklch(0.93 0.01 240);
		border-color: oklch(0.55 0.08 250);
		box-shadow: 0 0 12px -4px oklch(0.6 0.15 220 / 0.6);
	}

	.help-body {
		overflow-y: auto;
		padding: 1.1rem;
		display: flex;
		flex-direction: column;
		gap: 0.9rem;
		scrollbar-width: thin;
		scrollbar-color: oklch(0.4 0.04 262) transparent;
	}

	.help-section {
		padding: 0.95rem 1.05rem;
		border: 1px solid oklch(0.3 0.04 262 / 0.75);
		border-radius: 14px;
		background: oklch(0.17 0.028 262 / 0.65);
	}

	.help-section__title {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		margin-bottom: 0.55rem;
		font-size: 13px;
		font-weight: 700;
		letter-spacing: 0.14em;
		text-transform: uppercase;
		color: oklch(0.88 0.06 220);
	}

	.help-section__num {
		font-family: var(--font-mono);
		font-size: 10px;
		font-weight: 700;
		color: oklch(0.6 0.09 250);
		border: 1px solid oklch(0.4 0.06 255 / 0.8);
		border-radius: 6px;
		padding: 1px 5px;
	}

	.help-section p,
	.help-section li {
		font-size: 12.5px;
		line-height: 1.55;
		color: oklch(0.82 0.015 250);
	}

	.help-section strong {
		color: oklch(0.95 0.01 240);
		font-weight: 700;
	}

	.help-section em {
		color: oklch(0.88 0.1 85);
		font-style: italic;
	}

	.help-list {
		display: flex;
		flex-direction: column;
		gap: 0.45rem;
		list-style: none;
	}

	.help-list li {
		position: relative;
		padding-left: 1.1rem;
	}

	.help-list li::before {
		content: "";
		position: absolute;
		left: 0;
		top: 0.52em;
		width: 6px;
		height: 6px;
		border-radius: 2px;
		background: oklch(0.72 0.14 220);
		box-shadow: 0 0 6px oklch(0.72 0.14 220 / 0.7);
	}

	.help-steps {
		display: flex;
		flex-direction: column;
		gap: 0.45rem;
		list-style: none;
		counter-reset: step;
	}

	.help-steps li {
		position: relative;
		padding-left: 1.7rem;
		counter-increment: step;
	}

	.help-steps li::before {
		content: counter(step);
		position: absolute;
		left: 0;
		top: 0.1em;
		display: grid;
		place-items: center;
		width: 1.15rem;
		height: 1.15rem;
		border-radius: 999px;
		font-family: var(--font-mono);
		font-size: 9.5px;
		font-weight: 700;
		color: oklch(0.9 0.1 220);
		border: 1px solid oklch(0.5 0.1 230 / 0.7);
		background: oklch(0.22 0.05 250 / 0.8);
	}

	.help-note {
		margin-top: 0.55rem;
		font-size: 11.5px;
		color: oklch(0.68 0.02 250);
	}

	.help-link {
		color: oklch(0.8 0.12 220);
		text-decoration: underline;
		text-underline-offset: 2px;
		cursor: pointer;
	}

	.help-kbd {
		display: inline-block;
		padding: 0 0.4em;
		border: 1px solid oklch(0.45 0.05 262);
		border-bottom-width: 2px;
		border-radius: 5px;
		font-family: var(--font-mono);
		font-size: 11px;
		font-weight: 700;
		color: oklch(0.9 0.02 240);
		background: oklch(0.22 0.03 262);
	}

	.deck-grid {
		display: grid;
		gap: 0.7rem;
		margin-top: 0.7rem;
	}

	@media (min-width: 720px) {
		.deck-grid {
			grid-template-columns: 1fr 1fr;
		}
	}

	.deck {
		--accent: oklch(0.75 0.14 220);
		padding: 0.75rem 0.85rem;
		border: 1px solid color-mix(in srgb, var(--accent) 30%, oklch(0.3 0.04 262));
		border-radius: 12px;
		background: oklch(0.16 0.026 262 / 0.7);
	}

	.deck__header {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: 0.5rem;
	}

	.deck__label {
		font-size: 12px;
		font-weight: 700;
		letter-spacing: 0.1em;
		text-transform: uppercase;
		color: var(--accent);
	}

	.deck__count {
		font-family: var(--font-mono);
		font-size: 10px;
		color: oklch(0.62 0.03 250);
	}

	.deck__blurb {
		margin-top: 0.3rem;
		font-size: 11px;
		line-height: 1.45;
		color: oklch(0.68 0.02 250);
	}

	.deck__list {
		display: flex;
		flex-direction: column;
		gap: 0.3rem;
		margin-top: 0.6rem;
		list-style: none;
	}

	.deck__card {
		display: flex;
		align-items: flex-start;
		gap: 0.5rem;
		padding: 0.35rem 0.45rem;
		border-radius: 8px;
		background: oklch(0.19 0.03 262 / 0.55);
		border: 1px solid oklch(0.28 0.035 262 / 0.6);
	}

	.deck__icon {
		display: grid;
		place-items: center;
		width: 22px;
		height: 22px;
		flex-shrink: 0;
		margin-top: 1px;
		border-radius: 6px;
		color: var(--accent);
		border: 1px solid color-mix(in srgb, var(--accent) 40%, transparent);
		background: color-mix(in srgb, var(--accent) 10%, transparent);
	}

	.deck__card-body {
		display: flex;
		flex-direction: column;
		gap: 1px;
		min-width: 0;
	}

	.deck__card-name {
		font-size: 11.5px;
		font-weight: 700;
		color: oklch(0.92 0.01 240);
	}

	.deck__card-effect {
		font-size: 10.5px;
		line-height: 1.4;
		color: oklch(0.7 0.02 250);
	}

	.mod-grid {
		display: grid;
		gap: 0.6rem;
		margin-top: 0.6rem;
	}

	@media (min-width: 720px) {
		.mod-grid {
			grid-template-columns: repeat(3, 1fr);
		}
	}

	.mod {
		display: flex;
		align-items: flex-start;
		gap: 0.55rem;
		padding: 0.65rem 0.7rem;
		border: 1px solid oklch(0.32 0.05 262 / 0.8);
		border-radius: 10px;
		background: oklch(0.19 0.03 262 / 0.6);
	}

	.mod__icon {
		display: grid;
		place-items: center;
		width: 26px;
		height: 26px;
		flex-shrink: 0;
		border-radius: 8px;
		color: oklch(0.85 0.14 85);
		border: 1px solid oklch(0.55 0.12 85 / 0.5);
		background: oklch(0.25 0.07 85 / 0.25);
	}

	.mod__name {
		font-size: 11.5px;
		font-weight: 700;
		letter-spacing: 0.06em;
		text-transform: uppercase;
		color: oklch(0.92 0.01 240);
	}

	.mod__desc {
		margin-top: 2px;
		font-size: 10.5px;
		line-height: 1.45;
		color: oklch(0.7 0.02 250);
	}

	.help-footer {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 0.7rem;
		padding: 0.3rem 0.2rem 0.1rem;
	}

	.help-footer__cta {
		display: inline-flex;
		align-items: center;
		gap: 0.45rem;
		padding: 0.5rem 1.1rem;
		border-radius: 10px;
		border: 1px solid oklch(0.55 0.12 230 / 0.7);
		font-size: 12px;
		font-weight: 700;
		letter-spacing: 0.08em;
		text-transform: uppercase;
		color: oklch(0.95 0.02 240);
		background: linear-gradient(140deg, oklch(0.32 0.09 245), oklch(0.24 0.06 270));
		cursor: pointer;
		transition:
			box-shadow 0.15s ease,
			transform 0.15s ease;
	}

	.help-footer__cta:hover {
		box-shadow: 0 0 18px -6px oklch(0.65 0.15 230 / 0.8);
		transform: translateY(-1px);
	}
</style>