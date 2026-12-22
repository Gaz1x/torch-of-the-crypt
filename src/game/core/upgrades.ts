// ============================================================================
// УЛУЧШЕНИЯ ЛАГЕРЯ
// Постоянные бонусы покупаются за Эхо между спусками. Здесь только описания,
// цены и расчёт бонусов — покупку и сохранение делает core/profile.ts.
// ============================================================================

import { GAME_CONFIG } from './gameConfig';

export type UpgradeKey =
  | 'MANA_REGEN'
  | 'MANA_RESERVE'
  | 'BRIGHT_TORCH'
  | 'SWIFT_HAND'
  | 'EMBER'
  | 'DASH'
  | 'FLEET'
  | 'RESILIENCE';

export interface UpgradeDefinition {
  key: UpgradeKey;
  name: string;
  description: string;
  /** Короткая строка «что даёт уровень» для карточки. */
  effect: string;
  /** Особое свойство, которое открывается на 3 уровне улучшения. */
  specialName?: string;
  specialEffect?: string;
  maxLevel: number;
  /** Цена покупки очередного уровня: prices[0] — с 0 на 1 и т.д. */
  prices: number[];
}

/** Сколько даёт один уровень каждого улучшения. */
export const UPGRADE_VALUES = {
  REGEN_PER_LEVEL: 0.15,
  MANA_PER_LEVEL: 8,
  LIGHT_PER_LEVEL: 0.03,
  /** Доля, на которую сокращается перезарядка выстрела. */
  COOLDOWN_PER_LEVEL: 0.04,
  /** Прибавка к урону снаряда за уровень «Раскалённого уголька». */
  EMBER_DAMAGE_PER_LEVEL: 1,
  /** Сколько секунд перезарядки рывка снимает уровень «Порыва». */
  DASH_COOLDOWN_PER_LEVEL: 0.08,
  /** Нижний предел перезарядки рывка: быстрее не даёт никакой уровень. */
  DASH_COOLDOWN_FLOOR: 0.75,
  /** Прибавка к скорости передвижения за уровень «Лёгких ног». */
  MOVE_SPEED_PER_LEVEL: 0.03,
  /** Прибавка к неуязвимости после удара за уровень «Стойкости». */
  INVULN_PER_LEVEL: 0.1,
} as const;

/** Числа особых свойств 3 уровня и порог их открытия. */
export const UPGRADE_SPECIAL_VALUES = {
  /** Уровень улучшения, на котором открывается особое свойство. */
  LEVEL: 3,
  /** «Эфирный шаг»: сколько секунд перезарядки рывка снимает кристалл маны. */
  ETHEREAL_STEP_DASH_REFUND: 0.4,
  /** «Эфирный щит»: порог маны, цена удара и перезарядка щита. */
  ETHEREAL_SHIELD_MANA_THRESHOLD: 50,
  ETHEREAL_SHIELD_MANA_COST: 35,
  ETHEREAL_SHIELD_COOLDOWN: 7,
  /** «Жгучий свет»: урон врагам в свете и интервал между ударами. */
  SEARING_LIGHT_DAMAGE: 1,
  SEARING_LIGHT_INTERVAL: 2,
  /** «Двойная искра»: каждый N-й выстрел и угол второго снаряда. */
  DOUBLE_SPARK_EVERY: 4,
  DOUBLE_SPARK_ANGLE: 0.16,
  /** «Взрывная искра»: урон и радиус взрыва снаряда по соседям. */
  EMBER_SPLASH_DAMAGE: 1,
  EMBER_SPLASH_RADIUS: 64,
  /** «Таран»: урон рывка и сила отбрасывания обычных врагов. */
  TARAN_DAMAGE: 2,
  TARAN_KNOCKBACK: 44,
  /** «Фантом»: насколько дольше рывок даёт неуязвимость. */
  PHANTOM_INVULN_BONUS: 0.2,
  /** «Отпор»: радиус и сила отбрасывания врагов после удара по стражу. */
  RETALIATION_RADIUS: 120,
  RETALIATION_KNOCKBACK: 60,
} as const;

export const UPGRADES: Record<UpgradeKey, UpgradeDefinition> = {
  MANA_REGEN: {
    key: 'MANA_REGEN',
    name: 'ПОТОК ЭФИРА',
    description: 'Ровное пламя в груди стража возвращает эфир быстрее.',
    effect: `+${Math.round(UPGRADE_VALUES.REGEN_PER_LEVEL * 100)}% к восстановлению маны`,
    specialName: 'ЭФИРНЫЙ ШАГ',
    specialEffect: `Кристалл маны сокращает перезарядку рывка на ${UPGRADE_SPECIAL_VALUES.ETHEREAL_STEP_DASH_REFUND} с`,
    maxLevel: 4,
    // 4 базовых уровня + 1 за каждую новую локацию: к десятой их 13.
    prices: [60, 130, 240, 400, 560, 740, 940, 1150, 1350, 1550, 1750, 1950, 2150],
  },
  MANA_RESERVE: {
    key: 'MANA_RESERVE',
    name: 'РЕЗЕРВ ЭФИРА',
    description: 'Запас эфира в дороге: больше маны уже на старте спуска.',
    effect: `+${UPGRADE_VALUES.MANA_PER_LEVEL} к стартовой мане`,
    specialName: 'ЭФИРНЫЙ ЩИТ',
    specialEffect: `При ${UPGRADE_SPECIAL_VALUES.ETHEREAL_SHIELD_MANA_THRESHOLD} маны удар тратит ${UPGRADE_SPECIAL_VALUES.ETHEREAL_SHIELD_MANA_COST} маны и не снимает здоровье (раз в ${UPGRADE_SPECIAL_VALUES.ETHEREAL_SHIELD_COOLDOWN} с)`,
    maxLevel: 5,
    // 5 уровней × 8 = +40: старт упирается ровно в MAX_MANA (60 + 40 = 100).
    prices: [40, 80, 140, 220, 340],
  },
  BRIGHT_TORCH: {
    key: 'BRIGHT_TORCH',
    name: 'ЯРКИЙ ФАКЕЛ',
    description: 'Плотнее промасленная ткань факела расширяет круг света в крипте.',
    effect: `+${Math.round(UPGRADE_VALUES.LIGHT_PER_LEVEL * 100)}% к радиусу света`,
    specialName: 'ЖГУЧИЙ СВЕТ',
    specialEffect: `Враги в свете получают ${UPGRADE_SPECIAL_VALUES.SEARING_LIGHT_DAMAGE} урон раз в ${UPGRADE_SPECIAL_VALUES.SEARING_LIGHT_INTERVAL} с`,
    maxLevel: 6,
    prices: [50, 100, 170, 270, 380, 520, 680, 850, 1000, 1150, 1300, 1450, 1600, 1750, 1900],
  },
  SWIFT_HAND: {
    key: 'SWIFT_HAND',
    name: 'БЫСТРАЯ РУКА',
    description: 'Страж перехватывает факел увереннее: искры срываются с посоха чаще.',
    effect: `−${Math.round(UPGRADE_VALUES.COOLDOWN_PER_LEVEL * 100)}% к перезарядке`,
    specialName: 'ДВОЙНАЯ ИСКРА',
    specialEffect: `Каждый ${UPGRADE_SPECIAL_VALUES.DOUBLE_SPARK_EVERY}-й выстрел выпускает второй снаряд`,
    maxLevel: 4,
    prices: [70, 160, 290, 470, 650, 830, 1020, 1200, 1380, 1550, 1720, 1890, 2050],
  },
  EMBER: {
    key: 'EMBER',
    name: 'РАСКАЛЁННЫЙ УГОЛЁК',
    description: 'Уголёк в посохе тлеет жарче: каждая искра бьёт больнее.',
    effect: `+${UPGRADE_VALUES.EMBER_DAMAGE_PER_LEVEL} к урону снаряда`,
    specialName: 'ВЗРЫВНАЯ ИСКРА',
    specialEffect: `Попадание искры бьёт соседей в радиусе ${UPGRADE_SPECIAL_VALUES.EMBER_SPLASH_RADIUS} px на ${UPGRADE_SPECIAL_VALUES.EMBER_SPLASH_DAMAGE}`,
    maxLevel: 4,
    prices: [60, 140, 260, 430, 600, 780, 970, 1150, 1330, 1500, 1670, 1840, 2000],
  },
  DASH: {
    key: 'DASH',
    name: 'ПОРЫВ',
    description: 'Страж смелее уходит в сторону: рывок возвращается быстрее.',
    effect: `−${UPGRADE_VALUES.DASH_COOLDOWN_PER_LEVEL} с к перезарядке рывка`,
    specialName: 'ТАРАН',
    specialEffect: `Рывок наносит ${UPGRADE_SPECIAL_VALUES.TARAN_DAMAGE} урона и отбрасывает врагов`,
    maxLevel: 4,
    prices: [60, 130, 240, 400, 560, 740, 940, 1150, 1350, 1550, 1750, 1950, 2150],
  },
  FLEET: {
    key: 'FLEET',
    name: 'ЛЁГКИЕ НОГИ',
    description: 'Поступь стража становится легче, и он быстрее меняет позицию.',
    effect: `+${Math.round(UPGRADE_VALUES.MOVE_SPEED_PER_LEVEL * 100)}% к скорости передвижения`,
    specialName: 'ФАНТОМ',
    specialEffect: `Рывок снимает замедление, а неуязвимость в нём длится на ${UPGRADE_SPECIAL_VALUES.PHANTOM_INVULN_BONUS} с дольше`,
    maxLevel: 4,
    // Четыре уровня без роста за локации: +12% скорости — уже заметно.
    prices: [60, 130, 240, 400],
  },
  RESILIENCE: {
    key: 'RESILIENCE',
    name: 'СТОЙКОСТЬ',
    description: 'Страж держит удар твёрже: после раны у него больше времени на ответ.',
    effect: `+${UPGRADE_VALUES.INVULN_PER_LEVEL} с к неуязвимости после удара`,
    specialName: 'ОТПОР',
    specialEffect: `Удар по стражу отбрасывает врагов в радиусе ${UPGRADE_SPECIAL_VALUES.RETALIATION_RADIUS} px`,
    maxLevel: 4,
    // Четыре уровня без роста за локации: лишние секунды неуязвимости не копятся.
    prices: [60, 130, 240, 400],
  },
};

/**
 * Сколько дополнительных уровней открывает каждая новая локация.
 * «Резерв эфира» не растёт: пяти уровней уже достаточно, чтобы упереться
 * в потолок стартовой маны, и лишних «мёртвых» уровней нет.
 */
export const UPGRADE_LOCATION_GROWTH: Record<UpgradeKey, number> = {
  MANA_REGEN: 1,
  MANA_RESERVE: 0,
  BRIGHT_TORCH: 1,
  SWIFT_HAND: 1,
  EMBER: 1,
  DASH: 1,
  FLEET: 0,
  RESILIENCE: 0,
};

/**
 * Порядок карточек в окне улучшений: пары по смыслу, ровно 2×4 —
 * эфир, стрельба, движение и выживание.
 */
export const UPGRADE_ORDER: UpgradeKey[] = [
  'MANA_REGEN',
  'MANA_RESERVE',
  'SWIFT_HAND',
  'EMBER',
  'DASH',
  'FLEET',
  'BRIGHT_TORCH',
  'RESILIENCE',
];

export type UpgradeLevels = Record<UpgradeKey, number>;

export const DEFAULT_UPGRADES: UpgradeLevels = {
  MANA_REGEN: 0,
  MANA_RESERVE: 0,
  BRIGHT_TORCH: 0,
  SWIFT_HAND: 0,
  EMBER: 0,
  DASH: 0,
  FLEET: 0,
  RESILIENCE: 0,
};

export interface UpgradeBonuses {
  /** Множитель восстановления маны: 1 — без улучшений. */
  manaRegenMultiplier: number;
  startManaBonus: number;
  /** Множитель радиуса света: 1 — без улучшений. */
  lightMultiplier: number;
  /** Множитель перезарядки: меньше 1 — стреляем чаще. */
  cooldownMultiplier: number;
  /** Прибавка к урону каждого снаряда от «Раскалённого уголька». */
  emberDamage: number;
  /** На сколько секунд «Порыв» сокращает перезарядку рывка. */
  dashCooldownReduction: number;
  /** Множитель скорости передвижения от «Лёгких ног»: 1 — без улучшений. */
  moveSpeedMultiplier: number;
  /** Прибавка к неуязвимости после удара от «Стойкости», в секундах. */
  invulnBonus: number;
  /** Особые свойства, открывающиеся на 3 уровне улучшения. */
  etherealStep: boolean;
  etherealShield: boolean;
  searingLight: boolean;
  doubleSpark: boolean;
  emberSplash: boolean;
  taran: boolean;
  phantom: boolean;
  retaliation: boolean;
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
    emberDamage: levels.EMBER * UPGRADE_VALUES.EMBER_DAMAGE_PER_LEVEL,
    dashCooldownReduction:
      levels.DASH * UPGRADE_VALUES.DASH_COOLDOWN_PER_LEVEL,
    moveSpeedMultiplier:
      1 + levels.FLEET * UPGRADE_VALUES.MOVE_SPEED_PER_LEVEL,
    invulnBonus: levels.RESILIENCE * UPGRADE_VALUES.INVULN_PER_LEVEL,
    etherealStep: levels.MANA_REGEN >= UPGRADE_SPECIAL_VALUES.LEVEL,
    etherealShield: levels.MANA_RESERVE >= UPGRADE_SPECIAL_VALUES.LEVEL,
    searingLight: levels.BRIGHT_TORCH >= UPGRADE_SPECIAL_VALUES.LEVEL,
    doubleSpark: levels.SWIFT_HAND >= UPGRADE_SPECIAL_VALUES.LEVEL,
    emberSplash: levels.EMBER >= UPGRADE_SPECIAL_VALUES.LEVEL,
    taran: levels.DASH >= UPGRADE_SPECIAL_VALUES.LEVEL,
    phantom: levels.FLEET >= UPGRADE_SPECIAL_VALUES.LEVEL,
    retaliation: levels.RESILIENCE >= UPGRADE_SPECIAL_VALUES.LEVEL,
  };
}

/** Максимальная перезарядка рывка с учётом «Порыва» и нижнего предела. */
export function getDashCooldown(bonuses: UpgradeBonuses): number {
  return Math.max(
    UPGRADE_VALUES.DASH_COOLDOWN_FLOOR,
    GAME_CONFIG.DASH.COOLDOWN - bonuses.dashCooldownReduction
  );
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
