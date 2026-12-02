// ============================================================================
// УЛУЧШЕНИЯ ЛАГЕРЯ
// Постоянные бонусы покупаются за Эхо между спусками. Здесь только описания,
// цены и расчёт бонусов — покупку и сохранение делает core/profile.ts.
// ============================================================================

export type UpgradeKey =
  | 'MANA_REGEN'
  | 'MANA_RESERVE'
  | 'BRIGHT_TORCH'
  | 'SWIFT_HAND'
  | 'FORTUNE';

export interface UpgradeDefinition {
  key: UpgradeKey;
  name: string;
  description: string;
  /** Короткая строка «что даёт уровень» для карточки. */
  effect: string;
  maxLevel: number;
  /** Цена покупки очередного уровня: prices[0] — с 0 на 1 и т.д. */
  prices: number[];
}

/** Сколько даёт один уровень каждого улучшения. */
export const UPGRADE_VALUES = {
  REGEN_PER_LEVEL: 0.1,
  MANA_PER_LEVEL: 5,
  LIGHT_PER_LEVEL: 0.02,
  /** Доля, на которую сокращается перезарядка выстрела. */
  COOLDOWN_PER_LEVEL: 0.03,
  /** Доля, на которую растёт Эхо за спуск. */
  ECHO_PER_LEVEL: 0.04,
} as const;

export const UPGRADES: Record<UpgradeKey, UpgradeDefinition> = {
  MANA_REGEN: {
    key: 'MANA_REGEN',
    name: 'ПОТОК ЭФИРА',
    description: 'Ровное пламя в груди стража возвращает эфир быстрее.',
    effect: `+${Math.round(UPGRADE_VALUES.REGEN_PER_LEVEL * 100)}% к восстановлению маны`,
    maxLevel: 4,
    // 4 базовых уровня + 1 за каждую новую локацию: к десятой их 13.
    prices: [60, 130, 240, 400, 560, 740, 940, 1150, 1350, 1550, 1750, 1950, 2150],
  },
  MANA_RESERVE: {
    key: 'MANA_RESERVE',
    name: 'РЕЗЕРВ ЭФИРА',
    description: 'Запас эфира в дороге: больше маны уже на старте спуска.',
    effect: `+${UPGRADE_VALUES.MANA_PER_LEVEL} к стартовой мане`,
    maxLevel: 6,
    // 8 уровней × 5 = +40: старт упирается ровно в MAX_MANA, выше некуда.
    prices: [40, 80, 140, 220, 340, 500, 700, 900],
  },
  BRIGHT_TORCH: {
    key: 'BRIGHT_TORCH',
    name: 'ЯРКИЙ ФАКЕЛ',
    description: 'Плотнее промасленная ткань факела расширяет круг света в крипте.',
    effect: `+${Math.round(UPGRADE_VALUES.LIGHT_PER_LEVEL * 100)}% к радиусу света`,
    maxLevel: 6,
    prices: [50, 100, 170, 270, 380, 520, 680, 850, 1000, 1150, 1300, 1450, 1600, 1750, 1900],
  },
  SWIFT_HAND: {
    key: 'SWIFT_HAND',
    name: 'БЫСТРАЯ РУКА',
    description: 'Страж перехватывает факел увереннее: искры срываются с посоха чаще.',
    effect: `−${Math.round(UPGRADE_VALUES.COOLDOWN_PER_LEVEL * 100)}% к перезарядке`,
    maxLevel: 4,
    prices: [70, 160, 290, 470, 650, 830, 1020, 1200, 1380, 1550, 1720, 1890, 2050],
  },
  FORTUNE: {
    key: 'FORTUNE',
    name: 'ЩЕДРАЯ ТЬМА',
    description: 'Крипта отдаёт щедрее: каждый спуск приносит больше Эха.',
    effect: `+${Math.round(UPGRADE_VALUES.ECHO_PER_LEVEL * 100)}% к Эху за спуск`,
    maxLevel: 4,
    prices: [60, 140, 260, 430, 600, 780, 970, 1150, 1330, 1500, 1670, 1840, 2000],
  },
};

/**
 * Сколько дополнительных уровней открывает каждая новая локация.
 * «Резерв эфира» тоже растёт, но упирается в MAX_MANA: выше 8 уровней
 * стартовая мана всё равно не поднимется.
 */
export const UPGRADE_LOCATION_GROWTH: Record<UpgradeKey, number> = {
  MANA_REGEN: 1,
  MANA_RESERVE: 1,
  BRIGHT_TORCH: 1,
  SWIFT_HAND: 1,
  FORTUNE: 1,
};

/** Порядок карточек в окне улучшений. */
export const UPGRADE_ORDER: UpgradeKey[] = [
  'MANA_REGEN',
  'MANA_RESERVE',
  'BRIGHT_TORCH',
  'SWIFT_HAND',
  'FORTUNE',
];

export type UpgradeLevels = Record<UpgradeKey, number>;

export const DEFAULT_UPGRADES: UpgradeLevels = {
  MANA_REGEN: 0,
  MANA_RESERVE: 0,
  BRIGHT_TORCH: 0,
  SWIFT_HAND: 0,
  FORTUNE: 0,
};

export interface UpgradeBonuses {
  /** Множитель восстановления маны: 1 — без улучшений. */
  manaRegenMultiplier: number;
  startManaBonus: number;
  /** Множитель радиуса света: 1 — без улучшений. */
  lightMultiplier: number;
  /** Множитель перезарядки: меньше 1 — стреляем чаще. */
  cooldownMultiplier: number;
  /** Множитель Эха за спуск. */
  echoMultiplier: number;
}

export function getUpgradeBonuses(levels: UpgradeLevels): UpgradeBonuses {
  return {
    manaRegenMultiplier: 1 + levels.MANA_REGEN * UPGRADE_VALUES.REGEN_PER_LEVEL,
    startManaBonus: levels.MANA_RESERVE * UPGRADE_VALUES.MANA_PER_LEVEL,
    lightMultiplier: 1 + levels.BRIGHT_TORCH * UPGRADE_VALUES.LIGHT_PER_LEVEL,
    // Нижняя граница — страховка от слишком большого числа уровней.
    cooldownMultiplier: Math.max(
      0.5,
      1 - levels.SWIFT_HAND * UPGRADE_VALUES.COOLDOWN_PER_LEVEL
    ),
    echoMultiplier: 1 + levels.FORTUNE * UPGRADE_VALUES.ECHO_PER_LEVEL,
  };
}

/**
 * Максимум уровня с учётом открытых локаций.
 * Цены задают абсолютный потолок: «мёртвых» уровней без эффекта не будет.
 */
export function getUpgradeMaxLevel(key: UpgradeKey, unlockedLevels: number): number {
  const definition = UPGRADES[key];
  const growth = UPGRADE_LOCATION_GROWTH[key] * Math.max(0, unlockedLevels - 1);
  return Math.min(definition.maxLevel + growth, definition.prices.length);
}

/** Цена следующего уровня или null, если улучшение уже максимальное. */
export function getUpgradeCost(
  key: UpgradeKey,
  level: number,
  unlockedLevels: number
): number | null {
  if (level >= getUpgradeMaxLevel(key, unlockedLevels)) return null;
  return UPGRADES[key].prices[level] ?? null;
}
