/**
 * Reactive visual settings: the only place the UI talks to the graphics policy.
 *
 * `docs/ENGINEERING.md` asks for one source of truth for the rules, `reduced motion`
 * included, and this file is where the *display* half of that rule lives: components
 * ask `visuals.effects` and `visuals.flightMs`, they never read `matchMedia`,
 * `navigator.hardwareConcurrency` or `deviceMemory` themselves. That way the same
 * question — "what may this board spend on paint, and for how long?" — is answered in
 * one place, and answered the same way on every frame, in a unit test as well as in a
 * browser.
 *
 * Like `GameSession`, the class is created once per page load and knows nothing about
 * Svelte's reactivity *rules*: everything the UI reads on a frame goes back to
 * `GameState` plus the frame driver's monotonic clock (see `graphics/flight.ts`), and
 * `reduced motion` is decided once, before anything is drawn.
 */

import {
	type GraphicsPreference,
	probeDisplay,
	readGraphicsPreference,
	writeGraphicsPreference,
} from "$lib/graphics/adapters";
import {
	type DisplayEvidence,
	detectQualityTier,
	type GraphicsMode,
	type QualityTier,
	qualityLabel,
	resolveQualityTier,
	type VisualProfile,
	visualProfile,
} from "$lib/graphics/policy";
import { liveStorage, type StorageLike } from "$lib/stores/persist";

/**
 * What this browser would paint with, if it would paint at all.
 *
 * Every field is optional, because a platform is allowed to keep any of these quiet:
 * a phone does not report `deviceMemory`, a hardened desktop can deny the whole
 * `webgl` question, and a machine whose 45 Hz panel has been measured is *evidence*,
 * not a shrug.
 */
export interface VisualSource {
	/** What the platform reported. `undefined` = go and probe it. */
	readonly display?: DisplayEvidence;
	/** Where the toggle's last request is kept (`undefined` = the real shelf). */
	readonly storage?: StorageLike | undefined;
	/** What the last request was (a seeded or scripted run replays this). */
	readonly preference?: GraphicsPreference;
}

/**
 * What this browser is allowed to paint, and for how long.
 *
 * The one design decision that matters is *where* the two switches live:
 *
 * * `mode` is what the player picked (`Classic HUD` or `Enhanced Visuals`), and is the
 *   only thing the settings screen writes;
 * * `tier` is what this machine was judged able to draw, resolved against the platform
 *   *again* on every read, so an eight-core desktop that reports 45 Hz still gets
 *   `standard` after its player turns the effects back on.
 */
export class VisualSettings {
	#display: DisplayEvidence;
	#storage: StorageLike | undefined;
	/** What the player last asked for, remembered across reloads (default `cinematic`). */
	#requested: QualityTier;

	/** What the player picked, and the only thing the settings toggle writes. */
	mode = $state<GraphicsMode>("classic");

	constructor(options: VisualSource = {}) {
		this.#display = options.display ?? probeDisplay();
		this.#storage = options.storage !== undefined ? options.storage : liveStorage();

		const remembered = options.preference ?? readGraphicsPreference(this.#storage);

		if (remembered !== undefined) {
			// A remembered choice is a *choice*: a four-core tablet that has already
			// been told to draw the backdrop keeps drawing it, and a desktop that has
			// been told to stop never gets a repaint loop back.
			this.#requested = resolveQualityTier(remembered.quality, this.#display);
			this.mode = remembered.mode;
			return;
		}

		this.#requested = detectQualityTier(this.#display);
		// `restrained` is a tier, not a mode: a reduced-motion platform that also
		// cannot paint a `canvas` at all is not a platform that wants a `canvas`.
		if (this.#requested === "restrained") this.mode = "classic";
	}

	/** What the platform reported (kept, so a test can pin the tier it implies). */
	get display(): DisplayEvidence {
		return this.#display;
	}

	/** The tier this browser is drawing on (what the backdrop layer checks). */
	get tier(): QualityTier {
		return resolveQualityTier(this.#requested, this.#display);
	}

	/** The tier this browser was *given* (what the settings label prints). */
	get requested(): QualityTier {
		return this.#requested;
	}

	/** What the (mode, tier) pair adds up to on this platform. */
	get profile(): VisualProfile {
		return visualProfile(this.mode, this.#requested, this.#display);
	}

	/** `true` while heavy effects (the trails, the well, the markers) are allowed. */
	get effects(): boolean {
		return this.profile.effects;
	}

	/** `true` while a backdrop `canvas` should exist at all. */
	get canvas(): boolean {
		return this.profile.layers > 0;
	}

	/** How far the star field scrolls behind the board (1 = a full parallax push). */
	get depth(): number {
		return this.profile.depth;
	}

	/** How many stars each depth layer paints. */
	get stars(): number {
		return this.profile.stars;
	}

	/** How much paint the backdrop is allowed to spend, from `0` (nothing) to `1`. */
	get paint(): number {
		return this.profile.paint;
	}

	/** What the settings screen prints beside the toggle. */
	get label(): string {
		return qualityLabel(this.#requested);
	}

	/** What the last request was (`undefined` on a fresh profile). */
	preference(): GraphicsPreference | undefined {
		return readGraphicsPreference(this.#storage);
	}

	/**
	 * Switch Graphics Modes, and remember it.
	 *
	 * A switch tears the canvas layer down to nothing and rebuilds it, which is the
	 * point: a loop that has been *cancelled* cannot leak, and no part of the game
	 * state is involved, so the same match can be looked at twice in two different
	 * visual languages without ever losing a credit, a card or a marker.
	 */
	setMode(mode: GraphicsMode, tier?: QualityTier): void {
		this.mode = mode;
		if (tier !== undefined) this.#requested = resolveQualityTier(tier, this.#display);
		if (this.#storage !== undefined) {
			writeGraphicsPreference({ mode: this.mode, quality: this.#requested }, this.#storage);
		}
	}
}

/** Build a settings object. `display`/`storage`/`preference` keep a run reproducible. */
export function createVisualSettings(options: VisualSource = {}): VisualSettings {
	return new VisualSettings(options);
}

/** The one settings object a page shares (lazily created, so tests stay pure). */
let settings: VisualSettings | undefined;

/** The visual settings this browser uses, remembered from the last time it was told. */
export function defaultVisuals(): VisualSettings {
	settings ??= createVisualSettings();
	return settings;
}
