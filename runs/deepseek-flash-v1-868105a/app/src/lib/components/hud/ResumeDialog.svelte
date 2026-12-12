<script lang="ts">
	import { History, Rocket, Trash2 } from '@lucide/svelte';
	import { Badge } from '$lib/components/ui/badge';
	import { Button } from '$lib/components/ui/button';
	import {
		Content as DialogContent,
		Description as DialogDescription,
		Footer as DialogFooter,
		Header as DialogHeader,
		Root as DialogRoot,
		Title as DialogTitle
	} from '$lib/components/ui/dialog';
	import type { ResumeOffer } from '$lib/stores/game.svelte';

	let {
		offer,
		onResume,
		onFresh
	}: {
		offer: ResumeOffer;
		onResume: () => void;
		onFresh: () => void;
	} = $props();

	let savedLabel = $derived(formatSavedAt(offer.summary.savedAt));
	let statusLabel = $derived(
		offer.summary.status === 'finished' ? 'Mission complete' : 'In progress'
	);
	let turnLabel = $derived(
		`Round ${offer.summary.round} · Turn ${offer.summary.turn}`
	);

	function formatSavedAt(timestamp: number): string {
		if (!timestamp) return 'last session';
		const date = new Date(timestamp);
		if (Number.isNaN(date.getTime())) return 'last session';
		return new Intl.DateTimeFormat(undefined, {
			month: 'short',
			day: 'numeric',
			hour: '2-digit',
			minute: '2-digit'
		}).format(date);
	}
</script>

<DialogRoot open={true}>
	<DialogContent
		class="resume-dialog"
		showClose={false}
		data-testid="resume-dialog"
		onEscapeKeydown={(event) => event.preventDefault()}
		onInteractOutside={(event) => event.preventDefault()}
	>
		<DialogHeader class="resume-header">
			<DialogTitle class="resume-title">Resume your voyage?</DialogTitle>
			<DialogDescription class="resume-description">
				Mission Control recovered an in-progress match from {savedLabel}. Resume it exactly where
				you left off, or launch a fresh crew with the same pilots.
			</DialogDescription>
		</DialogHeader>

		<div class="resume-card">
			<div class="resume-orbit" aria-hidden="true">
				<History size={26} strokeWidth={1.4} />
			</div>
			<div class="resume-copy">
				<div class="resume-meta">
					<Badge variant="outline" class="resume-badge" data-testid="resume-status">
						{statusLabel}
					</Badge>
					<span class="resume-turn" data-testid="resume-turn">{turnLabel}</span>
				</div>
				<p class="resume-current">
					{offer.summary.currentPlayerName}
					<span class="resume-awaiting">awaiting orders</span>
				</p>
				<p class="resume-crew">
					{offer.summary.playerCount} pilots ·
					{offer.summary.activePlayerCount} ships active
				</p>
			</div>
		</div>

		<div class="crew-chips" aria-label="Saved pilots">
			{#each offer.summary.playerNames as name, index (name + index)}
				<span class="crew-chip">
					<span class="crew-index">P{index + 1}</span>
					{name}
				</span>
			{/each}
		</div>

		<DialogFooter class="resume-actions">
			<Button
				variant="outline"
				class="fresh-button"
				onclick={onFresh}
				data-testid="fresh-game-button"
			>
				<Trash2 size={15} strokeWidth={2} aria-hidden="true" />
				Start New Game
			</Button>
			<Button class="resume-button" onclick={onResume} data-testid="resume-game-button">
				<Rocket size={16} strokeWidth={2.1} aria-hidden="true" />
				Resume Game
			</Button>
		</DialogFooter>
	</DialogContent>
</DialogRoot>

<style>
	:global(.resume-dialog) {
		width: min(94vw, 30rem);
		border-color: rgb(56 189 248 / 0.28);
		background:
			radial-gradient(ellipse at 22% -10%, rgb(34 211 238 / 0.14), transparent 46%),
			linear-gradient(155deg, #0d1830, #060b18 72%);
		box-shadow:
			0 36px 90px -34px rgb(0 0 0 / 0.95),
			inset 0 1px 0 rgb(255 255 255 / 0.06);
	}

	:global(.resume-header) {
		gap: 0.3rem;
	}

	:global(.resume-title) {
		color: #f8fafc;
		font-size: clamp(1.35rem, 3.4vw, 1.8rem);
		font-weight: 750;
		letter-spacing: -0.03em;
	}

	:global(.resume-description) {
		color: #94a3b8;
		font-size: 0.84rem;
		line-height: 1.5;
	}

	.resume-card {
		display: flex;
		align-items: center;
		gap: 0.85rem;
		padding: 0.85rem;
		border: 1px solid rgb(148 163 184 / 0.2);
		border-radius: 0.85rem;
		background:
			linear-gradient(120deg, rgb(34 211 238 / 0.09), transparent 62%),
			rgb(8 15 30 / 0.7);
	}

	.resume-orbit {
		display: grid;
		width: 3rem;
		aspect-ratio: 1;
		flex: none;
		place-items: center;
		border: 1px solid rgb(56 189 248 / 0.35);
		border-radius: 999px;
		background: radial-gradient(circle, rgb(8 47 73 / 0.9), rgb(6 11 23 / 0.9) 72%);
		color: #38bdf8;
	}

	.resume-copy {
		min-width: 0;
	}

	.resume-meta {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.45rem;
	}

	:global(.resume-badge) {
		border-color: rgb(52 211 153 / 0.4);
		background: rgb(6 78 59 / 0.35);
		color: #6ee7b7;
		font-size: 0.6rem;
		letter-spacing: 0.04em;
		text-transform: uppercase;
	}

	.resume-turn {
		color: #8b9bb0;
		font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
		font-size: 0.68rem;
		letter-spacing: 0.02em;
	}

	.resume-current {
		margin-top: 0.3rem;
		color: #f1f5f9;
		font-size: 1.05rem;
		font-weight: 650;
		letter-spacing: -0.015em;
	}

	.resume-awaiting {
		margin-left: 0.3rem;
		color: #8b9bb0;
		font-size: 0.72rem;
		font-weight: 500;
	}

	.resume-crew {
		margin-top: 0.1rem;
		color: #a3b2c6;
		font-size: 0.72rem;
	}

	.crew-chips {
		display: flex;
		flex-wrap: wrap;
		gap: 0.35rem;
	}

	.crew-chip {
		display: inline-flex;
		align-items: center;
		gap: 0.32rem;
		padding: 0.24rem 0.5rem;
		border: 1px solid rgb(148 163 184 / 0.16);
		border-radius: 999px;
		background: rgb(15 23 42 / 0.5);
		color: #cbd5e1;
		font-size: 0.7rem;
	}

	.crew-index {
		color: #38bdf8;
		font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
		font-size: 0.62rem;
		font-weight: 700;
	}

	:global(.resume-actions) {
		display: flex;
		gap: 0.5rem;
	}

	:global(.resume-button) {
		flex: 1.3;
		font-weight: 650;
		box-shadow: 0 10px 26px -12px rgb(34 211 238 / 0.55);
	}

	:global(.fresh-button) {
		flex: 1;
		border-color: rgb(148 163 184 / 0.24);
		color: #cbd5e1;
	}

	:global(.fresh-button:hover) {
		border-color: rgb(248 113 113 / 0.4);
		color: #fecaca;
	}

	@media (max-width: 520px) {
		:global(.resume-actions) {
			flex-direction: column-reverse;
		}
	}
</style>
