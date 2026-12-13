export type ItemCategory = 'weapon' | 'passive' | 'skill' | 'spy';
export type ItemColor = 'red' | 'blue' | 'yellow' | 'white';

export interface MarketItemDef {
  id: string;
  name: string;
  category: ItemCategory;
  color: ItemColor;
  cost: number;
  icon: string;
  shortDesc: string;
  // Combat or strategic modifiers
  fireRateBonus?: number;
  damageBonus?: number;
  speedBonus?: number;
  magnetBonus?: number;
  maxHpBonus?: number;
  skillKind?: 'nova' | 'coin_flare' | 'overdrive';
  spyKind?: 'embezzle' | 'sabotage' | 'lobby';
}

export const MARKET_CATALOG: readonly MarketItemDef[] = [
  {
    id: 'w_pulse_rifle',
    name: 'パルスライフル',
    category: 'weapon',
    color: 'red',
    cost: 4,
    icon: '🔫',
    shortDesc: '連射速度+30%・弾速UP',
    fireRateBonus: 0.3,
  },
  {
    id: 'w_rail_cannon',
    name: 'レールキャノン',
    category: 'weapon',
    color: 'red',
    cost: 6,
    icon: '⚡',
    shortDesc: '火力+2・大型資源標的へ大ダメージ',
    damageBonus: 2,
  },
  {
    id: 'w_twin_blaster',
    name: 'ツインブラスター',
    category: 'weapon',
    color: 'blue',
    cost: 5,
    icon: '💠',
    shortDesc: '火力+1・連射速度+20%',
    damageBonus: 1,
    fireRateBonus: 0.2,
  },
  {
    id: 'p_magnet_core',
    name: 'マグネットコア',
    category: 'passive',
    color: 'yellow',
    cost: 4,
    icon: '🧲',
    shortDesc: 'コイン吸引範囲+65%',
    magnetBonus: 3.0,
  },
  {
    id: 'p_thruster',
    name: '戦術ブースター',
    category: 'passive',
    color: 'blue',
    cost: 4,
    icon: '🚀',
    shortDesc: '移動速度+25%・回避力UP',
    speedBonus: 1.6,
  },
  {
    id: 'p_reactive_armor',
    name: '反応装甲プレート',
    category: 'passive',
    color: 'white',
    cost: 5,
    icon: '🛡️',
    shortDesc: '最大HP +40',
    maxHpBonus: 40,
  },
  {
    id: 's_spark_nova',
    name: 'スパークノヴァ',
    category: 'skill',
    color: 'red',
    cost: 4,
    icon: '💥',
    shortDesc: '戦闘中発動：周囲の敵を一掃',
    skillKind: 'nova',
  },
  {
    id: 's_coin_flare',
    name: 'コインフレア',
    category: 'skill',
    color: 'yellow',
    cost: 4,
    icon: '✨',
    shortDesc: '戦闘中発動：即座に+4G＆周囲コイン回収',
    skillKind: 'coin_flare',
  },
  {
    id: 'spy_embezzle',
    name: '機密・資源横流し',
    category: 'spy',
    color: 'yellow',
    cost: 5,
    icon: '🕵️',
    shortDesc: '即発動：敵国から3G強奪＋信仰+1',
    spyKind: 'embezzle',
  },
  {
    id: 'spy_lobby',
    name: '軍事予算ロビー工作',
    category: 'spy',
    color: 'yellow',
    cost: 4,
    icon: '📜',
    shortDesc: '即発動：次の領土/設備コスト -3G',
    spyKind: 'lobby',
  },
  {
    id: 'spy_sabotage',
    name: '補給線サボタージュ',
    category: 'spy',
    color: 'red',
    cost: 5,
    icon: '💣',
    shortDesc: '即発動：敵国の次R拡張を妨害＆戦場ボス弱体',
    spyKind: 'sabotage',
  },
];

export interface TileBiomeInfo {
  biome: 'mountain_mine' | 'forest_outpost' | 'resource_city' | 'grand_citadel';
  displayName: string;
}

export function getTileDisplayName(kind: 'outpost' | 'city' | 'citadel', index: number): string {
  const outpostNames = [
    '北境の鉱山砦',
    '黒鉄の採掘前哨',
    '翠森の監視塔',
    '東岸の補給陣地',
    '霧峰の鉱脈拠点',
    '南嶺の関所',
    '赤岩の鉄鉱山',
    '西風の哨戒基地',
    '渓谷の物資集積地',
    '霜原の採掘場',
    '断崖の見張り台',
    '荒野の傭兵駐屯地',
  ];
  const cityNames = [
    '黄金交易都市',
    '鉄鋼工業都市',
    '蒼穹学園都市',
    '紅蓮軍港都市',
    '白銀鉱山都市',
    '翡翠商業都市',
  ];
  if (kind === 'citadel') return '王都・聖域要塞';
  if (kind === 'city') return cityNames[index % cityNames.length];
  return outpostNames[index % outpostNames.length];
}
