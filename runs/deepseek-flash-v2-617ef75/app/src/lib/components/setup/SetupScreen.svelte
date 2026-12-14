<script lang="ts">
	import {
		ArrowRight,
		CircleDot,
		CircleQuestionMark,
		Globe,
		Orbit,
		Radio,
		Rocket,
		Sparkles,
		Swords,
		Timer,
		Zap,
	} from "@lucide/svelte";
	import ShipGlyph from "$lib/components/board/ShipGlyph.svelte";
	import ShipToken from "$lib/components/board/ShipToken.svelte";
	import { Badge } from "$lib/components/ui/badge";
	import { Button } from "$lib/components/ui/button";
	import {
		Card,
		CardContent,
		CardDescription,
		CardFooter,
		CardHeader,
		CardTitle,
	} from "$lib/components/ui/card";
	import type { ShipIconId } from "$lib/engine/types";
	import { PLAYER_COLORS, SHIP_ICONS, playerColor, shipIconName } from "$lib/playerTheme";
	import type { StartGameConfig } from "$lib/stores/gameStore.svelte";

	interface PilotDraft {
		name: string;
		colorIndex: number;
		shipIcon: ShipIconId;
	}

	let {
		onStart,
		onOpenHelp,
	}: {
		onStart: (config: StartGameConfig) => void;
		onOpenHelp: () => void;
	} = $props();

	let count = $state<2 | 3 | 4>(3);
	let quickStart = $state(false);
	let turnLimit = $state(false);
	let hostileTakeover = $state(false);
	let pilots = $state<PilotDraft[]>(
		Array.from({ length: 4 }, (_, index) => ({
			name: `Player ${index + 1}`,
			colorIndex: index,
			shipIcon: SHIP_ICONS[index]?.id ?? "rocket",
		})),
	);

	const options: readonly {
		value: 2 | 3 | 4;
		title: string;
		desc: string;
	}[] = [
		{ value: 2, title: "Duel", desc: "Head-to-head" },
		{ value: 3, title: "Squad", desc: "Three-way race" },
		{ value: 4, title: "Fleet", desc: "Full chaos" },
	];

	const pilotSlots = $derived(Array.from({ length: count }, (_, index) => index));

	function selectColor(slot: number, colorIndex: number): void {
		const current = pilots[slot];
		if (!current || current.colorIndex === colorIndex) return;
		const otherIndex = pilots.findIndex(
			(pilot, index) => index < count && index !== slot && pilot.colorIndex === colorIndex,
		);
		if (otherIndex !== -1) {
			const other = pilots[otherIndex];
			if (other) other.colorIndex = current.colorIndex;
		}
		current.colorIndex = colorIndex;
	}

	function selectShipIcon(slot: number, shipIcon: ShipIconId): void {
		const current = pilots[slot];
		if (current) current.shipIcon = shipIcon;
	}

	function launch(): void {
		onStart({
			playerCount: count,
			players: pilotSlots.map((slot) => {
				const pilot = pilots[slot];
				return {
					name: pilot?.name.trim() || `Player ${slot + 1}`,
					colorIndex: pilot?.colorIndex ?? slot,
					shipIcon: pilot?.shipIcon ?? "rocket",
				};
			}),
			modifiers: { quickStart, turnLimit, hostileTakeover },
		});
	}
</script>

<section class="setup-screen" data-testid="setup-screen">
	<div class="setup-grid">
		<div class="hero">
			<div class="hero-orbit" aria-hidden="true">
				<span class="orbit-ring orbit-ring--one"></span>
				<span class="orbit-ring orbit-ring--two"></span>
				<span class="orbit-ring orbit-ring--three"></span>
				<span class="orbit-core"></span>
				<span class="orbit-dot orbit-dot--one"></span>
				<span class="orbit-dot orbit-dot--two"></span>
			</div>

			<Badge variant="outline" class="hero-badge">
				<Sparkles size={12} />
				ORBITAL PROPERTY CONQUEST
			</Badge>

			<h1 class="hero-title">
				<span>SPACE</span>
				<span class="hero-title-accent">MONOPOLY</span>
			</h1>

			<p class="hero-copy">
				Race 2–4 pilots clockwise around the 28-sector Sol relay. Claim planets, draw
				anomaly cards, ride wormholes, dodge the Event Horizon, and outlast the competition.
			</p>

			<div class="hero-facts">
				<div class="fact">
					<span class="fact-icon fact-icon--grant"><Globe size={16} /></span>
					<span><strong>+200 CR</strong> Mission Grant on Earth</span>
				</div>
				<div class="fact">
					<span class="fact-icon fact-icon--warp"><Orbit size={16} /></span>
					<span><strong>Wormholes</strong> jump 14 sectors forward</span>
				</div>
				<div class="fact">
					<span class="fact-icon fact-icon--danger"><CircleDot size={16} /></span>
					<span><strong>Black Hole</strong> traps — roll doubles or burn fuel</span>
				</div>
				<div class="fact">
					<span class="fact-icon fact-icon--card"><Zap size={16} /></span>
					<span><strong>28 sectors</strong> · planets, galaxies &amp; anomalies</span>
				</div>
			</div>

			<div class="hero-map" aria-hidden="true">
				<span class="map-label">RELAY MANIFEST</span>
				<div class="map-chips">
					<span class="map-chip map-chip--cyan"><Radio size={11} /> 16 PLANETS</span>
					<span class="map-chip map-chip--amber"><Sparkles size={11} /> 4 GALAXIES</span>
					<span class="map-chip map-chip--violet"><Orbit size={11} /> 2 WORMHOLES</span>
					<span class="map-chip map-chip--rose"><Zap size={11} /> 4 ANOMALIES</span>
				</div>
			</div>
		</div>

		<Card class="setup-card">
			<CardHeader class="setup-card-header">
				<div class="setup-topline">
					<div class="setup-overline">
						<span class="status-dot"></span>
						PRE-FLIGHT CHECKLIST
					</div>
					<Button
						type="button"
						variant="outline"
						size="sm"
						class="setup-help-btn"
						data-testid="open-help-setup"
						onclick={onOpenHelp}
					>
						<CircleQuestionMark size={13} />
						How to Play
					</Button>
				</div>
				<CardTitle class="setup-title">New Game Setup</CardTitle>
				<CardDescription class="setup-description">
					Name your pilots, pick ships and colors, and choose optional twists. Every pilot
					starts docked at Earth with 1,500 CR.
				</CardDescription>
			</CardHeader>

			<CardContent class="setup-content">
				<div class="field-label">
					<span>PILOT COUNT</span>
					<span class="field-hint">2–4 PILOTS</span>
				</div>
				<div class="count-grid" role="group" aria-label="Number of pilots">
					{#each options as option (option.value)}
						<button
							type="button"
							class="count-option"
							class:count-option--active={count === option.value}
							aria-pressed={count === option.value}
							data-testid={`player-count-${option.value}`}
							onclick={() => (count = option.value)}
						>
							<span class="count-number">{option.value}</span>
							<span class="count-title">{option.title}</span>
							<span class="count-desc">{option.desc}</span>
						</button>
					{/each}
				</div>

				<div class="manifest">
					<div class="field-label">
						<span>PILOT MANIFEST</span>
						<span class="field-hint">{count} SHIPS READY · TAP SWATCHES TO CUSTOMIZE</span>
					</div>
					<div class="manifest-list">
						{#each pilotSlots as slot (slot)}
							{@const pilot = pilots[slot]}
							{#if pilot}
								<div
									class="manifest-row"
									style:--pilot-color={playerColor(pilot.colorIndex).hex}
									data-testid={`setup-pilot-${slot}`}
								>
									<div class="manifest-main">
										<span class="manifest-token">
											<ShipToken
												playerId={slot}
												colorIndex={pilot.colorIndex}
												shipIcon={pilot.shipIcon}
											/>
										</span>
										<div class="manifest-info">
											<input
												class="pilot-name-input"
												type="text"
												maxlength="18"
												aria-label={`Pilot ${slot + 1} name`}
												data-testid={`pilot-name-${slot}`}
												bind:value={pilot.name}
											/>
											<span class="manifest-color" style:color={playerColor(pilot.colorIndex).hex}>
												{playerColor(pilot.colorIndex).name} · {shipIconName(pilot.shipIcon)}
											</span>
										</div>
										<span class="manifest-credits">1,500 CR</span>
									</div>
									<div class="manifest-customize">
										<div class="swatch-group" role="group" aria-label={`${pilot.name} color`}>
											{#each PLAYER_COLORS as color, colorIndex (color.name)}
												<button
													type="button"
													class="swatch"
													class:swatch--active={pilot.colorIndex === colorIndex}
													style:--swatch-color={color.hex}
													aria-label={`${color.name} for Pilot ${slot + 1}`}
													aria-pressed={pilot.colorIndex === colorIndex}
													data-testid={`pilot-${slot}-color-${colorIndex}`}
													onclick={() => selectColor(slot, colorIndex)}
												>
													<span></span>
												</button>
											{/each}
										</div>
										<div class="icon-group" role="group" aria-label={`${pilot.name} ship`}>
											{#each SHIP_ICONS as option (option.id)}
												<button
													type="button"
													class="icon-pick"
													class:icon-pick--active={pilot.shipIcon === option.id}
													aria-label={`${option.name} ship for Pilot ${slot + 1}`}
													aria-pressed={pilot.shipIcon === option.id}
													data-testid={`pilot-${slot}-icon-${option.id}`}
													onclick={() => selectShipIcon(slot, option.id)}
												>
													<ShipGlyph icon={option.id} size={12} strokeWidth={2.3} />
												</button>
											{/each}
										</div>
									</div>
								</div>
							{/if}
						{/each}
					</div>
				</div>

				<div class="modifiers">
					<div class="field-label">
						<span>FAST-PACE MODIFIERS</span>
						<span class="field-hint">OPTIONAL · ALL OFF BY DEFAULT</span>
					</div>
					<div class="modifier-grid" role="group" aria-label="Optional game modifiers">
						<button
							type="button"
							class="modifier-toggle"
							class:modifier-toggle--active={quickStart}
							aria-pressed={quickStart}
							data-testid="modifier-quick-start"
							onclick={() => (quickStart = !quickStart)}
						>
							<span class="modifier-top">
								<Sparkles size={15} />
								<span class="modifier-switch" class:modifier-switch--on={quickStart}></span>
							</span>
							<span class="modifier-title">Quick Start</span>
							<span class="modifier-desc">Deal 2 random unowned planets each</span>
						</button>
						<button
							type="button"
							class="modifier-toggle"
							class:modifier-toggle--active={turnLimit}
							aria-pressed={turnLimit}
							data-testid="modifier-turn-limit"
							onclick={() => (turnLimit = !turnLimit)}
						>
							<span class="modifier-top">
								<Timer size={15} />
								<span class="modifier-switch" class:modifier-switch--on={turnLimit}></span>
							</span>
							<span class="modifier-title">Turn Limit</span>
							<span class="modifier-desc">20 rounds · richest pilot wins</span>
						</button>
						<button
							type="button"
							class="modifier-toggle"
							class:modifier-toggle--active={hostileTakeover}
							aria-pressed={hostileTakeover}
							data-testid="modifier-hostile-takeover"
							onclick={() => (hostileTakeover = !hostileTakeover)}
						>
							<span class="modifier-top">
								<Swords size={15} />
								<span class="modifier-switch" class:modifier-switch--on={hostileTakeover}></span>
							</span>
							<span class="modifier-title">Hostile Takeover</span>
							<span class="modifier-desc">Seize un-upgraded planets at 2×</span>
						</button>
					</div>
				</div>
			</CardContent>

			<CardFooter class="setup-footer">
				<Button
					size="lg"
					class="launch-button"
					data-testid="start-game"
					onclick={launch}
				>
					<Rocket size={18} />
					Launch Mission
					<ArrowRight size={18} class="launch-arrow" />
				</Button>
				<p class="setup-note">
					Hotseat pass-and-play · Auto-save · Relay Escalation rent ramp active
				</p>
			</CardFooter>
		</Card>
	</div>
</section>

<style>
	.setup-screen {
		width: 100%;
		max-width: 72rem;
		margin-inline: auto;
		padding: clamp(0.5rem, 2vw, 1.5rem) 0 clamp(1rem, 3vw, 2rem);
		animation: rise-in 420ms cubic-bezier(0.22, 1, 0.36, 1) both;
	}

	.setup-grid {
		display: grid;
		grid-template-columns: minmax(0, 1.08fr) minmax(0, 0.92fr);
		gap: clamp(1.5rem, 4vw, 3.5rem);
		align-items: center;
	}

	.hero {
		position: relative;
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: 1.1rem;
		padding: clamp(0.5rem, 1.5vw, 1rem) 0;
		min-width: 0;
	}

	.hero-orbit {
		position: absolute;
		top: -2.4rem;
		right: -1.5rem;
		width: clamp(13rem, 26vw, 21rem);
		aspect-ratio: 1;
		pointer-events: none;
		opacity: 0.85;
	}

	.orbit-ring {
		position: absolute;
		inset: 0;
		border-radius: 999px;
		border: 1px solid rgba(148, 197, 255, 0.16);
	}

	.orbit-ring--one {
		inset: 12%;
		border-color: rgba(34, 211, 238, 0.28);
		border-style: dashed;
		animation: orbit-spin 38s linear infinite;
	}

	.orbit-ring--two {
		inset: 26%;
		border-color: rgba(167, 139, 250, 0.36);
		border-style: dotted;
		animation: orbit-spin 26s linear infinite reverse;
	}

	.orbit-ring--three {
		inset: 40%;
		border-color: rgba(251, 113, 133, 0.28);
		animation: pulse-ring 5s ease-in-out infinite;
	}

	.orbit-core {
		position: absolute;
		inset: 45%;
		border-radius: 999px;
		background: radial-gradient(
			circle at 35% 30%,
			rgba(255, 255, 255, 0.95),
			oklch(0.78 0.16 195) 34%,
			oklch(0.35 0.12 250) 78%,
			#050816 100%
		);
		box-shadow:
			0 0 34px rgba(34, 211, 238, 0.45),
			0 0 90px rgba(56, 89, 248, 0.25);
	}

	.orbit-dot {
		position: absolute;
		width: 0.5rem;
		height: 0.5rem;
		border-radius: 999px;
		background: #fbbf24;
		box-shadow: 0 0 10px rgba(251, 191, 36, 0.9);
	}

	.orbit-dot--one {
		top: 14%;
		left: 28%;
	}

	.orbit-dot--two {
		bottom: 20%;
		right: 12%;
		background: #fb7185;
		box-shadow: 0 0 10px rgba(251, 113, 133, 0.9);
	}

	:global(.hero-badge) {
		position: relative;
		gap: 0.4rem;
		border-color: rgba(34, 211, 238, 0.35);
		background: rgba(8, 18, 36, 0.65);
		color: var(--primary);
		font-family: var(--font-mono);
		font-size: 0.66rem;
		letter-spacing: 0.18em;
		padding: 0.32rem 0.65rem;
	}

	.hero-title {
		position: relative;
		display: flex;
		flex-direction: column;
		margin: 0;
		font-size: clamp(3rem, 6.8vw, 5.7rem);
		font-weight: 900;
		line-height: 0.86;
		letter-spacing: -0.065em;
		color: var(--foreground);
		text-wrap: balance;
	}

	.hero-title-accent {
		background: linear-gradient(
			100deg,
			oklch(0.94 0.04 195) 0%,
			oklch(0.82 0.15 195) 36%,
			oklch(0.7 0.18 270) 72%,
			oklch(0.72 0.17 330) 100%
		);
		-webkit-background-clip: text;
		background-clip: text;
		color: transparent;
		filter: drop-shadow(0 0 26px rgba(56, 189, 248, 0.25));
	}

	.hero-copy {
		position: relative;
		max-width: 34rem;
		margin: 0;
		color: var(--muted-foreground);
		font-size: clamp(0.92rem, 1.35vw, 1.04rem);
		line-height: 1.65;
	}

	.hero-facts {
		position: relative;
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 0.55rem 1rem;
		width: 100%;
		max-width: 36rem;
	}

	.fact {
		display: flex;
		align-items: center;
		gap: 0.6rem;
		font-size: 0.78rem;
		line-height: 1.35;
		color: color-mix(in oklab, var(--foreground) 82%, var(--muted-foreground));
	}

	.fact strong {
		color: var(--foreground);
		font-weight: 700;
	}

	.fact-icon {
		display: grid;
		place-items: center;
		flex: none;
		width: 2rem;
		height: 2rem;
		border-radius: 0.55rem;
		border: 1px solid var(--border);
		background: rgba(11, 20, 40, 0.72);
	}

	.fact-icon--grant {
		color: #34d399;
		border-color: rgba(52, 211, 153, 0.15);
	}
	.fact-icon--warp {
		color: #c084fc;
		border-color: rgba(192, 132, 252, 0.15);
	}
	.fact-icon--danger {
		color: #fb7185;
		border-color: rgba(251, 113, 133, 0.15);
	}
	.fact-icon--card {
		color: #fbbf24;
		border-color: rgba(251, 191, 36, 0.15);
	}

	.hero-map {
		position: relative;
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
		padding-top: 0.4rem;
	}

	.map-label,
	.field-label {
		font-family: var(--font-mono);
		font-size: 0.62rem;
		font-weight: 700;
		letter-spacing: 0.16em;
		color: var(--muted-foreground);
	}

	.map-chips {
		display: flex;
		flex-wrap: wrap;
		gap: 0.4rem;
	}

	.map-chip {
		display: inline-flex;
		align-items: center;
		gap: 0.3rem;
		padding: 0.26rem 0.5rem;
		border-radius: 0.45rem;
		border: 1px solid rgba(255, 255, 255, 0.08);
		background: rgba(9, 16, 32, 0.6);
		font-family: var(--font-mono);
		font-size: 0.58rem;
		letter-spacing: 0.08em;
		color: var(--muted-foreground);
	}

	.map-chip--cyan {
		color: #67e8f9;
	}
	.map-chip--amber {
		color: #fde68a;
	}
	.map-chip--violet {
		color: #d8b4fe;
	}
	.map-chip--rose {
		color: #fda4af;
	}

	:global(.setup-card) {
		position: relative;
		overflow: hidden;
		border-color: rgba(94, 234, 212, 0.18);
		background:
			linear-gradient(160deg, rgba(28, 43, 74, 0.82), rgba(9, 15, 30, 0.92) 62%),
			radial-gradient(circle at 85% 0%, rgba(34, 211, 238, 0.14), transparent 55%);
		box-shadow:
			0 26px 70px -28px rgba(0, 0, 0, 0.85),
			0 0 0 1px rgba(255, 255, 255, 0.03),
			inset 0 1px 0 rgba(255, 255, 255, 0.08);
		backdrop-filter: blur(14px);
	}

	:global(.setup-card)::before {
		content: "";
		position: absolute;
		inset: 0 0 auto 0;
		height: 2px;
		background: linear-gradient(
			90deg,
			transparent,
			rgba(34, 211, 238, 0.85),
			rgba(167, 139, 250, 0.85),
			transparent
		);
	}

	:global(.setup-card-header) {
		gap: 0.45rem;
		padding: clamp(1.1rem, 2.4vw, 1.75rem) clamp(1.1rem, 2.4vw, 1.75rem) 0.9rem;
	}

	.setup-topline {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.75rem;
	}

	.setup-overline {
		display: flex;
		align-items: center;
		gap: 0.45rem;
		font-family: var(--font-mono);
		font-size: 0.62rem;
		font-weight: 700;
		letter-spacing: 0.16em;
		color: var(--primary);
	}

	:global(.setup-help-btn) {
		height: 1.75rem;
		padding-inline: 0.55rem;
		gap: 0.3rem;
		border-color: rgba(148, 163, 184, 0.24);
		background: rgba(8, 15, 30, 0.6);
		font-family: var(--font-mono);
		font-size: 0.52rem;
		font-weight: 800;
		letter-spacing: 0.08em;
		text-transform: uppercase;
		color: var(--muted-foreground);
	}

	:global(.setup-help-btn):hover {
		border-color: rgba(34, 211, 238, 0.5);
		background: rgba(34, 211, 238, 0.12);
		color: var(--foreground);
	}

	.status-dot {
		width: 0.42rem;
		height: 0.42rem;
		border-radius: 999px;
		background: var(--primary);
		box-shadow: 0 0 8px var(--primary);
	}

	:global(.setup-title) {
		font-size: clamp(1.35rem, 2.2vw, 1.7rem);
		font-weight: 800;
		letter-spacing: -0.03em;
	}

	:global(.setup-description) {
		font-size: 0.8rem;
		line-height: 1.55;
	}

	:global(.setup-content) {
		display: flex;
		flex-direction: column;
		gap: 1.1rem;
		padding: 0 clamp(1.1rem, 2.4vw, 1.75rem);
	}

	.field-label {
		display: flex;
		justify-content: space-between;
		align-items: baseline;
		margin-bottom: 0.45rem;
	}

	.field-hint {
		color: color-mix(in oklab, var(--muted-foreground) 70%, transparent);
		font-size: 0.55rem;
	}

	.count-grid {
		display: grid;
		grid-template-columns: repeat(3, minmax(0, 1fr));
		gap: 0.55rem;
	}

	.count-option {
		position: relative;
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: 0.05rem;
		padding: 0.68rem 0.72rem;
		border-radius: 0.75rem;
		border: 1px solid var(--border);
		background: rgba(8, 15, 30, 0.55);
		color: var(--muted-foreground);
		text-align: left;
		cursor: pointer;
		transition:
			border-color 180ms ease,
			background 180ms ease,
			transform 180ms ease,
			box-shadow 180ms ease;
	}

	.count-option:hover {
		border-color: color-mix(in oklab, var(--primary) 45%, var(--border));
		color: var(--foreground);
		transform: translateY(-2px);
	}

	.count-option:focus-visible {
		outline: 2px solid var(--ring);
		outline-offset: 2px;
	}

	.count-option--active {
		border-color: color-mix(in oklab, var(--primary) 75%, var(--border));
		background:
			linear-gradient(150deg, rgba(34, 211, 238, 0.16), rgba(10, 20, 40, 0.75) 68%);
		color: var(--foreground);
		box-shadow:
			0 0 0 1px color-mix(in oklab, var(--primary) 35%, transparent),
			0 8px 24px -12px rgba(34, 211, 238, 0.55);
		transform: translateY(-2px);
	}

	.count-number {
		font-family: var(--font-mono);
		font-size: 1.55rem;
		font-weight: 800;
		line-height: 1;
		letter-spacing: -0.05em;
		color: var(--primary);
	}

	.count-title {
		font-size: 0.8rem;
		font-weight: 700;
		color: inherit;
	}

	.count-desc {
		font-size: 0.62rem;
		color: var(--muted-foreground);
		line-height: 1.25;
	}

	.manifest {
		min-width: 0;
	}

	.manifest-list {
		display: flex;
		flex-direction: column;
		gap: 0.35rem;
	}

	.manifest-row {
		display: flex;
		flex-direction: column;
		gap: 0.38rem;
		padding: 0.42rem 0.55rem 0.45rem;
		border-radius: 0.7rem;
		border: 1px solid color-mix(in oklab, var(--pilot-color) 22%, rgba(255, 255, 255, 0.06));
		background:
			linear-gradient(
				100deg,
				color-mix(in oklab, var(--pilot-color) 7%, rgba(6, 12, 25, 0.55)),
				rgba(6, 12, 25, 0.55) 55%
			);
		transition:
			border-color 180ms ease,
			background 180ms ease;
	}

	.manifest-main {
		display: flex;
		align-items: center;
		gap: 0.55rem;
		min-width: 0;
	}

	.manifest-token {
		display: block;
		flex: none;
		width: 1.65rem;
		height: 1.65rem;
		font-size: 0.72rem;
	}

	.manifest-info {
		display: flex;
		flex-direction: column;
		gap: 0.08rem;
		min-width: 0;
		flex: 1;
		line-height: 1.2;
	}

	.pilot-name-input {
		width: 100%;
		max-width: 13rem;
		padding: 0.08rem 0.28rem;
		margin-left: -0.28rem;
		border: 1px solid transparent;
		border-radius: 0.35rem;
		background: transparent;
		font-family: var(--font-sans);
		font-size: 0.8rem;
		font-weight: 700;
		color: var(--foreground);
		outline: none;
		transition:
			border-color 150ms ease,
			background 150ms ease;
	}

	.pilot-name-input:hover {
		border-color: rgba(148, 163, 184, 0.22);
		background: rgba(8, 15, 30, 0.42);
	}

	.pilot-name-input:focus {
		border-color: color-mix(in oklab, var(--pilot-color) 60%, transparent);
		background: rgba(8, 15, 30, 0.72);
		box-shadow: 0 0 0 2px color-mix(in oklab, var(--pilot-color) 18%, transparent);
	}

	.manifest-color {
		font-family: var(--font-mono);
		font-size: 0.5rem;
		letter-spacing: 0.07em;
		color: var(--muted-foreground);
		text-transform: uppercase;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.manifest-credits {
		flex: none;
		font-family: var(--font-mono);
		font-size: 0.66rem;
		font-weight: 700;
		color: #6ee7b7;
	}

	.manifest-customize {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.5rem;
		padding-left: 2.2rem;
	}

	.swatch-group,
	.icon-group {
		display: flex;
		align-items: center;
		gap: 0.28rem;
	}

	.swatch {
		display: grid;
		place-items: center;
		width: 1.15rem;
		height: 1.15rem;
		padding: 0;
		border: 1px solid transparent;
		border-radius: 999px;
		background: transparent;
		cursor: pointer;
		transition:
			transform 150ms ease,
			border-color 150ms ease;
	}

	.swatch > span {
		width: 0.68rem;
		height: 0.68rem;
		border-radius: 999px;
		background: var(--swatch-color);
		box-shadow: 0 0 8px color-mix(in oklab, var(--swatch-color) 55%, transparent);
	}

	.swatch:hover {
		transform: scale(1.12);
	}

	.swatch--active {
		border-color: color-mix(in oklab, var(--swatch-color) 65%, white);
		background: color-mix(in oklab, var(--swatch-color) 12%, transparent);
	}

	.swatch:focus-visible,
	.icon-pick:focus-visible {
		outline: 2px solid var(--ring);
		outline-offset: 1px;
	}

	.icon-pick {
		display: grid;
		place-items: center;
		width: 1.3rem;
		height: 1.3rem;
		padding: 0;
		border: 1px solid rgba(148, 163, 184, 0.18);
		border-radius: 0.4rem;
		background: rgba(8, 15, 30, 0.5);
		color: var(--muted-foreground);
		cursor: pointer;
		transition:
			border-color 150ms ease,
			background 150ms ease,
			color 150ms ease,
			transform 150ms ease;
	}

	.icon-pick:hover {
		color: var(--foreground);
		transform: translateY(-1px);
	}

	.icon-pick--active {
		border-color: color-mix(in oklab, var(--pilot-color) 62%, transparent);
		background: color-mix(in oklab, var(--pilot-color) 16%, rgba(8, 15, 30, 0.6));
		color: color-mix(in oklab, var(--pilot-color) 70%, white);
	}

	.modifiers {
		min-width: 0;
	}

	.modifier-grid {
		display: grid;
		grid-template-columns: repeat(3, minmax(0, 1fr));
		gap: 0.5rem;
	}

	.modifier-toggle {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: 0.16rem;
		padding: 0.52rem 0.58rem;
		border-radius: 0.62rem;
		border: 1px solid rgba(148, 163, 184, 0.18);
		background: rgba(8, 15, 30, 0.5);
		color: var(--muted-foreground);
		text-align: left;
		cursor: pointer;
		transition:
			border-color 180ms ease,
			background 180ms ease,
			transform 180ms ease,
			box-shadow 180ms ease;
	}

	.modifier-toggle:hover {
		border-color: rgba(251, 191, 36, 0.4);
		color: var(--foreground);
		transform: translateY(-1px);
	}

	.modifier-toggle:focus-visible {
		outline: 2px solid var(--ring);
		outline-offset: 2px;
	}

	.modifier-toggle--active {
		border-color: rgba(251, 191, 36, 0.58);
		background:
			linear-gradient(150deg, rgba(251, 191, 36, 0.15), rgba(12, 18, 34, 0.78) 72%);
		color: var(--foreground);
		box-shadow: 0 8px 22px -14px rgba(251, 191, 36, 0.55);
	}

	.modifier-top {
		display: flex;
		align-items: center;
		justify-content: space-between;
		width: 100%;
		color: var(--muted-foreground);
	}

	.modifier-toggle--active .modifier-top {
		color: #fde68a;
	}

	.modifier-switch {
		position: relative;
		width: 1.35rem;
		height: 0.72rem;
		border-radius: 999px;
		border: 1px solid rgba(148, 163, 184, 0.28);
		background: rgba(3, 8, 18, 0.7);
		transition:
			background 180ms ease,
			border-color 180ms ease;
	}

	.modifier-switch::after {
		content: "";
		position: absolute;
		top: 50%;
		left: 0.12rem;
		width: 0.42rem;
		height: 0.42rem;
		border-radius: 999px;
		background: var(--muted-foreground);
		transform: translateY(-50%);
		transition:
			transform 180ms cubic-bezier(0.22, 1, 0.36, 1),
			background 180ms ease;
	}

	.modifier-switch--on {
		border-color: rgba(251, 191, 36, 0.65);
		background: rgba(251, 191, 36, 0.28);
	}

	.modifier-switch--on::after {
		background: #fde68a;
		transform: translate(0.6rem, -50%);
	}

	.modifier-title {
		font-size: 0.7rem;
		font-weight: 800;
		color: inherit;
		line-height: 1.15;
	}

	.modifier-desc {
		font-size: 0.54rem;
		line-height: 1.3;
		color: var(--muted-foreground);
	}

	:global(.setup-footer) {
		flex-direction: column;
		align-items: stretch;
		gap: 0.55rem;
		padding: 0.95rem clamp(1.1rem, 2.4vw, 1.75rem) clamp(1.1rem, 2.4vw, 1.75rem);
	}

	:global(.launch-button) {
		width: 100%;
		height: 2.8rem;
		border-radius: 0.8rem;
		background: linear-gradient(110deg, oklch(0.82 0.14 195), oklch(0.72 0.17 255));
		color: #04131f;
		font-weight: 800;
		font-size: 0.9rem;
		letter-spacing: 0.01em;
		box-shadow:
			0 10px 26px -12px rgba(34, 211, 238, 0.7),
			inset 0 1px 0 rgba(255, 255, 255, 0.45);
	}

	:global(.launch-button):hover {
		background: linear-gradient(110deg, oklch(0.86 0.14 195), oklch(0.76 0.17 255));
	}

	:global(.launch-arrow) {
		margin-left: auto;
		transition: transform 180ms ease;
	}

	:global(.launch-button):hover :global(.launch-arrow) {
		transform: translateX(3px);
	}

	.setup-note {
		margin: 0;
		text-align: center;
		font-family: var(--font-mono);
		font-size: 0.56rem;
		letter-spacing: 0.08em;
		color: var(--muted-foreground);
		text-transform: uppercase;
	}

	@media (max-width: 960px) {
		.setup-grid {
			grid-template-columns: minmax(0, 1fr);
			gap: 1.75rem;
		}
		.hero {
			gap: 0.85rem;
		}
		.hero-orbit {
			width: 14rem;
			top: -1rem;
			right: 0;
			opacity: 0.55;
		}
		.hero-title {
			font-size: clamp(3rem, 11vw, 4.8rem);
		}
		.hero-facts {
			grid-template-columns: repeat(2, minmax(0, 1fr));
		}
	}

	@media (max-width: 560px) {
		.hero-facts {
			grid-template-columns: minmax(0, 1fr);
		}
		.hero-title {
			font-size: clamp(2.8rem, 15vw, 4rem);
		}
		.manifest-row {
			padding: 0.35rem 0.5rem;
		}
		.manifest-customize {
			padding-left: 0;
		}
	}

	@media (max-width: 420px) {
		.modifier-grid {
			grid-template-columns: minmax(0, 1fr);
		}
	}
</style>
