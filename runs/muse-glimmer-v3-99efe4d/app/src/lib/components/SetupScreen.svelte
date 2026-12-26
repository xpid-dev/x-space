<script lang="ts">
	import { Badge } from "$lib/components/ui/badge";
	import { Button } from "$lib/components/ui/button";
	import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "$lib/components/ui/card";
	import { Switch } from "$lib/components/ui/switch";
	import {
		AI_PROFILES,
		defaultPlayerConfig,
		SHIP_COLORS,
		SHIP_ICONS,
		type AiProfileId,
		type ControllerType,
		type GameModifiers,
		type PlayerConfig,
	} from "$lib/engine/setup";
	import type { GameState } from "$lib/engine/types";
	import { cn } from "$lib/utils";
	import { CircleHelp, History, Rocket, Users, Zap } from "@lucide/svelte";

	export interface SetupConfig {
		playerCount: 2 | 3 | 4;
		players: PlayerConfig[];
		modifiers: GameModifiers;
	}

	interface Props {
		/** Bindable draft state, owned by +page so it survives unmounting
		 *  when Help opens from Setup (see QA-1). */
		playerCount?: 2 | 3 | 4;
		configs?: PlayerConfig[];
		modifiers?: GameModifiers;
		onStart: (config: SetupConfig) => void;
		onHelp: () => void;
		/** In-progress saved match offered for resume, if any. */
		saved?: GameState | null;
		onResume?: () => void;
		onDiscardSave?: () => void;
	}

	let {
		playerCount = $bindable<2 | 3 | 4>(2),
		configs = $bindable<PlayerConfig[]>(Array.from({ length: 4 }, (_, i) => defaultPlayerConfig(i))),
		modifiers = $bindable<GameModifiers>({ quickStart: false, turnLimit: false, hostileTakeover: false }),
		onStart,
		onHelp,
		saved = null,
		onResume,
		onDiscardSave,
	}: Props = $props();

	const savedActive = $derived(saved ? saved.players[saved.currentPlayerIndex] : undefined);

	const MODIFIER_ROWS: { key: keyof GameModifiers; title: string; description: string }[] = [
		{ key: "quickStart", title: "Quick Start", description: "Deal 2 random unowned properties free to each player." },
		{ key: "turnLimit", title: "Turn Limit", description: "End after 20 rounds; highest net worth wins." },
		{ key: "hostileTakeover", title: "Hostile Takeover", description: "Buy a rival's un-upgraded planet for 2× price." },
	];

	function updateConfig(id: number, patch: Partial<PlayerConfig>) {
		configs = configs.map((c, i) => (i === id ? { ...c, ...patch } : c));
	}

	function setController(id: number, controller: ControllerType) {
		updateConfig(id, {
			controller,
			aiProfile: controller === "ai" ? (configs[id]?.aiProfile ?? "conservative") : null,
		});
	}

	function setProfile(id: number, aiProfile: AiProfileId) {
		updateConfig(id, { aiProfile });
	}
</script>

<!-- Document-flow scroll: a fixed h-dvh + overflow-y-auto main traps
     scrolling inside the card and leaves document.scrollHeight ==
     innerHeight, so window scrolling / touch swipe on the page body
     never reaches Launch Match. Let the page itself scroll instead. -->
<main data-testid="setup-screen" class="min-h-dvh w-full bg-[radial-gradient(ellipse_at_top,#13203d_0%,#05070f_65%)] p-4 pb-6">
	<Card class="mx-auto w-full max-w-2xl border-primary/25 bg-card/90 backdrop-blur sm:max-w-3xl">
		<CardHeader class="items-center pt-4 pb-0 text-center sm:pt-5">
			<div class="mb-2 flex items-center gap-2 text-primary">
				<Rocket class="h-7 w-7" />
				<span class="text-xs font-bold tracking-[0.35em] uppercase">Hotseat · 28 spaces</span>
			</div>
			<CardTitle class="text-2xl font-black tracking-tight sm:text-3xl">SPACE MONOPOLY</CardTitle>
			<CardDescription class="text-sm">
				Loop the galaxy, warp through wormholes, and don't get swallowed by the Black Hole.
			</CardDescription>
		</CardHeader>
		<CardContent class="flex flex-col gap-3 p-4 sm:gap-4 sm:p-6">
			{#if saved && onResume && onDiscardSave}
				<div class="rounded-xl border border-primary/40 bg-primary/10 p-4">
					<p class="mb-1 flex items-center gap-2 text-sm font-bold">
						<History class="h-4 w-4 text-primary" /> Match in progress
					</p>
					<p class="mb-3 text-xs leading-relaxed text-muted-foreground">
						{saved.players.length} captains · Round {saved.round} · {savedActive?.name ?? "?"} to move
						with ¢{savedActive?.credits ?? 0} on space {savedActive?.position ?? 0}. Your exact
						position, treasury, and property ownership were auto-saved.
					</p>
					<div class="flex flex-col gap-2 sm:flex-row">
						<Button class="min-h-11 flex-1" onclick={onResume}>Resume Game</Button>
						<Button variant="secondary" class="min-h-11 flex-1" onclick={onDiscardSave}>Start New Game</Button>
					</div>
				</div>
			{/if}
			<div>
				<p class="mb-2 flex items-center gap-2 text-sm font-semibold">
					<Users class="h-4 w-4 text-primary" /> How many captains?
				</p>
				<div class="grid grid-cols-3 gap-2" role="group" aria-label="Player count">
					{#each [2, 3, 4] as count (count)}
						<button
							type="button"
							aria-pressed={playerCount === count}
							onclick={() => (playerCount = count as 2 | 3 | 4)}
							class={cn(
								"min-h-11 rounded-lg border font-mono text-lg font-bold transition-colors",
								playerCount === count
									? "border-primary bg-primary text-primary-foreground"
									: "border-border bg-background/60 hover:bg-accent",
							)}
						>
							{count}
						</button>
					{/each}
				</div>
			</div>

			<div class="grid gap-3 sm:grid-cols-2">
				{#each configs.slice(0, playerCount) as config, id (id)}
					<div class="rounded-xl border border-border bg-background/50 p-2">
						<div class="mb-2 flex items-center gap-2">
							<span class="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-2 border-background text-sm font-black text-black shadow" style="background-color: {config.color};">
								{config.name.trim().charAt(0).toUpperCase() || "?"}
							</span>
							<label class="sr-only" for="player-name-{id}">Player {id + 1} name</label>
							<input
								id="player-name-{id}"
								type="text"
								maxlength="16"
								placeholder={defaultPlayerConfig(id).name}
								value={config.name}
								oninput={(e) => updateConfig(id, { name: e.currentTarget.value })}
								class="min-h-11 min-w-0 flex-1 rounded-lg border border-input bg-background px-3 text-sm font-semibold outline-none focus:ring-2 focus:ring-ring"
							/>
							<Badge style="background-color: {config.color}; color: #000;">{config.name.trim() || defaultPlayerConfig(id).name}</Badge>
							{#if config.controller === "ai"}<Badge variant="secondary">🤖 AI Pilot</Badge>{/if}
						</div>
						<div class="flex flex-wrap items-center gap-2" role="group" aria-label="Controller for player {id + 1}">
							<button
								type="button"
								aria-label="Human for player {id + 1}"
								aria-pressed={config.controller === "human"}
								onclick={() => setController(id, "human")}
								class={cn("min-h-11 rounded-lg border px-3 font-semibold text-sm transition-colors", config.controller === "human" ? "border-primary bg-primary text-primary-foreground" : "border-border bg-background/60 hover:bg-accent")}
							>Human</button>
							<button
								type="button"
								aria-label="AI Pilot for player {id + 1}"
								aria-pressed={config.controller === "ai"}
								onclick={() => setController(id, "ai")}
								class={cn("min-h-11 rounded-lg border px-3 font-semibold text-sm transition-colors", config.controller === "ai" ? "border-primary bg-primary text-primary-foreground" : "border-border bg-background/60 hover:bg-accent")}
							>🤖 AI Pilot</button>
							{#if config.controller === "ai"}
								<div class="flex flex-wrap gap-1.5" role="group" aria-label="AI strategy for player {id + 1}">
									{#each AI_PROFILES as profile (profile.id)}
										<button
											type="button"
											aria-label="{profile.label} for player {id + 1}"
											aria-pressed={config.aiProfile === profile.id}
											title={profile.description}
											onclick={() => setProfile(id, profile.id)}
											class={cn("min-h-11 rounded-lg border px-3 text-sm font-semibold transition-colors", config.aiProfile === profile.id ? "border-primary bg-primary/20" : "border-border bg-background/60 hover:bg-accent")}
											>{profile.label}</button>
										{/each}
									</div>
								<p class="w-full text-xs leading-relaxed text-muted-foreground">{AI_PROFILES.find((p) => p.id === config.aiProfile)?.description}</p>
								{/if}
						</div>
						<div class="flex flex-wrap items-center gap-x-3 gap-y-2">
							<span class="text-xs font-semibold text-muted-foreground">Ship</span>
							<div class="flex flex-wrap gap-1.5" role="group" aria-label="Ship color for player {id + 1}">
								{#each SHIP_COLORS as color (color.id)}
									<button
										type="button"
										aria-label={color.label}
										aria-pressed={config.color === color.hex}
										onclick={() => updateConfig(id, { color: color.hex })}
										class={cn("h-11 w-11 rounded-full border-2 transition-transform hover:scale-110 sm:h-9 sm:w-9", config.color === color.hex ? "border-white ring-2 ring-white/60" : "border-background/60")}
										style="background-color: {color.hex};"
									></button>
								{/each}
							</div>
							<div class="flex flex-wrap gap-1.5" role="group" aria-label="Ship icon for player {id + 1}">
								{#each SHIP_ICONS as icon (icon.id)}
									<button
										type="button"
										aria-label={icon.label}
										aria-pressed={config.icon === icon.id}
										onclick={() => updateConfig(id, { icon: icon.id })}
										class={cn("flex h-11 w-11 items-center justify-center rounded-lg border text-base transition-colors sm:h-9 sm:w-9", config.icon === icon.id ? "border-primary bg-primary/20" : "border-border bg-background/60 hover:bg-accent")}
									>
										{icon.glyph}
									</button>
								{/each}
							</div>
						</div>
					</div>
				{/each}
			</div>

			<div class="flex flex-col gap-2">
				<p class="flex items-center gap-2 text-sm font-semibold">
					<Zap class="h-4 w-4 text-amber-300" /> Fast-Pace Modifiers <span class="text-xs font-normal text-muted-foreground">(all off by default)</span>
				</p>
				<!-- Modifiers keep a single stacked column on phones (44px rows)
				     but lay out in three columns on wider screens so the Launch
				     button stays close to the fold with 4 captains. -->
				<div class="grid gap-2 sm:grid-cols-3">
				{#each MODIFIER_ROWS as row (row.key)}
					<label class="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg border border-border bg-background/50 px-3 py-2">
						<span class="min-w-0 flex-1">
							<span class="block text-sm font-semibold">{row.title}</span>
							<span class="block text-xs text-muted-foreground">{row.description}</span>
						</span>
						<Switch bind:checked={modifiers[row.key]} aria-label={row.title} />
					</label>
				{/each}
				</div>
			</div>

			<Button size="lg" class="min-h-12 w-full text-base font-bold" onclick={() => onStart({ playerCount, players: configs.slice(0, playerCount), modifiers })}>
				<Rocket class="h-5 w-5" /> Launch Match
			</Button>
			<Button variant="secondary" size="lg" class="min-h-12 w-full" onclick={onHelp}>
				<CircleHelp class="h-5 w-5" /> How to Play
			</Button>

			<p class="text-center text-xs leading-relaxed text-muted-foreground">
				Pass one device between players. Pass Earth for ¢200 · Wormholes warp 14 spaces ·
				Black Hole: roll doubles or pay ¢50 fuel.
			</p>
		</CardContent>
	</Card>
</main>
