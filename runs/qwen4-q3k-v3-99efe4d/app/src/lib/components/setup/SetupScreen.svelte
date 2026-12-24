<script lang="ts">
	import { Bot, CircleQuestionMark, RotateCcw, Rocket, Trophy } from "@lucide/svelte";
	import { Button } from "$lib/components/ui/button";
	import { SHIP_COLORS, SHIP_ICON_IDS, shipIconFor } from "$lib/components/board/palette";
	import { Switch } from "$lib/components/ui/switch";
	import { AI_PROFILES } from "$lib/engine/ai";
	import {
		DEFAULT_SHIPS,
		type AiProfile,
		type Modifiers,
		type PlayerCount,
		type SeatController,
	} from "$lib/engine/types";
	import { game } from "$lib/stores/game.svelte";

	const COUNTS = [2, 3, 4] as const;

	const MOD_INFO: ReadonlyArray<{
		key: keyof Modifiers;
		title: string;
		text: string;
	}> = [
		{
			key: "quickStart",
			title: "Quick Start",
			text: "Deal 2 random unowned planets to each ship at launch.",
		},
		{
			key: "turnLimit",
			title: "Turn Limit",
			text: "Match ends after 20 rounds — highest net worth wins.",
		},
		{
			key: "hostileTakeover",
			title: "Hostile Takeover",
			text: "Buy an opponent's un-upgraded planet for 2× its price when you land on it.",
		},
	];

	let { onLaunch, onHelp }: { onLaunch: () => void; onHelp: () => void } = $props();

	let crew = $state<PlayerCount>(2);
	let names = $state<string[]>(["Player 1", "Player 2", "Player 3", "Player 4"]);
	let colors = $state<string[]>(DEFAULT_SHIPS.map((s) => s.color));
	let icons = $state<string[]>(DEFAULT_SHIPS.map((s) => s.icon));
	let mods = $state<Modifiers>({ quickStart: false, turnLimit: false, hostileTakeover: false });
	// Milestone 6: per-seat controller + AI strategy profile. Defaults keep the
	// classic hotseat experience; every seat can flip to an AI Pilot.
	let controllers = $state<SeatController[]>(["human", "human", "human", "human"]);
	let aiProfiles = $state<AiProfile[]>([
		"conservative",
		"conservative",
		"conservative",
		"conservative",
	]);

	const allAi = $derived(crew >= 2 && controllers.slice(0, crew).every((c) => c === "ai"));

	function setController(i: number, controller: SeatController): void {
		controllers[i] = controller;
	}

	function setProfile(i: number, profile: AiProfile): void {
		aiProfiles[i] = profile;
	}

	function setMod(key: keyof Modifiers, value: boolean): void {
		mods = { ...mods, [key]: value };
	}

	/**
	 * QA-1 (M5 round 1): a hull color may be worn by exactly one ship —
	 * duplicates render pixel-identical tokens. Claiming a hull another slot
	 * wears swaps the two, so the full 4-slot array stays unique at every
	 * moment (crew growth can never collide). Slots beyond the current crew
	 * are reserves: swapping with them is invisible to the player.
	 */
	function pickColor(i: number, color: string): void {
		const owner = colors.findIndex((c, j) => j !== i && c === color);
		if (owner === -1) {
			colors[i] = color;
			return;
		}
		const mine = colors[i];
		colors[i] = color;
		colors[owner] = mine;
	}

	function launch(): void {
		game.start(crew, {
			names: names.slice(0, crew),
			ships: colors.slice(0, crew).map((color, i) => ({ color, icon: icons[i] ?? "rocket" })),
			modifiers: mods,
			controllers: controllers.slice(0, crew),
			aiProfiles: aiProfiles.slice(0, crew),
		});
		onLaunch();
	}
</script>

<main class="setup" data-testid="setup">
	<div class="setup-inner">
		<p class="setup-kicker">Deep-Space Hotseat · 28 Worlds</p>
		<h1 class="setup-title">Space Monopoly</h1>
		<p class="setup-tag">
			Orbit the solar system, ride the wormholes, dodge the Black Hole — first crew to thrive
			returns to The Moon.
		</p>

		{#if game.savedMatch !== null}
			<div class="setup-resume" data-testid="resume-panel">
				<div class="setup-resume-copy">
					<span class="setup-resume-title">Mission in progress</span>
					<span class="setup-resume-text">
						{game.savedMatch.playerCount}-player match · Round {game.savedMatch.state.round} ·
						{game.savedMatch.state.players.map((p) => p.name).join(" vs ")}
					</span>
				</div>
				<div class="setup-resume-actions">
					<Button
						size="lg"
						class="setup-resume-btn"
						onclick={() => {
							game.resume();
							onLaunch();
						}}
						data-testid="resume"
					>
						<Rocket class="btn-icon" aria-hidden="true" /> Resume Game
					</Button>
					<Button
						variant="outline"
						size="lg"
						class="setup-resume-btn"
						onclick={() => game.discardSave()}
						data-testid="discard-save"
					>
						<RotateCcw class="btn-icon" aria-hidden="true" /> Start New Game
					</Button>
				</div>
			</div>
		{/if}

		<div class="setup-crew">
			<span class="setup-label" id="crew-label">Crew Size</span>
			<div class="setup-counts" role="group" aria-labelledby="crew-label">
				{#each COUNTS as n (n)}
					<Button
						variant={crew === n ? "default" : "outline"}
						size="lg"
						class="setup-count"
						aria-pressed={crew === n}
						onclick={() => (crew = n)}
						data-testid={`count-${n}`}
					>
						{n} players
					</Button>
				{/each}
			</div>

			<span class="setup-label" id="players-label">Ships</span>
			<div class="setup-players" role="group" aria-labelledby="players-label">
				{#each Array.from({ length: crew }, (_, i) => i) as i (i)}
					{@const HeadIcon = shipIconFor(icons[i] ?? "rocket")}
					<div class="setup-player" style="--ship: {colors[i]}">
						<div class="setup-player-head">
							<HeadIcon class="setup-player-icon" aria-hidden="true" />
							<span class="setup-player-tag">Ship {i + 1}</span>
						</div>
						<input
							class="setup-name"
							type="text"
							maxlength={14}
							bind:value={names[i]}
							placeholder={`Player ${i + 1}`}
							aria-label={`Name for player ${i + 1}`}
							data-testid={`name-${i}`}
						/>
						<div class="setup-swatches" role="group" aria-label={`Hull color for player ${i + 1}`}>
							{#each SHIP_COLORS as color, k (color)}
								{@const owner = colors.findIndex((c, j) => j !== i && c === color)}
								{@const claimed = owner !== -1 && owner < crew}
								<button
									type="button"
									class="setup-swatch"
									class:setup-swatch--on={colors[i] === color}
									class:setup-swatch--claimed={claimed}
									style="--swatch: {color}"
									aria-pressed={colors[i] === color}
									aria-label={
										claimed
											? `Hull color ${k + 1} for player ${i + 1} — worn by Ship ${owner + 1}, click to swap`
											: `Hull color ${k + 1} for player ${i + 1}`
									}
									data-testid={`swatch-${i}-${k}`}
									data-claimed-by={claimed ? String(owner + 1) : undefined}
									onclick={() => pickColor(i, color)}
								></button>
							{/each}
						</div>
						<div class="setup-iconrow" role="group" aria-label={`Ship icon for player ${i + 1}`}>
							{#each SHIP_ICON_IDS as iconId, k (iconId)}
								{@const RowIcon = shipIconFor(iconId)}
								<button
									type="button"
									class="setup-iconbtn"
									class:setup-iconbtn--on={icons[i] === iconId}
									aria-pressed={icons[i] === iconId}
									aria-label={`Ship icon ${iconId} for player ${i + 1}`}
									onclick={() => (icons[i] = iconId)}
									data-testid={`iconbtn-${i}-${k}`}
								>
									<RowIcon aria-hidden="true" />
								</button>
							{/each}
						</div>
						<div class="setup-controller" role="group" aria-label={`Pilot for player ${i + 1}`}>
							<div class="setup-controller-toggle">
								<Button
									size="sm"
									variant={controllers[i] === "human" ? "default" : "outline"}
									aria-pressed={controllers[i] === "human"}
									onclick={() => setController(i, "human")}
									data-testid={`seat-human-${i}`}
								>
									Human
								</Button>
								<Button
									size="sm"
									variant={controllers[i] === "ai" ? "default" : "outline"}
									aria-pressed={controllers[i] === "ai"}
									onclick={() => setController(i, "ai")}
									data-testid={`seat-ai-${i}`}
								>
									<Bot class="btn-icon" aria-hidden="true" /> AI Pilot
								</Button>
							</div>
							{#if controllers[i] === "ai"}
								<div class="setup-profiles" role="group" aria-label={`Strategy profile for player ${i + 1}`}>
									{#each AI_PROFILES as profile (profile.id)}
										<button
											type="button"
											class="setup-profile"
											class:setup-profile--on={aiProfiles[i] === profile.id}
											aria-pressed={aiProfiles[i] === profile.id}
											title={profile.blurb}
											onclick={() => setProfile(i, profile.id)}
											data-testid={`profile-${i}-${profile.id}`}
										>
											{profile.label}
										</button>
									{/each}
								</div>
							{/if}
						</div>
					</div>
				{/each}
			</div>
			{#if allAi}
				<p class="setup-spectate" data-testid="spectate-hint">
					<Bot class="setup-spectate-icon" aria-hidden="true" />
					All seats are AI Pilots — sit back and watch the sector fight it out.
				</p>
			{/if}
		</div>

		<div class="setup-mods">
			<span class="setup-label" id="mods-label">Fast-Pace Modifiers</span>
			{#each MOD_INFO as m (m.key)}
				<div class="setup-mod">
					<span class="setup-switch-slot" data-testid={`mod-${m.key.toLowerCase()}`}>
						<Switch
							checked={mods[m.key]}
							onCheckedChange={(v: boolean) => setMod(m.key, v)}
							aria-label={m.title}
						/>
					</span>
					<div class="setup-mod-copy">
						<span class="setup-mod-title">{m.title}</span>
						<span class="setup-mod-text">{m.text}</span>
					</div>
				</div>
			{/each}
		</div>

		<div class="setup-actions">
			<Button size="lg" class="setup-launch" onclick={() => launch()} data-testid="launch">
				<Trophy class="btn-icon" aria-hidden="true" /> Launch Match
			</Button>
			<Button
				variant="outline"
				size="lg"
				class="setup-help"
				onclick={() => onHelp()}
				data-testid="help"
			>
				<CircleQuestionMark class="btn-icon" aria-hidden="true" /> How to Play
			</Button>
		</div>

		<p class="setup-hint">
			{allAi
				? "Spectator match — AI Pilots play every seat. Fully offline."
				: "Hotseat play — pass the device between turns, or hand a seat to an AI Pilot. Fully offline."}
		</p>
	</div>
</main>