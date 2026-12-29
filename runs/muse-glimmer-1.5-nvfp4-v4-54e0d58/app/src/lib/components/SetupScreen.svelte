<script lang="ts">
	import { Bot, Compass, HelpCircle, Orbit, Radar, Rocket, Satellite, Star, User, Users, Zap } from '@lucide/svelte';
	import { AI_PROFILE_IDS, DEFAULT_PLAYERS, PLAYER_COLORS, SHIP_ICONS, type PlayerConfig } from '$lib/engine/players';
	import { AI_PROFILES } from '$lib/engine/ai';
	import type { ShipIcon, SpeedModifiers } from '$lib/engine/types';
	import { Button } from '$lib/components/ui/button';
	import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '$lib/components/ui/card';
	import { Switch } from '$lib/components/ui/switch';
	import GraphicsToggle from '$lib/components/graphics/GraphicsToggle.svelte';
	import HelpScreen from './HelpScreen.svelte';
	import type { GameState } from '$lib/engine/types';
	import { History, Play } from '@lucide/svelte';

	export interface SetupConfig {
		playerCount: 2 | 3 | 4;
		players: PlayerConfig[];
		modifiers: SpeedModifiers;
	}

	interface Props {
		onStart: (config: SetupConfig) => void;
		startError?: string | null;
		savedGame?: GameState | null;
		onResume?: () => void;
	}

	let { onStart, startError = null, savedGame = null, onResume }: Props = $props();
	let showResume = $state(false);
	$effect.pre(() => {
		if (savedGame) showResume = true;
	});

	const ICONS: Record<ShipIcon, typeof Rocket> = {
		rocket: Rocket,
		satellite: Satellite,
		orbit: Orbit,
		star: Star,
		radar: Radar,
		compass: Compass,
	};

	let count: 2 | 3 | 4 = $state(2);
	let drafts: PlayerConfig[] = $state(DEFAULT_PLAYERS.map((p) => ({ ...p, controller: 'human' as const })));

	function setController(index: number, controller: 'human' | 'ai') {
		const draft = drafts[index];
		if (!draft) return;
		draft.controller = controller;
		if (controller === 'human') draft.aiProfile = undefined;
		else if (!draft.aiProfile) draft.aiProfile = 'conservative';
	}
	let modifiers: SpeedModifiers = $state({
		quickStart: false,
		turnLimit: false,
		hostileTakeover: false,
	});
	let showHelp = $state(false);

	let canStart = $derived.by(() => {
		const names = drafts.slice(0, count).map((d) => d.name.trim().toLowerCase());
		return names.every((name) => name.length > 0) && new Set(names).size === names.length;
	});

	function colorUsedByOther(index: number, color: string): boolean {
		return drafts.slice(0, count).some((d, i) => i !== index && d.color === color);
	}
	function iconUsedByOther(index: number, icon: ShipIcon): boolean {
		return drafts.slice(0, count).some((d, i) => i !== index && d.icon === icon);
	}

	function start() {
		onStart({
			playerCount: count,
			players: drafts
				.slice(0, count)
				.map((d) => ({
					name: d.name.trim(),
					color: d.color,
					icon: d.icon,
					controller: d.controller ?? 'human',
					...(d.controller === 'ai' ? { aiProfile: d.aiProfile ?? 'conservative' } : {}),
				})),
			modifiers: { ...modifiers },
		});
	}
</script>

<div class="flex min-h-dvh items-center justify-center overflow-x-clip bg-[radial-gradient(ellipse_at_top,#12304d_0%,#020617_60%)] p-4">
	<Card class="w-full max-w-lg border-cyan-300/20 bg-slate-950/85 shadow-[0_0_60px_rgba(34,211,238,0.15)]">
		<CardHeader class="text-center">
			<div class="mx-auto mb-2 flex h-14 w-14 items-center justify-center rounded-full border border-cyan-300/40 bg-cyan-400/10">
				<Rocket class="h-7 w-7 text-cyan-300" />
			</div>
			<CardTitle class="text-3xl font-black tracking-tight text-white">SPACE <span class="text-cyan-300">MONOPOLY</span></CardTitle>
			<CardDescription>Hotseat fleet command for 2–4 captains. 28 spaces, wormholes, and one very hungry Black Hole.</CardDescription>
		</CardHeader>
		<CardContent class="flex flex-col gap-5">
			{#if showResume && savedGame}
				<div class="flex flex-col gap-3 rounded-lg border border-cyan-300/40 bg-cyan-400/10 p-3" data-testid="resume-prompt">
					<p class="flex items-center gap-2 text-sm font-bold text-cyan-100">
						<History class="h-4 w-4" /> Match in progress
					</p>
					<p class="text-xs text-slate-300">
						{savedGame.players.map((p) => p.name).join(' vs ')} · Round {savedGame.round} ·
						{savedGame.players[savedGame.currentPlayerIndex]?.name}'s turn
						{#if savedGame.pendingAction} · decision pending{/if}
					</p>
					<Button class="min-h-12 w-full text-base font-bold" data-testid="resume-game" onclick={() => onResume?.()}>
						<Play class="mr-2 h-5 w-5" /> Resume Game
					</Button>
					<Button variant="outline" class="min-h-11 w-full" data-testid="start-new-game" onclick={() => (showResume = false)}>
						Start New Game
					</Button>
				</div>
			{/if}
			<fieldset>
				<legend class="mb-2 flex items-center gap-2 text-sm font-semibold text-slate-200">
					<Users class="h-4 w-4 text-cyan-300" /> How many captains?
				</legend>
				<div class="grid grid-cols-3 gap-2" role="group" aria-label="Player count">
					{#each [2, 3, 4] as n (n)}
						<Button
							variant={count === n ? 'default' : 'outline'}
							class="min-h-11 text-base"
							aria-pressed={count === n}
							onclick={() => (count = n as 2 | 3 | 4)}
						>
							{n}
						</Button>
					{/each}
				</div>
			</fieldset>

			<fieldset class="flex flex-col gap-3">
				<legend class="mb-1 text-sm font-semibold text-slate-200">Captains</legend>
				{#each drafts.slice(0, count) as draft, i (i)}
					<div class="flex flex-col gap-2 rounded-lg border border-slate-800 bg-slate-900/70 px-3 py-3">
						<div class="flex items-center gap-2">
							<span class="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-xs font-black text-slate-950" style="background-color: {draft.color}">{i + 1}</span>
							<label class="sr-only" for="player-name-{i}">Captain {i + 1} name</label>
							<input
								id="player-name-{i}"
								bind:value={draft.name}
								data-testid="player-name-{i}"
								class="min-h-11 min-w-0 flex-1 rounded-md border border-slate-700 bg-slate-950 px-3 text-sm font-semibold text-white placeholder:text-slate-500 focus:border-cyan-300 focus:outline-none"
								placeholder="Captain {i + 1}"
								maxlength="20"
							/>
							<span class="shrink-0 text-xs text-slate-400">1500 CR · Earth</span>
						</div>
						<div class="grid grid-cols-2 gap-1.5" role="group" aria-label="Controller for captain {i + 1}">
							<Button
									variant={draft.controller !== 'ai' ? 'default' : 'outline'}
									size="sm"
									class="min-h-11"
									aria-pressed={draft.controller !== 'ai'}
									data-testid="controller-{i}-human"
									onclick={() => setController(i, 'human')}
								>
									<User class="mr-1 h-4 w-4" /> Human
								</Button>
								<Button
									variant={draft.controller === 'ai' ? 'default' : 'outline'}
									size="sm"
									class="min-h-11"
									aria-pressed={draft.controller === 'ai'}
									data-testid="controller-{i}-ai"
									onclick={() => setController(i, 'ai')}
								>
									<Bot class="mr-1 h-4 w-4" /> AI Pilot
								</Button>
						</div>
						{#if draft.controller === 'ai'}
							<div class="flex flex-col gap-1.5" aria-label="AI strategy for captain {i + 1}">
								{#each AI_PROFILE_IDS as profileId (profileId)}
									{@const profile = AI_PROFILES[profileId]}
									<button
											type="button"
											class="min-h-11 rounded-md border px-3 py-2 text-left transition-colors {draft.aiProfile === profileId ? 'border-cyan-300 bg-cyan-400/10' : 'border-slate-700 bg-slate-950 hover:border-slate-500'}"
											aria-pressed={draft.aiProfile === profileId}
											data-testid="profile-{i}-{profileId}"
											aria-label="{profile.label} strategy: {profile.description}"
											title={profile.description}
											onclick={() => (draft.aiProfile = profileId)}
										>
											<span class="block text-sm font-semibold text-slate-100">{profile.label}</span>
											<span class="block text-xs text-slate-400">{profile.description}</span>
										</button>
									{/each}
							</div>
						{/if}
						<div class="flex flex-wrap items-center gap-1.5" aria-label="Ship color for captain {i + 1}">
							{#each PLAYER_COLORS as color, ci (color)}
								<button
									type="button"
									data-testid="color-{i}-{ci}"
									aria-label="Color {color} for captain {i + 1}"
									aria-pressed={draft.color === color}
									disabled={colorUsedByOther(i, color)}
									class="h-11 w-11 rounded-full border-2 transition-transform hover:scale-110 disabled:cursor-not-allowed disabled:opacity-25 {draft.color === color ? 'border-white scale-110' : 'border-white/20'}"
									style="background-color: {color}"
									onclick={() => (draft.color = color)}
								></button>
							{/each}
						</div>
						<div class="flex flex-wrap items-center gap-1.5" aria-label="Ship icon for captain {i + 1}">
							{#each SHIP_ICONS as icon (icon)}
								{@const Icon = ICONS[icon]}
								<Button
									type="button"
									variant={draft.icon === icon ? 'default' : 'outline'}
									size="sm"
									data-testid="icon-{i}-{icon}"
									aria-label="{icon} icon for captain {i + 1}"
									aria-pressed={draft.icon === icon}
									disabled={iconUsedByOther(i, icon)}
									class="min-h-11 min-w-11"
									onclick={() => (draft.icon = icon)}
								>
									<Icon class="h-4 w-4" />
								</Button>
							{/each}
						</div>
					</div>
				{/each}
			</fieldset>

			<fieldset class="flex flex-col gap-3">
				<legend class="mb-1 flex items-center gap-2 text-sm font-semibold text-slate-200">
					<Zap class="h-4 w-4 text-amber-300" /> Fast-Pace Modifiers <span class="font-normal text-slate-400">(all off by default)</span>
				</legend>
				<div class="flex items-start justify-between gap-3 rounded-lg border border-slate-800 bg-slate-900/70 px-3 py-2">
					<div>
						<p class="text-sm font-semibold text-slate-100">Quick Start</p>
						<p class="text-xs text-slate-400">Deal 2 random properties to each captain free at launch.</p>
					</div>
					<Switch bind:checked={modifiers.quickStart} data-testid="modifier-quick-start" aria-label="Quick Start" />
				</div>
				<div class="flex items-start justify-between gap-3 rounded-lg border border-slate-800 bg-slate-900/70 px-3 py-2">
					<div>
						<p class="text-sm font-semibold text-slate-100">Turn Limit</p>
						<p class="text-xs text-slate-400">End after 20 rounds; highest net worth (credits + property value) wins.</p>
					</div>
					<Switch bind:checked={modifiers.turnLimit} data-testid="modifier-turn-limit" aria-label="Turn Limit" />
				</div>
				<div class="flex items-start justify-between gap-3 rounded-lg border border-slate-800 bg-slate-900/70 px-3 py-2">
					<div>
						<p class="text-sm font-semibold text-slate-100">Hostile Takeover</p>
						<p class="text-xs text-slate-400">Landing on an opponent's un-upgraded planet offers a buyout at 2× price. Passing owes no rent.</p>
					</div>
					<Switch bind:checked={modifiers.hostileTakeover} data-testid="modifier-hostile-takeover" aria-label="Hostile Takeover" />
				</div>
			</fieldset>

			{#if startError}
				<p role="alert" data-testid="start-error" class="rounded-md border border-red-400/40 bg-red-950/50 px-3 py-2 text-center text-sm font-semibold text-red-200">{startError}</p>
			{/if}
			<Button class="min-h-12 w-full text-base font-bold" data-testid="start-match" disabled={!canStart} onclick={start}>
				<Rocket class="mr-2 h-5 w-5" /> Launch Match
			</Button>
			<div class="rounded-lg border border-slate-800 bg-slate-900/70 px-3 py-2">
				<GraphicsToggle />
			</div>
			<Button variant="outline" class="min-h-11 w-full" data-testid="help-from-setup" onclick={() => (showHelp = true)}>
				<HelpCircle class="mr-2 h-4 w-4 text-cyan-300" /> How to Play
			</Button>
			<p class="text-center text-xs text-slate-400">Pass and play on one screen. Roll, warp, dodge the Black Hole, race the Moon.</p>
		</CardContent>
	</Card>
</div>

{#if showHelp}
	<HelpScreen onClose={() => (showHelp = false)} />
{/if}
