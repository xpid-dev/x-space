<script lang="ts">
	import { gameStore, type TurnAnnouncement } from "$lib/stores/game.svelte";
	import { playerColorOf } from "$lib/theme/colors";
	import { shipIconComponent } from "$lib/theme/shipIcons";

	const HOLD_MS = 1450;
	const EXIT_MS = 220;

	let displayed = $state<TurnAnnouncement | null>(null);
	let leaving = $state(false);
	let holdTimer: ReturnType<typeof setTimeout> | null = null;
	let exitTimer: ReturnType<typeof setTimeout> | null = null;

	const player = $derived(
		gameStore.state?.players.find((candidate) => candidate.id === displayed?.playerId) ?? null,
	);
	const accent = $derived(playerColorOf(player, displayed?.playerId ?? 0));
	const Icon = $derived(shipIconComponent(player?.icon));

	function clearTimers(): void {
		if (holdTimer !== null) {
			clearTimeout(holdTimer);
			holdTimer = null;
		}
		if (exitTimer !== null) {
			clearTimeout(exitTimer);
			exitTimer = null;
		}
	}

	$effect(() => {
		const announcement = gameStore.turnAnnouncement;
		if (!announcement) return;
		clearTimers();
		leaving = false;
		displayed = announcement;
		holdTimer = setTimeout(() => {
			leaving = true;
			exitTimer = setTimeout(() => {
				leaving = false;
				displayed = null;
				gameStore.dismissTurnAnnouncement(announcement.id);
			}, EXIT_MS);
		}, HOLD_MS);
	});

	$effect(() => {
		return () => {
			clearTimers();
		};
	});
</script>

<div
	class="turn-banner-slot"
	class:is-active={displayed !== null && player !== null}
	data-testid="turn-banner-slot"
	data-active={displayed !== null && player !== null ? "true" : "false"}
	style:--player-color={accent}
>
	{#if displayed && player}
		{#key displayed.id}
			<div
				class="turn-banner"
				class:is-leaving={leaving}
				role="status"
				aria-live="polite"
				data-testid="turn-banner"
				data-turn-player={displayed.playerId}
				data-round={displayed.round}
			>
				<span class="banner-beam" aria-hidden="true"></span>
				<span class="banner-token" aria-hidden="true">
					<Icon class="size-3" />
				</span>
				<span class="banner-copy">
					<strong class="banner-name">{player.name}</strong>
					<span class="banner-action">is at the helm</span>
				</span>
				<span class="banner-meta">
					Round {displayed.round} · Seat {player.id + 1}
				</span>
			</div>
		{/key}
	{/if}
</div>

<style>
	.turn-banner-slot {
		position: relative;
		z-index: 18;
		flex: 0 0 auto;
		height: 2rem;
		overflow: hidden;
		background: transparent;
		border-bottom: 1px solid transparent;
		transition: border-color 160ms ease;
	}

	.turn-banner-slot.is-active {
		background: rgba(2, 6, 23, 0.55);
		border-bottom-color: color-mix(in srgb, var(--player-color, #38bdf8) 18%, transparent);
	}

	.turn-banner {
		position: relative;
		display: flex;
		align-items: center;
		justify-content: center;
		gap: 0.45rem;
		height: 100%;
		padding: 0 0.6rem;
		background:
			linear-gradient(
				90deg,
				transparent,
				color-mix(in srgb, var(--player-color) 14%, transparent) 22%,
				color-mix(in srgb, var(--player-color) 14%, transparent) 78%,
				transparent
			);
		animation: turn-banner-in 220ms cubic-bezier(0.22, 1, 0.36, 1) both;
		pointer-events: none;
	}

	.turn-banner.is-leaving {
		animation: turn-banner-out 220ms ease-in both;
	}

	.banner-beam {
		position: absolute;
		inset: auto 0 0;
		height: 1px;
		background: linear-gradient(
			90deg,
			transparent,
			color-mix(in srgb, var(--player-color) 80%, white 10%),
			transparent
		);
		opacity: 0.8;
	}

	.banner-token {
		display: grid;
		place-items: center;
		width: 1.25rem;
		height: 1.25rem;
		flex: 0 0 auto;
		border-radius: 999px;
		border: 1px solid color-mix(in srgb, var(--player-color) 78%, white 12%);
		background: color-mix(in srgb, var(--player-color) 20%, #020617);
		color: color-mix(in srgb, var(--player-color) 78%, white 20%);
		box-shadow: 0 0 10px color-mix(in srgb, var(--player-color) 32%, transparent);
	}

	.banner-copy {
		display: inline-flex;
		align-items: baseline;
		gap: 0.3rem;
		min-width: 0;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
		font-size: 0.68rem;
		color: rgb(203 213 225);
	}

	.banner-name {
		color: color-mix(in srgb, var(--player-color) 72%, white 28%);
		font-weight: 800;
	}

	.banner-action {
		color: rgb(148 163 184);
	}

	.banner-meta {
		display: none;
		font-family: var(--font-mono, ui-monospace, monospace);
		font-size: 0.56rem;
		letter-spacing: 0.12em;
		text-transform: uppercase;
		color: rgb(148 163 184);
		white-space: nowrap;
	}

	@keyframes turn-banner-in {
		from {
			opacity: 0;
			translate: 0 -6px;
		}
		to {
			opacity: 1;
			translate: 0 0;
		}
	}

	@keyframes turn-banner-out {
		from {
			opacity: 1;
			translate: 0 0;
		}
		to {
			opacity: 0;
			translate: 0 -5px;
		}
	}

	@media (min-width: 640px) {
		.turn-banner-slot {
			height: 2.15rem;
		}
		.banner-copy {
			font-size: 0.74rem;
		}
		.banner-meta {
			display: inline;
			margin-left: 0.35rem;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.turn-banner,
		.turn-banner.is-leaving {
			animation: none;
		}
	}
</style>
