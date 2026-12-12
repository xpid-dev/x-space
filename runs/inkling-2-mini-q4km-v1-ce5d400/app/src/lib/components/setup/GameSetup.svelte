<script lang="ts">
	import ShipIcon from '$lib/components/ShipIcon.svelte';
	import { Button } from '$lib/components/ui/button';
	import { Switch } from '$lib/components/ui/switch';
	import { DEFAULT_SPEED_MODIFIERS, PLAYER_COLORS, PLAYER_ICONS } from '$lib/engine/game';
	import type { SpeedModifiers, PlayerCount } from '$lib/engine/types';
	import {
		Rocket,
		Zap,
		Timer,
		Swords,
		X,
		Rocket as RocketMark,
	} from '@lucide/svelte';
	import { cn } from '$lib/utils';

	let {
		onStart,
		onCancel,
	}: {
		onStart: (config: {
			playerCount: PlayerCount;
			players: { name: string; color: string; icon: string }[];
			speedModifiers: SpeedModifiers;
		}) => void;
		onCancel: () => void;
	} = $props();

	let playerCount = $state<PlayerCount>(2);
	let names = $state<string[]>(['Player 1', 'Player 2', 'Player 3', 'Player 4']);
	let colors = $state<string[]>([...PLAYER_COLORS]);
	let icons = $state<string[]>([...PLAYER_ICONS]);
	let speedModifiers = $state<SpeedModifiers>({ ...DEFAULT_SPEED_MODIFIERS });

	const count = $derived(playerCount);
	const playerIndexes = $derived(Array.from({ length: count }, (_, i) => i));

	const modifiers = $derived([
		{
			icon: Zap,
			title: 'Quick Start',
			description: 'Deal 2 random unowned properties to each player at game start.',
			testid: 'setup-toggle-quick-start',
			get checked() {
				return speedModifiers.quickStart;
			},
			set checked(v: boolean) {
				speedModifiers.quickStart = v;
			},
		},
		{
			icon: Timer,
			title: 'Turn Limit',
			description: 'End the match after 20 rounds; the highest net worth wins. On by default.',
			testid: 'setup-toggle-turn-limit',
			get checked() {
				return speedModifiers.turnLimit;
			},
			set checked(v: boolean) {
				speedModifiers.turnLimit = v;
			},
		},
		{
			icon: Swords,
			title: 'Hostile Takeover',
			description: "Landing on an opponent's un-upgraded planet lets you buy it for 2× base price.",
			testid: 'setup-toggle-hostile-takeover',
			get checked() {
				return speedModifiers.hostileTakeover;
			},
			set checked(v: boolean) {
				speedModifiers.hostileTakeover = v;
			},
		},
	]);

	function setCount(n: PlayerCount) {
		playerCount = n;
	}

	function start() {
		const players = playerIndexes.map((i) => ({
			name: (names[i]?.trim() || `Player ${i + 1}`).slice(0, 16),
			color: colors[i] ?? PLAYER_COLORS[i],
			icon: icons[i] ?? PLAYER_ICONS[i],
		}));
		onStart({ playerCount, players, speedModifiers: { ...speedModifiers } });
	}
</script>

<div
	class="fixed inset-0 z-40 overflow-y-auto bg-black/60 backdrop-blur-md"
	data-testid="game-setup"
	role="dialog"
	aria-modal="true"
	aria-labelledby="setup-title"
>
	<div class="mx-auto flex min-h-full max-w-2xl flex-col justify-center px-4 py-8">
		<div
			class="relative rounded-2xl border border-border/60 bg-card/90 p-5 shadow-[0_0_80px_rgba(20,60,120,0.35)] backdrop-blur-sm sm:p-7"
		>
			<!-- Header -->
			<div class="mb-5 flex items-start justify-between gap-3">
				<div class="flex items-center gap-3">
					<span class="flex size-11 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-[0_0_24px_rgba(34,211,238,0.4)]">
						<RocketMark class="size-5" aria-hidden="true" />
					</span>
					<div>
						<h1 id="setup-title" class="text-lg font-black tracking-[0.18em] text-foreground sm:text-xl">
							NEW GAME SETUP
						</h1>
						<p class="text-[11px] uppercase tracking-widest text-muted-foreground">
							Hotseat · 2–4 ships · all rules at your fingertips
						</p>
					</div>
				</div>
				<button
					type="button"
					class="rounded-lg border border-border/60 p-2 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
					onclick={onCancel}
					aria-label="Back to the current game"
					data-testid="setup-cancel-button"
				>
					<X class="size-4" aria-hidden="true" />
				</button>
			</div>

			<!-- Player count -->
			<div class="mb-4">
				<p class="mb-2 text-[11px] font-semibold uppercase tracking-widest text-muted-foreground">Ships</p>
				<div class="flex gap-2" role="group" aria-label="Player count">
					{#each [2, 3, 4] as n (n)}
						<button
							type="button"
							class={cn(
								'flex h-11 flex-1 items-center justify-center rounded-lg border text-sm font-bold transition-all',
								count === n
									? 'border-primary/70 bg-primary text-primary-foreground shadow-[0_0_18px_rgba(34,211,238,0.35)]'
									: 'border-border/60 bg-secondary text-secondary-foreground hover:bg-accent',
							)}
							onclick={() => setCount(n as PlayerCount)}
							data-testid={`setup-count-${n}`}
							aria-pressed={count === n}
						>
							{n} Players
						</button>
					{/each}
				</div>
			</div>

			<!-- Player cards -->
			<div class="mb-4 grid gap-3 sm:grid-cols-2">
				{#each playerIndexes as i (i)}
					<div class="rounded-xl border border-border/60 bg-secondary/40 p-3" data-testid={`setup-player-${i + 1}`}>
						<div class="mb-2.5 flex items-center gap-2">
							<span
								class="flex size-6 shrink-0 items-center justify-center rounded-full text-[11px] font-bold text-black/80 ring-1 ring-black/30"
								style={`background-color:${colors[i]}`}
							>
								{i + 1}
							</span>
							<input
								type="text"
								bind:value={names[i]}
								maxlength={16}
								aria-label={`Player ${i + 1} name`}
								data-testid={`setup-name-${i + 1}`}
								class="h-9 w-full rounded-lg border border-border/60 bg-background/70 px-2 text-sm font-semibold text-foreground outline-none transition-colors placeholder:text-muted-foreground/60 focus:border-primary/70 focus:ring-1 focus:ring-primary/50"
							/>
						</div>
						<div class="flex items-center gap-2">
							<!-- Color swatches -->
							<div class="flex flex-1 items-center gap-1.5" role="group" aria-label={`Player ${i + 1} color`}>
								{#each PLAYER_COLORS as color (color)}
									<button
										type="button"
										class={cn(
											'size-5 shrink-0 rounded-full ring-2 ring-offset-1 ring-offset-card transition-all',
											colors[i] === color ? 'ring-foreground scale-110' : 'ring-transparent opacity-60 hover:opacity-100',
										)}
										style={`background-color:${color}`}
										aria-label={`Player ${i + 1} color ${color}`}
										aria-pressed={colors[i] === color}
										data-testid={`setup-color-${i + 1}-${color.replace('#', '')}`}
										onclick={() => (colors[i] = color)}
									></button>
								{/each}
							</div>
							<!-- Icon swatches -->
							<div class="flex items-center gap-1" role="group" aria-label={`Player ${i + 1} ship icon`}>
								{#each PLAYER_ICONS as key (key)}
									<button
										type="button"
										class={cn(
											'flex size-8 items-center justify-center rounded-lg border transition-all',
											icons[i] === key
												? 'border-primary/70 bg-primary/15 text-primary'
												: 'border-border/50 bg-background/60 text-muted-foreground hover:bg-accent hover:text-foreground',
										)}
										aria-label={`Player ${i + 1} ship ${key}`}
										aria-pressed={icons[i] === key}
										data-testid={`setup-icon-${i + 1}-${key}`}
										onclick={() => (icons[i] = key)}
									>
										<ShipIcon icon={key} class="size-4" aria-hidden="true" />
									</button>
								{/each}
							</div>
						</div>
					</div>
				{/each}
			</div>

			<!-- Speed modifiers -->
			<div class="mb-5 rounded-xl border border-border/60 bg-secondary/30 p-3.5">
				<p class="mb-2.5 text-[11px] font-semibold uppercase tracking-widest text-muted-foreground">
					Fast-Pace Modifiers
				</p>
				<div class="flex flex-col gap-3">
					{#each modifiers as mod (mod.testid)}
						<label
							class="flex cursor-pointer items-start gap-3"
							data-testid={mod.testid}
						>
							<Switch
								bind:checked={mod.checked}
								class="mt-0.5"
								aria-label={mod.title}
							/>
							<span class="flex min-w-0 flex-1 items-start gap-2">
								<mod.icon class="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
								<span class="min-w-0">
									<span class="flex items-center gap-2 text-sm font-bold text-foreground">
										{mod.title}
									</span>
									<span class="mt-0.5 block text-xs leading-snug text-muted-foreground">
										{mod.description}
									</span>
								</span>
							</span>
						</label>
					{/each}
				</div>
			</div>

			<!-- Footer -->
			<div class="flex flex-col-reverse items-center justify-between gap-3 sm:flex-row">
				<p class="text-[11px] text-muted-foreground">
					Hotseat — pass the screen to each player in turn
				</p>
				<Button
					type="button"
					class="h-11 w-full px-6 text-sm font-bold sm:w-auto"
					data-testid="setup-start-button"
					onclick={start}
				>
					<Rocket class="size-4" aria-hidden="true" />
					Start Match
				</Button>
			</div>
		</div>
	</div>
</div>
