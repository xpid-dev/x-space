<script lang="ts">
	import { gameStore } from "$lib/stores/game.svelte";
	import MuteToggle from "$lib/components/mute-toggle.svelte";
	import GraphicsToggle from "$lib/components/graphics-toggle.svelte";
	import { SHIP_COLORS, SHIP_ICONS, getShipIcon, defaultColorFor, defaultIconFor } from "$lib/components/player-meta";
	import { Switch } from "$lib/components/ui/switch";
	import { Play, Users, HelpCircle, Zap, Timer, ShieldAlert, Sparkles, Bot, User } from "@lucide/svelte";
	import { DEFAULT_AI_PROFILE, AI_PROFILE_IDS, type AiProfileId, type SeatConfig } from "$lib/engine/ai";
	import type { PlayerCount } from "$lib/engine/types";

	let { onHelp }: { onHelp: () => void } = $props();

	const options: { count: PlayerCount; blurb: string }[] = [
		{ count: 2, blurb: "Quick · tight focus" },
		{ count: 3, blurb: "Balanced pacing" },
		{ count: 4, blurb: "Every seat taken" },
	];

	let selected = $state<PlayerCount>(2);
	let names = $state<string[]>(["", "", "", ""]);
	let colors = $state<string[]>([defaultColorFor(0), defaultColorFor(1), defaultColorFor(2), defaultColorFor(3)]);
	let icons = $state<string[]>([defaultIconFor(0), defaultIconFor(1), defaultIconFor(2), defaultIconFor(3)]);
	let quickStart = $state(false);
	let turnLimit = $state(false);
	let hostileTakeover = $state(false);
	// Per-seat controllers: "human" or "ai" with a profile.
	let seatKind = $state<("human" | "ai")[]>(["human", "human", "human", "human"]);
	let seatProfile = $state<AiProfileId[]>([DEFAULT_AI_PROFILE, DEFAULT_AI_PROFILE, DEFAULT_AI_PROFILE, DEFAULT_AI_PROFILE]);

	// Keep per-player arrays at least as long as the selected count.
	const counts = $derived(selected);
	const playerSlots = $derived(
		Array.from({ length: counts }, (_, i) => ({
			id: i,
			color: colors[i] ?? defaultColorFor(i),
			icon: icons[i] ?? defaultIconFor(i),
			name: names[i] ?? "",
			kind: seatKind[i] ?? "human",
			profile: seatProfile[i] ?? DEFAULT_AI_PROFILE,
		})),
	);

	function setCount(count: PlayerCount) {
		selected = count;
	}

	function setSeatKind(index: number, kind: "human" | "ai") {
		seatKind[index] = kind;
	}

	function setSeatProfile(index: number, profile: AiProfileId) {
		seatProfile[index] = profile;
	}

	function startMatch() {
		const seats: SeatConfig[] = Array.from({ length: selected }, (_, i) =>
			seatKind[i] === "ai"
				? { kind: "ai", profile: seatProfile[i] ?? DEFAULT_AI_PROFILE }
				: { kind: "human" },
		);
		gameStore.startGame({
			playerCount: selected,
			names: names.slice(0, selected),
			colors: colors.slice(0, selected),
			icons: icons.slice(0, selected),
			modifiers: {
				quickStart,
				turnLimit,
				hostileTakeover,
			},
			seats,
		});
	}

	function onKeydown(event: KeyboardEvent) {
		if (event.key === "Enter" && !(event.target instanceof HTMLInputElement)) startMatch();
	}

</script>

<svelte:window onkeydown={onKeydown} />

<section class="screen setup-screen" data-testid="setup-screen">
	<div class="setup-topbar">
		<div class="setup-controls">
			<MuteToggle compact />
			<GraphicsToggle compact />
		</div>
	</div>
	<div class="setup-inner">
		<div class="eyebrow" data-testid="setup-eyebrow">
			<Users size={14} aria-hidden="true" />
			<span>HOTSEAT · HUMAN OR AI PILOTS</span>
		</div>

		<h1 class="setup-title">SPACE<br /><span class="setup-title-accent">MONOPOLY</span></h1>

		<p class="setup-subtitle">
			A fast-paced 28-space race around the galaxy. Roll the dice, chase the Mission Grant,
			warp wormholes — and don't fall into the Black Hole.
		</p>

		<div class="count-picker" role="radiogroup" aria-label="Choose player count">
			{#each options as opt (opt.count)}
				<button
					type="button"
					role="radio"
					aria-checked={selected === opt.count}
					class="count-card"
					data-testid="count-option-{opt.count}"
					data-selected={selected === opt.count}
					onclick={() => setCount(opt.count)}
				>
					<span class="count-dots" aria-hidden="true">
						{#each Array(opt.count) as _, i (i)}
							<span class="count-dot" style="--dot: {SHIP_COLORS[i % SHIP_COLORS.length]}">{i + 1}</span>
						{/each}
					</span>
					<span class="count-label">{opt.count} PLAYERS</span>
					<span class="count-blurb">{opt.blurb}</span>
				</button>
			{/each}
		</div>

		<div class="player-grid" role="group" aria-label="Player setup" data-testid="player-grid">
			{#each playerSlots as slot (slot.id)}
				{@const Icon = getShipIcon(slot.icon)}
				<div class="player-card" data-testid="player-card-{slot.id}">
					<div class="player-card-head">
						<span class="player-preview" style="--player-color: {slot.color};" aria-hidden="true">
							<Icon size={16} strokeWidth={2.4} />
						</span>
						<div class="player-name-wrap">
							<label class="player-name-label" for="player-name-{slot.id}">P{slot.id + 1}</label>
							<input
								class="player-name-input"
								id="player-name-{slot.id}"
								type="text"
								maxlength={24}
								placeholder="Player {slot.id + 1}"
								data-testid="player-name-{slot.id}"
								bind:value={names[slot.id]}
							/>
						</div>
					</div>

					<div class="seat-kind-row" role="group" aria-label="Seat {slot.id + 1} controller" data-testid="seat-kind-group-{slot.id}">
					<button
						type="button"
						class="seat-kind-btn"
						data-testid="seat-kind-{slot.id}-human"
						aria-pressed={slot.kind === "human"}
						aria-label="Seat {slot.id + 1}: human"
						onclick={() => setSeatKind(slot.id, "human")}
					>
						<User size={14} aria-hidden="true" />
						<span>Human</span>
					</button>
					<button
						type="button"
						class="seat-kind-btn"
						data-testid="seat-kind-{slot.id}-ai"
						aria-pressed={slot.kind === "ai"}
						aria-label="Seat {slot.id + 1}: AI pilot"
						onclick={() => setSeatKind(slot.id, "ai")}
					>
						<Bot size={14} aria-hidden="true" />
						<span>AI Pilot</span>
					</button>
				</div>

				{#if slot.kind === "ai"}
					<div class="profile-row" role="group" aria-label="Seat {slot.id + 1} AI profile" data-testid="profile-group-{slot.id}">
						{#each AI_PROFILE_IDS as profile (profile)}
							<button
								type="button"
								class="profile-btn"
								data-testid="profile-{slot.id}-{profile}"
								aria-pressed={slot.profile === profile}
								aria-label="Seat {slot.id + 1} AI profile {profile}"
								onclick={() => setSeatProfile(slot.id, profile)}
							>
								{profile === "conservative" ? "Conservative" : "Aggressive"}
							</button>
						{/each}
					</div>
				{/if}

				<div class="player-swatch-row" role="group" aria-label="Ship color {slot.id + 1}">
						{#each SHIP_COLORS as color, i (color)}
							<button
								type="button"
								class="swatch"
								style="--swatch: {color};"
								aria-label="Color {slot.id + 1}, option {i + 1}"
								aria-pressed={slot.color === color}
								data-testid="player-color-{slot.id}-{i}"
								data-active={slot.color === color}
								onclick={() => (colors[slot.id] = color)}
							></button>
						{/each}
					</div>

					<div class="player-swatch-row player-icon-row" role="group" aria-label="Ship icon {slot.id + 1}">
						{#each SHIP_ICONS as iconName (iconName)}
							{@const ShipIcon = getShipIcon(iconName)}
							<button
								type="button"
								class="icon-swatch"
								aria-label="Icon {slot.id + 1}, {iconName}"
								aria-pressed={slot.icon === iconName}
								data-testid="player-icon-{slot.id}-{iconName}"
								data-active={slot.icon === iconName}
								onclick={() => (icons[slot.id] = iconName)}
							>
								<ShipIcon size={15} strokeWidth={2.4} aria-hidden="true" />
							</button>
						{/each}
					</div>
				</div>
			{/each}
		</div>

		<div class="modifiers" role="group" aria-label="Fast-Pace Modifiers" data-testid="modifiers">
			<div class="modifiers-head">
				<Sparkles size={13} strokeWidth={2.4} aria-hidden="true" />
				<span>Fast-Pace Modifiers</span>
				<span class="modifiers-head-note">optional</span>
			</div>

			<div class="modifier-row" data-testid="mod-quickStart">
				<span class="modifier-icon" aria-hidden="true"><Zap size={15} strokeWidth={2.4} /></span>
				<span class="modifier-text">
					<span class="modifier-name">Quick Start</span>
					<span class="modifier-blurb">Deal 2 random unowned properties to each player at game start.</span>
				</span>
				<Switch bind:checked={quickStart} aria-label="Quick Start" data-testid="quickstart-toggle" class="modifier-switch" />
			</div>

			<div class="modifier-row" data-testid="mod-turnLimit">
				<span class="modifier-icon" aria-hidden="true"><Timer size={15} strokeWidth={2.4} /></span>
				<span class="modifier-text">
					<span class="modifier-name">Turn Limit</span>
					<span class="modifier-blurb">Match ends after 20 rounds — highest net worth wins.</span>
				</span>
				<Switch bind:checked={turnLimit} aria-label="Turn Limit" data-testid="turnlimit-toggle" class="modifier-switch" />
			</div>

			<div class="modifier-row" data-testid="mod-hostileTakeover">
				<span class="modifier-icon" aria-hidden="true"><ShieldAlert size={15} strokeWidth={2.4} /></span>
				<span class="modifier-text">
					<span class="modifier-name">Hostile Takeover</span>
					<span class="modifier-blurb">Seize an opponent's un-upgraded planet for 2× base price.</span>
				</span>
				<Switch bind:checked={hostileTakeover} aria-label="Hostile Takeover" data-testid="takeover-toggle" class="modifier-switch" />
			</div>
		</div>

		<button class="start-button" data-testid="start-button" type="button" onclick={startMatch}>
			<Play size={20} aria-hidden="true" />
			<span>START MATCH</span>
		</button>

		<button class="help-link" data-testid="setup-help-button" type="button" onclick={onHelp}>
			<HelpCircle size={15} strokeWidth={2.4} aria-hidden="true" />
			<span>How to play</span>
		</button>

		{#if gameStore.seed !== null}
			<p class="seed-line" data-testid="seed-line">
				deterministic seed <strong>{gameStore.seed}</strong> — same dice, same run
			</p>
		{/if}

		<p class="setup-foot">Zero-server · static SPA · seeded dice</p>
	</div>
</section>
