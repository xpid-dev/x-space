<script lang="ts">
	import { BookOpen, Bot, Rocket, User } from "@lucide/svelte";
	import type {
		AiController,
		AiProfile,
		GameConfig,
		PlayerCount,
		SetupPlayer,
	} from "$lib/engine/types";
	import { AI_PROFILE_LABELS, AI_PROFILE_TIPS } from "$lib/components/setup/aiProfiles";
	import { gameStore } from "$lib/stores/game.svelte";
	import { SHIP_COLORS, SHIP_ICON_KEYS, shipIcon } from "$lib/components/board/visuals";
	import { Button } from "$lib/components/ui/button";
	import { Switch } from "$lib/components/ui/switch";
	import {
		Card,
		CardContent,
		CardDescription,
		CardFooter,
		CardHeader,
		CardTitle,
	} from "$lib/components/ui/card";
	import { cn } from "$lib/utils";

	let crew = $state<PlayerCount>(2);
	let names = $state<string[]>(["Nova", "Orion", "Lyra", "Vega"]);
	let colorSeats = $state<number[]>([0, 1, 2, 3]);
	let shipIcons = $state<string[]>(["rocket", "satellite", "orbit", "ghost"]);
	// M6: per-seat control — Human hotseat pilot or autonomous AI Pilot.
	let controllers = $state<AiController[]>(["human", "human", "human", "human"]);
	let profiles = $state<AiProfile[]>([
		"conservative",
		"conservative",
		"conservative",
		"conservative",
	]);
	let quickStart = $state(false);
	let turnLimit = $state(false);
	let hostileTakeover = $state(false);

	const options: readonly PlayerCount[] = [2, 3, 4];
	const crewWords: Record<PlayerCount, string> = { 2: "Duo", 3: "Trio", 4: "Crew" };
	const defaultNames = ["Nova", "Orion", "Lyra", "Vega"];
	const profileOptions: readonly AiProfile[] = ["conservative", "aggressive"];

	/** True when every active seat is an AI Pilot (spectator match). */
	const allAi = $derived(
		Array.from({ length: crew }, (_, i) => i).every((i) => controllers[i] === "ai"),
	);

	/** True when at least one seat is AI but the match is not all-AI (mixed). */
	const someAi = $derived(
		!allAi && Array.from({ length: crew }, (_, i) => i).some((i) => controllers[i] === "ai"),
	);

	/**
	 * Header kicker tracks the two moods that fit the letter-spaced one-line
	 * budget (a mixed "+ AI" variant wrapped to a dangling "RING" on mobile);
	 * the per-mode detail lives in the footer hint below instead.
	 */
	const kicker = $derived(
		allAi ? "Spectator · 28-space orbital ring" : "Hotseat · 28-space orbital ring",
	);
	const footerNote = $derived(
		allAi
			? "Every seat flies itself — no controls to pass."
			: someAi
			  ? "AI pilots fly their own turns — pass controls between the human pilots."
			  : "Pass-and-play: hand the controls over after each turn.",
	);

	/** Colors already claimed by another active pilot (swatches lock out). */
	function takenByOther(colorIdx: number, self: number): boolean {
		for (let i = 0; i < crew; i += 1) {
			if (i !== self && colorSeats[i] === colorIdx) return true;
		}
		return false;
	}

	function buildConfig(): GameConfig {
		const players: SetupPlayer[] = [];
		for (let i = 0; i < crew; i += 1) {
			players.push({
				name: names[i].trim() === "" ? defaultNames[i] : names[i].trim(),
				color: SHIP_COLORS[colorSeats[i]] ?? SHIP_COLORS[i],
				icon: shipIcons[i] ?? "rocket",
				controller: controllers[i],
				aiProfile: profiles[i],
			});
		}
		return {
			players,
			modifiers: { quickStart, turnLimit, hostileTakeover },
		};
	}

	function launch(): void {
		gameStore.startMatch(buildConfig());
	}

	/** Human-readable age of a saved match ("3m ago"). */
	function relativeTime(savedAt: number): string {
		const minutes = Math.max(0, Math.round((Date.now() - savedAt) / 60_000));
		if (minutes < 1) return "just now";
		if (minutes < 60) return `${minutes}m ago`;
		const hours = Math.round(minutes / 60);
		if (hours < 24) return `${hours}h ago`;
		return `${Math.round(hours / 24)}d ago`;
	}
</script>

<main class="setup-screen starfield">
	<div class="setup-wrap">
		<!--
			M4 resume prompt: shown only when a VALID save was recovered at boot.
			Nothing auto-restores — the pilot explicitly chooses Resume or a fresh
			start (which discards the save key immediately).
		-->
		{#if gameStore.resumeCandidate}
			{@const save = gameStore.resumeCandidate}
			<section
				class="resume-card"
				data-testid="resume-prompt"
				aria-label="In-progress mission found"
			>
				<div class="resume-copy">
					<p class="resume-kicker">Signal recovered · in-progress mission</p>
					<p class="resume-title" data-testid="resume-title">
						{save.game.players.map((p) => p.name).join(" vs ")} — Turn
						{save.game.turnCount + 1}
					</p>
					<p class="resume-meta">
						Round {save.game.round + 1} ·
						{save.game.players.filter((p) => !p.isEliminated).length} pilots remaining ·
						saved {relativeTime(save.savedAt)}
					</p>
				</div>
				<div class="resume-actions">
					<Button
						class="resume-resume"
						onclick={gameStore.resumeGame}
						data-testid="resume-button"
					>
						<Rocket class="size-4" aria-hidden="true" />
						Resume Mission
					</Button>
					<Button
						variant="outline"
						class="resume-new"
						onclick={gameStore.discardResume}
						data-testid="resume-new-game"
					>
						Start New Game
					</Button>
				</div>
			</section>
		{/if}

		<Card class="setup-card setup-card--m3">
			<CardHeader class="setup-header">
				<p class="setup-kicker">{kicker}</p>
				<CardTitle class="setup-title">Space Monopoly</CardTitle>
				<CardDescription class="setup-desc">
					Bank Mission Grants at Earth, warp the wormholes, and whatever you do —
					don't feed the Black Hole.
				</CardDescription>
			</CardHeader>

			<CardContent class="setup-body">
				<div>
					<p class="setup-label" id="crew-label">Crew size</p>
					<div class="setup-crew" role="radiogroup" aria-labelledby="crew-label">
						{#each options as count (count)}
							<button
								type="button"
								class="setup-crew-option"
								class:setup-crew-option--on={crew === count}
								role="radio"
								aria-checked={crew === count}
								onclick={() => {
									crew = count;
								}}
								data-testid={`crew-${count}`}
							>
								<span class="setup-crew-count">{count}</span>
								<span class="setup-crew-word">{crewWords[count]}</span>
							</button>
						{/each}
					</div>
				</div>

				<div class="setup-pilots">
					<p class="setup-label" id="pilots-label">Pilots</p>
					{#if allAi}
						<p class="setup-spectator-note" data-testid="spectator-note">
							Spectator match — every seat flies itself. Sit back and watch the
							AI pilots battle for the sector.
						</p>
					{/if}
					{#each Array.from({ length: crew }, (_, i) => i) as id (id)}
						{@const PilotShip = shipIcon(shipIcons[id] ?? "rocket")}
						<div class="setup-pilot" style="--ship: {SHIP_COLORS[colorSeats[id]]}">
							<span class="setup-pilot-seat" aria-hidden="true">
								<PilotShip class="setup-pilot-ship" />
							</span>
							<div class="setup-pilot-fields">
								<label class="setup-name-field">
									<span class="sr-only">Pilot {id + 1} name</span>
									<input
										type="text"
										class="setup-name-input"
										maxlength={12}
										placeholder={defaultNames[id]}
										bind:value={names[id]}
										aria-label={`Pilot ${id + 1} name`}
										data-testid={`name-input-${id}`}
									/>
								</label>
								<div class="setup-pick-row" role="group" aria-label={`Pilot ${id + 1} ship color`}>
									{#each SHIP_COLORS as color, colorIdx (color)}
										<button
											type="button"
											class="setup-swatch"
											class:setup-swatch--on={colorSeats[id] === colorIdx}
											disabled={takenByOther(colorIdx, id)}
											style="--swatch: {color}"
											aria-label={`Pilot ${id + 1} color ${colorIdx + 1}`}
											aria-pressed={colorSeats[id] === colorIdx}
											onclick={() => {
												colorSeats[id] = colorIdx;
											}}
											data-testid={`color-swatch-${id}-${colorIdx}`}
										></button>
									{/each}
								</div>
								<div class="setup-pick-row setup-pick-row--icons" role="group" aria-label={`Pilot ${id + 1} ship icon`}>
									{#each SHIP_ICON_KEYS as key (key)}
										{@const IconGlyph = shipIcon(key)}
										<button
											type="button"
											class="setup-icon-btn"
											class:setup-icon-btn--on={shipIcons[id] === key}
											aria-label={`Pilot ${id + 1} icon ${key}`}
											aria-pressed={shipIcons[id] === key}
											onclick={() => {
												shipIcons[id] = key;
											}}
											data-testid={`icon-${id}-${key}`}
										>
											<IconGlyph class="setup-icon-glyph" />
										</button>
									{/each}
								</div>
								<div class="setup-seat-control" role="group" aria-label={`Pilot ${id + 1} controller`}>
									<div class="setup-controller-toggle">
										<button
											type="button"
											class="setup-controller-btn"
											class:setup-controller-btn--on={controllers[id] === "human"}
											aria-pressed={controllers[id] === "human"}
											onclick={() => {
												controllers[id] = "human";
											}}
											data-testid={`seat-human-${id}`}
										>
											<User class="setup-controller-icon" aria-hidden="true" />
											Human
										</button>
										<button
											type="button"
											class="setup-controller-btn"
											class:setup-controller-btn--on={controllers[id] === "ai"}
											aria-pressed={controllers[id] === "ai"}
											onclick={() => {
												controllers[id] = "ai";
											}}
											data-testid={`seat-ai-${id}`}
										>
											<Bot class="setup-controller-icon" aria-hidden="true" />
											AI Pilot
										</button>
									</div>
									{#if controllers[id] === "ai"}
										<label class="setup-profile-field" title={AI_PROFILE_TIPS[profiles[id]]}>
											<span class="sr-only">Pilot {id + 1} AI strategy</span>
											<select
												class="setup-profile-select"
												value={profiles[id]}
												onchange={(event) => {
													profiles[id] = event.currentTarget.value === "aggressive" ? "aggressive" : "conservative";
												}}
												aria-label={`Pilot ${id + 1} AI strategy`}
												data-testid={`profile-select-${id}`}
											>
												{#each profileOptions as profile (profile)}
													<option value={profile}>{AI_PROFILE_LABELS[profile]}</option>
												{/each}
											</select>
											<span class="setup-profile-tip" data-testid={`profile-tip-${id}`}>
												{AI_PROFILE_TIPS[profiles[id]]}
											</span>
										</label>
									{/if}
								</div>
							</div>
						</div>
					{/each}
				</div>

				<div class="setup-modifiers">
					<p class="setup-label" id="modifiers-label">Fast-Pace Modifiers</p>
					<div class="setup-modifier" role="group" aria-labelledby="modifiers-label">
						<div class="setup-modifier-row">
							<div class="setup-modifier-copy">
								<span class="setup-modifier-name" id="mod-quick-start">Quick Start</span>
								<span class="setup-modifier-desc">Deal 2 random unowned planets to each pilot at launch.</span>
							</div>
							<Switch
								checked={quickStart}
								aria-labelledby="mod-quick-start"
								onCheckedChange={(v) => (quickStart = v)}
								data-testid="modifier-quick-start"
							/>
						</div>
						<div class="setup-modifier-row">
							<div class="setup-modifier-copy">
								<span class="setup-modifier-name" id="mod-turn-limit">Turn Limit</span>
								<span class="setup-modifier-desc">Match ends after 20 rounds — highest net worth wins.</span>
							</div>
							<Switch
								checked={turnLimit}
								aria-labelledby="mod-turn-limit"
								onCheckedChange={(v) => (turnLimit = v)}
								data-testid="modifier-turn-limit"
							/>
						</div>
						<div class="setup-modifier-row">
							<div class="setup-modifier-copy">
								<span class="setup-modifier-name" id="mod-hostile-takeover">Hostile Takeover</span>
								<span class="setup-modifier-desc">Seize a rival's un-upgraded planet for 2× its base price.</span>
							</div>
							<Switch
								checked={hostileTakeover}
								aria-labelledby="mod-hostile-takeover"
								onCheckedChange={(v) => (hostileTakeover = v)}
								data-testid="modifier-hostile-takeover"
							/>
						</div>
					</div>
				</div>
			</CardContent>

			<CardFooter class="setup-footer">
				<Button
					size="lg"
					class={cn("setup-launch")}
					onclick={launch}
					data-testid="launch-button"
				>
					<Rocket class="size-5" aria-hidden="true" />
					Launch Mission
				</Button>
				<Button
					variant="outline"
					size="lg"
					class="setup-help"
					onclick={gameStore.openHelp}
					data-testid="help-button"
				>
					<BookOpen class="size-5" aria-hidden="true" />
					How to play
				</Button>
				<p class="setup-note">{footerNote}</p>
			</CardFooter>
		</Card>
	</div>
</main>