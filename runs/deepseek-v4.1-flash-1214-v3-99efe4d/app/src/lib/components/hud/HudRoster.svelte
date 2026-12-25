<script lang="ts">
	import { AI_PROFILE_LABELS, DEFAULT_AI_PROFILE } from "$lib/engine/setup";
	import type { Player } from "$lib/engine/types";
	import { playerColorOf } from "$lib/theme/colors";
	import { shipIconComponent } from "$lib/theme/shipIcons";

	let { players, activeId }: { players: readonly Player[]; activeId: number } = $props();
</script>

<div class="roster-grid grid gap-1 sm:gap-1.5">
	{#each players as rosterPlayer (rosterPlayer.id)}
		{@const RosterIcon = shipIconComponent(rosterPlayer.icon)}
		<div
			class="roster-chip"
			class:is-active={rosterPlayer.id === activeId}
			class:is-stuck={rosterPlayer.inBlackHole}
			class:is-bankrupt={rosterPlayer.bankrupt}
			data-roster-player={rosterPlayer.id}
			data-bankrupt={rosterPlayer.bankrupt ? "true" : "false"}
			data-controller={rosterPlayer.controller}
			data-ai-profile={rosterPlayer.aiProfile ?? ""}
			title={`${rosterPlayer.name} — ${rosterPlayer.controller === "ai" ? `AI Pilot (${AI_PROFILE_LABELS[rosterPlayer.aiProfile ?? DEFAULT_AI_PROFILE]})` : "Human"}`}
			style:--player-color={playerColorOf(rosterPlayer, rosterPlayer.id)}
		>
			<span class="roster-token" aria-hidden="true">
				<RosterIcon class="size-2.5" />
			</span>
			<span class="flex min-w-0 flex-col leading-tight">
				<span class="roster-name truncate text-[0.56rem] font-semibold text-slate-200 sm:text-[0.64rem]">
					{rosterPlayer.name}
				</span>
				<span class="roster-credits truncate font-mono text-[0.52rem] text-slate-400 sm:text-[0.6rem]">
					{rosterPlayer.bankrupt ? "OUT" : rosterPlayer.credits}
				</span>
			</span>
		</div>
	{/each}
</div>

<style>
	.roster-grid {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(min(7.5rem, 100%), 1fr));
	}

	.roster-chip {
		display: flex;
		align-items: center;
		gap: 0.28rem;
		min-width: 0;
		padding: 0.26rem 0.3rem;
		border-radius: 0.5rem;
		border: 1px solid rgba(148, 163, 184, 0.14);
		background: rgba(15, 23, 42, 0.55);
		opacity: 0.72;
		transition: border-color 180ms ease, opacity 180ms ease, background 180ms ease;
	}

	.roster-chip.is-active {
		opacity: 1;
		border-color: color-mix(in srgb, var(--player-color) 62%, transparent);
		background: color-mix(in srgb, var(--player-color) 12%, rgba(15, 23, 42, 0.75));
		box-shadow: 0 0 14px color-mix(in srgb, var(--player-color) 18%, transparent);
	}

	.roster-chip.is-stuck .roster-token {
		outline: 1px solid #fb7185;
	}

	.roster-chip.is-bankrupt {
		opacity: 0.35;
		text-decoration: line-through;
	}

	.roster-token {
		display: grid;
		place-items: center;
		flex: 0 0 auto;
		width: 1.1rem;
		height: 1.1rem;
		border-radius: 999px;
		border: 1px solid var(--player-color);
		background: color-mix(in srgb, var(--player-color) 22%, #020617);
		color: #f8fafc;
		font-family: var(--font-mono, ui-monospace, monospace);
		font-size: 0.55rem;
		font-weight: 800;
		line-height: 1;
	}

	@media (prefers-reduced-motion: reduce) {
		.roster-chip {
			transition: none;
		}
	}
</style>
