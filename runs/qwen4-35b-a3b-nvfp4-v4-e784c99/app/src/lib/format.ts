/**
 * Shared telemetry formatting (docs/DESIGN-BRIEF.md §3): every numeric CR
 * readout uses tabular mono thousands grouping so balances never read
 * differently across the HUD, dialogs, and dossier (QA-5).
 */
export function formatCR(value: number): string {
	return `${value.toLocaleString("en-US")} CR`;
}
