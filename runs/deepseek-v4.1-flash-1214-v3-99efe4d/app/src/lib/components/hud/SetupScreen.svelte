<script lang="ts">
	import {
		BookOpen,
		Orbit,
		Rocket,
		Sparkles,
		Swords,
		Timer,
		Users,
		Zap,
	} from "@lucide/svelte";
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
	import { STARTING_CREDITS } from "$lib/engine/game";
	import { HOSTILE_TAKEOVER_MULTIPLIER, TURN_LIMIT_ROUNDS } from "$lib/engine/modifiers";
	import {
		DEFAULT_AI_PROFILE,
		defaultPlayerSetup,
		MAX_PLAYER_NAME,
	} from "$lib/engine/setup";
	import type {
		AiProfile,
		GameModifiers,
		PlayerSetup,
		SeatController,
		ShipColor,
		ShipIcon,
	} from "$lib/engine/types";
	import GraphicsToggle from "$lib/components/hud/GraphicsToggle.svelte";
	import SetupRosterSeat from "$lib/components/hud/SetupRosterSeat.svelte";
	import { gameStore } from "$lib/stores/game.svelte";
	import "$lib/styles/setup.css";
	import "$lib/styles/setup-roster.css";
	import "$lib/styles/setup-controls.css";

	type PlayerCount = 2 | 3 | 4;

	const COUNTS = [2, 3, 4] as const;

	const MODIFIER_OPTIONS: readonly {
		key: keyof GameModifiers;
		title: string;
		description: string;
		icon: typeof Zap;
	}[] = [
		{
			key: "quickStart",
			title: "Quick Start",
			description: "Deal 2 random unowned planets to every commander at launch — free.",
			icon: Zap,
		},
		{
			key: "turnLimit",
			title: "Turn Limit",
			description: `End after ${TURN_LIMIT_ROUNDS} rounds; highest net worth wins.`,
			icon: Timer,
		},
		{
			key: "hostileTakeover",
			title: "Hostile Takeover",
			description: `Seize a rival's un-upgraded planet on landing for ${HOSTILE_TAKEOVER_MULTIPLIER}× base price.`,
			icon: Swords,
		},
	];

	let playerCount = $state<PlayerCount>(2);
	let setups = $state<PlayerSetup[]>([
		defaultPlayerSetup(0),
		defaultPlayerSetup(1),
		defaultPlayerSetup(2),
		defaultPlayerSetup(3),
	]);
	let modifiers = $state<GameModifiers>({
		quickStart: false,
		turnLimit: false,
		hostileTakeover: false,
	});

	const roster = $derived(Array.from({ length: playerCount }, (_, id) => id));

	const features = [
		{ icon: Orbit, label: "28 Sectors" },
		{ icon: Sparkles, label: "2 Wormholes" },
		{ icon: Zap, label: "1 Black Hole" },
		{ icon: Users, label: "4 Galaxies" },
	] as const;

	function setupFor(id: number): PlayerSetup {
		return setups[id] ?? defaultPlayerSetup(id);
	}

	function displayName(id: number): string {
		const trimmed = setupFor(id).name.trim();
		return trimmed.length > 0 ? trimmed : `Commander ${id + 1}`;
	}

	function onNameInput(id: number, value: string): void {
		const current = setupFor(id);
		setups = setups.map((entry, index) =>
			index === id ? { ...current, name: value.slice(0, MAX_PLAYER_NAME) } : entry,
		);
	}

	function chooseColor(id: number, color: ShipColor): void {
		const current = setupFor(id);
		setups = setups.map((entry, index) => (index === id ? { ...current, color } : entry));
	}

	function chooseIcon(id: number, icon: ShipIcon): void {
		const current = setupFor(id);
		setups = setups.map((entry, index) => (index === id ? { ...current, icon } : entry));
	}

	function chooseController(id: number, controller: SeatController): void {
		const current = setupFor(id);
		const aiProfile = controller === "ai" ? (current.aiProfile ?? DEFAULT_AI_PROFILE) : null;
		setups = setups.map((entry, index) =>
			index === id ? { ...current, controller, aiProfile } : entry,
		);
	}

	function chooseProfile(id: number, aiProfile: AiProfile): void {
		const current = setupFor(id);
		setups = setups.map((entry, index) =>
			index === id ? { ...current, controller: "ai", aiProfile } : entry,
		);
	}

	function toggleModifier(key: keyof GameModifiers): void {
		modifiers = { ...modifiers, [key]: !modifiers[key] };
	}

	function startMatch(): void {
		gameStore.startGame(playerCount, {
			players: roster.map((id) => ({ ...setupFor(id), name: displayName(id) })),
			modifiers: { ...modifiers },
		});
	}
</script>

<main class="setup-screen" data-screen="setup">
	<div class="setup-nebula" aria-hidden="true"></div>
	<div class="orbit-ring orbit-ring-a" aria-hidden="true"></div>
	<div class="orbit-ring orbit-ring-b" aria-hidden="true"></div>

	<div class="setup-content">
		<header class="setup-header">
			<Badge
				variant="outline"
				class="border-sky-400/30 bg-sky-400/10 px-3 py-1 font-mono text-[0.6rem] uppercase tracking-[0.22em] text-sky-200"
			>
				<span class="badge-dot" aria-hidden="true"></span>
				Orbital Command // New Mission
			</Badge>
			<h1 class="setup-title">Space Monopoly</h1>
			<p class="setup-tagline">
				Claim the outer rim. Ride the wormholes. Outrun the Event Horizon.
			</p>
			<div class="setup-header-actions">
				<Button
					variant="outline"
					size="sm"
					class="min-h-12 border-white/15 bg-slate-950/50 px-3.5 text-xs text-slate-200 hover:bg-white/10 hover:text-white"
					onclick={() => gameStore.openHelp()}
					data-testid="help-button"
				>
					<BookOpen class="size-3.5" />
					How to Play
				</Button>
				<GraphicsToggle showLabel="always" />
			</div>
		</header>

		<Card
			class="setup-card w-full overflow-hidden border-white/10 bg-slate-950/80 text-slate-100 shadow-[0_24px_80px_rgba(2,6,23,0.75)] backdrop-blur-xl"
		>
			<CardHeader class="space-y-1 p-4 pb-3">
				<CardTitle class="text-lg font-bold tracking-tight text-white sm:text-xl">
					New Game Setup
				</CardTitle>
				<CardDescription class="mt-1 text-xs text-slate-400 sm:text-sm">
					Pick your crew, customize each ship, and toggle optional fast-pace modifiers.
				</CardDescription>
			</CardHeader>

			<CardContent class="p-4 pt-0">
				<div class="setup-card-grid">
					<div class="setup-roster-column">
						<div
							class="grid grid-cols-3 gap-2 sm:gap-3"
					role="group"
					aria-label="Number of commanders"
				>
							{#each COUNTS as count (count)}
								<button
									type="button"
									class="count-option"
									class:is-selected={playerCount === count}
									aria-pressed={playerCount === count}
									onclick={() => (playerCount = count)}
									data-testid={`player-count-${count}`}
								>
									<span class="count-number">{count}</span>
									<span class="count-label">Commanders</span>
									<span class="count-glow" aria-hidden="true"></span>
								</button>
							{/each}
						</div>

						<div
							class="roster-preview"
							class:count-2={playerCount === 2}
							class:count-3={playerCount === 3}
							class:count-4={playerCount === 4}
							data-testid="roster-preview"
							aria-live="polite"
						>
					{#each roster as id (id)}
						<SetupRosterSeat
							{id}
							setup={setups[id] ?? defaultPlayerSetup(id)}
							{onNameInput}
							onColor={chooseColor}
							onIcon={chooseIcon}
							onController={chooseController}
							onProfile={chooseProfile}
						/>
					{/each}
						</div>
					</div>

					<section class="modifiers-section" aria-label="Optional Fast-Pace Modifiers">
					<div class="modifiers-head">
						<div>
							<p class="modifiers-title">Fast-Pace Modifiers</p>
							<p class="modifiers-sub">Optional — all off by default.</p>
						</div>
						<Badge
							variant="outline"
							class="border-white/10 bg-white/[0.03] font-mono text-[0.55rem] uppercase tracking-[0.14em] text-slate-400"
						>
							{Object.values(modifiers).filter(Boolean).length} active
						</Badge>
					</div>
					<div class="modifier-list">
						{#each MODIFIER_OPTIONS as option (option.key)}
							<div class="modifier-row" class:is-on={modifiers[option.key]}>
								<span class="modifier-icon" aria-hidden="true">
									<option.icon class="size-4" />
								</span>
								<div class="min-w-0 flex-1">
									<p class="modifier-name">{option.title}</p>
									<p class="modifier-desc">{option.description}</p>
								</div>
								<button
									type="button"
									role="switch"
									class="modifier-switch"
									class:is-on={modifiers[option.key]}
									aria-checked={modifiers[option.key]}
									aria-label={option.title}
									onclick={() => toggleModifier(option.key)}
									data-testid={`modifier-${option.key}`}
								>
									<span class="modifier-track" aria-hidden="true">
										<span class="modifier-thumb"></span>
									</span>
								</button>
							</div>
						{/each}
						</div>
					</section>
				</div>
			</CardContent>

			<CardFooter class="flex-col items-stretch gap-2.5 p-4 pt-0">
				<Button
					size="lg"
					class="start-button min-h-14 w-full bg-sky-400 px-5 text-sm font-extrabold uppercase tracking-[0.14em] text-slate-950 shadow-[0_0_36px_rgba(56,189,248,0.34)] hover:bg-sky-300 sm:text-base"
					onclick={startMatch}
					data-testid="start-game"
				>
					<Rocket class="size-5" />
					Start Mission
				</Button>
				<p
					class="text-balance text-center font-mono text-[0.6rem] uppercase tracking-[0.12em] text-slate-400 sm:text-[0.62rem]"
				>
					Hotseat or AI Pilots · +200&nbsp;CR&nbsp;on&nbsp;Earth · {STARTING_CREDITS.toLocaleString("en-US")}&nbsp;CR start
				</p>
			</CardFooter>
		</Card>

		<div class="setup-features">
			{#each features as feature (feature.label)}
				<span class="feature-pill">
					<feature.icon class="size-3" aria-hidden="true" />
					{feature.label}
				</span>
			{/each}
		</div>
	</div>
</main>
