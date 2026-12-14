/**
 * Imperative DOM + Web Animations controller for Enhanced Visuals board FX.
 * Every root and animation is tracked so mode switches, new moves, and
 * component unmounts cancel cleanly with zero leftover nodes or loops.
 */

import { BLACK_HOLE_INDEX, EARTH_INDEX } from "$lib/engine/board";
import { recordGraphicsEffect, setActiveEffects } from "./diagnostics";

export interface ShipAccent {
	readonly hex: string;
	readonly glow: string;
}

interface TileBox {
	readonly centerX: number;
	readonly centerY: number;
	readonly width: number;
	readonly height: number;
}

export interface BoardFxController {
	warp(originSpace: number, targetSpace: number, accent: ShipAccent): void;
	blackHole(spaceIndex?: number): void;
	earthFlyby(spaceIndex: number, grant: number): void;
	stepPulse(spaceIndex: number, glow: string): void;
	clear(): void;
	dispose(): void;
}

function makeElement<K extends keyof HTMLElementTagNameMap>(
	tag: K,
	className?: string,
): HTMLElementTagNameMap[K] {
	const node = document.createElement(tag);
	if (className) node.className = className;
	return node;
}

export function createBoardFxController(board: HTMLElement, layer: HTMLElement): BoardFxController {
	const roots = new Set<HTMLElement>();
	const animations = new Set<Animation>();
	const timers = new Set<ReturnType<typeof setTimeout>>();
	let disposed = false;

	function syncEffects(): void {
		setActiveEffects(roots.size);
	}

	function removeRoot(root: HTMLElement): void {
		if (!roots.has(root)) return;
		roots.delete(root);
		root.remove();
		syncEffects();
	}

	function clear(): void {
		for (const timer of timers) clearTimeout(timer);
		timers.clear();
		for (const animation of animations) {
			try {
				animation.cancel();
			} catch {
				// Animation already finished.
			}
		}
		animations.clear();
		for (const root of [...roots]) root.remove();
		roots.clear();
		syncEffects();
	}

	function addRoot(root: HTMLElement, duration: number, fade = true): void {
		if (disposed || !layer.isConnected) {
			root.remove();
			return;
		}
		layer.appendChild(root);
		roots.add(root);
		syncEffects();
		if (typeof root.animate === "function") {
			const frames: Keyframe[] = fade
				? [
						{ opacity: 0 },
						{ opacity: 1, offset: 0.12 },
						{ opacity: 1, offset: 0.7 },
						{ opacity: 0 },
					]
				: [{ opacity: 1 }, { opacity: 1 }];
			const animation = root.animate(frames, { duration, easing: "ease-out", fill: "both" });
			animations.add(animation);
			const finish = () => {
				animations.delete(animation);
				removeRoot(root);
			};
			animation.finished.then(finish).catch(finish);
			return;
		}
		const timer = setTimeout(() => {
			timers.delete(timer);
			removeRoot(root);
		}, duration);
		timers.add(timer);
	}

	function tileBox(spaceIndex: number): TileBox | null {
		if (!board.isConnected) return null;
		const tile = board.querySelector<HTMLElement>(`[data-space="${spaceIndex}"]`);
		if (!tile) return null;
		const boardRect = board.getBoundingClientRect();
		const originX = boardRect.left + board.clientLeft;
		const originY = boardRect.top + board.clientTop;
		const rect = tile.getBoundingClientRect();
		return {
			centerX: rect.left - originX + rect.width / 2,
			centerY: rect.top - originY + rect.height / 2,
			width: rect.width,
			height: rect.height,
		};
	}

	function warp(originSpace: number, targetSpace: number, accent: ShipAccent): void {
		const origin = tileBox(originSpace);
		const target = tileBox(targetSpace);
		if (!origin || !target) return;
		recordGraphicsEffect("warp");

		const root = makeElement("div", "fx-warp");
		root.dataset.testid = "fx-wormhole";
		root.dataset.graphicsFx = "warp";
		root.style.setProperty("--warp-color", accent.hex);
		root.style.setProperty("--warp-glow", accent.glow);

		const originRing = makeElement("span", "fx-warp-origin");
		originRing.style.left = `${origin.centerX}px`;
		originRing.style.top = `${origin.centerY}px`;
		originRing.style.width = `${Math.max(28, origin.width * 0.82)}px`;
		originRing.style.height = `${Math.max(28, origin.height * 0.82)}px`;

		const targetRing = makeElement("span", "fx-warp-target");
		targetRing.style.left = `${target.centerX}px`;
		targetRing.style.top = `${target.centerY}px`;
		targetRing.style.width = `${Math.max(30, target.width * 0.92)}px`;
		targetRing.style.height = `${Math.max(30, target.height * 0.92)}px`;

		const dx = target.centerX - origin.centerX;
		const dy = target.centerY - origin.centerY;
		const distance = Math.max(1, Math.hypot(dx, dy));
		const angle = Math.atan2(dy, dx);
		const beam = makeElement("div", "fx-warp-beam");
		beam.style.left = `${origin.centerX}px`;
		beam.style.top = `${origin.centerY}px`;
		beam.style.width = `${distance}px`;
		beam.style.transform = `rotate(${angle}rad)`;
		const beamCore = makeElement("span", "fx-warp-beam-core");
		beam.appendChild(beamCore);

		const burst = makeElement("div", "fx-warp-burst");
		burst.style.left = `${target.centerX}px`;
		burst.style.top = `${target.centerY}px`;
		for (let index = 0; index < 10; index++) {
			const streak = makeElement("span", "fx-warp-streak");
			streak.style.setProperty("--a", `${index * 36}deg`);
			streak.style.setProperty("--delay", `${index * 16}ms`);
			streak.style.setProperty(
				"--reach",
				`${Math.round(target.width * (0.7 + (index % 4) * 0.3))}px`,
			);
			burst.appendChild(streak);
		}

		const veil = makeElement("span", "fx-warp-veil");
		root.append(originRing, targetRing, beam, burst, veil);
		addRoot(root, 920);
	}

	function blackHole(spaceIndex = BLACK_HOLE_INDEX): void {
		const box = tileBox(spaceIndex);
		if (!box) return;
		recordGraphicsEffect("black-hole");

		const size = Math.max(128, Math.min(240, box.width * 2.35));
		const root = makeElement("div", "fx-blackhole");
		root.dataset.testid = "fx-blackhole";
		root.dataset.graphicsFx = "black-hole";
		root.style.left = `${box.centerX}px`;
		root.style.top = `${box.centerY}px`;
		root.style.width = `${size}px`;
		root.style.height = `${size}px`;
		root.style.setProperty("--r", `${Math.round(size * 0.42)}px`);

		const glow = makeElement("span", "fx-vortex-glow");
		const ringA = makeElement("span", "fx-vortex-ring fx-vortex-ring--a");
		const ringB = makeElement("span", "fx-vortex-ring fx-vortex-ring--b");
		const ringC = makeElement("span", "fx-vortex-ring fx-vortex-ring--c");
		const core = makeElement("span", "fx-vortex-core");
		root.append(glow, ringA, ringB, ringC, core);
		for (let index = 0; index < 8; index++) {
			const particle = makeElement("span", "fx-vortex-particle");
			particle.style.setProperty("--angle", `${index * 45}deg`);
			particle.style.setProperty("--delay", `${index * 60}ms`);
			root.appendChild(particle);
		}
		addRoot(root, 1500);
	}

	function earthFlyby(spaceIndex: number, grant: number): void {
		const box = tileBox(spaceIndex);
		if (!box) return;
		recordGraphicsEffect("earth-flyby");

		const root = makeElement("div", "fx-earth");
		root.dataset.graphicsFx = "earth-flyby";
		root.style.left = `${box.centerX}px`;
		root.style.top = `${box.centerY}px`;

		const ring = makeElement("span", "fx-earth-ring");
		const badge = makeElement("div", "fx-earth-badge");
		badge.dataset.testid = "fx-earth-badge";
		const amount = makeElement("span", "fx-earth-amount");
		amount.textContent = `+${grant} CR`;
		const label = makeElement("span", "fx-earth-label");
		label.textContent = "EARTH FLYBY";
		badge.append(amount, label);
		root.append(ring, badge);
		addRoot(root, 1250, false);
	}

	function stepPulse(spaceIndex: number, glow: string): void {
		if (spaceIndex === EARTH_INDEX || spaceIndex === BLACK_HOLE_INDEX) return;
		const box = tileBox(spaceIndex);
		if (!box) return;
		const size = Math.max(24, box.width * 0.72);
		const root = makeElement("span", "fx-step");
		root.style.left = `${box.centerX}px`;
		root.style.top = `${box.centerY}px`;
		root.style.width = `${size}px`;
		root.style.height = `${size}px`;
		const ring = makeElement("span", "fx-step-ring");
		ring.style.setProperty("--pulse-glow", glow);
		root.appendChild(ring);
		addRoot(root, 430, false);
	}

	return {
		warp,
		blackHole,
		earthFlyby,
		stepPulse,
		clear,
		dispose() {
			disposed = true;
			clear();
		},
	};
}
