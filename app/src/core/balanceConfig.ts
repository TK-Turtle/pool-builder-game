export type FactionId = 'wealth' | 'war' | 'craft';

export interface FactionDef {
  id: FactionId;
  name: string;
  godName: string;
  colorHex: string;
  colorInt: number;
  tagline: string;
}

export const FACTIONS: Record<FactionId, FactionDef> = {
  wealth: {
    id: 'wealth',
    name: '黄金交易連邦',
    godName: '富の神',
    colorHex: '#fbbf24',
    colorInt: 0xfbbf24,
    tagline: '圧倒的な生産力と裏金網で領土を買い占める経済大国',
  },
  war: {
    id: 'war',
    name: '紅蓮軍事帝国',
    godName: '戦の神',
    colorHex: '#ff4d6d',
    colorInt: 0xff4d6d,
    tagline: '前線拠点の直接制圧と圧倒的火力で覇権を奪う軍事大国',
  },
  craft: {
    id: 'craft',
    name: '蒼穹技巧公国',
    godName: '技巧の神',
    colorHex: '#38bdf8',
    colorInt: 0x38bdf8,
    tagline: '戦術リンクとスパイ工作の連鎖で戦場を制す技術大国',
  },
};

export const BALANCE_CONFIG_V1 = {
  mapRadius: 4, // 61-hex vast continent!
  targetVp: 20,
  initialHp: 120,
  combatDurationSec: 18,
  defeatLossRate: 0.35,
  defeatLossMinG: 2,
  defeatLossMaxG: 8,
  baptismCostG: 10,
  // Difficulty gap: Neutral (empty) vs Rival (enemy-held) territory!
  rivalConquestSurcharge: {
    outpost: 8,  // Neutral 10G -> Rival 18G
    city: 12,    // Neutral 16G -> Rival 28G
    citadel: 14, // Neutral 24G -> Rival 38G
  },
  mountainFortificationExtraG: 2,
  sabotageInvasionDiscountG: 6,
  territories: {
    outpost: { name: '辺境の前哨地', cost: 10, vp: 1, stock: 24 },
    city: { name: '資源都市', cost: 16, vp: 2, stock: 18 },
    citadel: { name: '王都・聖域要塞', cost: 24, vp: 4, stock: 1 },
  },
  facilities: {
    mine: { name: '採掘場・交易港', costs: [7, 12, 18] as const },
    barracks: { name: '兵器廠・練兵場', costs: [8, 13, 19] as const },
    temple: { name: '神殿・補給基地', costs: [7, 11, 16] as const },
  },
} as const;
