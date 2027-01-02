<script lang="ts">
	import { AI_PROFILE_META } from "$lib/engine/ai";
	import type { AiProfileId, HullClass, SeatController } from "$lib/engine/types";
	import HullMark from '../board/HullMark.svelte';

	/** Mutable seat draft (SetupScreen state; structurally a SeatConfig). */
	interface SeatDraft {
		name: string;
		hull: HullClass;
		livery: string;
		/** M6: who commands this seat — human hotseat or AI pilot. */
		controller: SeatController;
		/** Strategy profile; null while the seat is human-controlled. */
		aiProfile: AiProfileId | null;
	}

	let {
		seatId,
		seat,
	}: {
		/** Seat index (0-based) for labeling. */
		seatId: number;
		/** Mutable seat draft — direct field writes drive the controls. */
		seat: SeatDraft;
	} = $props();

	const HULLS: readonly { id: HullClass; label: string }[] = [
		{ id: 'vanguard', label: 'VANGUARD' },
		{ id: 'cassini', label: 'CASSINI' },
		{ id: 'helios', label: 'HELIOS' },
		{ id: 'aegis', label: 'AEGIS' },
	];

	/** Livery palette (Orbital Flight Deck signal tokens). QA-1: the two
	 *  cyans were near-identical — GLACIER BLUE became POLAR WHITE so every
	 *  swatch reads as a distinct hue at a glance. */
	const LIVERIES: readonly { color: string; label: string }[] = [
		{ color: '#4be1ff', label: 'ION CYAN' },
		{ color: '#ffb84d', label: 'SOLAR AMBER' },
		{ color: '#4fe3a5', label: 'VECTOR MINT' },
		{ color: '#c59bff', label: 'NOVA VIOLET' },
		{ color: '#ff5c77', label: 'CRIMSON WATCH' },
		{ color: '#f29a4b', label: 'JOVIAN EMBER' },
		{ color: '#dfe7f5', label: 'POLAR WHITE' },
		{ color: '#6f86ff', label: 'KUIPER INDIGO' },
	];

	/** M6: deterministic strategy profiles from the engine (label + blurb). */
	const PROFILES: readonly { id: AiProfileId; label: string; blurb: string }[] = (
		Object.keys(AI_PROFILE_META) as AiProfileId[]
	).map((id) => ({ id, ...AI_PROFILE_META[id] }));

	/** M6: switching to Human clears the profile; switching to AI defaults
	 *  to CONSERVATIVE so the seat always launches with a valid profile. */
	function setController(next: SeatController): void {
		seat.controller = next;
		if (next === 'human') seat.aiProfile = null;
		else if (seat.aiProfile === null) seat.aiProfile = 'conservative';
	}
</script>

<article class="seat-card" style="--livery: {seat.livery}">
	<div class="seat-top">
		<div class="seat-hull">
			<HullMark hull={seat.hull} livery={seat.livery} size={44} />
		</div>
		<div class="seat-fields">
			<label class="seat-field">
				<span class="field-label">CALLSIGN</span>
				<input
					class="seat-name-input"
					type="text"
					value={seat.name}
					maxlength={14}
					spellcheck={false}
					aria-label={`Player ${seatId + 1} callsign`}
					oninput={(e) => {
						seat.name = e.currentTarget.value;
					}}
				/>
			</label>
			<div class="hull-row" role="group" aria-label="Hull class">
				{#each HULLS as hullOpt (hullOpt.id)}
					<button
						type="button"
						class="hull-btn"
						class:hull-active={seat.hull === hullOpt.id}
						aria-pressed={seat.hull === hullOpt.id}
						aria-label={`${hullOpt.label} hull`}
						onclick={() => {
							seat.hull = hullOpt.id;
						}}
					>
						<HullMark hull={hullOpt.id} livery={seat.livery} size={20} />
					</button>
				{/each}
			</div>
		</div>
	</div>
	<div class="livery-row" role="group" aria-label="Livery color">
		{#each LIVERIES as livery (livery.color)}
			<button
				type="button"
				class="livery-btn"
				class:livery-active={seat.livery === livery.color}
				aria-pressed={seat.livery === livery.color}
				aria-label={livery.label}
				title={livery.label}
				onclick={() => {
					seat.livery = livery.color;
				}}
			>
				<span class="livery-swatch" style="--swatch: {livery.color}"></span>
			</button>
		{/each}
	</div>
	<div class="control-row" role="group" aria-label={`Player ${seatId + 1} control`}>
		<button
			type="button"
			class="control-btn"
			class:control-active={seat.controller === 'human'}
			aria-pressed={seat.controller === 'human'}
			data-action="seat-human"
			aria-label={`Human pilot — Player ${seatId + 1}`}
			onclick={() => setController('human')}
		>
			HUMAN
		</button>
		<button
			type="button"
			class="control-btn"
			class:control-active={seat.controller === 'ai'}
			aria-pressed={seat.controller === 'ai'}
			data-action="seat-ai"
			aria-label={`AI pilot — Player ${seatId + 1}`}
			onclick={() => setController('ai')}
		>
			AI PILOT
		</button>
	</div>
	{#if seat.controller === 'ai'}
		<div class="profile-row" role="group" aria-label={`AI strategy profile — Player ${seatId + 1}`}>
			{#each PROFILES as profile (profile.id)}
				<button
					type="button"
					class="profile-btn"
					class:profile-active={seat.aiProfile === profile.id}
					aria-pressed={seat.aiProfile === profile.id}
					data-action="seat-profile"
					data-profile={profile.id}
					aria-label={`${profile.label} strategy — Player ${seatId + 1}`}
					title={profile.blurb}
					onclick={() => {
						seat.aiProfile = profile.id;
					}}
				>
					{profile.label}
				</button>
			{/each}
		</div>
	{/if}
</article>

<style>
	.seat-card {
		display: flex;
		flex-direction: column;
		gap: 8px;
		padding: 12px;
		border-radius: 10px;
		background: var(--surface-elevated);
		border: 1px solid var(--border);
		box-shadow: inset 0 1px 0 rgba(233, 238, 251, 0.06);
	}

	.seat-top {
		display: flex;
		gap: 10px;
		align-items: flex-start;
	}

	.seat-hull {
		filter: drop-shadow(0 3px 6px rgba(0, 0, 0, 0.5));
		flex: 0 0 auto;
		padding-top: 18px;
	}

	.seat-fields {
		display: flex;
		flex-direction: column;
		gap: 6px;
		flex: 1 1 auto;
		min-width: 0;
	}

	.seat-field {
		display: flex;
		flex-direction: column;
		gap: 3px;
	}

	.field-label {
		font-family: var(--font-mono);
		font-size: 9px;
		letter-spacing: 0.18em;
		color: var(--micro-foreground);
	}

	/* Touch-friendly callsign input (probe ≥44px). */
	.seat-name-input {
		min-height: 44px;
		padding: 0 10px;
		border-radius: 8px;
		border: 1px solid var(--border-strong);
		background: var(--muted);
		color: var(--livery);
		font-family: var(--font-display);
		font-weight: 700;
		font-size: 13px;
		letter-spacing: 0.08em;
		width: 100%;
	}

	.seat-name-input:focus-visible {
		outline: 2px solid var(--ring);
		outline-offset: 1px;
	}

	.hull-row {
		display: flex;
		gap: 4px;
	}

	:global(.hull-btn) {
		min-height: 44px;
		min-width: 44px;
		display: flex;
		align-items: center;
		justify-content: center;
		border-radius: 8px;
		border: 1px solid var(--border);
		background: var(--muted);
		opacity: 0.55;
	}

	:global(.hull-btn.hull-active) {
		opacity: 1;
		border-color: var(--livery);
		box-shadow: 0 0 0 1px var(--livery);
	}

	.livery-row {
		/* QA-1: a balanced 4×2 grid instead of a ragged flex wrap (6+2 on
		   desktop, 5+3 on phones). */
		display: grid;
		grid-template-columns: repeat(4, minmax(44px, 1fr));
		gap: 4px;
	}

	:global(.livery-btn) {
		min-height: 44px;
		min-width: 44px;
		display: flex;
		align-items: center;
		justify-content: center;
		border-radius: 8px;
		border: 1px solid transparent;
		background: transparent;
	}

	:global(.livery-btn.livery-active) {
		border-color: var(--foreground);
		background: var(--muted);
	}

	.livery-swatch {
		width: 26px;
		height: 26px;
		border-radius: 50%;
		background: var(--swatch);
		box-shadow:
			inset 0 1px 0 rgba(255, 255, 255, 0.35),
			0 0 8px color-mix(in srgb, var(--swatch) 55%, transparent);
	}

	/* M6: seat control — HUMAN / AI PILOT segmented pair + strategy profiles. */
	.control-row {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 4px;
	}

	:global(.control-btn) {
		min-height: 44px;
		border-radius: 8px;
		border: 1px solid var(--border);
		background: var(--muted);
		font-family: var(--font-display);
		font-weight: 700;
		font-size: 10px;
		letter-spacing: 0.14em;
		/* No opacity dimming — text must clear AA contrast; the active state
		   is signalled by the livery border glow + brighter text instead. */
		color: var(--muted-foreground);
	}

	:global(.control-btn.control-active) {
		border-color: var(--livery);
		color: var(--foreground);
		box-shadow: 0 0 0 1px var(--livery);
	}

	.profile-row {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 4px;
	}

	:global(.profile-btn) {
		min-height: 44px;
		border-radius: 8px;
		border: 1px dashed var(--border-strong);
		background: transparent;
		font-family: var(--font-mono);
		font-weight: 700;
		font-size: 9px;
		letter-spacing: 0.16em;
		color: var(--muted-foreground);
	}

	:global(.profile-btn.profile-active) {
		border-style: solid;
		border-color: var(--signal-amber);
		color: var(--signal-amber);
		background: color-mix(in srgb, var(--signal-amber) 8%, transparent);
	}

	@media (prefers-reduced-motion: reduce) {
		* {
			transition: none;
			animation: none;
		}
	}

	/* QA-2 (phones): trim the seat card so the default 2-seat briefing keeps
	   LAUNCH MISSION above the fold; touch targets stay ≥ 44px. */
	@media (max-width: 559px) {
		.seat-card {
			padding: 10px;
			gap: 6px;
		}

		.seat-top {
			gap: 8px;
		}

		.seat-hull {
			padding-top: 8px;
		}
	}
</style>
