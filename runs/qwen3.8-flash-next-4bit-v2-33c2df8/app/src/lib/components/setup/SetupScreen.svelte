<script lang="ts">
	import { DEFAULT_CREW } from '$lib/engine/board';
	import { currentRound } from '$lib/engine/economy';
	import { TURN_LIMIT_ROUNDS } from '$lib/engine/cards';
	import { Switch } from '$lib/components/ui/switch';
	import SoundToggle from '$lib/components/hud/SoundToggle.svelte';
	import GraphicsToggle from '$lib/components/hud/GraphicsToggle.svelte';
	import type { GameSession } from '$lib/stores/session.svelte';
	import type { GameState, PlayerCount } from '$lib/engine/types';

	let { session }: { session: GameSession } = $props();

	const COUNTS: PlayerCount[] = [2, 3, 4];

	/** Eight-credit-black-friendly ship accents; every swatch clears 4.5:1 on the void black. */
	const SHIP_COLORS = ['#fb7185', '#38bdf8', '#a3e635', '#c084ee', '#fbbf24', '#2dd4bf'];
	const SHIP_ICONS = ['✦', '▲', '◆', '✳', '⬢', '✜'];
	const ROLES = ['Salvage Broker', 'Fuel Runner', 'Ice Miner', 'Storm Cartographer'];

	type Pilot = { name: string; color: string; icon: string };
	type ModifierId = 'quickStart' | 'turnLimit' | 'hostileTakeover';

	/** The roster editor edits all four slots up front; only the first `playerCount` fly. */
	let pilots = $state<Pilot[]>(
		DEFAULT_CREW.map((member) => ({ name: member.name, color: member.color, icon: member.icon })),
	);
	let playerCount = $state<PlayerCount>(2);
	let modifiers = $state<Record<ModifierId, boolean>>({
		quickStart: false,
		turnLimit: false,
		hostileTakeover: false,
	});

	const MODIFIERS: { id: ModifierId; testid: string; name: string; blurb: string }[] = [
		{
			id: 'quickStart',
			testid: 'mod-quick-start',
			name: 'Quick Start',
			blurb: 'Every pilot begins owning two random unclaimed planets, free of charge — the land rush opens on roll one.',
		},
		{
			id: 'turnLimit',
			testid: 'mod-turn-limit',
			name: 'Turn Limit',
			blurb: '20 rounds per crew (a round = one turn for every crew). If nobody breaks, the highest net worth — credits + property value — takes the crown.',
		},
		{
			id: 'hostileTakeover',
			testid: 'mod-hostile-takeover',
			name: 'Hostile Takeover',
			blurb: 'Stopping on an enemy planet with no towers prompts a buy-out at double base price — or pay the usual rent instead.',
		},
	];

	const roster = $derived(pilots.slice(0, playerCount));

	/** Autosave offer (reload mid-match): replay the saved match, or scrap it. */
	const saved = $derived(session.pendingSave?.game ?? null);

	function savedSummary(g: GameState): string {
		const active = g.players[g.currentPlayerIndex];
		const out = g.players.filter((p) => p.bankrupt).length;
		const round = g.modifiers.turnLimit ? ` · Round ${currentRound(g)}/${TURN_LIMIT_ROUNDS}` : '';
		return `Turn ${g.turn}${round} · ${out === 1 ? '1 crew' : out > 1 ? `${out} crews` : 'No crew'} eliminated · ${active?.name ?? '??'} at the controls`;
	}

	function resumeSaved(): void {
		session.resumeMatch();
	}

	function scrapSaved(): void {
		session.discardSave();
	}

	function start() {
		session.start(playerCount, {
			crew: roster.map((pilot, i) => ({
				name: pilot.name.trim() === '' ? DEFAULT_CREW[i % DEFAULT_CREW.length].name : pilot.name.trim(),
				color: pilot.color,
				icon: pilot.icon,
			})),
			modifiers: { ...modifiers },
		});
	}
</script>

<div class="setup" data-testid="setup-screen">
	<div class="starfield" aria-hidden="true"></div>

	<div class="panel" data-testid="setup-panel">
		<header class="panel-head">
			<p class="eyebrow">Hotseat command · 2–4 pilots · one device</p>
			<h1 class="title">Space Monopoly</h1>
			<p class="tagline">
				Circle the 28-space ring, annex unclaimed planets, squeeze rent from the rival crew —
				and never, ever park in the Event Horizon.
			</p>
		</header>

{#if saved !== null}
			<!-- Reloading mid-match lands here first: the autosave offer (Resume / New). -->
			<section class="field resume" data-testid="resume-prompt">
				<legend>Autosave recovered — mission in progress</legend>
				<p class="resume-line">{savedSummary(saved)}</p>
				<ul class="resume-roster">
					{#each saved.players as pilot (pilot.id)}
						<li class="chip" class:is-out={pilot.bankrupt} style={`--ship: ${pilot.color}`}>
							{pilot.bankrupt ? `${pilot.name} · OUT` : `${pilot.name} · ${pilot.credits.toLocaleString('en-US')} ₡`}
						</li>
					{/each}
				</ul>
				<div class="resume-actions">
					<button class="start-btn" type="button" data-testid="resume-game" onclick={resumeSaved}>
						Resume Game ▶
					</button>
					<button class="manual-btn" type="button" data-testid="new-match" onclick={scrapSaved}>
						Scrap & set up a new match
					</button>
				</div>
				<p class="hint">
					Resuming replays this exact position — turn, credits, prompts and all.
					Setting up a new match replaces the autosave.
				</p>
			</section>
		{:else}
		<div class="cols">
			<section class="col col-left">
				<fieldset class="field">
					<legend>Crew count</legend>
					<div class="count-row" role="group" aria-label="Choose the number of players">
						{#each COUNTS as count (count)}
							<button
								type="button"
								class="count-btn"
								class:selected={playerCount === count}
								aria-pressed={playerCount === count}
								data-testid={`player-count-${count}`}
								onclick={() => (playerCount = count)}
							>
								{count} pilots
							</button>
						{/each}
					</div>
				</fieldset>

				<fieldset class="field pilots-field">
					<legend>Pilot roster — names, ship accents &amp; hull glyphs</legend>
					<ul class="pilots">
						{#each pilots.slice(0, playerCount) as pilot, i (i)}
							<li class="pilot" style={`--ship: ${pilot.color}`}>
								<div class="pilot-top">
									<input
										class="pname"
										maxlength="14"
										spellcheck="false"
										aria-label={`Ship name for pilot ${i + 1}`}
										placeholder={DEFAULT_CREW[i % DEFAULT_CREW.length].name}
										data-testid={`pilot-name-${i}`}
										bind:value={pilots[i].name}
									/>
									<span class="role">{ROLES[i]}</span>
								</div>
								<div class="pilot-bottom">
									<span class="swatches" role="group" aria-label={`Ship colour for pilot ${i + 1}`}>
										{#each SHIP_COLORS as color, ci2 (color)}
											<button
												type="button"
												class="swatch"
												class:selected={color === pilot.color}
												aria-pressed={color === pilot.color}
												aria-label={`Ship colour for pilot ${i + 1}: ${color}`}
												data-testid={`pilot-color-${i}-${ci2}`}
												style={`background: ${color}`}
												onclick={() => (pilot.color = color)}
											></button>
										{/each}
									</span>
									<span class="glyphs" role="group" aria-label={`Hull glyph for pilot ${i + 1}`}>
										{#each SHIP_ICONS as glyph, gi (glyph)}
											<button
												type="button"
												class="glyph-btn"
												class:selected={pilot.icon === glyph}
												aria-pressed={pilot.icon === glyph}
												aria-label={`Hull glyph for pilot ${i + 1}: ${glyph}`}
												data-testid={`pilot-icon-${i}-${gi}`}
												onclick={() => (pilot.icon = glyph)}
											>
												{glyph}
											</button>
										{/each}
									</span>
								</div>
							</li>
						{/each}
					</ul>
				</fieldset>
			</section>

			<section class="col col-right">
				<fieldset class="field mods-field">
					<legend>Fast-Pace Modifiers — optional</legend>
					<ul class="mods">
						{#each MODIFIERS as m (m.id)}
							<li class="mod">
								<span class="mod-text">
									<strong>{m.name}</strong>
									<span>{m.blurb}</span>
								</span>
								<Switch
									aria-label={m.name}
									data-testid={m.testid}
									class="mod-switch"
									checked={modifiers[m.id]}
									onCheckedChange={(value) => (modifiers[m.id] = value)}
								/>
							</li>
						{/each}
					</ul>
				</fieldset>

				<div class="actions">
					<button class="start-btn" data-testid="start-game" type="button" onclick={start}>
						Start match ▶
					</button>
					<div class="aux-row">
						<!-- Display preferences live beside the sound switch: same
						     micro-toggle family, same "off unless you flip it" spirit. -->
						<GraphicsToggle compact />
						<SoundToggle compact />
						<button
							type="button"
							class="manual-btn"
							data-testid="help-open-setup"
							onclick={() => session.openHelp()}
						>
							Field Manual
						</button>
						<p class="hint">
							Roll 2d6, loop the ring, warp through the Wormholes — or burn 50 ₡ of fuel
							to escape the Black Hole. Modifiers stay off unless you flip them.
						</p>
					</div>
				</div>
			</section>
		</div>
		{/if}
	</div>
</div>

<style>
	/* First screen of the app: no path skips setup (board renders only when a
	   match exists). Sized to sit inside one viewport at 1440×900 and 768×1024. */
	.setup {
		position: relative;
		display: grid;
		place-items: center;
		min-height: calc(100vh - 1.5rem);
		padding: 1rem;
	}
	.starfield {
		position: absolute;
		inset: 0;
		pointer-events: none;
		background-image:
			radial-gradient(1.5px 1.5px at 18% 24%, rgba(255, 255, 255, 0.5), transparent 60%),
			radial-gradient(1px 1px at 68% 14%, rgba(255, 255, 255, 0.4), transparent 60%),
			radial-gradient(1.5px 1.5px at 84% 62%, rgba(255, 255, 255, 0.35), transparent 60%),
			radial-gradient(1px 1px at 38% 76%, rgba(255, 255, 255, 0.35), transparent 60%),
			radial-gradient(2px 2px at 55% 45%, rgba(45, 212, 191, 0.35), transparent 60%),
			radial-gradient(340px 340px at 82% -10%, color-mix(in oklab, var(--primary) 9%, transparent), transparent),
			radial-gradient(300px 300px at 8% 108%, color-mix(in oklab, #7c3aed 10%, transparent), transparent);
	}
	.panel {
		position: relative;
		width: min(64rem, 100%);
		padding: clamp(1.1rem, 3vw, 1.7rem);
		background: color-mix(in oklab, #0b1120 92%, var(--primary));
		border-color: color-mix(in oklab, var(--ring) 45%, transparent);
		box-shadow:
			inset 0 0 40px rgba(45, 212, 191, 0.05),
			0 18px 60px rgba(0, 0, 0, 0.6);
	}
	.panel-head {
		max-width: 44rem;
	}
	.eyebrow {
		font-family: var(--font-data);
		font-size: 0.66rem;
		letter-spacing: 0.24em;
		text-transform: uppercase;
		color: var(--muted-foreground);
	}
	.title {
		margin-top: 0.35rem;
		font-family: var(--font-data);
		font-size: clamp(1.55rem, 4vw, 2.1rem);
		font-weight: 700;
		letter-spacing: 0.12em;
		text-transform: uppercase;
		background: linear-gradient(92deg, #e2e8f0 12%, var(--primary) 55%, #c084ee 92%);
		background-clip: text;
		color: transparent;
		filter: drop-shadow(0 0 14px rgba(45, 212, 191, 0.35));
	}
	.tagline {
		margin-top: 0.7rem;
		font-size: 0.8rem;
		line-height: 1.6;
		color: var(--muted-foreground);
	}
	.cols {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: 1.1rem;
		margin-top: 1.1rem;
	}
	@media (min-width: 861px) {
		.cols {
			grid-template-columns: minmax(0, 12fr) minmax(0, 7fr);
		}
	}
	.col {
		min-width: 0;
	}
	.field {
		border: 1px solid color-mix(in oklab, var(--border) 70%, transparent);
		border-radius: 0.6rem;
		padding: 0.65rem 0.75rem 0.75rem;
	}
	.field legend {
		padding-inline: 0.4rem;
		font-family: var(--font-data);
		font-size: 0.62rem;
		letter-spacing: 0.22em;
		text-transform: uppercase;
		text-wrap: balance;
		color: var(--muted-foreground);
	}
	.count-row {
		display: grid;
		grid-template-columns: repeat(3, 1fr);
		gap: 0.5rem;
	}
	.count-btn {
		padding: 0.5rem 0.25rem;
		border-radius: 0.5rem;
		border: 1px solid color-mix(in oklab, var(--border) 80%, transparent);
		background: color-mix(in oklab, var(--secondary) 55%, transparent);
		color: var(--secondary-foreground);
		font-family: var(--font-data);
		font-size: 0.72rem;
		font-weight: 700;
		letter-spacing: 0.12em;
		text-transform: uppercase;
		cursor: pointer;
		transition:
			background 140ms linear,
			color 140ms linear,
			border-color 140ms linear,
			box-shadow 140ms linear;
	}
	.count-btn:hover {
		border-color: color-mix(in oklab, var(--primary) 55%, transparent);
	}
	.count-btn.selected {
		background: color-mix(in oklab, var(--primary) 24%, var(--secondary));
		border-color: var(--primary);
		color: white;
		box-shadow: 0 0 14px color-mix(in oklab, var(--primary) 30%, transparent);
	}
	.pilots {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 0.5rem;
		margin-top: 0.7rem;
	}
	@media (max-width: 700px) {
		.pilots {
			grid-template-columns: 1fr;
		}
	}
	.pilot {
		padding: 0.55rem 0.65rem;
		border-radius: 0.55rem;
		border: 1px solid color-mix(in oklab, var(--ship) 34%, transparent);
		background: color-mix(in oklab, var(--ship) 5%, transparent);
	}
	.pilot-top {
		display: flex;
		align-items: center;
		gap: 0.55rem;
	}
	.pname {
		flex: 1 1 8.5rem;
		min-width: 6rem;
		padding: 0.32rem 0.5rem;
		border-radius: 0.4rem;
		border: 1px solid color-mix(in oklab, var(--ship) 38%, transparent);
		background: rgba(2, 6, 23, 0.65);
		color: color-mix(in oklab, white 88%, var(--ship));
		font-family: var(--font-data);
		font-size: 0.78rem;
		font-weight: 700;
		letter-spacing: 0.14em;
		text-transform: uppercase;
	}
	.pname:focus-visible {
		outline: 2px solid color-mix(in oklab, var(--primary) 65%, transparent);
		outline-offset: 1px;
	}
	.role {
		margin-inline-start: auto;
		font-family: var(--font-data);
		font-size: 0.62rem;
		letter-spacing: 0.08em;
		text-transform: uppercase;
		white-space: nowrap;
		color: var(--muted-foreground);
	}
	.pilot-bottom {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.4rem 0.7rem;
		margin-top: 0.45rem;
	}
	.swatches,
	.glyphs {
		display: flex;
		align-items: center;
		gap: 0.3rem;
	}
	.swatch {
		width: 15px;
		height: 15px;
		border-radius: 9999px;
		border: 1.5px solid rgba(255, 255, 255, 0.16);
		cursor: pointer;
		padding: 0;
		transition:
			box-shadow 130ms linear,
			scale 130ms linear;
	}
	.swatch:hover {
		scale: 1.18;
	}
	.swatch.selected {
		box-shadow:
			0 0 0 2px #0b1120,
			0 0 0 3.5px white;
	}
	.glyph-btn {
		min-width: 24px;
		height: 24px;
		padding-inline: 0.3rem;
		border-radius: 0.4rem;
		border: 1px solid color-mix(in oklab, var(--border) 80%, transparent);
		background: rgba(2, 6, 23, 0.55);
		color: color-mix(in oklab, white 72%, var(--ship));
		font-size: 0.78rem;
		line-height: 1;
		cursor: pointer;
		transition:
			border-color 130ms linear,
			background 130ms linear;
	}
	.glyph-btn:hover {
		border-color: color-mix(in oklab, var(--ship) 62%, transparent);
	}
	.glyph-btn.selected {
		border-color: var(--ship);
		background: color-mix(in oklab, var(--ship) 20%, #0b1120);
		color: white;
		box-shadow: 0 0 10px color-mix(in oklab, var(--ship) 34%, transparent);
	}
	.mods-field {
		margin-top: 0;
	}
	.mods {
		display: flex;
		flex-direction: column;
		gap: 0.65rem;
	}
	.mod {
		display: flex;
		align-items: flex-start;
		gap: 0.7rem;
	}
	.mod-text {
		display: flex;
		flex-direction: column;
		gap: 0.14rem;
		min-width: 0;
	}
	.mod-text :global(strong) {
		font-family: var(--font-data);
		font-size: 0.72rem;
		letter-spacing: 0.14em;
		text-transform: uppercase;
		color: color-mix(in oklab, white 86%, var(--primary));
	}
	.mod-text :global(span) {
		font-size: 0.68rem;
		line-height: 1.5;
		color: var(--muted-foreground);
	}
	.mod :global(.mod-switch) {
		margin-top: 0.15rem;
		flex-shrink: 0;
		margin-inline-start: auto;
	}
	.actions {
		display: flex;
		flex-direction: column;
		gap: 0.65rem;
		margin-top: 0.95rem;
	}
	.start-btn {
		padding: 0.7rem 1rem;
		border-radius: 0.55rem;
		border: 1px solid color-mix(in oklab, var(--primary) 60%, transparent);
		background: linear-gradient(94deg, color-mix(in oklab, var(--primary) 32%, #0b1120), #0b1120 55%, color-mix(in oklab, #7c3aed 26%, #0b1120));
		color: #eafffb;
		font-family: var(--font-data);
		font-size: 0.84rem;
		font-weight: 700;
		letter-spacing: 0.26em;
		text-transform: uppercase;
		cursor: pointer;
		transition:
			box-shadow 160ms linear,
			filter 160ms linear,
			transform 160ms linear;
	}
	.start-btn:hover {
		box-shadow: 0 0 22px color-mix(in oklab, var(--primary) 45%, transparent);
		filter: brightness(1.12);
	}
	.start-btn:active {
		transform: translateY(1px);
	}
	.aux-row {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: 0.5rem 0.9rem;
	}
	.manual-btn {
		padding: 0.34rem 0.7rem;
		border-radius: 0.45rem;
		border: 1px solid color-mix(in oklab, var(--ring) 45%, transparent);
		background: color-mix(in oklab, var(--secondary) 45%, transparent);
		color: var(--secondary-foreground);
		font-family: var(--font-data);
		font-size: 0.66rem;
		font-weight: 700;
		letter-spacing: 0.16em;
		text-transform: uppercase;
		cursor: pointer;
		white-space: nowrap;
		transition:
			border-color 140ms linear,
			color 140ms linear;
	}
	.manual-btn:hover {
		border-color: color-mix(in oklab, var(--primary) 55%, transparent);
		color: white;
	}
.resume {
		display: flex;
		flex-direction: column;
		gap: 0.7rem;
	}
	.resume-line {
		font-family: var(--font-data);
		font-size: 0.7rem;
		letter-spacing: 0.06em;
		color: var(--muted-foreground);
	}
	.resume-roster {
		display: flex;
		flex-wrap: wrap;
		gap: 0.4rem;
	}
	.resume-roster .chip {
		padding: 0.2rem 0.55rem;
		border: 1px solid color-mix(in oklab, var(--ship) 45%, transparent);
		border-radius: 9999px;
		background: color-mix(in oklab, var(--ship) 10%, transparent);
		color: color-mix(in oklab, var(--ship) 72%, white);
		font-family: var(--font-data);
		font-size: 0.66rem;
		letter-spacing: 0.08em;
	}
	.resume-roster .chip.is-out {
		opacity: 0.5;
		filter: saturate(0.4);
	}
	.resume-actions {
		display: flex;
		flex-wrap: wrap;
		gap: 0.55rem;
	}
	.resume-actions .start-btn,
	.resume-actions .manual-btn {
		padding: 0.55rem 0.9rem;
	}
	.hint {
		flex: 1;
		min-width: 12rem;
		font-size: 0.68rem;
		line-height: 1.55;
		color: var(--muted-foreground);
	}
</style>
