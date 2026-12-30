<script lang="ts">
	/**
	 * Fleet Seat configuration card (docs/DESIGN-BRIEF §6.1, docs/7-milestone-ai-opponents.md §1):
	 * selectable hull silhouette, callsign input, livery color swatch, and the M6
	 * Human / AI Pilot controller segment with its strategy-profile picker. Mutates the
	 * seat object held in the Setup screen's $state roster (deep-reactive Svelte 5 proxies).
	 */
	import ShipToken from '$lib/components/board/ShipToken.svelte';
	import { AI_PROFILES, type AiProfileId, type SeatController } from '$lib/engine/ai';
	import { cn } from '$lib/utils';
	import type { HullId } from '$lib/engine/types';

	/** Livery palette drawn from the flight-deck signal tokens (DESIGN-BRIEF §2). */
	export const LIVERY_PALETTE: readonly string[] = [
		'#4be1ff',
		'#ffb84d',
		'#4fe3a5',
		'#c59bff',
		'#ff7a59',
		'#58b8ff',
		'#ff5c77',
		'#8f7bff',
	];

	const HULLS: readonly HullId[] = ['vanguard', 'cassini', 'helios', 'aegis'];

	let {
		seat,
		index,
	}: {
		seat: {
			name: string;
			hull: HullId;
			livery: string;
			controller: SeatController;
			profile: AiProfileId;
		};
		index: number;
	} = $props();
</script>

<article class="seat-card" style:--livery={seat.livery} data-testid={`seat-${index}`}>
	<span class="seat-hull"><ShipToken hull={seat.hull} livery={seat.livery} class="glow" /></span>

	<label class="seat-label font-mono" for={`seat-name-${index}`}>CALLSIGN</label>
	<div class="pilot-row">
		<input
			id={`seat-name-${index}`}
			class="seat-name-input"
			type="text"
			maxlength={14}
			spellcheck={false}
			placeholder="COMMANDER"
			aria-label={`Callsign for seat ${index + 1}`}
			bind:value={seat.name}
			data-testid={`seat-name-${index}`}
		/>
		<div class="controller-seg" role="group" aria-label={`Command seat ${index + 1}`}>
			<button
				type="button"
				class={cn('ctrl-btn', seat.controller === 'human' && 'ctrl-btn-active')}
				aria-pressed={seat.controller === 'human'}
				data-testid={`seat-${index}-controller-human`}
				onclick={() => {
					seat.controller = 'human';
				}}
			>
				HUMAN
			</button>
			<button
				type="button"
				class={cn('ctrl-btn', seat.controller === 'ai' && 'ctrl-btn-active')}
				aria-pressed={seat.controller === 'ai'}
				data-testid={`seat-${index}-controller-ai`}
				onclick={() => {
					seat.controller = 'ai';
				}}
			>
				AI PILOT
			</button>
		</div>
	</div>

	{#if seat.controller === 'ai'}
		<div class="profile-pick" role="group" aria-label={`Strategy profile for seat ${index + 1}`}>
			{#each AI_PROFILES as profile (profile.id)}
				<button
					type="button"
					class={cn('profile-btn', seat.profile === profile.id && 'profile-btn-active')}
					aria-pressed={seat.profile === profile.id}
					title={profile.blurb}
					data-testid={`seat-${index}-profile-${profile.id}`}
					onclick={() => {
						seat.profile = profile.id;
					}}
				>
					{profile.label}
				</button>
			{/each}
		</div>
	{/if}

	<div class="seat-pick" role="group" aria-label={`Hull class for seat ${index + 1}`}>
		{#each HULLS as hull (hull)}
			<button
				type="button"
				class={cn('hull-btn', seat.hull === hull && 'hull-btn-active')}
				aria-pressed={seat.hull === hull}
				aria-label={`${hull} class hull`}
				data-testid={`seat-${index}-hull-${hull}`}
				onclick={() => {
					seat.hull = hull;
				}}
			>
				<ShipToken hull={hull} livery={seat.livery} />
			</button>
		{/each}
	</div>

	<div class="seat-pick" role="group" aria-label={`Livery color for seat ${index + 1}`}>
		{#each LIVERY_PALETTE as color, i (color)}
			<button
				type="button"
				class={cn('swatch', seat.livery === color && 'swatch-active')}
				aria-pressed={seat.livery === color}
				aria-label={`Livery color ${i + 1}`}
				style:--swatch={color}
				data-testid={`seat-${index}-color-${i}`}
				onclick={() => {
					seat.livery = color;
				}}
			></button>
		{/each}
	</div>
</article>

<style>
	.seat-card {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 6px;
		padding: clamp(8px, 1.8vmin, 14px) 8px;
		border-radius: var(--radius);
		border: 1px solid color-mix(in srgb, var(--livery) 40%, var(--border));
		background:
			radial-gradient(100% 80% at 50% 0%, color-mix(in srgb, var(--livery) 10%, transparent), transparent 60%),
			rgba(16, 25, 43, 0.7);
		box-shadow: inset 0 1px 0 rgba(233, 238, 251, 0.06);
		min-width: 0;
	}

	.seat-hull {
		width: clamp(30px, 6vmin, 46px);
		height: clamp(30px, 6vmin, 46px);
		filter: drop-shadow(0 0 10px color-mix(in srgb, var(--livery) 50%, transparent));
	}

	.seat-label {
		font-size: clamp(7px, 1.2vmin, 9px);
		letter-spacing: 0.22em;
		color: var(--micro-foreground);
	}

	.seat-name-input {
		width: 100%;
		min-width: 0;
		min-height: 34px;
		padding: 4px 8px;
		border-radius: calc(var(--radius) - 2px);
		border: 1px solid var(--border-strong);
		background: rgba(6, 10, 19, 0.8);
		color: var(--foreground);
		font-family: var(--font-display);
		font-weight: 700;
		font-size: clamp(11px, 1.8vmin, 14px);
		letter-spacing: 0.06em;
		text-align: center;
		text-transform: uppercase;
	}

	/* M6: the controller segment shares the callsign row — zero extra vertical
	   budget in the default (Human) state, which keeps the phone fold gate intact. */
	.pilot-row {
		display: flex;
		align-items: stretch;
		gap: 4px;
		width: 100%;
	}

	.controller-seg {
		display: flex;
		flex: none;
		flex-direction: column;
		gap: 2px;
	}

	.ctrl-btn {
		flex: 1;
		min-height: 16px;
		padding: 2px 7px;		border-radius: calc(var(--radius) - 3px);
		border: 1px solid var(--border);
		background: rgba(6, 10, 19, 0.6);
		color: var(--muted-foreground);
		font-family: var(--font-display);
		font-size: clamp(7px, 1.2vmin, 9px);
		font-weight: 700;
		letter-spacing: 0.1em;
		white-space: nowrap;
		transition:
			color 120ms ease-out,
			border-color 120ms ease-out,
			background-color 120ms ease-out;
	}

	.ctrl-btn:hover {
		color: var(--foreground);
		border-color: var(--border-strong);
	}

	.ctrl-btn-active {
		color: var(--foreground);
		border-color: color-mix(in srgb, var(--livery) 70%, var(--border-strong));
		background: color-mix(in srgb, var(--livery) 16%, rgba(6, 10, 19, 0.6));
		box-shadow: 0 0 8px color-mix(in srgb, var(--livery) 35%, transparent);
	}

	.profile-pick {
		display: flex;
		gap: 4px;
		width: 100%;
	}

	.profile-btn {
		flex: 1;
		min-height: 24px;
		padding: 3px 4px;
		border-radius: calc(var(--radius) - 3px);
		border: 1px solid var(--border);
		background: rgba(6, 10, 19, 0.6);
		color: var(--muted-foreground);
		font-family: var(--font-mono, monospace);
		font-size: clamp(7px, 1.1vmin, 8.5px);
		letter-spacing: 0.08em;
		white-space: nowrap;
		transition:
			color 120ms ease-out,
			border-color 120ms ease-out;
	}

	.profile-btn:hover {
		color: var(--foreground);
	}

	.profile-btn-active {
		color: var(--signal-ion);
		border-color: color-mix(in srgb, var(--signal-ion) 55%, var(--border-strong));
		background: color-mix(in srgb, var(--signal-ion) 12%, rgba(6, 10, 19, 0.6));
	}

	.seat-name-input:focus-visible {
		outline: 2px solid var(--ring);
		outline-offset: 1px;
	}

	.seat-pick {
		display: flex;
		flex-wrap: wrap;
		justify-content: center;
		gap: 4px;
	}

	.hull-btn {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: clamp(24px, 4vmin, 30px);
		height: clamp(24px, 4vmin, 30px);
		padding: 3px;
		border-radius: calc(var(--radius) - 2px);
		border: 1px solid var(--border);
		background: rgba(6, 10, 19, 0.6);
		opacity: 0.55;
		transition:
			opacity 140ms ease-out,
			border-color 140ms ease-out,
			box-shadow 140ms ease-out;
	}

	.hull-btn :global(svg) {
		width: 100%;
		height: 100%;
	}

	.hull-btn:hover {
		opacity: 0.85;
	}

	.hull-btn-active {
		opacity: 1;
		border-color: color-mix(in srgb, var(--livery) 70%, var(--border-strong));
		box-shadow: 0 0 8px color-mix(in srgb, var(--livery) 40%, transparent);
	}

	.swatch {
		position: relative;
		width: clamp(16px, 2.6vmin, 20px);
		height: clamp(16px, 2.6vmin, 20px);
		padding: 0;
		border: none;
		border-radius: 50%;
		background: transparent;
	}

	/* The visible livery dot lives on ::before so the tap target can grow to the
	   44px touch minimum on coarse pointers / small screens (QA-2) without
	   inflating the visual swatch. */
	.swatch::before {
		content: "";
		position: absolute;
		inset: 0;
		border-radius: 50%;
		border: 1px solid var(--border-strong);
		background: var(--swatch);
		opacity: 0.6;
		transition:
			opacity 140ms ease-out,
			transform 140ms ease-out,
			box-shadow 140ms ease-out;
	}

	.swatch:hover::before {
		opacity: 0.9;
	}

	.swatch-active::before {
		opacity: 1;
		transform: scale(1.15);
		box-shadow:
			0 0 0 2px var(--background),
			0 0 0 3px var(--swatch),
			0 0 10px color-mix(in srgb, var(--swatch) 60%, transparent);
	}

	/* Touch/small-screen gate: every Setup control clears the 44x44px minimum
	   (QA-2). Desktop keeps the compact flight-deck layout. */
	@media (pointer: coarse), (max-width: 480px) {
		/* QA-1 (M5 R1): phones reclaim the vertical budget so the LAUNCH CTA
		   stays above the fold — the big hull preview is redundant here (the 44px
		   hull picker right below shows the same silhouette, active one lit), and
		   the card gets tighter internal rhythm. M8 (QA-2): the CALLSIGN
		   micro-label drops too (the input's placeholder + aria-label carry it). */
		.seat-hull {
			display: none;
		}

		.seat-label {
			display: none;
		}

		.seat-card {
			gap: 3px;
			padding: 4px 8px;
		}

		.seat-name-input {
			min-height: 44px;
		}

		/* M6: the controller segment rides the 44px-tall callsign row as a
		   horizontal pair — each button clears the 44x44px touch gate while the
		   row height stays at the input's 44px (zero extra vertical budget in the
		   default Human state, keeping the phone fold gate intact). */
		.controller-seg {
			flex-direction: row;
			align-items: stretch;
			gap: 4px;
		}

		.ctrl-btn {
			min-height: 44px;
			padding: 2px 8px;
			font-size: 8px;
		}

		.profile-btn {
			min-height: 44px;
			font-size: 9px;
		}

		.hull-btn {
			width: 44px;
			height: 44px;
		}

		.swatch {
			width: 44px;
			height: 44px;
		}

		.swatch::before {
			inset: 12px;
		}

		/* QA-5: at 44px targets the 8 liveries no longer free-wrap (6+2 orphans);
		   a deliberate 4×2 grid keeps both rows full and balanced. */
		.seat-pick {
			display: grid;
			grid-template-columns: repeat(4, 44px);
			justify-content: center;
			gap: 2px;
		}
	}
</style>