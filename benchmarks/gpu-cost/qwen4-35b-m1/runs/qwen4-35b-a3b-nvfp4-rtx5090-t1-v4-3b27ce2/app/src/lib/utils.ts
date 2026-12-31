import { type ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]): string {
	return twMerge(clsx(inputs));
}

/** Two-digit orbital/sector formatting for mono telemetry readouts. */
export function pad2(value: number): string {
	return String(value).padStart(2, "0");
}

/** Comma-grouped credit readouts (e.g. 1500 → "1,500"). */
export function formatCredits(value: number): string {
	const sign = value < 0 ? "−" : "";
	const digits = Math.abs(Math.trunc(value)).toString();
	const grouped = digits.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
	return `${sign}${grouped}`;
}
