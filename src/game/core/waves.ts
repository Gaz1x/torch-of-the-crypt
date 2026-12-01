import type { EnemyTypeKey } from './gameConfig';
import type { BossTypeKey } from './bosses';

// ============================================================================
// ВОЛНЫ И УРОВНИ
// Уровень — отдельный спуск: три этажа по три волны и босс в конце.
// Новая локация открывается победой над боссом предыдущей.
// ============================================================================

export interface WaveEscort {
  type: EnemyTypeKey;
  count: number;
}

/** Свита, которая продолжает появляться, пока босс жив. */
export interface BossAddsConfig {
  /** Пауза перед первым появлением свиты. */
  startDelay: number;
  /** Пауза между появлениями. */
  spawnInterval: number;
  /** Сколько мобов может быть на поле одновременно. */
  maxAlive: number;
  /** Веса типов свиты. */
  weights: Partial<Record<EnemyTypeKey, number>>;
}

export interface WaveConfig {
  name: string;
  /** Сколько обычных врагов появится за волну (включая guaranteed). */
  spawnCount: number;
  /** Пауза между появлениями в секундах. */
  spawnInterval: number;
  /** Сколько врагов может быть на поле одновременно. */
  maxAlive: number;
  /** Эти враги появятся первыми, чтобы новинка не потерялась в толпе. */
  guaranteed?: EnemyTypeKey[];
  /** Веса случайных врагов после guaranteed. */
  weights?: Partial<Record<EnemyTypeKey, number>>;
  /** Если задан — волна боссовая. */
  boss?: BossTypeKey;
  /** Кто появляется вместе с боссом. */
  escorts?: WaveEscort[];
  /** Живая свита босса: источник маны и постоянное давление. */
  adds?: BossAddsConfig;
}

export interface FloorConfig {
  name: string;
  /** Индекс последней волны этажа: после неё игрок выбирает дар. */
  lastWave: number;
}

export interface LevelConfig {
  name: string;
  floors: FloorConfig[];
  waves: WaveConfig[];
}

/** Этаж, к которому относится волна. Для босса — последний этаж. */
export function getFloorIndex(level: LevelConfig, waveIndex: number): number {
  const index = level.floors.findIndex((floor) => waveIndex <= floor.lastWave);
  return index === -1 ? level.floors.length - 1 : index;
}

/** true, если волна закрывает этаж и пора предлагать дар. */
export function isFloorEnd(level: LevelConfig, waveIndex: number): boolean {
  return level.floors.some((floor) => floor.lastWave === waveIndex);
}

// ============================================================================
// ЛОКАЦИИ
// ============================================================================

export const LEVELS: LevelConfig[] = [
  // ---------------------------------------------------------- ЛОКАЦИЯ I
  {
    name: 'Сухие галереи',
    floors: [
      { name: 'Сухие галереи', lastWave: 2 },
      { name: 'Затопленные склепы', lastWave: 5 },
      { name: 'Пепельный трон', lastWave: 8 },
    ],
    waves: [
      // --- Этаж I: разминка на роевиках и сталкерах ---
      {
        name: 'Пробуждение',
        spawnCount: 10,
        spawnInterval: 1.4,
        maxAlive: 6,
        weights: { SWARMER: 100 },
      },
      {
        name: 'Тени сгущаются',
        spawnCount: 12,
        spawnInterval: 1.25,
        maxAlive: 7,
        weights: { SWARMER: 60, STALKER: 40 },
      },
      {
        name: 'Шёпот бездны',
        spawnCount: 14,
        spawnInterval: 1.1,
        maxAlive: 8,
        guaranteed: ['SPITTER'],
        weights: { SWARMER: 45, STALKER: 35, SPITTER: 20 },
      },

      // --- Этаж II: бруты, мученики и плевки ---
      {
        name: 'Ржавые кандалы',
        spawnCount: 12,
        spawnInterval: 1.1,
        maxAlive: 8,
        guaranteed: ['BRUTE'],
        weights: { SWARMER: 30, STALKER: 40, BRUTE: 30 },
      },
      {
        name: 'Пламя угасает',
        spawnCount: 14,
        spawnInterval: 1,
        maxAlive: 9,
        guaranteed: ['BOMBER', 'BOMBER'],
        weights: { SWARMER: 25, STALKER: 25, SPITTER: 25, BOMBER: 25 },
      },
      {
        name: 'Хор плевков',
        spawnCount: 14,
        spawnInterval: 0.95,
        maxAlive: 9,
        guaranteed: ['SPITTER', 'SPITTER'],
        weights: { SWARMER: 30, STALKER: 30, SPITTER: 40 },
      },

      // --- Этаж III: элита и плотное давление ---
      {
        name: 'Костяной марш',
        spawnCount: 14,
        spawnInterval: 0.9,
        maxAlive: 10,
        guaranteed: ['BRUTE', 'BRUTE'],
        weights: { STALKER: 30, BRUTE: 30, BOMBER: 25, SPITTER: 15 },
      },
      {
        name: 'Обвал',
        spawnCount: 16,
        spawnInterval: 0.85,
        maxAlive: 10,
        guaranteed: ['BOMBER', 'BOMBER', 'BOMBER'],
        weights: { SWARMER: 30, STALKER: 20, SPITTER: 15, BOMBER: 35 },
      },
      {
        name: 'Последняя стража',
        spawnCount: 16,
        spawnInterval: 0.8,
        maxAlive: 11,
        guaranteed: ['SPITTER', 'BRUTE', 'STALKER'],
        weights: { SWARMER: 25, STALKER: 25, SPITTER: 20, BRUTE: 15, BOMBER: 15 },
      },

      // --- Финал ---
      {
        name: 'Пожиратель Пламени',
        spawnCount: 0,
        spawnInterval: 1,
        maxAlive: 0,
        boss: 'FLAME_EATER',
        escorts: [{ type: 'STALKER', count: 2 }],
        adds: {
          startDelay: 2,
          spawnInterval: 3.5,
          maxAlive: 4,
          weights: { SWARMER: 55, STALKER: 35, SPITTER: 10 },
        },
      },
    ],
  },

  // --------------------------------------------------------- ЛОКАЦИЯ II
  {
    name: 'Костяные катакомбы',
    floors: [
      { name: 'Костяной лабиринт', lastWave: 2 },
      { name: 'Тихие ниши', lastWave: 5 },
      { name: 'Бледный хор', lastWave: 8 },
    ],
    waves: [
      {
        name: 'Первый скрип',
        spawnCount: 11,
        spawnInterval: 1.3,
        maxAlive: 7,
        guaranteed: ['HOUND'],
        weights: { HOUND: 55, SWARMER: 45 },
      },
      {
        name: 'Кости под ногами',
        spawnCount: 13,
        spawnInterval: 1.15,
        maxAlive: 8,
        guaranteed: ['ELITE_STALKER'],
        weights: { HOUND: 40, STALKER: 35, ELITE_STALKER: 25 },
      },
      {
        name: 'Сторожа во тьме',
        spawnCount: 14,
        spawnInterval: 1.05,
        maxAlive: 8,
        guaranteed: ['WATCHER'],
        weights: { HOUND: 30, WATCHER: 40, STALKER: 30 },
      },
      {
        name: 'Хруст',
        spawnCount: 14,
        spawnInterval: 1,
        maxAlive: 9,
        guaranteed: ['ELITE_BRUTE'],
        weights: { HOUND: 35, BRUTE: 25, WATCHER: 20, ELITE_BRUTE: 20 },
      },
      {
        name: 'Тихие ниши',
        spawnCount: 15,
        spawnInterval: 0.95,
        maxAlive: 9,
        guaranteed: ['WATCHER', 'WATCHER'],
        weights: { HOUND: 30, WATCHER: 35, SPITTER: 20, ELITE_STALKER: 15 },
      },
      {
        name: 'Костяной хор',
        spawnCount: 15,
        spawnInterval: 0.9,
        maxAlive: 10,
        guaranteed: ['ELITE_BOMBER'],
        weights: { HOUND: 30, STALKER: 25, ELITE_BOMBER: 25, WATCHER: 20 },
      },
      {
        name: 'Бледный свет',
        spawnCount: 16,
        spawnInterval: 0.85,
        maxAlive: 10,
        guaranteed: ['ELITE_STALKER', 'ELITE_STALKER'],
        weights: { HOUND: 30, ELITE_STALKER: 25, WATCHER: 25, BRUTE: 20 },
      },
      {
        name: 'Обвал костей',
        spawnCount: 17,
        spawnInterval: 0.8,
        maxAlive: 11,
        guaranteed: ['ELITE_BRUTE'],
        weights: { HOUND: 30, ELITE_BOMBER: 25, ELITE_BRUTE: 20, STALKER: 25 },
      },
      {
        name: 'Последняя стража',
        spawnCount: 17,
        spawnInterval: 0.75,
        maxAlive: 11,
        guaranteed: ['WATCHER', 'ELITE_BRUTE', 'ELITE_BOMBER'],
        weights: {
          HOUND: 25,
          WATCHER: 20,
          ELITE_STALKER: 20,
          ELITE_BRUTE: 20,
          ELITE_BOMBER: 15,
        },
      },
      {
        name: 'Бледный Часовой',
        spawnCount: 0,
        spawnInterval: 1,
        maxAlive: 0,
        boss: 'PALE_WARDEN',
        escorts: [{ type: 'WATCHER', count: 2 }],
        adds: {
          startDelay: 2,
          spawnInterval: 3.2,
          maxAlive: 4,
          weights: { HOUND: 60, WATCHER: 40 },
        },
      },
    ],
  },

  // -------------------------------------------------------- ЛОКАЦИЯ III
  {
    name: 'Мёртвый улей',
    floors: [
      { name: 'Соты гнили', lastWave: 2 },
      { name: 'Гнездо', lastWave: 5 },
      { name: 'Чрево роя', lastWave: 8 },
    ],
    waves: [
      {
        name: 'Соты гнили',
        spawnCount: 13,
        spawnInterval: 1.25,
        maxAlive: 8,
        guaranteed: ['HOUND'],
        weights: { HOUND: 45, WATCHER: 30, SPITTER: 25 },
      },
      {
        name: 'Липкие стены',
        spawnCount: 14,
        spawnInterval: 1.1,
        maxAlive: 9,
        guaranteed: ['ELITE_BOMBER', 'ELITE_BOMBER'],
        weights: { HOUND: 35, ELITE_BOMBER: 25, SPITTER: 25, WATCHER: 15 },
      },
      {
        name: 'Рой просыпается',
        spawnCount: 15,
        spawnInterval: 1.05,
        maxAlive: 9,
        guaranteed: ['ELITE_STALKER'],
        weights: { HOUND: 40, ELITE_STALKER: 25, WATCHER: 20, SWARMER: 15 },
      },
      {
        name: 'Кислотный дождь',
        spawnCount: 16,
        spawnInterval: 1,
        maxAlive: 10,
        guaranteed: ['WATCHER', 'WATCHER'],
        weights: { HOUND: 30, WATCHER: 30, SPITTER: 20, ELITE_BOMBER: 20 },
      },
      {
        name: 'Тяжёлая плоть',
        spawnCount: 16,
        spawnInterval: 0.95,
        maxAlive: 10,
        guaranteed: ['ELITE_BRUTE', 'ELITE_BRUTE'],
        weights: { HOUND: 30, ELITE_BRUTE: 30, WATCHER: 20, ELITE_STALKER: 20 },
      },
      {
        name: 'Хитиновый хор',
        spawnCount: 17,
        spawnInterval: 0.9,
        maxAlive: 10,
        guaranteed: ['ELITE_BOMBER', 'ELITE_STALKER'],
        weights: { HOUND: 35, ELITE_BOMBER: 20, ELITE_STALKER: 20, SPITTER: 25 },
      },
      {
        name: 'Гнездо',
        spawnCount: 18,
        spawnInterval: 0.85,
        maxAlive: 11,
        guaranteed: ['ELITE_BRUTE'],
        weights: { HOUND: 35, WATCHER: 25, ELITE_STALKER: 20, ELITE_BRUTE: 20 },
      },
      {
        name: 'Стены дышат',
        spawnCount: 18,
        spawnInterval: 0.8,
        maxAlive: 11,
        guaranteed: ['ELITE_BOMBER', 'ELITE_BOMBER', 'ELITE_BRUTE'],
        weights: { HOUND: 35, ELITE_BOMBER: 25, ELITE_BRUTE: 20, WATCHER: 20 },
      },
      {
        name: 'Чрево роя',
        spawnCount: 19,
        spawnInterval: 0.75,
        maxAlive: 12,
        guaranteed: ['ELITE_STALKER', 'ELITE_BRUTE', 'WATCHER'],
        weights: {
          HOUND: 30,
          ELITE_STALKER: 20,
          ELITE_BRUTE: 20,
          ELITE_BOMBER: 15,
          WATCHER: 15,
        },
      },
      {
        name: 'Мать Роя',
        spawnCount: 0,
        spawnInterval: 1,
        maxAlive: 0,
        boss: 'ROT_MOTHER',
        escorts: [{ type: 'HOUND', count: 2 }],
        adds: {
          startDelay: 1.5,
          spawnInterval: 2.4,
          maxAlive: 5,
          weights: { HOUND: 55, SWARMER: 25, SPITTER: 20 },
        },
      },
    ],
  },

  // --------------------------------------------------------- ЛОКАЦИЯ IV
  {
    name: 'Затонувшая цитадель',
    floors: [
      { name: 'Затонувшие залы', lastWave: 2 },
      { name: 'Затопленный алтарь', lastWave: 5 },
      { name: 'Трон под водой', lastWave: 8 },
    ],
    waves: [
      {
        name: 'Холодная вода',
        spawnCount: 15,
        spawnInterval: 1.2,
        maxAlive: 9,
        guaranteed: ['DROWNED'],
        weights: { HOUND: 45, WATCHER: 35, DROWNED: 20 },
      },
      {
        name: 'Пузыри',
        spawnCount: 16,
        spawnInterval: 1.1,
        maxAlive: 9,
        guaranteed: ['DROWNED', 'DROWNED'],
        weights: { HOUND: 35, WATCHER: 25, DROWNED: 40 },
      },
      {
        name: 'Течение',
        spawnCount: 17,
        spawnInterval: 1,
        maxAlive: 10,
        guaranteed: ['ELITE_STALKER'],
        weights: { HOUND: 30, WATCHER: 25, SPITTER: 20, DROWNED: 25 },
      },
      {
        name: 'Затонувший хор',
        spawnCount: 17,
        spawnInterval: 0.95,
        maxAlive: 10,
        guaranteed: ['DROWNED', 'WATCHER'],
        weights: { HOUND: 25, WATCHER: 30, DROWNED: 30, ELITE_STALKER: 15 },
      },
      {
        name: 'Тихий прилив',
        spawnCount: 18,
        spawnInterval: 0.9,
        maxAlive: 11,
        guaranteed: ['ELITE_BOMBER'],
        weights: { HOUND: 25, DROWNED: 30, WATCHER: 20, ELITE_BOMBER: 25 },
      },
      {
        name: 'Глубина',
        spawnCount: 18,
        spawnInterval: 0.85,
        maxAlive: 11,
        guaranteed: ['ELITE_BRUTE', 'DROWNED'],
        weights: { DROWNED: 30, ELITE_STALKER: 20, WATCHER: 20, ELITE_BRUTE: 30 },
      },
      {
        name: 'Водяные стены',
        spawnCount: 19,
        spawnInterval: 0.8,
        maxAlive: 12,
        guaranteed: ['DROWNED', 'DROWNED', 'WATCHER'],
        weights: { DROWNED: 35, WATCHER: 25, ELITE_BOMBER: 20, ELITE_STALKER: 20 },
      },
      {
        name: 'Последний вдох',
        spawnCount: 20,
        spawnInterval: 0.75,
        maxAlive: 12,
        guaranteed: ['ELITE_BRUTE', 'ELITE_STALKER', 'ELITE_BOMBER'],
        weights: {
          DROWNED: 30,
          WATCHER: 20,
          ELITE_STALKER: 20,
          ELITE_BRUTE: 15,
          ELITE_BOMBER: 15,
        },
      },
      {
        name: 'Король-утопленник',
        spawnCount: 0,
        spawnInterval: 1,
        maxAlive: 0,
        boss: 'DROWNED_KING',
        escorts: [{ type: 'DROWNED', count: 2 }],
        adds: {
          startDelay: 2,
          spawnInterval: 3,
          maxAlive: 5,
          weights: { DROWNED: 45, WATCHER: 35, HOUND: 20 },
        },
      },
    ],
  },

  // ---------------------------------------------------------- ЛОКАЦИЯ V
  {
    name: 'Пепельный престол',
    floors: [
      { name: 'Пепельные ступени', lastWave: 2 },
      { name: 'Костёр жертв', lastWave: 5 },
      { name: 'Престол пепла', lastWave: 8 },
    ],
    waves: [
      {
        name: 'Тёплый пепел',
        spawnCount: 16,
        spawnInterval: 1.15,
        maxAlive: 10,
        guaranteed: ['ASH_PRIEST'],
        weights: { HOUND: 40, ASH_PRIEST: 30, ELITE_STALKER: 30 },
      },
      {
        name: 'Искры',
        spawnCount: 17,
        spawnInterval: 1.05,
        maxAlive: 10,
        guaranteed: ['ELITE_BOMBER', 'ASH_PRIEST'],
        weights: { HOUND: 30, ASH_PRIEST: 30, ELITE_BOMBER: 25, ELITE_STALKER: 15 },
      },
      {
        name: 'Жар',
        spawnCount: 18,
        spawnInterval: 1,
        maxAlive: 11,
        guaranteed: ['ELITE_BRUTE'],
        weights: { ASH_PRIEST: 30, ELITE_STALKER: 25, ELITE_BRUTE: 25, HOUND: 20 },
      },
      {
        name: 'Пепельный хор',
        spawnCount: 18,
        spawnInterval: 0.95,
        maxAlive: 11,
        guaranteed: ['ASH_PRIEST', 'ASH_PRIEST'],
        weights: { ASH_PRIEST: 40, ELITE_BOMBER: 20, WATCHER: 20, HOUND: 20 },
      },
      {
        name: 'Плавильня',
        spawnCount: 19,
        spawnInterval: 0.9,
        maxAlive: 12,
        guaranteed: ['ELITE_BRUTE', 'ELITE_BOMBER'],
        weights: { ELITE_BRUTE: 30, ASH_PRIEST: 25, ELITE_BOMBER: 25, ELITE_STALKER: 20 },
      },
      {
        name: 'Огненный дождь',
        spawnCount: 19,
        spawnInterval: 0.85,
        maxAlive: 12,
        guaranteed: ['ELITE_BOMBER', 'ELITE_BOMBER'],
        weights: { ASH_PRIEST: 30, ELITE_BOMBER: 30, ELITE_STALKER: 20, ELITE_BRUTE: 20 },
      },
      {
        name: 'Стены жара',
        spawnCount: 20,
        spawnInterval: 0.8,
        maxAlive: 13,
        guaranteed: ['ELITE_BRUTE', 'ASH_PRIEST'],
        weights: { ELITE_BRUTE: 30, ASH_PRIEST: 30, ELITE_STALKER: 20, ELITE_BOMBER: 20 },
      },
      {
        name: 'Последний уголь',
        spawnCount: 21,
        spawnInterval: 0.75,
        maxAlive: 13,
        guaranteed: ['ELITE_STALKER', 'ELITE_BRUTE', 'ELITE_BOMBER'],
        weights: {
          ASH_PRIEST: 30,
          ELITE_STALKER: 20,
          ELITE_BRUTE: 20,
          ELITE_BOMBER: 20,
          HOUND: 10,
        },
      },
      {
        name: 'Пепельный Владыка',
        spawnCount: 0,
        spawnInterval: 1,
        maxAlive: 0,
        boss: 'ASH_LORD',
        escorts: [{ type: 'ASH_PRIEST', count: 2 }],
        adds: {
          startDelay: 1.5,
          spawnInterval: 2.8,
          maxAlive: 5,
          weights: { ASH_PRIEST: 45, HOUND: 30, ELITE_STALKER: 25 },
        },
      },
    ],
  },
  // --------------------------------------------------------- ЛОКАЦИЯ VI
  {
    name: 'Стеклянные шахты',
    floors: [
      { name: 'Осколочные штреки', lastWave: 2 },
      { name: 'Зеркальный забой', lastWave: 5 },
      { name: 'Стеклянное сердце', lastWave: 8 },
    ],
    waves: [
      {
        name: 'Первый звон',
        spawnCount: 17,
        spawnInterval: 1.15,
        maxAlive: 10,
        guaranteed: ['SHARD'],
        weights: { SHARD: 45, STALKER: 35, WATCHER: 20 },
      },
      {
        name: 'Осколки под ногами',
        spawnCount: 18,
        spawnInterval: 1.05,
        maxAlive: 10,
        guaranteed: ['ELITE_STALKER'],
        weights: { SHARD: 40, ELITE_STALKER: 25, STALKER: 35 },
      },
      {
        name: 'Зеркальные трещины',
        spawnCount: 18,
        spawnInterval: 1,
        maxAlive: 11,
        guaranteed: ['SHARD'],
        weights: { SHARD: 35, WATCHER: 30, SPITTER: 20, ELITE_STALKER: 15 },
      },
      {
        name: 'Стеклянный дождь',
        spawnCount: 19,
        spawnInterval: 0.95,
        maxAlive: 11,
        guaranteed: ['ELITE_BOMBER'],
        weights: { SHARD: 35, ELITE_BOMBER: 25, WATCHER: 20, SPITTER: 20 },
      },
      {
        name: 'Тихий звон',
        spawnCount: 19,
        spawnInterval: 0.9,
        maxAlive: 12,
        guaranteed: ['SHARD', 'SHARD'],
        weights: { SHARD: 40, ELITE_STALKER: 20, WATCHER: 20, SPITTER: 20 },
      },
      {
        name: 'Гранёный хор',
        spawnCount: 20,
        spawnInterval: 0.85,
        maxAlive: 12,
        guaranteed: ['ELITE_BRUTE'],
        weights: { SHARD: 30, ELITE_BRUTE: 25, ELITE_STALKER: 25, WATCHER: 20 },
      },
      {
        name: 'Стеклянное сердце',
        spawnCount: 21,
        spawnInterval: 0.8,
        maxAlive: 13,
        guaranteed: ['SHARD', 'ELITE_BOMBER'],
        weights: { SHARD: 30, ELITE_BOMBER: 25, ELITE_BRUTE: 25, SPITTER: 20 },
      },
      {
        name: 'Последняя грань',
        spawnCount: 22,
        spawnInterval: 0.75,
        maxAlive: 13,
        guaranteed: ['ELITE_STALKER', 'ELITE_BRUTE', 'ELITE_BOMBER'],
        weights: {
          SHARD: 25,
          ELITE_STALKER: 20,
          ELITE_BRUTE: 20,
          ELITE_BOMBER: 20,
          WATCHER: 15,
        },
      },
      {
        name: 'Стеклодув',
        spawnCount: 0,
        spawnInterval: 1,
        maxAlive: 0,
        boss: 'GLASSBLOWER',
        escorts: [{ type: 'SHARD', count: 2 }],
        adds: {
          startDelay: 2,
          spawnInterval: 3.2,
          maxAlive: 5,
          weights: { SHARD: 45, WATCHER: 30, ELITE_STALKER: 25 },
        },
      },
    ],
  },

  // -------------------------------------------------------- ЛОКАЦИЯ VII
  {
    name: 'Забытая библиотека',
    floors: [
      { name: 'Читальня', lastWave: 2 },
      { name: 'Архив', lastWave: 5 },
      { name: 'Запретный том', lastWave: 8 },
    ],
    waves: [
      {
        name: 'Пыль на полях',
        spawnCount: 18,
        spawnInterval: 1.1,
        maxAlive: 10,
        guaranteed: ['SCRIBE'],
        weights: { SCRIBE: 45, WATCHER: 30, STALKER: 25 },
      },
      {
        name: 'Тихий шёпот',
        spawnCount: 18,
        spawnInterval: 1.05,
        maxAlive: 11,
        guaranteed: ['ELITE_STALKER'],
        weights: { SCRIBE: 40, ELITE_STALKER: 25, WATCHER: 35 },
      },
      {
        name: 'Корешки',
        spawnCount: 19,
        spawnInterval: 1,
        maxAlive: 11,
        guaranteed: ['SPITTER'],
        weights: { SCRIBE: 35, SPITTER: 25, WATCHER: 25, ELITE_STALKER: 15 },
      },
      {
        name: 'Архивные тени',
        spawnCount: 20,
        spawnInterval: 0.95,
        maxAlive: 12,
        guaranteed: ['ELITE_BOMBER'],
        weights: { SCRIBE: 30, ELITE_BOMBER: 25, WATCHER: 25, SPITTER: 20 },
      },
      {
        name: 'Запретные строки',
        spawnCount: 20,
        spawnInterval: 0.9,
        maxAlive: 12,
        guaranteed: ['SCRIBE', 'SCRIBE'],
        weights: { SCRIBE: 40, SPITTER: 20, ELITE_STALKER: 20, WATCHER: 20 },
      },
      {
        name: 'Слепые чтецы',
        spawnCount: 21,
        spawnInterval: 0.85,
        maxAlive: 13,
        guaranteed: ['ELITE_BRUTE'],
        weights: { SCRIBE: 30, ELITE_BRUTE: 25, ELITE_STALKER: 25, WATCHER: 20 },
      },
      {
        name: 'Переплёт',
        spawnCount: 22,
        spawnInterval: 0.8,
        maxAlive: 13,
        guaranteed: ['SCRIBE', 'ELITE_BOMBER'],
        weights: { SCRIBE: 30, ELITE_BOMBER: 25, ELITE_BRUTE: 25, SPITTER: 20 },
      },
      {
        name: 'Последняя страница',
        spawnCount: 23,
        spawnInterval: 0.75,
        maxAlive: 14,
        guaranteed: ['ELITE_STALKER', 'ELITE_BRUTE', 'ELITE_BOMBER'],
        weights: {
          SCRIBE: 25,
          ELITE_STALKER: 20,
          ELITE_BRUTE: 20,
          ELITE_BOMBER: 20,
          WATCHER: 15,
        },
      },
      {
        name: 'Безглазый Чтец',
        spawnCount: 0,
        spawnInterval: 1,
        maxAlive: 0,
        boss: 'BLIND_READER',
        escorts: [{ type: 'SCRIBE', count: 2 }],
        adds: {
          startDelay: 2,
          spawnInterval: 2.8,
          maxAlive: 6,
          weights: { SCRIBE: 50, WATCHER: 30, ELITE_STALKER: 20 },
        },
      },
    ],
  },

  // ------------------------------------------------------- ЛОКАЦИЯ VIII
  {
    name: 'Кузни без огня',
    floors: [
      { name: 'Остывшие горны', lastWave: 2 },
      { name: 'Шлаковые ямы', lastWave: 5 },
      { name: 'Наковальня', lastWave: 8 },
    ],
    waves: [
      {
        name: 'Холодный горн',
        spawnCount: 18,
        spawnInterval: 1.1,
        maxAlive: 11,
        guaranteed: ['SLAG'],
        weights: { SLAG: 45, BRUTE: 30, STALKER: 25 },
      },
      {
        name: 'Шлак',
        spawnCount: 19,
        spawnInterval: 1.05,
        maxAlive: 11,
        guaranteed: ['ELITE_BRUTE'],
        weights: { SLAG: 40, ELITE_BRUTE: 25, BRUTE: 35 },
      },
      {
        name: 'Наковальня',
        spawnCount: 19,
        spawnInterval: 1,
        maxAlive: 12,
        guaranteed: ['BOMBER'],
        weights: { SLAG: 35, BOMBER: 25, ELITE_BRUTE: 25, BRUTE: 15 },
      },
      {
        name: 'Молот и тишина',
        spawnCount: 20,
        spawnInterval: 0.95,
        maxAlive: 12,
        guaranteed: ['ELITE_BOMBER'],
        weights: { SLAG: 30, ELITE_BOMBER: 25, ELITE_BRUTE: 25, BRUTE: 20 },
      },
      {
        name: 'Шлаковые ямы',
        spawnCount: 21,
        spawnInterval: 0.9,
        maxAlive: 13,
        guaranteed: ['SLAG', 'SLAG'],
        weights: { SLAG: 40, ELITE_BRUTE: 25, BOMBER: 20, ELITE_BOMBER: 15 },
      },
      {
        name: 'Остывший жар',
        spawnCount: 21,
        spawnInterval: 0.85,
        maxAlive: 13,
        guaranteed: ['ELITE_BRUTE'],
        weights: { SLAG: 35, ELITE_BRUTE: 30, ELITE_BOMBER: 20, BRUTE: 15 },
      },
      {
        name: 'Горн без огня',
        spawnCount: 22,
        spawnInterval: 0.8,
        maxAlive: 14,
        guaranteed: ['SLAG', 'ELITE_BOMBER'],
        weights: { SLAG: 30, ELITE_BOMBER: 25, ELITE_BRUTE: 25, BOMBER: 20 },
      },
      {
        name: 'Последний удар',
        spawnCount: 23,
        spawnInterval: 0.75,
        maxAlive: 14,
        guaranteed: ['ELITE_BRUTE', 'ELITE_BOMBER', 'BOMBER'],
        weights: { SLAG: 30, ELITE_BRUTE: 25, ELITE_BOMBER: 20, BRUTE: 15, BOMBER: 10 },
      },
      {
        name: 'Молотобоец',
        spawnCount: 0,
        spawnInterval: 1,
        maxAlive: 0,
        boss: 'HAMMERER',
        escorts: [{ type: 'SLAG', count: 2 }],
        adds: {
          startDelay: 2,
          spawnInterval: 3,
          maxAlive: 5,
          weights: { SLAG: 45, BRUTE: 30, ELITE_BRUTE: 25 },
        },
      },
    ],
  },

  // --------------------------------------------------------- ЛОКАЦИЯ IX
  {
    name: 'Мёрзлые глубины',
    floors: [
      { name: 'Ледяные залы', lastWave: 2 },
      { name: 'Промороженный алтарь', lastWave: 5 },
      { name: 'Стылое сердце', lastWave: 8 },
    ],
    waves: [
      {
        name: 'Иней на стенах',
        spawnCount: 19,
        spawnInterval: 1.1,
        maxAlive: 11,
        guaranteed: ['FROST_REAPER'],
        weights: { FROST_REAPER: 40, DROWNED: 35, WATCHER: 25 },
      },
      {
        name: 'Холодный вдох',
        spawnCount: 19,
        spawnInterval: 1.05,
        maxAlive: 12,
        guaranteed: ['ELITE_STALKER'],
        weights: { FROST_REAPER: 35, ELITE_STALKER: 25, DROWNED: 40 },
      },
      {
        name: 'Промороженный алтарь',
        spawnCount: 20,
        spawnInterval: 1,
        maxAlive: 12,
        guaranteed: ['WATCHER'],
        weights: { FROST_REAPER: 35, WATCHER: 30, DROWNED: 20, ELITE_STALKER: 15 },
      },
      {
        name: 'Стылая тишина',
        spawnCount: 21,
        spawnInterval: 0.95,
        maxAlive: 13,
        guaranteed: ['ELITE_BRUTE'],
        weights: { FROST_REAPER: 30, ELITE_BRUTE: 25, DROWNED: 25, WATCHER: 20 },
      },
      {
        name: 'Ледяные залы',
        spawnCount: 21,
        spawnInterval: 0.9,
        maxAlive: 13,
        guaranteed: ['FROST_REAPER', 'FROST_REAPER'],
        weights: { FROST_REAPER: 40, DROWNED: 25, ELITE_STALKER: 20, WATCHER: 15 },
      },
      {
        name: 'Стылый хор',
        spawnCount: 22,
        spawnInterval: 0.85,
        maxAlive: 14,
        guaranteed: ['ELITE_BOMBER'],
        weights: { FROST_REAPER: 30, ELITE_BOMBER: 25, ELITE_BRUTE: 25, DROWNED: 20 },
      },
      {
        name: 'Сердце стыни',
        spawnCount: 23,
        spawnInterval: 0.8,
        maxAlive: 14,
        guaranteed: ['FROST_REAPER', 'ELITE_BRUTE'],
        weights: { FROST_REAPER: 30, ELITE_BRUTE: 25, DROWNED: 25, ELITE_BOMBER: 20 },
      },
      {
        name: 'Последний холод',
        spawnCount: 24,
        spawnInterval: 0.75,
        maxAlive: 15,
        guaranteed: ['ELITE_STALKER', 'ELITE_BRUTE', 'ELITE_BOMBER'],
        weights: {
          FROST_REAPER: 25,
          ELITE_STALKER: 20,
          ELITE_BRUTE: 20,
          ELITE_BOMBER: 20,
          DROWNED: 15,
        },
      },
      {
        name: 'Стылый Колокол',
        spawnCount: 0,
        spawnInterval: 1,
        maxAlive: 0,
        boss: 'FROST_BELL',
        escorts: [{ type: 'FROST_REAPER', count: 2 }],
        adds: {
          startDelay: 2,
          spawnInterval: 3.2,
          maxAlive: 5,
          weights: { FROST_REAPER: 40, WATCHER: 35, DROWNED: 25 },
        },
      },
    ],
  },

  // ---------------------------------------------------------- ЛОКАЦИЯ X
  {
    name: 'Сердце крипты',
    floors: [
      { name: 'Последний спуск', lastWave: 2 },
      { name: 'Жила света', lastWave: 5 },
      { name: 'Сердце', lastWave: 8 },
    ],
    waves: [
      {
        name: 'Последний спуск',
        spawnCount: 20,
        spawnInterval: 1.05,
        maxAlive: 12,
        guaranteed: ['LIGHT_EATER'],
        weights: { LIGHT_EATER: 40, ASH_PRIEST: 30, ELITE_STALKER: 30 },
      },
      {
        name: 'Жила света',
        spawnCount: 20,
        spawnInterval: 1,
        maxAlive: 12,
        guaranteed: ['ELITE_BRUTE'],
        weights: { LIGHT_EATER: 35, ELITE_BRUTE: 25, ASH_PRIEST: 25, ELITE_STALKER: 15 },
      },
      {
        name: 'Свет в венах',
        spawnCount: 21,
        spawnInterval: 0.95,
        maxAlive: 13,
        guaranteed: ['ASH_PRIEST'],
        weights: { LIGHT_EATER: 30, ASH_PRIEST: 30, ELITE_STALKER: 20, ELITE_BRUTE: 20 },
      },
      {
        name: 'Голод',
        spawnCount: 22,
        spawnInterval: 0.9,
        maxAlive: 13,
        guaranteed: ['ELITE_BOMBER'],
        weights: { LIGHT_EATER: 30, ELITE_BOMBER: 25, ASH_PRIEST: 25, ELITE_BRUTE: 20 },
      },
      {
        name: 'Сердцебиение',
        spawnCount: 22,
        spawnInterval: 0.85,
        maxAlive: 14,
        guaranteed: ['LIGHT_EATER', 'LIGHT_EATER'],
        weights: { LIGHT_EATER: 40, ASH_PRIEST: 20, ELITE_STALKER: 20, ELITE_BRUTE: 20 },
      },
      {
        name: 'Тёмная кровь',
        spawnCount: 23,
        spawnInterval: 0.8,
        maxAlive: 14,
        guaranteed: ['ELITE_STALKER'],
        weights: { LIGHT_EATER: 30, ELITE_STALKER: 25, ELITE_BRUTE: 25, ASH_PRIEST: 20 },
      },
      {
        name: 'Последний свет',
        spawnCount: 24,
        spawnInterval: 0.75,
        maxAlive: 15,
        guaranteed: ['LIGHT_EATER', 'ELITE_BOMBER'],
        weights: { LIGHT_EATER: 30, ELITE_BOMBER: 25, ELITE_BRUTE: 25, ASH_PRIEST: 20 },
      },
      {
        name: 'Сердце крипты',
        spawnCount: 25,
        spawnInterval: 0.7,
        maxAlive: 15,
        guaranteed: ['ELITE_STALKER', 'ELITE_BRUTE', 'ELITE_BOMBER'],
        weights: {
          LIGHT_EATER: 30,
          ELITE_STALKER: 20,
          ELITE_BRUTE: 20,
          ELITE_BOMBER: 20,
          ASH_PRIEST: 10,
        },
      },
      {
        name: 'Тень стража',
        spawnCount: 0,
        spawnInterval: 1,
        maxAlive: 0,
        boss: 'SHADE_WARDEN',
        escorts: [{ type: 'LIGHT_EATER', count: 2 }],
        adds: {
          startDelay: 1.5,
          spawnInterval: 2.6,
          maxAlive: 6,
          weights: { LIGHT_EATER: 40, ASH_PRIEST: 30, ELITE_STALKER: 30 },
        },
      },
    ],
  },
];

/**
 * Множитель Эха за спуск: поздние локации опаснее и платят больше.
 * Индекс совпадает с LEVELS; для будущих локаций берётся последнее значение.
 */
export const LEVEL_ECHO_MULTIPLIERS = [
  1, 1.2, 1.45, 1.75, 2.1, 2.5, 3, 3.6, 4.3, 5.2,
] as const;

export function getLevelEchoMultiplier(levelIndex: number): number {
  const index = Math.min(
    Math.max(0, Math.floor(levelIndex)),
    LEVEL_ECHO_MULTIPLIERS.length - 1
  );
  return LEVEL_ECHO_MULTIPLIERS[index];
}
