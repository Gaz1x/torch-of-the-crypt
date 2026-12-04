import Phaser from 'phaser';
import type { EnemyConfig, EnemyTypeKey } from '../core/gameConfig';
import {
  OUTLINE,
  addVolume,
  fillPolygon,
  mirrorCoords,
  plate,
  rivet,
  seam,
  shade,
} from './artKit';

// ============================================================================
// ОТРИСОВКА ВРАГОВ (внешний вид тела, глаз, косметики)
// Полоски HP живут на сцене отдельно от контейнера: они не вращаются вместе
// с телом и появляются только после первого попадания.
//
// Фигура врага собирается из силуэта (bodyShape), одного-двух слоёв деталей
// в Graphics и глаз-дуг. Детали рисуются в локальных осях: +X — вперёд.
// На тёмном полу силуэт держат не заливки, а акцентные пластины и швы,
// поэтому детали берут цвет из strokeColor, а не из почти чёрного bodyColor.
// ============================================================================

export interface EnemyVisual {
  container: Phaser.GameObjects.Container;
  /** Внутренний контейнер тела: покачивание и отклик на попадание. */
  figure: Phaser.GameObjects.Container;
  bodyShape: Phaser.GameObjects.Shape;
  eyes: Phaser.GameObjects.Arc[];
  glow?: Phaser.GameObjects.Arc;
  eliteRing?: Phaser.GameObjects.Arc;
  hpBar?: Phaser.GameObjects.Rectangle;
  hpBarBack?: Phaser.GameObjects.Rectangle;
}

/** Глубина полосок: выше тел врагов, но ниже игрока. */
const HP_BAR_DEPTH = 10;

interface Eye {
  eye: Phaser.GameObjects.Arc;
  halo: Phaser.GameObjects.Arc;
}

/** Глаз с мягким ореолом: ореол добавляется раньше самого глаза. */
function createEye(
  scene: Phaser.Scene,
  x: number,
  y: number,
  radius: number,
  color: number
): Eye {
  const halo = scene.add
    .circle(x, y, radius * 2.4, color, 0.22)
    .setBlendMode(Phaser.BlendModes.ADD);
  const eye = scene.add.circle(x, y, radius, color);
  return { eye, halo };
}

interface HpBar {
  hpBar: Phaser.GameObjects.Rectangle;
  hpBarBack: Phaser.GameObjects.Rectangle;
}

/** Полоска в стиле интерфейса: тёмная подложка, латунная рамка, кровь. */
function createHpBar(scene: Phaser.Scene, width: number): HpBar {
  const hpBarBack = scene.add
    .rectangle(0, 0, width + 4, 9, 0x0a1019, 0.88)
    .setStrokeStyle(1, 0xb08a4a, 0.6)
    .setDepth(HP_BAR_DEPTH)
    .setVisible(false);

  const hpBar = scene.add
    .rectangle(-width / 2, 0, width, 5, 0xdc2626)
    .setOrigin(0, 0.5)
    .setDepth(HP_BAR_DEPTH + 0.1)
    .setVisible(false);

  return { hpBar, hpBarBack };
}

// Во всех полигонах ниже нужен setOrigin(0): точки Polygon рисуются минус
// displayOrigin (origin * размер), и без него фигура со смещёнными точками
// сдвигается на полразмера влево-вверх относительно заданной позиции.
export function createEnemyVisual(
  scene: Phaser.Scene,
  type: EnemyTypeKey,
  cfg: EnemyConfig,
  x: number,
  y: number
): EnemyVisual {
  const r = cfg.radius;
  const body = cfg.bodyColor;
  const accent = cfg.strokeColor;
  const light = cfg.lightStrokeColor;

  // Палитра деталей: тело чуть светлее конфига, пластины — из акцента.
  const flesh = shade(body, 34);
  const fleshDark = shade(body, 14);
  const robe = shade(accent, -56);
  const robeLight = shade(accent, -34);
  const armor = shade(accent, -8);
  const armorDark = shade(accent, -32);
  const bone = shade(light, -24);

  const container = scene.add.container(x, y).setDepth(9);
  const eyes: Phaser.GameObjects.Arc[] = [];
  let bodyShape: Phaser.GameObjects.Shape;
  let glow: Phaser.GameObjects.Arc | undefined;
  let eliteRing: Phaser.GameObjects.Arc | undefined;
  let hpBar: Phaser.GameObjects.Rectangle | undefined;
  let hpBarBack: Phaser.GameObjects.Rectangle | undefined;

  // Элиты носят то же тело, что и базовый тип: ELITE_BRUTE → BRUTE.
  const baseType = (type.startsWith('ELITE_') ? type.slice('ELITE_'.length) : type) as EnemyTypeKey;
  const isElite = cfg.elite === true;

  switch (baseType) {
    case 'HOUND': {
      const shadowAura = scene.add.circle(0, 0, r + 6, 0x450a1a, 0.3);
      const back = scene.add.graphics();

      // Хвост и уши — позади тела.
      fillPolygon(back, [-2, -4, -18, -10, -11, 0, -18, 10, -2, 4], fleshDark, accent, 0.55);
      fillPolygon(back, [-6, -7, -14, -13, -9, -3], flesh, accent, 0.7);
      fillPolygon(back, [-6, 7, -14, 13, -9, 3], flesh, accent, 0.7);

      bodyShape = scene.add
        .polygon(0, 0, [r + 4, 0, -r, -r * 0.75, -r * 0.4, 0, -r, r * 0.75], flesh)
        .setOrigin(0)
        .setStrokeStyle(2, accent);

      const front = scene.add.graphics();

      // Морда, клыки и лапы.
      fillPolygon(front, [r - 1, -3.5, r + 7, 0, r - 1, 3.5], flesh, OUTLINE);
      fillPolygon(front, [8, -4, 13, -2.6, 11, -0.6], bone, undefined);
      fillPolygon(front, [8, 4, 13, 2.6, 11, 0.6], bone, undefined);
      fillPolygon(front, [0, -r * 0.62, 7, -r * 0.5, 4, -r * 0.25], fleshDark, OUTLINE);
      fillPolygon(front, [0, r * 0.62, 7, r * 0.5, 4, r * 0.25], fleshDark, OUTLINE);

      // Шипастый ошейник.
      seam(front, 2, -6, 2, 6, accent, 0.7, 2);
      for (let i = -1; i <= 1; i += 1) {
        fillPolygon(front, [2, i * 3.2, 6, i * 3.2 - 2, 6, i * 3.2 + 2], armor, OUTLINE);
      }
      seam(front, -4, -6, -6, 0, light, 0.3);
      seam(front, -4, 6, -6, 0, light, 0.3);

      const e1 = createEye(scene, 5, -3, 2, cfg.eyeColor);
      const e2 = createEye(scene, 5, 3, 2, cfg.eyeColor);
      eyes.push(e1.eye, e2.eye);

      container.add([
        shadowAura,
        back,
        bodyShape,
        front,
        e1.halo,
        e2.halo,
        e1.eye,
        e2.eye,
      ]);
      break;
    }

    case 'WATCHER': {
      const shadowAura = scene.add.circle(0, 0, r + 6, 0x042f2e, 0.32);
      const back = scene.add.graphics();

      // Капюшон и рукава.
      fillPolygon(
        back,
        [0, -r - 3, -r - 4, -6, -r + 2, 0, -r - 4, 6, 0, r + 3],
        robe,
        accent,
        0.8
      );
      fillPolygon(back, [-1, -7, -r - 2, -10, -r + 1, -3, -3, -2], robeLight, accent, 0.6);
      fillPolygon(back, [-1, 7, -r - 2, 10, -r + 1, 3, -3, 2], robeLight, accent, 0.6);

      bodyShape = scene.add.circle(0, 0, r, flesh).setStrokeStyle(2, accent);

      const front = scene.add.graphics();

      // Складки рясы и пояс.
      seam(front, 4, -8, 6, -2, light, 0.35);
      seam(front, 4, 8, 6, 2, light, 0.35);
      seam(front, -2, 0, -7, 0, accent, 0.6, 1.6);
      rivet(front, -1, 0, accent, 1.2);

      // Фонарь на цепи.
      seam(front, 9, -6, 15, -2, accent, 0.65);
      fillPolygon(front, [15, -3, 23, -5, 23, 5, 15, 3], armorDark, OUTLINE);
      seam(front, 19, -5, 19, 5, armor, 0.9, 1.2);

      const lantern = scene.add
        .circle(7, 0, 7, cfg.eyeColor, 0.18)
        .setBlendMode(Phaser.BlendModes.ADD);
      glow = scene.add.circle(7, 0, 4, cfg.eyeColor, 0.9);
      const pupil = scene.add.circle(8, 0, 1.8, 0x042f2e, 0.9);
      eyes.push(glow);

      container.add([shadowAura, back, bodyShape, front, lantern, glow, pupil]);
      break;
    }

    case 'SWARMER': {
      const shadowAura = scene.add.circle(0, 0, r + 5, 0x3b0764, 0.3);
      const back = scene.add.graphics();

      // Перепончатые крылья и жало.
      fillPolygon(back, [-1, -3, -17, -15, -6, -1], robe, accent, 0.7);
      fillPolygon(back, [-1, 3, -17, 15, -6, 1], robe, accent, 0.7);
      fillPolygon(back, [-8, 0, -18, -3.5, -12, 0, -18, 3.5], armor, OUTLINE);

      bodyShape = scene.add
        .polygon(0, 0, [14, 0, -10, -10, -5, 0, -10, 10], flesh)
        .setOrigin(0)
        .setStrokeStyle(2, accent);

      const front = scene.add.graphics();

      // Сегменты хитина и жвала.
      fillPolygon(front, [10, -2.5, 13, 0, 10, 2.5], armor, light, 0.7);
      seam(front, 1, -6, 4, 0, light, 0.3);
      seam(front, 1, 6, 4, 0, light, 0.3);
      seam(front, -4, -5, -2, 0, armor, 0.7);
      seam(front, -4, 5, -2, 0, armor, 0.7);
      rivet(front, -2, 0, light, 1.1);

      const e1 = createEye(scene, 5, -3, 2, cfg.eyeColor);
      const e2 = createEye(scene, 5, 3, 2, cfg.eyeColor);
      const e3 = createEye(scene, 9, 0, 1.8, cfg.eyeColor);
      eyes.push(e1.eye, e2.eye, e3.eye);

      container.add([
        shadowAura,
        back,
        bodyShape,
        front,
        e1.halo,
        e2.halo,
        e3.halo,
        e1.eye,
        e2.eye,
        e3.eye,
      ]);
      break;
    }

    case 'BRUTE': {
      const shadowAura = scene.add.circle(0, 0, r + 7, 0x450a0a, 0.34);
      const back = scene.add.graphics();

      // Наплечники за корпусом.
      plate(back, [0, -12, 14, -18, 19, -8, 4, -4], armorDark);
      plate(back, mirrorCoords([0, -12, 14, -18, 19, -8, 4, -4]), armorDark);

      bodyShape = scene.add.circle(0, 0, r, flesh).setStrokeStyle(3, accent);

      const front = scene.add.graphics();

      // Рога.
      const horn = [9, -9, 25, -15, 21, -4, 12, -5];
      plate(front, horn, armor);
      plate(front, mirrorCoords(horn), armor);
      fillPolygon(front, [12, -8, 21, -11, 18, -6], light, 0.6);

      // Нагрудная пластина с заклёпками.
      const chest = [8, -8, 14, -3, 12, 5, 4, 9, -4, 5, -5, -4, 1, -9];
      plate(front, chest, armorDark);
      for (const [rx, ry] of [
        [9, -3],
        [7, 4],
        [1, 7],
        [-2, 1],
        [3, -6],
      ]) {
        rivet(front, rx, ry, armor, 1.2);
      }

      // Кулаки и пояс.
      plate(front, [13, -13, 20, -10, 18, -4, 12, -6], armorDark);
      plate(front, [13, 13, 20, 10, 18, 4, 12, 6], armorDark);
      seam(front, -3, -10, -3, 10, accent, 0.7, 1.6);

      if (isElite) {
        // Костяные шипы и череп на плече.
        for (let i = 0; i < 3; i += 1) {
          fillPolygon(
            front,
            [2 + i * 6, -14 - i, 6 + i * 6, -21 - i * 2, 9 + i * 6, -13 - i],
            bone,
            OUTLINE
          );
        }
        front.fillStyle(shade(bone, 30), 0.95);
        front.fillCircle(4, -16, 4);
        front.fillStyle(OUTLINE, 1);
        front.fillCircle(3, -17, 1.1);
        front.fillCircle(6, -17, 1.1);
      }

      const e1 = createEye(scene, 10, -7, 3.5, cfg.eyeColor);
      const e2 = createEye(scene, 10, 7, 3.5, cfg.eyeColor);
      eyes.push(e1.eye, e2.eye);

      container.add([
        shadowAura,
        back,
        bodyShape,
        front,
        e1.halo,
        e2.halo,
        e1.eye,
        e2.eye,
      ]);
      break;
    }

    case 'SPITTER': {
      const shadowAura = scene.add.circle(0, 0, r + 6, 0x2e1065, 0.34);
      const back = scene.add.graphics();

      // Плащ с подкладкой.
      fillPolygon(back, [0, -13, -17, -8, -11, 0, -17, 8, 0, 13], robe, accent, 0.7);
      fillPolygon(back, [0, -10, -13, -6, -9, 0, -13, 6, 0, 10], robeLight, accent, 0.5);

      bodyShape = scene.add.circle(0, 0, r, flesh).setStrokeStyle(2, accent);

      const front = scene.add.graphics();

      // Мешок спор на груди.
      fillPolygon(front, [1, -7, 9, -5, 11, 0, 9, 5, 1, 7, -1, 0], armorDark, OUTLINE);
      front.fillStyle(light, 0.85);
      front.fillCircle(5, -2.5, 1.6);
      front.fillCircle(7, 1.5, 1.4);
      front.fillCircle(3.5, 2.5, 1.2);

      // Капюшон и складки.
      seam(front, 2, -9, 5, -3, light, 0.4);
      seam(front, 2, 9, 5, 3, light, 0.4);
      seam(front, -2, -10, -4, 0, armor, 0.6);
      seam(front, -2, 10, -4, 0, armor, 0.6);

      // Посох с шаром.
      const staff = scene.add.rectangle(15, 7, 20, 3, 0x64748b);
      const staffRing = scene.add.rectangle(20, 7, 2, 5, 0xb08a4a);
      glow = scene.add.circle(25, 7, 6, 0xa855f7, 0.85).setStrokeStyle(1, 0xf5d0fe);
      const orbHalo = scene.add
        .circle(25, 7, 14, 0xa855f7, 0.22)
        .setBlendMode(Phaser.BlendModes.ADD);

      scene.tweens.add({
        targets: orbHalo,
        scale: 1.25,
        alpha: 0.1,
        duration: 900,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.easeInOut',
      });

      const e1 = createEye(scene, 5, -4, 2.2, cfg.eyeColor);
      const e2 = createEye(scene, 5, 4, 2.2, cfg.eyeColor);
      eyes.push(e1.eye, e2.eye);

      container.add([
        shadowAura,
        back,
        bodyShape,
        front,
        staff,
        staffRing,
        orbHalo,
        glow,
        e1.halo,
        e2.halo,
        e1.eye,
        e2.eye,
      ]);
      break;
    }

    case 'BOMBER': {
      const shadowAura = scene.add.circle(0, 0, r + 7, 0x450a0a, 0.38);
      const back = scene.add.graphics();

      // Шипы по кругу.
      back.fillStyle(armor, 0.95);
      back.lineStyle(1, OUTLINE, 0.9);
      for (let i = 0; i < 8; i += 1) {
        const angle = (Math.PI * 2 * i) / 8;
        const bx = Math.cos(angle) * (r - 2);
        const by = Math.sin(angle) * (r - 2);
        back.fillTriangle(
          bx,
          by,
          bx + Math.cos(angle + 0.35) * 9,
          by + Math.sin(angle + 0.35) * 9,
          bx + Math.cos(angle - 0.35) * 9,
          by + Math.sin(angle - 0.35) * 9
        );
      }

      bodyShape = scene.add.circle(0, 0, r, flesh).setStrokeStyle(2.5, accent);

      const front = scene.add.graphics();

      // Бинты и цепи, стягивающие тело.
      for (let i = -1; i <= 1; i += 1) {
        seam(front, -r * 0.5, i * 7, r * 0.55, i * 7 - 3, shade(armor, 60), 0.45, 1.6);
      }
      seam(front, -8, -10, 10, 10, armor, 0.8);

      // Трещины: светятся, как лава под коркой.
      front.lineStyle(2, 0xef4444, 0.85);
      front.beginPath();
      front.moveTo(-6, -8);
      front.lineTo(1, -3);
      front.lineTo(-2, 3);
      front.lineTo(5, 7);
      front.strokePath();
      front.beginPath();
      front.moveTo(1, -3);
      front.lineTo(10, -1);
      front.strokePath();

      const crackGlow = scene.add
        .circle(0, 0, 6, 0xef4444, 0.35)
        .setBlendMode(Phaser.BlendModes.ADD);

      glow = scene.add.circle(0, 0, 7, 0xef4444, 0.9).setStrokeStyle(1, 0xfecaca);

      scene.tweens.add({
        targets: crackGlow,
        scale: 1.5,
        alpha: 0.15,
        duration: 700,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.easeInOut',
      });

      if (isElite) {
        // Нарывные мешки гнили.
        for (const [px, py] of [
          [-6, -6],
          [6, -8],
          [4, 8],
        ]) {
          front.fillStyle(0x65a30d, 0.6);
          front.fillCircle(px, py, 3.4);
          front.fillStyle(0xbef264, 0.9);
          front.fillCircle(px - 0.8, py - 0.8, 1.4);
        }
      }

      const e1 = createEye(scene, 7, -5, 2.2, cfg.eyeColor);
      const e2 = createEye(scene, 7, 5, 2.2, cfg.eyeColor);
      eyes.push(e1.eye, e2.eye);

      container.add([
        shadowAura,
        back,
        bodyShape,
        front,
        crackGlow,
        glow,
        e1.halo,
        e2.halo,
        e1.eye,
        e2.eye,
      ]);
      break;
    }

    case 'SHARD': {
      // Осколочник: один вытянутый гранёный кристалл вместо тела.
      const shadowAura = scene.add.circle(0, 0, r + 10, 0x083344, 0.3);

      bodyShape = scene.add
        .polygon(0, 0, [r + 10, 0, 3, -r * 0.95, -r * 0.55, 0, 3, r * 0.95], flesh)
        .setOrigin(0)
        .setStrokeStyle(2.5, accent);

      const front = scene.add.graphics();

      // Верхняя грань и внутренние сколы.
      fillPolygon(
        front,
        [r + 8, -1, 3, -r * 0.6, -1, -1, 3, -r * 0.12],
        shade(accent, -35),
        undefined
      );
      fillPolygon(
        front,
        [r + 8, 1, 3, r * 0.6, -1, 1, 3, r * 0.12],
        shade(accent, -62),
        undefined
      );
      seam(front, 3, -r * 0.9, r * 0.55, -2, light, 0.45);
      seam(front, 3, r * 0.9, r * 0.55, 2, light, 0.3);
      seam(front, -r * 0.4, 0, 3, 0, light, 0.5);

      const core = scene.add
        .circle(2, 0, 4.5, light, 0.95)
        .setBlendMode(Phaser.BlendModes.ADD);
      glow = core;

      // Осколки-спутники позади.
      const shards = scene.add.graphics();
      shards.fillStyle(shade(light, -20), 0.85);
      shards.fillTriangle(-r - 8, -10, -r - 2, -14, -r - 4, -5);
      shards.fillTriangle(-r - 6, 9, -r, 5, -r - 8, 2);
      shards.fillStyle(light, 0.6);
      shards.fillTriangle(-r - 5, -9, -r - 3, -12, -r - 3, -6);

      const e1 = createEye(scene, 8, -3.5, 1.8, cfg.eyeColor);
      const e2 = createEye(scene, 8, 3.5, 1.8, cfg.eyeColor);
      eyes.push(e1.eye, e2.eye);

      container.add([
        shadowAura,
        shards,
        bodyShape,
        front,
        core,
        e1.halo,
        e2.halo,
        e1.eye,
        e2.eye,
      ]);
      break;
    }

    case 'SCRIBE': {
      // Переписчик: сгорбленный капюшон с клювом и парящий лист перед лицом.
      const shadowAura = scene.add.circle(0, 0, r + 9, 0x2a2110, 0.3);
      const back = scene.add.graphics();

      // Рукава и подол рясы.
      fillPolygon(back, [1, -9, -r - 2, -11, -r + 1, -2, -1, -4], robe, accent, 0.55);
      fillPolygon(back, [1, 9, -r - 2, 11, -r + 1, 2, -1, 4], robe, accent, 0.55);

      bodyShape = scene.add
        .polygon(0, 0, [r + 5, 0, 0, -r, -r * 1.2, -r * 0.6, -r * 1.2, r * 0.6, 0, r], robeLight)
        .setOrigin(0)
        .setStrokeStyle(2, accent);

      const front = scene.add.graphics();

      // Внутренняя тень капюшона и клюв.
      fillPolygon(
        front,
        [r * 0.55, 0, -r * 0.35, -r * 0.65, -r * 0.75, 0, -r * 0.35, r * 0.65],
        shade(robe, -20),
        undefined
      );
      fillPolygon(front, [r * 0.5, -1.5, r + 7, 0, r * 0.5, 1.5], armor, OUTLINE);
      seam(front, -r * 0.9, -r * 0.5, -r * 0.45, 0, accent, 0.6);
      seam(front, -r * 0.9, r * 0.5, -r * 0.45, 0, accent, 0.6);

      // Перо в руке.
      seam(front, -r * 0.4, r * 0.7, r * 0.9, -r * 0.5, 0xf5f5f4, 0.85, 1.4);
      fillPolygon(front, [r * 0.7, -r * 0.55, r * 1.1, -r * 0.75, r * 0.95, -r * 0.35], 0xe7e5e4, undefined);

      // Лист с руной парит перед капюшоном.
      const page = scene.add
        .rectangle(r + 9, -6, 12, 15, 0xd6c9a3, 0.92)
        .setRotation(-0.3)
        .setStrokeStyle(1, 0x8a7340, 0.9);
      const rune = scene.add.graphics();
      rune.lineStyle(1.5, 0xb45309, 0.9);
      rune.lineBetween(r + 5, -9, r + 13, -9);
      rune.lineBetween(r + 5, -5, r + 11, -5);

      const e1 = createEye(scene, 6, -3, 1.8, cfg.eyeColor);
      const e2 = createEye(scene, 6, 3, 1.8, cfg.eyeColor);
      eyes.push(e1.eye, e2.eye);

      container.add([
        shadowAura,
        back,
        bodyShape,
        front,
        page,
        rune,
        e1.halo,
        e2.halo,
        e1.eye,
        e2.eye,
      ]);
      break;
    }

    case 'SLAG': {
      // Шлаковик: тяжёлый неровный ком с одной сквозной трещиной.
      const shadowAura = scene.add.circle(0, 0, r + 10, 0x2a1208, 0.34);

      bodyShape = scene.add
        .polygon(
          0,
          0,
          [
            r * 0.9,
            -r * 0.5,
            r * 0.2,
            -r * 0.95,
            -r * 0.7,
            -r * 0.8,
            -r * 1.05,
            -r * 0.1,
            -r * 0.85,
            r * 0.7,
            -r * 0.1,
            r * 0.95,
            r * 0.75,
            r * 0.6,
            r,
            0,
          ],
          flesh
        )
        .setOrigin(0)
        .setStrokeStyle(3, accent);

      const front = scene.add.graphics();

      // Наплывы корки и обломки породы.
      fillPolygon(
        front,
        [-r * 0.2, -r * 0.7, r * 0.45, -r * 0.55, r * 0.3, -r * 0.1, -r * 0.35, -r * 0.15],
        armorDark,
        OUTLINE
      );
      fillPolygon(
        front,
        [-r * 0.6, r * 0.15, r * 0.05, r * 0.05, -r * 0.15, r * 0.6, -r * 0.7, r * 0.45],
        shade(accent, -68),
        OUTLINE
      );
      rivet(front, r * 0.4, -r * 0.35, armor, 1.8);
      rivet(front, -r * 0.45, -r * 0.3, armor, 1.6);
      rivet(front, r * 0.1, r * 0.5, armor, 1.5);

      // Одна широкая светящаяся трещина через всё тело.
      front.lineStyle(3, 0xf97316, 0.9);
      front.beginPath();
      front.moveTo(-r * 0.7, -r * 0.35);
      front.lineTo(-2, 0);
      front.lineTo(-r * 0.25, r * 0.55);
      front.lineTo(r * 0.6, r * 0.25);
      front.strokePath();
      front.lineStyle(1, 0xfdba74, 0.7);
      front.beginPath();
      front.moveTo(-r * 0.55, -r * 0.25);
      front.lineTo(0, 0.5);
      front.lineTo(-r * 0.15, r * 0.4);
      front.strokePath();

      // Дымные отдушины.
      seam(front, -r * 0.75, -r * 0.55, -r * 0.5, -r * 0.65, 0x0b0f17, 0.9, 2);
      seam(front, r * 0.2, r * 0.7, r * 0.45, r * 0.5, 0x0b0f17, 0.9, 2);

      const ember = scene.add.circle(0, 0, 8, 0xfb923c, 0.5).setBlendMode(Phaser.BlendModes.ADD);
      glow = ember;

      const e1 = createEye(scene, 9, -5, 2.4, cfg.eyeColor);
      const e2 = createEye(scene, 9, 5, 2.4, cfg.eyeColor);
      eyes.push(e1.eye, e2.eye);

      container.add([
        shadowAura,
        bodyShape,
        front,
        ember,
        e1.halo,
        e2.halo,
        e1.eye,
        e2.eye,
      ]);
      break;
    }

    case 'FROST_REAPER': {
      // Стылый жнец: высокий капюшон и ледяная коса.
      const shadowAura = scene.add.circle(0, 0, r + 6, 0x082f49, 0.34);
      const back = scene.add.graphics();

      // Капюшон и морозный плащ.
      fillPolygon(
        back,
        [4, -r - 8, -r - 5, -r * 0.5, -r + 2, 0, -r - 5, r * 0.5, 4, r + 8],
        robe,
        accent,
        0.85
      );
      fillPolygon(back, [-r - 6, -r * 0.2, -r + 1, 0, -r - 6, r * 0.3], robeLight, light, 0.45);

      bodyShape = scene.add.circle(0, 0, r, flesh).setStrokeStyle(2, accent);

      const front = scene.add.graphics();

      // Ледяные шипы на плечах.
      plate(front, [2, -12, 12, -18, 16, -9, 6, -7], armor);
      plate(front, mirrorCoords([2, -12, 12, -18, 16, -9, 6, -7]), armor);
      seam(front, -2, -10, -6, 0, light, 0.45);
      seam(front, -2, 10, -6, 0, light, 0.45);

      // Коса: древко и ледяной полумесяц.
      const shaft = scene.add.rectangle(4, -r - 2, 3, r * 1.9, 0x64748b).setRotation(0.35);
      const blade = scene.add.graphics();
      blade.lineStyle(4, light, 0.95);
      blade.beginPath();
      blade.arc(4, -r - 2, r * 0.9, Math.PI * 1.05, Math.PI * 1.75);
      blade.strokePath();
      blade.lineStyle(1.5, 0xf0f9ff, 0.85);
      blade.beginPath();
      blade.arc(4, -r - 2, r * 0.78, Math.PI * 1.08, Math.PI * 1.7);
      blade.strokePath();
      glow = scene.add.circle(4, -r - 2, 6, light, 0.5).setBlendMode(Phaser.BlendModes.ADD);

      const e1 = createEye(scene, 6, -3, 1.8, cfg.eyeColor);
      const e2 = createEye(scene, 6, 3, 1.8, cfg.eyeColor);
      eyes.push(e1.eye, e2.eye);

      container.add([
        shadowAura,
        back,
        shaft,
        blade,
        bodyShape,
        front,
        glow,
        e1.halo,
        e2.halo,
        e1.eye,
        e2.eye,
      ]);
      break;
    }

    case 'LIGHT_EATER': {
      // Светоед: тёмная сфера с пастью, вытягивающей свет.
      const shadowAura = scene.add.circle(0, 0, r + 8, 0x2e1065, 0.38);
      const drainHalo = scene.add
        .circle(0, 0, r + 4, light, 0.12)
        .setBlendMode(Phaser.BlendModes.ADD);

      const back = scene.add.graphics();

      // Лепестки-щупальца позади сферы.
      for (let i = 0; i < 5; i += 1) {
        const angle = Math.PI * 0.6 + (i * Math.PI * 0.4) / 4;
        const bx = Math.cos(angle) * (r - 4);
        const by = Math.sin(angle) * (r - 4);
        fillPolygon(
          back,
          [bx, by, bx - 16, by - 6 + i * 3, bx - 10, by + 4],
          robeLight,
          accent,
          0.6
        );
      }

      bodyShape = scene.add.circle(0, 0, r, flesh).setStrokeStyle(2.5, accent);

      const front = scene.add.graphics();

      // Пасть: тёмный овал с зубами.
      front.fillStyle(0x05020c, 0.95);
      front.fillEllipse(6, 0, r * 0.9, r * 0.62);
      front.lineStyle(1.5, light, 0.7);
      front.strokeEllipse(6, 0, r * 0.9, r * 0.62);

      for (let i = 0; i < 4; i += 1) {
        const ty = -r * 0.22 + i * (r * 0.15);
        fillPolygon(front, [7 + i * 2, ty, 11 + i * 2, ty + 2.4, 7 + i * 2, ty + 4.8], 0xe9d5ff, undefined);
      }

      // Обрывки света, застрявшие в теле.
      seam(front, -r * 0.6, -r * 0.35, -r * 0.2, -r * 0.15, light, 0.45);
      seam(front, -r * 0.55, r * 0.3, -r * 0.15, r * 0.1, light, 0.35);

      const core = scene.add.circle(-6, 0, 7, light, 0.55).setBlendMode(Phaser.BlendModes.ADD);
      glow = core;

      scene.tweens.add({
        targets: [drainHalo, core],
        scale: 1.25,
        alpha: 0.2,
        duration: 900,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.easeInOut',
      });

      const e1 = createEye(scene, 2, -6, 1.8, cfg.eyeColor);
      eyes.push(e1.eye);

      container.add([
        shadowAura,
        drainHalo,
        back,
        bodyShape,
        front,
        core,
        e1.halo,
        e1.eye,
      ]);
      break;
    }

    case 'DROWNED': {
      // Утопленник: раздутое тело, водоросли и крюк.
      const shadowAura = scene.add.circle(0, 0, r + 8, 0x03212b, 0.32);
      const back = scene.add.graphics();

      // Водоросли и мокрая грива.
      back.lineStyle(2.5, accent, 0.75);
      for (let i = 0; i < 3; i += 1) {
        back.beginPath();
        back.moveTo(-r * 0.7, -8 + i * 7);
        back.lineTo(-r - 4, -12 + i * 7);
        back.lineTo(-r + 1, -4 + i * 6);
        back.strokePath();
      }

      bodyShape = scene.add
        .polygon(
          0,
          0,
          [
            r * 0.95,
            -r * 0.3,
            r * 0.55,
            -r * 0.9,
            -r * 0.15,
            -r,
            -r * 0.85,
            -r * 0.55,
            -r,
            0,
            -r * 0.7,
            r * 0.72,
            0.1,
            r,
            r * 0.75,
            r * 0.62,
          ],
          flesh
        )
        .setOrigin(0)
        .setStrokeStyle(2, accent);

      const front = scene.add.graphics();

      // Рёбра, ракушки и стекающая вода.
      seam(front, -r * 0.15, -r * 0.6, -r * 0.05, r * 0.6, light, 0.4, 1.4);
      for (let i = 0; i < 3; i += 1) {
        seam(front, -r * 0.5, -r * 0.35 + i * 6, r * 0.15, -r * 0.5 + i * 6, armor, 0.7);
      }
      for (const [bx, by] of [
        [-r * 0.45, r * 0.25],
        [-r * 0.2, -r * 0.55],
        [r * 0.35, r * 0.4],
      ]) {
        front.fillStyle(0x94a3b8, 0.75);
        front.fillCircle(bx, by, 2.2);
      }

      // Крюк в руке.
      fillPolygon(
        front,
        [r * 0.55, r * 0.35, r * 1.15, r * 0.25, r * 1.15, r * 0.5, r * 0.55, r * 0.55],
        0x94a3b8,
        OUTLINE
      );
      front.lineStyle(2.5, 0xcbd5e1, 0.95);
      front.beginPath();
      front.arc(r * 1.2, r * 0.5, 5, -Math.PI * 0.4, Math.PI * 0.7);
      front.strokePath();

      glow = scene.add.circle(6, 0, 6, light, 0.35).setBlendMode(Phaser.BlendModes.ADD);

      const e1 = createEye(scene, 6, 0, 3.4, cfg.eyeColor);
      eyes.push(e1.eye);

      container.add([shadowAura, back, bodyShape, front, glow, e1.halo, e1.eye]);
      break;
    }

    case 'ASH_PRIEST': {
      // Пепельный жрец: высокий колпак, кадило и посох с углём.
      const shadowAura = scene.add.circle(0, 0, r + 7, 0x2a1305, 0.32);
      const back = scene.add.graphics();

      // Длинная ряса.
      fillPolygon(
        back,
        [4, -r - 5, -r - 6, -r * 0.6, -r - 2, 0, -r - 6, r * 0.6, 4, r + 5],
        robe,
        accent,
        0.85
      );
      fillPolygon(
        back,
        [0, -r * 0.7, -r - 2, -r * 0.3, -r + 1, 0, -r - 2, r * 0.3, 0, r * 0.7],
        robeLight,
        accent,
        0.5
      );

      bodyShape = scene.add.circle(0, 0, r, flesh).setStrokeStyle(2, accent);

      const front = scene.add.graphics();

      // Колпак и складки.
      fillPolygon(front, [3, -11, 9, -6, 7, 6, -3, 9, -7, -2, -5, -9], armorDark, OUTLINE);
      seam(front, 3, -10, 5, 5, accent, 0.7);
      seam(front, -1, -8, -3, 6, accent, 0.5);
      seam(front, 0, 10, 3, 3, armor, 0.7);

      // Пепел, осевший на рясе.
      front.fillStyle(0xd6d3d1, 0.6);
      front.fillCircle(-5, 4, 1.6);
      front.fillCircle(2, -6, 1.2);
      front.fillCircle(6, 8, 1.4);

      // Кадило на цепи.
      seam(front, 8, -6, 15, 1, 0xb08a4a, 0.85, 1.2);
      fillPolygon(front, [14, 0, 20, -2, 21, 3, 15, 4], 0x78716c, OUTLINE);
      const censer = scene.add
        .circle(18, 4, 4, 0xfb923c, 0.85)
        .setBlendMode(Phaser.BlendModes.ADD);
      glow = censer;

      scene.tweens.add({
        targets: censer,
        alpha: 0.45,
        scale: 1.15,
        duration: 1000,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.easeInOut',
      });

      // Посох с тлеющим углём.
      const staff = scene.add.rectangle(13, -8, 22, 3, 0x78716c).setRotation(-0.25);
      const ember = scene.add.circle(23, -11, 4, 0xfbbf24, 0.9).setBlendMode(Phaser.BlendModes.ADD);

      const e1 = createEye(scene, 5, -3.5, 2.2, cfg.eyeColor);
      const e2 = createEye(scene, 5, 3.5, 2.2, cfg.eyeColor);
      eyes.push(e1.eye, e2.eye);

      container.add([
        shadowAura,
        back,
        bodyShape,
        front,
        staff,
        ember,
        censer,
        e1.halo,
        e2.halo,
        e1.eye,
        e2.eye,
      ]);
      break;
    }

    case 'STALKER':
    default: {
      // Сталкер: компактный призрак с дымным хвостом и кинжалом.
      const shadowAura = scene.add.circle(0, 0, r + 5, 0x1e1b4b, 0.34);
      const back = scene.add.graphics();

      fillPolygon(back, [0, -11, -14, -6, -9, 0, -14, 6, 0, 11], robe, accent, 0.75);
      back.fillStyle(accent, 0.25);
      back.fillCircle(-13, -3, 4);
      back.fillCircle(-17, 4, 3);
      back.fillCircle(-9, -7, 2.4);

      bodyShape = scene.add.circle(0, 0, r, flesh).setStrokeStyle(2, accent);

      const front = scene.add.graphics();

      // Капюшон и складки плаща.
      fillPolygon(front, [-1, -8, 7, -4, 2, 0, 7, 4, -1, 8], shade(robe, -18), undefined);
      seam(front, 2, -8, 5, -3, light, 0.35);
      seam(front, 2, 8, 5, 3, light, 0.35);
      seam(front, -1, 0, -6, 0, accent, 0.6);

      // Кинжал остриём вперёд.
      fillPolygon(front, [10, -7, 23, -8, 23, -3.5, 10, -2.5], shade(light, -30), OUTLINE);
      seam(front, 11, -9, 11, -1, accent, 0.9, 1.4);

      if (isElite) {
        // Золотые парные клинки и корона.
        fillPolygon(front, [10, 7, 23, 8, 23, 3.5, 10, 2.5], shade(light, -30), OUTLINE);
        seam(front, 11, 9, 11, 1, 0xf59e0b, 0.9, 1.4);
        fillPolygon(front, [-2, -9, 2, -15, 5, -9], 0xfbbf24, OUTLINE);
        fillPolygon(front, [-2, -9, 2, -13, 5, -9], 0xfef3c7, undefined);
      }

      const e1 = createEye(scene, 4, -4, 2, cfg.eyeColor);
      const e2 = createEye(scene, 4, 4, 2, cfg.eyeColor);
      eyes.push(e1.eye, e2.eye);

      container.add([
        shadowAura,
        back,
        bodyShape,
        front,
        e1.halo,
        e2.halo,
        e1.eye,
        e2.eye,
      ]);
      break;
    }
  }

  // Мягкий блик внутри тела: без него силуэт выглядит плоским пятном.
  addVolume(container, bodyShape, shade(body, 52), 0.2);

  // Полоска здоровья нужна всем, у кого запас больше одного удара:
  // по ней видно, что попадание засчитано (см. GameScene.updateEnemies).
  if (cfg.hp > 1) {
    const barWidth = Phaser.Math.Clamp(Math.round(cfg.radius * 2), 24, 40);
    const bar = createHpBar(scene, barWidth);
    hpBar = bar.hpBar;
    hpBarBack = bar.hpBarBack;
  }

  // Элита получает тонкую яркую оболочку поверх тела.
  if (cfg.elite) {
    eliteRing = scene.add
      .circle(0, 0, cfg.radius + 5, 0x000000, 0)
      .setStrokeStyle(2, cfg.lightStrokeColor, 0.6)
      .setBlendMode(Phaser.BlendModes.ADD);
    container.add(eliteRing);
  }

  // Всё тело переезжает во внутренний контейнер: сцена может покачивать его,
  // не задевая позицию, поворот и масштаб самого врага.
  const figure = scene.add.container(0, 0);
  figure.add(container.list.slice());
  container.add(figure);

  return { container, figure, bodyShape, eyes, glow, eliteRing, hpBar, hpBarBack };
}
