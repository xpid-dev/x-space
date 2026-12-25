<script lang="ts">
	import { untrack } from "svelte";
	import { ScanSearch, X } from "@lucide/svelte";
	import { getSpace } from "$lib/engine/board";
	import { rentEscalationMultiplier } from "$lib/engine/escalation";
	import { gameStore } from "$lib/stores/game.svelte";
	import InspectorContent from "./InspectorContent.svelte";

	const inspected = $derived(gameStore.inspectedSpace);
	const snapshot = $derived(gameStore.state);
	const space = $derived(inspected !== null ? getSpace(inspected) : null);

	let closeButton = $state<HTMLButtonElement | null>(null);
	let panel = $state<HTMLDivElement | null>(null);
	let lastFocused: HTMLElement | null = null;

	$effect(() => {
		const open = gameStore.inspectedSpace !== null;
		if (open) {
			if (
				!lastFocused &&
				typeof document !== "undefined" &&
				document.activeElement instanceof HTMLElement
			) {
				lastFocused = document.activeElement;
			}
			untrack(() => closeButton?.focus());
		} else if (lastFocused) {
			if (lastFocused.isConnected) lastFocused.focus();
			lastFocused = null;
		}
	});

	function onKeydown(event: KeyboardEvent): void {
		if (event.key === "Escape" && gameStore.inspectedSpace !== null) {
			gameStore.closeInspector();
		}
	}

	function trapPanelFocus(event: KeyboardEvent): void {
		if (event.key !== "Tab" || !panel) return;
		const items = Array.from(
			panel.querySelectorAll<HTMLElement>('button:not([disabled]), [href], [tabindex]:not([tabindex="-1"])'),
		).filter((item) => item.getClientRects().length > 0);
		const first = items[0];
		const last = items[items.length - 1];
		if (!first || !last) return;
		const active = document.activeElement;
		if (event.shiftKey && (active === first || active === panel)) {
			event.preventDefault();
			last.focus();
		} else if (!event.shiftKey && active === last) {
			event.preventDefault();
			first.focus();
		}
	}
</script>

<svelte:window onkeydown={onKeydown} />

{#if inspected !== null && snapshot && space}
	<div class="inspector-layer" data-testid="inspector-layer">
		<button
			type="button"
			class="inspector-backdrop"
			tabindex="-1"
			aria-label="Close property inspector"
			onclick={() => gameStore.closeInspector()}
			data-testid="inspector-backdrop"
		></button>
		<div
			bind:this={panel}
			tabindex="-1"
			class="inspector-panel"
			role="dialog"
			aria-modal="true"
			aria-labelledby="inspector-title"
			onkeydown={trapPanelFocus}
			data-testid="property-inspector"
			data-space-index={space.index}
			style:--inspector-accent={space.kind === "property"
				? "var(--inspector-accent-fallback, #38bdf8)"
				: "#38bdf8"}
		>
			<header class="inspector-header">
				<div class="min-w-0">
					<p class="flex items-center gap-1.5 font-mono text-[0.58rem] uppercase tracking-[0.18em] text-sky-300/85">
						<ScanSearch class="size-3.5" />
						Sector Inspector // Record
					</p>
					<h2 id="inspector-title" class="mt-1 truncate text-base font-extrabold tracking-tight text-white sm:text-lg">
						{space.name}
					</h2>
				</div>
				<button
					bind:this={closeButton}
					type="button"
					class="grid size-11 shrink-0 place-items-center rounded-xl border border-white/15 bg-white/[0.04] text-slate-300 transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-2 focus-visible:outline-sky-400"
					aria-label="Close property inspector"
					data-testid="inspector-close"
					onclick={() => gameStore.closeInspector()}
				>
					<X class="size-5" />
				</button>
			</header>
			<div class="inspector-body">
				<InspectorContent spaceIndex={space.index} state={snapshot} />
			</div>
			<footer class="inspector-footer">
				<p class="font-mono text-[0.56rem] uppercase tracking-[0.14em] text-slate-400">
					View-only · turn paused
				</p>
				<span class="font-mono text-[0.56rem] uppercase tracking-[0.12em] text-slate-400">
					Round {snapshot.round} · ×{rentEscalationMultiplier(snapshot.round)} rent
				</span>
			</footer>
		</div>
	</div>
{/if}

<style>
	.inspector-layer {
		position: fixed;
		inset: 0;
		z-index: 40;
		display: flex;
		align-items: flex-end;
		justify-content: center;
		pointer-events: none;
	}

	.inspector-backdrop {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		border: 0;
		padding: 0;
		background: radial-gradient(circle at 50% 45%, rgba(56, 189, 248, 0.06), transparent 55%),
			rgba(2, 6, 23, 0.56);
		backdrop-filter: blur(3px);
		pointer-events: auto;
		cursor: default;
		animation: inspector-backdrop-in 160ms ease-out both;
	}

	.inspector-panel {
		position: relative;
		z-index: 1;
		display: flex;
		flex-direction: column;
		width: min(26rem, 100%);
		max-height: min(82dvh, 44rem);
		overflow: hidden;
		border: 1px solid rgba(148, 163, 184, 0.18);
		border-bottom: 0;
		border-radius: 1.1rem 1.1rem 0 0;
		background:
			radial-gradient(circle at 15% 0%, rgba(56, 189, 248, 0.13), transparent 48%),
			rgba(4, 9, 24, 0.97);
		box-shadow: 0 -18px 70px rgba(2, 6, 23, 0.8);
		backdrop-filter: blur(18px);
		pointer-events: auto;
		animation: inspector-panel-in 220ms cubic-bezier(0.22, 1, 0.36, 1) both;
	}

	.inspector-panel::before {
		content: "";
		position: absolute;
		inset: 0 0 auto;
		height: 1px;
		background: linear-gradient(90deg, transparent, rgba(125, 211, 252, 0.85), transparent);
		pointer-events: none;
	}

	.inspector-header {
		display: flex;
		flex: 0 0 auto;
		align-items: center;
		justify-content: space-between;
		gap: 0.75rem;
		padding: 0.75rem 0.85rem 0.65rem 1rem;
		border-bottom: 1px solid rgba(148, 163, 184, 0.12);
	}

	.inspector-body {
		flex: 1 1 auto;
		min-height: 0;
		overflow-y: auto;
		padding: 0.85rem 1rem 0.95rem;
		scrollbar-width: thin;
		scrollbar-color: rgba(148, 163, 184, 0.45) transparent;
	}

	.inspector-footer {
		display: flex;
		flex: 0 0 auto;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 0.35rem 0.75rem;
		padding: 0.55rem 1rem 0.7rem;
		border-top: 1px solid rgba(148, 163, 184, 0.1);
		background: rgba(2, 6, 23, 0.55);
	}

	@keyframes inspector-backdrop-in {
		from {
			opacity: 0;
		}
		to {
			opacity: 1;
		}
	}

	@keyframes inspector-panel-in {
		from {
			opacity: 0;
			translate: 0 18px;
		}
		to {
			opacity: 1;
			translate: 0 0;
		}
	}

	@media (min-width: 700px) {
		.inspector-layer {
			align-items: center;
			justify-content: flex-end;
			padding: 4.4rem 1rem 1rem;
		}

		.inspector-panel {
			width: min(25rem, 100%);
			max-height: min(calc(100dvh - 5.4rem), 46rem);
			border-bottom: 1px solid rgba(148, 163, 184, 0.18);
			border-radius: 1.1rem;
			box-shadow: 0 24px 80px rgba(2, 6, 23, 0.85);
			animation-name: inspector-panel-in-desktop;
		}

		@keyframes inspector-panel-in-desktop {
			from {
				opacity: 0;
				translate: 18px 0;
			}
			to {
				opacity: 1;
				translate: 0 0;
			}
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.inspector-backdrop,
		.inspector-panel {
			animation: none;
		}
	}
</style>
