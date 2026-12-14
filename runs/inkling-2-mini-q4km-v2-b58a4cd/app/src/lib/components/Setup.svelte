<script lang="ts">
	import { Badge } from '$lib/components/ui/badge';
	import { Button } from '$lib/components/ui/button';
	import { Switch } from '$lib/components/ui/switch';
	import {
		CirclePlay,
		Eclipse,
		Gauge,
		Globe,
		Ghost,
		HelpCircle,
		MoonStar,
		Orbit,
		Rocket,
		Satellite,
		SatelliteDish,
		Sparkles,
		Swords,
		Timer,
		TrendingUp,
		Users,
	} from '@lucide/svelte';
	import type { PlayerCount } from '$lib/engine/types';
	import type { SetupOptions } from '$lib/stores/game-store.svelte';

	interface Props {
		onLaunch: (count: PlayerCount, options: SetupOptions) => void;
		onHelp: () => void;
	}

	let { onLaunch, onHelp }: Props = $props();

	const players: Array<{ count: PlayerCount; label: string; caption: string }> = [
		{ count: 2, label: '2 Ships', caption: 'A tight duel' },
		{ count: 3, label: '3 Ships', caption: 'Three-ship relay' },
		{ count: 4, label: '4 Ships', caption: 'Full fleet' },
	];

	const SHIP_COLORS = ['#38bdf8', '#fbbf24', '#f472b6', '#a3e635', '#a78bfa', '#fb923c', '#34d399', '#fb7185'];

	const SHIP_ICONS: Array<{ id: string; label: string; Icon: typeof Rocket }> = [
		{ id: 'rocket', label: 'Rocket', Icon: Rocket },
		{ id: 'satellite', label: 'Satellite', Icon: Satellite },
		{ id: 'satellite-dish', label: 'Array', Icon: SatelliteDish },
		{ id: 'orbit', label: 'Orbital', Icon: Orbit },
		{ id: 'ghost', label: 'Phantom', Icon: Ghost },
		{ id: 'moon-star', label: 'Lunar', Icon: MoonStar },
		{ id: 'globe', label: 'Mainframe', Icon: Globe },
	];

	let selected = $state<PlayerCount>(2);
	const names = $state<string[]>(['Player 1', 'Player 2', 'Player 3', 'Player 4']);
	const colors = $state<string[]>(['#38bdf8', '#fbbf24', '#f472b6', '#a3e635']);
	const icons = $state<string[]>(['rocket', 'satellite', 'orbit', 'ghost']);
	let quickStart = $state(false);
	let turnLimit = $state(false);
	let hostileTakeover = $state(false);

	const playerCount = $derived(selected);
	const activeNames = $derived(names.slice(0, playerCount));
	const activeColors = $derived(colors.slice(0, playerCount));
	const activeIcons = $derived(icons.slice(0, playerCount));

	function select(count: PlayerCount) {
		selected = count;
	}

	function setName(index: number, value: string) {
		names[index] = value.slice(0, 16);
	}

	function setColor(index: number, color: string) {
		colors[index] = color;
	}

	function setIcon(index: number, icon: string) {
		icons[index] = icon;
	}

	function launch() {
		onLaunch(selected, {
			names: activeNames,
			colors: activeColors,
			icons: activeIcons,
			quickStart,
			turnLimit,
			hostileTakeover,
		});
	}
</script>

<div class="setup-root">
	<div class="setup-shell">
		<!-- ── Hero column ────────────────────────────────────────────────── -->
		<section class="hero" aria-labelledby="setup-title">
			<div class="hero-brand">
				<div class="brand-disc" aria-hidden="true">
					<Orbit class="size-7" />
				</div>
				<p class="kicker">Orbital Board Game</p>
				<h1 id="setup-title">Space<br />Monopoly</h1>
				<p class="lede">
					A 28-space orbital loop. Dice up, warps down, black hole traps — hold the loop, be the last ship standing.
				</p>
			</div>

			<div class="picker" role="radiogroup" aria-label="Number of players">
				{#each players as option, i (option.count)}
					<button
						type="button"
						role="radio"
						aria-checked={selected === option.count}
						class="picker-option"
						class:picker-selected={selected === option.count}
						style="animation-delay: {120 + i * 90}ms"
						onclick={() => select(option.count)}
					>
						<span class="option-count">
							<Users class="size-5" aria-hidden="true" />
							<span class="option-badge">{option.count}</span>
						</span>
						<span class="option-label">{option.label}</span>
						<span class="option-caption">{option.caption}</span>
					</button>
				{/each}
			</div>

			<Button
				size="lg"
				class="hero-rise setup-launch"
				style="animation-delay: 260ms"
				onclick={launch}
				aria-label="Start the match with {selected} players"
			>
				<CirclePlay class="size-5" aria-hidden="true" />
				Launch Match
			</Button>

			<button type="button" class="help-link" onclick={onHelp} aria-label="Open the how-to-play guide">
				<HelpCircle class="size-4" aria-hidden="true" />
				How to Play
			</button>

			<div class="facts">
				<div class="fact" style="animation-delay: 380ms">
					<Orbit class="size-4 text-[#4fd8e8]" aria-hidden="true" />
					<span>28-Space Orbital Loop</span>
				</div>
				<div class="fact" style="animation-delay: 460ms">
					<Sparkles class="size-4 text-[#4fd8e8]" aria-hidden="true" />
					<span>Wormholes — 14-Space Warps</span>
				</div>
				<div class="fact" style="animation-delay: 540ms">
					<Eclipse class="size-4 text-[#4fd8e8]" aria-hidden="true" />
					<span>Black Hole — Doubles or Fuel</span>
				</div>
			</div>

			<div class="footnote">
				<Badge variant="outline">Hotseat · Local</Badge>
				<span class="footnote-text">Play on one screen — pass the controller.</span>
			</div>
		</section>

		<!-- ── Config column ──────────────────────────────────────────────── -->
		<aside class="config" aria-label="Fleet configuration">
			<header class="config-head">
				<h2 class="config-title">Fleet Configuration</h2>
				<span class="config-sub">{playerCount} ships</span>
			</header>

			<div class="config-section">
				<div class="config-label">Ships</div>
				<ul class="player-list">
					{#each Array(playerCount) as _, i (i)}
						<li class="player-row">
							<div class="player-row-head">
								<div class="player-badge" style="--row-color: {activeColors[i]}">
									{i + 1}
								</div>
								<input
									type="text"
									class="player-name"
									value={names[i]}
									maxlength="16"
									aria-label="Player {i + 1} name"
									oninput={(e) => setName(i, e.currentTarget.value)}
								/>
							</div>

							<div class="player-controls">
								<div class="swatch-row" role="radiogroup" aria-label="Player {i + 1} ship color">
									{#each SHIP_COLORS as color (color)}
										<button
											type="button"
											role="radio"
											aria-checked={activeColors[i] === color}
											aria-label="Color {color}"
											class="swatch"
											class:swatch-selected={activeColors[i] === color}
											style="--swatch-color: {color}"
											onclick={() => setColor(i, color)}
										></button>
									{/each}
								</div>
								<div class="icon-row" role="radiogroup" aria-label="Player {i + 1} ship icon">
									{#each SHIP_ICONS as option (option.id)}
										<button
											type="button"
											role="radio"
											aria-checked={activeIcons[i] === option.id}
											aria-label="Icon {option.label}"
											class="icon-option"
											class:icon-selected={activeIcons[i] === option.id}
											onclick={() => setIcon(i, option.id)}
										>
											<option.Icon class="size-4" aria-hidden="true" />
										</button>
									{/each}
								</div>
							</div>
						</li>
					{/each}
				</ul>
			</div>

			<div class="config-section">
				<div class="config-label">Fast-Pace Modifiers</div>
				<div class="modifier-grid">
					<div class="modifier-row">
						<div class="modifier-info">
							<span class="modifier-name"><TrendingUp class="size-3.5" aria-hidden="true" /> Quick Start</span>
							<span class="modifier-desc">Each player is dealt 2 random unowned Planets at game start.</span>
						</div>
						<Switch bind:checked={quickStart} aria-label="Quick Start modifier" />
					</div>

					<div class="modifier-row">
						<div class="modifier-info">
							<span class="modifier-name"><Timer class="size-3.5" aria-hidden="true" /> Turn Limit</span>
							<span class="modifier-desc">Match ends after 20 rounds — highest net worth wins.</span>
						</div>
						<Switch bind:checked={turnLimit} aria-label="Turn Limit modifier" />
					</div>

					<div class="modifier-row">
						<div class="modifier-info">
							<span class="modifier-name"><Swords class="size-3.5" aria-hidden="true" /> Hostile Takeover</span>
							<span class="modifier-desc">Landing on an un-upgraded enemy Planet lets you take it for 2× base price.</span>
						</div>
						<Switch bind:checked={hostileTakeover} aria-label="Hostile Takeover modifier" />
					</div>
				</div>
			</div>

			<p class="config-hint">
				<Gauge class="size-3.5" aria-hidden="true" />
				Modifiers are optional — toggle before launching, change them next match.
			</p>
		</aside>
	</div>
</div>

<style>
	.setup-root {
		flex: 1;
		display: flex;
		align-items: center;
		justify-content: center;
		padding: clamp(16px, 4vh, 40px) clamp(16px, 4vw, 32px);
	}
	.setup-shell {
		display: grid;
		grid-template-columns: minmax(0, 1.05fr) minmax(0, 1.35fr);
		gap: clamp(18px, 3.4vw, 40px);
		max-width: 1060px;
		width: 100%;
		align-items: stretch;
	}
	.hero {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: clamp(18px, 3vh, 26px);
		text-align: center;
		justify-content: center;
		padding: clamp(8px, 2vw, 18px) 0;
	}
	.hero-brand {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 14px;
		animation: hero-rise 700ms cubic-bezier(0.2, 0.9, 0.3, 1) both;
	}
	.kicker {
		font-size: 11px;
		font-weight: 800;
		letter-spacing: 0.34em;
		text-transform: uppercase;
		color: #7ee7f9;
		margin: 0;
	}
	.brand-disc {
		width: 74px;
		height: 74px;
		border-radius: 22px;
		display: grid;
		place-items: center;
		color: #7ee7f9;
		background: linear-gradient(155deg, rgba(56, 189, 248, 0.22), rgba(8, 12, 26, 0.9) 60%);
		border: 1px solid rgba(125, 211, 252, 0.45);
		box-shadow:
			0 0 44px rgba(34, 211, 238, 0.28),
			inset 0 1px 0 rgba(220, 240, 255, 0.22);
	}
	h1 {
		font-size: clamp(2.5rem, 7vw, 4rem);
		line-height: 0.94;
		font-weight: 900;
		letter-spacing: -0.035em;
		text-transform: uppercase;
		color: #eef3ff;
		text-shadow:
			0 0 42px rgba(56, 189, 248, 0.3),
			0 2px 0 rgba(2, 6, 18, 0.9);
		margin: 0;
	}
	.lede {
		max-width: 42ch;
		font-size: clamp(0.95rem, 1.6vw, 1.1rem);
		line-height: 1.55;
		color: #a9b4ca;
		font-weight: 500;
		margin: 0;
	}

	.picker {
		display: grid;
		grid-template-columns: repeat(3, 1fr);
		gap: clamp(8px, 1.6vw, 14px);
		width: 100%;
	}
	.picker-option {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 7px;
		padding: clamp(13px, 2.2vw, 20px) 10px;
		border-radius: 16px;
		border: 1px solid oklch(0.3 0.04 258);
		background: linear-gradient(170deg, rgba(20, 28, 48, 0.85), rgba(9, 13, 26, 0.9));
		cursor: pointer;
		transition: transform 220ms cubic-bezier(0.2, 0.9, 0.3, 1), border-color 220ms, box-shadow 220ms, background 220ms;
		animation: hero-rise 560ms cubic-bezier(0.2, 0.9, 0.3, 1) both;
	}
	.picker-option:hover {
		transform: translateY(-3px);
		border-color: rgba(125, 211, 252, 0.5);
	}
	.picker-option:focus-visible {
		outline: 2px solid var(--ring);
		outline-offset: 2px;
	}
	.picker-selected {
		border-color: rgba(34, 211, 238, 0.85);
		background: linear-gradient(170deg, rgba(34, 211, 238, 0.16), rgba(9, 13, 26, 0.92) 70%);
		box-shadow:
			0 0 0 1px rgba(34, 211, 238, 0.35),
			0 14px 34px -14px rgba(34, 211, 238, 0.45);
	}
	.option-count {
		display: flex;
		align-items: center;
		gap: 8px;
		color: #c7d3e8;
	}
	.option-badge {
		display: grid;
		place-items: center;
		width: 34px;
		height: 34px;
		border-radius: 999px;
		background: #0c1322;
		border: 1.5px solid rgba(125, 211, 252, 0.55);
		font-size: 18px;
		font-weight: 900;
		color: #e8faff;
		box-shadow: 0 0 12px rgba(34, 211, 238, 0.25);
	}
	.option-label {
		font-size: 14px;
		font-weight: 800;
		letter-spacing: 0.04em;
		text-transform: uppercase;
		color: #eef2fa;
	}
	.option-caption {
		font-size: 11px;
		color: #7d8aa3;
		font-weight: 500;
	}


	.help-link {
		display: inline-flex;
		align-items: center;
		gap: 8px;
		font-size: 13px;
		font-weight: 700;
		letter-spacing: 0.06em;
		text-transform: uppercase;
		color: #7ee7f9;
		background: transparent;
		border: 0;
		cursor: pointer;
		padding: 8px 12px;
		border-radius: 10px;
		transition: color 160ms ease, background 160ms ease;
	}
	.help-link:hover {
		color: #d6f7ff;
		background: rgba(125, 211, 252, 0.08);
	}
	.help-link:focus-visible {
		outline: 2px solid var(--ring);
		outline-offset: 2px;
	}

	.facts {
		display: flex;
		flex-wrap: wrap;
		justify-content: center;
		gap: clamp(10px, 2vw, 20px);
	}
	.fact {
		display: inline-flex;
		align-items: center;
		gap: 7px;
		font-size: 10px;
		font-weight: 700;
		letter-spacing: 0.09em;
		text-transform: uppercase;
		color: #9fb0cc;
		animation: hero-rise 560ms cubic-bezier(0.2, 0.9, 0.3, 1) both;
	}
	.footnote {
		display: flex;
		align-items: center;
		gap: 10px;
		font-size: 11px;
		color: #77839e;
		animation: hero-rise 560ms cubic-bezier(0.2, 0.9, 0.3, 1) 600ms both;
	}
	.footnote-text { letter-spacing: 0.04em; }

	/* ── Config column ──────────────────────────────────────────────────── */
	.config {
		display: flex;
		flex-direction: column;
		gap: 16px;
		padding: clamp(14px, 2.2vw, 22px);
		border-radius: 20px;
		border: 1px solid oklch(0.28 0.04 258);
		background: linear-gradient(170deg, rgba(16, 24, 42, 0.9), rgba(8, 12, 24, 0.95));
		box-shadow: 0 22px 60px -28px rgba(0, 0, 0, 0.85), inset 0 1px 0 rgba(220, 240, 255, 0.06);
		animation: hero-rise 640ms cubic-bezier(0.2, 0.9, 0.3, 1) 180ms both;
		min-width: 0;
	}
	.config-head {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: 12px;
		border-bottom: 1px solid oklch(0.26 0.03 258);
		padding-bottom: 12px;
	}
	.config-title {
		margin: 0;
		font-size: 12px;
		font-weight: 800;
		letter-spacing: 0.22em;
		text-transform: uppercase;
		color: #a7c3dd;
	}
	.config-sub {
		font-size: 11px;
		font-weight: 700;
		letter-spacing: 0.1em;
		text-transform: uppercase;
		color: #67e0ee;
	}
	.config-section {
		display: flex;
		flex-direction: column;
		gap: 10px;
	}
	.config-label {
		font-size: 10px;
		font-weight: 800;
		letter-spacing: 0.28em;
		text-transform: uppercase;
		color: #5b6b85;
	}
	.player-list {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
		gap: 10px;
	}
	.player-row {
		display: flex;
		flex-direction: column;
		gap: 8px;
		padding: 10px 12px;
		border-radius: 14px;
		border: 1px solid oklch(0.26 0.035 258);
		background: linear-gradient(170deg, rgba(13, 20, 36, 0.7), rgba(9, 13, 24, 0.7));
	}
	.player-row-head {
		display: flex;
		align-items: center;
		gap: 10px;
	}
	.player-badge {
		width: 32px;
		height: 32px;
		border-radius: 999px;
		display: grid;
		place-items: center;
		font-size: 14px;
		font-weight: 900;
		color: #0a0e1c;
		background: var(--row-color);
		box-shadow: 0 0 12px color-mix(in srgb, var(--row-color) 55%, transparent);
		flex-shrink: 0;
	}
	.player-name {
		flex: 1;
		min-width: 0;
		background: rgba(9, 14, 26, 0.85);
		border: 1px solid oklch(0.3 0.04 258);
		border-radius: 10px;
		padding: 8px 12px;
		font-size: 15px;
		font-weight: 700;
		color: #eef2fb;
		letter-spacing: 0.01em;
		outline: none;
		transition: border-color 160ms ease, box-shadow 160ms ease;
	}
	.player-name:focus-visible {
		border-color: rgba(125, 211, 252, 0.7);
		box-shadow: 0 0 0 3px rgba(34, 211, 238, 0.18);
	}
	.player-controls {
		display: flex;
		flex-direction: column;
		gap: 8px;
	}
	.swatch-row,
	.icon-row {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
	}
	.swatch {
		width: 20px;
		height: 20px;
		border-radius: 999px;
		background: var(--swatch-color);
		border: 2px solid transparent;
		cursor: pointer;
		box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.6);
		transition: transform 140ms ease, box-shadow 140ms ease;
	}
	.swatch:hover { transform: scale(1.22); }
	.swatch-selected {
		border-color: #f2f7ff;
		box-shadow: 0 0 0 2px rgba(255, 255, 255, 0.55), 0 0 10px var(--swatch-color);
		transform: scale(1.16);
	}
	.icon-option {
		display: grid;
		place-items: center;
		width: 34px;
		height: 34px;
		border-radius: 10px;
		border: 1px solid oklch(0.3 0.04 258);
		background: rgba(13, 20, 36, 0.75);
		color: #8fa3bf;
		cursor: pointer;
		transition: color 140ms ease, border-color 140ms ease, background 140ms ease, transform 160ms ease;
	}
	.icon-option:hover {
		color: #d8e5fb;
		border-color: rgba(125, 211, 252, 0.55);
		transform: translateY(-1px);
	}
	.icon-selected {
		color: #0a1424;
		background: linear-gradient(180deg, #7ee7f9, #4cc6d8);
		border-color: rgba(220, 240, 255, 0.75);
		box-shadow: 0 0 12px rgba(34, 211, 238, 0.35);
	}

	.modifier-grid {
		display: flex;
		flex-direction: column;
		gap: 8px;
	}
	.modifier-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		padding: 10px 12px;
		border-radius: 14px;
		border: 1px solid oklch(0.26 0.035 258);
		background: linear-gradient(170deg, rgba(13, 20, 36, 0.7), rgba(9, 13, 24, 0.7));
	}
	.modifier-info {
		display: flex;
		flex-direction: column;
		gap: 3px;
		min-width: 0;
	}
	.modifier-name {
		display: inline-flex;
		align-items: center;
		gap: 7px;
		font-size: 13px;
		font-weight: 800;
		letter-spacing: 0.03em;
		color: #e8eefc;
	}
	.modifier-desc {
		font-size: 11px;
		line-height: 1.4;
		color: #8494ac;
	}
	.config-hint {
		display: flex;
		align-items: center;
		gap: 8px;
		font-size: 11px;
		color: #6b7a92;
		margin: 0;
	}

	@media (max-width: 920px) {
		.setup-shell {
			grid-template-columns: 1fr;
			gap: 18px;
		}
		.hero {
			padding-top: 0;
			padding-bottom: 0;
		}
	}
	@media (max-width: 560px) {
		.picker { grid-template-columns: 1fr; }
		.picker-option { flex-direction: row; justify-content: space-between; padding: 12px 14px; }
		.option-caption { display: none; }
	}
</style>
