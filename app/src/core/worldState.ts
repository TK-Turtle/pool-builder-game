import { BALANCE_CONFIG_V1, type FactionId } from './balanceConfig';
import { createRng } from './rng';

export type TileOwner = 'neutral' | 'player' | 'rival';
export type TerritoryKind = 'outpost' | 'city' | 'citadel';
export type FacilityKind = 'mine' | 'barracks' | 'temple';

export interface HexTile {
  id: number;
  q: number;
  r: number;
  elevation: number;
  kind: TerritoryKind;
  owner: TileOwner;
}

export interface WorldState {
  seed: number;
  round: number;
  gold: number;
  playerVp: number;
  rivalVp: number;
  faction: FactionId;
  facilities: Record<FacilityKind, number>;
  tiles: HexTile[];
}

export function createInitialWorldState(seed = 12345, faction: FactionId = 'wealth'): WorldState {
  const rng = createRng(seed);
  const tiles: HexTile[] = [];
  let id = 0;

  // Radius-2 hex continent (19 tiles)
  for (let q = -2; q <= 2; q++) {
    const r1 = Math.max(-2, -q - 2);
    const r2 = Math.min(2, -q + 2);
    for (let r = r1; r <= r2; r++) {
      const dist = Math.max(Math.abs(q), Math.abs(r), Math.abs(q + r));
      const kind: TerritoryKind =
        dist === 0 ? 'citadel' : dist === 1 ? 'city' : 'outpost';
      const elevation =
        kind === 'citadel' ? 0.95 : kind === 'city' ? 0.55 + rng.next() * 0.2 : 0.25 + rng.next() * 0.2;

      let owner: TileOwner = 'neutral';
      if (q === -2 && r === 1) owner = 'player';
      if (q === 2 && r === -1) owner = 'rival';

      tiles.push({ id: id++, q, r, elevation, kind, owner });
    }
  }

  return {
    seed,
    round: 1,
    gold: 24,
    playerVp: 1,
    rivalVp: 1,
    faction,
    facilities: { mine: 1, barracks: 1, temple: 0 },
    tiles,
  };
}

export function getTerritoryCost(tile: HexTile): number {
  const base = BALANCE_CONFIG_V1.territories[tile.kind].cost;
  return tile.owner === 'rival' ? base + BALANCE_CONFIG_V1.rivalConquestSurcharge[tile.kind] : base;
}

export function claimOrSeizeTile(state: WorldState, tileId: number): WorldState {
  const target = state.tiles.find((t) => t.id === tileId);
  if (!target || target.owner === 'player') return state;

  const cost = getTerritoryCost(target);
  if (state.gold < cost) return state;

  const vp = BALANCE_CONFIG_V1.territories[target.kind].vp;
  const wasRival = target.owner === 'rival';

  return {
    ...state,
    gold: state.gold - cost,
    playerVp: state.playerVp + vp,
    rivalVp: wasRival ? Math.max(0, state.rivalVp - vp) : state.rivalVp,
    tiles: state.tiles.map((t) => (t.id === tileId ? { ...t, owner: 'player' } : t)),
  };
}

export function upgradeFacility(state: WorldState, kind: FacilityKind): WorldState {
  const lv = state.facilities[kind];
  const costs = BALANCE_CONFIG_V1.facilities[kind].costs;
  if (lv >= costs.length) return state;

  const cost = costs[lv];
  if (state.gold < cost) return state;

  return {
    ...state,
    gold: state.gold - cost,
    facilities: {
      ...state.facilities,
      [kind]: lv + 1,
    },
  };
}
