<script lang="ts">
	import ShipToken from "$lib/components/board/ShipToken.svelte";
	import { TURN_LIMIT_ROUNDS } from "$lib/engine/game";
	import type { GameState, ShipIconId } from "$lib/engine/types";
	import { playerColor } from "$lib/playerTheme";

	let { game }: { game: GameState } = $props();

	interface HandoffSnapshot {
		readonly key: string;
		readonly playerId: number;
		readonly name: string;
		readonly colorIndex: number;
		readonly shipIcon: ShipIconId;
		readonly round: number;
	}

	let visible = $state(false);
	let shown = $state<HandoffSnapshot | null>(null);
	let previousKey: string | null = null;
	let timer: ReturnType<typeof setTimeout> | undefined;

	const color = $derived(shown ? playerColor(shown.colorIndex) : null);

	$effect(() => {
		const playerIndex = game.currentPlayerIndex;
		const round = game.round;
		const winnerId = game.winnerId;
		const active = game.players[playerIndex];
		if (!active || winnerId !== null) {
			visible = false;
			return;
		}
		const key = `${playerIndex}:${round}`;
		if (key === previousKey) return;
		previousKey = key;
		shown = {
			key,
			playerId: active.id,
			name: active.name,
			colorIndex: active.colorIndex,
			shipIcon: active.shipIcon,
			round,
		};
		visible = true;
		if (timer) clearTimeout(timer);
		timer = setTimeout(() => {
			visible = false;
		}, 2400);
	});

	$effect(() => {
		return () => {
			if (timer) clearTimeout(timer);
		};
	});
</script>

{#if shown}
	<div
		class="turn-toast"
		class:turn-toast--visible={visible}
		style:--handoff-color={color?.hex ?? "#22d3ee"}
		style:--handoff-glow={color?.glow ?? "rgba(34, 211, 238, 0.55)"}
		style:--handoff-ink={color?.ink ?? "#042f36"}
		role="status"
		aria-live="polite"
		data-testid="turn-banner"
		data-player={shown.playerId}
		data-visible={visible ? "true" : "false"}
	>
		<span class="turn-toast__token">
			<ShipToken
				playerId={shown.playerId}
				colorIndex={shown.colorIndex}
				shipIcon={shown.shipIcon}
			/>
		</span>
		<span class="turn-toast__copy">
			<span class="turn-toast__eyebrow">HOTSEAT HANDOFF · ROUND {String(shown.round).padStart(2, "0")}{game.modifiers.turnLimit ? ` / ${TURN_LIMIT_ROUNDS}` : ""}</span>
			<span class="turn-toast__name" data-testid="turn-banner-name">{shown.name}'s turn</span>
		</span>
		<span class="turn-toast__hint">Pass the controls</span>
	</div>
{/if}

<style>
	.turn-toast {
		position: absolute;
		top: -2.15rem;
		left: 50%;
		z-index: 20;
		display: flex;
		align-items: center;
		gap: 0.5rem;
		max-width: calc(100% - 1.2rem);
		padding: 0.34rem 0.7rem 0.34rem 0.4rem;
		border-radius: 999px;
		border: 1px solid color-mix(in oklab, var(--handoff-color) 58%, rgba(148, 163, 184, 0.2));
		background:
			linear-gradient(
				120deg,
				color-mix(in oklab, var(--handoff-color) 16%, rgba(7, 13, 28, 0.94)),
				rgba(4, 8, 18, 0.94)
			);
		box-shadow:
			0 12px 30px -14px rgba(0, 0, 0, 0.9),
			0 0 26px -10px var(--handoff-glow),
			inset 0 1px 0 rgba(255, 255, 255, 0.1);
		backdrop-filter: blur(10px);
		pointer-events: none;
		opacity: 0;
		transform: translate(-50%, -10px) scale(0.95);
		transition:
			opacity 220ms ease,
			transform 300ms cubic-bezier(0.22, 1, 0.36, 1);
	}

	.turn-toast--visible {
		opacity: 1;
		transform: translate(-50%, 0) scale(1);
	}

	.turn-toast__token {
		display: block;
		flex: none;
		width: 1.55rem;
		height: 1.55rem;
	}

	.turn-toast__copy {
		display: flex;
		flex-direction: column;
		gap: 0.05rem;
		min-width: 0;
		line-height: 1.15;
	}

	.turn-toast__eyebrow {
		font-family: var(--font-mono);
		font-size: 0.42rem;
		font-weight: 700;
		letter-spacing: 0.13em;
		color: color-mix(in oklab, var(--handoff-color) 72%, white);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.turn-toast__name {
		font-size: 0.72rem;
		font-weight: 800;
		color: var(--foreground);
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.turn-toast__hint {
		flex: none;
		padding-left: 0.45rem;
		border-left: 1px solid rgba(148, 163, 184, 0.2);
		font-family: var(--font-mono);
		font-size: 0.44rem;
		font-weight: 700;
		letter-spacing: 0.08em;
		text-transform: uppercase;
		color: var(--muted-foreground);
		white-space: nowrap;
	}

	@media (max-width: 560px) {
		.turn-toast__hint {
			display: none;
		}
	}
</style>
