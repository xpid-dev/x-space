<script lang="ts">
	import { onMount, tick } from 'svelte';
	import GameScreen from '$lib/components/GameScreen.svelte';
	import HelpScreen from '$lib/components/HelpScreen.svelte';
	import SetupScreen from '$lib/components/SetupScreen.svelte';
	import ResumePrompt from '$lib/components/hud/ResumePrompt.svelte';
	import { sfx } from '$lib/audio/sfx';
	import {
		browserStorage,
		clearDispatch,
		clearSavedGame,
		readDispatch,
		readMutedPreference,
		readSavedGame,
		writeDispatch,
		writeMutedPreference,
		writeSavedGame,
	} from '$lib/stores/persistence';
	import { createGame } from '$lib/engine/game';
	import { MISSION_LAUNCHED } from '$lib/components/hud/dispatch';
	import {
		readAiSpeedPreference,
		writeAiSpeedPreference,
		type AiSpeed,
	} from '$lib/stores/ai';
	import {
		detectGraphicsCapabilities,
		readGraphicsPreference,
		resolveGraphicsMode,
		writeGraphicsPreference,
		type GraphicsCapabilities,
		type GraphicsMode,
	} from '$lib/stores/graphics';
	import type { DiceRoll, GameSetup, GameState, PlayerCount } from '$lib/engine/types';
	import { installTestApi, validateDiceFixture, validateGameState } from '$lib/test-api';

	let game = $state<GameState | null>(null);
	let dispatch = $state<string[]>([MISSION_LAUNCHED]);
	let pendingSave = $state<GameState | null>(null);
	let pendingSaveRetry = $state(false);
	let muted = $state(false);
	let aiSpeed = $state<AiSpeed>('normal');
	let saveNotice = $state<string | null>(null);
	let saveWarning = $state<string | null>(null);
	let graphicsPreference = $state<GraphicsMode | null>(null);
	let graphicsCapabilities = $state<GraphicsCapabilities>({
		reducedMotion: false,
		hardwareConcurrency: 1,
		canvas: false,
		webgl: false,
	});
	let graphicsMode = $derived(resolveGraphicsMode(graphicsPreference, graphicsCapabilities));
	let setupRevision = $state(0);
	let diceQueue = $state<DiceRoll[]>([]);
	let helpOpen = $state(false);
	let helpReturnFocus: HTMLElement | null = null;

	function openHelp(): void {
		helpReturnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
		helpOpen = true;
	}

	async function closeHelp(): Promise<void> {
		const target = helpReturnFocus;
		helpOpen = false;
		helpReturnFocus = null;
		await tick();
		await tick();
		if (target?.isConnected) {
			target.focus({ preventScroll: true });
			return;
		}
		// Suspended portals unmount their trigger; restore focus inside the reopened dialog.
		const dialog = document.querySelector<HTMLElement>('[data-action-dialog]');
		(dialog?.querySelector<HTMLElement>('button') ?? dialog)?.focus({ preventScroll: true });
	}

	function persist(next: GameState): boolean {
		const storage = browserStorage();
		const written = storage ? writeSavedGame(storage, next) : false;
		if (written) {
			saveWarning = null;
			saveNotice = null;
		} else {
			saveWarning = 'Mission progress could not be saved · storage access is required';
		}
		return written;
	}

	function clearPersisted(): { save: ReturnType<typeof clearSavedGame>; dispatch: boolean } {
		const storage = browserStorage();
		if (!storage) return { save: 'failed', dispatch: false };
		return { save: clearSavedGame(storage), dispatch: clearDispatch(storage) };
	}

	function clearFailureWarning(result: ReturnType<typeof clearPersisted>): string | null {
		if (result.save === 'quarantined') return 'Saved mission could not be cleared · previous save quarantined';
		if (!result.dispatch) return 'Mission dispatch could not be cleared · storage access is required';
		return null;
	}

	function writeDispatchEntries(entries: readonly string[]): void {
		dispatch = [...entries].slice(-12);
		const storage = browserStorage();
		if (storage) writeDispatch(storage, dispatch);
	}

	function changeDispatch(entry: string): void {
		writeDispatchEntries([...dispatch, entry]);
	}

	function resetDispatch(): void {
		writeDispatchEntries([MISSION_LAUNCHED]);
	}

	function startGame(count: PlayerCount, setup: GameSetup): void {
		saveNotice = null;
		saveWarning = null;
		const cleared = clearPersisted();
		if (cleared.save === 'failed') {
			saveWarning = 'Saved mission could not be cleared · current mission preserved; storage access is required';
			return;
		}
		const next = createGame(count, setup);
		sfx.unlock();
		game = next;
		pendingSave = null;
		pendingSaveRetry = false;
		const written = persist(next);
		const clearWarning = clearFailureWarning(cleared);
		if (!written && clearWarning) saveWarning = `${saveWarning} · ${clearWarning}`;
		else if (clearWarning) saveWarning = clearWarning;
		resetDispatch();
		helpOpen = false;
	}

	function resetGame(): boolean {
		saveNotice = null;
		saveWarning = null;
		const cleared = clearPersisted();
		if (cleared.save === 'failed') {
			saveWarning = 'Saved mission could not be cleared · current mission preserved; storage access is required';
			return false;
		}
		game = null;
		pendingSave = null;
		pendingSaveRetry = false;
		const clearWarning = clearFailureWarning(cleared);
		if (clearWarning) saveWarning = clearWarning;
		diceQueue = [];
		helpOpen = false;
		return true;
	}

	function resumeGame(): void {
		if (!pendingSave) return;
		const retryWrite = pendingSaveRetry;
		game = pendingSave;
		pendingSave = null;
		pendingSaveRetry = false;
		diceQueue = [];
		helpOpen = false;
		saveNotice = null;
		if (retryWrite) void persist(game);
		else saveWarning = null;
	}

	function startNewGame(): boolean {
		saveNotice = null;
		saveWarning = null;
		const cleared = clearPersisted();
		if (cleared.save === 'failed') {
			saveWarning = 'Saved mission could not be cleared · current mission preserved; storage access is required';
			return false;
		}
		game = null;
		pendingSave = null;
		pendingSaveRetry = false;
		const clearWarning = clearFailureWarning(cleared);
		if (clearWarning) saveWarning = clearWarning;
		diceQueue = [];
		helpOpen = false;
		setupRevision += 1;
		return true;
	}

	function changeAiSpeed(speed: AiSpeed): void {
		aiSpeed = speed;
		const storage = browserStorage();
		if (storage) writeAiSpeedPreference(storage, speed);
	}

	function changeGraphicsMode(mode: GraphicsMode): void {
		graphicsPreference = mode;
		const storage = browserStorage();
		if (storage) writeGraphicsPreference(storage, mode);
	}

	function toggleMute(): void {
		muted = !muted;
		sfx.setMuted(muted);
		sfx.unlock();
		const storage = browserStorage();
		if (storage) writeMutedPreference(storage, muted);
	}

	function queueTestDice(rolls: readonly DiceRoll[]): void {
		if (game) throw new Error('Dice fixtures require the Setup screen first');
		validateDiceFixture(rolls);
		diceQueue = [...diceQueue, ...rolls];
	}

	function loadTestGame(state: unknown, rolls?: readonly DiceRoll[]): void {
		if (game) throw new Error('Game fixtures require the Setup screen first');
		if (rolls) validateDiceFixture(rolls);
		const next = validateGameState(state);
		game = next;
		pendingSave = null;
		pendingSaveRetry = false;
		void persist(next);
		resetDispatch();
		diceQueue = rolls ? [...rolls] : [];
		helpOpen = false;
	}

	function changeGame(next: GameState): void {
		game = next;
		pendingSave = null;
		pendingSaveRetry = false;
		void persist(next);
	}

	function takeDice(): DiceRoll | undefined {
		const next = diceQueue[0];
		if (!next) return undefined;
		diceQueue = diceQueue.slice(1);
		return next;
	}

	onMount(() => {
		const storage = browserStorage();
		if (storage) {
			const saved = readSavedGame(storage);
			if (saved.status === 'loaded' || saved.status === 'migrated' || saved.status === 'migration-failed') {
				pendingSave = saved.state;
				pendingSaveRetry = saved.status === 'migration-failed';
				dispatch = readDispatch(storage);
				if (dispatch.length === 0) dispatch = [MISSION_LAUNCHED];
			}
			if (saved.status === 'migrated') {
				saveNotice = 'Legacy mission migrated to save v3 · controllers and mission progress preserved';
			} else if (saved.status === 'migration-failed') {
				saveNotice = 'Legacy mission preserved · save v3 rewrite unavailable; resume to retry on the next change';
			} else if (saved.status === 'invalid') {
				saveNotice = 'Saved mission could not be read and was quarantined · start a new mission';
			} else if (saved.status === 'quarantine-failed') {
				saveNotice = 'Saved mission is invalid and could not be quarantined · storage access is required';
			} else if (saved.status === 'read-failed') {
				saveNotice = 'Saved mission storage could not be read · start a new mission or restore storage access';
			}
			muted = readMutedPreference(storage);
			aiSpeed = readAiSpeedPreference(storage);
			graphicsPreference = readGraphicsPreference(storage);
		}
		graphicsCapabilities = detectGraphicsCapabilities();
		const motionQuery =
			typeof window.matchMedia === 'function'
				? window.matchMedia('(prefers-reduced-motion: reduce)')
				: null;
		const updateMotion = () => {
			graphicsCapabilities = {
				...graphicsCapabilities,
				reducedMotion: motionQuery?.matches ?? false,
			};
		};
		updateMotion();
		motionQuery?.addEventListener('change', updateMotion);
		sfx.setMuted(muted);
		const unlock = () => sfx.unlock();
		const pagehide = () => sfx.dispose();
		window.addEventListener('pointerdown', unlock, { once: true });
		window.addEventListener('keydown', unlock, { once: true });
		window.addEventListener('pagehide', pagehide);
		return () => {
			window.removeEventListener('pointerdown', unlock);
			window.removeEventListener('keydown', unlock);
			window.removeEventListener('pagehide', pagehide);
			motionQuery?.removeEventListener('change', updateMotion);
			sfx.dispose();
		};
	});

	$effect(() => {
		if (game) return;
		return installTestApi({ queueDice: queueTestDice, loadGame: loadTestGame });
	});

	$effect(() => {
		if (!helpOpen) return;
		const manual = document.querySelector<HTMLElement>('[data-help-screen]');
		manual?.scrollTo(0, 0);
		manual?.focus({ preventScroll: true });
	});
</script>

{#if game}
	<div class="screen-host" class:screen-hidden={helpOpen} inert={helpOpen} aria-hidden={helpOpen}>
		<GameScreen
			{game}
			{dispatch}
			onDispatchChange={changeDispatch}
			{takeDice}
			onGameChange={changeGame}
			onReset={resetGame}
			onHelp={openHelp}
			{helpOpen}
			{muted}
			onToggleMute={toggleMute}
			{graphicsMode}
			{graphicsCapabilities}
			onGraphicsModeChange={changeGraphicsMode}
			{aiSpeed}
			onAiSpeedChange={changeAiSpeed}
		/>
	</div>
{:else}
	<div class="screen-host" class:screen-hidden={helpOpen} inert={helpOpen} aria-hidden={helpOpen}>
		{#key setupRevision}<SetupScreen onLaunch={startGame} onHelp={openHelp} {graphicsMode} {graphicsCapabilities} onGraphicsModeChange={changeGraphicsMode} />{/key}
	</div>
{/if}
{#if saveWarning && !helpOpen}
	<div class="save-notice save-warning" role="alert">{saveWarning}</div>
{/if}
{#if saveNotice && !game && !helpOpen}
	<div class="save-notice" role="status">{saveNotice}</div>
{/if}
{#if pendingSave && !game && !helpOpen}
	<ResumePrompt state={pendingSave} onResume={resumeGame} onNewGame={startNewGame} />
{/if}
{#if helpOpen}
	<HelpScreen onClose={closeHelp} returnLabel={game ? 'RETURN TO MISSION' : 'RETURN TO BRIEFING'} />
{/if}

<style>
	.screen-hidden { visibility: hidden; pointer-events: none; }
	.save-notice { position: fixed; z-index: 120; right: 16px; bottom: 16px; max-width: min(520px, calc(100vw - 32px)); padding: 12px 16px; border: 1px solid var(--signal-amber); border-radius: 4px; background: var(--surface-elevated); color: var(--foreground); font: 11px/1.5 var(--font-mono); box-shadow: 0 8px 30px rgb(0 0 0 / 55%); }
	.save-warning { border-color: var(--signal-crimson); }
</style>
