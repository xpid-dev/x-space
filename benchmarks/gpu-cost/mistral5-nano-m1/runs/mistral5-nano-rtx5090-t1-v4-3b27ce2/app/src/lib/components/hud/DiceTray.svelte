<script lang="ts">
	import type { DiceResult } from "$lib/engine/types";
	import { dieFaceTransform, dieTransform } from "./dice";

	interface Props {
		roll: DiceResult | null;
		tumbling: boolean;
		settling: boolean;
	}

	let { roll, tumbling, settling }: Props = $props();
	const faces = [1, 2, 3, 4, 5, 6] as const;
</script>

<div
	class="dice-tray"
	class:is-tumbling={tumbling}
	class:is-settling={settling}
	data-dice-total={tumbling ? "—" : (roll?.total ?? "—")}
	data-total-locked={!tumbling}
>
	<div class="tray-label"><span>ORDNANCE // 2D6</span><span class="tray-light"></span></div>
	<div class="dice-cubes">
		{#each [0, 1] as slot (slot)}
			{@const value = slot === 0 ? (roll?.first ?? 0) : (roll?.second ?? 0)}
			<div
				class="die"
				class:is-tumbling={tumbling}
				data-value={value}
				style={`transform:${dieTransform(value)}`}
			>
				<div class="die-rotor">
					{#each faces as face (face)}
						<div class={`die-face face-${face}`} style={`transform:${dieFaceTransform(face)}`}>
							<span>{roll ? face : ""}</span>
						</div>
					{/each}
				</div>
			</div>
		{/each}
	</div>
	<div class="dice-total">
		{tumbling ? "TUMBLING // TOTAL LOCK PENDING" : roll ? `TOTAL ${roll.total}` : "AWAITING ROLL"}
	</div>
</div>

<style>
	.dice-tray {
		position: relative;
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		min-height: 116px;
		padding: 8px 12px;
		border: 1px solid var(--border-strong);
		border-radius: 7px;
		background: radial-gradient(circle at 50% 35%, #14233a, #050a13 75%);
		box-shadow: inset 0 5px 14px rgb(0 0 0 / 65%), 0 1px 0 rgb(233 238 251 / 7%);
		perspective: 420px;
	}
	.tray-label {
		display: flex;
		align-items: center;
		justify-content: space-between;
		width: 100%;
		color: var(--micro-foreground);
		font-family: var(--font-mono);
		font-size: 8px;
		letter-spacing: 0.12em;
	}
	.tray-light {
		width: 5px;
		height: 5px;
		border-radius: 50%;
		background: var(--signal-ion);
		box-shadow: 0 0 7px var(--signal-ion);
	}
	.dice-cubes {
		display: flex;
		gap: 22px;
		padding: 12px 0 8px;
		transform-style: preserve-3d;
	}
	.die {
		position: relative;
		width: 42px;
		height: 42px;
		transform-style: preserve-3d;
		transform: rotateX(0) rotateY(0);
	}
	.die[data-value="0"] { opacity: 0.35; }
	.die-rotor {
		position: absolute;
		inset: 0;
		transform-style: preserve-3d;
	}
	.die.is-tumbling .die-rotor {
		animation: dice-tumble var(--motion-dice, 650ms) cubic-bezier(0.25, 0.7, 0.25, 1) both;
	}
	.die-face {
		position: absolute;
		inset: 0;
		display: grid;
		place-items: center;
		border: 1px solid #38506c;
		border-radius: 6px;
		background: linear-gradient(145deg, #1c2d47, #080e1a);
		box-shadow: inset 0 1px 0 rgb(233 238 251 / 18%), inset 0 -4px 8px rgb(0 0 0 / 45%);
		color: var(--signal-ion);
		font-family: var(--font-mono);
		font-size: 19px;
		font-weight: 700;
		backface-visibility: hidden;
	}
	.dice-total {
		position: relative;
		z-index: 20;
		min-height: 18px;
		margin-top: 6px;
		padding: 3px 7px;
		border: 1px solid var(--border);
		border-radius: 3px;
		background: var(--card);
		color: var(--foreground);
		font-family: var(--font-mono);
		font-size: 10px;
		font-variant-numeric: tabular-nums;
		letter-spacing: 0.1em;
		text-align: center;
	}
	.is-settling .dice-cubes { animation: dice-recoil var(--motion-settle, 180ms) ease-out; }
	@keyframes dice-tumble {
		0% { transform: translate3d(-8px, -12px, 30px) rotateX(0) rotateY(0) rotateZ(0); }
		35% { transform: translate3d(10px, 4px, 65px) rotateX(270deg) rotateY(190deg) rotateZ(35deg); }
		70% { transform: translate3d(-4px, -3px, 25px) rotateX(540deg) rotateY(370deg) rotateZ(-20deg); }
		100% { transform: translate3d(0, 0, 0) rotateX(720deg) rotateY(720deg) rotateZ(0); }
	}
	@keyframes dice-recoil {
		0% { transform: translateY(-4px) scale(1.06); }
		100% { transform: translateY(0) scale(1); }
	}
</style>
