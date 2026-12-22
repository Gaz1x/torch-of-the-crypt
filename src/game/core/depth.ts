// ============================================================================
// ГЛУБИНА СПУСКА
// У каждой локации лестница 0–5: победа на ступени открывает следующую.
// Чем глубже спуск, тем крепче и быстрее тени, но тем щедрее награда.
// ============================================================================

/** Максимальная ступень глубины. */
export const MAX_DEPTH = 5;

export const DEPTH_VALUES = {
  /** +10% к здоровью врагов за каждую ступень. */
  HP_PER_STEP: 0.1,
  /** +3% к скорости врагов за каждую ступень. */
  SPEED_PER_STEP: 0.03,
  /** +15% к награде за каждую ступень (на 5-й — особый множитель). */
  REWARD_PER_STEP: 0.15,
  /** Награда на максимальной глубине. */
  MAX_REWARD_MULTIPLIER: 2,
  /** С этой ступени нет лечения между волнами. */
  NO_HEAL_FROM: 3,
  /** С этой ступени больше свиты у босса. */
  EXTRA_ADDS_FROM: 4,
  EXTRA_ADDS_BONUS: 2,
  EXTRA_ESCORT_BONUS: 1,
  /** На максимальной глубине босс звереет раньше. */
  EARLY_ENRAGE_FROM: 5,
  EARLY_ENRAGE_THRESHOLD_BONUS: 0.2,
} as const;

export interface DepthEffects {
  depth: number;
  /** Множитель здоровья всех врагов и боссов. */
  hpMultiplier: number;
  /** Множитель скорости всех врагов и боссов. */
  enemySpeedMultiplier: number;
  /** Множитель Эха за спуск. */
  rewardMultiplier: number;
  /** Есть ли лечение +1 HP между волнами. */
  healBetweenWaves: boolean;
  /** Прибавка к лимиту живой свиты босса. */
  bossAddsBonus: number;
  /** Прибавка к числу сопровождающих босса при появлении. */
  bossEscortBonus: number;
  /** Прибавка к порогу ярости босса (выше — звереет раньше). */
  bossEnrageThresholdBonus: number;
}

/** Приводит глубину к целому числу в диапазоне 0–MAX_DEPTH. */
export function clampDepth(depth: number): number {
  if (!Number.isFinite(depth)) return 0;
  return Math.max(0, Math.min(MAX_DEPTH, Math.floor(depth)));
}

/** Множитель награды глубины: 1.00, 1.15 … 1.70, на 5-й ступени — 2.00. */
export function getDepthRewardMultiplier(depth: number): number {
  const safe = clampDepth(depth);
  if (safe >= MAX_DEPTH) return DEPTH_VALUES.MAX_REWARD_MULTIPLIER;
  return 1 + safe * DEPTH_VALUES.REWARD_PER_STEP;
}

/** Все поправки выбранной глубины для сцены. */
export function getDepthEffects(depth: number): DepthEffects {
  const safe = clampDepth(depth);
  return {
    depth: safe,
    hpMultiplier: 1 + safe * DEPTH_VALUES.HP_PER_STEP,
    enemySpeedMultiplier: 1 + safe * DEPTH_VALUES.SPEED_PER_STEP,
    rewardMultiplier: getDepthRewardMultiplier(safe),
    healBetweenWaves: safe < DEPTH_VALUES.NO_HEAL_FROM,
    bossAddsBonus:
      safe >= DEPTH_VALUES.EXTRA_ADDS_FROM ? DEPTH_VALUES.EXTRA_ADDS_BONUS : 0,
    bossEscortBonus:
      safe >= DEPTH_VALUES.EXTRA_ADDS_FROM ? DEPTH_VALUES.EXTRA_ESCORT_BONUS : 0,
    bossEnrageThresholdBonus:
      safe >= DEPTH_VALUES.EARLY_ENRAGE_FROM
        ? DEPTH_VALUES.EARLY_ENRAGE_THRESHOLD_BONUS
        : 0,
  };
}
