import Phaser from 'phaser';
import soundtrackUrl from '../assets/audio/soundtrack.mp3';
import { applySfxSettings, musicVolume, playSfx, SFX_ASSETS } from './core/audio';
import { playSynth } from './core/synth';
import { GAME_CONFIG, type EnemyConfig, type EnemyTypeKey } from './core/gameConfig';
import { BOSS_CONFIG, type BossConfig, type BossTypeKey } from './core/bosses';
import { LEVELS, getFloorIndex, isFloorEnd, type LevelConfig, type WaveConfig } from './core/waves';
import { getPhase, getPhaseProgress, PHASES, type PhaseKey } from './core/phases';
import { pickBoonChoices, BOON_EFFECTS, type BoonKey } from './core/boons';
import {
  applyRun,
  calculateRank,
  consumeDailyAttempt,
  loadProfile,
  purchaseUpgrade,
  saveProfile,
  type Profile,
} from './core/profile';
import { getDailyKey, getDailyRun, type DailyRun } from './core/daily';
import { getMastery } from './core/mastery';
import { clampDepth, getDepthEffects, MAX_DEPTH, type DepthEffects } from './core/depth';
import {
  getRitualKind,
  RITUAL_HUNT_ELITES,
  RITUAL_VALUES,
  RITUALS,
  type RitualKind,
} from './core/objectives';
import { getTrialEffects, getTrialMultiplier, type TrialEffects, type TrialKey } from './core/trials';
import { loadSettings, saveSettings, type GameSettings } from './core/settings';
import { notifyGameReady } from './core/yandexSdk';
import { startAttempt, track } from './core/analytics';
import { evaluateAchievements } from './core/achievements';
import { getPalette } from './core/cosmetics';
import {
  DEFAULT_GUARD_CLASS,
  GUARD_CLASSES,
  type GuardClassKey,
} from './core/guardClasses';
import {
  DEFAULT_UPGRADES,
  getDashCooldown,
  getUpgradeBonuses,
  UPGRADE_SPECIAL_VALUES,
  type UpgradeBonuses,
  type UpgradeKey,
} from './core/upgrades';
import type {
  EnemyEntity,
  EnemyProjectileEntity,
  ManaOrbEntity,
  ProjectileEntity,
  SlowPoolEntity,
} from './core/entities';
import {
  drawCryptEnvironment,
  type WorldCrack,
  type WorldEnvironment,
} from './render/world';
import { createPlayer, applyPlayerPalette, type PlayerVisual } from './render/playerArt';
import { createEnemyVisual } from './render/enemyArt';
import { createBossVisual } from './render/bossArt';
import {
  clearAllNotices,
  createDamageEffect,
  createDashEffect,
  createDeathEffect,
  createExplosionEffect,
  createFlashEffect,
  createHitSpark,
  createShotFlash,
  createSpawnEffect,
  showFloatingText,
  showMasteryNotice,
  showPhaseNotice,
  showWaveNotice,
} from './render/effects';
import {
  createHud,
  getDashButton,
  getFlashButton,
  hideBossBar,
  updateHud,
  type HudButton,
  type HudParts,
} from './render/hud';
import {
  closeTopModal,
  drawGameOverScreen,
  drawPauseScreen,
  drawStartScreen,
  drawVictoryScreen,
  isTouchUi,
  playLocationTransition,
  showBoonChoice,
  type GameOverStats,
  type ProfileController,
  type SettingsController,
} from './render/screens';
import {
  createTouchControls,
  TOUCH_CONFIG,
  type TouchControls,
} from './render/touchControls';
import {
  createVignette,
  ensureGlowTexture,
  GLOW_TEXTURE_KEY,
  UI_COLORS,
  UI_FONT,
} from './render/uiKit';

// ============================================================================
// ОСНОВНАЯ СЦЕНА ИГРЫ
// Здесь живёт состояние партии и игровая логика. Константы и баланс — в
// core/gameConfig.ts, волны — в core/waves.ts, босс — в core/bosses.ts,
// отрисовка — в папке render/.
// ============================================================================

type GameState = 'START' | 'PLAYING' | 'PAUSED' | 'GIFT' | 'GAMEOVER' | 'VICTORY';

/** Римские номера этажей для строки HUD. */
const FLOOR_ROMAN = ['I', 'II', 'III'] as const;

/** Активный ритуал этажа: маркеры в мире и прогресс его цели. */
interface BrazierNode {
  x: number;
  y: number;
  lit: boolean;
  progress: number;
  container: Phaser.GameObjects.Container;
  ring: Phaser.GameObjects.Arc;
  base: Phaser.GameObjects.Arc;
  flame: Phaser.GameObjects.Arc;
  progressGraphics: Phaser.GameObjects.Graphics;
}

interface SealNode {
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  destroyed: boolean;
  container: Phaser.GameObjects.Container;
  hpBar: Phaser.GameObjects.Rectangle;
}

interface EmberNode {
  x: number;
  y: number;
  life: number;
  container: Phaser.GameObjects.Container;
}

interface RitualState {
  kind: RitualKind;
  floorIndex: number;
  wave: WaveConfig;
  spawnTimer: number;
  braziers: BrazierNode[];
  litCount: number;
  seals: SealNode[];
  embers: EmberNode[];
  collectedEmbers: number;
  target: EnemyEntity | null;
  targetMarker: Phaser.GameObjects.Arc | null;
  escortTimer: number;
  timeLeft: number;
  duration: number;
}

// Покачивание фигуры рыцаря при ходьбе (см. updateFigureAnimation).
/** Высота подскока корпуса и боковой шаг в мировых пикселях. */
const WALK_BOB_AMPLITUDE = 2.6;
const WALK_SIDE_AMPLITUDE = 1.3;
const WALK_SWAY_AMPLITUDE = 0.055;
const WALK_LEAN_FACTOR = 0.35;
/** Сжатие/растяжение на шаге: доля масштаба. */
const WALK_SQUASH = 0.03;
/** Частота цикла шага и добавка за полную скорость. */
const WALK_CYCLE_HZ = 2;
const WALK_CYCLE_GAIN = 0.9;
/** Мах рук вдоль взгляда. */
const ARM_SWING_AMPLITUDE = 1.5;
const IDLE_BREATH_AMPLITUDE = 1;
/** Сколько секунд между двумя облачками пыли под ногами. */
const STEP_DUST_INTERVAL = 0.22;
/** Отдача при выстреле: длительность, кик назад и наклон. */
const SHOT_RECOIL_DURATION = 0.12;
const SHOT_RECOIL_DISTANCE = 2.4;
const SHOT_RECOIL_TILT = 0.035;

/** BaseSound в типах Phaser не объявляет setVolume, хотя все реальные звуки его имеют. */
type VolumeControlledSound = Phaser.Sound.BaseSound & {
  setVolume(value: number): unknown;
};

export class GameScene extends Phaser.Scene {
  private gameState: GameState = 'START';

  // Игрок
  private player!: Phaser.GameObjects.Container;
  private playerVisual!: PlayerVisual;
  private cooldownArc!: Phaser.GameObjects.Graphics;
  /** Пунктир прицела на телефоне: показывает, куда полетит снаряд. */
  private aimGuide!: Phaser.GameObjects.Graphics;
  private invulnRing!: Phaser.GameObjects.Arc;
  private playerX: number = GAME_CONFIG.PLAYER.START_X;
  private playerY: number = GAME_CONFIG.PLAYER.START_Y;
  private aimAngle = 0;
  private hp: number = GAME_CONFIG.PLAYER.MAX_HP;
  private mana: number = GAME_CONFIG.COMBAT.START_MANA;
  private invulnTimer = 0;
  /** Заряд «Вспышки факела»: 0..MAX_CHARGE, копится убийствами. */
  private flashCharge = 0;
  /** Остаток активной вспышки: пока > 0, свет расширен. */
  private flashTimer = 0;
  /** Остаток рывка и его перезарядки в секундах. */
  private dashTimer = 0;
  private dashCooldown = 0;
  /** Направление текущего рывка (единичный вектор). */
  private dashDirX = 0;
  private dashDirY = 0;
  /** Враги, уже задетые «Тараном» за текущий рывок. */
  private dashHitEnemies = new Set<EnemyEntity>();
  /** Последнее ненулевое направление движения: рывок после отпускания стика. */
  private lastMoveX = 0;
  private lastMoveY = 0;
  /** Накопитель для расталкивания врагов: пересчитываем не каждый кадр. */
  private separationTimer = 0;
  /** Часы анимации фигуры и таймер пыли шагов. */
  private figureAnimTime = 0;
  private stepDustTimer = 0;
  /** Остаток отдачи после выстрела: короткий кик фигуры назад. */
  private shotRecoil = 0;

  // Постоянный прогресс и рассчитанные из улучшений характеристики
  private profile: Profile = loadProfile();
  private maxHp: number = GAME_CONFIG.PLAYER.MAX_HP;
  private startMana: number = GAME_CONFIG.COMBAT.START_MANA;
  private lightMultiplier = 1;
  /** Множитель перезарядки из улучшения «Быстрая рука». */
  private cooldownMultiplier = 1;
  /** Множитель восстановления маны из улучшения «Поток эфира». */
  private manaRegenMultiplier = 1;
  /** Рассчитанные бонусы улучшений: урон, особые свойства 3 уровня. */
  private upgradeBonuses: UpgradeBonuses = getUpgradeBonuses(DEFAULT_UPGRADES);
  /** Перезарядка «Эфирного щита» после поглощённого удара. */
  private shieldCooldown = 0;
  /** Класс, выбранный в лагере для следующего спуска. */
  private selectedClass: GuardClassKey = DEFAULT_GUARD_CLASS;
  /** Класс текущего забега: фиксируется в beginRun и не меняется в бою. */
  private runClass: GuardClassKey = DEFAULT_GUARD_CLASS;
  /** Поправки включённых испытаний: свет, фазы, волны и итоговые очки. */
  private trialEffects: TrialEffects = getTrialEffects(new Set());
  /** Защита от повторной записи одного и того же забега. */
  private runRecorded = false;
  /** Ежедневный спуск, выбранный кнопкой в лагере (ещё не начат). */
  private pendingDailyRun: DailyRun | null = null;
  /** Ежедневный спуск текущей партии: его испытания заменяют профильные. */
  private runDaily: DailyRun | null = null;

  // Система Света и Тьмы
  private darknessOverlay!: Phaser.GameObjects.RenderTexture;
  /** Контур по границе света: мягкое широкое кольцо и тонкое яркое. */
  private lightRingSoft!: Phaser.GameObjects.Arc;
  private lightRingBright!: Phaser.GameObjects.Arc;
  /** Кисти-источники для вырезания света: у каждой свой размер на кадр. */
  private lightBrush!: Phaser.GameObjects.Image;
  private smallLightBrush!: Phaser.GameObjects.Image;
  private torchLightBrush!: Phaser.GameObjects.Image;
  private torchLights: WorldCrack[] = [];
  private lowHpVignette!: Phaser.GameObjects.Graphics;
  private ambientGlow!: Phaser.GameObjects.Image;
  /** Текущая фаза факела: свет и скорость игрока берутся из PHASES. */
  private currentPhase: PhaseKey = getPhase(0);
  private currentLightRadius: number = PHASES[getPhase(0)].lightRadius;
  /** Пока > 0, босс гасит факел и радиус света ограничен. */
  private torchDrainTimer = 0;

  // Списки объектов
  private enemies: EnemyEntity[] = [];
  private projectiles: ProjectileEntity[] = [];
  private enemyProjectiles: EnemyProjectileEntity[] = [];
  private manaOrbs: ManaOrbEntity[] = [];
  /** Лужи шлаковиков: замедляют, пока не растворятся. */
  private slowPools: SlowPoolEntity[] = [];
  /** Пока > 0, игрок движется медленнее (лужа или ледяной снаряд жнеца). */
  private playerSlowTimer = 0;
  /** Пока > 0, свет сужен взрывом светоеда. */
  private lightShrinkTimer = 0;
  private cracks: WorldCrack[] = [];
  /** Фон выбранной локации: перерисовывается при смене карты. */
  private environment!: WorldEnvironment;

  // Волны
  private waveIndex = 0;
  /** Локация, в которой идёт спуск, и выбранная в лагере. */
  private levelIndex = 0;
  private selectedLevel = 0;
  /** Выбранная в лагере и зафиксированная на спуск глубина. */
  private selectedDepth = 0;
  private runDepth = 0;
  private depthEffects: DepthEffects = getDepthEffects(0);
  /** Активный ритуал последней волны этажа (индексы 2, 5, 8). */
  private ritual: RitualState | null = null;
  private waveSpawned = 0;
  private waveSpawnTimer = 0;
  private waveTransitionTimer = 0;
  private waveActive = false;
  private guaranteedQueue: EnemyTypeKey[] = [];
  /** Таймер следующего появления свиты босса. */
  private bossAddsTimer = 0;
  /** Дары, выбранные в этом спуске. Живут только до конца партии. */
  private boons = new Set<BoonKey>();
  /** «Последняя искра» срабатывает один раз за спуск. */
  private lastSparkUsed = false;

  // Аналитика (Метрика): номер попытки в визите и глубина текущего спуска.
  /** Номер попытки с момента загрузки страницы (1, 2, 3…). */
  private runAttempt = 0;
  /** Самый глубокий этаж текущего спуска, чтобы floor_reached не повторялся. */
  private maxFloorReached = 1;
  /** game_ready отправляется один раз за визит — при первом показе лагеря. */
  private campTracked = false;
  /** Сколько локаций уже отметили в этом визите целями location_N_unlocked. */
  private trackedLocations = 0;

  /** Текущая локация: её этажи и волны. */
  private get level(): LevelConfig {
    return LEVELS[this.levelIndex] ?? LEVELS[0];
  }

  // Звук и настройки
  private settings: GameSettings = loadSettings();
  private soundtrack: VolumeControlledSound | null = null;
  private musicStarted = false;
  private musicFade?: Phaser.Tweens.Tween;

  // Таймеры и Статистика
  private fireCooldown = 0;
  /** Пока > 0, враги после спуска стоят и не атакуют. */
  private graceTimer = 0;
  private survivalTime = 0;
  private score = 0;
  private killsCount = 0;
  private shotsFired = 0;
  private shotsHit = 0;
  private manaCollected = 0;
  private bossesKilled = 0;
  /** Убийства этого спуска по типам: после финиша уходят в бестиарий. */
  private runKills: Record<string, number> = {};
  /** Защита от повторного запуска, пока меню плавно гаснет. */
  private startingRun = false;

  // Клавиши
  private keys!: {
    W: Phaser.Input.Keyboard.Key;
    A: Phaser.Input.Keyboard.Key;
    S: Phaser.Input.Keyboard.Key;
    D: Phaser.Input.Keyboard.Key;
    UP: Phaser.Input.Keyboard.Key;
    LEFT: Phaser.Input.Keyboard.Key;
    DOWN: Phaser.Input.Keyboard.Key;
    RIGHT: Phaser.Input.Keyboard.Key;
    SPACE: Phaser.Input.Keyboard.Key;
    SHIFT: Phaser.Input.Keyboard.Key;
    ESC: Phaser.Input.Keyboard.Key;
  };

  // Touch-управление: левая половина — стик движения, правая — стик прицела.
  private isTouchDevice = false;
  private touchControls?: TouchControls;
  private touchMovePointerId: number | null = null;
  private touchAimPointerId: number | null = null;
  private touchMoveOrigin = new Phaser.Math.Vector2();
  private touchAimOrigin = new Phaser.Math.Vector2();
  private touchMove = new Phaser.Math.Vector2();
  /** Сглаженный вектор стика движения: гасит дрожь пальца у центра. */
  private touchMoveSmoothed = new Phaser.Math.Vector2();
  private touchAimAngle: number | null = null;

  // Элементы HUD и UI
  private hud!: HudParts;
  private uiOverlay!: Phaser.GameObjects.Container;

  constructor() {
    super('GameScene');
  }

  preload(): void {
    this.load.audio('soundtrack', soundtrackUrl);
    for (const [key, asset] of Object.entries(SFX_ASSETS)) {
      this.load.audio(key, asset.url);
    }
  }

  create(): void {
    // Текстуры текста рисуются в повышенном разрешении, иначе камера с
    // увеличением снова размывает глифы.
    this.sys.events.on(
      Phaser.Scenes.Events.ADDED_TO_SCENE,
      (object: Phaser.GameObjects.GameObject) => {
        if (object instanceof Phaser.GameObjects.Text) {
          object.setResolution(GAME_CONFIG.RENDER.TEXT_RESOLUTION);
        }
      }
    );

    // Логическое поле остаётся 1280×720, но камера показывает его в
    // увеличенном холсте — так весь кадр остаётся резким.
    const camera = this.cameras.main;
    camera.setZoom(GAME_CONFIG.RENDER.SCALE);
    camera.centerOn(GAME_CONFIG.WORLD.WIDTH / 2, GAME_CONFIG.WORLD.HEIGHT / 2);

    // На телефоне включаем второй стик и кнопку паузы. Основной признак —
    // грубый указатель; запасной вариант — поддержка touch в Phaser.
    this.isTouchDevice =
      typeof window.matchMedia === 'function'
        ? window.matchMedia('(pointer: coarse)').matches
        : this.sys.game.device.input.touch;

    // В лагере по умолчанию выбрана последняя открытая локация.
    this.selectedLevel = this.profile.unlockedLevels - 1;
    this.selectedDepth = Math.min(
      this.selectedDepth,
      this.profile.maxDepth[this.selectedLevel] ?? 0
    );

    // Старые сохранения могли наиграть условия достижений до их появления.
    const legacyAchievements = evaluateAchievements(this.profile);
    if (legacyAchievements.length > 0) {
      this.profile = {
        ...this.profile,
        achievements: [...this.profile.achievements, ...legacyAchievements],
      };
      saveProfile(this.profile);
    }

    this.environment = drawCryptEnvironment(this, this.selectedLevel);
    this.cracks = this.environment.cracks;
    this.torchLights = this.environment.torches;

    const glowKey = ensureGlowTexture(this);

    this.ambientGlow = this.add
      .image(this.playerX, this.playerY, glowKey)
      .setDepth(5)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setTint(GAME_CONFIG.LIGHT.AMBIENT_COLOR)
      .setAlpha(GAME_CONFIG.LIGHT.AMBIENT_ALPHA)
      .setDisplaySize(this.currentLightRadius * 2.2, this.currentLightRadius * 2.2);

    this.playerVisual = createPlayer(
      this,
      this.playerX,
      this.playerY,
      getPalette(this.profile.appearance)
    );
    this.player = this.playerVisual.container;
    this.cooldownArc = this.add.graphics().setDepth(13);
    // Линия прицела лежит поверх тьмы, но под HUD.
    this.aimGuide = this.add.graphics().setDepth(21).setVisible(false);

    // Кольцо неуязвимости: видно только после полученного урона.
    this.invulnRing = this.add.circle(
      this.playerX,
      this.playerY,
      GAME_CONFIG.PLAYER.RADIUS + 12,
      0x38bdf8,
      0
    )
      .setStrokeStyle(2.5, 0x7dd3fc, 0.95)
      .setDepth(13)
      .setVisible(false);

    this.setupLightingSystem();
    this.setupInputs();
    this.touchControls = createTouchControls(this);
    this.hud = createHud(this, {
      touch: this.isTouchDevice,
      onPause: () => this.togglePause(),
      onFlash: () => this.tryActivateFlash(),
      onDash: () => this.tryActivateDash(),
    });
    this.uiOverlay = this.add.container(0, 0).setDepth(40);
    this.lowHpVignette = createVignette(
      this,
      GAME_CONFIG.WORLD.WIDTH,
      GAME_CONFIG.WORLD.HEIGHT,
      UI_COLORS.blood,
      0.5
    )
      .setDepth(26)
      .setVisible(false)
      .setAlpha(0);
    this.setupAudio();
    this.applyProfileBonuses();

    this.showStartScreen();
  }

  // ============================================================================
  // 0. ЗВУК
  // ============================================================================

  private setupAudio(): void {
    this.soundtrack = this.sound.add('soundtrack', {
      loop: true,
      volume: 0,
    }) as VolumeControlledSound;

    this.applyAudioSettings();

    // Браузеры разрешают звук только после жеста пользователя.
    const startMusic = (): void => this.startMusic();
    this.input.once('pointerdown', startMusic);
    this.input.keyboard?.once('keydown', startMusic);
  }

  private startMusic(): void {
    if (this.musicStarted || !this.soundtrack) return;

    this.musicStarted = true;
    this.soundtrack.play();
    this.fadeMusicTo(musicVolume(this.settings));
  }

  private applyAudioSettings(): void {
    applySfxSettings(this.settings);
    if (!this.soundtrack) return;

    this.musicFade?.remove();
    this.musicFade = undefined;
    this.soundtrack.setVolume(musicVolume(this.settings));
  }

  private fadeMusicTo(target: number): void {
    if (!this.soundtrack) return;

    this.musicFade?.remove();
    const fade = { value: 0 };
    this.musicFade = this.tweens.add({
      targets: fade,
      value: target,
      duration: 1200,
      ease: 'Sine.easeOut',
      onUpdate: () => this.soundtrack?.setVolume(fade.value),
      onComplete: () => {
        this.musicFade = undefined;
      },
    });
  }

  private getSettingsController(): SettingsController {
    const controller: SettingsController = {
      settings: this.settings,
      update: (next: GameSettings) => {
        controller.settings = next;
        this.settings = next;
        saveSettings(next);
        this.applyAudioSettings();
      },
    };
    return controller;
  }

  /** Испытания текущего забега: у «Спуска дня» свой набор. */
  private getRunTrials(): TrialKey[] {
    return this.runDaily?.trials ?? this.profile.activeTrials;
  }

  /** Пересчитывает характеристики стража из улучшений, мастерства и испытаний. */
  private applyProfileBonuses(): void {
    const bonuses = getUpgradeBonuses(this.profile.upgrades);
    const mastery = getMastery(this.profile.maxDepth[this.levelIndex] ?? 0);
    const trials = getTrialEffects(new Set(this.getRunTrials()));
    const guardClass = GUARD_CLASSES[this.runClass];
    this.upgradeBonuses = bonuses;
    this.trialEffects = trials;

    // «Стеклянный страж» отменяет любые бонусы здоровья, включая класс.
    this.maxHp =
      trials.maxHpOverride ??
      Math.max(
        1,
        GAME_CONFIG.PLAYER.MAX_HP + mastery.hpBonus + guardClass.hpBonus
      );
    this.startMana = GAME_CONFIG.COMBAT.START_MANA + bonuses.startManaBonus;
    this.lightMultiplier =
      bonuses.lightMultiplier * trials.lightMultiplier * guardClass.lightMultiplier;
    this.cooldownMultiplier = bonuses.cooldownMultiplier * guardClass.cooldownMultiplier;
    this.manaRegenMultiplier =
      bonuses.manaRegenMultiplier * guardClass.manaRegenMultiplier;
  }

  /** Полная перезарядка рывка с учётом улучшения «Порыв». */
  private getDashCooldownMax(): number {
    return getDashCooldown(this.upgradeBonuses);
  }

  /** Дары не могут поднять максимум выше «Стеклянного стража». */
  private raiseMaxHp(amount: number): void {
    if (this.trialEffects.maxHpOverride !== null) return;
    this.maxHp += amount;
  }

  private getProfileController(): ProfileController {
    return {
      getProfile: () => this.profile,
      buyUpgrade: (key: UpgradeKey) => {
        const result = purchaseUpgrade(this.profile, key);
        if (result.ok) {
          this.profile = result.profile;
          saveProfile(this.profile);
          this.applyProfileBonuses();
        }
        return { ok: result.ok, message: result.message };
      },
      setTrials: (trials: TrialKey[]) => {
        this.profile = { ...this.profile, activeTrials: [...trials] };
        saveProfile(this.profile);
      },
      startDaily: () => this.startDailyRun(),
      selectAppearance: (id: string) => {
        this.profile = { ...this.profile, appearance: id };
        saveProfile(this.profile);
        applyPlayerPalette(this.playerVisual, getPalette(id));
      },
    };
  }

  update(time: number, delta: number): void {
    const dt = delta / 1000;

    if (this.touchControls) {
      this.touchControls.setVisible(this.isTouchDevice && this.gameState === 'PLAYING');
    }

    if (this.gameState !== 'PLAYING') {
      if (this.touchMovePointerId !== null || this.touchAimPointerId !== null) {
        this.resetTouchInput();
      }
      // В меню рыцарь медленно поворачивается для красоты. На паузе,
      // на экране победы и на экране смерти он остаётся на месте.
      if (this.gameState === 'START') {
        this.player.setRotation(Math.sin(time * 0.0008) * 0.4);
      }
      // Вне боя фигура просто дышит, без пыли и наклонов.
      this.updateFigureAnimation(dt, 0, 0);
      this.player.setAlpha(1);
      this.invulnRing.setVisible(false);
      this.aimGuide.setVisible(false);
      this.lowHpVignette.setVisible(false);
      this.renderDarkness();
      return;
    }

    this.survivalTime += dt;
    this.graceTimer = Math.max(0, this.graceTimer - dt);
    this.checkPhaseChange();
    this.updateInvulnerability(time, dt);
    this.updateTorchFlash(dt);
    this.updateTorchDrain(dt);
    this.updateHazardTimers(dt);
    this.dashCooldown = Math.max(0, this.dashCooldown - dt);
    this.shieldCooldown = Math.max(0, this.shieldCooldown - dt);

    const manaRegen =
      this.manaRegenMultiplier *
      (this.boons.has('QUIET_FLAME') ? BOON_EFFECTS.QUIET_FLAME_REGEN_MULTIPLIER : 1);
    this.mana = Math.min(
      GAME_CONFIG.COMBAT.MAX_MANA,
      this.mana + GAME_CONFIG.COMBAT.PASSIVE_MANA_REGEN * manaRegen * dt
    );

    this.handlePlayerMovement(dt);
    this.updateParallax();
    this.handleShooting(dt);
    this.updateWaves(dt);
    this.updateProjectiles(dt);
    this.updateEnemyProjectiles(dt);
    this.updateManaOrbs(dt, time);
    this.updateEnemies(dt, time);
    this.updateLowHpVignette(time);
    this.renderDarkness();
    this.updateHUD(dt);
  }

  /** Пульсирующая красная рамка при низком здоровье. */
  private updateLowHpVignette(time: number): void {
    if (this.hp / this.maxHp > 0.34) {
      this.lowHpVignette.setVisible(false);
      return;
    }

    this.lowHpVignette
      .setVisible(true)
      .setAlpha(0.24 + Math.sin(time * 0.006) * 0.1);
  }

  // ============================================================================
  // 1. СВЕТ И ТЬМА
  // ============================================================================

  private setupLightingSystem(): void {
    const { WIDTH, HEIGHT } = GAME_CONFIG.WORLD;
    this.darknessOverlay = this.add.renderTexture(0, 0, WIDTH, HEIGHT)
      .setOrigin(0, 0)
      .setDepth(20);

    // Кисти не добавляются на сцену: они нужны только как источник для erase.
    // В типах Phaser 4 у GameObjectConfig нет поля key, хотя creator его читает.
    this.lightBrush = this.createLightBrush();
    this.smallLightBrush = this.createLightBrush().setDisplaySize(140, 140);
    this.torchLightBrush = this.createLightBrush().setDisplaySize(210, 210);

    // Кольца света лежат поверх тьмы (глубина 20), но под HUD.
    const ringColor = PHASES[this.currentPhase].ringColor;
    this.lightRingSoft = this.add
      .circle(this.playerX, this.playerY, this.currentLightRadius, ringColor, 0)
      .setStrokeStyle(7, ringColor, 1)
      .setDepth(20.5)
      .setBlendMode(Phaser.BlendModes.ADD);
    this.lightRingBright = this.add
      .circle(this.playerX, this.playerY, this.currentLightRadius, ringColor, 0)
      .setStrokeStyle(1.5, ringColor, 1)
      .setDepth(20.6)
      .setBlendMode(Phaser.BlendModes.ADD);
  }

  /** Кисть с прозрачным краем: одна текстура, отдельный объект на каждый размер. */
  private createLightBrush(): Phaser.GameObjects.Image {
    return this.make.image(
      { key: GLOW_TEXTURE_KEY } as Phaser.Types.GameObjects.GameObjectConfig & { key: string },
      false
    );
  }

  /** Меняет радиус света только если он действительно изменился. */
  private setLightRadius(radius: number): void {
    if (Math.abs(radius - this.currentLightRadius) < 0.5) return;
    this.currentLightRadius = radius;
    this.ambientGlow.setDisplaySize(radius * 2.2, radius * 2.2);
  }

  // ---------------------------------------------------- ВСПЫШКА ФАКЕЛА

  /** Тикает активную вспышку и возвращает обычный свет, когда она гаснет. */
  private updateTorchFlash(dt: number): void {
    if (this.flashTimer <= 0) return;

    this.flashTimer = Math.max(0, this.flashTimer - dt);
    if (this.flashTimer === 0) {
      this.applyCurrentPhase();
    }
  }

  /**
   * Q: если шкала полна, свет расширяется, тени отлетают и замирают.
   * Урон не наносится — это защитный инструмент, а не ещё один выстрел.
   */
  private tryActivateFlash(): void {
    const { MAX_CHARGE } = GAME_CONFIG.TORCH_FLASH;

    if (this.gameState !== 'PLAYING' || this.flashTimer > 0) return;
    if (this.flashCharge < MAX_CHARGE) return;

    this.flashCharge = 0;
    this.flashTimer = GAME_CONFIG.TORCH_FLASH.DURATION;
    // Вспышка разгоняет тьму, которую наслал босс.
    this.torchDrainTimer = 0;
    this.applyCurrentPhase();

    playSynth(this, 'flash');
    createFlashEffect(this, this.playerX, this.playerY);
    this.pushEnemiesFromFlash();
  }

  /** Толчок и оглушение врагов в радиусе вспышки. */
  private pushEnemiesFromFlash(): void {
    const {
      RADIUS,
      KNOCKBACK,
      BOSS_KNOCKBACK,
      STUN,
      BOSS_STUN,
    } = GAME_CONFIG.TORCH_FLASH;
    const { WIDTH, HEIGHT, PADDING } = GAME_CONFIG.WORLD;

    for (const e of this.enemies) {
      const dist = Phaser.Math.Distance.Between(this.playerX, this.playerY, e.x, e.y);
      if (dist > RADIUS) continue;

      const angle = Phaser.Math.Angle.Between(this.playerX, this.playerY, e.x, e.y);
      const push = e.isBoss ? BOSS_KNOCKBACK : KNOCKBACK;

      e.x = Phaser.Math.Clamp(e.x + Math.cos(angle) * push, PADDING, WIDTH - PADDING);
      e.y = Phaser.Math.Clamp(e.y + Math.sin(angle) * push, PADDING, HEIGHT - PADDING);
      e.container.setPosition(e.x, e.y);
      e.stunTimer = Math.max(e.stunTimer, e.isBoss ? BOSS_STUN : STUN);

      // Подготовленный залп или рывок сбрасывается: вспышка должна спасать.
      if (e.state === 'WINDUP') {
        e.state = 'CHASE';
        e.stateTimer = 0;
      }
    }
  }

  private renderDarkness(): void {
    this.darknessOverlay.clear();
    this.darknessOverlay.fill(
      GAME_CONFIG.LIGHT.DARKNESS_COLOR,
      GAME_CONFIG.LIGHT.DARKNESS_ALPHA
    );

    const radius = this.currentLightRadius;

    this.lightBrush.setDisplaySize(radius * 2.3, radius * 2.3);
    this.darknessOverlay.erase(this.lightBrush, this.playerX, this.playerY);

    for (const p of this.projectiles) {
      this.darknessOverlay.erase(this.smallLightBrush, p.x, p.y);
    }
    for (const orb of this.manaOrbs) {
      this.darknessOverlay.erase(this.smallLightBrush, orb.x, orb.y);
    }

    // Настенные факелы дают небольшие пятна света у стен.
    for (const torch of this.torchLights) {
      this.darknessOverlay.erase(this.torchLightBrush, torch.x, torch.y);
    }

    this.updateLightRings(radius);
  }

  /** Двойной контур по границе света: радиус видно даже на тёмном фоне. */
  private updateLightRings(radius: number): void {
    this.lightRingSoft
      .setPosition(this.playerX, this.playerY)
      .setRadius(radius + 4)
      .setAlpha(0.16);
    this.lightRingBright
      .setPosition(this.playerX, this.playerY)
      .setRadius(radius)
      .setAlpha(0.55);
  }

  private updateTorchDrain(dt: number): void {
    if (this.torchDrainTimer <= 0) return;

    this.torchDrainTimer = Math.max(0, this.torchDrainTimer - dt);
    this.applyCurrentPhase();
  }

  /** Замедление игрока, лужи шлаковиков и сужение света от светоеда. */
  private updateHazardTimers(dt: number): void {
    if (this.playerSlowTimer > 0) {
      this.playerSlowTimer = Math.max(0, this.playerSlowTimer - dt);
    }

    if (this.lightShrinkTimer > 0) {
      this.lightShrinkTimer = Math.max(0, this.lightShrinkTimer - dt);
      if (this.lightShrinkTimer === 0) {
        this.applyCurrentPhase();
      }
    }

    const { SLOW_DURATION } = GAME_CONFIG.HAZARDS;
    for (let i = this.slowPools.length - 1; i >= 0; i--) {
      const pool = this.slowPools[i];
      pool.timer -= dt;

      if (pool.timer <= 0) {
        pool.graphic.destroy();
        this.slowPools.splice(i, 1);
        continue;
      }

      pool.graphic.setAlpha(Math.min(0.55, pool.timer * 0.22));
      const inside =
        Phaser.Math.Distance.Between(pool.x, pool.y, this.playerX, this.playerY) <
        pool.radius + GAME_CONFIG.PLAYER.RADIUS;
      if (inside) {
        // Пока игрок стоит в луже, замедление постоянно обновляется.
        this.playerSlowTimer = Math.max(this.playerSlowTimer, SLOW_DURATION * 0.4);
      }
    }
  }

  private createSlowPool(x: number, y: number): void {
    const { SLAG_POOL_RADIUS, SLAG_POOL_LIFETIME } = GAME_CONFIG.HAZARDS;
    const graphic = this.add
      .ellipse(x, y, SLAG_POOL_RADIUS * 2, SLAG_POOL_RADIUS * 1.4, 0x9a3412, 0.55)
      .setStrokeStyle(2, 0xfb923c, 0.6)
      .setDepth(4);

    this.slowPools.push({
      x,
      y,
      radius: SLAG_POOL_RADIUS,
      timer: SLAG_POOL_LIFETIME,
      graphic,
    });
  }

  // ============================================================================
  // 2. УПРАВЛЕНИЕ, СТРЕЛЬБА И СИСТЕМА МАНЫ
  // ============================================================================

  private setupInputs(): void {
    if (this.input.keyboard) {
      this.keys = this.input.keyboard.addKeys({
        W: Phaser.Input.Keyboard.KeyCodes.W,
        A: Phaser.Input.Keyboard.KeyCodes.A,
        S: Phaser.Input.Keyboard.KeyCodes.S,
        D: Phaser.Input.Keyboard.KeyCodes.D,
        UP: Phaser.Input.Keyboard.KeyCodes.UP,
        LEFT: Phaser.Input.Keyboard.KeyCodes.LEFT,
        DOWN: Phaser.Input.Keyboard.KeyCodes.DOWN,
        RIGHT: Phaser.Input.Keyboard.KeyCodes.RIGHT,
        SPACE: Phaser.Input.Keyboard.KeyCodes.SPACE,
        SHIFT: Phaser.Input.Keyboard.KeyCodes.SHIFT,
        ESC: Phaser.Input.Keyboard.KeyCodes.ESC,
      }) as typeof this.keys;

      // ESC сначала закрывает верхнее окно (настройки, памятка, книга,
      // испытания, улучшения), и только потом ставит паузу.
      this.input.keyboard.on('keydown-ESC', () => {
        if (closeTopModal()) return;
        this.togglePause();
      });
      // Q — «Вспышка факела». Слушатель висит всегда, но срабатывает
      // только в бою и при полной шкале (см. tryActivateFlash).
      this.input.keyboard.on('keydown-Q', () => this.tryActivateFlash());
      // Shift — рывок: тоже только в бою и при готовности.
      this.input.keyboard.on('keydown-SHIFT', () => this.tryActivateDash());
    }

    this.input.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      if (this.gameState !== 'PLAYING') return;

      // Кнопки HUD стоят ниже полосы HUD и выше зоны стиков: не даём им
      // запускать стик движения или выстрел — срабатывает только сама иконка.
      if (
        this.isFlashButtonAt(pointer.worldX, pointer.worldY) ||
        this.isDashButtonAt(pointer.worldX, pointer.worldY)
      ) {
        return;
      }

      // На телефоне касание — это стик или прицел, а не клик мышью.
      if (this.isTouchDevice) {
        this.beginTouch(pointer);
        return;
      }

      if (pointer.leftButtonDown()) {
        this.tryFireProjectile();
      }
    });

    this.input.on('pointermove', (pointer: Phaser.Input.Pointer) => {
      this.updateTouchPointer(pointer);
    });

    this.input.on('pointerup', (pointer: Phaser.Input.Pointer) => {
      this.endTouchPointer(pointer);
    });

    this.input.on('pointerupoutside', (pointer: Phaser.Input.Pointer) => {
      this.endTouchPointer(pointer);
    });

    // При потере фокуса палец «залипает», поэтому сбрасываем стики.
    this.game.events.on('blur', () => this.resetTouchInput());
    this.game.events.on('hidden', () => this.resetTouchInput());
  }

  // ---------------------------------------------------------- TOUCH-ВВОД
  // Левая половина экрана — стик движения, правая — стик прицела и огня.
  // Верхняя полоса HUD не участвует: там панели и кнопка паузы.

  /** Попадает ли указатель в круг кнопки HUD. */
  private isHudButtonAt(button: HudButton, x: number, y: number): boolean {
    return Phaser.Math.Distance.Between(x, y, button.x, button.y) <= button.hitRadius;
  }

  /** Попадает ли указатель в кнопку вспышки (её место зависит от устройства). */
  private isFlashButtonAt(x: number, y: number): boolean {
    return this.isHudButtonAt(getFlashButton(this.isTouchDevice), x, y);
  }

  /** Попадает ли указатель в кнопку рывка (её место зависит от устройства). */
  private isDashButtonAt(x: number, y: number): boolean {
    return this.isHudButtonAt(getDashButton(this.isTouchDevice), x, y);
  }

  private beginTouch(pointer: Phaser.Input.Pointer): void {
    if (pointer.worldY < TOUCH_CONFIG.HUD_SAFE_HEIGHT) return;
    if (
      this.isFlashButtonAt(pointer.worldX, pointer.worldY) ||
      this.isDashButtonAt(pointer.worldX, pointer.worldY)
    ) {
      return;
    }

    if (pointer.worldX < GAME_CONFIG.WORLD.WIDTH / 2) {
      if (this.touchMovePointerId !== null) return;
      this.touchMovePointerId = pointer.id;
      this.touchMoveOrigin.set(pointer.worldX, pointer.worldY);
      this.touchMove.set(0, 0);
      this.touchMoveSmoothed.set(0, 0);
      this.touchControls?.showMove(pointer.worldX, pointer.worldY);
      return;
    }

    if (this.touchAimPointerId !== null) return;
    this.touchAimPointerId = pointer.id;
    this.touchAimOrigin.set(pointer.worldX, pointer.worldY);
    this.touchAimAngle = null;
    this.touchControls?.showAim(pointer.worldX, pointer.worldY);
  }

  private updateTouchPointer(pointer: Phaser.Input.Pointer): void {
    if (pointer.id === this.touchMovePointerId) {
      const dx = pointer.worldX - this.touchMoveOrigin.x;
      const dy = pointer.worldY - this.touchMoveOrigin.y;
      const distance = Math.hypot(dx, dy);
      const limit = TOUCH_CONFIG.JOYSTICK_RADIUS;
      const scale = distance > limit ? limit / distance : 1;

      this.touchMove.set((dx / limit) * scale, (dy / limit) * scale);
      this.touchControls?.updateMove(dx * scale, dy * scale);
      return;
    }

    if (pointer.id === this.touchAimPointerId) {
      this.updateTouchAim(pointer);
    }
  }

  private updateTouchAim(pointer: Phaser.Input.Pointer): void {
    const dx = pointer.worldX - this.touchAimOrigin.x;
    const dy = pointer.worldY - this.touchAimOrigin.y;
    const distance = Math.hypot(dx, dy);
    const limit = TOUCH_CONFIG.JOYSTICK_RADIUS;
    const scale = distance > limit ? limit / distance : 1;

    this.touchControls?.updateAim(dx * scale, dy * scale);

    // В мёртвой зоне прицел не меняется, огонь не идёт.
    if (distance < limit * TOUCH_CONFIG.AIM_DEADZONE) {
      this.touchAimAngle = null;
      return;
    }

    // Рыцарь смотрит туда, куда ведёт палец; помощь прицела лишь мягко
    // доворачивает угол к ближайшей тени внутри узкого конуса.
    this.touchAimAngle = this.applyAimAssist(Math.atan2(dy, dx));
  }

  /**
   * Слабая доводка прицела на телефоне. Цель выбирается не просто ближайшая,
   * а ближайшая к лучу: иначе помощь тянула бы снаряд в сторону.
   */
  private applyAimAssist(angle: number): number {
    const mode = this.settings.aimAssist;
    if (mode === 'off') return angle;

    const { RANGE, ANGLE, WEAK_STRENGTH, STRONG_STRENGTH } = GAME_CONFIG.AIM_ASSIST;
    let best: EnemyEntity | null = null;
    let bestScore = Infinity;

    for (const enemy of this.enemies) {
      if (enemy.hp <= 0) continue;
      const distance = Phaser.Math.Distance.Between(this.playerX, this.playerY, enemy.x, enemy.y);
      if (distance > RANGE || distance < 1) continue;

      const targetAngle = Phaser.Math.Angle.Between(this.playerX, this.playerY, enemy.x, enemy.y);
      const delta = Math.abs(Phaser.Math.Angle.Wrap(targetAngle - angle));
      if (delta > ANGLE) continue;

      // Чем ближе враг к лучу, тем выгоднее; расстояние — второй критерий.
      const score = distance + delta * 400;
      if (score < bestScore) {
        bestScore = score;
        best = enemy;
      }
    }

    if (!best) return angle;

    const targetAngle = Phaser.Math.Angle.Between(this.playerX, this.playerY, best.x, best.y);
    const delta = Phaser.Math.Angle.Wrap(targetAngle - angle);
    const strength = mode === 'strong' ? STRONG_STRENGTH : WEAK_STRENGTH;
    return angle + delta * strength;
  }

  private endTouchPointer(pointer: Phaser.Input.Pointer): void {
    if (pointer.id === this.touchMovePointerId) {
      this.touchMovePointerId = null;
      this.touchMove.set(0, 0);
      this.touchMoveSmoothed.set(0, 0);
      this.touchControls?.hideMove();
    }

    if (pointer.id === this.touchAimPointerId) {
      this.touchAimPointerId = null;
      this.touchAimAngle = null;
      this.touchControls?.hideAim();
      this.aimGuide.setVisible(false);
    }
  }

  private resetTouchInput(): void {
    this.touchMovePointerId = null;
    this.touchAimPointerId = null;
    this.touchMove.set(0, 0);
    this.touchMoveSmoothed.set(0, 0);
    this.touchAimAngle = null;
    this.touchControls?.hideMove();
    this.touchControls?.hideAim();
    this.aimGuide.setVisible(false);
  }

  /** Текущий ввод движения: левый стик на телефоне или WASD/стрелки. */
  private getMoveInput(): { x: number; y: number } {
    if (this.touchMovePointerId !== null) {
      // Аналоговый стик: сразу за мёртвой зоной рыцарь идёт уверенным шагом,
      // у края — на полной скорости. Линейный рост без провала у центра
      // убирает «стояние на месте» при небольшом сдвиге пальца.
      const magnitude = Math.hypot(
        this.touchMoveSmoothed.x,
        this.touchMoveSmoothed.y
      );
      if (magnitude < TOUCH_CONFIG.DEADZONE) return { x: 0, y: 0 };

      const normalized = Math.min(1, magnitude);
      const t =
        (normalized - TOUCH_CONFIG.DEADZONE) / (1 - TOUCH_CONFIG.DEADZONE);
      const speed =
        TOUCH_CONFIG.MIN_SPEED + (1 - TOUCH_CONFIG.MIN_SPEED) * t;
      const scale = speed / magnitude;
      return {
        x: this.touchMoveSmoothed.x * scale,
        y: this.touchMoveSmoothed.y * scale,
      };
    }

    let x = 0;
    let y = 0;
    if (this.keys.A.isDown || this.keys.LEFT.isDown) x -= 1;
    if (this.keys.D.isDown || this.keys.RIGHT.isDown) x += 1;
    if (this.keys.W.isDown || this.keys.UP.isDown) y -= 1;
    if (this.keys.S.isDown || this.keys.DOWN.isDown) y += 1;

    if (x !== 0 && y !== 0) {
      x *= Math.SQRT1_2;
      y *= Math.SQRT1_2;
    }
    return { x, y };
  }

  /**
   * Рывок: Shift на клавиатуре или кнопка HUD. Направление — куда ведёт ввод
   * движения, без него — в сторону прицела. На короткое время даёт
   * неуязвимость и не суммируется с обычным шагом.
   */
  private tryActivateDash(): void {
    if (this.gameState !== 'PLAYING' || this.dashCooldown > 0 || this.dashTimer > 0) return;

    const input = this.getMoveInput();
    const hasInput = Math.hypot(input.x, input.y) > 0.01;
    // На телефоне палец часто отпускает стик перед нажатием кнопки рывка.
    // В этом случае рывок идёт в последнюю сторону движения, а не в прицел.
    const hasLastMove =
      this.isTouchDevice && (this.lastMoveX !== 0 || this.lastMoveY !== 0);
    const angle = hasInput
      ? Math.atan2(input.y, input.x)
      : hasLastMove
        ? Math.atan2(this.lastMoveY, this.lastMoveX)
        : this.aimAngle;

    this.dashDirX = Math.cos(angle);
    this.dashDirY = Math.sin(angle);
    this.dashTimer = GAME_CONFIG.DASH.DURATION;
    this.dashCooldown = this.getDashCooldownMax();
    this.dashHitEnemies.clear();
    // «Фантом»: рывок снимает замедление и дольше держит неуязвимость.
    let dashInvuln = GAME_CONFIG.DASH.INVULN_DURATION;
    if (this.upgradeBonuses.phantom) {
      this.playerSlowTimer = 0;
      dashInvuln += UPGRADE_SPECIAL_VALUES.PHANTOM_INVULN_BONUS;
    }
    this.invulnTimer = Math.max(this.invulnTimer, dashInvuln);

    playSynth(this, 'dash');
    createDashEffect(this, this.playerX, this.playerY, angle);
  }

  private handlePlayerMovement(dt: number): void {
    // Сглаживаем сырой вектор стика: мелкая дрожь пальца больше не дёргает
    // рыцаря, а отпускание пальца обнуляет вектор мгновенно (см. endTouchPointer).
    if (this.touchMovePointerId !== null) {
      const blend = 1 - Math.exp(-dt / TOUCH_CONFIG.MOVE_SMOOTH_TIME);
      this.touchMoveSmoothed.x += (this.touchMove.x - this.touchMoveSmoothed.x) * blend;
      this.touchMoveSmoothed.y += (this.touchMove.y - this.touchMoveSmoothed.y) * blend;
    } else {
      this.touchMoveSmoothed.set(0, 0);
    }

    const input = this.getMoveInput();
    let vx = input.x;
    let vy = input.y;

    if (Math.hypot(input.x, input.y) > 0.01) {
      this.lastMoveX = input.x;
      this.lastMoveY = input.y;
    }

    const { WIDTH, HEIGHT, PADDING } = GAME_CONFIG.WORLD;

    if (this.dashTimer > 0) {
      // Импульс рывка идёт с постоянной скоростью и не складывается
      // с обычным шагом; остаток кадра после окончания не догоняется.
      const step = Math.min(dt, this.dashTimer);
      const dashSpeed = GAME_CONFIG.DASH.DISTANCE / GAME_CONFIG.DASH.DURATION;

      this.playerX = Phaser.Math.Clamp(
        this.playerX + this.dashDirX * dashSpeed * step,
        PADDING,
        WIDTH - PADDING
      );
      this.playerY = Phaser.Math.Clamp(
        this.playerY + this.dashDirY * dashSpeed * step,
        PADDING,
        HEIGHT - PADDING
      );
      this.dashTimer = Math.max(0, this.dashTimer - step);
      vx = this.dashDirX;
      vy = this.dashDirY;
    } else {
      // Замедление действует в фазе, когда факел погас (см. core/phases.ts).
      // «Лёгкий шаг» добавляет свой множитель поверх фазы.
      const boonSpeed = this.boons.has('LIGHT_STEP')
        ? BOON_EFFECTS.LIGHT_STEP_SPEED_MULTIPLIER
        : 1;
      // Лужа шлаковика и ледяной снаряд жнеца замедляют рыцаря.
      const hazardSlow = this.playerSlowTimer > 0 ? GAME_CONFIG.HAZARDS.SLOW_FACTOR : 1;
      const classSpeed = GUARD_CLASSES[this.runClass].speedMultiplier;
      const speed =
        GAME_CONFIG.PLAYER.SPEED *
        PHASES[this.currentPhase].playerSpeedFactor *
        boonSpeed *
        hazardSlow *
        classSpeed *
        this.upgradeBonuses.moveSpeedMultiplier;

      this.playerX = Phaser.Math.Clamp(this.playerX + vx * speed * dt, PADDING, WIDTH - PADDING);
      this.playerY = Phaser.Math.Clamp(this.playerY + vy * speed * dt, PADDING, HEIGHT - PADDING);
    }

    this.player.setPosition(this.playerX, this.playerY);
    this.playerVisual.shadow.setPosition(this.playerX + 2, this.playerY + 13);
    this.ambientGlow.setPosition(this.playerX, this.playerY);

    this.updateFigureAnimation(dt, vx, vy);

    if (this.touchAimPointerId !== null && this.touchAimAngle !== null) {
      this.aimAngle = this.touchAimAngle;
    } else if (!this.isTouchDevice) {
      const pointer = this.input.activePointer;
      this.aimAngle = Phaser.Math.Angle.Between(this.playerX, this.playerY, pointer.worldX, pointer.worldY);
    }

    this.player.setRotation(this.aimAngle);
    this.updateAimGuide();
  }

  /** Пунктирная линия от рыцаря по текущему углу прицела на телефоне. */
  private updateAimGuide(): void {
    if (!this.isTouchDevice || this.touchAimPointerId === null || this.touchAimAngle === null) {
      this.aimGuide.setVisible(false);
      return;
    }

    const length = TOUCH_CONFIG.AIM_GUIDE_LENGTH;
    const startX = this.playerX + Math.cos(this.aimAngle) * (GAME_CONFIG.PLAYER.RADIUS + 10);
    const startY = this.playerY + Math.sin(this.aimAngle) * (GAME_CONFIG.PLAYER.RADIUS + 10);
    const endX = startX + Math.cos(this.aimAngle) * length;
    const endY = startY + Math.sin(this.aimAngle) * length;

    this.aimGuide.clear();
    this.aimGuide.lineStyle(2, 0x7dd3fc, 0.3);

    // Пунктир из коротких отрезков: линия не закрывает тени и читается как
    // подсказка, а не как луч урона.
    const segments = 5;
    for (let i = 0; i < segments; i += 1) {
      const from = i / segments;
      const to = from + 0.5 / segments;
      this.aimGuide.lineBetween(
        startX + (endX - startX) * from,
        startY + (endY - startY) * from,
        startX + (endX - startX) * to,
        startY + (endY - startY) * to
      );
    }

    const arrow = 8;
    this.aimGuide.lineStyle(2, 0x7dd3fc, 0.5);
    this.aimGuide.lineBetween(
      endX,
      endY,
      endX - Math.cos(this.aimAngle - 0.5) * arrow,
      endY - Math.sin(this.aimAngle - 0.5) * arrow
    );
    this.aimGuide.lineBetween(
      endX,
      endY,
      endX - Math.cos(this.aimAngle + 0.5) * arrow,
      endY - Math.sin(this.aimAngle + 0.5) * arrow
    );

    this.aimGuide.setVisible(true);
  }

  /**
   * Многослойная глубина: туман и передняя пыль смещаются вслед за игроком.
   * Смещение ограничено, чтобы на краях арены не появлялись швы.
   */
  private updateParallax(): void {
    const { WIDTH } = GAME_CONFIG.WORLD;
    const offset = this.playerX - WIDTH / 2;

    for (const layer of this.environment.parallax) {
      layer.container.x = Phaser.Math.Clamp(offset * layer.factor, -14, 14);
    }
  }

  /**
   * Живая фигура рыцаря: при движении корпус подпрыгивает, шагает вбок,
   * сжимается на приземлении и наклоняется в сторону шага. Руки качаются
   * в противофазе, тень реагирует на подскок. В покое — медленное дыхание.
   */
  private updateFigureAnimation(dt: number, vx: number, vy: number): void {
    const figure = this.playerVisual.figure;
    const shadow = this.playerVisual.shadow;
    const moving = vx !== 0 || vy !== 0;
    this.figureAnimTime += dt;

    // Отдача живёт отдельно от шага и гаснет за доли секунды.
    const recoil = this.shotRecoil > 0 ? this.shotRecoil / SHOT_RECOIL_DURATION : 0;
    this.shotRecoil = Math.max(0, this.shotRecoil - dt);

    let localX = 0;
    let localY = 0;
    let rotation = 0;
    let scaleX = 1;
    let scaleY = 1;
    let hop = 0;

    if (moving) {
      const moveAmount = Math.min(1, Math.hypot(vx, vy));
      const phase =
        this.figureAnimTime *
        Math.PI *
        2 *
        (WALK_CYCLE_HZ + moveAmount * WALK_CYCLE_GAIN);
      const bob = Math.sin(phase);
      const side = Math.cos(phase) * WALK_SIDE_AMPLITUDE;

      // Подскок и боковой шаг считаем в мировых осях: контейнер повёрнут к прицелу.
      const cos = Math.cos(this.aimAngle);
      const sin = Math.sin(this.aimAngle);
      localX = side * cos + bob * WALK_BOB_AMPLITUDE * sin;
      localY = -side * sin + bob * WALK_BOB_AMPLITUDE * cos;

      // Плечи покачиваются, корпус наклоняется в сторону движения.
      rotation = Math.cos(phase) * WALK_SWAY_AMPLITUDE;
      const moveAngle = Math.atan2(vy, vx);
      rotation += Phaser.Math.Angle.Wrap(moveAngle - this.aimAngle) * WALK_LEAN_FACTOR;

      // Сжатие на «приземлении» и растяжение в верхней точке.
      scaleX = 1 - bob * WALK_SQUASH;
      scaleY = 1 + bob * WALK_SQUASH;

      // Руки качаются в противофазе: в верхней точке шага проходят рядом.
      const swing = Math.cos(phase) * ARM_SWING_AMPLITUDE;
      this.playerVisual.armLeft.x = swing;
      this.playerVisual.armRight.x = -swing;

      hop = (bob + 1) / 2;

      this.stepDustTimer -= dt;
      if (this.stepDustTimer <= 0) {
        this.stepDustTimer = STEP_DUST_INTERVAL;
        this.spawnStepDust();
      }
    } else {
      this.stepDustTimer = 0;

      // Дыхание — вертикально на экране, поэтому тоже переводим в локальные оси.
      const breath =
        Math.sin(this.figureAnimTime * Math.PI * 2 * 0.35) * IDLE_BREATH_AMPLITUDE;
      const cos = Math.cos(this.aimAngle);
      const sin = Math.sin(this.aimAngle);
      localX = breath * sin;
      localY = breath * cos;

      rotation = Phaser.Math.Linear(figure.rotation, 0, Math.min(1, dt * 8));
      this.playerVisual.armLeft.x = Phaser.Math.Linear(
        this.playerVisual.armLeft.x,
        0,
        Math.min(1, dt * 8)
      );
      this.playerVisual.armRight.x = Phaser.Math.Linear(
        this.playerVisual.armRight.x,
        0,
        Math.min(1, dt * 8)
      );
      scaleX = Phaser.Math.Linear(figure.scaleX, 1, Math.min(1, dt * 10));
      scaleY = Phaser.Math.Linear(figure.scaleY, 1, Math.min(1, dt * 10));
    }

    // Отдача: короткий кик назад по локальной оси взгляда.
    localX -= recoil * SHOT_RECOIL_DISTANCE;
    rotation -= recoil * SHOT_RECOIL_TILT;

    figure.x = localX;
    figure.y = localY;
    figure.rotation = rotation;
    figure.setScale(scaleX, scaleY);

    // Тень сжимается и бледнеет, когда рыцарь выше всего над полом.
    shadow.setScale(1 - hop * 0.08);
    shadow.setAlpha(0.38 - hop * 0.08);
  }

  /** Облачко пыли под ногами: маленький круг растёт и растворяется. */
  private spawnStepDust(): void {
    const dust = this.add
      .circle(this.playerX, this.playerY + 14, 6, 0x94a3b8, 0.35)
      .setDepth(11.5);

    this.tweens.add({
      targets: dust,
      y: dust.y + 8,
      scale: 1.9,
      alpha: 0,
      duration: 420,
      ease: 'Quad.easeOut',
      onComplete: () => dust.destroy(),
    });
  }

  private handleShooting(dt: number): void {
    if (this.fireCooldown > 0) {
      this.fireCooldown = Math.max(0, this.fireCooldown - dt);
    }

    this.cooldownArc.clear();
    if (this.fireCooldown > 0) {
      const progress = 1 - this.fireCooldown / this.getFireCooldown();
      this.cooldownArc.lineStyle(2.5, 0x38bdf8, 0.8);
      this.cooldownArc.beginPath();
      this.cooldownArc.arc(
        this.playerX,
        this.playerY,
        24,
        -Math.PI / 2,
        -Math.PI / 2 + Math.PI * 2 * progress,
        false
      );
      this.cooldownArc.strokePath();
    }

    const pointer = this.input.activePointer;
    const pointerFire = !pointer.wasTouch && pointer.leftButtonDown();
    // Стреляем, только когда стик прицела выведен за мёртвую зону.
    const touchFire = this.isTouchDevice && this.touchAimAngle !== null;
    if ((this.keys.SPACE.isDown || pointerFire || touchFire) && this.fireCooldown <= 0) {
      this.tryFireProjectile();
    }
  }

  /** Перезарядка с учётом улучшения «Быстрая рука» и дара «Скорое пламя». */
  private getFireCooldown(): number {
    const base = GAME_CONFIG.COMBAT.FIRE_COOLDOWN * this.cooldownMultiplier;
    return this.boons.has('RAPID_FIRE')
      ? base * BOON_EFFECTS.RAPID_FIRE_COOLDOWN_MULTIPLIER
      : base;
  }

  private tryFireProjectile(): void {
    if (this.fireCooldown > 0) return;

    if (this.mana < GAME_CONFIG.COMBAT.SHOT_MANA_COST) {
      this.fireCooldown = 0.25;
      playSynth(this, 'noMana');
      showFloatingText(this, this.playerX, this.playerY - 28, 'Недостаточно маны!', '#38bdf8');
      return;
    }

    this.mana -= GAME_CONFIG.COMBAT.SHOT_MANA_COST;
    this.fireCooldown = this.getFireCooldown();
    this.shotsFired++;
    this.shotRecoil = SHOT_RECOIL_DURATION;
    playSynth(this, 'shot');

    this.spawnPlayerProjectile(this.aimAngle);

    // «Раздвоенный луч»: второй снаряд летит чуть вбок.
    if (this.boons.has('DOUBLE_SHOT')) {
      this.spawnPlayerProjectile(this.aimAngle + 0.13);
    }

    // «Двойная искра»: каждый 4-й выстрел выпускает второй снаряд под углом.
    if (
      this.upgradeBonuses.doubleSpark &&
      this.shotsFired % UPGRADE_SPECIAL_VALUES.DOUBLE_SPARK_EVERY === 0
    ) {
      this.spawnPlayerProjectile(this.aimAngle - UPGRADE_SPECIAL_VALUES.DOUBLE_SPARK_ANGLE);
    }
  }

  private spawnPlayerProjectile(angle: number): void {
    const { PROJECTILE_SPEED, PROJECTILE_LIFE, PROJECTILE_RADIUS } = GAME_CONFIG.COMBAT;
    const spawnX = this.playerX + Math.cos(angle) * 26;
    const spawnY = this.playerY + Math.sin(angle) * 26;

    const container = this.add.container(spawnX, spawnY).setDepth(25);
    const halo = this.add
      .circle(0, 0, PROJECTILE_RADIUS + 10, 0x38bdf8, 0.22)
      .setBlendMode(Phaser.BlendModes.ADD);
    const outerGlow = this.add.circle(0, 0, PROJECTILE_RADIUS + 4, 0x0284c7, 0.45);
    const core = this.add.circle(0, 0, PROJECTILE_RADIUS, 0xe0f2fe).setStrokeStyle(2, 0x38bdf8);
    container.add([halo, outerGlow, core]);

    createShotFlash(this, spawnX, spawnY);

    this.projectiles.push({
      container,
      x: spawnX,
      y: spawnY,
      vx: Math.cos(angle) * PROJECTILE_SPEED,
      vy: Math.sin(angle) * PROJECTILE_SPEED,
      life: PROJECTILE_LIFE,
      pierce: this.boons.has('PIERCE') ? 1 : 0,
      damage:
        GAME_CONFIG.COMBAT.PROJECTILE_DAMAGE +
        GUARD_CLASSES[this.runClass].damageBonus +
        this.upgradeBonuses.emberDamage +
        (this.boons.has('HOT_SHOT') ? BOON_EFFECTS.HOT_SHOT_DAMAGE : 0),
    });
  }

  private updateProjectiles(dt: number): void {
    const { WIDTH, HEIGHT } = GAME_CONFIG.WORLD;

    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.life -= dt;
      p.container.setPosition(p.x, p.y);

      if (Math.random() < 0.45) {
        const spark = this.add.circle(p.x, p.y, 3, 0x38bdf8, 0.7).setDepth(18);
        this.tweens.add({
          targets: spark,
          alpha: 0,
          scale: 0,
          duration: 160,
          onComplete: () => spark.destroy(),
        });
      }

      // «Разломы»: снаряд гаснет о печать и снимает с неё прочность.
      let hitSeal = false;
      if (this.ritual?.kind === 'SEALS') {
        for (const seal of this.ritual.seals) {
          if (seal.destroyed || seal.hp <= 0) continue;
          const hitDist = RITUAL_VALUES.SEAL_RADIUS + GAME_CONFIG.COMBAT.PROJECTILE_RADIUS;
          if (Phaser.Math.Distance.Between(seal.x, seal.y, p.x, p.y) > hitDist) continue;
          seal.hp = Math.max(0, seal.hp - p.damage);
          const maxWidth = (seal.hpBar.getData('maxWidth') as number | undefined) ?? 54;
          seal.hpBar.width = (seal.hp / seal.maxHp) * maxWidth;
          createHitSpark(this, p.x, p.y);
          p.container.destroy();
          this.projectiles.splice(i, 1);
          hitSeal = true;
          break;
        }
      }
      if (hitSeal) continue;

      if (p.life <= 0 || p.x < 18 || p.x > WIDTH - 18 || p.y < 18 || p.y > HEIGHT - 18) {
        p.container.destroy();
        this.projectiles.splice(i, 1);
      }
    }
  }

  // ============================================================================
  // 3. КРИСТАЛЛЫ МАНЫ
  // ============================================================================

  private spawnManaOrb(x: number, y: number, value: number): void {
    const container = this.add.container(x, y).setDepth(14);

    const aura = this.add.circle(0, 0, 16, 0x38bdf8, 0.18).setBlendMode(Phaser.BlendModes.ADD);
    const diamond = this.add.rectangle(0, 0, 10, 10, 0x38bdf8)
      .setRotation(Math.PI / 4)
      .setStrokeStyle(1.5, 0xe0f2fe);

    container.add([aura, diamond]);

    this.tweens.add({
      targets: diamond,
      rotation: Math.PI / 4 + Math.PI * 2,
      duration: 4200,
      repeat: -1,
    });

    this.manaOrbs.push({
      container,
      x,
      y,
      value,
      life: GAME_CONFIG.MANA_ORB.LIFETIME,
    });
  }

  private updateManaOrbs(dt: number, time: number): void {
    const { MAGNET_RADIUS, PICKUP_RADIUS, MAGNET_SPEED } = GAME_CONFIG.MANA_ORB;
    const magnetRadius = this.boons.has('WIDE_GATHER')
      ? MAGNET_RADIUS * BOON_EFFECTS.WIDE_GATHER_MAGNET_MULTIPLIER
      : MAGNET_RADIUS;

    for (let i = this.manaOrbs.length - 1; i >= 0; i--) {
      const orb = this.manaOrbs[i];
      orb.life -= dt;
      orb.container.setScale(0.9 + Math.sin(time * 0.01 + i) * 0.15);

      const dist = Phaser.Math.Distance.Between(orb.x, orb.y, this.playerX, this.playerY);

      if (dist < magnetRadius) {
        const angle = Phaser.Math.Angle.Between(orb.x, orb.y, this.playerX, this.playerY);
        orb.x += Math.cos(angle) * MAGNET_SPEED * dt;
        orb.y += Math.sin(angle) * MAGNET_SPEED * dt;
        orb.container.setPosition(orb.x, orb.y);
      }

      if (dist < PICKUP_RADIUS) {
        this.mana = Math.min(GAME_CONFIG.COMBAT.MAX_MANA, this.mana + orb.value);
        this.manaCollected += orb.value;
        // «Эфирный шаг»: кристалл маны сокращает перезарядку рывка.
        if (this.upgradeBonuses.etherealStep) {
          this.dashCooldown = Math.max(
            0,
            this.dashCooldown - UPGRADE_SPECIAL_VALUES.ETHEREAL_STEP_DASH_REFUND
          );
        }
        playSynth(this, 'pickup');
        showFloatingText(this, this.playerX, this.playerY - 24, `+${orb.value} Маны`, '#38bdf8');
        orb.container.destroy();
        this.manaOrbs.splice(i, 1);
        continue;
      }

      if (orb.life <= 0) {
        orb.container.destroy();
        this.manaOrbs.splice(i, 1);
      }
    }
  }

  // ============================================================================
  // 4. ВОЛНЫ
  // ============================================================================

  private updateWaves(dt: number): void {
    if (this.waveTransitionTimer > 0) {
      this.waveTransitionTimer -= dt;
      if (this.waveTransitionTimer <= 0) {
        this.beginWave(this.waveIndex + 1);
      }
      return;
    }

    if (!this.waveActive) return;

    const wave = this.level.waves[this.waveIndex];
    if (!wave) return;

    // Боссовая волна заканчивается смертью босса в updateEnemies,
    // а до тех пор из разломов продолжает лезть свита.
    if (wave.boss) {
      this.updateBossAdds(dt, wave);
      return;
    }

    if (this.ritual) {
      this.updateRitual(dt);
      return;
    }

    if (this.waveSpawned < this.getWaveSpawnCount(wave)) {
      this.waveSpawnTimer -= dt;

      if (this.waveSpawnTimer <= 0 && this.enemies.length < this.getWaveMaxAlive(wave)) {
        const guaranteed = this.guaranteedQueue.shift();
        const type = guaranteed ?? this.pickWaveEnemy(wave);
        this.spawnEnemy(type);
        this.waveSpawned++;
        this.waveSpawnTimer = wave.spawnInterval;
      }
    }

    if (this.waveSpawned >= this.getWaveSpawnCount(wave) && this.enemies.length === 0) {
      this.completeWave();
    }
  }

  /** Сколько врагов в волне: испытание «Теснота» добавляет четверть. */
  private getWaveSpawnCount(wave: WaveConfig): number {
    return Math.ceil(wave.spawnCount * this.trialEffects.spawnMultiplier);
  }

  /** Предел одновременно живых врагов с учётом «Тесноты». */
  private getWaveMaxAlive(wave: WaveConfig): number {
    return wave.maxAlive + this.trialEffects.maxAliveBonus;
  }

  /** Свита босса: не больше maxAlive живых мобов, новые появляются по таймеру. */
  private updateBossAdds(dt: number, wave: WaveConfig): void {
    const adds = wave.adds;
    if (!adds || !this.enemies.some((e) => e.isBoss)) return;

    const alive = this.enemies.filter((e) => !e.isBoss).length;
    const maxAlive = adds.maxAlive + this.depthEffects.bossAddsBonus;
    this.bossAddsTimer -= dt;

    if (this.bossAddsTimer > 0 || alive >= maxAlive) return;

    this.spawnEnemy(this.pickWeightedEnemy(adds.weights));
    this.bossAddsTimer = adds.spawnInterval;
  }

  private pickWaveEnemy(wave: WaveConfig): EnemyTypeKey {
    return this.pickWeightedEnemy(wave.weights);
  }

  private pickWeightedEnemy(
    weights: Partial<Record<EnemyTypeKey, number>> | undefined
  ): EnemyTypeKey {
    const entries = Object.entries(weights ?? {}) as [EnemyTypeKey, number][];
    const totalWeight = entries.reduce((sum, [, weight]) => sum + weight, 0);
    if (totalWeight <= 0) return 'SWARMER';

    let roll = Phaser.Math.Between(1, totalWeight);
    for (const [key, weight] of entries) {
      if (roll <= weight) return key;
      roll -= weight;
    }
    return 'SWARMER';
  }

  private beginWave(index: number): void {
    const wave = this.level.waves[index];
    if (!wave) return;

    this.waveIndex = index;

    // Метрика: первый заход на этаж и выход босса.
    const floorIndex = getFloorIndex(this.level, index);
    const floor = floorIndex + 1;
    if (floor > this.maxFloorReached) {
      this.maxFloorReached = floor;
      if (floor > 1) {
        playSynth(this, 'floor');
        track('floor_reached', {
          // Числовые параметры Метрика суммирует, а строковые считает
          // по значениям — для «сколько дошли до этажа II/III» нужна строка.
          floor: String(floor),
          location: String(this.levelIndex + 1),
          attempt: this.runAttempt,
        });
      }
    }
    if (wave.boss) {
      track('boss_reached', {
        location: String(this.levelIndex + 1),
        attempt: this.runAttempt,
      });
    }

    this.waveSpawned = 0;
    this.waveSpawnTimer = 1;
    this.waveTransitionTimer = 0;
    this.waveActive = true;
    this.guaranteedQueue = [...(wave.guaranteed ?? [])];
    this.bossAddsTimer = wave.adds?.startDelay ?? 0;

    const ritualKind =
      !wave.boss && isFloorEnd(this.level, index)
        ? getRitualKind(this.levelIndex, floorIndex)
        : null;
    const detail = ritualKind
      ? RITUALS[ritualKind].description
      : wave.boss
        ? 'Хранитель крипты вышел на охоту · не дайте факелу погаснуть'
        : `${this.getWaveSpawnCount(wave)} теней · не дайте факелу погаснуть`;
    showWaveNotice(
      this,
      index + 1,
      this.level.waves.length,
      ritualKind ? RITUALS[ritualKind].name : wave.name,
      detail
    );

    if (ritualKind) {
      this.startRitual(ritualKind, wave, floorIndex);
      return;
    }

    if (wave.boss) {
      this.spawnBoss(wave.boss);
      for (const escort of wave.escorts ?? []) {
        const count = escort.count + this.depthEffects.bossEscortBonus;
        for (let i = 0; i < count; i++) {
          this.spawnEnemy(escort.type);
        }
      }
    }
  }

  // ------------------------------------------------------------------ РИТУАЛЫ

  /** Запускает особую цель последней волны этажа вместо обычной зачистки. */
  private startRitual(kind: RitualKind, wave: WaveConfig, floorIndex: number): void {
    this.clearRitual();
    const ritual: RitualState = {
      kind,
      floorIndex,
      wave,
      spawnTimer: 0.8,
      braziers: [],
      litCount: 0,
      seals: [],
      embers: [],
      collectedEmbers: 0,
      target: null,
      targetMarker: null,
      escortTimer: RITUAL_VALUES.HUNT_ESCORT_RESPAWN_INTERVAL,
      timeLeft: RITUAL_VALUES.SURVIVAL_DURATION,
      duration: RITUAL_VALUES.SURVIVAL_DURATION,
    };
    this.ritual = ritual;

    track('ritual_start', {
      kind,
      location: String(this.levelIndex + 1),
      floor: String(floorIndex + 1),
      attempt: this.runAttempt,
      depth: this.runDepth,
    });

    if (kind === 'BRAZIERS') {
      this.createBraziers(ritual);
      return;
    }

    if (kind === 'SEALS') {
      this.createSeals(ritual);
      return;
    }

    if (kind === 'EMBERS') {
      // «Угли»: тени лезут постоянно, а цель — собрать угли с убитых.
      ritual.spawnTimer = 0.6;
      return;
    }

    if (kind === 'HUNT') {
      const eliteIndex =
        (this.levelIndex + floorIndex) % RITUAL_HUNT_ELITES.length;
      const target = this.spawnEnemy(RITUAL_HUNT_ELITES[eliteIndex]);
      ritual.target = target;
      ritual.targetMarker = this.add
        .circle(target.x, target.y, target.config.radius + 12, 0x000000, 0)
        .setStrokeStyle(3, 0xef4444, 0.9)
        .setDepth(22)
        .setBlendMode(Phaser.BlendModes.ADD);
      for (let i = 0; i < RITUAL_VALUES.HUNT_INITIAL_ESCORTS; i++) {
        this.spawnEnemy(this.pickWeightedEnemy(wave.weights));
      }
      return;
    }

    // «Натиск»: тени лезут с ускоренным спавном, пока не выйдет время.
    ritual.spawnTimer = 0.5;
  }

  private createBraziers(ritual: RitualState): void {
    const positions = RITUAL_VALUES.BRAZIER_POSITIONS;
    for (let i = 0; i < RITUAL_VALUES.BRAZIER_COUNT; i++) {
      const position = positions[i % positions.length];
      const container = this.add.container(position.x, position.y).setDepth(21);
      const ring = this.add
        .circle(0, 0, RITUAL_VALUES.BRAZIER_RADIUS, 0x000000, 0)
        .setStrokeStyle(2, 0xfbbf24, 0.32);
      const base = this.add
        .circle(0, 0, 14, 0x1e293b, 1)
        .setStrokeStyle(2, 0x94a3b8, 0.9);
      const inner = this.add.circle(0, 0, 7, 0x0f172a, 1);
      const flame = this.add
        .circle(0, 0, 11, 0xfbbf24, 0)
        .setBlendMode(Phaser.BlendModes.ADD);
      const progressGraphics = this.add.graphics();
      const label = this.add
        .text(0, -RITUAL_VALUES.BRAZIER_RADIUS - 14, `ЖАРОВНЯ ${i + 1}`, {
          fontFamily: UI_FONT.body,
          fontSize: '9px',
          fontStyle: 'bold',
          color: '#f0c674',
          letterSpacing: 1,
        })
        .setOrigin(0.5);
      container.add([ring, base, inner, flame, progressGraphics, label]);

      ritual.braziers.push({
        x: position.x,
        y: position.y,
        lit: false,
        progress: 0,
        container,
        ring,
        base,
        flame,
        progressGraphics,
      });
    }
  }

  private createSeals(ritual: RitualState): void {
    const positions = RITUAL_VALUES.SEAL_POSITIONS;
    const maxHp = Math.max(
      1,
      Math.ceil(RITUAL_VALUES.SEAL_HP * this.depthEffects.hpMultiplier)
    );
    for (let i = 0; i < RITUAL_VALUES.SEAL_COUNT; i++) {
      const position = positions[i % positions.length];
      const container = this.add.container(position.x, position.y).setDepth(21);
      const aura = this.add
        .circle(0, 0, RITUAL_VALUES.SEAL_RADIUS + 12, 0x7c3aed, 0.16)
        .setBlendMode(Phaser.BlendModes.ADD);
      const ring = this.add
        .circle(0, 0, RITUAL_VALUES.SEAL_RADIUS, 0x000000, 0)
        .setStrokeStyle(3, 0xc084fc, 0.9);
      const core = this.add
        .circle(0, 0, 13, 0x2e1065, 1)
        .setStrokeStyle(2, 0xe9d5ff, 0.95);
      const inner = this.add.circle(0, 0, 5, 0xe9d5ff, 0.7);
      const barWidth = 54;
      const hpBarBack = this.add
        .rectangle(0, RITUAL_VALUES.SEAL_RADIUS + 14, barWidth + 4, 8, 0x1e293b, 0.95)
        .setOrigin(0.5)
        .setStrokeStyle(1, 0x94a3b8, 0.7);
      const hpBar = this.add
        .rectangle(
          -barWidth / 2,
          RITUAL_VALUES.SEAL_RADIUS + 14,
          barWidth,
          5,
          0xc084fc,
          1
        )
        .setOrigin(0, 0.5);
      hpBar.setData('maxWidth', barWidth);
      const label = this.add
        .text(0, -RITUAL_VALUES.SEAL_RADIUS - 14, `РАЗЛОМ ${i + 1}`, {
          fontFamily: UI_FONT.body,
          fontSize: '9px',
          fontStyle: 'bold',
          color: '#d8b4fe',
          letterSpacing: 1,
        })
        .setOrigin(0.5);
      container.add([aura, ring, core, inner, hpBarBack, hpBar, label]);

      ritual.seals.push({
        x: position.x,
        y: position.y,
        hp: maxHp,
        maxHp,
        destroyed: false,
        container,
        hpBar,
      });
    }
  }

  /** Роняет уголь «Углей» в точку гибели врага. */
  private spawnRitualEmber(x: number, y: number): void {
    const ritual = this.ritual;
    if (!ritual || ritual.kind !== 'EMBERS') return;

    const container = this.add.container(x, y).setDepth(20);
    const glow = this.add
      .circle(0, 0, 14, 0xf97316, 0.22)
      .setBlendMode(Phaser.BlendModes.ADD);
    const diamond = this.add
      .rectangle(0, 0, 9, 9, 0xfb923c)
      .setRotation(Math.PI / 4)
      .setStrokeStyle(1.5, 0xfff7ed, 0.95);
    container.add([glow, diamond]);
    ritual.embers.push({
      x,
      y,
      life: RITUAL_VALUES.EMBER_LIFETIME,
      container,
    });
  }

  private redrawBrazierProgress(b: BrazierNode): void {
    b.progressGraphics.clear();
    if (b.lit || b.progress <= 0) return;
    b.progressGraphics.lineStyle(4, 0xfbbf24, 0.95);
    b.progressGraphics.beginPath();
    b.progressGraphics.arc(
      0,
      0,
      RITUAL_VALUES.BRAZIER_RADIUS - 4,
      -Math.PI / 2,
      -Math.PI / 2 + Math.PI * 2 * b.progress,
      false
    );
    b.progressGraphics.strokePath();
  }

  private lightBrazier(ritual: RitualState, b: BrazierNode): void {
    b.lit = true;
    b.progress = 1;
    ritual.litCount += 1;
    b.flame.setAlpha(1);
    b.base.setFillStyle(0xf97316, 1).setStrokeStyle(2, 0xfbbf24, 1);
    b.ring.setStrokeStyle(2, 0xfbbf24, 0.75);
    this.redrawBrazierProgress(b);
    playSynth(this, 'pickup');
    showFloatingText(
      this,
      b.x,
      b.y - RITUAL_VALUES.BRAZIER_RADIUS - 24,
      `Жаровня ${ritual.litCount}/${RITUAL_VALUES.BRAZIER_COUNT}`,
      '#fbbf24'
    );
  }

  private updateRitual(dt: number): void {
    const ritual = this.ritual;
    if (!ritual) return;

    if (ritual.kind === 'BRAZIERS') {
      this.updateRitualSpawns(ritual, dt, 1, 0);

      for (const b of ritual.braziers) {
        if (b.lit) continue;
        const dist = Phaser.Math.Distance.Between(b.x, b.y, this.playerX, this.playerY);
        if (dist <= RITUAL_VALUES.BRAZIER_RADIUS) {
          b.progress = Math.min(
            1,
            b.progress + dt / RITUAL_VALUES.BRAZIER_LIGHT_TIME
          );
          if (b.progress >= 1) {
            this.lightBrazier(ritual, b);
          } else {
            this.redrawBrazierProgress(b);
          }
        } else if (b.progress > 0) {
          b.progress = 0;
          this.redrawBrazierProgress(b);
        }
      }

      if (ritual.litCount >= RITUAL_VALUES.BRAZIER_COUNT) {
        this.finishRitual();
      }
      return;
    }

    if (ritual.kind === 'SEALS') {
      this.updateRitualSpawns(
        ritual,
        dt,
        RITUAL_VALUES.SEAL_SPAWN_INTERVAL_MULTIPLIER,
        RITUAL_VALUES.SEAL_EXTRA_MAX_ALIVE
      );

      let allDestroyed = true;
      for (const seal of ritual.seals) {
        if (!seal.destroyed && seal.hp <= 0) {
          seal.destroyed = true;
          createDeathEffect(this, seal.x, seal.y, 0xc084fc, 1.3);
          seal.container.destroy(true);
          playSynth(this, 'kill');
          showFloatingText(this, seal.x, seal.y - 34, 'Разлом закрыт', '#d8b4fe');
        }
        if (!seal.destroyed) allDestroyed = false;
      }

      if (allDestroyed) {
        this.finishRitual();
      }
      return;
    }

    if (ritual.kind === 'EMBERS') {
      this.updateRitualSpawns(ritual, dt, 1, 0);

      for (let i = ritual.embers.length - 1; i >= 0; i--) {
        const ember = ritual.embers[i];
        ember.life -= dt;
        ember.container.setScale(1 + Math.sin(this.time.now * 0.008 + i) * 0.14);

        const dist = Phaser.Math.Distance.Between(
          ember.x,
          ember.y,
          this.playerX,
          this.playerY
        );
        if (dist <= RITUAL_VALUES.EMBER_PICKUP_RADIUS) {
          ritual.collectedEmbers += 1;
          playSynth(this, 'pickup');
          showFloatingText(
            this,
            ember.x,
            ember.y - 18,
            `Уголь ${ritual.collectedEmbers}/${RITUAL_VALUES.EMBER_COUNT}`,
            '#fb923c'
          );
          ember.container.destroy();
          ritual.embers.splice(i, 1);
          if (ritual.collectedEmbers >= RITUAL_VALUES.EMBER_COUNT) {
            this.finishRitual();
            return;
          }
          continue;
        }

        if (ember.life <= 0) {
          ember.container.destroy();
          ritual.embers.splice(i, 1);
        }
      }
      return;
    }

    if (ritual.kind === 'HUNT') {
      const target = ritual.target;
      if (!target || !this.enemies.includes(target)) {
        this.finishRitual();
        return;
      }

      if (ritual.targetMarker) {
        const pulse = 1 + Math.sin(this.time.now * 0.006) * 0.08;
        ritual.targetMarker
          .setPosition(target.x, target.y)
          .setScale(pulse)
          .setAlpha(0.65 + Math.sin(this.time.now * 0.009) * 0.25);
      }

      ritual.escortTimer -= dt;
      const escorts = this.enemies.length - 1;
      if (
        ritual.escortTimer <= 0 &&
        escorts < RITUAL_VALUES.HUNT_ESCORT_COUNT
      ) {
        this.spawnEnemy(this.pickWeightedEnemy(ritual.wave.weights));
        ritual.escortTimer = RITUAL_VALUES.HUNT_ESCORT_RESPAWN_INTERVAL;
      }
      return;
    }

    // «Натиск»: спавн ускорен, факел тускнеет к концу испытания.
    ritual.timeLeft = Math.max(0, ritual.timeLeft - dt);
    this.updateRitualSpawns(
      ritual,
      dt,
      RITUAL_VALUES.SURVIVAL_SPAWN_INTERVAL_MULTIPLIER,
      RITUAL_VALUES.SURVIVAL_EXTRA_MAX_ALIVE
    );
    if (ritual.timeLeft <= 0) {
      this.finishRitual();
      return;
    }
    this.applyCurrentPhase();
  }

  private updateRitualSpawns(
    ritual: RitualState,
    dt: number,
    intervalMultiplier: number,
    extraMaxAlive: number
  ): void {
    ritual.spawnTimer -= dt;
    if (ritual.spawnTimer > 0) return;

    const maxAlive = this.getWaveMaxAlive(ritual.wave) + extraMaxAlive;
    if (this.enemies.length >= maxAlive) return;

    const guaranteed = this.guaranteedQueue.shift();
    const type = guaranteed ?? this.pickWeightedEnemy(ritual.wave.weights);
    this.spawnEnemy(type);
    ritual.spawnTimer = Math.max(
      0.15,
      ritual.wave.spawnInterval * intervalMultiplier
    );
  }

  /** Завершает ритуал, выжигает остатки теней и открывает выбор дара. */
  private finishRitual(): void {
    const ritual = this.ritual;
    if (!ritual) return;

    if (ritual.kind === 'SURVIVAL') {
      playSynth(this, 'flash');
      createFlashEffect(this, this.playerX, this.playerY);
    } else {
      playSynth(this, 'floor');
    }

    track('ritual_end', {
      kind: ritual.kind,
      location: String(this.levelIndex + 1),
      floor: String(ritual.floorIndex + 1),
      attempt: this.runAttempt,
      depth: this.runDepth,
    });

    for (const e of this.enemies) {
      createDeathEffect(
        this,
        e.x,
        e.y,
        e.config.strokeColor,
        e.config.elite ? 1.5 : 1
      );
      e.container.destroy();
      e.hpBar?.destroy();
      e.hpBarBack?.destroy();
    }
    this.enemies = [];

    this.clearRitual();
    this.applyCurrentPhase();
    this.completeWave();
  }

  private clearRitual(): void {
    if (!this.ritual) return;
    for (const b of this.ritual.braziers) {
      b.container.destroy(true);
    }
    for (const seal of this.ritual.seals) {
      if (!seal.destroyed) seal.container.destroy(true);
    }
    for (const ember of this.ritual.embers) {
      ember.container.destroy();
    }
    this.ritual.targetMarker?.destroy();
    this.ritual = null;
  }

  private completeWave(): void {
    this.waveActive = false;
    this.clearEnemyProjectiles();
    hideBossBar(this.hud);

    if (this.waveIndex >= this.level.waves.length - 1) {
      this.triggerVictory();
      return;
    }

    // Короткая передышка между волнами. С 3-й ступени глубины лечения нет.
    if (this.depthEffects.healBetweenWaves) {
      this.hp = Math.min(this.maxHp, this.hp + 1);
    }
    this.mana = Math.min(GAME_CONFIG.COMBAT.MAX_MANA, this.mana + 25);

    // Конец этажа: вместо таймера показываем выбор дара.
    if (isFloorEnd(this.level, this.waveIndex)) {
      this.showGiftChoice();
      return;
    }

    this.waveTransitionTimer = 2.5;
    showFloatingText(this, this.playerX, this.playerY - 34, 'Волна пройдена', '#fbbf24');
  }

  /** Выбор дара после этажа: игра замирает до клика по карточке. */
  private showGiftChoice(): void {
    this.gameState = 'GIFT';
    playSynth(this, 'boonOffer');
    const choices = pickBoonChoices(this.boons);
    // Метрика: какие карточки предложили — чтобы считать долю выбора каждой.
    track('boon_offer', {
      floor: String(getFloorIndex(this.level, this.waveIndex) + 1),
      cards: choices.map((boon) => boon.key).join(','),
      attempt: this.runAttempt,
    });
    showBoonChoice(this, this.uiOverlay, choices, (key) => this.takeBoon(key));
  }

  private takeBoon(key: BoonKey): void {
    track('boon_pick', {
      boon: key,
      floor: String(getFloorIndex(this.level, this.waveIndex) + 1),
      attempt: this.runAttempt,
    });
    this.boons.add(key);
    playSfx(this, 'levelUp');

    // Часть даров срабатывает сразу: здоровье, лечение и пересчёт света.
    if (key === 'VITALITY') {
      this.raiseMaxHp(BOON_EFFECTS.VITALITY_HP);
      this.hp = Math.min(this.maxHp, this.hp + BOON_EFFECTS.VITALITY_HP);
    } else if (key === 'CRYPT_HEART') {
      this.raiseMaxHp(BOON_EFFECTS.CRYPT_HEART_HP);
      this.hp = this.maxHp;
    }

    // «Ясный взгляд» и «Вечный факел» меняют радиус света — обновляем его.
    this.applyCurrentPhase();

    this.uiOverlay.removeAll(true);
    this.gameState = 'PLAYING';
    this.beginWave(this.waveIndex + 1);
  }

  /**
   * Мастерство локации: на глубине V страж начинает спуск со случайным
   * даром. Дар выдаётся до восстановления HP.
   */
  private grantMasteryBoon(): void {
    const mastery = getMastery(this.profile.maxDepth[this.levelIndex] ?? 0);
    if (!mastery.startingBoon) return;

    const [boon] = pickBoonChoices(this.boons, 1);
    if (!boon) return;

    this.boons.add(boon.key);
    if (boon.key === 'VITALITY') {
      this.raiseMaxHp(BOON_EFFECTS.VITALITY_HP);
    } else if (boon.key === 'CRYPT_HEART') {
      this.raiseMaxHp(BOON_EFFECTS.CRYPT_HEART_HP);
    }

    showMasteryNotice(this, boon.name, boon.effect);
    track('mastery_boon', { location: String(this.levelIndex + 1), boon: boon.key });
  }

  /** Короткое «проявление» врага: модель вырастает из разлома. */
  private playSpawnAppear(container: Phaser.GameObjects.Container): void {
    container.setAlpha(0).setScale(0.55);
    this.tweens.add({
      targets: container,
      alpha: 1,
      scale: 1,
      duration: 280,
      ease: 'Back.easeOut',
    });
  }

  private spawnEnemy(type: EnemyTypeKey): EnemyEntity {
    // Здоровье растёт с индексом локации и глубиной; скорость — только от
    // испытаний и глубины. Конфиги не мутируются: масштаб живёт в этом спуске.
    const base = GAME_CONFIG.ENEMIES[type];
    const cfg: EnemyConfig = {
      ...base,
      hp:
        base.hp *
        (1 + GAME_CONFIG.SCALING.ENEMY_HP_PER_LOCATION * this.levelIndex) *
        this.depthEffects.hpMultiplier,
      speed:
        base.speed *
        this.trialEffects.enemySpeedMultiplier *
        this.depthEffects.enemySpeedMultiplier,
    };
    const crack = Phaser.Utils.Array.GetRandom(this.cracks);
    const visual = createEnemyVisual(this, type, cfg, crack.x, crack.y);

    if (visual.hpBar) {
      const maxWidth = visual.hpBar.width;
      const barY = crack.y - cfg.radius - 14;
      visual.hpBar.setData('maxWidth', maxWidth);
      visual.hpBar.setPosition(crack.x - maxWidth / 2, barY);
    }
    if (visual.hpBarBack) {
      visual.hpBarBack.setPosition(crack.x, crack.y - cfg.radius - 14);
    }

    createSpawnEffect(this, crack.x, crack.y, cfg.strokeColor);
    this.playSpawnAppear(visual.container);

    const enemy: EnemyEntity = {
      type,
      config: cfg,
      behavior: cfg.behavior,
      container: visual.container,
      figure: visual.figure,
      bodyShape: visual.bodyShape,
      eyes: visual.eyes,
      glow: visual.glow,
      eliteRing: visual.eliteRing,
      hpBar: visual.hpBar,
      hpBarBack: visual.hpBarBack,
      x: crack.x,
      y: crack.y,
      hp: cfg.hp,
      maxHp: cfg.hp,
      inLight: false,
      attackTimer: cfg.attackCooldown ?? 0,
      specialTimer: cfg.blinkInterval ?? 0,
      contactCooldown: 0,
      stunTimer: 0,
      searingTimer: 0,
      state: 'CHASE',
      stateTimer: 0,
      chargeAngle: 0,
      isBoss: false,
      hasEnraged: false,
    };
    this.enemies.push(enemy);
    return enemy;
  }

  private spawnBoss(key: BossTypeKey): void {
    const base = BOSS_CONFIG[key];
    const cfg: BossConfig = {
      ...base,
      hp:
        base.hp *
        (1 + GAME_CONFIG.SCALING.BOSS_HP_PER_LOCATION * this.levelIndex) *
        this.depthEffects.hpMultiplier,
      speed:
        base.speed *
        this.trialEffects.enemySpeedMultiplier *
        this.depthEffects.enemySpeedMultiplier,
    };
    // Босс крупный, поэтому появляется в глубине зала, а не из разлома у стены.
    const { WIDTH, HEIGHT } = GAME_CONFIG.WORLD;
    const spawnX = WIDTH / 2;
    const spawnY = HEIGHT * 0.3;
    const visual = createBossVisual(this, key, cfg, spawnX, spawnY);

    playSfx(this, 'bossRoar');
    playSynth(this, 'bossIntro');
    createSpawnEffect(this, spawnX, spawnY, cfg.strokeColor, 20);
    this.playSpawnAppear(visual.container);

    this.enemies.push({
      type: key,
      config: cfg,
      behavior: 'BOSS',
      container: visual.container,
      figure: visual.figure,
      bodyShape: visual.bodyShape,
      eyes: visual.eyes,
      glow: visual.glow,
      eliteRing: visual.eliteRing,
      x: spawnX,
      y: spawnY,
      hp: cfg.hp,
      maxHp: cfg.hp,
      inLight: false,
      attackTimer: 2.5,
      specialTimer: 4.5,
      contactCooldown: 0,
      stunTimer: 0,
      searingTimer: 0,
      state: 'CHASE',
      stateTimer: 0,
      chargeAngle: 0,
      isBoss: true,
      hasEnraged: false,
    });

    showFloatingText(this, spawnX, spawnY - cfg.radius - 20, cfg.name, '#fbbf24');
  }

  // ============================================================================
  // 5. ВРАГИ И ИХ ПОВЕДЕНИЕ
  // ============================================================================

  private updateEnemies(dt: number, time: number): void {
    const { WIDTH, HEIGHT, PADDING } = GAME_CONFIG.WORLD;

    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      // Отложенная гибель от взрыва «Взрывной искры»: урон нанесён
      // в обход массива, поэтому убираем врага здесь, в безопасном месте.
      if (e.hp <= 0) {
        const wasBoss = e.isBoss;
        this.killEnemy(e, i, true);
        if (wasBoss) {
          this.handleBossDefeated();
          return;
        }
        continue;
      }

      const dist = Phaser.Math.Distance.Between(e.x, e.y, this.playerX, this.playerY);
      const angle = Phaser.Math.Angle.Between(e.x, e.y, this.playerX, this.playerY);

      e.contactCooldown = Math.max(0, e.contactCooldown - dt);
      this.updateEnemyVisual(e, dist, time);

      // «Жгучий свет»: враги в круге света получают урон раз в 2 секунды.
      if (this.upgradeBonuses.searingLight && e.inLight) {
        e.searingTimer -= dt;
        if (e.searingTimer <= 0) {
          e.searingTimer = UPGRADE_SPECIAL_VALUES.SEARING_LIGHT_INTERVAL;
          e.hp -= UPGRADE_SPECIAL_VALUES.SEARING_LIGHT_DAMAGE;
          createHitSpark(this, e.x, e.y);
          this.updateEnemyHpBar(e);

          if (e.hp <= 0) {
            const wasBoss = e.isBoss;
            this.killEnemy(e, i, true);
            if (wasBoss) {
              this.handleBossDefeated();
              return;
            }
            continue;
          }
        }
      }

      // «Таран»: рывок задевает каждого врага на пути один раз.
      if (
        this.upgradeBonuses.taran &&
        this.dashTimer > 0 &&
        !this.dashHitEnemies.has(e) &&
        dist <= GAME_CONFIG.PLAYER.RADIUS + e.config.radius + 8
      ) {
        this.dashHitEnemies.add(e);
        e.hp -= UPGRADE_SPECIAL_VALUES.TARAN_DAMAGE;
        this.updateEnemyHpBar(e);
        createHitSpark(this, e.x, e.y);

        if (e.hp <= 0) {
          const wasBoss = e.isBoss;
          this.killEnemy(e, i, true);
          if (wasBoss) {
            this.handleBossDefeated();
            return;
          }
          continue;
        }

        if (!e.isBoss) {
          const pushX = e.x - this.playerX;
          const pushY = e.y - this.playerY;
          const len = Math.hypot(pushX, pushY);
          const nx = len > 0.001 ? pushX / len : this.dashDirX;
          const ny = len > 0.001 ? pushY / len : this.dashDirY;
          e.x = Phaser.Math.Clamp(
            e.x + nx * UPGRADE_SPECIAL_VALUES.TARAN_KNOCKBACK,
            PADDING,
            WIDTH - PADDING
          );
          e.y = Phaser.Math.Clamp(
            e.y + ny * UPGRADE_SPECIAL_VALUES.TARAN_KNOCKBACK,
            PADDING,
            HEIGHT - PADDING
          );
          e.container.setPosition(e.x, e.y);
        }
      }

      // «Вспышка факела»: оглушённый враг замирает, но остаётся уязвимым.
      // Попадания снарядов ниже обрабатываются всегда, поэтому оглушение
      // не превращает тень в неуязвимую.
      const stunned = e.stunTimer > 0;
      // Передышка после спуска: враги уже на поле, но ещё не двигаются.
      const frozen = this.graceTimer > 0;
      if (stunned) {
        e.stunTimer = Math.max(0, e.stunTimer - dt);
      }

      let removed = false;

      if (stunned || frozen) {
        // Движение и атаки пропускаем, но визуал и попадания работают.
      } else if (e.behavior === 'CHASER') {
        removed = this.updateChaserEnemy(e, dt, dist, angle, i, time);
      } else if (e.behavior === 'RANGED') {
        removed = this.updateRangedEnemy(e, dt, dist, angle);
      } else if (e.behavior === 'EXPLODER') {
        removed = this.updateExploderEnemy(e, dt, dist, angle, time);
      } else if (e.behavior === 'BOSS') {
        this.updateBoss(e, dt, dist, angle, time);
      }

      if (removed) {
        e.container.destroy();
        // Полоски здоровья живут отдельно от контейнера врага,
        // поэтому их нужно убирать и при взрыве, и при обычной смерти.
        e.hpBar?.destroy();
        e.hpBarBack?.destroy();
        this.enemies.splice(i, 1);
        if (this.gameState !== 'PLAYING') return;
        continue;
      }

      if (this.gameState !== 'PLAYING') return;

      // Попадания снарядов игрока.
      let killed = false;
      for (let j = this.projectiles.length - 1; j >= 0; j--) {
        const p = this.projectiles[j];
        const hitDist = e.config.radius + GAME_CONFIG.COMBAT.PROJECTILE_RADIUS;

        if (Phaser.Math.Distance.Between(e.x, e.y, p.x, p.y) <= hitDist) {
          if (p.hitEnemies?.includes(e)) continue;

          if (p.pierce > 0) {
            // «Пронзающая искра»: снаряд остаётся и летит дальше.
            p.pierce -= 1;
            (p.hitEnemies ??= []).push(e);
          } else {
            p.container.destroy();
            this.projectiles.splice(j, 1);
          }

          e.hp -= p.damage;
          this.shotsHit++;
          this.updateEnemyHpBar(e);

          // «Взрывная искра»: прямое попадание задевает соседей рядом.
          if (this.upgradeBonuses.emberSplash) {
            this.applyEmberSplash(e);
          }

          if (e.hp <= 0) {
            killed = true;
            break;
          }

          createHitSpark(this, e.x, e.y);

          // Короткий отклик на попадание: тело чуть встряхивается.
          this.tweens.killTweensOf(e.figure);
          e.figure.setScale(1.12);
          this.tweens.add({
            targets: e.figure,
            scale: 1,
            duration: 90,
            ease: 'Quad.easeOut',
          });
        }
      }

      if (killed) {
        const wasBoss = e.isBoss;
        this.killEnemy(e, i, true);
        if (wasBoss) {
          this.handleBossDefeated();
          return;
        }
        continue;
      }
    }

    // Расталкивание врагов: не физика, а дешёвая коррекция позиций.
    this.separationTimer += dt;
    if (this.separationTimer >= GAME_CONFIG.ENEMY_SEPARATION.INTERVAL) {
      this.separationTimer = 0;
      this.separateEnemies();
      this.pushEnemiesFromPlayer();
    }
  }

  /**
   * Мягко разводит врагов, которые налезли друг на друга. Проверяются только
   * пары по квадрату расстояния; Math.sqrt нужен лишь при реальном перекрытии.
   */
  private separateEnemies(): void {
    const { OVERLAP, PUSH } = GAME_CONFIG.ENEMY_SEPARATION;
    const list = this.enemies;

    for (let i = 0; i < list.length; i++) {
      const a = list[i];
      for (let j = i + 1; j < list.length; j++) {
        const b = list[j];
        const sum = a.config.radius + b.config.radius;
        const minDist = sum * OVERLAP;

        let dx = b.x - a.x;
        let dy = b.y - a.y;
        const distSq = dx * dx + dy * dy;
        if (distSq >= minDist * minDist) continue;

        let dist = Math.sqrt(distSq);
        if (dist < 0.001) {
          // Центры совпали: разводим по случайному направлению.
          const angle = Math.random() * Math.PI * 2;
          dx = Math.cos(angle);
          dy = Math.sin(angle);
          dist = 1;
        }

        const nx = dx / dist;
        const ny = dy / dist;
        const push = (minDist - dist) * PUSH;

        // Крупный враг уступает мелкому, босс не двигается вовсе.
        const aWeight = a.isBoss ? 0 : b.isBoss ? 1 : b.config.radius / sum;
        const bWeight = b.isBoss ? 0 : a.isBoss ? 1 : a.config.radius / sum;

        a.x -= nx * push * aWeight * 2;
        a.y -= ny * push * aWeight * 2;
        b.x += nx * push * bWeight * 2;
        b.y += ny * push * bWeight * 2;

        this.clampEnemyPosition(a);
        a.container.setPosition(a.x, a.y);
        this.clampEnemyPosition(b);
        b.container.setPosition(b.x, b.y);
      }
    }
  }

  /**
   * Не даёт врагам пройти сквозь рыцаря. Двигаем только тень: игрока толкать
   * нельзя, это читается как потеря управления. Граница оставляет врага в зоне
   * контактного урона, поэтому поведение боя не меняется.
   */
  private pushEnemiesFromPlayer(): void {
    const playerRadius = GAME_CONFIG.PLAYER.RADIUS;
    const { PLAYER_OVERLAP } = GAME_CONFIG.ENEMY_SEPARATION;

    for (const e of this.enemies) {
      const minDist = (playerRadius + e.config.radius) * PLAYER_OVERLAP;

      let dx = e.x - this.playerX;
      let dy = e.y - this.playerY;
      const distSq = dx * dx + dy * dy;
      if (distSq >= minDist * minDist) continue;

      let dist = Math.sqrt(distSq);
      if (dist < 0.001) {
        const angle = Math.random() * Math.PI * 2;
        dx = Math.cos(angle);
        dy = Math.sin(angle);
        dist = 1;
      }

      e.x = this.playerX + (dx / dist) * minDist;
      e.y = this.playerY + (dy / dist) * minDist;

      this.clampEnemyPosition(e);
      e.container.setPosition(e.x, e.y);
    }
  }

  /**
   * «Взрывная искра»: урон соседям вокруг цели. Убитые помечаются через hp <= 0
   * и убираются в начале следующей итерации updateEnemies — так не ломается
   * обход массива врагов.
   */
  private applyEmberSplash(primary: EnemyEntity): void {
    const radius = UPGRADE_SPECIAL_VALUES.EMBER_SPLASH_RADIUS;
    let hitAny = false;

    for (const other of this.enemies) {
      if (other === primary || other.hp <= 0) continue;
      const dist = Phaser.Math.Distance.Between(primary.x, primary.y, other.x, other.y);
      if (dist > radius + other.config.radius) continue;

      other.hp -= UPGRADE_SPECIAL_VALUES.EMBER_SPLASH_DAMAGE;
      this.updateEnemyHpBar(other);
      createHitSpark(this, other.x, other.y);
      hitAny = true;
    }

    if (!hitAny) return;
    const ring = this.add
      .circle(primary.x, primary.y, radius, 0xf97316, 0.12)
      .setDepth(22)
      .setBlendMode(Phaser.BlendModes.ADD);
    this.tweens.add({
      targets: ring,
      scale: 1.2,
      alpha: 0,
      duration: 180,
      onComplete: () => ring.destroy(),
    });
  }

  /** Ширина полоски здоровья: у босса её заменяет общая полоса в HUD. */
  private updateEnemyHpBar(e: EnemyEntity): void {
    if (e.isBoss || !e.hpBar) return;
    const maxWidth = (e.hpBar.getData('maxWidth') as number | undefined) ?? 34;
    e.hpBar.width = Math.max(0, (e.hp / e.maxHp) * maxWidth);
    e.hpBar.setVisible(true);
    e.hpBarBack?.setVisible(true);
  }

  private updateEnemyVisual(e: EnemyEntity, distToPlayer: number, time: number): void {
    const isInsideLight = distToPlayer <= this.currentLightRadius;
    e.inLight = isInsideLight;

    if (isInsideLight) {
      e.bodyShape.setStrokeStyle(e.isBoss ? 4 : 2.5, e.config.lightStrokeColor);
      e.eyes.forEach((eye) => eye.setFillStyle(0xfef08a));
    } else {
      e.bodyShape.setStrokeStyle(e.isBoss ? 4 : 2.5, e.config.strokeColor);
      e.eyes.forEach((eye) => eye.setFillStyle(e.config.eyeColor));
    }

    if (e.hpBar) {
      const maxWidth = (e.hpBar.getData('maxWidth') as number | undefined) ?? 34;
      const barY = e.y - e.config.radius - 14;
      e.hpBar.setPosition(e.x - maxWidth / 2, barY);
      e.hpBarBack?.setPosition(e.x, barY);
    }

    // Лёгкое «дыхание» тела: у каждого типа свой ритм. Движение чисто
    // визуальное и не влияет на позицию, поворот и коллизии врага.
    const t = time * 0.001;
    const phase = (e.x * 0.013 + e.y * 0.017) % (Math.PI * 2);
    const baseType = e.type.startsWith('ELITE_') ? e.type.slice('ELITE_'.length) : e.type;

    let sway = Math.sin(t * 2.6 + phase) * 1.1;
    let wobble = Math.sin(t * 1.8 + phase) * 0.015;

    switch (baseType) {
      case 'HOUND':
        sway = Math.sin(t * 9 + phase) * 1.6;
        wobble = Math.sin(t * 7 + phase) * 0.02;
        break;
      case 'SWARMER':
        sway = Math.sin(t * 11 + phase) * 1.8;
        wobble = Math.sin(t * 9 + phase) * 0.03;
        break;
      case 'WATCHER':
      case 'SHARD':
      case 'FROST_REAPER':
        sway = Math.sin(t * 2.2 + phase) * 2.8;
        wobble = Math.sin(t * 1.5 + phase) * 0.01;
        break;
      case 'BRUTE':
      case 'SLAG':
        sway = Math.abs(Math.sin(t * 3.6 + phase)) * 1.3;
        wobble = Math.sin(t * 3.6 + phase) * 0.012;
        break;
    }

    e.figure.y = sway;
    e.figure.rotation = wobble;

    const eyePulse = 1 + Math.sin(t * 4.2 + phase) * 0.1;
    e.eyes.forEach((eye) => eye.setScale(eyePulse));

    if (e.eliteRing) {
      const elitePulse = Math.sin(t * 3.4 + phase);
      e.eliteRing.setScale(1 + elitePulse * 0.06);
      e.eliteRing.setAlpha(0.45 + elitePulse * 0.15);
    }

    // Дальний враг перед выстрелом разгорается: телеграф атаки.
    if (e.behavior === 'RANGED' && e.glow) {
      if (e.attackTimer > 0 && e.attackTimer < 0.4) {
        const charge = 1 - e.attackTimer / 0.4;
        e.glow.setScale(1 + charge * 0.55);
        e.glow.setAlpha(0.7 + charge * 0.3);
      } else {
        e.glow.setScale(1);
        e.glow.setAlpha(1);
      }
    }

    // Мученик пульсирует перед взрывом.
    if (e.behavior === 'EXPLODER' && e.state === 'WINDUP') {
      const pulse = 1.15 + Math.sin(time * 0.03) * 0.12;
      e.container.setScale(pulse);
      if (e.glow) e.glow.setScale(1.2 + Math.sin(time * 0.04) * 0.3);
    }
  }

  private updateChaserEnemy(
    e: EnemyEntity,
    dt: number,
    dist: number,
    angle: number,
    index: number,
    time: number
  ): boolean {
    const cfg = e.config;
    const speedMultiplier = e.inLight ? cfg.lightSlowFactor : 1;
    const speed = cfg.speed * speedMultiplier;
    const wobble = e.type === 'SWARMER' ? Math.sin(time * 0.012 + index) * 0.35 : 0;

    e.x += Math.cos(angle + wobble) * speed * dt;
    e.y += Math.sin(angle + wobble) * speed * dt;

    // Переписчик раз в несколько секунд прыгает ближе к игроку.
    if (cfg.blinkInterval) {
      e.specialTimer -= dt;
      if (e.specialTimer <= 0) {
        e.specialTimer = cfg.blinkInterval;
        const step = Math.min(cfg.blinkDistance ?? 140, Math.max(0, dist - 90));
        if (step > 0) {
          e.x += Math.cos(angle) * step;
          e.y += Math.sin(angle) * step;
          createHitSpark(this, e.x, e.y);
        }
      }
    }

    this.clampEnemyPosition(e);
    e.container.setPosition(e.x, e.y);
    e.container.setRotation(angle);

    return this.handleMeleeContact(e);
  }

  private updateRangedEnemy(
    e: EnemyEntity,
    dt: number,
    dist: number,
    angle: number
  ): boolean {
    if (this.handleMeleeContact(e)) return true;

    const cfg = e.config;
    const range = cfg.attackRange ?? 320;
    const speed = cfg.speed * (e.inLight ? cfg.lightSlowFactor : 1);

    if (dist > range * 0.9) {
      e.x += Math.cos(angle) * speed * dt;
      e.y += Math.sin(angle) * speed * dt;
    } else if (dist < range * 0.55) {
      e.x -= Math.cos(angle) * speed * dt;
      e.y -= Math.sin(angle) * speed * dt;
    }

    this.clampEnemyPosition(e);
    e.container.setPosition(e.x, e.y);
    e.container.setRotation(angle);

    // В свету враг стреляет реже: таймер идёт медленнее.
    e.attackTimer -= dt * (e.inLight ? 0.7 : 1);

    if (e.attackTimer <= 0 && dist < range * 1.15) {
      const count = cfg.volleyCount ?? 1;
      const spread = cfg.volleySpread ?? 0;
      for (let i = 0; i < count; i++) {
        const offset = count > 1 ? -spread / 2 + (spread * i) / (count - 1) : 0;
        this.fireEnemyProjectile(e, angle + offset);
      }
      e.attackTimer = cfg.attackCooldown ?? 2.2;
    }

    return false;
  }

  private updateExploderEnemy(
    e: EnemyEntity,
    dt: number,
    dist: number,
    angle: number,
    time: number
  ): boolean {
    const cfg = e.config;

    if (e.state === 'CHASE') {
      const speed = cfg.speed * (e.inLight ? cfg.lightSlowFactor : 1);
      e.x += Math.cos(angle) * speed * dt;
      e.y += Math.sin(angle) * speed * dt;
      this.clampEnemyPosition(e);
      e.container.setPosition(e.x, e.y);
      e.container.setRotation(angle);

      if (dist < 95) {
        e.state = 'WINDUP';
        e.stateTimer = (cfg.explosionWindup ?? 0.85) * (e.inLight ? 1.4 : 1);
        e.container.setScale(1.15);
      }
      return false;
    }

    if (e.state === 'WINDUP') {
      e.stateTimer -= dt;
      const pulse = 1.15 + Math.sin(time * 0.03) * 0.12;
      e.container.setScale(pulse);

      if (e.stateTimer <= 0) {
        const radius = cfg.explosionRadius ?? 120;
        createExplosionEffect(this, e.x, e.y, radius);
        this.cameras.main.shake(220, 0.012);
        if (dist < radius) {
          this.damagePlayer(1);
        }
        // Светоед на несколько секунд съедает часть света вокруг игрока.
        if (cfg.lightDrainDuration) {
          this.lightShrinkTimer = cfg.lightDrainDuration;
          this.applyCurrentPhase();
        }
        return true;
      }
    }

    return false;
  }

  private updateBoss(
    e: EnemyEntity,
    dt: number,
    dist: number,
    angle: number,
    time: number
  ): void {
    const cfg = e.config as BossConfig;

    // Ярость на половине HP: все боссы ускоряются, а Пожиратель зовёт сталкеров.
    // На максимальной глубине босс звереет раньше.
    const enrageAt = Math.min(
      1,
      cfg.enrageThreshold + this.depthEffects.bossEnrageThresholdBonus
    );
    if (!e.hasEnraged && e.hp <= e.maxHp * enrageAt) {
      e.hasEnraged = true;
      showFloatingText(this, e.x, e.y - cfg.radius - 18, 'ЯРОСТЬ', '#ef4444');
      this.cameras.main.shake(260, 0.01);
      if (cfg.mechanic === 'CHARGER') {
        for (let i = 0; i < 2; i++) {
          this.spawnEnemy('STALKER');
        }
      }
    }

    if (cfg.mechanic === 'SHOOTER') {
      this.updateBossShooter(e, cfg, dt, dist, angle);
    } else if (cfg.mechanic === 'SUMMONER') {
      this.updateBossSummoner(e, cfg, dt, dist, angle);
    } else {
      this.updateBossCharger(e, cfg, dt, dist, angle, time);
    }

    this.applyBossContactDamage(e, cfg);
  }

  /** CHARGER: медленно идёт, гасит факел и делает рывок. */
  private updateBossCharger(
    e: EnemyEntity,
    cfg: BossConfig,
    dt: number,
    dist: number,
    angle: number,
    time: number
  ): void {
    if (e.state === 'CHASE') {
      const speed = cfg.speed * (e.inLight ? cfg.lightSlowFactor : 1) * (e.hasEnraged ? 1.2 : 1);
      e.x += Math.cos(angle) * speed * dt;
      e.y += Math.sin(angle) * speed * dt;
      this.clampEnemyPosition(e);
      e.container.setPosition(e.x, e.y);
      e.container.setRotation(angle);

      e.attackTimer -= dt;
      e.specialTimer -= dt;

      // Гашение факела.
      if (e.specialTimer <= 0) {
        e.specialTimer = (cfg.drainCooldown ?? 9) * (e.hasEnraged ? 0.8 : 1);
        this.torchDrainTimer = cfg.drainDuration ?? 3;
        this.applyCurrentPhase();
        showFloatingText(this, this.playerX, this.playerY - 36, 'ФАКЕЛ ГАСНЕТ', '#ef4444');
      }

      // Подготовка рывка.
      if (e.attackTimer <= 0 && dist < 520) {
        e.state = 'WINDUP';
        e.stateTimer = 0.8;
        e.chargeAngle = angle;
        e.attackTimer = (cfg.chargeCooldown ?? 6) * (e.hasEnraged ? 0.8 : 1);
        e.container.setScale(1.12);

        // Тень стража уходит за спину игрока и бьёт навстречу.
        if (cfg.blinkBeforeCharge) {
          this.blinkBehindPlayer(e, angle);
          e.chargeAngle = angle + Math.PI;
        }
      }
    } else if (e.state === 'WINDUP') {
      e.stateTimer -= dt;
      e.container.setRotation(angle);
      if (e.glow) e.glow.setScale(1.1 + Math.sin(time * 0.04) * 0.25);

      if (e.stateTimer <= 0) {
        e.state = 'ATTACK';
        e.stateTimer = 0.55;
      }
    } else if (e.state === 'ATTACK') {
      const chargeSpeed = (cfg.chargeSpeed ?? 520) * (e.hasEnraged ? 1.15 : 1);
      e.x += Math.cos(e.chargeAngle) * chargeSpeed * dt;
      e.y += Math.sin(e.chargeAngle) * chargeSpeed * dt;
      this.clampEnemyPosition(e);
      e.container.setPosition(e.x, e.y);
      e.container.setRotation(e.chargeAngle);
      e.stateTimer -= dt;

      if (e.stateTimer <= 0) {
        // Молотобоец заканчивает рывок ударом по полу: волна во все стороны.
        if (cfg.slamCount) {
          for (let i = 0; i < cfg.slamCount; i++) {
            this.fireEnemyProjectile(
              e,
              (Math.PI * 2 * i) / cfg.slamCount,
              cfg.slamSpeed ?? 210
            );
          }
          this.cameras.main.shake(180, 0.008);
        }
        e.state = 'RECOVER';
        e.stateTimer = 0.8;
        e.container.setScale(1);
      }
    } else {
      e.stateTimer -= dt;
      if (e.stateTimer <= 0) {
        e.state = 'CHASE';
      }
    }
  }

  /** SHOOTER: держит дистанцию и бьёт веером снарядов. */
  private updateBossShooter(
    e: EnemyEntity,
    cfg: BossConfig,
    dt: number,
    dist: number,
    angle: number
  ): void {
    const keepDistance = 300;
    const speed = cfg.speed * (e.inLight ? cfg.lightSlowFactor : 1) * (e.hasEnraged ? 1.15 : 1);

    if (dist > keepDistance + 50) {
      e.x += Math.cos(angle) * speed * dt;
      e.y += Math.sin(angle) * speed * dt;
    } else if (dist < keepDistance - 90) {
      e.x -= Math.cos(angle) * speed * dt;
      e.y -= Math.sin(angle) * speed * dt;
    }

    this.clampEnemyPosition(e);
    e.container.setPosition(e.x, e.y);
    e.container.setRotation(angle);

    e.attackTimer -= dt;
    if (e.attackTimer > 0) return;

    const count = cfg.shotCount ?? 3;
    const spread = cfg.shotSpread ?? 0.5;
    const shotSpeed = cfg.shotSpeed ?? 250;
    for (let i = 0; i < count; i++) {
      const offset = cfg.ringShot
        ? (Math.PI * 2 * i) / count
        : count > 1
          ? -spread / 2 + (spread * i) / (count - 1)
          : 0;
      this.fireEnemyProjectile(e, angle + offset, shotSpeed);
    }

    // Стеклодув не стоит на месте: после залпа уходит в новую точку зала.
    if (cfg.teleports) {
      this.teleportBossAroundPlayer(e);
    }

    e.attackTimer = (cfg.shotCooldown ?? 2.6) * (e.hasEnraged ? 0.7 : 1);
    if (e.glow) {
      e.glow.setScale(1.3);
      this.tweens.add({
        targets: e.glow,
        scale: 1,
        duration: 240,
        ease: 'Quad.easeOut',
      });
    }
  }

  /** Ставит босса в случайную точку на расстоянии от игрока. */
  private teleportBossAroundPlayer(e: EnemyEntity): void {
    const angle = Phaser.Math.FloatBetween(0, Math.PI * 2);
    const distance = 320;
    e.x = this.playerX + Math.cos(angle) * distance;
    e.y = this.playerY + Math.sin(angle) * distance;
    this.clampEnemyPosition(e);
    e.container.setPosition(e.x, e.y);
    createHitSpark(this, e.x, e.y);
  }

  /** Ставит босса за спиной игрока, чтобы рывок прошёл сквозь него. */
  private blinkBehindPlayer(e: EnemyEntity, angle: number): void {
    const distance = 240;
    e.x = this.playerX + Math.cos(angle) * distance;
    e.y = this.playerY + Math.sin(angle) * distance;
    this.clampEnemyPosition(e);
    e.container.setPosition(e.x, e.y);
    createHitSpark(this, e.x, e.y);
  }

  /** SUMMONER: держит дистанцию и по таймеру зовёт свиту. */
  private updateBossSummoner(
    e: EnemyEntity,
    cfg: BossConfig,
    dt: number,
    dist: number,
    angle: number
  ): void {
    const keepDistance = 240;
    const speed = cfg.speed * (e.inLight ? cfg.lightSlowFactor : 1) * (e.hasEnraged ? 1.2 : 1);

    if (dist > keepDistance + 50) {
      e.x += Math.cos(angle) * speed * dt;
      e.y += Math.sin(angle) * speed * dt;
    } else if (dist < keepDistance - 70) {
      e.x -= Math.cos(angle) * speed * dt;
      e.y -= Math.sin(angle) * speed * dt;
    }

    this.clampEnemyPosition(e);
    e.container.setPosition(e.x, e.y);
    e.container.setRotation(angle);

    e.specialTimer -= dt;
    if (e.specialTimer > 0) return;

    e.specialTimer = (cfg.summonInterval ?? 6) * (e.hasEnraged ? 0.7 : 1);
    e.container.setScale(1.18);
    this.tweens.add({
      targets: e.container,
      scale: 1,
      duration: 260,
      ease: 'Quad.easeOut',
    });
    showFloatingText(
      this,
      e.x,
      e.y - cfg.radius - 16,
      cfg.summonText ?? 'РОЙ ПРОБУЖДАЕТСЯ',
      '#a3e635'
    );

    const summonType = cfg.summonType ?? 'SWARMER';
    for (let i = 0; i < (cfg.summonCount ?? 2); i++) {
      this.spawnEnemy(summonType);
    }

    // Чтец прикрывает призыв кольцом страниц-снарядов.
    if (cfg.summonVolley) {
      for (let i = 0; i < cfg.summonVolley; i++) {
        this.fireEnemyProjectile(
          e,
          (Math.PI * 2 * i) / cfg.summonVolley,
          cfg.shotSpeed ?? 220
        );
      }
    }
  }

  /** Контактный урон босса: у рывка своя цифра, у остальных — обычная. */
  private applyBossContactDamage(e: EnemyEntity, cfg: BossConfig): void {
    const contactDist = Phaser.Math.Distance.Between(e.x, e.y, this.playerX, this.playerY);
    if (
      contactDist < cfg.radius + GAME_CONFIG.PLAYER.RADIUS &&
      this.invulnTimer <= 0 &&
      e.contactCooldown <= 0
    ) {
      const damage = e.state === 'ATTACK' ? (cfg.chargeDamage ?? cfg.contactDamage) : cfg.contactDamage;
      this.damagePlayer(damage);
      e.contactCooldown = GAME_CONFIG.COMBAT.MELEE_CONTACT_COOLDOWN;
    }
  }

  /**
   * Касание обычного врага. Пока действует неуязвимость, не происходит
   * ничего: ни урона, ни отскока, ни смерти врага. После урона у врага
   * появляется короткая пауза, чтобы он не бил каждый кадр.
   */
  private handleMeleeContact(e: EnemyEntity): boolean {
    if (this.invulnTimer > 0 || e.contactCooldown > 0) return false;

    const dist = Phaser.Math.Distance.Between(e.x, e.y, this.playerX, this.playerY);
    if (dist >= e.config.radius + GAME_CONFIG.PLAYER.RADIUS - 4) return false;

    this.damagePlayer(1);
    e.contactCooldown = GAME_CONFIG.COMBAT.MELEE_CONTACT_COOLDOWN;
    return false;
  }

  private clampEnemyPosition(e: EnemyEntity): void {
    const { WIDTH, HEIGHT, PADDING } = GAME_CONFIG.WORLD;
    e.x = Phaser.Math.Clamp(e.x, PADDING, WIDTH - PADDING);
    e.y = Phaser.Math.Clamp(e.y, PADDING, HEIGHT - PADDING);
  }

  private fireEnemyProjectile(e: EnemyEntity, angle: number, speedOverride?: number): void {
    const speed = speedOverride ?? e.config.projectileSpeed ?? 230;
    const spawnX = e.x + Math.cos(angle) * (e.config.radius + 10);
    const spawnY = e.y + Math.sin(angle) * (e.config.radius + 10);

    const container = this.add.container(spawnX, spawnY).setDepth(24);
    const glow = this.add.circle(0, 0, 10, 0x7f1d1d, 0.5);
    const core = this.add.circle(0, 0, 5, 0xf87171).setStrokeStyle(2, 0x450a0a);
    container.add([glow, core]);

    this.enemyProjectiles.push({
      container,
      x: spawnX,
      y: spawnY,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      life: 4,
      damage: 1,
      slow: e.config.slowOnHit === true,
    });
  }

  private updateEnemyProjectiles(dt: number): void {
    const { WIDTH, HEIGHT } = GAME_CONFIG.WORLD;

    for (let i = this.enemyProjectiles.length - 1; i >= 0; i--) {
      // Смертельный урон вызывает triggerGameOver(), который очищает массив
      // прямо во время обхода — следующая итерация уже может быть пустой.
      const p = this.enemyProjectiles[i];
      if (!p) continue;

      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.life -= dt;
      p.container.setPosition(p.x, p.y);

      const hitPlayer =
        Phaser.Math.Distance.Between(p.x, p.y, this.playerX, this.playerY) <
        GAME_CONFIG.PLAYER.RADIUS + 7;

      if (hitPlayer) {
        this.damagePlayer(p.damage);
        if (p.slow) {
          this.playerSlowTimer = Math.max(
            this.playerSlowTimer,
            GAME_CONFIG.HAZARDS.SLOW_DURATION
          );
        }
        p.container.destroy();
        this.enemyProjectiles.splice(i, 1);
        continue;
      }

      if (p.life <= 0 || p.x < 18 || p.x > WIDTH - 18 || p.y < 18 || p.y > HEIGHT - 18) {
        p.container.destroy();
        this.enemyProjectiles.splice(i, 1);
      }
    }
  }

  private killEnemy(e: EnemyEntity, index: number, rewards: boolean): void {
    // «Охота» завершится в updateRitual: там безопасно очистить поле.
    if (this.ritual?.kind === 'HUNT' && e === this.ritual.target) {
      this.ritual.target = null;
    }

    const deathIntensity = e.isBoss ? 2 : e.config.elite ? 1.5 : 1;
    createDeathEffect(this, e.x, e.y, e.config.strokeColor, deathIntensity);
    // У босса свой звук — он играет в handleBossDefeated.
    if (!e.isBoss) playSynth(this, 'kill');

    // Шлаковик оставляет после себя замедляющую лужу.
    if (rewards && e.config.deathPool) {
      this.createSlowPool(e.x, e.y);
    }

    if (rewards) {
      this.spawnManaOrb(e.x, e.y, e.config.manaDrop);
      if (this.ritual?.kind === 'EMBERS') {
        this.spawnRitualEmber(e.x, e.y);
      }
      this.score += e.config.scoreValue;
      this.killsCount++;
      this.runKills[e.type] = (this.runKills[e.type] ?? 0) + 1;

      // Убийства заряжают «Вспышку факела».
      const flash = GAME_CONFIG.TORCH_FLASH;
      const chargeGain = e.isBoss
        ? flash.CHARGE_PER_BOSS
        : e.config.elite
          ? flash.CHARGE_PER_ELITE
          : flash.CHARGE_PER_KILL;
      this.flashCharge = Math.min(flash.MAX_CHARGE, this.flashCharge + chargeGain);

      if (e.isBoss) {
        this.bossesKilled++;
      }
    }

    e.container.destroy();
    e.hpBar?.destroy();
    e.hpBarBack?.destroy();
    this.enemies.splice(index, 1);
  }

  private handleBossDefeated(): void {
    hideBossBar(this.hud);
    this.clearEnemyProjectiles();
    this.waveActive = false;
    playSynth(this, 'bossDeath');

    // Оставшиеся мелкие враги рассыпаются вместе с хозяином.
    for (const e of this.enemies) {
      createDeathEffect(this, e.x, e.y, e.config.strokeColor);
      e.container.destroy();
      e.hpBar?.destroy();
      e.hpBarBack?.destroy();
    }
    this.enemies = [];

    this.triggerVictory();
  }

  private damagePlayer(amount: number): void {
    if (this.gameState !== 'PLAYING' || this.invulnTimer > 0) return;

    // «Эфирный щит»: при достаточной мане удар поглощается за счёт эфира.
    if (
      this.upgradeBonuses.etherealShield &&
      this.shieldCooldown <= 0 &&
      this.mana >= UPGRADE_SPECIAL_VALUES.ETHEREAL_SHIELD_MANA_THRESHOLD
    ) {
      this.mana -= UPGRADE_SPECIAL_VALUES.ETHEREAL_SHIELD_MANA_COST;
      this.shieldCooldown = UPGRADE_SPECIAL_VALUES.ETHEREAL_SHIELD_COOLDOWN;
      this.invulnTimer = Math.max(this.invulnTimer, this.getHitInvulnDuration());
      playSynth(this, 'pickup');
      showFloatingText(this, this.playerX, this.playerY - 34, 'Эфирный щит!', '#7dd3fc');
      return;
    }

    this.hp = Math.max(0, this.hp - amount);

    const boonInvulnBonus = this.boons.has('SECOND_WIND')
      ? BOON_EFFECTS.SECOND_WIND_INVULN_BONUS
      : 0;
    this.invulnTimer = this.getHitInvulnDuration() + boonInvulnBonus;

    playSfx(this, 'hurt');
    createDamageEffect(this, this.playerX, this.playerY);
    this.cameras.main.shake(180, 0.014);
    if (this.upgradeBonuses.retaliation) {
      this.pushEnemiesFromRetaliation();
    }

    if (this.hp <= 0) {
      // «Последняя искра»: один раз за спуск смертельный удар не убивает.
      if (this.boons.has('LAST_SPARK') && !this.lastSparkUsed) {
        this.lastSparkUsed = true;
        this.hp = Math.min(this.maxHp, BOON_EFFECTS.LAST_SPARK_HP);
        this.invulnTimer = Math.max(this.invulnTimer, 1.5);
        showFloatingText(this, this.playerX, this.playerY - 34, 'Последняя искра!', '#fbbf24');
        return;
      }

      this.triggerGameOver();
    }
  }

  /** Длительность неуязвимости после удара с учётом «Стойкости». */
  private getHitInvulnDuration(): number {
    return GAME_CONFIG.PLAYER.INVULN_DURATION + this.upgradeBonuses.invulnBonus;
  }

  /** «Отпор»: удар по стражу расталкивает обычных врагов вокруг. */
  private pushEnemiesFromRetaliation(): void {
    const radius = UPGRADE_SPECIAL_VALUES.RETALIATION_RADIUS;
    const knockback = UPGRADE_SPECIAL_VALUES.RETALIATION_KNOCKBACK;
    const { WIDTH, HEIGHT, PADDING } = GAME_CONFIG.WORLD;
    let hitAny = false;

    for (const e of this.enemies) {
      if (e.isBoss) continue;
      const dist = Phaser.Math.Distance.Between(this.playerX, this.playerY, e.x, e.y);
      if (dist > radius) continue;

      const angle = Phaser.Math.Angle.Between(this.playerX, this.playerY, e.x, e.y);
      e.x = Phaser.Math.Clamp(
        e.x + Math.cos(angle) * knockback,
        PADDING,
        WIDTH - PADDING
      );
      e.y = Phaser.Math.Clamp(
        e.y + Math.sin(angle) * knockback,
        PADDING,
        HEIGHT - PADDING
      );
      e.container.setPosition(e.x, e.y);
      hitAny = true;
    }

    if (!hitAny) return;
    const ring = this.add
      .circle(this.playerX, this.playerY, radius, 0x7dd3fc, 0.12)
      .setDepth(22)
      .setBlendMode(Phaser.BlendModes.ADD);
    this.tweens.add({
      targets: ring,
      scale: 1.15,
      alpha: 0,
      duration: 220,
      onComplete: () => ring.destroy(),
    });
  }

  private updateInvulnerability(time: number, dt: number): void {
    if (this.invulnTimer <= 0) {
      this.player.setAlpha(1);
      this.invulnRing.setVisible(false);
      return;
    }

    this.invulnTimer = Math.max(0, this.invulnTimer - dt);

    const blink = Math.floor(time / 80) % 2 === 0;
    this.player.setAlpha(blink ? 0.35 : 1);

    this.invulnRing
      .setVisible(true)
      .setPosition(this.playerX, this.playerY)
      .setAlpha(0.55 + Math.sin(time * 0.02) * 0.35)
      .setScale(0.94 + Math.sin(time * 0.015) * 0.08);
  }

  // ============================================================================
  // 7. HUD И ЭКРАНЫ
  // ============================================================================

  private updateHUD(dt: number): void {
    const wave = this.level.waves[this.waveIndex];
    const phase = getPhaseProgress(this.score, this.trialEffects.phaseThresholdMultiplier);
    const bossEntity = this.enemies.find((e) => e.isBoss);

    // Сколько врагов ещё осталось побить в текущей волне:
    // непоявившиеся + уже на поле.
    const pendingSpawns = wave && !wave.boss && !this.ritual
      ? Math.max(0, this.getWaveSpawnCount(wave) - this.waveSpawned)
      : 0;
    const addsAlive = wave?.boss
      ? this.enemies.filter((e) => !e.isBoss).length
      : 0;

    let ritualInfo: {
      name: string;
      progress: string;
      ratio: number | null;
    } | null = null;
    if (this.ritual) {
      const kind = this.ritual.kind;
      if (kind === 'BRAZIERS') {
        ritualInfo = {
          name: RITUALS[kind].name,
          progress: `ЗАЖЖЕНО ${this.ritual.litCount} / ${RITUAL_VALUES.BRAZIER_COUNT}`,
          ratio: this.ritual.litCount / RITUAL_VALUES.BRAZIER_COUNT,
        };
      } else if (kind === 'HUNT') {
        const target = this.ritual.target;
        ritualInfo = {
          name: RITUALS[kind].name,
          progress: target
            ? `ЭЛИТА ${Math.ceil(target.hp)} / ${Math.ceil(target.maxHp)}`
            : 'ЦЕЛЬ ПОВЕРЖЕНА',
          ratio: target ? target.hp / target.maxHp : 0,
        };
      } else if (kind === 'SEALS') {
        const total = this.ritual.seals.length;
        const destroyed = this.ritual.seals.filter((s) => s.destroyed).length;
        ritualInfo = {
          name: RITUALS[kind].name,
          progress: `РАЗЛОМЫ ${destroyed} / ${total}`,
          ratio: total > 0 ? destroyed / total : 1,
        };
      } else if (kind === 'EMBERS') {
        ritualInfo = {
          name: RITUALS[kind].name,
          progress: `УГЛИ ${this.ritual.collectedEmbers} / ${RITUAL_VALUES.EMBER_COUNT}`,
          ratio: this.ritual.collectedEmbers / RITUAL_VALUES.EMBER_COUNT,
        };
      } else {
        ritualInfo = {
          name: RITUALS[kind].name,
          progress: `ОСТАЛОСЬ ${Math.ceil(this.ritual.timeLeft)} С`,
          ratio: 1 - this.ritual.timeLeft / this.ritual.duration,
        };
      }
    }

    updateHud(this.hud, {
      hp: this.hp,
      maxHp: this.maxHp,
      mana: this.mana,
      score: this.score,
      killsCount: this.killsCount,
      survivalTime: this.survivalTime,
      slowedEnemies: this.enemies.filter((e) => e.inLight).length,
      wave: this.waveIndex + 1,
      wavesTotal: this.level.waves.length,
      floor: FLOOR_ROMAN[getFloorIndex(this.level, this.waveIndex)] ?? 'III',
      waveName: wave?.name ?? '',
      enemiesLeft: pendingSpawns + this.enemies.length,
      addsLeft: wave?.boss ? addsAlive : null,
      phase: phase.phase,
      phaseProgress: phase.progress,
      phasePointsToNext: phase.pointsToNext,
      phaseNext: phase.next,
      flashCharge: this.flashCharge,
      dashCooldown: this.dashCooldown,
      dashCooldownMax: this.getDashCooldownMax(),
      ritual: ritualInfo,
      boss: bossEntity
        ? {
            name: bossEntity.config.name,
            hpRatio: bossEntity.hp / bossEntity.maxHp,
            enraged: bossEntity.hasEnraged,
          }
        : null,
      dt,
    });
  }

  /** Убирает с поля все игровые объекты (враги, снаряды, кристаллы маны). */
  private clearField(): void {
    this.enemies.forEach((e) => {
      e.container.destroy();
      e.hpBar?.destroy();
      e.hpBarBack?.destroy();
    });
    this.projectiles.forEach((p) => p.container.destroy());
    this.manaOrbs.forEach((m) => m.container.destroy());
    this.clearEnemyProjectiles();

    this.enemies = [];
    this.projectiles = [];
    this.manaOrbs = [];
    this.waveActive = false;
    this.waveTransitionTimer = 0;
    this.guaranteedQueue = [];
    this.bossAddsTimer = 0;
    this.torchDrainTimer = 0;
    this.clearRitual();

    this.slowPools.forEach((pool) => pool.graphic.destroy());
    this.slowPools = [];
    this.playerSlowTimer = 0;
    this.lightShrinkTimer = 0;

    if (this.hud) {
      hideBossBar(this.hud);
    }
  }

  private clearEnemyProjectiles(): void {
    this.enemyProjectiles.forEach((p) => p.container.destroy());
    this.enemyProjectiles = [];
  }

  /** Возвращает игрока и камеру в исходное состояние партии. */
  private resetPlayerPosition(): void {
    this.playerX = GAME_CONFIG.PLAYER.START_X;
    this.playerY = GAME_CONFIG.PLAYER.START_Y;
    this.player.setPosition(this.playerX, this.playerY);
    this.playerVisual.shadow.setPosition(this.playerX + 2, this.playerY + 13);
    this.ambientGlow.setPosition(this.playerX, this.playerY);

    // Сбрасываем следы анимации, чтобы меню и новый спуск начинались ровно.
    this.playerVisual.figure.setPosition(0, 0).setRotation(0).setScale(1);
    this.playerVisual.armLeft.x = 0;
    this.playerVisual.armRight.x = 0;
    this.playerVisual.shadow.setScale(1).setAlpha(0.38);
    this.shotRecoil = 0;
    this.figureAnimTime = 0;
    this.stepDustTimer = 0;
    this.dashTimer = 0;
    this.dashCooldown = 0;
    this.dashDirX = 0;
    this.dashDirY = 0;
    this.dashHitEnemies.clear();
    this.lastMoveX = 0;
    this.lastMoveY = 0;
    this.aimGuide.setVisible(false);
  }

  /** Перерисовывает фон, если в лагере выбрана другая локация. */
  private refreshEnvironment(levelIndex: number): void {
    if (this.environment && this.environment.levelIndex === levelIndex) return;

    this.environment?.destroy();
    this.environment = drawCryptEnvironment(this, levelIndex);
    this.cracks = this.environment.cracks;
    this.torchLights = this.environment.torches;

    // Тьма вырезает свет по факелам: после смены карты её нужно обновить.
    if (this.darknessOverlay) {
      this.renderDarkness();
    }
  }

  /**
   * Метрика: открытые локации. Каждая отмечается один раз за визит строго по
   * возрастанию — так воронка location_1 → … → location_10 складывается и у
   * новых, и у вернувшихся игроков.
   */
  private trackUnlockedLocations(): void {
    while (this.trackedLocations < this.profile.unlockedLevels) {
      this.trackedLocations += 1;
      track(`location_${this.trackedLocations}_unlocked`);
    }
  }

  private showStartScreen(): void {
    // Первый показ лагеря за визит — точка «игра загрузилась до меню».
    if (!this.campTracked) {
      this.campTracked = true;
      track('game_ready');
    }
    this.trackUnlockedLocations();

    this.gameState = 'START';
    this.pendingDailyRun = null;
    this.runDaily = null;
    clearAllNotices(this);
    this.hud.container.setVisible(false);
    hideBossBar(this.hud);
    this.cooldownArc.clear();
    this.uiOverlay.removeAll(true);

    // Очищаем поле и ставим рыцаря в центр для красивого фона меню
    this.clearField();
    this.refreshEnvironment(this.selectedLevel);
    this.resetPlayerPosition();
    // Слои глубины возвращаем в исходное положение: в лагере рыцарь в центре.
    this.updateParallax();
    this.player.setAlpha(1);
    this.invulnRing.setVisible(false);

    // В лагере факел всегда горит ровно — кольцо света янтарное.
    this.currentPhase = getPhase(0);
    this.torchDrainTimer = 0;
    this.selectedDepth = Math.min(
      this.selectedDepth,
      this.profile.maxDepth[this.selectedLevel] ?? 0
    );
    this.applyCurrentPhase();

    drawStartScreen(
      this,
      this.uiOverlay,
      this.getProfileController(),
      () => this.startGame(),
      this.getSettingsController(),
      {
        index: this.selectedLevel,
        unlocked: this.profile.unlockedLevels,
        levels: LEVELS.map((level) => level.name),
        onChange: (index) => {
          this.selectedLevel = index;
          this.selectedDepth = Math.min(
            this.selectedDepth,
            this.profile.maxDepth[index] ?? 0
          );
          this.refreshEnvironment(index);
        },
        depth: this.selectedDepth,
        maxDepths: this.profile.maxDepth,
        onDepthChange: (depth) => {
          this.selectedDepth = clampDepth(depth);
        },
      },
      {
        selected: this.selectedClass,
        onChange: (key) => {
          this.selectedClass = key;
        },
      }
    );

    // Меню проявляется мягко, а не появляется одним кадром.
    this.uiOverlay.setAlpha(0);
    this.tweens.add({
      targets: this.uiOverlay,
      alpha: 1,
      duration: 420,
      ease: 'Quad.easeOut',
      // Лагерь показан и доступен — сообщаем платформе Game Ready.
      onComplete: () => notifyGameReady(),
    });
  }

  /** Запускает ежедневный спуск, если попытка на сегодня ещё не потрачена. */
  private startDailyRun(): void {
    // Клик по карточке во время запуска обычного спуска не должен
    // подменить его ежедневным.
    if (this.startingRun) return;
    const today = getDailyKey();
    if (this.profile.daily.key === today && this.profile.daily.used) return;
    this.pendingDailyRun = getDailyRun(today, this.profile.unlockedLevels);
    this.selectedLevel = this.pendingDailyRun.levelIndex;
    // «Спуск дня» всегда идёт по обычной, нулевой глубине.
    this.selectedDepth = 0;
    this.startGame();
  }

  /** Запускает спуск сразу, без кадра с лагерем между меню и переходом. */
  private startGame(): void {
    if (this.startingRun) return;
    // Закрытую локацию запустить нельзя.
    if (this.selectedLevel >= this.profile.unlockedLevels) return;
    // Глубина не может быть выше открытой в этой локации.
    this.selectedDepth = Math.min(
      this.selectedDepth,
      this.profile.maxDepth[this.selectedLevel] ?? 0
    );
    this.startingRun = true;

    // Меню убираем в том же кадре, где создаётся переход: арена под ним
    // не успевает мелькнуть. Переход живёт отдельно от uiOverlay, чтобы
    // beginRun мог спокойно очистить оверлей.
    this.uiOverlay.removeAll(true);
    const transitionLayer = this.add.container(0, 0).setDepth(100);
    playLocationTransition(
      this,
      transitionLayer,
      this.selectedLevel,
      () => {
        transitionLayer.destroy(true);
        this.startingRun = false;
      },
      () => this.beginRun()
    );
  }

  /** Сбрасывает партию и запускает первую волну выбранной локации. */
  private beginRun(): void {
    this.levelIndex = this.selectedLevel;
    // Ежедневный набор действует только на этот забег; обычный старт его снимает.
    this.runDaily = this.pendingDailyRun;
    this.pendingDailyRun = null;
    // Глубина фиксируется на весь забег. «Спуск дня» всегда идёт на нулевой.
    this.runDepth = this.runDaily ? 0 : clampDepth(this.selectedDepth);
    this.depthEffects = getDepthEffects(this.runDepth);
    // Класс фиксируется на весь забег: смена карточки в лагере не влияет на бой.
    this.runClass = this.selectedClass;
    this.refreshEnvironment(this.levelIndex);
    this.runAttempt = startAttempt();
    this.maxFloorReached = 1;
    track('run_start', {
      location: String(this.levelIndex + 1),
      attempt: this.runAttempt,
      depth: this.runDepth,
      control: isTouchUi() ? 'touch' : 'keyboard',
    });
    this.clearField();
    this.resetPlayerPosition();
    this.applyProfileBonuses();

    if (this.runDaily) {
      // Попытка тратится на старте: выход из боя не возвращает её.
      this.profile = consumeDailyAttempt(this.profile);
      saveProfile(this.profile);
      track('daily_start', {
        location: String(this.levelIndex + 1),
        trials: this.runDaily.trials.join(','),
      });
    }

    const trials = this.getRunTrials();
    if (trials.length > 0) {
      track('trial_start', {
        trials: trials.join(','),
        multiplier: Number(getTrialMultiplier(trials).toFixed(2)),
      });
    }

    // Дар мастерства выдаётся до восстановления HP: «Стойкость» сразу
    // повышает максимум, и запас заполняется уже с учётом бонуса.
    this.boons.clear();
    this.lastSparkUsed = false;
    this.grantMasteryBoon();

    this.hp = this.maxHp;
    this.mana = this.startMana;
    this.invulnTimer = 0;
    this.flashCharge = 0;
    this.flashTimer = 0;
    this.dashTimer = 0;
    this.dashCooldown = 0;
    this.shieldCooldown = 0;
    this.runRecorded = false;
    this.player.setAlpha(1);
    this.invulnRing.setVisible(false);

    // Новая партия всегда начинается со светлой фазы
    this.currentPhase = getPhase(0);
    this.torchDrainTimer = 0;
    this.applyCurrentPhase();

    this.score = 0;
    this.killsCount = 0;
    this.shotsFired = 0;
    this.shotsHit = 0;
    this.manaCollected = 0;
    this.survivalTime = 0;
    this.fireCooldown = 0;
    this.bossesKilled = 0;
    this.runKills = {};
    applyPlayerPalette(this.playerVisual, getPalette(this.profile.appearance));

    this.waveIndex = 0;
    this.waveSpawned = 0;
    this.waveSpawnTimer = 0;
    this.waveTransitionTimer = 0;
    this.waveActive = false;
    this.guaranteedQueue = [];
    this.bossAddsTimer = 0;
    // Первые полторы секунды после спуска тени стоят: игрок осматривается.
    this.graceTimer = GAME_CONFIG.RUN.START_GRACE;

    this.uiOverlay.removeAll(true);
    this.hud.container.setVisible(true).setAlpha(0);
    hideBossBar(this.hud);
    this.updateHUD(0);
    this.gameState = 'PLAYING';

    // HUD проявляется вместе с уходом меню.
    this.tweens.add({
      targets: this.hud.container,
      alpha: 1,
      duration: 420,
      ease: 'Quad.easeOut',
    });

    this.beginWave(0);
  }

  private buildStats(victory = false): GameOverStats {
    const accuracy = this.shotsFired > 0
      ? Math.round((this.shotsHit / this.shotsFired) * 100)
      : 0;

    // Испытания умножают очки до рекорда и Эха. В HUD во время боя
    // остаются «чистые» очки, бонус виден на экране итогов.
    const trialMultiplier = this.trialEffects.scoreMultiplier;

    return {
      score: Math.round(this.score * trialMultiplier),
      killsCount: this.killsCount,
      survivalTime: this.survivalTime,
      manaCollected: this.manaCollected,
      accuracy,
      wave: this.waveIndex + 1,
      wavesTotal: this.level.waves.length,
      floor: getFloorIndex(this.level, this.waveIndex) + 1,
      depth: this.runDepth,
      bossesKilled: this.bossesKilled,
      hp: this.hp,
      maxHp: this.maxHp,
      echoGained: 0,
      echoMultiplier: 1,
      trialMultiplier,
      trialsCount: this.getRunTrials().length,
      echoTotal: this.profile.echo,
      victory,
      daily: this.runDaily !== null,
      newlyUnlockedLevel: null,
      newAchievements: [],
    };
  }

  /** Записывает забег в профиль один раз и возвращает статистику для экрана. */
  private finishRun(victory: boolean): GameOverStats {
    const stats = this.buildStats(victory);

    if (this.runRecorded) {
      stats.echoGained = 0;
      stats.echoTotal = this.profile.echo;
      return stats;
    }

    this.runRecorded = true;
    const unlockedBefore = this.profile.unlockedLevels;
    const reward = applyRun(this.profile, {
      score: stats.score,
      survivalTime: stats.survivalTime,
      wave: stats.wave,
      victory,
      bossesKilled: stats.bossesKilled,
      rank: calculateRank(stats).letter,
      levelIndex: this.levelIndex,
      depth: this.runDepth,
      killsByType: this.runKills,
      daily: this.runDaily !== null,
      echoBonus: this.runDaily?.echoBonus,
    });
    // Дальше это обычный забег: кнопка на итогах не должна повторять ежедневный.
    this.runDaily = null;

    this.profile = reward.profile;
    // Победа могла открыть следующую локацию — отмечаем целью сразу.
    this.trackUnlockedLocations();

    // Достижения проверяются после записи забега: бестиарий уже пополнен.
    const newAchievements = evaluateAchievements(this.profile);
    if (newAchievements.length > 0) {
      this.profile = {
        ...this.profile,
        achievements: [...this.profile.achievements, ...newAchievements],
      };
      stats.newAchievements = newAchievements;
      // Чуть позже фанфар победы или звука поражения, чтобы не сливалось.
      playSynth(this, 'achievement', 0.9);
    }

    saveProfile(this.profile);
    stats.echoGained = reward.echoGained;
    stats.echoMultiplier = reward.echoMultiplier;
    stats.echoTotal = this.profile.echo;
    stats.newlyUnlockedLevel =
      this.profile.unlockedLevels > unlockedBefore ? this.profile.unlockedLevels : null;

    track('run_end', {
      result: victory ? 'victory' : 'death',
      location: String(this.levelIndex + 1),
      attempt: this.runAttempt,
      max_floor: stats.floor,
      max_wave: stats.wave,
      duration: Math.round(stats.survivalTime),
      score: stats.score,
      kills: stats.killsCount,
      depth: stats.depth,
      // Ежедневный спуск виден и в общем run_end, и отдельной целью ниже.
      daily: stats.daily,
    });

    if (stats.daily) {
      track('daily_finish', {
        result: victory ? 'victory' : 'death',
        location: String(this.levelIndex + 1),
      });
    }

    return stats;
  }

  private triggerGameOver(): void {
    if (this.gameState === 'GAMEOVER' || this.gameState === 'VICTORY') return;

    this.gameState = 'GAMEOVER';
    playSfx(this, 'gameOver');
    clearAllNotices(this);
    this.hud.container.setVisible(false);
    hideBossBar(this.hud);
    this.cooldownArc.clear();
    this.uiOverlay.removeAll(true);
    this.player.setAlpha(1);
    this.invulnRing.setVisible(false);
    this.clearEnemyProjectiles();

    drawGameOverScreen(
      this,
      this.uiOverlay,
      this.finishRun(false),
      () => {
        track('retry_click', { after: 'death', location: String(this.levelIndex + 1) });
        this.startGame();
      },
      () => this.showStartScreen()
    );
  }

  private triggerVictory(): void {
    if (this.gameState === 'GAMEOVER' || this.gameState === 'VICTORY') return;

    this.gameState = 'VICTORY';
    playSfx(this, 'gameSuccess');
    clearAllNotices(this);
    this.hud.container.setVisible(false);
    hideBossBar(this.hud);
    this.cooldownArc.clear();
    this.uiOverlay.removeAll(true);
    this.player.setAlpha(1);
    this.invulnRing.setVisible(false);
    this.clearEnemyProjectiles();

    const stats = this.finishRun(true);
    // После победы селектор в лагере сразу показывает новую локацию или
    // следующую открытую ступень глубины этой локации.
    if (stats.newlyUnlockedLevel !== null) {
      this.selectedLevel = stats.newlyUnlockedLevel - 1;
      this.selectedDepth = 0;
    } else {
      const maxDepth = this.profile.maxDepth[this.levelIndex] ?? 0;
      this.selectedDepth = Math.min(
        maxDepth,
        Math.min(MAX_DEPTH, this.runDepth + 1)
      );
    }

    drawVictoryScreen(
      this,
      this.uiOverlay,
      stats,
      () => {
        track('retry_click', { after: 'victory', location: String(this.levelIndex + 1) });
        this.startGame();
      },
      () => this.showStartScreen()
    );
  }

  // ============================================================================
  // 8. ПАУЗА ПО ESC
  // ============================================================================

  /** ESC: PLAYING → пауза, PAUSED → продолжить, в меню и на результатах — игнор. */
  private togglePause(): void {
    if (this.gameState === 'PLAYING') {
      this.pauseGame();
    } else if (this.gameState === 'PAUSED') {
      this.resumeGame();
    }
  }

  /** Замораживает партию и рисует экран паузы поверх HUD. */
  private pauseGame(): void {
    this.gameState = 'PAUSED';
    clearAllNotices(this);
    this.uiOverlay.removeAll(true);
    drawPauseScreen(
      this,
      this.uiOverlay,
      this.buildStats(false),
      () => this.resumeGame(),
      () => this.startGame(),
      () => {
        // Пауза → лагерь: забег брошен, это отдельный исход для статистики.
        if (!this.runRecorded) {
          track('run_end', {
            result: 'abandoned',
            location: String(this.levelIndex + 1),
            attempt: this.runAttempt,
            max_floor: getFloorIndex(this.level, this.waveIndex) + 1,
            max_wave: this.waveIndex + 1,
            duration: Math.round(this.survivalTime),
            score: this.score,
            kills: this.killsCount,
            depth: this.runDepth,
            daily: this.runDaily !== null,
          });
          if (this.runDaily) {
            track('daily_finish', {
              result: 'abandoned',
              location: String(this.levelIndex + 1),
            });
          }
        }
        this.showStartScreen();
      },
      this.getSettingsController(),
      this.runDaily === null
    );
  }

  /** Разморозка: статистика и таймеры не сбрасываются, игра идёт дальше. */
  private resumeGame(): void {
    if (this.gameState !== 'PAUSED') return;
    this.uiOverlay.removeAll(true);
    this.gameState = 'PLAYING';
  }

  // ============================================================================
  // 9. ФАЗЫ ФАКЕЛА
  // ============================================================================

  /** Условие смены фазы живёт в core/phases.ts (функция getPhase). */
  private checkPhaseChange(): void {
    const next = getPhase(this.score, this.trialEffects.phaseThresholdMultiplier);
    if (next === this.currentPhase) return;

    this.currentPhase = next;
    this.applyCurrentPhase();
    showPhaseNotice(this, this.currentPhase, PHASES[next].notice);
  }

  /** Применяет свойства текущей фазы: радиус света и свечение вокруг игрока. */
  private applyCurrentPhase(): void {
    const clearSight = this.boons.has('CLEAR_SIGHT')
      ? BOON_EFFECTS.CLEAR_SIGHT_LIGHT_MULTIPLIER
      : 1;

    let baseRadius = PHASES[this.currentPhase].lightRadius;

    // «Вечный факел» не даёт тьме отнять больше четверти света.
    if (this.currentPhase === 'DARK' && this.boons.has('ETERNAL_TORCH')) {
      baseRadius = Math.max(
        baseRadius,
        PHASES.LIGHT.lightRadius * BOON_EFFECTS.ETERNAL_TORCH_MIN_LIGHT
      );
    }

    const flashMultiplier =
      this.flashTimer > 0 ? GAME_CONFIG.TORCH_FLASH.LIGHT_MULTIPLIER : 1;

    // «Натиск»: к концу испытания факел тускнеет, сжимая круг света.
    let ritualLightMultiplier = 1;
    if (this.ritual?.kind === 'SURVIVAL') {
      const elapsed = Phaser.Math.Clamp(
        1 - this.ritual.timeLeft / this.ritual.duration,
        0,
        1
      );
      ritualLightMultiplier = Phaser.Math.Linear(
        RITUAL_VALUES.SURVIVAL_LIGHT_START_MULTIPLIER,
        RITUAL_VALUES.SURVIVAL_LIGHT_END_MULTIPLIER,
        elapsed
      );
    }

    baseRadius *=
      this.lightMultiplier * clearSight * flashMultiplier * ritualLightMultiplier;

    const drainRadius = this.getActiveDrainRadius();
    // Во время вспышки факел не даёт себя погасить.
    let radius =
      this.flashTimer <= 0 && this.torchDrainTimer > 0 && drainRadius !== null
        ? Math.min(baseRadius, drainRadius)
        : baseRadius;

    // Взрыв светоеда на несколько секунд сужает свет вокруг игрока.
    if (this.lightShrinkTimer > 0) {
      radius *= GAME_CONFIG.HAZARDS.LIGHT_DRAIN_FACTOR;
    }

    const ringColor = PHASES[this.currentPhase].ringColor;
    this.lightRingSoft.setStrokeStyle(7, ringColor, 1);
    this.lightRingBright.setStrokeStyle(1.5, ringColor, 1);

    this.setLightRadius(radius);
  }

  /** Радиус, до которого активный босс гасит факел (есть только у CHARGER). */
  private getActiveDrainRadius(): number | null {
    const boss = this.enemies.find((e) => e.isBoss);
    if (!boss) return null;
    return (boss.config as BossConfig).drainRadius ?? null;
  }
}
