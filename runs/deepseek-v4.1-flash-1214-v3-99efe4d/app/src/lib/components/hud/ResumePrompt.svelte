<script lang="ts">
	import { Clock3, Orbit, Play, RotateCcw, Save, Users } from "@lucide/svelte";
	import { Button } from "$lib/components/ui/button";
	import { gameStore } from "$lib/stores/game.svelte";

	const summary = $derived(gameStore.resumeSummary);
	let panel = $state<HTMLDivElement | null>(null);

	function focusOnMount(node: HTMLElement): { destroy: () => void } {
		const timer = window.setTimeout(() => {
			if (node.isConnected && !node.contains(document.activeElement)) node.focus();
		}, 0);
		return { destroy: () => window.clearTimeout(timer) };
	}

	function trapResumeFocus(event: KeyboardEvent): void {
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

	function savedTime(timestamp: number): string {
		try {
			return new Intl.DateTimeFormat(undefined, {
				hour: "numeric",
				minute: "2-digit",
			}).format(new Date(timestamp));
		} catch {
			return "recently";
		}
	}
</script>

{#if gameStore.resumePrompt && gameStore.screen === "setup"}
	<div class="resume-layer" data-testid="resume-prompt">
		<div
			bind:this={panel}
			use:focusOnMount
			tabindex="-1"
			class="resume-panel"
			role="dialog"
			aria-modal="true"
			aria-labelledby="resume-title"
			onkeydown={trapResumeFocus}
		>
			<div class="resume-orbit" aria-hidden="true"></div>
			<div class="relative flex items-start gap-3">
				<span
					class="grid size-11 shrink-0 place-items-center rounded-xl border border-sky-400/35 bg-sky-400/10 text-sky-200"
					aria-hidden="true"
				>
					<Save class="size-5" />
				</span>
				<div class="min-w-0">
					<p
						class="flex items-center gap-1.5 font-mono text-[0.58rem] uppercase tracking-[0.18em] text-sky-300/85"
					>
						<Orbit class="size-3.5" />
						Orbital Archive // Save Found
					</p>
					<h2 id="resume-title" class="mt-1 text-xl font-extrabold tracking-tight text-white">
						Resume your mission?
					</h2>
					<p class="mt-1.5 text-xs leading-relaxed text-slate-400">
						A mission in progress was auto-saved on this device. Continue where you left off or
						start a fresh flight plan.
					</p>
				</div>
			</div>

			{#if summary}
				<div
					class="mt-4 grid grid-cols-2 gap-2"
					data-testid="resume-summary"
					data-round={summary.round}
					data-players={summary.playerCount}
				>
					<div class="resume-stat">
						<p class="resume-stat-label">Progress</p>
						<p class="resume-stat-value">Round {summary.round}</p>
					</div>
					<div class="resume-stat">
						<p class="resume-stat-label">
							<Users class="mr-1 inline size-3" aria-hidden="true" /> Crew
						</p>
						<p class="resume-stat-value">{summary.playerCount} commanders</p>
					</div>
					<div class="resume-stat">
						<p class="resume-stat-label">Active turn</p>
						<p class="resume-stat-value truncate">{summary.activeName}</p>
					</div>
					<div class="resume-stat">
						<p class="resume-stat-label">
							<Clock3 class="mr-1 inline size-3" aria-hidden="true" /> Saved
						</p>
						<p class="resume-stat-value">{savedTime(summary.savedAt)}</p>
					</div>
				</div>
			{/if}

			<div class="mt-4 grid gap-2 sm:grid-cols-2">
				<Button
					type="button"
					class="min-h-12 w-full bg-sky-400 text-sm font-bold text-slate-950 shadow-[0_0_28px_rgba(56,189,248,0.28)] hover:bg-sky-300"
					data-testid="resume-game"
					onclick={() => gameStore.resumeGame()}
				>
					<Play class="size-4" />
					Resume Game
				</Button>
				<Button
					type="button"
					variant="outline"
					class="min-h-12 w-full border-white/15 bg-white/[0.03] text-sm text-slate-200 hover:bg-white/10 hover:text-white"
					data-testid="start-new-game"
					onclick={() => gameStore.discardSavedGame()}
				>
					<RotateCcw class="size-4" />
					Start New Game
				</Button>
			</div>
			<p class="mt-2.5 text-center text-[0.7rem] leading-snug text-slate-400">
				Starting a new game permanently clears the saved mission.
			</p>
		</div>
	</div>
{/if}

<style>
	.resume-layer {
		position: fixed;
		inset: 0;
		z-index: 65;
		display: grid;
		place-items: center;
		padding: 1rem;
		background:
			radial-gradient(circle at 50% 35%, rgba(56, 189, 248, 0.1), transparent 55%),
			rgba(2, 6, 23, 0.76);
		backdrop-filter: blur(10px);
		animation: resume-backdrop 200ms ease-out both;
	}

	.resume-panel {
		position: relative;
		width: min(31rem, 100%);
		overflow: hidden;
		border: 1px solid rgba(125, 211, 252, 0.24);
		border-radius: 1.25rem;
		padding: 1.15rem;
		background:
			radial-gradient(circle at 8% 0%, rgba(56, 189, 248, 0.16), transparent 48%),
			linear-gradient(165deg, rgba(15, 23, 42, 0.98), rgba(3, 7, 18, 0.99));
		box-shadow:
			0 0 0 1px rgba(255, 255, 255, 0.03) inset,
			0 30px 90px rgba(2, 6, 23, 0.9),
			0 0 50px rgba(56, 189, 248, 0.12);
		animation: resume-panel-in 260ms cubic-bezier(0.22, 1, 0.36, 1) both;
	}

	.resume-panel:focus {
		outline: none;
	}

	.resume-orbit {
		position: absolute;
		top: -6rem;
		right: -5rem;
		width: 14rem;
		height: 14rem;
		border-radius: 999px;
		border: 1px solid rgba(125, 211, 252, 0.14);
		box-shadow:
			0 0 0 1.6rem rgba(56, 189, 248, 0.03),
			0 0 0 3.4rem rgba(192, 132, 252, 0.025);
		pointer-events: none;
	}

	.resume-stat {
		min-width: 0;
		border: 1px solid rgba(148, 163, 184, 0.12);
		border-radius: 0.65rem;
		background: rgba(2, 6, 23, 0.45);
		padding: 0.5rem 0.65rem;
	}

	.resume-stat-label {
		font-family: var(--font-mono, ui-monospace, monospace);
		font-size: 0.55rem;
		letter-spacing: 0.12em;
		text-transform: uppercase;
		color: rgb(148, 163, 184);
	}

	.resume-stat-value {
		margin-top: 0.15rem;
		font-family: var(--font-mono, ui-monospace, monospace);
		font-size: 0.76rem;
		font-weight: 700;
		color: rgb(241, 245, 249);
	}

	@keyframes resume-backdrop {
		from {
			opacity: 0;
		}
		to {
			opacity: 1;
		}
	}

	@keyframes resume-panel-in {
		from {
			opacity: 0;
			transform: translateY(14px) scale(0.985);
		}
		to {
			opacity: 1;
			transform: translateY(0) scale(1);
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.resume-layer,
		.resume-panel {
			animation: none;
		}
	}
</style>
