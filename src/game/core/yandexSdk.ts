// ============================================================================
// SDK ЯНДЕКС ИГР
// Минимальная интеграция: инициализация, определение языка и Game Ready.
// Вне площадки (GitHub Pages, локальный запуск) /sdk.js недоступен, поэтому
// все вызовы безопасно пропускаются и игра продолжает работать как обычно.
// ============================================================================

interface YandexSdk {
  environment?: {
    i18n?: {
      lang?: string;
    };
  };
  features?: {
    LoadingAPI?: {
      ready?: () => void;
    };
  };
}

interface YandexGamesGlobal {
  init?: () => Promise<YandexSdk>;
}

type YandexWindow = Window & { YaGames?: YandexGamesGlobal };

let sdk: YandexSdk | null = null;
let gameReadySent = false;
let yandexLanguage = 'ru';

/** Язык площадки в формате ISO 639-1; вне Яндекс Игр — русский. */
export function getYandexLanguage(): string {
  return yandexLanguage;
}

/** Инициализирует SDK, если он загружен. Ошибки не мешают запуску игры. */
export async function initYandexSdk(): Promise<void> {
  const yaGames = (window as YandexWindow).YaGames;
  if (!yaGames || typeof yaGames.init !== 'function') return;

  try {
    sdk = await yaGames.init();
    const lang = sdk.environment?.i18n?.lang;
    if (typeof lang === 'string' && lang.length > 0) {
      yandexLanguage = lang;
    }
  } catch {
    sdk = null;
  }
}

/**
 * Сообщает платформе, что лагерь готов к взаимодействию.
 * Вызывается один раз, сколько бы раз игрок ни возвращался в меню.
 */
export function notifyGameReady(): void {
  if (gameReadySent) return;
  gameReadySent = true;

  try {
    sdk?.features?.LoadingAPI?.ready?.();
  } catch {
    // Сбой SDK не должен ломать игру.
  }
}
