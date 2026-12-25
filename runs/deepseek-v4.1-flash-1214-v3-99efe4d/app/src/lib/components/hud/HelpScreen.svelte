<script lang="ts">
	import { BookOpen, X } from "@lucide/svelte";
	import { Dialog, DialogContent, DialogDescription, DialogTitle } from "$lib/components/ui/dialog";
	import { gameStore } from "$lib/stores/game.svelte";
	import { currentHelpSection } from "$lib/utils/helpScroll";
	import HelpBody from "./HelpBody.svelte";

	import "$lib/styles/help.css";

	let bodyEl = $state<HTMLElement | null>(null);
	let activeSection = $state("objective");

	$effect(() => {
		if (gameStore.helpOpen && bodyEl) {
			bodyEl.scrollTop = 0;
			activeSection = "objective";
		}
	});

	const sections = [
		{ id: "objective", label: "Objective" },
		{ id: "turn", label: "Turn" },
		{ id: "spaces", label: "Spaces" },
		{ id: "economy", label: "Economy" },
		{ id: "cards", label: "Cards" },
		{ id: "modifiers", label: "Modifiers" },
		{ id: "controls", label: "Controls" },
	] as const;

	function trackScroll(): void {
		if (bodyEl) activeSection = currentHelpSection(bodyEl, sections.map((entry) => entry.id));
	}

	function jumpToSection(id: string): void {
		activeSection = id;
		const body = document.querySelector<HTMLElement>('[data-testid="help-body"]');
		const target = document.getElementById(`help-${id}`);
		if (!body || !target) return;
		const bodyRect = body.getBoundingClientRect();
		const targetRect = target.getBoundingClientRect();
		const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
		body.scrollTo({
			top: Math.max(0, body.scrollTop + targetRect.top - bodyRect.top - 6),
			behavior: reduceMotion ? "auto" : "smooth",
		});
	}
</script>

<Dialog
	open={gameStore.helpOpen}
	onOpenChange={(open) => {
		if (!open) gameStore.closeHelp();
	}}
>
	<DialogContent
		showClose={false}
		overlayClass="action-overlay"
		class="action-dialog help-dialog flex max-h-[calc(100dvh-1.5rem)] w-[min(54rem,calc(100vw-1.5rem))] max-w-none flex-col gap-0 overflow-hidden border-white/10 bg-slate-950/95 p-0 text-slate-100 shadow-[0_30px_100px_rgba(2,6,23,0.88)] backdrop-blur-xl"
		data-testid="help-screen"
	>
		<div
			class="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-sky-300 to-transparent opacity-80"
			aria-hidden="true"
		></div>
		<header class="help-header flex shrink-0 items-start justify-between gap-3 border-b border-white/10 px-4 py-3.5 sm:px-6 sm:py-5">
			<div class="min-w-0">
				<p class="hidden items-center gap-1.5 font-mono text-[0.6rem] uppercase tracking-[0.2em] text-sky-300/85 sm:flex sm:text-[0.66rem]">
					<BookOpen class="size-3.5" />
					Orbital Field Manual // Rules Reference
				</p>
				<DialogTitle class="mt-1.5 text-xl font-extrabold tracking-tight text-white sm:text-2xl">
					How to Play Space Monopoly
				</DialogTitle>
				<DialogDescription class="mt-1 text-xs leading-relaxed text-slate-400 sm:text-sm">
					2–4 commanders — human, AI Pilot, or mixed. One 28-sector ring. Everything before launch.
				</DialogDescription>
			</div>
			<button
				type="button"
				class="help-close grid size-12 shrink-0 place-items-center rounded-xl border border-white/15 bg-white/[0.04] text-slate-300 transition-colors hover:bg-white/10 hover:text-white"
				aria-label="Close help"
				data-testid="help-close"
				onclick={() => gameStore.closeHelp()}
			>
				<X class="size-5" />
			</button>
		</header>

		<nav
			class="help-nav flex shrink-0 flex-wrap gap-1.5 border-b border-white/10 px-4 py-2 sm:px-6"
			aria-label="Help sections"
		>
			{#each sections as section (section.id)}
				<a
					class="help-nav-chip"
					class:is-active={activeSection === section.id}
					aria-current={activeSection === section.id ? "true" : undefined}
					href={`#help-${section.id}`}
					onclick={(event) => {
						event.preventDefault();
						jumpToSection(section.id);
					}}
				>
					{section.label}
				</a>
			{/each}
		</nav>

		<div
			class="help-body min-h-0 overflow-y-auto px-4 py-4 pb-6 sm:px-6 sm:py-5 sm:pb-7"
			bind:this={bodyEl}
			data-testid="help-body"
			onscroll={trackScroll}
		>
			<HelpBody />
		</div>
	</DialogContent>
</Dialog>
