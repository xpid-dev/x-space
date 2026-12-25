import type { TokenSize, TrailStop } from "./tokenMotion";

/** Owns transient ship-trail nodes and their Web Animations lifecycle. */
export class TokenTrail {
	#nodes: HTMLElement[] = [];
	#animations: Animation[] = [];

	clear(): void {
		for (const animation of this.#animations) {
			animation.onfinish = null;
			animation.cancel();
		}
		this.#animations = [];
		for (const node of this.#nodes) node.remove();
		this.#nodes = [];
	}

	spawn(
		layer: HTMLDivElement | undefined,
		size: TokenSize | undefined,
		playerId: number,
		color: string,
		stops: TrailStop[],
	): void {
		if (!layer || !size || stops.length === 0) return;
		for (const stop of stops) {
			const node = document.createElement("span");
			node.className = "ship-trail";
			node.dataset.trailFor = String(playerId);
			node.setAttribute("aria-hidden", "true");
			node.style.width = `${size.width}px`;
			node.style.height = `${size.height}px`;
			node.style.transform = stop.transform;
			node.style.setProperty("--player-color", color);
			layer.appendChild(node);
			this.#nodes.push(node);
			if (typeof node.animate !== "function") continue;
			const animation = node.animate(
				[{ opacity: 0 }, { opacity: 0.58, offset: 0.18 }, { opacity: 0 }],
				{
					duration: stop.durationMs,
					delay: stop.delayMs,
					easing: "ease-out",
					fill: "both",
				},
			);
			this.#animations.push(animation);
			animation.onfinish = () => {
				const animationIndex = this.#animations.indexOf(animation);
				if (animationIndex >= 0) this.#animations.splice(animationIndex, 1);
				node.remove();
				const nodeIndex = this.#nodes.indexOf(node);
				if (nodeIndex >= 0) this.#nodes.splice(nodeIndex, 1);
			};
		}
	}
}
