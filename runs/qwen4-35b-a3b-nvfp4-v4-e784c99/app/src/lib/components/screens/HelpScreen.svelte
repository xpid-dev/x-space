<script lang="ts">
	import { gameStore } from '$lib/stores/game.svelte';
	import { Button } from '../ui/button';

	type Section = {
		id:
			| 'objective'
			| 'turn'
			| 'aiPilots'
			| 'spaces'
			| 'economy'
			| 'market'
			| 'cards'
			| 'modifiers'
			| 'controls';
		title: string;
		lines: readonly string[];
	};

	const SECTIONS: readonly Section[] = [
		{
			id: 'objective',
			title: 'MISSION OBJECTIVE',
			lines: [
				'Be the last commander standing. When a rival can’t pay, they enter liquidation — mortgage or sell, or declare bankruptcy and surrender their fleet to the creditor.',
				'Turn Limit active: after round 20 the match ends and the highest NET WORTH wins — credits plus every unmortgaged sector and structure at sell value. Ties break by seat order.',
			],
			},
		{
			id: 'turn',
			title: 'TURN STRUCTURE',
			lines: [
				'On your turn: ROLL DICE — your ship flies tile-by-tile across the ring — then resolve the landing space, then END TURN manually.',
				'Hotseat: after ROLL or END TURN a handoff banner announces the next commander. Pass the device before rolling.',
				'Every commander starts with 1500 CR. Passing or landing on Earth (sector 00) pays a +200 CR dock grant.',
			],
		},
		{
			id: 'aiPilots',
			title: 'AI PILOTS',
			lines: [
				'Any seat can be flown by an AI pilot instead of a human — set HUMAN or AI PILOT per seat at mission briefing. Mix freely: human vs AI, or an all-AI spectator match.',
				'Two deterministic strategy profiles: CONSERVATIVE keeps deep cash reserves and pair discipline; AGGRESSIVE expands fast and buys rival sectors when liquid.',
				'AI pilots play by the same rules — they roll, buy, bid in orbital auctions, upgrade, escape the Black Hole, and settle debt. Their decisions appear in the dialogs marked AI PILOT · DECIDING and commit on their own.',
				'AI SPEED on the command deck toggles Normal vs Fast turn pacing and persists across sessions. With reduced motion enabled, AI turns step instantly.',
			],
		},
		{
			id: 'spaces',
			title: 'SPECIAL SPACES',
			lines: [
				'EARTH 00 — dock grant +200 CR when you land or pass.',
				'WORMHOLE α 07 → 21 — instant warp +14 sectors clockwise. Wormhole β 21 → 07 wraps back; the β jump crosses Earth and pays the grant. Portals never re-trigger.',
				'BLACK HOLE 14 — landing here captures your ship. Escape by: rolling doubles, burning 50 CR fuel (auto-burns on your 3rd consecutive turn trapped), or firing a kept Escape Thrusters card for free.',
				'GALAXY / WARP GATE 03・10・17・24 — rent 25 / 50 / 100 / 200 CR scaled to how many unmortgaged gates the owner holds.',
				'ANOMALY / TRANSMISSION 04・11・18・25 — draw one card from the matching deck. Its effect resolves immediately.',
			],
		},
		{
			id: 'economy',
			title: 'SECTORS, RENT & UPGRADES',
			lines: [
				'Land unclaimed → BUY or PASS. Land on a rival’s sector → rent is owed instantly.',
				'Own the full color pair → base rent doubles (System Bonus). On your own sector you may build: OUTPOST at 25% of sector price (max 3), STARBASE at 50% (needs the pair + 3 outposts).',
				'Rent ladder: base → pair ×2 → 1/2/3 outposts ×3/×4/×6 → starbase ×8. Selling structures refunds 50% of build cost.',
				'Stellar Activity: from round 20, all rent scales +1× every 20 rounds (round 20 ×2, round 40 ×3, …). Late-round pressure keeps standard matches converging on elimination — purchase and build prices never scale.',
				'Mortgage = 50% of sector price. Mortgaged sectors earn nothing and must be cleared before starbases.',
				'Can’t cover rent or a fuel debt? Liquidation opens: mortgage, sell, or declare bankruptcy.',
			],
		},
		{
			id: 'market',
			title: 'ORBITAL AUCTIONS & DIRECT TRADING',
			lines: [
				'Passing on an unclaimed Planet or Galaxy — or being unable to afford the list price — opens an ORBITAL AUCTION. Every solvent commander bids clockwise from the landing seat.',
				'Bids open at 10% of list price and must rise by the minimum increment. Hard cap: your credits or the list price, whichever is lower. The last remaining seat can CLAIM at the standing bid (or the opening bid if nobody raised) — or DROP OUT and leave the sector unclaimed.',
				'AI pilots bid deterministically — they weigh list price, cash reserves, and pair/galaxy synergies. CONSERVATIVE profiles keep deeper reserves; AGGRESSIVE profiles push toward list value. They never exceed the credit cap, and they never initiate trades themselves.',
				'The TRADE control opens during turn management: offer credits, un-upgraded Planets/Galaxies, and kept Escape Thrusters to any other solvent commander. Upgraded or mortgaged sectors cannot change hands.',
				'Human recipients review, accept, or decline parked proposals explicitly. An AI Pilot recipient evaluates every proposal deterministically — fair or strategically useful trades are accepted, lopsided ones are declined.',
			],
		},
		{
			id: 'cards',
			title: 'INTERSTELLAR CARDS',
			lines: [
				'Two shuffled decks — COSMIC ANOMALY and SUBSPACE TRANSMISSION — 14 cards each. No card repeats until its deck is exhausted, then the discard reshuffles.',
				'Anomaly cards are volatile: gravity surges to the Black Hole, hyper-jumps to the Moon, solar flares tax every outpost, rogue comets haul you around the ring.',
				'Transmission cards reward patience: mining dividends, repair stipends, and ESCAPE THRUSTERS — keep it to fire free from the Black Hole.',
				'Card movement never triggers landing purchases or rent — but landing in the Black Hole still captures you.',
			],
		},
		{
			id: 'modifiers',
			title: 'FAST-PACE MODIFIERS',
			lines: [
				'All optional and OFF by default — set at mission launch.',
				'QUICK START — each commander is dealt 2 random unowned sectors at launch.',
				'TURN LIMIT — the match ends after round 20; highest net worth wins.',
				'HOSTILE TAKEOVER — land on a rival’s un-upgraded, unmortgaged sector and buy it from them for 2× base price instead of paying rent. Only offered when you can afford it; decline and normal rent applies.',
			],
		},
		{
			id: 'controls',
			title: 'CONTROLS',
			lines: [
				'ROLL DICE launches the flight; END TURN passes command. Escape commits a dialog’s default action.',
				'Dialogs: BUY・PASS on landing, BUILD・DONE to upgrade, TAKE OVER・DECLINE on a rival sector, ACKNOWLEDGE on cards, BID・DROP OUT・CLAIM in an orbital auction, PROPOSE・ACCEPT・DECLINE on trades.',
				'Tap any board tile to open its SECTOR TACTICAL DOSSIER — full rent ladder, upgrade + mortgage values, owner livery. Tap the tile again or press Escape to close it.',
				'SOUND toggles the synthesized SFX palette; the preference persists across sessions.',
				'AI SPEED sets AI turn pacing — Normal or Fast — and persists like every other preference.',
				'HELP reopens this manual from the board. NEW GAME wipes the save and returns to mission briefing.',
			],
		},
	];
</script>

<main class="help-screen">
	<div class="help-atmo" aria-hidden="true"></div>

	<div class="help-panel">
		<header class="help-header">
			<div>
				<p class="help-kicker">ORBITAL FLIGHT DECK · <span class="kw">REFERENCE</span></p>
				<h1 class="help-title">FLIGHT MANUAL</h1>
			</div>
			<Button class="back-btn" variant="outline" onclick={() => gameStore.closeHelp()}>
				BACK TO {gameStore.helpFrom === 'board' ? 'BOARD' : gameStore.helpFrom === 'resume' ? 'RESUME' : 'BRIEFING'}
			</Button>
		</header>

		<div class="manual-body">
			{#each SECTIONS as section (section.id)}
				<section class="manual-section">
					<h2 class="section-title">
						<span class="section-icon" aria-hidden="true">
							{#if section.id === 'objective'}
								<svg viewBox="0 0 16 16" width="14" height="14"><path d="M2 12 L4 5 L8 9 L12 5 L14 12 Z M2 13.5 H14" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round" /></svg>
							{:else if section.id === 'turn'}
								<svg viewBox="0 0 16 16" width="14" height="14"><rect x="2.5" y="2.5" width="11" height="11" rx="2.5" fill="none" stroke="currentColor" stroke-width="1.4" /><circle cx="5.6" cy="5.6" r="1.1" fill="currentColor" /><circle cx="10.4" cy="10.4" r="1.1" fill="currentColor" /><circle cx="8" cy="8" r="1.1" fill="currentColor" /></svg>
							{:else if section.id === 'aiPilots'}
								<svg viewBox="0 0 16 16" width="14" height="14"><rect x="4" y="4.6" width="8" height="7.4" rx="1.6" fill="none" stroke="currentColor" stroke-width="1.3" /><circle cx="6.6" cy="7.6" r="0.9" fill="currentColor" /><circle cx="9.4" cy="7.6" r="0.9" fill="currentColor" /><path d="M6.4 10.2 H9.6" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" /><path d="M8 2 V4.6 M2 8.3 H4 M12 8.3 H14" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" /></svg>
							{:else if section.id === 'spaces'}
								<svg viewBox="0 0 16 16" width="14" height="14"><circle cx="8" cy="8" r="5.5" fill="none" stroke="currentColor" stroke-width="1.4" /><ellipse cx="8" cy="8" rx="2" ry="5.5" fill="none" stroke="currentColor" stroke-width="1" /><path d="M2.5 8 H13.5" stroke="currentColor" stroke-width="1" /></svg>
							{:else if section.id === 'economy'}
								<svg viewBox="0 0 16 16" width="14" height="14"><circle cx="8" cy="8" r="5.5" fill="none" stroke="currentColor" stroke-width="1.4" /><path d="M8 4.5 V11.5 M6 6.2 H9.4 A1.6 1.6 0 0 1 9.4 9.4 H6.6" fill="none" stroke="currentColor" stroke-width="1.2" /></svg>
							{:else if section.id === 'market'}
			<svg viewBox="0 0 16 16" width="14" height="14"><path d="M3.2 3.4 L7.4 7.6" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" /><path d="M5.6 2 L9.8 6.2" stroke="currentColor" stroke-width="1.1" stroke-linecap="round" /><path d="M2 13.6 H9" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" /><path d="M8.6 9.4 L12.4 13.2" stroke="currentColor" stroke-width="1.1" stroke-linecap="round" /></svg>
		{:else if section.id === 'cards'}
								<svg viewBox="0 0 16 16" width="14" height="14"><rect x="2" y="4" width="8" height="10" rx="1.4" fill="none" stroke="currentColor" stroke-width="1.3" /><rect x="6" y="2" width="8" height="10" rx="1.4" fill="none" stroke="currentColor" stroke-width="1.3" /></svg>
							{:else if section.id === 'modifiers'}
								<svg viewBox="0 0 16 16" width="14" height="14"><path d="M2 12 A6 6 0 0 1 14 12" fill="none" stroke="currentColor" stroke-width="1.4" /><path d="M8 12 L11 7.5" stroke="currentColor" stroke-width="1.4" /><circle cx="8" cy="12" r="1.2" fill="currentColor" /></svg>
							{:else}
								<svg viewBox="0 0 16 16" width="14" height="14"><rect x="1.5" y="5" width="13" height="7" rx="3" fill="none" stroke="currentColor" stroke-width="1.4" /><path d="M5 7.4 V10 M3.6 8.7 H6.4 M10 8.2 H10.01 M12.4 9.6 H12.41" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" /></svg>
							{/if}
						</span>
						{section.title}
					</h2>
					<ul class="section-lines">
						{#each section.lines as line (line)}
							<li>{line}</li>
						{/each}
					</ul>
				</section>
			{/each}
		</div>

		<div class="help-foot">
			<Button class="back-btn" variant="outline" onclick={() => gameStore.closeHelp()}>
				CLOSE MANUAL
			</Button>
		</div>
	</div>
</main>

<style>
	.help-screen {
		position: relative;
		height: 100dvh;
		width: 100%;
		display: flex;
		align-items: center;
		justify-content: center;
		padding: 16px;
		overflow: hidden;
	}

	.help-atmo {
		position: fixed;
		inset: 0;
		pointer-events: none;
		background:
			radial-gradient(90% 70% at 50% -10%, rgba(75, 225, 255, 0.06), transparent 60%),
			linear-gradient(rgba(27, 37, 55, 0.35) 1px, transparent 1px),
			linear-gradient(90deg, rgba(27, 37, 55, 0.35) 1px, transparent 1px);
		background-size:
			100% 100%,
			44px 44px,
			44px 44px;
	}

	.help-panel {
		position: relative;
		z-index: 1;
		width: min(760px, 100%);
		max-height: calc(100dvh - 32px);
		display: flex;
		flex-direction: column;
		border-radius: 14px;
		background:
			linear-gradient(165deg, rgba(233, 238, 251, 0.05), transparent 30%),
			var(--card);
		border: 1px solid var(--border-strong);
		box-shadow:
			inset 0 1px 0 rgba(233, 238, 251, 0.08),
			0 24px 60px rgba(0, 0, 0, 0.6);
	}

	.help-header {
		display: flex;
		align-items: flex-start;
		justify-content: space-between;
		gap: 12px;
		padding: 20px 22px 12px;
		border-bottom: 1px solid var(--border);
	}

	.help-kicker {
		font-family: var(--font-mono);
		font-size: 10px;
		letter-spacing: 0.22em;
		color: var(--signal-ion);
		margin-bottom: 4px;
	}

	.kw {
		white-space: nowrap;
	}

	.help-title {
		font-family: var(--font-display);
		font-weight: 700;
		font-size: clamp(22px, 4vw, 30px);
		letter-spacing: 0.12em;
		color: var(--foreground);
		text-shadow: 0 0 20px rgba(75, 225, 255, 0.25);
	}

	:global(.back-btn) {
		min-height: 44px;
		font-family: var(--font-display);
		font-weight: 600;
		letter-spacing: 0.12em;
		font-size: 11px;
		color: var(--signal-ion);
		border-color: var(--signal-ion);
	}

	.manual-body {
		overflow-y: auto;
		padding: 16px 22px;
		display: flex;
		flex-direction: column;
		gap: 18px;
	}

	.manual-section {
		display: flex;
		flex-direction: column;
		gap: 8px;
	}

	.section-title {
		display: flex;
		align-items: center;
		gap: 8px;
		font-family: var(--font-display);
		font-weight: 600;
		font-size: 13px;
		letter-spacing: 0.2em;
		color: var(--signal-ion);
	}

	.section-icon {
		display: inline-flex;
		color: var(--signal-ion);
		filter: drop-shadow(0 0 4px rgba(75, 225, 255, 0.5));
	}

	.section-lines {
		list-style: none;
		display: flex;
		flex-direction: column;
		gap: 6px;
		padding-left: 22px;
	}

	.section-lines li {
		position: relative;
		font-size: 12.5px;
		line-height: 1.55;
		color: var(--muted-foreground);
	}

	.section-lines li::before {
		content: '▸';
		position: absolute;
		left: -14px;
		color: var(--signal-ion);
		font-size: 10px;
		top: 3px;
	}

	.help-foot {
		padding: 12px 22px 16px;
		border-top: 1px solid var(--border);
		display: flex;
		justify-content: center;
	}

	/* Scoped ancestor + global class (component class attrs must stay :global). */
	.help-foot :global(.back-btn) {
		min-width: 220px;
	}

	@media (max-width: 640px) {
		.help-header {
			flex-direction: column;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		* {
			transition: none;
			animation: none;
		}
	}
</style>
