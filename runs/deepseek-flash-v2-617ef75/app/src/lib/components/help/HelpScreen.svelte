<script lang="ts">
	import {
		CircleDot,
		CircleQuestionMark,
		Coins,
		Fuel,
		Gauge,
		Globe,
		Layers,
		Rocket,
		Sparkles,
		Swords,
		Timer,
		TrendingUp,
		X,
		Zap,
	} from "@lucide/svelte";
	import { Button } from "$lib/components/ui/button";
	import * as Dialog from "$lib/components/ui/dialog";
	import { COSMIC_CARDS, SUBSPACE_CARDS } from "$lib/engine/cards";

	type HelpTabId = "basics" | "economy" | "board" | "cards" | "modifiers";

	interface HelpTab {
		readonly id: HelpTabId;
		readonly label: string;
	}

	let {
		open,
		onOpenChange,
	}: {
		open: boolean;
		onOpenChange: (open: boolean) => void;
	} = $props();

	let activeTab = $state<HelpTabId>("basics");

	const tabs: readonly HelpTab[] = [
		{ id: "basics", label: "Basics" },
		{ id: "economy", label: "Economy" },
		{ id: "board", label: "Board" },
		{ id: "cards", label: "Cards" },
		{ id: "modifiers", label: "Modifiers" },
	];

	const cosmicTitles = $derived(uniqueTitles(COSMIC_CARDS));
	const subspaceTitles = $derived(uniqueTitles(SUBSPACE_CARDS));

	function uniqueTitles(cards: readonly { title: string }[]): string[] {
		return [...new Set(cards.map((card) => card.title))];
	}
</script>

<Dialog.Root {open} {onOpenChange}>
	<Dialog.Content
		class="dialog-panel game-dialog help-dialog"
		style="--dialog-accent: #22d3ee"
		data-testid="help-dialog"
		showClose={false}
	>
		<header class="help-head">
			<div class="help-head-main">
				<span class="help-icon" aria-hidden="true">
					<CircleQuestionMark size={20} />
				</span>
				<div class="help-heading">
					<span class="help-eyebrow">PILOT HANDBOOK · SOL RELAY</span>
					<Dialog.Title class="help-title">How to Play</Dialog.Title>
					<Dialog.Description class="help-desc">
						Objective, turn flow, special sectors, economy, card decks, and optional
						Fast-Pace Modifiers.
					</Dialog.Description>
				</div>
			</div>
			<Button
				type="button"
				variant="outline"
				size="sm"
				class="help-close"
				data-testid="help-close-button"
				onclick={() => onOpenChange(false)}
			>
				<X size={14} />
				Close
			</Button>
		</header>

		<div class="help-tabs" role="tablist" aria-label="Help sections">
			{#each tabs as tab (tab.id)}
				<button
					type="button"
					role="tab"
					id={`help-tab-${tab.id}`}
					aria-selected={activeTab === tab.id}
					aria-controls={`help-panel-${tab.id}`}
					class="help-tab"
					class:help-tab--active={activeTab === tab.id}
					data-testid={`help-tab-${tab.id}`}
					onclick={() => (activeTab = tab.id)}
				>
					{#if tab.id === "basics"}
						<Rocket size={13} />
					{:else if tab.id === "economy"}
						<Coins size={13} />
					{:else if tab.id === "board"}
						<Globe size={13} />
					{:else if tab.id === "cards"}
						<Layers size={13} />
					{:else}
						<Gauge size={13} />
					{/if}
					{tab.label}
				</button>
			{/each}
		</div>

		<div class="help-body">
			{#if activeTab === "basics"}
				<div
					class="help-panel"
					role="tabpanel"
					id="help-panel-basics"
					aria-labelledby="help-tab-basics"
					data-testid="help-panel-basics"
				>
					<section class="help-section">
						<h3><Zap size={14} /> Objective &amp; Victory</h3>
						<p>
							Be the <strong>last solvent pilot</strong> on the Sol relay. A pilot who cannot
							settle a debt and liquidates or declares bankruptcy is eliminated.
						</p>
						<p>
							If <strong>Turn Limit</strong> is enabled, the match also ends after
							<strong>20 rounds</strong>. The highest net worth wins — credits on hand plus the
							base price of owned planets and Galaxies plus the full build cost of upgrades.
							Ties break by credits on hand, then earlier seat order.
						</p>
					</section>

					<section class="help-section">
						<h3><TrendingUp size={14} /> Relay Escalation</h3>
						<p>
							Standard matches always escalate to break late-game credit inflation. Every
							<strong>6 rounds</strong> all rent gains <strong>+3×</strong>:
							rounds 1–6 pay <strong>×1</strong>, rounds 7–12 <strong>×4</strong>, rounds
							13–18 <strong>×7</strong>, and so on. The live multiplier appears as the
							<strong>RENT ×N</strong> chip in the HUD and on every tile rent readout.
						</p>
						<p class="modifier-note">
							Relay Escalation is always active and is not an optional Fast-Pace Modifier. It
							affects planet, moon, and Galaxy rent; card fees stay fixed.
						</p>
					</section>

					<section class="help-section">
						<h3><Rocket size={14} /> Turn Structure</h3>
						<ol class="help-steps">
							<li>
								<span class="step-num">1</span>
								<div>
									<strong>Roll &amp; move.</strong> Roll 2d6 and travel clockwise around the
									28-sector board. Passing or landing on Earth collects the
									<strong>+200 CR Mission Grant</strong>.
								</div>
							</li>
							<li>
								<span class="step-num">2</span>
								<div>
									<strong>Resolve the sector.</strong> Follow the prompt or automatic rule for
									the space you land on: buy or pass, upgrade or skip, pay rent, draw a card,
									warp through a wormhole, or get trapped in the Event Horizon.
								</div>
							</li>
							<li>
								<span class="step-num">3</span>
								<div>
									<strong>End turn.</strong> Pass the device to the next solvent pilot. A
									condensed handoff toast announces the incoming pilot and round; the active
									pilot card in the HUD always shows whose turn it is.
								</div>
							</li>
						</ol>
					</section>

					<section class="help-section">
						<h3><Gauge size={14} /> Controls</h3>
						<ul class="help-list">
							<li>
								<strong>Roll Dice</strong> starts your turn and animates your ship along the
								route. <strong>End Turn</strong> becomes available once all landing effects
								are resolved.
							</li>
							<li>
								<strong>Action dialogs</strong> present Buy/Pass, Upgrade/Skip, Hostile
								Takeover, card Continue, and Liquidation choices with one consistent motion
								language.
							</li>
							<li>
								<strong>Property Inspector.</strong> Click or tap any board tile to open its full
								rent table, upgrade cost, owner, live escalation multiplier, and current ships
								without spending an action or ending the turn.
							</li>
							<li>
								<strong>Auto-save &amp; sound.</strong> Every turn is saved locally; reloading
								offers Resume Game or Start New Game. The header Mute toggle silences all
								synthesized SFX and remembers your preference.
							</li>
							<li>
								<strong>Graphics Mode.</strong> The header switch toggles between
								<strong>Classic HUD</strong> (crisp CSS board with baseline motion) and
								<strong>Enhanced Visuals</strong> (animated starfield, motion trails, wormhole
								bursts, Event Horizon vortex, and Earth flyby badges). Your choice is saved
								locally and switches instantly mid-game; reduced-motion settings keep
								Classic HUD active automatically.
							</li>
							<li>
								<strong>Help</strong> in the HUD opens this handbook without ending or
								changing your turn. On the Victory screen, <strong>Rematch</strong> restarts with the
								same pilots and modifiers, while <strong>New Mission</strong> returns to setup.
							</li>
							<li>
								<strong>Player trading is not part of the game.</strong> Upgrades can only be
								built when a pilot lands on a planet they already own.
							</li>
						</ul>
					</section>
				</div>
			{:else if activeTab === "economy"}
				<div
					class="help-panel"
					role="tabpanel"
					id="help-panel-economy"
					aria-labelledby="help-tab-economy"
					data-testid="help-panel-economy"
				>
					<section class="help-section">
						<h3><Coins size={14} /> Buying &amp; Rent</h3>
						<ul class="help-list">
							<li>
								Landing on an <strong>unowned planet, moon, or Galaxy</strong> prompts you to
								buy it at its printed base price or pass. Unowned assets stay available for
								later landings.
							</li>
							<li>
								Landing on a rival's <strong>planet or moon</strong> automatically pays rent.
								Owning both planets in the same color pair activates the
								<strong>System Bonus</strong>: rent is doubled and the Starbase tier
								unlocks.
							</li>
							<li>
								<strong>Galaxies (Warp Gates)</strong> cannot be upgraded. Their rent scales
								with how many Galaxies the owner controls: 25 / 50 / 100 / 200 CR for
								1 / 2 / 3 / 4 Galaxies.
							</li>
							<li>
								Rent is paid automatically when affordable. If the payer is short, the
								Liquidation dialog opens before the turn can continue.
							</li>
						</ul>
					</section>

					<section class="help-section">
						<h3><Sparkles size={14} /> On-Landing Upgrades</h3>
						<ul class="help-list">
							<li>
								Landing on a planet you own offers an upgrade prompt. Build up to
								<strong>3 Outposts</strong> on any owned planet — no full color pair required.
							</li>
							<li>
								The fourth tier, a <strong>Starbase</strong>, is only available when you own
								both planets in that color pair.
							</li>
							<li>
								Each Outpost or Starbase tier raises the planet's rent. You may skip an
								upgrade and build on a later landing. Galaxies cannot be upgraded.
							</li>
							<li>
								Landing on your own fully developed planet or Galaxy has no upgrade prompt.
							</li>
						</ul>
					</section>

					<section class="help-section">
						<h3><Fuel size={14} /> Liquidation &amp; Bankruptcy</h3>
						<ul class="help-list">
							<li>
								When you owe more credits than you hold, choose from your assets:
								<strong>sell the top upgrade tier</strong> for 50% of its build cost, or
								<strong>mortgage</strong> an un-upgraded planet or Galaxy for 50% of its base
								price.
							</li>
							<li>
								Mortgaged assets remain owned but collect <strong>no rent</strong> and cannot
								be upgraded. Upgraded planets must be reduced to tier 0 before they can be
								mortgaged.
							</li>
							<li>
								Pay the debt once you have enough credits. If you cannot or choose not to
								cover it, you may <strong>declare bankruptcy</strong>: remaining credits go
								to the creditor (if any), all your properties return to unowned, and you are
								eliminated from turn order.
							</li>
						</ul>
					</section>
				</div>
			{:else if activeTab === "board"}
				<div
					class="help-panel"
					role="tabpanel"
					id="help-panel-board"
					aria-labelledby="help-tab-board"
					data-testid="help-panel-board"
				>
					<section class="help-section">
						<h3><Globe size={14} /> The 28-Sector Relay</h3>
						<div class="space-grid">
							<article class="space-card space-card--grant">
								<span class="space-index">0</span>
								<div>
									<strong>Earth</strong>
									<p>
										Start dock. Passing or landing collects the +200 CR Mission Grant.
									</p>
								</div>
							</article>
							<article class="space-card space-card--warp">
								<span class="space-index">7</span>
								<div>
									<strong>Wormhole Alpha</strong>
									<p>Warps 14 sectors forward to Wormhole Beta (21).</p>
								</div>
							</article>
							<article class="space-card space-card--danger">
								<span class="space-index">14</span>
								<div>
									<strong>Black Hole · Event Horizon</strong>
									<p>
										Landing here (or being sent here) traps your ship. On each trapped turn
										roll doubles to break free and move normally.
									</p>
								</div>
							</article>
							<article class="space-card space-card--warp">
								<span class="space-index">21</span>
								<div>
									<strong>Wormhole Beta</strong>
									<p>
										Warps 14 sectors forward to Alpha (7), crossing Earth for the +200 CR
										Mission Grant.
									</p>
								</div>
							</article>
						</div>
					</section>

					<section class="help-section">
						<h3><CircleDot size={14} /> Escaping the Event Horizon</h3>
						<ul class="help-list">
							<li>
								<strong>Roll doubles</strong> to escape and move the rolled distance.
								Non-doubles leave you trapped and advance the lock counter.
							</li>
							<li>
								Before rolling, <strong>pay 50 CR fuel</strong> to exit immediately, or spend a
								kept <strong>Escape Thrusters</strong> card to exit free.
							</li>
							<li>
								On the third failed trapped roll, if you can afford it,
								<strong>50 CR fuel is charged automatically</strong> and you escape with that
								roll.
							</li>
						</ul>
					</section>

					<section class="help-section">
						<h3><Sparkles size={14} /> Sectors &amp; Assets</h3>
						<ul class="help-list">
							<li>
								<strong>16 Planets &amp; Moons</strong> form 8 color pairs. They can be
								purchased, upgraded through 3 Outposts to a Starbase, and mortgaged when
								un-upgraded.
							</li>
							<li>
								<strong>4 Galaxies (Warp Gates)</strong> — Andromeda, Whirlpool, Sombrero,
								Triangulum — earn rent based on how many Galaxies one owner controls. They
								cannot be upgraded.
							</li>
							<li>
								<strong>4 Card Sectors</strong> alternate decks: Cosmic Anomaly at sectors 4
								and 18, Subspace Transmission at sectors 11 and 25.
							</li>
							<li>
								The center HUD shows the active pilot's credits, dice, activity log, live
								modifier chips, the current round, and the <strong>RENT ×N</strong> Relay Escalation
								multiplier. Click any tile to open the Property Inspector.
							</li>
						</ul>
					</section>
				</div>
			{:else if activeTab === "cards"}
				<div
					class="help-panel"
					role="tabpanel"
					id="help-panel-cards"
					aria-labelledby="help-tab-cards"
					data-testid="help-panel-cards"
				>
					<section class="help-section">
						<h3><Layers size={14} /> Drawing &amp; Reshuffling</h3>
						<ul class="help-list">
							<li>
								Landing on a card sector draws the top card of that deck, applies its effect
								immediately, and shows the card in a dialog with its effect summary. Continue
								dismisses it.
							</li>
							<li>
								Each deck contains <strong>14 cards</strong> (Subspace includes two distinct
								Escape Thrusters cards). Drawn cards go to that deck's discard pile; cards
								never repeat until the draw pile is empty. When exhausted, the discard pile is
								shuffled into a fresh draw pile.
							</li>
							<li>
								Movement and teleport cards resolve the destination sector normally — rent,
								purchase, upgrade, Hostile Takeover, debt, Black Hole trapping, or Earth's
								Mission Grant all apply.
							</li>
							<li>
								<strong>Escape Thrusters</strong> is kept in your cargo instead of discarded.
								Spend it before rolling while trapped in the Event Horizon to exit free; the
								card then returns to the Subspace discard pile.
							</li>
						</ul>
					</section>

					<div class="deck-grid">
						<article class="deck-card deck-card--cosmic">
							<header>
								<span class="deck-icon"><Sparkles size={16} /></span>
								<div>
									<strong>Cosmic Anomaly</strong>
									<span>14 cards · high-variance events</span>
								</div>
							</header>
							<p>
								Gravity pulls, solar weather, emergency repairs, teleports, and sudden
								windfalls. Some cards move your ship across the board or straight into the
								Black Hole.
							</p>
							<div class="card-title-chips">
								{#each cosmicTitles as title (title)}
									<span>{title}</span>
								{/each}
							</div>
						</article>

						<article class="deck-card deck-card--subspace">
							<header>
								<span class="deck-icon"><Layers size={16} /></span>
								<div>
									<strong>Subspace Transmission</strong>
									<span>14 cards · economy &amp; utility</span>
								</div>
							</header>
							<p>
								Mining dividends, research grants, salvage shares, docking fees, and the two
								keepable Escape Thrusters cards. Includes a relay beacon that advances you to
								Earth.
							</p>
							<div class="card-title-chips">
								{#each subspaceTitles as title (title)}
									<span>{title}</span>
								{/each}
							</div>
						</article>
					</div>

					<p class="help-callout">
						<Coins size={13} />
						Card fees and card-triggered rent can push a pilot into debt. If credits are short,
						Liquidation opens after the card dialog is dismissed.
					</p>
				</div>
			{:else}
				<div
					class="help-panel"
					role="tabpanel"
					id="help-panel-modifiers"
					aria-labelledby="help-tab-modifiers"
					data-testid="help-panel-modifiers"
				>
					<section class="help-section">
						<h3><Gauge size={14} /> Fast-Pace Modifiers</h3>
						<p>
							Optional setup toggles that shorten or intensify a match. All modifiers are
							<strong>off by default</strong>; active ones are shown as chips in the board
							HUD and recorded in the launch log. Standard matches still use the always-on
							<strong>Relay Escalation</strong> rent ramp documented in the Basics tab.
						</p>
					</section>

					<div class="modifier-help-grid">
						<article class="modifier-help modifier-help--quick">
							<header>
								<span><Sparkles size={16} /></span>
								<strong>Quick Start</strong>
							</header>
							<p>
								At game start, each pilot is dealt <strong>2 random unowned planets or
								moons</strong> (properties only — never Galaxies) from the 16 property
								sectors. Dealt properties are undeveloped, unmortgaged, and distributed
								without duplicates.
							</p>
							<span class="modifier-note">No starting credits are charged.</span>
						</article>

						<article class="modifier-help modifier-help--limit">
							<header>
								<span><Timer size={16} /></span>
								<strong>Turn Limit</strong>
							</header>
							<p>
								The match ends when round 20 finishes and the turn would pass to round 21.
								The <strong>highest net worth</strong> among solvent pilots wins. Net worth
								equals credits on hand plus the base price of owned planets/Galaxies plus
								the full build cost of owned upgrades.
							</p>
							<span class="modifier-note">
								Ties break by credits on hand, then earlier seat order. The HUD shows
								ROUND xx / 20.
							</span>
						</article>

						<article class="modifier-help modifier-help--takeover">
							<header>
								<span><Swords size={16} /></span>
								<strong>Hostile Takeover</strong>
							</header>
							<p>
								Landing on an opponent's <strong>undeveloped, unmortgaged planet or moon</strong>
								offers a buyout at <strong>2× its base price</strong>. Paying transfers
								ownership immediately and pays the former owner the full takeover price. If
								you decline, normal rent is charged.
							</p>
							<span class="modifier-note">
								Upgraded planets and Galaxies use standard rent; mortgaged sectors collect no
								rent.
							</span>
						</article>
					</div>

					<section class="help-section help-section--controls">
						<h3><Rocket size={14} /> Hotseat Handoff</h3>
						<p>
							Pass the device between turns. The handoff toast announces each new active
							pilot and round automatically; the active pilot card in the HUD stays visible
							throughout the turn, including while dialogs are open.
						</p>
					</section>
				</div>
			{/if}
		</div>

		<footer class="help-footer">
			<span class="help-footer-note">
				<Swords size={12} />
				No player trading · No auctions · All effects resolve automatically
			</span>
			<Button
				type="button"
				class="help-done"
				data-testid="help-done-button"
				onclick={() => onOpenChange(false)}
			>
				Return to Mission
			</Button>
		</footer>
	</Dialog.Content>
</Dialog.Root>

<style>
	:global(.help-dialog) {
		width: min(calc(100vw - 1.5rem), 46rem);
		max-width: 46rem;
		max-height: min(90dvh, 50rem);
	}

	.help-head {
		display: flex;
		align-items: flex-start;
		justify-content: space-between;
		gap: 0.75rem;
		flex: none;
		padding: 1.05rem 1.15rem 0.85rem;
		border-bottom: 1px solid rgba(148, 163, 184, 0.12);
		background:
			radial-gradient(circle at 10% 0%, rgba(34, 211, 238, 0.16), transparent 56%),
			linear-gradient(180deg, rgba(18, 30, 54, 0.55), transparent);
	}

	.help-head-main {
		display: flex;
		align-items: flex-start;
		gap: 0.75rem;
		min-width: 0;
	}

	.help-icon {
		display: grid;
		place-items: center;
		flex: none;
		width: 2.35rem;
		height: 2.35rem;
		border-radius: 0.75rem;
		border: 1px solid rgba(34, 211, 238, 0.4);
		background: rgba(34, 211, 238, 0.14);
		color: #a5f3fc;
		box-shadow:
			0 0 18px -6px rgba(34, 211, 238, 0.7),
			inset 0 1px 0 rgba(255, 255, 255, 0.08);
	}

	.help-heading {
		display: flex;
		flex-direction: column;
		gap: 0.2rem;
		min-width: 0;
	}

	.help-eyebrow {
		font-family: var(--font-mono);
		font-size: 0.54rem;
		font-weight: 700;
		letter-spacing: 0.16em;
		text-transform: uppercase;
		color: #a5f3fc;
	}

	:global(.help-title) {
		font-size: clamp(1.15rem, 2.4vw, 1.42rem);
		font-weight: 800;
		line-height: 1.12;
		letter-spacing: -0.03em;
		color: var(--foreground);
	}

	:global(.help-desc) {
		margin: 0;
		font-size: 0.72rem;
		line-height: 1.5;
		color: var(--muted-foreground);
	}

	:global(.help-close) {
		flex: none;
		height: 1.8rem;
		padding-inline: 0.5rem;
		gap: 0.28rem;
		border-color: rgba(148, 163, 184, 0.24);
		background: rgba(8, 15, 30, 0.6);
		font-family: var(--font-mono);
		font-size: 0.5rem;
		font-weight: 800;
		letter-spacing: 0.08em;
		text-transform: uppercase;
		color: var(--muted-foreground);
	}

	:global(.help-close):hover {
		border-color: rgba(34, 211, 238, 0.5);
		background: rgba(34, 211, 238, 0.12);
		color: var(--foreground);
	}

	.help-tabs {
		display: flex;
		gap: 0.3rem;
		flex: none;
		padding: 0.55rem 1.15rem;
		overflow-x: auto;
		border-bottom: 1px solid rgba(148, 163, 184, 0.1);
		background: rgba(3, 8, 18, 0.4);
		scrollbar-width: none;
	}

	.help-tabs::-webkit-scrollbar {
		display: none;
	}

	.help-tab {
		display: inline-flex;
		align-items: center;
		gap: 0.3rem;
		flex: none;
		padding: 0.36rem 0.65rem;
		border: 1px solid rgba(148, 163, 184, 0.16);
		border-radius: 0.5rem;
		background: rgba(8, 15, 30, 0.45);
		font-family: var(--font-mono);
		font-size: 0.56rem;
		font-weight: 800;
		letter-spacing: 0.08em;
		text-transform: uppercase;
		color: var(--muted-foreground);
		cursor: pointer;
		transition:
			border-color 160ms ease,
			background 160ms ease,
			color 160ms ease;
	}

	.help-tab:hover {
		border-color: rgba(34, 211, 238, 0.4);
		color: var(--foreground);
	}

	.help-tab--active {
		border-color: rgba(34, 211, 238, 0.65);
		background: rgba(34, 211, 238, 0.14);
		color: #a5f3fc;
		box-shadow: 0 0 16px -8px rgba(34, 211, 238, 0.8);
	}

	.help-tab:focus-visible {
		outline: 2px solid var(--ring);
		outline-offset: 1px;
	}

	.help-body {
		flex: 1;
		min-height: 0;
		overflow-y: auto;
		padding: 0.9rem 1.15rem;
		scrollbar-width: thin;
		scrollbar-color: rgba(148, 163, 184, 0.35) transparent;
	}

	.help-panel {
		display: flex;
		flex-direction: column;
		gap: 0.8rem;
		animation: help-panel-in 220ms cubic-bezier(0.22, 1, 0.36, 1) both;
	}

	@keyframes help-panel-in {
		from {
			opacity: 0;
			transform: translateY(5px);
		}
		to {
			opacity: 1;
			transform: translateY(0);
		}
	}

	.help-section {
		display: flex;
		flex-direction: column;
		gap: 0.42rem;
		padding: 0.72rem 0.8rem;
		border-radius: 0.8rem;
		border: 1px solid rgba(148, 163, 184, 0.14);
		background:
			linear-gradient(150deg, rgba(15, 26, 48, 0.55), rgba(5, 10, 22, 0.48));
	}

	.help-section h3 {
		display: flex;
		align-items: center;
		gap: 0.38rem;
		margin: 0;
		font-size: 0.8rem;
		font-weight: 800;
		letter-spacing: -0.01em;
		color: var(--foreground);
	}

	.help-section h3 :global(svg) {
		color: #67e8f9;
		flex: none;
	}

	.help-section p {
		margin: 0;
		font-size: 0.7rem;
		line-height: 1.58;
		color: color-mix(in oklab, var(--foreground) 78%, var(--muted-foreground));
	}

	.help-section strong,
	.help-list strong,
	.help-steps strong,
	.space-card strong,
	.deck-card strong,
	.modifier-help strong {
		color: var(--foreground);
		font-weight: 700;
	}

	.help-list {
		display: flex;
		flex-direction: column;
		gap: 0.36rem;
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.help-list li {
		position: relative;
		padding-left: 0.8rem;
		font-size: 0.7rem;
		line-height: 1.55;
		color: color-mix(in oklab, var(--foreground) 78%, var(--muted-foreground));
	}

	.help-list li::before {
		content: "";
		position: absolute;
		top: 0.46rem;
		left: 0.1rem;
		width: 0.28rem;
		height: 0.28rem;
		border-radius: 2px;
		transform: rotate(45deg);
		background: #22d3ee;
		box-shadow: 0 0 6px rgba(34, 211, 238, 0.7);
	}

	.help-steps {
		display: flex;
		flex-direction: column;
		gap: 0.42rem;
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.help-steps li {
		display: flex;
		align-items: flex-start;
		gap: 0.5rem;
		font-size: 0.7rem;
		line-height: 1.55;
		color: color-mix(in oklab, var(--foreground) 78%, var(--muted-foreground));
	}

	.step-num {
		display: grid;
		place-items: center;
		flex: none;
		width: 1.25rem;
		height: 1.25rem;
		border-radius: 0.4rem;
		border: 1px solid rgba(34, 211, 238, 0.35);
		background: rgba(34, 211, 238, 0.12);
		font-family: var(--font-mono);
		font-size: 0.56rem;
		font-weight: 800;
		color: #a5f3fc;
	}

	.space-grid {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 0.45rem;
	}

	.space-card {
		display: flex;
		align-items: flex-start;
		gap: 0.5rem;
		padding: 0.55rem 0.6rem;
		border-radius: 0.65rem;
		border: 1px solid rgba(148, 163, 184, 0.14);
		background: rgba(3, 8, 18, 0.48);
	}

	.space-card--grant {
		border-color: rgba(52, 211, 153, 0.24);
	}
	.space-card--warp {
		border-color: rgba(192, 132, 252, 0.24);
	}
	.space-card--danger {
		border-color: rgba(251, 113, 133, 0.28);
	}

	.space-index {
		display: grid;
		place-items: center;
		flex: none;
		width: 1.38rem;
		height: 1.38rem;
		border-radius: 0.42rem;
		border: 1px solid rgba(148, 163, 184, 0.22);
		background: rgba(15, 26, 48, 0.8);
		font-family: var(--font-mono);
		font-size: 0.58rem;
		font-weight: 800;
		color: #cbd5e1;
	}

	.space-card strong {
		display: block;
		font-size: 0.7rem;
		line-height: 1.2;
	}

	.space-card p {
		margin: 0.16rem 0 0;
		font-size: 0.62rem;
		line-height: 1.45;
		color: var(--muted-foreground);
	}

	.deck-grid {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 0.55rem;
	}

	.deck-card {
		display: flex;
		flex-direction: column;
		gap: 0.48rem;
		padding: 0.72rem;
		border-radius: 0.8rem;
		border: 1px solid rgba(148, 163, 184, 0.16);
		background: rgba(4, 9, 20, 0.55);
	}

	.deck-card--cosmic {
		border-color: rgba(251, 191, 36, 0.28);
		background:
			radial-gradient(circle at 100% 0%, rgba(251, 191, 36, 0.11), transparent 48%),
			rgba(4, 9, 20, 0.55);
	}

	.deck-card--subspace {
		border-color: rgba(45, 212, 191, 0.26);
		background:
			radial-gradient(circle at 100% 0%, rgba(45, 212, 191, 0.1), transparent 48%),
			rgba(4, 9, 20, 0.55);
	}

	.deck-card header {
		display: flex;
		align-items: center;
		gap: 0.5rem;
	}

	.deck-icon {
		display: grid;
		place-items: center;
		flex: none;
		width: 2rem;
		height: 2rem;
		border-radius: 0.6rem;
		border: 1px solid rgba(148, 163, 184, 0.2);
		background: rgba(10, 18, 36, 0.7);
	}

	.deck-card--cosmic .deck-icon {
		color: #fde68a;
		border-color: rgba(251, 191, 36, 0.35);
	}

	.deck-card--subspace .deck-icon {
		color: #99f6e4;
		border-color: rgba(45, 212, 191, 0.35);
	}

	.deck-card header div {
		display: flex;
		flex-direction: column;
		min-width: 0;
	}

	.deck-card header strong {
		font-size: 0.76rem;
		line-height: 1.15;
	}

	.deck-card header span {
		font-family: var(--font-mono);
		font-size: 0.46rem;
		font-weight: 700;
		letter-spacing: 0.07em;
		text-transform: uppercase;
		color: var(--muted-foreground);
	}

	.deck-card p {
		margin: 0;
		font-size: 0.64rem;
		line-height: 1.5;
		color: color-mix(in oklab, var(--foreground) 76%, var(--muted-foreground));
	}

	.card-title-chips {
		display: flex;
		flex-wrap: wrap;
		gap: 0.24rem;
	}

	.card-title-chips span {
		padding: 0.16rem 0.34rem;
		border-radius: 0.32rem;
		border: 1px solid rgba(148, 163, 184, 0.14);
		background: rgba(8, 15, 30, 0.65);
		font-family: var(--font-mono);
		font-size: 0.46rem;
		font-weight: 600;
		line-height: 1.25;
		color: var(--muted-foreground);
	}

	.help-callout {
		display: flex;
		align-items: flex-start;
		gap: 0.4rem;
		margin: 0;
		padding: 0.55rem 0.65rem;
		border-radius: 0.65rem;
		border: 1px solid rgba(251, 191, 36, 0.24);
		background: rgba(251, 191, 36, 0.07);
		font-size: 0.64rem;
		line-height: 1.5;
		color: #fde68a;
	}

	.help-callout :global(svg) {
		flex: none;
		margin-top: 0.1rem;
	}

	.modifier-help-grid {
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
	}

	.modifier-help {
		display: flex;
		flex-direction: column;
		gap: 0.32rem;
		padding: 0.7rem 0.78rem;
		border-radius: 0.8rem;
		border: 1px solid rgba(148, 163, 184, 0.16);
		background: rgba(5, 10, 22, 0.55);
	}

	.modifier-help--quick {
		border-color: rgba(251, 191, 36, 0.26);
	}
	.modifier-help--limit {
		border-color: rgba(167, 139, 250, 0.26);
	}
	.modifier-help--takeover {
		border-color: rgba(251, 113, 133, 0.26);
	}

	.modifier-help header {
		display: flex;
		align-items: center;
		gap: 0.42rem;
		font-size: 0.8rem;
	}

	.modifier-help header span {
		display: grid;
		place-items: center;
		width: 1.75rem;
		height: 1.75rem;
		border-radius: 0.55rem;
		border: 1px solid rgba(148, 163, 184, 0.18);
		background: rgba(10, 18, 36, 0.6);
	}

	.modifier-help--quick header span {
		color: #fde68a;
	}
	.modifier-help--limit header span {
		color: #d8b4fe;
	}
	.modifier-help--takeover header span {
		color: #fda4af;
	}

	.modifier-help p {
		margin: 0;
		font-size: 0.68rem;
		line-height: 1.55;
		color: color-mix(in oklab, var(--foreground) 78%, var(--muted-foreground));
	}

	.modifier-note {
		font-family: var(--font-mono);
		font-size: 0.5rem;
		font-weight: 600;
		line-height: 1.45;
		letter-spacing: 0.02em;
		color: var(--muted-foreground);
	}

	.help-section--controls {
		background: rgba(5, 10, 22, 0.42);
	}

	.help-footer {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.75rem;
		flex: none;
		flex-wrap: wrap;
		padding: 0.7rem 1.15rem 0.85rem;
		border-top: 1px solid rgba(148, 163, 184, 0.12);
		background: rgba(3, 8, 18, 0.4);
	}

	.help-footer-note {
		display: inline-flex;
		align-items: center;
		gap: 0.35rem;
		font-family: var(--font-mono);
		font-size: 0.48rem;
		font-weight: 600;
		letter-spacing: 0.04em;
		text-transform: uppercase;
		color: var(--muted-foreground);
	}

	.help-footer-note :global(svg) {
		flex: none;
		color: #fda4af;
	}

	:global(.help-done) {
		height: 2.1rem;
		padding-inline: 0.9rem;
		border-radius: 0.6rem;
		background: linear-gradient(110deg, #67e8f9, #38bdf8 55%, #818cf8);
		color: #04131f;
		font-size: 0.72rem;
		font-weight: 800;
		box-shadow: 0 8px 20px -12px rgba(34, 211, 238, 0.8);
	}

	@media (max-width: 640px) {
		.help-head {
			padding: 0.85rem 0.85rem 0.7rem;
		}
		.help-tabs {
			padding: 0.45rem 0.85rem;
		}
		.help-body {
			padding: 0.7rem 0.85rem;
		}
		.help-footer {
			padding: 0.6rem 0.85rem 0.75rem;
		}
		.space-grid,
		.deck-grid {
			grid-template-columns: minmax(0, 1fr);
		}
		.help-footer-note {
			display: none;
		}
		:global(.help-done) {
			width: 100%;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.help-panel {
			animation: none;
		}
	}
</style>
