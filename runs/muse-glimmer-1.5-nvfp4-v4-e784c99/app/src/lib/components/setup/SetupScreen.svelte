<script lang="ts">
	import { Button } from "$lib/components/ui/button";
	import { Card, CardContent, CardHeader, CardTitle } from "$lib/components/ui/card";
	import { Switch } from "$lib/components/ui/switch";
	import ShipEmblem from "$lib/components/board/ShipEmblem.svelte";
	import { defaultPlayerConfigs } from "$lib/engine/game";
	import type {
	AiProfileId,
	Controller,
	GameState,
	HullId,
	PlayerConfig,
	SpeedModifiers,
} from "$lib/engine/types";
	import type { LaunchConfig } from "$lib/stores/game.svelte";
	import { BookOpen } from "@lucide/svelte";

	let {
		onLaunch,
		onHelp,
		savedGame = null,
		onResume,
	}: {
		onLaunch: (launch: LaunchConfig) => void;
		onHelp: () => void;
		savedGame?: GameState | null;
		onResume?: () => void;
	} = $props();

	const HULLS: { hull: HullId; label: string }[] = [
		{ hull: "vanguard", label: "Vanguard" },
		{ hull: "cassini", label: "Cassini" },
		{ hull: "helios", label: "Helios" },
		{ hull: "aegis", label: "Aegis" },
	];
	const COLORS = ["#4be1ff", "#ffb84d", "#4fe3a5", "#c59bff", "#ff5c77", "#58b8ff", "#e8534a", "#f29a4b"];

	let playerCount = $state(2);
	// Four backing seats so shrinking then expanding the fleet keeps settings.
	let configs = $state<PlayerConfig[]>(defaultPlayerConfigs(4));
	let modifiers = $state<SpeedModifiers>({ quickStart: false, turnLimit: false, hostileTakeover: false });

	const visibleConfigs = $derived(configs.slice(0, playerCount));

	function setPlayerCount(count: number): void {
		playerCount = count;
	}

	function setController(i: number, controller: Controller): void {
		const config = configs[i];
		if (!config) return;
		configs[i] =
			controller === "ai"
				? { ...config, controller: "ai", aiProfile: config.aiProfile ?? "conservative" }
				: { ...config, controller: "human", aiProfile: null };
	}

	function setProfile(i: number, aiProfile: AiProfileId): void {
		const config = configs[i];
		if (!config) return;
		configs[i] = { ...config, controller: "ai", aiProfile };
	}

	function setAllControllers(controller: Controller): void {
		configs = configs.map((c) =>
			controller === "ai"
				? { ...c, controller: "ai", aiProfile: c.aiProfile ?? "conservative" }
				: { ...c, controller: "human", aiProfile: null },
		);
	}

	const PROFILES: { id: AiProfileId; label: string; hint: string }[] = [
		{
			id: "conservative",
			label: "Conservative",
			hint: "Keeps a 400 CR reserve, buys pair completions, upgrades only when safe, pays Black Hole fuel at once.",
		},
		{
			id: "aggressive",
			label: "Aggressive",
			hint: "Keeps a 150 CR reserve, buys early, upgrades boldly, rolls for doubles in the Black Hole.",
		},
	];

	function hullTaken(hull: HullId, exceptIndex: number): boolean {
		return visibleConfigs.some((c, i) => i !== exceptIndex && c.hull === hull);
	}

	function colorTaken(color: string, exceptIndex: number): boolean {
		return visibleConfigs.some((c, i) => i !== exceptIndex && c.color === color);
	}

	const MODIFIER_ROWS: { key: keyof SpeedModifiers; label: string; hint: string; testid: string }[] = [
		{ key: "quickStart", label: "Quick Start", hint: "Deal 2 random properties to each player, free.", testid: "modifier-quick-start" },
		{ key: "turnLimit", label: "Turn Limit", hint: "End after 20 rounds; highest net worth wins.", testid: "modifier-turn-limit" },
		{ key: "hostileTakeover", label: "Hostile Takeover", hint: "Seize an opponent's un-upgraded property for 2× price.", testid: "modifier-hostile-takeover" },
	];
</script>

<main class="setup-root">
	<div class="setup-frame">
		<header class="text-center">
			<p class="micro-label">Cassini Telemetry · Orbital Flight Deck</p>
			<h1 class="font-display text-3xl font-bold tracking-[0.12em] sm:text-5xl">SPACE MONOPOLY</h1>
			<p class="mt-1 font-mono text-xs tracking-[0.2em] text-muted-foreground">MISSION BRIEFING &amp; FLEET CONFIGURATION</p>
		</header>

		{#if savedGame && onResume}
			<Card class="resume-card">
				<CardHeader><CardTitle class="font-display tracking-widest">SAVED MISSION FOUND</CardTitle></CardHeader>
				<CardContent class="flex flex-col gap-3">
					<p class="font-mono text-xs leading-5 text-muted-foreground">
						Round {savedGame.round} · {savedGame.players.length} commanders ·
						{savedGame.players[savedGame.currentPlayerIndex]?.name ?? "—"} to act.
						Progress was auto-saved locally.
					</p>
					<Button class="min-h-12 w-full font-display text-base font-bold tracking-[0.2em]" data-testid="resume-game" onclick={onResume}>
						RESUME GAME
					</Button>
					<p class="text-center font-mono text-[11px] tracking-widest text-muted-foreground">
						or configure a new fleet below
					</p>
				</CardContent>
			</Card>
		{/if}

		<Card>
			<CardHeader><CardTitle class="font-display tracking-widest">SELECT FLEET SIZE</CardTitle></CardHeader>
			<CardContent class="flex flex-col gap-4">
				<div class="grid grid-cols-3 gap-2" role="group" aria-label="Number of players">
					{#each [2, 3, 4] as count (count)}
						<Button variant={playerCount === count ? "default" : "outline"} class="min-h-11 font-mono text-base font-bold" aria-pressed={playerCount === count} onclick={() => setPlayerCount(count)}>
							{count} PLAYERS
						</Button>
					{/each}
				</div>

				<div class="flex gap-2" role="group" aria-label="Quick-set all seats">
					<Button variant="outline" class="min-h-11 flex-1 font-mono text-xs" data-testid="all-human" onclick={() => setAllControllers("human")}>ALL HUMAN</Button>
					<Button variant="outline" class="min-h-11 flex-1 font-mono text-xs" data-testid="all-ai" onclick={() => setAllControllers("ai")}>ALL AI</Button>
				</div>

				<ul class="flex flex-col gap-3" aria-label="Fleet seats">
					{#each visibleConfigs as config, i (i)}
						<li class="seat">
							<div class="flex items-center gap-3">
								<ShipEmblem hull={config.hull} color={config.color} size={36} />
								<input
									class="name-input"
									data-testid="player-name-{i}"
									aria-label="Player {i + 1} callsign"
									placeholder="CALLSIGN"
									value={config.name}
									oninput={(e) => (configs[i] = { ...config, name: e.currentTarget.value })}
								/>
								<span class="ml-auto h-3 w-3 shrink-0 rounded-full" style="background: {config.color}"></span>
							</div>
							<div class="flex flex-col gap-1">
							<div class="flex gap-1.5" role="group" aria-label="Controller for player {i + 1}">
								<Button
									variant={(config.controller ?? "human") === "human" ? "default" : "outline"}
									class="min-h-11 flex-1 font-mono text-xs"
									data-testid="seat-controller-{i}-human"
									aria-pressed={(config.controller ?? "human") === "human"}
									onclick={() => setController(i, "human")}
								>
									HUMAN
								</Button>
								<Button
									variant={config.controller === "ai" ? "default" : "outline"}
									class="min-h-11 flex-1 font-mono text-xs"
									data-testid="seat-controller-{i}"
									aria-pressed={config.controller === "ai"}
									aria-label="Player {i + 1} as AI Pilot"
									onclick={() => setController(i, "ai")}
								>
									AI PILOT
								</Button>
							</div>
							{#if config.controller === "ai"}
								<div class="flex flex-col gap-1.5" role="group" aria-label="AI strategy for player {i + 1}">
									{#each PROFILES as profile (profile.id)}
										<Button
											variant={config.aiProfile === profile.id ? "default" : "outline"}
											class="min-h-11 w-full font-mono text-xs"
											data-testid="seat-profile-{i}-{profile.id}"
											aria-pressed={config.aiProfile === profile.id}
											onclick={() => setProfile(i, profile.id)}
										>
											{profile.label}
										</Button>
										{/each}
										<p class="font-mono text-[11px] leading-4 text-muted-foreground">
											{#each PROFILES as profile (profile.id)}{#if config.aiProfile === profile.id}{profile.hint}{/if}{/each}
										</p>
								</div>
							{/if}
						</div>
						<div class="flex flex-wrap gap-1.5" role="group" aria-label="Hull for player {i + 1}">
								{#each HULLS as h (h.hull)}
									<Button
										variant={config.hull === h.hull ? "default" : "outline"}
										class="min-h-11 flex-1 font-mono text-xs"
										disabled={hullTaken(h.hull, i)}
										aria-pressed={config.hull === h.hull}
										onclick={() => (configs[i] = { ...config, hull: h.hull })}
									>
										{h.label}
									</Button>
								{/each}
							</div>
							<div class="flex flex-wrap gap-1.5" role="group" aria-label="Livery color for player {i + 1}">
								{#each COLORS as color (color)}
									<button
										type="button"
										class="swatch"
										aria-label="Color {color} for player {i + 1}"
										aria-pressed={config.color === color}
										disabled={colorTaken(color, i)}
										style="background: {color}"
										onclick={() => (configs[i] = { ...config, color })}
									></button>
								{/each}
							</div>
						</li>
					{/each}
				</ul>

				<div class="flex flex-col gap-2" aria-label="Fast-Pace Modifiers">
					<p class="micro-label">Fast-Pace Modifiers — all off by default</p>
					{#each MODIFIER_ROWS as row (row.key)}
						<div class="flex items-center gap-3 rounded-md border border-border bg-muted/40 px-3 py-2">
							<div class="min-w-0 flex-1">
								<p class="font-display text-sm font-semibold tracking-wide">{row.label}</p>
								<p class="font-mono text-[11px] text-muted-foreground">{row.hint}</p>
							</div>
							<Switch
								class="h-12 w-12"
								data-testid={row.testid}
								aria-label={row.label}
								checked={modifiers[row.key]}
								onCheckedChange={(checked: boolean) => (modifiers[row.key] = checked)}
							/>
						</div>
					{/each}
				</div>

				<p class="font-mono text-[11px] leading-5 text-muted-foreground">
					28-sector orbital ring · Earth grant +200 CR · Wormholes 7 ↔ 21 · Black Hole at 14. Hotseat play: pass the console to the next commander — or hand a seat to an AI Pilot and watch it fly.
				</p>

				<Button class="min-h-12 w-full font-display text-lg font-bold tracking-[0.2em]" onclick={() => onLaunch({ configs: visibleConfigs, modifiers })}>
					LAUNCH MISSION
				</Button>
				<Button variant="outline" class="min-h-11 w-full font-display tracking-widest" data-testid="setup-help" onclick={onHelp}>
					<BookOpen size={16} /> FLIGHT MANUAL
				</Button>
			</CardContent>
		</Card>
	</div>
</main>

<style>
	.setup-root {
		min-height: 100dvh;
		overflow-y: auto;
		display: grid;
		place-items: start center;
		padding: 16px;
		background:
			radial-gradient(ellipse 55% 35% at 50% 0%, rgba(143, 123, 255, 0.12), transparent 60%),
			radial-gradient(ellipse 50% 40% at 50% 110%, rgba(75, 225, 255, 0.08), transparent 60%),
			var(--background);
	}
	.setup-frame {
		width: min(100%, 640px);
		display: flex;
		flex-direction: column;
		gap: 16px;
	}
	/* Chunky probe-friendly switch: keep a visible knob travel inside the 48px track. */
	.setup-root :global([role="switch"] > span) {
		width: 32px;
		height: 32px;
	}
	.setup-root :global([role="switch"][data-state="checked"] > span) {
		transform: translateX(12px);
	}
	.setup-root :global([role="switch"][data-state="unchecked"] > span) {
		transform: translateX(0);
	}
	.setup-root::before {
		content: "";
		position: fixed;
		inset: 0;
		pointer-events: none;
		background-image:
			linear-gradient(rgba(75, 225, 255, 0.045) 1px, transparent 1px),
			linear-gradient(90deg, rgba(75, 225, 255, 0.045) 1px, transparent 1px);
		background-size: 44px 44px;
		mask-image: radial-gradient(ellipse 70% 60% at 50% 45%, black, transparent 75%);
	}
	.micro-label {
		font-family: var(--font-mono);
		font-size: 10px;
		letter-spacing: 0.2em;
		text-transform: uppercase;
		color: var(--micro-foreground);
	}
	.seat {
		display: flex;
		flex-direction: column;
		gap: 8px;
		border: 1px solid var(--border);
		border-radius: 8px;
		background: rgba(16, 25, 43, 0.5);
		padding: 10px;
	}
	.name-input {
		min-width: 0;
		flex: 1;
		min-height: 44px;
		border: 1px solid var(--border-strong);
		border-radius: 6px;
		background: var(--card);
		padding: 8px 10px;
		font-family: var(--font-mono);
		font-size: 13px;
		font-weight: 700;
		letter-spacing: 0.08em;
		color: var(--foreground);
	}
	.swatch {
		width: 44px;
		height: 44px;
		min-width: 44px;
		border-radius: 50%;
		border: 2px solid transparent;
		cursor: pointer;
	}
	.swatch[aria-pressed="true"] {
		border-color: var(--foreground);
		box-shadow: 0 0 0 2px var(--background), 0 0 0 4px var(--foreground);
	}
	.swatch:disabled {
		opacity: 0.25;
		cursor: not-allowed;
	}
</style>
