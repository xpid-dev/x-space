<script lang="ts">
	import { Button } from "$lib/components/ui/button";
	import {
		Card,
		CardContent,
		CardDescription,
		CardFooter,
		CardHeader,
		CardTitle,
	} from "$lib/components/ui/card";
	import { Switch } from "$lib/components/ui/switch";
	import ShipGlyph from "$lib/components/board/ShipGlyph.svelte";
	import {
		AI_PROFILE_COPY,
		BOARD_SIZE,
		DICE_COUNT,
		DICE_SIDES,
		HOSTILE_TAKEOVER_MULTIPLIER,
		PLAYER_COLORS,
		PLAYER_COUNTS,
		PLAYER_ICONS,
		QUICK_START_PROPERTIES_PER_PLAYER,
		STARTING_CREDITS,
		TURN_LIMIT_ROUNDS,
	} from "$lib/engine/rules";
import type {
	AiProfile,
	PlayerCount,
	PlayerSetup,
	SeatController,
	SpeedModifiers,
} from "$lib/engine/types";

	let {
		onStart,
		onHelp,
		notice = null,
	}: {
		onStart: (players: readonly PlayerSetup[], modifiers: SpeedModifiers) => void;
		onHelp: () => void;
		notice?: string | null;
	} = $props();

	function defaultPlayer(index: number): PlayerSetup {
		return {
			name: `Player ${index + 1}`,
			color: PLAYER_COLORS[index % PLAYER_COLORS.length],
			icon: PLAYER_ICONS[index % PLAYER_ICONS.length],
			controller: "human",
		};
	}

	let playerCount = $state<PlayerCount>(PLAYER_COUNTS[0]);
	let players = $state<PlayerSetup[]>([defaultPlayer(0), defaultPlayer(1)]);
	let quickStart = $state(false);
	let turnLimit = $state(false);
	let hostileTakeover = $state(false);
	const playerRangeLabel = `${PLAYER_COUNTS[0]}–${PLAYER_COUNTS[PLAYER_COUNTS.length - 1]}`;
	const diceLabel = `${DICE_COUNT}d${DICE_SIDES}`;
	const startingCreditsLabel = STARTING_CREDITS.toLocaleString("en-US");
	const namesValid = $derived(players.every((player) => player.name.trim().length > 0));

	function setPlayerCount(count: PlayerCount): void {
		playerCount = count;
		players = Array.from({ length: count }, (_, index) => players[index] ?? defaultPlayer(index));
	}

	function updatePlayer(index: number, patch: Partial<PlayerSetup>): void {
		const player = players[index];
		if (!player) return;
		players[index] = { ...player, ...patch };
	}

	function setController(index: number, controller: SeatController): void {
		const player = players[index];
		if (!player) return;
		updatePlayer(index, {
			controller,
			aiProfile: controller === "ai" ? (player.aiProfile ?? "conservative") : undefined,
		});
	}

	function setAiProfile(index: number, aiProfile: AiProfile): void {
		updatePlayer(index, { controller: "ai", aiProfile });
	}

	function start(): void {
		if (!namesValid) return;
		onStart(
			players.map((player) => ({ ...player, name: player.name.trim() })),
			{ quickStart, turnLimit, hostileTakeover },
		);
	}
</script>

<main class="setup-screen" data-testid="setup-screen">
	<div class="setup-orbits" aria-hidden="true">
		<svg viewBox="0 0 800 800">
			<circle cx="400" cy="400" r="280" />
			<circle cx="400" cy="400" r="190" />
			<circle cx="400" cy="400" r="92" />
			<path d="M120 400h560M400 120v560" />
			<circle class="orbit-planet" cx="680" cy="400" r="12" />
			<circle class="orbit-planet" cx="400" cy="210" r="8" />
		</svg>
	</div>
	<section class="setup-panel">
		<div class="setup-brand">
			<ShipGlyph icon="orbit" />
			<span>Space Monopoly</span>
		</div>
		<div class="setup-heading-row">
			<div>
				<h1>Own the<br />final frontier.</h1>
				<p class="setup-lede">
					A fast-paced hotseat race across a {BOARD_SIZE}-space solar system. Roll, warp, and
					claim your orbit.
				</p>
			</div>
			<Button variant="outline" data-testid="setup-help" onclick={onHelp}>How to play</Button>
		</div>
		<Card class="setup-card">
			<CardHeader>
				<CardTitle>Assemble your crew</CardTitle>
				<CardDescription>
					Choose {playerRangeLabel} players. Pass one device between turns.
				</CardDescription>
			</CardHeader>
			<CardContent class="setup-content">
				<span class="field-label" id="player-count-label">Players</span>
				<div class="player-choices" role="group" aria-labelledby="player-count-label">
					{#each PLAYER_COUNTS as count (count)}
						<Button
							variant={playerCount === count ? "default" : "outline"}
							aria-pressed={playerCount === count}
							data-testid={`player-count-${count}`}
							onclick={() => setPlayerCount(count)}
							class="player-choice"
						>
							<span>{count}</span><small>players</small>
						</Button>
					{/each}
				</div>
				<div class="crew-list" aria-label="Player ships">
					{#each players as player, index (index)}
						<div class="crew-row" data-testid={`player-config-${index}`}>
							<div class="crew-identity">
								<ShipGlyph icon={player.icon} class="crew-glyph" />
								<label for={`player-name-${index}`}>P{index + 1}</label>
							</div>
							<input
								id={`player-name-${index}`}
								data-testid={`player-name-${index}`}
								value={player.name}
								maxlength="24"
								aria-label={`Player ${index + 1} name`}
								oninput={(event) => updatePlayer(index, { name: event.currentTarget.value })}
							/>
							<div class="seat-controls">
								<select
									data-testid={`player-controller-${index}`}
									aria-label={`Player ${index + 1} controller`}
									value={player.controller ?? "human"}
									onchange={(event) => setController(index, event.currentTarget.value as SeatController)}
								>
									<option value="human">Human</option>
									<option value="ai">AI</option>
								</select>
								<select
									data-testid={`player-ai-profile-${index}`}
									aria-label={`Player ${index + 1} AI profile`}
									value={player.aiProfile ?? "conservative"}
									disabled={player.controller !== "ai"}
									onchange={(event) => setAiProfile(index, event.currentTarget.value as AiProfile)}
								>
									{#each Object.entries(AI_PROFILE_COPY) as [profile, copy] (profile)}
										<option value={profile}>{copy.label}</option>
									{/each}
								</select>
								{#if player.controller === "ai"}
									<small class="seat-profile-hint">
										{AI_PROFILE_COPY[player.aiProfile ?? "conservative"].description}
									</small>
								{/if}
							</div>
							<div class="ship-options" role="group" aria-label={`Player ${index + 1} color`}>
								{#each PLAYER_COLORS as color (color)}
									<button
										type="button"
										class="color-choice"
										class:selected={player.color === color}
										style:color={`var(--ship-${color})`}
										aria-label={`Player ${index + 1} ${color} color`}
										aria-pressed={player.color === color}
										data-testid={`player-color-${index}-${color}`}
										onclick={() => updatePlayer(index, { color })}
									><span aria-hidden="true"></span></button>
								{/each}
							</div>
							<div class="ship-options" role="group" aria-label={`Player ${index + 1} icon`}>
								{#each PLAYER_ICONS as icon (icon)}
									<button
										type="button"
										class="icon-choice"
										class:selected={player.icon === icon}
										aria-label={`Player ${index + 1} ${icon} icon`}
										aria-pressed={player.icon === icon}
										data-testid={`player-icon-${index}-${icon}`}
										onclick={() => updatePlayer(index, { icon })}
									><ShipGlyph {icon} /></button>
								{/each}
							</div>
						</div>
					{/each}
				</div>
				<div class="setup-facts">
					<span><strong>{BOARD_SIZE}</strong> spaces</span>
					<span><strong>{diceLabel}</strong> movement</span>
					<span><strong>{startingCreditsLabel}</strong> starting CR</span>
				</div>
				<fieldset class="modifier-fieldset">
					<legend>Fast-Pace Modifiers <span>optional</span></legend>
					<div class="modifier-row">
						<div><strong>Quick Start</strong><small>Deal {QUICK_START_PROPERTIES_PER_PLAYER} random unowned planets to each player.</small></div>
						<Switch bind:checked={quickStart} data-testid="modifier-quick-start" aria-label="Quick Start" class="modifier-switch" />
					</div>
					<div class="modifier-row">
						<div><strong>Turn Limit</strong><small>After {TURN_LIMIT_ROUNDS} rounds, highest net worth wins.</small></div>
						<Switch bind:checked={turnLimit} data-testid="modifier-turn-limit" aria-label="Turn Limit" class="modifier-switch" />
					</div>
					<div class="modifier-row">
						<div><strong>Hostile Takeover</strong><small>Buy an opponent’s unupgraded planet for {HOSTILE_TAKEOVER_MULTIPLIER}× its base price.</small></div>
						<Switch bind:checked={hostileTakeover} data-testid="modifier-hostile-takeover" aria-label="Hostile Takeover" class="modifier-switch" />
					</div>
				</fieldset>
				{#if !namesValid}<p class="setup-error" role="alert">Every player needs a name.</p>{/if}
			</CardContent>
			<CardFooter>
				<Button data-testid="start-match" onclick={start} disabled={!namesValid} class="h-12 w-full text-base">
					Start match
				</Button>
			</CardFooter>
		</Card>
		{#if notice}<p class="setup-notice" role="status">{notice}</p>{/if}
		<p class="setup-footnote">No accounts. No server. Just your crew and the void.</p>
	</section>
</main>
