import type { Profile, RankLetter } from './profile';
import { getMastery } from './mastery';
import { getUpgradeMaxLevel, UPGRADE_ORDER } from './upgrades';
import { BESTIARY_ENTRIES, countDiscovered } from './bestiary';

// ============================================================================
// ДОСТИЖЕНИЯ
// Двадцать четыре постоянные цели. Проверка идёт по профилю целиком, поэтому
// достижения можно досчитать и для старых сохранений. Награда — только
// косметика: облики открываются по числу достижений (см. cosmetics.ts).
// ============================================================================

export type AchievementId =
  | 'FIRST_RUN'
  | 'FIRST_WIN'
  | 'RUNS_10'
  | 'RUNS_25'
  | 'RUNS_50'
  | 'WINS_5'
  | 'WINS_15'
  | 'WINS_30'
  | 'CLEAR_II'
  | 'CLEAR_III'
  | 'CLEAR_VI'
  | 'CLEAR_VII'
  | 'CLEAR_VIII'
  | 'CLEAR_IX'
  | 'CLEAR_X'
  | 'ALL_LEVELS'
  | 'MASTERY_1'
  | 'MASTERY_2'
  | 'MASTERY_3'
  | 'RANK_SS'
  | 'RANK_SSS_PLUS'
  | 'BESTIARY_20'
  | 'BESTIARY_ALL'
  | 'ALL_UPGRADES';

export interface AchievementDefinition {
  id: AchievementId;
  name: string;
  description: string;
  check: (profile: Profile) => boolean;
}

/** Порядок рангов для сравнения: от смерти к максимальной победе. */
const RANK_ORDER: RankLetter[] = ['B', 'A', 'S', 'SS', 'SS+', 'SSS', 'SSS+'];

function rankAtLeast(letter: RankLetter | null, target: RankLetter): boolean {
  if (letter === null) return false;
  return RANK_ORDER.indexOf(letter) >= RANK_ORDER.indexOf(target);
}

function anyMasteryTier(profile: Profile, tier: number): boolean {
  return profile.maxDepth.some((depth) => getMastery(depth).tier >= tier);
}

function allUpgradesMaxed(profile: Profile): boolean {
  return UPGRADE_ORDER.every(
    (key) =>
      profile.upgrades[key] >= getUpgradeMaxLevel(key, profile.unlockedLevels)
  );
}

export const ACHIEVEMENTS: AchievementDefinition[] = [
  {
    id: 'FIRST_RUN',
    name: 'ПЕРВЫЙ ШАГ',
    description: 'Завершить первый спуск.',
    check: (profile) => profile.runs >= 1,
  },
  {
    id: 'FIRST_WIN',
    name: 'ОГОНЬ НЕ ПОГАС',
    description: 'Вернуться из крипты с победой.',
    check: (profile) => profile.victories >= 1,
  },
  {
    id: 'RUNS_10',
    name: 'ПРИВЫЧКА К ТЬМЕ',
    description: 'Завершить 10 спусков.',
    check: (profile) => profile.runs >= 10,
  },
  {
    id: 'RUNS_25',
    name: 'ДОРОГА ВНИЗ',
    description: 'Завершить 25 спусков.',
    check: (profile) => profile.runs >= 25,
  },
  {
    id: 'RUNS_50',
    name: 'ПОСТОЯННЫЙ ГОСТЬ',
    description: 'Завершить 50 спусков.',
    check: (profile) => profile.runs >= 50,
  },
  {
    id: 'WINS_5',
    name: 'ПЯТЬ РАССВЕТОВ',
    description: 'Победить 5 раз.',
    check: (profile) => profile.victories >= 5,
  },
  {
    id: 'WINS_15',
    name: 'ХОЗЯИН КРИПТЫ',
    description: 'Победить 15 раз.',
    check: (profile) => profile.victories >= 15,
  },
  {
    id: 'WINS_30',
    name: 'ХРАНИТЕЛЬ ОГНЯ',
    description: 'Победить 30 раз.',
    check: (profile) => profile.victories >= 30,
  },
  {
    id: 'CLEAR_II',
    name: 'КОСТИ И ПЫЛЬ',
    description: 'Очистить «Костяные катакомбы».',
    check: (profile) => (profile.levelStats[1]?.victories ?? 0) >= 1,
  },
  {
    id: 'CLEAR_III',
    name: 'МЁРТВЫЙ УЛЕЙ',
    description: 'Очистить «Мёртвый улей».',
    check: (profile) => (profile.levelStats[2]?.victories ?? 0) >= 1,
  },
  {
    id: 'CLEAR_VI',
    name: 'СТЕКЛО И ЭХО',
    description: 'Очистить «Стеклянные шахты».',
    check: (profile) => (profile.levelStats[5]?.victories ?? 0) >= 1,
  },
  {
    id: 'CLEAR_VII',
    name: 'ПЫЛЬНЫЕ СТРАНИЦЫ',
    description: 'Очистить «Забытую библиотеку».',
    check: (profile) => (profile.levelStats[6]?.victories ?? 0) >= 1,
  },
  {
    id: 'CLEAR_VIII',
    name: 'ХОЛОДНЫЙ ГОРН',
    description: 'Очистить «Кузни без огня».',
    check: (profile) => (profile.levelStats[7]?.victories ?? 0) >= 1,
  },
  {
    id: 'CLEAR_IX',
    name: 'ИНЕЙ НА КЛИНКЕ',
    description: 'Очистить «Мёрзлые глубины».',
    check: (profile) => (profile.levelStats[8]?.victories ?? 0) >= 1,
  },
  {
    id: 'CLEAR_X',
    name: 'СЕРДЦЕ КРИПТЫ',
    description: 'Очистить «Сердце крипты».',
    check: (profile) => (profile.levelStats[9]?.victories ?? 0) >= 1,
  },
  {
    id: 'ALL_LEVELS',
    name: 'ВСЯ ГЛУБИНА',
    description: 'Победить в каждой локации хотя бы раз.',
    check: (profile) => profile.levelStats.every((stats) => stats.victories >= 1),
  },
  {
    id: 'MASTERY_1',
    name: 'ЗНАКОМЫЙ СВЕТ',
    description: 'Спуститься на глубину I в любой локации.',
    check: (profile) => anyMasteryTier(profile, 1),
  },
  {
    id: 'MASTERY_2',
    name: 'ХОЗЯИН ГЛУБИН',
    description: 'Спуститься на глубину III в любой локации.',
    check: (profile) => anyMasteryTier(profile, 2),
  },
  {
    id: 'MASTERY_3',
    name: 'СВОЙ В КРИПТЕ',
    description: 'Спуститься на глубину V в любой локации.',
    check: (profile) => anyMasteryTier(profile, 3),
  },
  {
    id: 'RANK_SS',
    name: 'НЕСУЩИЙ СВЕТ',
    description: 'Получить ранг SS или выше.',
    check: (profile) => rankAtLeast(profile.bestRank, 'SS'),
  },
  {
    id: 'RANK_SSS_PLUS',
    name: 'ПОСЛЕДНИЙ ФАКЕЛ',
    description: 'Получить ранг SSS+.',
    check: (profile) => rankAtLeast(profile.bestRank, 'SSS+'),
  },
  {
    id: 'BESTIARY_20',
    name: 'ПЕРЕПИСЬ ТЕНЕЙ',
    description: 'Открыть 20 записей бестиария.',
    check: (profile) => countDiscovered(profile.bestiary) >= 20,
  },
  {
    id: 'BESTIARY_ALL',
    name: 'ВСЕ ТЕНИ В ЛИЦО',
    description: 'Открыть всех врагов и боссов.',
    check: (profile) => countDiscovered(profile.bestiary) >= BESTIARY_ENTRIES.length,
  },
  {
    id: 'ALL_UPGRADES',
    name: 'ПОЛНАЯ ЗАКАЛКА',
    description: 'Прокачать все улучшения до максимума.',
    check: allUpgradesMaxed,
  },
];

export const ACHIEVEMENT_IDS = ACHIEVEMENTS.map((achievement) => achievement.id);

const ACHIEVEMENT_ID_SET = new Set<string>(ACHIEVEMENT_IDS);

export function isAchievementId(value: unknown): value is AchievementId {
  return typeof value === 'string' && ACHIEVEMENT_ID_SET.has(value);
}

export function getAchievement(id: string): AchievementDefinition | undefined {
  return ACHIEVEMENTS.find((achievement) => achievement.id === id);
}

/** Возвращает достижения, которые выполнены, но ещё не записаны в профиль. */
export function evaluateAchievements(profile: Profile): AchievementId[] {
  const unlocked = new Set(profile.achievements);
  return ACHIEVEMENTS.filter(
    (achievement) => !unlocked.has(achievement.id) && achievement.check(profile)
  ).map((achievement) => achievement.id);
}

export function countUnlocked(profile: Profile): number {
  return ACHIEVEMENTS.filter((achievement) =>
    profile.achievements.includes(achievement.id)
  ).length;
}
