import type {
	CardKind,
	CardSpace,
	CornerId,
	CornerSpace,
	GalaxySpace,
	PropertySpace,
	SectorId,
	Space,
} from "./types";

/** Monotonic price / rent schedule: pairs rise clockwise; Moon (27) is prime. */
const property = (
	index: number,
	name: string,
	group: SectorId,
	price: number,
	rentTiers: readonly [number, number, number, number, number],
): PropertySpace => ({ index, name, kind: "property", group, price, rentTiers });

const galaxy = (index: number, name: string, price = 200): GalaxySpace => ({
	index,
	name,
	kind: "galaxy",
	price,
	rentByGalaxyCount: [25, 50, 100, 200],
});

const card = (index: number, kind: CardKind, name: string): CardSpace => ({ index, name, kind });

const corner = (index: number, id: CornerId, name: string): CornerSpace => ({
	index,
	name,
	kind: "corner",
	corner: id,
});

/**
 * Clockwise ring from Earth. Each 6-tile side: property pair → Galaxy →
 * Card (Anomaly/Subspace alternating) → property pair, ending in a corner.
 * Geometry-agnostic: indices only, no grid coordinates.
 */
export const BOARD: readonly Space[] = [
	corner(0, "earth", "Earth"),
	property(1, "Mercury", "inner-rock", 60, [10, 20, 40, 80, 120]),
	property(2, "Venus", "inner-rock", 80, [12, 24, 48, 96, 140]),
	galaxy(3, "Andromeda"),
	card(4, "anomaly", "Cosmic Anomaly"),
	property(5, "Mars", "red-frontier", 100, [15, 30, 60, 120, 180]),
	property(6, "Phobos", "red-frontier", 120, [16, 32, 64, 128, 200]),
	corner(7, "wormhole-alpha", "Wormhole Alpha"),
	property(8, "Ceres", "asteroid-belt", 140, [20, 40, 80, 160, 240]),
	property(9, "Vesta", "asteroid-belt", 160, [22, 44, 88, 176, 260]),
	galaxy(10, "Whirlpool"),
	card(11, "subspace", "Subspace Transmission"),
	property(12, "Jupiter", "jovian-system", 180, [26, 52, 104, 208, 300]),
	property(13, "Europa", "jovian-system", 200, [28, 56, 112, 224, 340]),
	corner(14, "black-hole", "Black Hole"),
	property(15, "Saturn", "ringed-sector", 220, [32, 64, 128, 256, 380]),
	property(16, "Titan", "ringed-sector", 240, [34, 68, 136, 272, 400]),
	galaxy(17, "Sombrero"),
	card(18, "anomaly", "Cosmic Anomaly"),
	property(19, "Uranus", "ice-giants", 260, [38, 76, 152, 304, 440]),
	property(20, "Neptune", "ice-giants", 280, [40, 80, 160, 320, 460]),
	corner(21, "wormhole-beta", "Wormhole Beta"),
	property(22, "Pluto", "kuiper-edge", 300, [44, 88, 176, 352, 500]),
	property(23, "Eris", "kuiper-edge", 320, [46, 92, 184, 368, 520]),
	galaxy(24, "Triangulum"),
	card(25, "subspace", "Subspace Transmission"),
	property(26, "Orbital Gateway", "home-orbit", 340, [50, 100, 200, 400, 560]),
	property(27, "The Moon", "home-orbit", 360, [52, 104, 208, 416, 600]),
];

export function spaceAt(index: number): Space {
	return BOARD[((index % BOARD.length) + BOARD.length) % BOARD.length] as Space;
}
