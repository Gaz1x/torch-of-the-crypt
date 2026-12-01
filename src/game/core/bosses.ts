import type { EnemyConfig, EnemyTypeKey } from './gameConfig';

// ============================================================================
// БОССЫ
// Конфиг боссов: числа и внешний вид. Поведение (рывок, залпы, призыв,
// ярость) живёт в GameScene и выбирается по полю mechanic.
// ============================================================================

export type BossTypeKey =
  | 'FLAME_EATER'
  | 'PALE_WARDEN'
  | 'ROT_MOTHER'
  | 'DROWNED_KING'
  | 'ASH_LORD'
  | 'GLASSBLOWER'
  | 'BLIND_READER'
  | 'HAMMERER'
  | 'FROST_BELL'
  | 'SHADE_WARDEN';

/** Какой набор атак использует босс. */
export type BossMechanic = 'CHARGER' | 'SHOOTER' | 'SUMMONER';

export interface BossConfig extends EnemyConfig {
  mechanic: BossMechanic;
  /** Урон при обычном касании. */
  contactDamage: number;
  /** Доля HP, после которой босс звереет. */
  enrageThreshold: number;

  // --- CHARGER: рывок и гашение факела ---
  /** Скорость рывка. */
  chargeSpeed?: number;
  /** Урон во время рывка. */
  chargeDamage?: number;
  /** Радиус света, до которого босс гасит факел. */
  drainRadius?: number;
  /** Сколько секунд держится гашение. */
  drainDuration?: number;
  /** Пауза между гашениями. */
  drainCooldown?: number;
  /** Пауза между рывками. */
  chargeCooldown?: number;

  // --- SHOOTER: залпы веером ---
  /** Пауза между залпами. */
  shotCooldown?: number;
  /** Сколько снарядов в залпе. */
  shotCount?: number;
  /** Полный угол веера в радианах. */
  shotSpread?: number;
  /** Скорость снарядов босса. */
  shotSpeed?: number;
  /** SHOOTER: после залпа телепортироваться на новую позицию. */
  teleports?: boolean;
  /** SHOOTER: залп по кругу на 360°, а не веером. */
  ringShot?: boolean;

  // --- SUMMONER: призыв свиты ---
  /** Пауза между призывами. */
  summonInterval?: number;
  /** Сколько мобов появляется за один призыв. */
  summonCount?: number;
  /** Кого именно призывает босс. */
  summonType?: EnemyTypeKey;
  /** Подпись над боссом в момент призыва: у каждого своя. */
  summonText?: string;
  /** SUMMONER: сколько снарядов выпустить кольцом вместе с призывом. */
  summonVolley?: number;

  // --- CHARGER: добивающие приёмы ---
  /** CHARGER: радиальная волна в конце рывка. */
  slamCount?: number;
  /** CHARGER: скорость снарядов волны. */
  slamSpeed?: number;
  /** CHARGER: телепорт за спину игрока перед рывком. */
  blinkBeforeCharge?: boolean;
}

export const BOSS_CONFIG: Record<BossTypeKey, BossConfig> = {
  FLAME_EATER: {
    name: 'Пожиратель Пламени',
    behavior: 'BOSS',
    mechanic: 'CHARGER',
    hp: 48,
    speed: 58,
    lightSlowFactor: 0.7,
    radius: 42,
    bodyColor: 0x1c0a0a,
    strokeColor: 0xb91c1c,
    lightStrokeColor: 0xfbbf24,
    eyeColor: 0xf97316,
    scoreValue: 60,
    manaDrop: 70,
    contactDamage: 1,
    chargeSpeed: 520,
    chargeDamage: 2,
    drainRadius: 60,
    drainDuration: 3,
    drainCooldown: 9,
    chargeCooldown: 6,
    enrageThreshold: 0.5,
  },
  PALE_WARDEN: {
    name: 'Бледный Часовой',
    behavior: 'BOSS',
    mechanic: 'SHOOTER',
    hp: 42,
    speed: 52,
    lightSlowFactor: 0.7,
    radius: 38,
    bodyColor: 0x0b1420,
    strokeColor: 0x64748b,
    lightStrokeColor: 0xbfdbfe,
    eyeColor: 0x7dd3fc,
    scoreValue: 80,
    manaDrop: 90,
    contactDamage: 1,
    shotCooldown: 2.6,
    shotCount: 5,
    shotSpread: 0.6,
    shotSpeed: 250,
    enrageThreshold: 0.5,
  },
  ROT_MOTHER: {
    name: 'Мать Роя',
    behavior: 'BOSS',
    mechanic: 'SUMMONER',
    hp: 60,
    speed: 46,
    lightSlowFactor: 0.7,
    radius: 44,
    bodyColor: 0x0a1a0f,
    strokeColor: 0x4d7c0f,
    lightStrokeColor: 0xa3e635,
    eyeColor: 0xd9f99d,
    scoreValue: 100,
    manaDrop: 110,
    contactDamage: 1,
    summonInterval: 6,
    summonCount: 2,
    summonType: 'HOUND',
    enrageThreshold: 0.55,
  },
  DROWNED_KING: {
    name: 'Король-утопленник',
    behavior: 'BOSS',
    mechanic: 'SHOOTER',
    hp: 72,
    speed: 54,
    lightSlowFactor: 0.7,
    radius: 46,
    bodyColor: 0x041c26,
    strokeColor: 0x0e7490,
    lightStrokeColor: 0x67e8f9,
    eyeColor: 0x22d3ee,
    scoreValue: 120,
    manaDrop: 130,
    contactDamage: 1,
    shotCooldown: 2.2,
    shotCount: 7,
    shotSpread: 0.95,
    shotSpeed: 280,
    enrageThreshold: 0.45,
  },
  ASH_LORD: {
    name: 'Пепельный Владыка',
    behavior: 'BOSS',
    mechanic: 'SUMMONER',
    hp: 88,
    speed: 48,
    lightSlowFactor: 0.7,
    radius: 48,
    bodyColor: 0x1a0b06,
    strokeColor: 0x9a3412,
    lightStrokeColor: 0xfbbf24,
    eyeColor: 0xfde68a,
    scoreValue: 140,
    manaDrop: 150,
    contactDamage: 1,
    summonInterval: 5,
    summonCount: 2,
    summonType: 'ASH_PRIEST',
    enrageThreshold: 0.5,
  },
  GLASSBLOWER: {
    name: 'Стеклодув',
    behavior: 'BOSS',
    mechanic: 'SHOOTER',
    hp: 100,
    speed: 52,
    lightSlowFactor: 0.7,
    radius: 42,
    bodyColor: 0x08222b,
    strokeColor: 0x22d3ee,
    lightStrokeColor: 0xa5f3fc,
    eyeColor: 0x67e8f9,
    scoreValue: 160,
    manaDrop: 170,
    contactDamage: 1,
    shotCooldown: 2.4,
    shotCount: 6,
    shotSpread: 0.8,
    shotSpeed: 265,
    teleports: true,
    enrageThreshold: 0.5,
  },
  BLIND_READER: {
    name: 'Безглазый Чтец',
    behavior: 'BOSS',
    mechanic: 'SUMMONER',
    hp: 112,
    speed: 48,
    lightSlowFactor: 0.7,
    radius: 44,
    bodyColor: 0x1a1408,
    strokeColor: 0xb08a4a,
    lightStrokeColor: 0xfde68a,
    eyeColor: 0xfef3c7,
    scoreValue: 180,
    manaDrop: 185,
    contactDamage: 1,
    summonInterval: 5,
    summonCount: 2,
    summonType: 'SCRIBE',
    summonText: 'СТРАНИЦЫ ШЕПЧУТ',
    summonVolley: 4,
    shotSpeed: 220,
    enrageThreshold: 0.55,
  },
  HAMMERER: {
    name: 'Молотобоец',
    behavior: 'BOSS',
    mechanic: 'CHARGER',
    hp: 124,
    speed: 50,
    lightSlowFactor: 0.7,
    radius: 46,
    bodyColor: 0x1a0d08,
    strokeColor: 0xc2410c,
    lightStrokeColor: 0xfb923c,
    eyeColor: 0xfdba74,
    scoreValue: 200,
    manaDrop: 200,
    contactDamage: 1,
    chargeSpeed: 580,
    chargeDamage: 2,
    drainRadius: 80,
    drainDuration: 2.5,
    drainCooldown: 8,
    chargeCooldown: 5,
    slamCount: 8,
    slamSpeed: 210,
    enrageThreshold: 0.5,
  },
  FROST_BELL: {
    name: 'Стылый Колокол',
    behavior: 'BOSS',
    mechanic: 'SHOOTER',
    hp: 138,
    speed: 46,
    lightSlowFactor: 0.7,
    radius: 48,
    bodyColor: 0x081a28,
    strokeColor: 0x0ea5e9,
    lightStrokeColor: 0xbae6fd,
    eyeColor: 0xe0f2fe,
    scoreValue: 220,
    manaDrop: 215,
    contactDamage: 1,
    shotCooldown: 2.8,
    shotCount: 8,
    shotSpread: 1.4,
    shotSpeed: 225,
    ringShot: true,
    enrageThreshold: 0.45,
  },
  SHADE_WARDEN: {
    name: 'Тень стража',
    behavior: 'BOSS',
    mechanic: 'CHARGER',
    hp: 155,
    speed: 58,
    lightSlowFactor: 0.7,
    radius: 50,
    bodyColor: 0x140b1f,
    strokeColor: 0x8b5cf6,
    lightStrokeColor: 0xe9d5ff,
    eyeColor: 0xf5d0fe,
    scoreValue: 260,
    manaDrop: 230,
    contactDamage: 1,
    chargeSpeed: 600,
    chargeDamage: 3,
    drainRadius: 110,
    drainDuration: 3.5,
    drainCooldown: 7,
    chargeCooldown: 4.5,
    blinkBeforeCharge: true,
    enrageThreshold: 0.5,
  },
};
