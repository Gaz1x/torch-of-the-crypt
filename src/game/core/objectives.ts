// ============================================================================
// РИТУАЛЫ ЭТАЖЕЙ
// Последние волны этажей (индексы 2, 5, 8) — не «убей всех», а особые цели.
// Тип чередуется по (индекс локации + индекс этажа) % RITUAL_ORDER.length.
// ============================================================================

import type { EnemyTypeKey } from './gameConfig';

export type RitualKind = 'BRAZIERS' | 'SEALS' | 'HUNT' | 'EMBERS' | 'SURVIVAL';

export interface RitualDefinition {
  kind: RitualKind;
  name: string;
  description: string;
}

export const RITUAL_ORDER: RitualKind[] = ['BRAZIERS', 'SEALS', 'HUNT', 'EMBERS', 'SURVIVAL'];

export const RITUALS: Record<RitualKind, RitualDefinition> = {
  BRAZIERS: {
    kind: 'BRAZIERS',
    name: 'ЖАРОВНИ',
    description: 'Зажгите три жаровни, стоя в круге, — тени будут лезть без остановки.',
  },
  SEALS: {
    kind: 'SEALS',
    name: 'РАЗЛОМЫ',
    description: 'Расстреляйте разломы: пока они целы, тени лезут из них без остановки.',
  },
  HUNT: {
    kind: 'HUNT',
    name: 'ОХОТА',
    description: 'Убейте отмеченную элиту; её свита возвращается, пока цель жива.',
  },
  EMBERS: {
    kind: 'EMBERS',
    name: 'УГЛИ',
    description: 'Собирайте угли, выпадающие из теней, — они разожгут пламя.',
  },
  SURVIVAL: {
    kind: 'SURVIVAL',
    name: 'НАТИСК',
    description: 'Продержитесь, пока факел угасает: затем свет выжжет остатки теней.',
  },
};

/** Какой ритуал выпадет на этаже. */
export function getRitualKind(levelIndex: number, floorIndex: number): RitualKind {
  const index = (Math.max(0, levelIndex) + Math.max(0, floorIndex)) % RITUAL_ORDER.length;
  return RITUAL_ORDER[index];
}

/** Элиты для «Охоты»: чередуются вместе с локацией и этажом. */
export const RITUAL_HUNT_ELITES: EnemyTypeKey[] = [
  'ELITE_STALKER',
  'ELITE_BRUTE',
  'ELITE_BOMBER',
];

export const RITUAL_VALUES = {
  // --- Жаровни ---
  BRAZIER_COUNT: 3,
  /** Радиус круга, в котором нужно стоять. */
  BRAZIER_RADIUS: 54,
  /** Сколько секунд стоять в круге, чтобы зажечь жаровню. */
  BRAZIER_LIGHT_TIME: 1.2,
  BRAZIER_POSITIONS: [
    { x: 260, y: 210 },
    { x: 1020, y: 210 },
    { x: 640, y: 540 },
  ],

  // --- Разломы ---
  SEAL_COUNT: 2,
  SEAL_HP: 5,
  SEAL_RADIUS: 26,
  SEAL_SPAWN_INTERVAL_MULTIPLIER: 1,
  SEAL_EXTRA_MAX_ALIVE: 0,
  SEAL_POSITIONS: [
    { x: 360, y: 260 },
    { x: 920, y: 460 },
  ],

  // --- Охота ---
  HUNT_INITIAL_ESCORTS: 2,
  HUNT_ESCORT_COUNT: 2,
  HUNT_ESCORT_RESPAWN_INTERVAL: 2.2,

  // --- Угли ---
  EMBER_COUNT: 6,
  EMBER_PICKUP_RADIUS: 36,
  EMBER_LIFETIME: 18,

  // --- Натиск ---
  SURVIVAL_DURATION: 22,
  /** Множитель паузы спавна: меньше 1 — тени лезут чаще. */
  SURVIVAL_SPAWN_INTERVAL_MULTIPLIER: 0.65,
  /** Прибавка к лимиту живых теней. */
  SURVIVAL_EXTRA_MAX_ALIVE: 2,
  /** Факел тускнеет к концу испытания: от этого множителя к этому. */
  SURVIVAL_LIGHT_START_MULTIPLIER: 1,
  SURVIVAL_LIGHT_END_MULTIPLIER: 0.55,
} as const;
