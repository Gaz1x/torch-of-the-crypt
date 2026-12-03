// ============================================================================
// КЛАССЫ СТРАЖА
// Три архетипа, которые игрок выбирает перед каждым спуском. Класс — это
// набор множителей поверх улучшений и мастерства, без отдельной прокачки.
// ============================================================================

export type GuardClassKey = 'WARDEN' | 'PYROMANCER' | 'TRACKER';

export interface GuardClassConfig {
  key: GuardClassKey;
  name: string;
  /** Короткая строка бонусов для карточки выбора. */
  tagline: string;
  /** Иконка из uiKit. */
  icon: 'banner' | 'flame' | 'move';
  accent: number;
  accentHex: string;
  /** Прибавка к максимальному здоровью (может быть отрицательной). */
  hpBonus: number;
  /** Множитель радиуса света. */
  lightMultiplier: number;
  /** Множитель восстановления маны. */
  manaRegenMultiplier: number;
  /** Множитель перезарядки выстрела: меньше единицы — быстрее. */
  cooldownMultiplier: number;
  /** Множитель скорости движения. */
  speedMultiplier: number;
  /** Прибавка к урону каждого снаряда. */
  damageBonus: number;
}

export const DEFAULT_GUARD_CLASS: GuardClassKey = 'WARDEN';

export const GUARD_CLASSES: Record<GuardClassKey, GuardClassConfig> = {
  WARDEN: {
    key: 'WARDEN',
    name: 'СТРАЖ',
    tagline: '+1 HP · +10% МАНЫ',
    icon: 'banner',
    accent: 0xf0c674,
    accentHex: '#f0c674',
    hpBonus: 1,
    lightMultiplier: 1,
    manaRegenMultiplier: 1.1,
    cooldownMultiplier: 1,
    speedMultiplier: 1,
    damageBonus: 0,
  },
  PYROMANCER: {
    key: 'PYROMANCER',
    name: 'ПИРОМАНТ',
    tagline: '+1 УРОН · −1 HP · −10% СВЕТА',
    icon: 'flame',
    accent: 0xfb923c,
    accentHex: '#fb923c',
    hpBonus: -1,
    lightMultiplier: 0.9,
    manaRegenMultiplier: 1,
    cooldownMultiplier: 1,
    speedMultiplier: 1,
    damageBonus: 1,
  },
  TRACKER: {
    key: 'TRACKER',
    name: 'СЛЕДОПЫТ',
    tagline: '+12% СКОРОСТИ · +15% СВЕТА · −1 HP',
    icon: 'move',
    accent: 0x7dd3fc,
    accentHex: '#7dd3fc',
    hpBonus: -1,
    lightMultiplier: 1.15,
    manaRegenMultiplier: 1.15,
    cooldownMultiplier: 1,
    speedMultiplier: 1.12,
    damageBonus: 0,
  },
};

/** Порядок карточек на экране выбора. */
export const GUARD_CLASS_ORDER: readonly GuardClassKey[] = [
  'WARDEN',
  'PYROMANCER',
  'TRACKER',
];

/** Наибольшая прибавка здоровья среди классов — запас сегментов в HUD. */
export const MAX_CLASS_HP_BONUS = Math.max(
  ...Object.values(GUARD_CLASSES).map((config) => config.hpBonus)
);
