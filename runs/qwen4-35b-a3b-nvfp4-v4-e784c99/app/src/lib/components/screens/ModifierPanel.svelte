<script lang="ts">
	import { Button } from '../ui/button';

	/** Fast-Pace Modifier drafts (structurally the engine's GameModifiers). */
	type ModifierKey = 'quickStart' | 'turnLimit' | 'hostileTakeover';

	let {
		modifiers,
		onToggle,
	}: {
		modifiers: Record<ModifierKey, boolean>;
		onToggle: (key: ModifierKey) => void;
	} = $props();

	const MODIFIER_INFO: readonly { key: ModifierKey; label: string; detail: string }[] = [
		{
			key: 'quickStart',
			label: 'QUICK START',
			detail: 'Deal 2 random unowned sectors to each commander at launch.',
		},
		{
			key: 'turnLimit',
			label: 'TURN LIMIT',
			detail: 'Match ends after round 20 — highest net worth wins (ties: seat order).',
		},
		{
			key: 'hostileTakeover',
			label: 'HOSTILE TAKEOVER',
			detail: 'Buy a rival’s un-upgraded sector for 2× base price instead of paying rent.',
		},
	];
</script>

<section class="mission-params" aria-label="Mission parameters">
	<h2 class="section-label">FAST-PACE MODIFIERS <span class="params-hint">· OPTIONAL · ALL OFF BY DEFAULT</span></h2>
	<div class="modifier-list">
		{#each MODIFIER_INFO as mod (mod.key)}
			<Button
				class="modifier-btn"
				variant={modifiers[mod.key] ? 'default' : 'outline'}
				aria-pressed={modifiers[mod.key]}
				onclick={() => onToggle(mod.key)}
			>
				<span class="modifier-switch" aria-hidden="true" class:modifier-switch-on={modifiers[mod.key]}>
					<span class="modifier-knob"></span>
				</span>
				<span class="modifier-label">{mod.label}</span>
				<span class="modifier-state" class:modifier-state-on={modifiers[mod.key]}>
					{modifiers[mod.key] ? 'ON' : 'OFF'}
				</span>
			</Button>
			<p class="modifier-detail">{mod.detail}</p>
		{/each}
	</div>
</section>

<style>
	/* Mission Parameters panel — framed console block (design brief §6.1). */
	.mission-params {
		display: flex;
		flex-direction: column;
		gap: 8px;
		padding: 14px 12px;
		border-radius: 10px;
		background: var(--surface-elevated);
		border: 1px solid var(--border-strong);
		box-shadow: inset 0 1px 0 rgba(233, 238, 251, 0.05);
	}

	.section-label {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: 2px 8px;
		font-family: var(--font-display);
		font-weight: 600;
		font-size: 12px;
		letter-spacing: 0.2em;
		color: var(--muted-foreground);
	}

	.params-hint {
		font-family: var(--font-mono);
		font-size: 9px;
		letter-spacing: 0.14em;
		color: var(--micro-foreground);
		/* QA-6: the hint never breaks mid-phrase — it wraps as one unit. */
		white-space: nowrap;
	}

	.modifier-list {
		display: grid;
		gap: 2px;
	}

	:global(.modifier-btn) {
		min-height: 44px;
		justify-content: flex-start;
		gap: 12px;
		font-family: var(--font-display);
		font-weight: 600;
		letter-spacing: 0.12em;
		font-size: 12px;
		width: 100%;
	}

	.modifier-label {
		color: var(--foreground);
	}

	/* QA-7: a physical switch affordance carries the state; the trailing
	   text is a redundant label, and OFF stays neutral (never mint). */
	.modifier-switch {
		position: relative;
		flex: 0 0 auto;
		width: 26px;
		height: 14px;
		border-radius: 999px;
		background: var(--muted);
		border: 1px solid var(--border-strong);
		transition:
			background 160ms ease,
			border-color 160ms ease;
	}

	.modifier-knob {
		position: absolute;
		top: 1px;
		left: 1px;
		width: 10px;
		height: 10px;
		border-radius: 50%;
		background: var(--muted-foreground);
		transition:
			transform 160ms cubic-bezier(0.34, 1.4, 0.64, 1),
			background 160ms ease;
	}

	.modifier-switch-on {
		background: rgba(75, 225, 255, 0.18);
		border-color: var(--signal-ion);
	}

	.modifier-switch-on .modifier-knob {
		transform: translateX(12px);
		background: var(--signal-ion);
		box-shadow: 0 0 6px rgba(75, 225, 255, 0.8);
	}

	.modifier-state {
		margin-left: auto;
		font-family: var(--font-mono);
		font-size: 10px;
		letter-spacing: 0.2em;
		color: var(--muted-foreground);
	}

	/* ON state: high-contrast label on the filled ion button. */
	.modifier-state-on {
		color: var(--primary-foreground);
		font-weight: 700;
	}

	.modifier-detail {
		margin: 0 0 8px;
		font-size: 11px;
		line-height: 1.45;
		color: var(--muted-foreground);
	}
</style>
