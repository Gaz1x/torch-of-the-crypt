// ============================================================================
// КОНФИГУРАЦИЯ ИГРЫ (Все константы для легкого масштабирования и баланса)
// ============================================================================

export type EnemyTypeKey =
  | 'SWARMER'
  | 'STALKER'
  | 'BRUTE'
  | 'SPITTER'
  | 'BOMBER'
  | 'HOUND'
  | 'WATCHER'
  | 'DROWNED'
  | 'ASH_PRIEST'
  | 'SHARD'
  | 'SCRIBE'
  | 'SLAG'
  | 'FROST_REAPER'
  | 'LIGHT_EATER'
  | 'ELITE_STALKER'
  | 'ELITE_BRUTE'
  | 'ELITE_BOMBER';

/** Как враг ведёт себя в бою. Логика поведения живёт в GameScene. */
export type EnemyBehavior = 'CHASER' | 'RANGED' | 'EXPLODER' | 'BOSS';

export interface EnemyConfig {
  name: string;
  behavior: EnemyBehavior;
  hp: number;
  speed: number;
  lightSlowFactor: number;
  radius: number;
  bodyColor: number;
  strokeColor: number;
  lightStrokeColor: number;
  eyeColor: number;
  scoreValue: number;
  manaDrop: number;
  /** Усиленная версия обычного врага: яркая обводка и ореол. */
  elite?: boolean;
  /** Дальность стрельбы (только для RANGED). */
  attackRange?: number;
  /** Пауза между выстрелами в секундах (только для RANGED). */
  attackCooldown?: number;
  /** Скорость снаряда врага (только для RANGED). */
  projectileSpeed?: number;
  /** Радиус взрыва (только для EXPLODER). */
  explosionRadius?: number;
  /** Длительность фитиля перед взрывом (только для EXPLODER). */
  explosionWindup?: number;
  /** Залп веером (только для RANGED): сколько снарядов. */
  volleyCount?: number;
  /** Полный угол веера залпа в радианах (только для RANGED). */
  volleySpread?: number;
  /** Телепорт к игроку раз в N секунд (только для CHASER). */
  blinkInterval?: number;
  /** На сколько пикселей прыгает телепорт. */
  blinkDistance?: number;
  /** Оставляет замедляющую лужу при смерти. */
  deathPool?: boolean;
  /** Попадание снаряда замедляет игрока. */
  slowOnHit?: boolean;
  /** Взрыв сужает свет на N секунд. */
  lightDrainDuration?: number;
}

export const GAME_CONFIG = {
  WORLD: {
    WIDTH: 1280,
    HEIGHT: 720,
    PADDING: 40,
  },
  /**
   * Логическое поле остаётся 1280×720, но холст рисуется крупнее и камера
   * увеличивается во столько же раз. Так текст и линии остаются резкими
   * на мониторах с высоким разрешением.
   */
  RENDER: {
    SCALE: 1.5,
    /** Разрешение текстовых текстур относительно логического размера. */
    TEXT_RESOLUTION: 2,
  },
  RUN: {
    /** Секунды покоя после спуска: тени не двигаются и не атакуют. */
    START_GRACE: 1.5,
  },
  /** Рост силы врагов на поздних локациях. Глубина добавляет свой множитель. */
  SCALING: {
    /** +12% здоровья обычным врагам за каждую локацию после первой. */
    ENEMY_HP_PER_LOCATION: 0.12,
    /** +5% здоровья боссам за каждую локацию после первой. */
    BOSS_HP_PER_LOCATION: 0.05,
  },
  PLAYER: {
    SPEED: 230,
    MAX_HP: 4,
    RADIUS: 16,
    START_X: 640,
    START_Y: 360,
    /** Сколько секунд игрок не получает урон после попадания. */
    INVULN_DURATION: 1,
  },
  /**
   * Рывок: Shift на клавиатуре или кнопка на телефоне. Короткий импульс в
   * сторону ввода (без ввода — к прицелу) с краткой неуязвимостью.
   */
  DASH: {
    /** Дистанция рывка в пикселях. */
    DISTANCE: 130,
    /** Длительность импульса в секундах. */
    DURATION: 0.16,
    /** Перезарядка рывка в секундах. */
    COOLDOWN: 1.5,
    /** Сколько секунд во время рывка игрок не получает урон. */
    INVULN_DURATION: 0.15,
  },
  LIGHT: {
    // Радиус света зависит от фазы — см. core/phases.ts
    DARKNESS_ALPHA: 0.95,
    DARKNESS_COLOR: 0x03060c,
    AMBIENT_COLOR: 0xff8800,
    AMBIENT_ALPHA: 0.14,
  },
  COMBAT: {
    FIRE_COOLDOWN: 0.42,
    PROJECTILE_SPEED: 600,
    PROJECTILE_LIFE: 1.4,
    PROJECTILE_RADIUS: 6,
    PROJECTILE_DAMAGE: 1,
    START_MANA: 60,
    MAX_MANA: 100,
    SHOT_MANA_COST: 15,
    PASSIVE_MANA_REGEN: 6,
    /** Пауза между касаниями одного врага, чтобы он не бил каждый кадр. */
    MELEE_CONTACT_COOLDOWN: 1.2,
  },
  /**
   * Помощь прицела на телефоне: снаряд мягко доворачивается к ближайшей тени
   * внутри узкого конуса. Работает только при активном правом стике.
   */
  AIM_ASSIST: {
    /** Дальше этого расстояния цель не рассматривается. */
    RANGE: 480,
    /** Половина угла конуса доводки в радианах (около 18°). */
    ANGLE: 0.32,
    /** Доля угла до цели для слабой и сильной помощи. */
    WEAK_STRENGTH: 0.45,
    STRONG_STRENGTH: 0.7,
  },
  /**
   * Мягкое расталкивание врагов. Физика не используется: раз в INTERVAL секунд
   * пары с пересекающимися радиусами разводятся на часть перекрытия.
   * Стоимость — O(n²) по числу врагов, но при 30–40 тенях это сотни проверок
   * по квадрату расстояния, без создания объектов.
   */
  ENEMY_SEPARATION: {
    /** Как часто пересчитывать расталкивание, секунды. */
    INTERVAL: 1 / 30,
    /** Доля суммы радиусов, после которой враги начинают расходиться. */
    OVERLAP: 0.9,
    /** Какая часть перекрытия убирается за один тик. */
    PUSH: 0.5,
    /** Насколько глубоко враг может зайти в игрока (доля суммы радиусов). */
    PLAYER_OVERLAP: 0.8,
  },
  /**
   * «Вспышка факела» — активная способность на Q. Шкала копится убийствами,
   * поэтому у способности нет отдельного кулдауна: потратил заряд — копи заново.
   */
  TORCH_FLASH: {
    MAX_CHARGE: 100,
    CHARGE_PER_KILL: 8,
    CHARGE_PER_ELITE: 12,
    CHARGE_PER_BOSS: 25,
    /** Сколько секунд держится расширенный свет. */
    DURATION: 0.8,
    /** Во сколько раз растёт радиус света. */
    LIGHT_MULTIPLIER: 1.8,
    /** Кого отталкивает вспышка. */
    RADIUS: 260,
    /** Толчок обычного врага и босса. */
    KNOCKBACK: 110,
    BOSS_KNOCKBACK: 40,
    /** Оглушение обычного врага и босса. */
    STUN: 1,
    BOSS_STUN: 0.35,
  },
  MANA_ORB: {
    MAGNET_RADIUS: 150,
    PICKUP_RADIUS: 26,
    MAGNET_SPEED: 360,
    LIFETIME: 12,
  },
  HAZARDS: {
    /** Множитель скорости игрока, пока он замедлен. */
    SLOW_FACTOR: 0.6,
    /** Сколько секунд держится замедление от попадания стылого жнеца. */
    SLOW_DURATION: 1.5,
    /** Лужа шлаковика: радиус и время жизни. */
    SLAG_POOL_RADIUS: 70,
    SLAG_POOL_LIFETIME: 4,
    /** Доля обычного радиуса света при взрыве светоеда. */
    LIGHT_DRAIN_FACTOR: 0.55,
  },
  ENEMIES: {
    SWARMER: {
      name: 'Роевик',
      behavior: 'CHASER',
      hp: 1,
      speed: 190,
      lightSlowFactor: 0.48,
      radius: 10,
      bodyColor: 0x1a103c,
      strokeColor: 0x9333ea,
      lightStrokeColor: 0x38bdf8,
      eyeColor: 0xf43f5e,
      scoreValue: 1,
      manaDrop: 15,
    },
    STALKER: {
      name: 'Сталкер',
      behavior: 'CHASER',
      hp: 1,
      speed: 140,
      lightSlowFactor: 0.4,
      radius: 15,
      bodyColor: 0x090d16,
      strokeColor: 0x4c1d95,
      lightStrokeColor: 0x60a5fa,
      eyeColor: 0xef4444,
      scoreValue: 2,
      manaDrop: 22,
    },
    BRUTE: {
      name: 'Теневой Брут',
      behavior: 'CHASER',
      hp: 3,
      speed: 85,
      lightSlowFactor: 0.55,
      radius: 23,
      bodyColor: 0x0f172a,
      strokeColor: 0xb91c1c,
      lightStrokeColor: 0xfbbf24,
      eyeColor: 0xf97316,
      scoreValue: 5,
      manaDrop: 40,
    },
    SPITTER: {
      name: 'Плевун',
      behavior: 'RANGED',
      hp: 2,
      speed: 100,
      lightSlowFactor: 0.5,
      radius: 14,
      bodyColor: 0x1e1b4b,
      strokeColor: 0x7c3aed,
      lightStrokeColor: 0x60a5fa,
      eyeColor: 0xc084fc,
      scoreValue: 3,
      manaDrop: 18,
      attackRange: 330,
      attackCooldown: 2.2,
      projectileSpeed: 240,
    },
    BOMBER: {
      name: 'Мученик',
      behavior: 'EXPLODER',
      hp: 2,
      speed: 130,
      lightSlowFactor: 0.55,
      radius: 16,
      bodyColor: 0x3f1d1d,
      strokeColor: 0xdc2626,
      lightStrokeColor: 0xfbbf24,
      eyeColor: 0xf97316,
      scoreValue: 2,
      manaDrop: 20,
      explosionRadius: 120,
      explosionWindup: 0.85,
    },

    // --- Новые типы второй и третьей локаций ---
    HOUND: {
      name: 'Пепельная гончая',
      behavior: 'CHASER',
      hp: 1,
      speed: 235,
      lightSlowFactor: 0.5,
      radius: 11,
      bodyColor: 0x1f0a12,
      strokeColor: 0xf43f5e,
      lightStrokeColor: 0xfda4af,
      eyeColor: 0xfde68a,
      scoreValue: 2,
      manaDrop: 16,
    },
    WATCHER: {
      name: 'Молчаливый страж',
      behavior: 'RANGED',
      hp: 2,
      speed: 95,
      lightSlowFactor: 0.5,
      radius: 15,
      bodyColor: 0x0b1a1a,
      strokeColor: 0x0d9488,
      lightStrokeColor: 0x5eead4,
      eyeColor: 0x99f6e4,
      scoreValue: 4,
      manaDrop: 24,
      attackRange: 380,
      attackCooldown: 2.6,
      projectileSpeed: 280,
    },

    // --- Новые типы четвёртой и пятой локаций ---
    DROWNED: {
      name: 'Утопленник',
      behavior: 'CHASER',
      hp: 4,
      speed: 105,
      lightSlowFactor: 0.45,
      radius: 19,
      bodyColor: 0x08202a,
      strokeColor: 0x0e7490,
      lightStrokeColor: 0x67e8f9,
      eyeColor: 0xa5f3fc,
      scoreValue: 7,
      manaDrop: 32,
    },
    ASH_PRIEST: {
      name: 'Пепельный жрец',
      behavior: 'RANGED',
      hp: 3,
      speed: 105,
      lightSlowFactor: 0.5,
      radius: 16,
      bodyColor: 0x1c1008,
      strokeColor: 0xb45309,
      lightStrokeColor: 0xfcd34d,
      eyeColor: 0xfde68a,
      scoreValue: 7,
      manaDrop: 30,
      attackRange: 360,
      attackCooldown: 2,
      projectileSpeed: 300,
    },

    // --- Новые типы шестой–десятой локаций ---
    SHARD: {
      name: 'Осколочник',
      behavior: 'RANGED',
      hp: 4,
      speed: 115,
      lightSlowFactor: 0.5,
      radius: 15,
      bodyColor: 0x0e2a33,
      strokeColor: 0x67e8f9,
      lightStrokeColor: 0xa5f3fc,
      eyeColor: 0xe0f2fe,
      scoreValue: 9,
      manaDrop: 34,
      attackRange: 400,
      attackCooldown: 2.1,
      projectileSpeed: 340,
      volleyCount: 3,
      volleySpread: 0.28,
    },
    SCRIBE: {
      name: 'Переписчик',
      behavior: 'CHASER',
      hp: 2,
      speed: 210,
      lightSlowFactor: 0.5,
      radius: 12,
      bodyColor: 0x1f1a10,
      strokeColor: 0xd6b45a,
      lightStrokeColor: 0xfde68a,
      eyeColor: 0xfef3c7,
      scoreValue: 6,
      manaDrop: 24,
      blinkInterval: 3.5,
      blinkDistance: 140,
    },
    SLAG: {
      name: 'Шлаковик',
      behavior: 'CHASER',
      hp: 7,
      speed: 80,
      lightSlowFactor: 0.55,
      radius: 24,
      bodyColor: 0x1a0f0a,
      strokeColor: 0x9a3412,
      lightStrokeColor: 0xfb923c,
      eyeColor: 0xfdba74,
      scoreValue: 12,
      manaDrop: 55,
      deathPool: true,
    },
    FROST_REAPER: {
      name: 'Стылый жнец',
      behavior: 'RANGED',
      hp: 5,
      speed: 100,
      lightSlowFactor: 0.45,
      radius: 18,
      bodyColor: 0x0b1e2d,
      strokeColor: 0x38bdf8,
      lightStrokeColor: 0xbae6fd,
      eyeColor: 0xe0f2fe,
      scoreValue: 11,
      manaDrop: 40,
      attackRange: 420,
      attackCooldown: 2.4,
      projectileSpeed: 300,
      slowOnHit: true,
    },
    LIGHT_EATER: {
      name: 'Светоед',
      behavior: 'EXPLODER',
      hp: 6,
      speed: 135,
      lightSlowFactor: 0.4,
      radius: 20,
      bodyColor: 0x120a20,
      strokeColor: 0x7c3aed,
      lightStrokeColor: 0xe9d5ff,
      eyeColor: 0xf5d0fe,
      scoreValue: 14,
      manaDrop: 60,
      explosionRadius: 170,
      explosionWindup: 0.75,
      lightDrainDuration: 3,
    },

    // --- Элитные версии: тот же силуэт, другие статы и палитра ---
    ELITE_STALKER: {
      name: 'Элитный сталкер',
      behavior: 'CHASER',
      hp: 3,
      speed: 170,
      lightSlowFactor: 0.42,
      radius: 17,
      bodyColor: 0x1a103c,
      strokeColor: 0xf59e0b,
      lightStrokeColor: 0xfbbf24,
      eyeColor: 0xfef08a,
      scoreValue: 5,
      manaDrop: 30,
      elite: true,
    },
    ELITE_BRUTE: {
      name: 'Костяной брут',
      behavior: 'CHASER',
      hp: 6,
      speed: 95,
      lightSlowFactor: 0.55,
      radius: 26,
      bodyColor: 0x1c0f0f,
      strokeColor: 0xf97316,
      lightStrokeColor: 0xfbbf24,
      eyeColor: 0xfde68a,
      scoreValue: 10,
      manaDrop: 60,
      elite: true,
    },
    ELITE_BOMBER: {
      name: 'Гнилой мученик',
      behavior: 'EXPLODER',
      hp: 4,
      speed: 150,
      lightSlowFactor: 0.55,
      radius: 18,
      bodyColor: 0x33130a,
      strokeColor: 0xfb923c,
      lightStrokeColor: 0xfde68a,
      eyeColor: 0xfef3c7,
      scoreValue: 6,
      manaDrop: 35,
      explosionRadius: 150,
      explosionWindup: 0.7,
      elite: true,
    },
  } as Record<EnemyTypeKey, EnemyConfig>,
} as const;
