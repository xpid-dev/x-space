<script lang="ts">
	import type { Snippet } from "svelte";
	import * as Dialog from "$lib/components/ui/dialog";

	type DialogTone = "cyan" | "amber" | "rose" | "violet" | "emerald";

	const TONE_ACCENT: Record<DialogTone, string> = {
		cyan: "#22d3ee",
		amber: "#fbbf24",
		rose: "#fb7185",
		violet: "#a78bfa",
		emerald: "#34d399",
	};

	let {
		open,
		onOpenChange = () => {},
		eyebrow,
		title,
		description,
		tone = "cyan",
		testId,
		dismissible = true,
		icon,
		children,
		footer,
	}: {
		open: boolean;
		onOpenChange?: (open: boolean) => void;
		eyebrow: string;
		title: string;
		description: string;
		tone?: DialogTone;
		testId?: string;
		dismissible?: boolean;
		icon?: Snippet;
		children?: Snippet;
		footer?: Snippet;
	} = $props();

	const accent = $derived(TONE_ACCENT[tone]);
</script>

<Dialog.Root {open} {onOpenChange}>
	<Dialog.Content
		class="dialog-panel game-dialog"
		style={`--dialog-accent: ${accent}`}
		data-tone={tone}
		data-testid={testId}
		showClose={false}
		onEscapeKeydown={(event) => {
			if (!dismissible) event.preventDefault();
		}}
		onInteractOutside={(event) => {
			if (!dismissible) event.preventDefault();
		}}
	>
		<span class="dialog-accent-line" aria-hidden="true"></span>
		<div class="dialog-body">
			<header class="dialog-head">
				{#if icon}
					<span class="dialog-icon" aria-hidden="true">{@render icon()}</span>
				{/if}
				<div class="dialog-heading">
					<span class="dialog-eyebrow">{eyebrow}</span>
					<Dialog.Title class="dialog-title">{title}</Dialog.Title>
					<Dialog.Description class="dialog-desc">{description}</Dialog.Description>
				</div>
			</header>

			{#if children}
				<div class="dialog-content">
					{@render children()}
				</div>
			{/if}

			{#if footer}
				<footer class="dialog-actions">
					{@render footer()}
				</footer>
			{/if}
		</div>
	</Dialog.Content>
</Dialog.Root>

<style>
	.dialog-accent-line {
		position: absolute;
		inset: 0 0 auto 0;
		height: 2px;
		background: linear-gradient(
			90deg,
			transparent,
			var(--dialog-accent),
			color-mix(in oklab, var(--dialog-accent) 55%, white),
			transparent
		);
		box-shadow: 0 0 18px color-mix(in oklab, var(--dialog-accent) 65%, transparent);
		z-index: 1;
	}

	.dialog-body {
		position: relative;
		display: flex;
		flex-direction: column;
		min-height: 0;
		max-height: inherit;
		overflow: hidden;
	}

	.dialog-head {
		display: flex;
		align-items: flex-start;
		gap: 0.8rem;
		padding: 1.15rem 1.25rem 0.85rem;
		border-bottom: 1px solid rgba(148, 163, 184, 0.12);
		background:
			radial-gradient(
				circle at 12% 0%,
				color-mix(in oklab, var(--dialog-accent) 16%, transparent),
				transparent 58%
			),
			linear-gradient(180deg, rgba(18, 30, 54, 0.55), transparent);
	}

	.dialog-icon {
		display: grid;
		place-items: center;
		flex: none;
		width: 2.35rem;
		height: 2.35rem;
		border-radius: 0.75rem;
		border: 1px solid color-mix(in oklab, var(--dialog-accent) 40%, rgba(148, 163, 184, 0.2));
		background: color-mix(in oklab, var(--dialog-accent) 14%, rgba(5, 11, 24, 0.85));
		color: color-mix(in oklab, var(--dialog-accent) 78%, white);
		box-shadow:
			0 0 18px -6px color-mix(in oklab, var(--dialog-accent) 70%, transparent),
			inset 0 1px 0 rgba(255, 255, 255, 0.08);
	}

	.dialog-icon :global(svg) {
		width: 1.15rem;
		height: 1.15rem;
	}

	.dialog-heading {
		display: flex;
		flex-direction: column;
		gap: 0.25rem;
		min-width: 0;
	}

	.dialog-eyebrow {
		font-family: var(--font-mono);
		font-size: 0.58rem;
		font-weight: 700;
		letter-spacing: 0.16em;
		text-transform: uppercase;
		color: color-mix(in oklab, var(--dialog-accent) 78%, white);
	}

	:global(.game-dialog .dialog-title) {
		font-size: clamp(1.15rem, 2.4vw, 1.4rem);
		font-weight: 800;
		line-height: 1.12;
		letter-spacing: -0.03em;
		color: var(--foreground);
	}

	:global(.game-dialog .dialog-desc) {
		margin: 0;
		font-size: 0.78rem;
		line-height: 1.55;
		color: var(--muted-foreground);
	}

	.dialog-content {
		display: flex;
		flex-direction: column;
		gap: 0.8rem;
		min-height: 0;
		padding: 0.95rem 1.25rem;
		overflow-y: auto;
		scrollbar-width: thin;
		scrollbar-color: rgba(148, 163, 184, 0.35) transparent;
	}

	.dialog-actions {
		display: flex;
		flex-direction: column-reverse;
		gap: 0.55rem;
		padding: 0.85rem 1.25rem 1.1rem;
		border-top: 1px solid rgba(148, 163, 184, 0.12);
		background: rgba(3, 8, 18, 0.35);
	}

	@media (min-width: 560px) {
		.dialog-actions {
			flex-direction: row;
			justify-content: flex-end;
		}
	}
</style>
