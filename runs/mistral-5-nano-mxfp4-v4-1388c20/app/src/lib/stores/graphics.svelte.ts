import { type GraphicsMode, loadSettings, type SettingsStorage, updateSettings } from "./settings";

export interface GraphicsCapabilities {
	readonly hardwareConcurrency?: number;
	readonly canvas2d: boolean;
	readonly webgl: boolean;
}

const UNKNOWN_CAPABILITIES: GraphicsCapabilities = {
	canvas2d: false,
	webgl: false,
};

export function defaultGraphicsMode(
	capabilities: GraphicsCapabilities,
	reducedMotion: boolean,
): GraphicsMode {
	return !reducedMotion &&
		capabilities.canvas2d &&
		capabilities.webgl &&
		capabilities.hardwareConcurrency !== undefined &&
		capabilities.hardwareConcurrency >= 4
		? "enhanced-visuals"
		: "classic-hud";
}

export function effectiveGraphicsMode(
	selected: GraphicsMode,
	capabilities: GraphicsCapabilities,
	reducedMotion: boolean,
): GraphicsMode {
	return reducedMotion || !capabilities.canvas2d ? "classic-hud" : selected;
}

export function detectGraphicsCapabilities(): GraphicsCapabilities & { reducedMotion: boolean } {
	let reducedMotion = false;
	let hardwareConcurrency: number | undefined;
	let canvas2d = false;
	let webgl = false;
	try {
		if (typeof window !== "undefined") {
			reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
		}
	} catch {
		reducedMotion = false;
	}
	try {
		if (typeof navigator !== "undefined") hardwareConcurrency = navigator.hardwareConcurrency;
	} catch {
		hardwareConcurrency = undefined;
	}
	try {
		if (typeof document !== "undefined") {
			canvas2d = Boolean(document.createElement("canvas").getContext("2d"));
		}
	} catch {
		canvas2d = false;
	}
	try {
		if (typeof document !== "undefined") {
			const canvas = document.createElement("canvas");
			webgl = Boolean(canvas.getContext("webgl2") || canvas.getContext("webgl"));
		}
	} catch {
		webgl = false;
	}
	return { hardwareConcurrency, canvas2d, webgl, reducedMotion };
}

export class GraphicsController {
	constructor(private readonly storage?: SettingsStorage) {}

	selectedMode = $state<GraphicsMode>("classic-hud");
	reducedMotion = $state(false);
	capabilities = $state<GraphicsCapabilities>(UNKNOWN_CAPABILITIES);
	private initialized = false;
	private preference: MediaQueryList | null = null;
	private readonly onPreferenceChange = () => {
		this.reducedMotion = this.preference?.matches ?? false;
	};

	init(): void {
		if (this.initialized) return;
		this.initialized = true;
		const capabilities = detectGraphicsCapabilities();
		this.capabilities = {
			hardwareConcurrency: capabilities.hardwareConcurrency,
			canvas2d: capabilities.canvas2d,
			webgl: capabilities.webgl,
		};
		this.reducedMotion = capabilities.reducedMotion;
		const settings = loadSettings(this.storage);
		this.selectedMode =
			settings.graphicsMode ?? defaultGraphicsMode(capabilities, capabilities.reducedMotion);
		try {
			this.preference = window.matchMedia("(prefers-reduced-motion: reduce)");
			this.preference.addEventListener("change", this.onPreferenceChange);
		} catch {
			this.preference = null;
		}
	}

	get mode(): GraphicsMode {
		return effectiveGraphicsMode(this.selectedMode, this.capabilities, this.reducedMotion);
	}

	get enhanced(): boolean {
		return this.mode === "enhanced-visuals";
	}

	setMode(mode: GraphicsMode): void {
		if (mode === "enhanced-visuals" && (this.reducedMotion || !this.capabilities.canvas2d)) {
			return;
		}
		this.selectedMode = mode;
		updateSettings({ graphicsMode: mode }, this.storage);
	}

	toggle(): void {
		if (this.reducedMotion || !this.capabilities.canvas2d) {
			this.setMode("classic-hud");
			return;
		}
		this.setMode(this.enhanced ? "classic-hud" : "enhanced-visuals");
	}

	dispose(): void {
		this.preference?.removeEventListener("change", this.onPreferenceChange);
		this.preference = null;
		this.initialized = false;
	}
}

export const graphics = new GraphicsController();
