import Phaser from 'phaser';
import type { BossConfig, BossTypeKey } from '../core/bosses';
import type { EnemyVisual } from './enemyArt';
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
// ОТРИСОВКА БОССОВ
// Босс крупнее обычных врагов, поэтому у него отдельный силуэт, слои брони и
// своё ядро. Как и у врагов, детали берут цвет из strokeColor: на тёмном полу
// силуэт держат акценты, а не заливки.
// ============================================================================

export function createBossVisual(
  scene: Phaser.Scene,
  key: BossTypeKey,
  cfg: BossConfig,
  x: number,
  y: number
): EnemyVisual {
  const visual = buildBossVisual(scene, key, cfg, x, y);
  // Мягкий блик внутри тела: детали брони читаются на объёме.
  addVolume(visual.container, visual.bodyShape, shade(cfg.bodyColor, 52), 0.2);

  // Как и у обычных врагов, тело живёт во внутреннем контейнере.
  const figure = scene.add.container(0, 0);
  figure.add(visual.container.list.slice());
  visual.container.add(figure);

  return { ...visual, figure };
}

function buildBossVisual(
  scene: Phaser.Scene,
  key: BossTypeKey,
  cfg: BossConfig,
  x: number,
  y: number
): Omit<EnemyVisual, 'figure'> {
  // Босс остаётся видимым даже вне круга света: иначе его атаки читаются хуже.
  const container = scene.add.container(x, y).setDepth(21);
  const eyes: Phaser.GameObjects.Arc[] = [];
  let bodyShape: Phaser.GameObjects.Shape;
  let glow: Phaser.GameObjects.Arc | undefined;

  const r = cfg.radius;
  const body = cfg.bodyColor;
  const accent = cfg.strokeColor;
  const light = cfg.lightStrokeColor;

  const flesh = shade(body, 40);
  const fleshDark = shade(body, 16);
  const armor = shade(accent, -8);
  const armorDark = shade(accent, -36);
  const robe = shade(accent, -58);
  const bone = shade(light, -22);

  switch (key) {
    case 'PALE_WARDEN': {
      // Бледный Часовой: высокий капюшон, ледяные пластины и фонарь.
      const aura = scene.add.circle(0, 0, r + 18, 0x0b1420, 0.36);
      const frostHalo = scene.add
        .circle(0, 0, r + 30, light, 0.1)
        .setBlendMode(Phaser.BlendModes.ADD);
      const back = scene.add.graphics();

      // Капюшон и ледяные наплечники.
      fillPolygon(
        back,
        [6, -r - 14, -r - 6, -r * 0.55, -r + 2, 0, -r - 6, r * 0.55, 6, r + 14],
        robe,
        accent,
        0.9
      );
      plate(back, [-2, -r + 4, 18, -r - 10, 26, -r + 6, 6, -r + 12], armorDark);
      plate(back, mirrorCoords([-2, -r + 4, 18, -r - 10, 26, -r + 6, 6, -r + 12]), armorDark);

      bodyShape = scene.add.circle(0, 0, r, flesh).setStrokeStyle(4, accent);

      const front = scene.add.graphics();

      // Ряса, пояс и морозные швы.
      seam(front, -2, -r * 0.7, -8, r * 0.7, light, 0.35);
      seam(front, 4, -r * 0.6, -1, r * 0.6, accent, 0.5);
      for (let i = 0; i < 3; i += 1) {
        seam(front, -r * 0.5, r * 0.15 + i * 7, r * 0.25, r * 0.05 + i * 7, light, 0.25);
      }
      rivet(front, -2, r * 0.5, armor, 2);

      // Ледяной фонарь вместо глаз.
      seam(front, r * 0.35, -r * 0.65, r * 0.55, -r * 0.25, armor, 0.8, 1.4);
      fillPolygon(
        front,
        [r * 0.4, -r * 0.3, r * 0.7, -r * 0.4, r * 0.72, r * 0.4, r * 0.4, r * 0.3],
        armorDark,
        OUTLINE
      );

      const lanternGlow = scene.add
        .circle(r * 0.55, 0, r * 0.62, cfg.eyeColor, 0.18)
        .setBlendMode(Phaser.BlendModes.ADD);
      const lantern = scene.add.circle(r * 0.55, 0, r * 0.28, cfg.eyeColor, 0.9);
      const lanternCore = scene.add.circle(r * 0.55, 0, r * 0.14, 0xf0f9ff, 1);
      glow = scene.add.circle(r * 0.55, 0, r * 0.4, cfg.eyeColor, 0.25);

      // Ледяные осколки вокруг тела.
      for (let i = 0; i < 6; i += 1) {
        const angle = (Math.PI * 2 * i) / 6;
        const shard = scene.add
          .polygon(
            Math.cos(angle) * (r + 12),
            Math.sin(angle) * (r + 12),
            [0, -9, 6, 0, 0, 9, -6, 0],
            light,
            0.6
          )
          .setOrigin(0);
        container.add(shard);
        scene.tweens.add({
          targets: shard,
          alpha: 0.15,
          duration: 900 + i * 140,
          yoyo: true,
          repeat: -1,
          ease: 'Sine.easeInOut',
        });
      }

      container.add([
        frostHalo,
        aura,
        back,
        bodyShape,
        front,
        lanternGlow,
        glow,
        lantern,
        lanternCore,
      ]);

      scene.tweens.add({
        targets: [lanternGlow, glow],
        scale: 1.15,
        alpha: 0.12,
        duration: 1100,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.easeInOut',
      });

      return { container, bodyShape, eyes, glow };
    }

    case 'ROT_MOTHER': {
      // Мать Роя: вздутая туша, выводок и россыпь глаз.
      const aura = scene.add.circle(0, 0, r + 20, 0x0a1a0f, 0.38);
      const sporeHalo = scene.add
        .circle(0, 0, r + 34, cfg.eyeColor, 0.1)
        .setBlendMode(Phaser.BlendModes.ADD);

      bodyShape = scene.add
        .polygon(
          0,
          0,
          [
            r * 0.95,
            -r * 0.25,
            r * 0.5,
            -r * 0.9,
            -r * 0.25,
            -r,
            -r * 0.85,
            -r * 0.6,
            -r,
            0.1,
            -r * 0.6,
            r * 0.8,
            r * 0.2,
            r,
            r * 0.85,
            r * 0.4,
          ],
          flesh
        )
        .setOrigin(0)
        .setStrokeStyle(4, accent);

      const front = scene.add.graphics();

      // Неровная «плоть» и прожилки.
      front.fillStyle(fleshDark, 0.85);
      front.fillCircle(-r * 0.3, -r * 0.35, r * 0.38);
      front.fillCircle(r * 0.35, r * 0.3, r * 0.3);
      front.lineStyle(2, armorDark, 0.7);
      front.beginPath();
      front.moveTo(-r * 0.6, -r * 0.2);
      front.lineTo(-r * 0.1, 0);
      front.lineTo(r * 0.5, -r * 0.3);
      front.strokePath();
      front.beginPath();
      front.moveTo(-r * 0.3, r * 0.6);
      front.lineTo(0, r * 0.1);
      front.strokePath();

      // Выводок в брюхе.
      for (const [ex, ey] of [
        [r * 0.25, r * 0.1],
        [-r * 0.05, r * 0.45],
        [r * 0.5, r * 0.45],
      ]) {
        front.fillStyle(shade(light, -45), 0.95);
        front.fillEllipse(ex, ey, r * 0.28, r * 0.2);
        front.fillStyle(0x0a1a0f, 0.9);
        front.fillCircle(ex, ey, r * 0.05);
      }

      // Россыпь глаз.
      for (let i = 0; i < 7; i += 1) {
        const angle = (Math.PI * 2 * i) / 7 + 0.3;
        const eye = scene.add
          .circle(Math.cos(angle) * r * 0.55, Math.sin(angle) * r * 0.55, i % 2 === 0 ? 5 : 4, cfg.eyeColor, 0.95);
        eyes.push(eye);
      }

      const core = scene.add.circle(0, 0, r * 0.3, cfg.eyeColor, 0.4);
      glow = scene.add.circle(0, 0, r * 0.16, light, 0.9);

      // Споры, поднимающиеся от тела.
      for (let i = 0; i < 7; i += 1) {
        const angle = (Math.PI * 2 * i) / 7 + 0.5;
        const spore = scene.add
          .circle(
            Math.cos(angle) * (r + 4),
            Math.sin(angle) * (r + 4),
            3,
            light,
            0.75
          )
          .setBlendMode(Phaser.BlendModes.ADD);
        container.add(spore);
        scene.tweens.add({
          targets: spore,
          y: spore.y - 38,
          alpha: 0,
          duration: 1700 + i * 200,
          repeat: -1,
          ease: 'Sine.easeOut',
        });
      }

      container.add([sporeHalo, aura, bodyShape, front, ...eyes, core, glow]);

      scene.tweens.add({
        targets: [sporeHalo, core, glow],
        scale: 1.1,
        alpha: 0.35,
        duration: 950,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.easeInOut',
      });

      return { container, bodyShape, eyes, glow };
    }

    case 'DROWNED_KING': {
      // Король-утопленник: корона, трезубец и мантия из водорослей.
      const aura = scene.add.circle(0, 0, r + 18, 0x03161d, 0.38);
      const tideHalo = scene.add
        .circle(0, 0, r + 32, light, 0.1)
        .setBlendMode(Phaser.BlendModes.ADD);
      const back = scene.add.graphics();

      // Мантия из водорослей.
      back.lineStyle(3, armorDark, 0.8);
      for (let i = 0; i < 4; i += 1) {
        back.beginPath();
        back.moveTo(-r * 0.55, -r * 0.3 + i * 9);
        back.lineTo(-r - 10, -r * 0.45 + i * 10);
        back.lineTo(-r + 2, -r * 0.15 + i * 9);
        back.strokePath();
      }

      bodyShape = scene.add
        .polygon(
          0,
          0,
          [
            r * 0.9,
            -r * 0.4,
            r * 0.6,
            -r * 0.9,
            -r * 0.3,
            -r * 0.95,
            -r * 0.95,
            -r * 0.5,
            -r,
            r * 0.3,
            -r * 0.55,
            r * 0.85,
            r * 0.35,
            r * 0.95,
            r * 0.9,
            r * 0.3,
          ],
          flesh
        )
        .setOrigin(0)
        .setStrokeStyle(4, accent);

      const front = scene.add.graphics();

      // Рёбра и наросшая корка.
      for (let i = 0; i < 3; i += 1) {
        seam(front, -r * 0.25, -r * 0.45 + i * r * 0.28, r * 0.5, -r * 0.55 + i * r * 0.28, armor, 0.7, 2);
      }
      seam(front, -r * 0.35, -r * 0.6, -r * 0.2, r * 0.75, light, 0.3, 2);
      for (const [bx, by] of [
        [-r * 0.5, r * 0.1],
        [r * 0.15, -r * 0.55],
        [r * 0.6, r * 0.2],
      ]) {
        front.fillStyle(bone, 0.6);
        front.fillCircle(bx, by, 3);
      }

      // Корона: три зубца над головой.
      const crownBase = -r * 0.88;
      const crown = [
        -r * 0.45, crownBase,
        -r * 0.45, crownBase - r * 0.3,
        -r * 0.22, crownBase - r * 0.12,
        -r * 0.02, crownBase - r * 0.44,
        r * 0.2, crownBase - r * 0.12,
        r * 0.45, crownBase - r * 0.3,
        r * 0.45, crownBase,
      ];
      fillPolygon(front, crown, armor, OUTLINE);
      fillPolygon(
        front,
        [-r * 0.34, crownBase - r * 0.06, -r * 0.02, crownBase - r * 0.34, r * 0.3, crownBase - r * 0.06],
        bone,
        undefined
      );

      // Трезубец: древко и три зубца.
      const staffX = r * 1.02;
      seam(front, staffX, -r * 0.35, staffX, r * 1.05, 0x94a3b8, 0.9, 4);
      for (const [px, len] of [
        [staffX - 9, 0.22],
        [staffX, 0.38],
        [staffX + 9, 0.22],
      ] as const) {
        fillPolygon(
          front,
          [px - 3, -r * (0.3 + len), px, -r * (0.5 + len), px + 3, -r * (0.3 + len)],
          bone,
          OUTLINE
        );
      }

      const eyeGlow = scene.add
        .circle(r * 0.45, 0, r * 0.35, cfg.eyeColor, 0.2)
        .setBlendMode(Phaser.BlendModes.ADD);
      const e1 = scene.add.circle(r * 0.5, -r * 0.2, 6, cfg.eyeColor);
      const e2 = scene.add.circle(r * 0.5, r * 0.2, 6, cfg.eyeColor);
      eyes.push(e1, e2);
      glow = scene.add.circle(r * 0.5, 0, r * 0.12, light, 0.7);

      // Пузыри, поднимающиеся от тела.
      for (let i = 0; i < 6; i += 1) {
        const angle = (Math.PI * 2 * i) / 6 + 0.3;
        const bubble = scene.add
          .circle(
            Math.cos(angle) * (r + 8),
            Math.sin(angle) * (r + 8),
            2.8,
            light,
            0.7
          )
          .setBlendMode(Phaser.BlendModes.ADD);
        container.add(bubble);
        scene.tweens.add({
          targets: bubble,
          y: bubble.y - 42,
          alpha: 0,
          duration: 1500 + i * 210,
          repeat: -1,
          ease: 'Sine.easeOut',
        });
      }

      container.add([
        tideHalo,
        aura,
        back,
        bodyShape,
        front,
        eyeGlow,
        glow,
        e1,
        e2,
      ]);

      scene.tweens.add({
        targets: [tideHalo, eyeGlow],
        scale: 1.12,
        alpha: 0.08,
        duration: 1200,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.easeInOut',
      });

      return { container, bodyShape, eyes, glow };
    }

    case 'ASH_LORD': {
      // Пепельный Владыка: корона углей, тяжёлые плечи и пепельная мантия.
      const aura = scene.add.circle(0, 0, r + 20, 0x2a0b04, 0.38);
      const emberHalo = scene.add
        .circle(0, 0, r + 34, cfg.eyeColor, 0.1)
        .setBlendMode(Phaser.BlendModes.ADD);
      const back = scene.add.graphics();

      // Тяжёлые наплечники.
      plate(back, [0, -r + 2, 20, -r - 14, 34, -r + 6, 8, -r + 14], armorDark);
      plate(back, mirrorCoords([0, -r + 2, 20, -r - 14, 34, -r + 6, 8, -r + 14]), armorDark);

      bodyShape = scene.add
        .polygon(
          0,
          0,
          [
            r * 0.9,
            -r * 0.35,
            r * 0.6,
            -r * 0.9,
            -r * 0.4,
            -r,
            -r * 0.95,
            -r * 0.55,
            -r,
            r * 0.25,
            -r * 0.6,
            r * 0.85,
            r * 0.25,
            r,
            r * 0.85,
            r * 0.45,
          ],
          flesh
        )
        .setOrigin(0)
        .setStrokeStyle(4, accent);

      const front = scene.add.graphics();

      // Пепельная мантия: слои ткани.
      for (let i = 0; i < 3; i += 1) {
        seam(front, -r * 0.7, -r * 0.2 + i * r * 0.3, -r * 0.15, r * 0.1 + i * r * 0.3, armorDark, 0.8, 2);
      }
      // Нагрудная пластина.
      plate(front, [r * 0.25, -r * 0.35, r * 0.6, -r * 0.1, r * 0.5, r * 0.35, r * 0.05, r * 0.45, r * 0.05, -r * 0.15], armorDark);
      rivet(front, r * 0.35, 0, armor, 2.2);
      rivet(front, r * 0.15, r * 0.3, armor, 1.8);

      // Корона из углей по верхней дуге.
      for (let i = 0; i < 5; i += 1) {
        const angle = -Math.PI * 0.85 + (i * Math.PI * 0.7) / 4;
        const cx = Math.cos(angle) * (r + 2);
        const cy = Math.sin(angle) * (r + 2);
        fillPolygon(
          front,
          [cx - 6, cy + 4, cx, cy - 12, cx + 6, cy + 4],
          i % 2 === 0 ? 0xf97316 : armor,
          OUTLINE
        );
      }

      const core = scene.add.circle(0, 0, r * 0.34, cfg.eyeColor, 0.35);
      glow = scene.add.circle(0, 0, r * 0.16, light, 0.95);
      const e1 = scene.add.circle(r * 0.5, -r * 0.22, 5.5, cfg.eyeColor);
      const e2 = scene.add.circle(r * 0.5, r * 0.22, 5.5, cfg.eyeColor);
      eyes.push(e1, e2);

      // Пепел, медленно поднимающийся вверх.
      for (let i = 0; i < 7; i += 1) {
        const angle = (Math.PI * 2 * i) / 7 + 0.4;
        const ash = scene.add.circle(
          Math.cos(angle) * (r + 12),
          Math.sin(angle) * (r + 8),
          2.6,
          0xd6d3d1,
          0.6
        );
        container.add(ash);
        scene.tweens.add({
          targets: ash,
          y: ash.y - 48,
          alpha: 0,
          duration: 1800 + i * 190,
          repeat: -1,
          ease: 'Sine.easeOut',
        });
      }

      container.add([
        emberHalo,
        aura,
        back,
        bodyShape,
        front,
        core,
        glow,
        e1,
        e2,
      ]);

      scene.tweens.add({
        targets: [emberHalo, core, glow],
        scale: 1.1,
        alpha: 0.3,
        duration: 820,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.easeInOut',
      });

      return { container, bodyShape, eyes, glow };
    }

    case 'GLASSBLOWER': {
      // Стеклодув: трубка с раскалённой сферой, фартук и осколки.
      const aura = scene.add.circle(0, 0, r + 18, 0x062c38, 0.38);
      const glassHalo = scene.add
        .circle(0, 0, r + 30, light, 0.1)
        .setBlendMode(Phaser.BlendModes.ADD);
      const back = scene.add.graphics();

      // Сгорбленная спина и наплечник.
      fillPolygon(back, [-r * 0.2, -r * 0.75, -r * 0.95, -r * 0.4, -r * 0.9, r * 0.35, -r * 0.1, r * 0.6], robe, accent, 0.7);
      plate(back, [0, -r + 6, 16, -r - 8, 26, -r + 8, 8, -r + 12], armorDark);

      bodyShape = scene.add
        .polygon(
          0,
          0,
          [
            r * 0.9,
            -r * 0.3,
            r * 0.55,
            -r * 0.8,
            -r * 0.3,
            -r * 0.95,
            -r,
            -r * 0.3,
            -r * 0.85,
            r * 0.6,
            r * 0.1,
            r * 0.95,
            r * 0.85,
            r * 0.4,
          ],
          flesh
        )
        .setOrigin(0)
        .setStrokeStyle(4, accent);

      const front = scene.add.graphics();

      // Кожаный фартук и швы.
      fillPolygon(front, [r * 0.1, -r * 0.2, r * 0.75, -r * 0.05, r * 0.7, r * 0.6, r * 0.15, r * 0.75], shade(accent, -62), OUTLINE);
      seam(front, r * 0.2, -r * 0.15, r * 0.2, r * 0.65, armor, 0.7, 2);
      seam(front, -r * 0.5, -r * 0.5, -r * 0.35, r * 0.55, light, 0.3, 2);

      // Трубка, уходящая вперёд.
      const pipe = scene.add.rectangle(r * 0.75, -r * 0.1, r * 0.95, 8, 0x94a3b8).setRotation(0.12);
      const bulbGlow = scene.add
        .circle(r * 1.2, -r * 0.2, r * 0.42, cfg.eyeColor, 0.18)
        .setBlendMode(Phaser.BlendModes.ADD);
      const bulb = scene.add.circle(r * 1.2, -r * 0.2, r * 0.25, light, 0.9);
      glow = scene.add.circle(r * 1.2, -r * 0.2, r * 0.13, 0xf0f9ff, 1);

      // Очки-маска.
      seam(front, r * 0.3, -r * 0.35, r * 0.5, -r * 0.45, 0x94a3b8, 0.9, 3);
      front.fillStyle(0x0b0f17, 0.9);
      front.fillCircle(r * 0.42, -r * 0.42, r * 0.1);

      // Осколки по орбите.
      for (let i = 0; i < 6; i += 1) {
        const angle = (Math.PI * 2 * i) / 6 + 0.2;
        const shard = scene.add
          .polygon(
            Math.cos(angle) * (r + 14),
            Math.sin(angle) * (r + 14),
            [0, -10, 6, 0, 0, 10, -6, 0],
            light,
            0.55
          )
          .setOrigin(0);
        container.add(shard);
        scene.tweens.add({
          targets: shard,
          alpha: 0.15,
          duration: 800 + i * 120,
          yoyo: true,
          repeat: -1,
          ease: 'Sine.easeInOut',
        });
      }

      const e1 = scene.add.circle(r * 0.42, -r * 0.42, 3.4, cfg.eyeColor);
      eyes.push(e1);

      container.add([
        glassHalo,
        aura,
        back,
        pipe,
        bodyShape,
        front,
        bulbGlow,
        bulb,
        glow,
        e1,
      ]);

      scene.tweens.add({
        targets: [glassHalo, bulbGlow],
        scale: 1.14,
        alpha: 0.1,
        duration: 1100,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.easeInOut',
      });

      return { container, bodyShape, eyes, glow };
    }

    case 'BLIND_READER': {
      // Безглазый Чтец: раскрытая книга вместо лица и парящие страницы.
      const aura = scene.add.circle(0, 0, r + 18, 0x241c0b, 0.38);
      const pageHalo = scene.add
        .circle(0, 0, r + 28, light, 0.08)
        .setBlendMode(Phaser.BlendModes.ADD);

      bodyShape = scene.add
        .polygon(
          0,
          0,
          [
            r * 0.85,
            -r * 0.3,
            r * 0.5,
            -r * 0.85,
            -r * 0.3,
            -r,
            -r * 0.95,
            -r * 0.45,
            -r,
            r * 0.3,
            -r * 0.55,
            r * 0.9,
            r * 0.3,
            r * 0.95,
            r * 0.8,
            r * 0.35,
          ],
          flesh
        )
        .setOrigin(0)
        .setStrokeStyle(4, accent);

      const front = scene.add.graphics();

      // Ряса и складки.
      for (let i = 0; i < 3; i += 1) {
        seam(front, -r * 0.55, -r * 0.1 + i * r * 0.25, -r * 0.1, r * 0.2 + i * r * 0.25, armorDark, 0.8, 2);
      }

      // Раскрытая книга на месте лица.
      fillPolygon(front, [r * 0.35, -r * 0.55, r * 0.95, -r * 0.75, r * 0.95, r * 0.4, r * 0.35, r * 0.55], 0xd6c9a3, 0x8a7340);
      fillPolygon(front, [r * 0.35, -r * 0.55, -r * 0.2, -r * 0.7, -r * 0.2, r * 0.35, r * 0.35, r * 0.55], 0xe8dcc0, 0x8a7340);
      seam(front, r * 0.35, -r * 0.55, r * 0.35, r * 0.55, 0x8a7340, 0.95, 2);
      front.lineStyle(2, 0xb45309, 0.8);
      for (let i = 0; i < 3; i += 1) {
        front.beginPath();
        front.moveTo(r * 0.45, -r * 0.3 + i * r * 0.25);
        front.lineTo(r * 0.8, -r * 0.35 + i * r * 0.25);
        front.strokePath();
        front.beginPath();
        front.moveTo(r * 0.25, -r * 0.3 + i * r * 0.25);
        front.lineTo(-r * 0.05, -r * 0.35 + i * r * 0.25);
        front.strokePath();
      }

      // Свечи на плечах.
      for (const cy of [-r * 0.85, r * 0.75]) {
        seam(front, -r * 0.25, cy, -r * 0.25, cy - 12, 0xf5f5f4, 0.9, 4);
        front.fillStyle(0xfbbf24, 0.9);
        front.fillCircle(-r * 0.25, cy - 15, 2.6);
      }

      // Повязка на глазах.
      const band = scene.add.rectangle(r * 0.15, -r * 0.5, r * 0.7, 10, 0xe7e5e4, 0.9);
      const e1 = scene.add.circle(r * 0.15, -r * 0.5, 3, cfg.eyeColor);
      eyes.push(e1);

      // Парящие страницы.
      for (let i = 0; i < 5; i += 1) {
        const angle = (Math.PI * 2 * i) / 5 + 0.4;
        const page = scene.add
          .rectangle(
            Math.cos(angle) * (r + 16),
            Math.sin(angle) * (r + 12),
            12,
            15,
            0xd6c9a3,
            0.65
          )
          .setRotation(angle);
        container.add(page);
        scene.tweens.add({
          targets: page,
          y: page.y - 28,
          alpha: 0,
          duration: 1600 + i * 200,
          repeat: -1,
          ease: 'Sine.easeOut',
        });
      }

      const core = scene.add.circle(r * 0.35, 0, r * 0.24, light, 0.25);
      glow = scene.add.circle(r * 0.35, 0, r * 0.12, light, 0.9);

      container.add([
        pageHalo,
        aura,
        bodyShape,
        front,
        band,
        core,
        glow,
        e1,
      ]);

      scene.tweens.add({
        targets: [pageHalo, core],
        scale: 1.12,
        alpha: 0.18,
        duration: 1000,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.easeInOut',
      });

      return { container, bodyShape, eyes, glow };
    }

    case 'HAMMERER': {
      // Молотобоец: горб, наковальня-плечо и кузнечный молот.
      const aura = scene.add.circle(0, 0, r + 18, 0x2a1208, 0.4);
      const forgeHalo = scene.add
        .circle(0, 0, r + 30, cfg.eyeColor, 0.08)
        .setBlendMode(Phaser.BlendModes.ADD);
      const back = scene.add.graphics();

      // Горб и наплечники.
      fillPolygon(back, [-r * 0.2, -r * 0.7, -r * 0.95, -r * 0.5, -r * 0.85, r * 0.1, -r * 0.15, r * 0.2], robe, accent, 0.7);
      plate(back, [0, -r + 4, 18, -r - 12, 30, -r + 6, 8, -r + 12], armorDark);
      plate(back, mirrorCoords([0, -r + 4, 18, -r - 12, 30, -r + 6, 8, -r + 12]), armorDark);

      bodyShape = scene.add
        .polygon(
          0,
          0,
          [
            r * 0.9,
            -r * 0.35,
            r * 0.55,
            -r * 0.85,
            -r * 0.4,
            -r,
            -r,
            -r * 0.35,
            -r * 0.9,
            r * 0.55,
            r * 0.1,
            r * 0.95,
            r * 0.85,
            r * 0.45,
          ],
          flesh
        )
        .setOrigin(0)
        .setStrokeStyle(4, accent);

      const front = scene.add.graphics();

      // Фартук и заклёпки.
      fillPolygon(front, [r * 0.1, -r * 0.25, r * 0.75, -r * 0.1, r * 0.7, r * 0.65, r * 0.15, r * 0.8], armorDark, OUTLINE);
      rivet(front, r * 0.3, 0, armor, 2.4);
      rivet(front, r * 0.3, r * 0.35, armor, 2.2);
      rivet(front, r * 0.05, r * 0.6, armor, 2);
      seam(front, -r * 0.5, -r * 0.55, -r * 0.35, r * 0.5, light, 0.3, 2);

      // Молот: древко и тяжёлая голова.
      const handle = scene.add.rectangle(r * 0.95, 0, 7, r * 1.35, 0x57534e).setRotation(-0.18);
      const head = scene.add
        .rectangle(r * 1.15, -r * 0.6, 32, 22, 0x78716c)
        .setRotation(-0.18)
        .setStrokeStyle(2, armor, 0.9);

      const core = scene.add.circle(0, 0, r * 0.33, cfg.eyeColor, 0.3);
      glow = scene.add.circle(0, 0, r * 0.16, light, 0.95);
      const e1 = scene.add.circle(r * 0.48, -r * 0.25, 5.5, cfg.eyeColor);
      const e2 = scene.add.circle(r * 0.48, r * 0.25, 5.5, cfg.eyeColor);
      eyes.push(e1, e2);

      // Искры из горна.
      for (let i = 0; i < 6; i += 1) {
        const angle = (Math.PI * 2 * i) / 6 + 0.5;
        const spark = scene.add.circle(
          Math.cos(angle) * (r + 10),
          Math.sin(angle) * (r + 8),
          2.6,
          light,
          0.75
        );
        container.add(spark);
        scene.tweens.add({
          targets: spark,
          y: spark.y - 40,
          alpha: 0,
          duration: 1500 + i * 180,
          repeat: -1,
          ease: 'Sine.easeOut',
        });
      }

      container.add([
        forgeHalo,
        aura,
        back,
        handle,
        head,
        bodyShape,
        front,
        core,
        glow,
        e1,
        e2,
      ]);

      scene.tweens.add({
        targets: [forgeHalo, core],
        scale: 1.1,
        alpha: 0.24,
        duration: 900,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.easeInOut',
      });

      return { container, bodyShape, eyes, glow };
    }

    case 'FROST_BELL': {
      // Стылый Колокол: тело-колокол, язык и морозное кольцо.
      const aura = scene.add.circle(0, 0, r + 18, 0x062033, 0.4);
      const frostHalo = scene.add
        .circle(0, 0, r + 34, light, 0.1)
        .setBlendMode(Phaser.BlendModes.ADD);
      const back = scene.add.graphics();

      // Цепи, на которых подвешен колокол.
      for (let i = -1; i <= 1; i += 1) {
        seam(back, i * 8, -r - 6, i * 14, -r - 22, 0x94a3b8, 0.8, 2);
      }

      bodyShape = scene.add
        .polygon(
          0,
          0,
          [
            [0, -r - 6],
            [r * 0.55, -r * 0.55],
            [r, r * 0.7],
            [-r, r * 0.7],
            [-r * 0.55, -r * 0.55],
          ],
          flesh
        )
        .setOrigin(0)
        .setStrokeStyle(4, accent);

      const front = scene.add.graphics();

      // Морозные грани и обод.
      front.lineStyle(2, light, 0.5);
      front.lineBetween(0, -r * 0.6, 0, r * 0.55);
      front.lineBetween(-r * 0.45, -r * 0.1, r * 0.45, -r * 0.1);
      front.lineBetween(-r * 0.62, r * 0.25, r * 0.62, r * 0.25);
      fillPolygon(front, [-r, r * 0.62, r, r * 0.62, r * 0.9, r * 0.8, -r * 0.9, r * 0.8], armorDark, OUTLINE);

      const clapper = scene.add.circle(0, r * 0.78, 8, cfg.eyeColor, 0.95);
      glow = scene.add.circle(0, r * 0.78, 16, light, 0.3).setBlendMode(Phaser.BlendModes.ADD);

      const e1 = scene.add.circle(-r * 0.3, -r * 0.15, 4.5, cfg.eyeColor);
      const e2 = scene.add.circle(r * 0.3, -r * 0.15, 4.5, cfg.eyeColor);
      eyes.push(e1, e2);

      // Ледяные осколки вокруг.
      for (let i = 0; i < 8; i += 1) {
        const angle = (Math.PI * 2 * i) / 8;
        const shard = scene.add
          .polygon(
            Math.cos(angle) * (r + 14),
            Math.sin(angle) * (r + 10),
            [0, -8, 5, 0, 0, 8, -5, 0],
            light,
            0.55
          )
          .setOrigin(0);
        container.add(shard);
      }

      container.add([frostHalo, aura, back, bodyShape, front, clapper, glow, e1, e2]);

      scene.tweens.add({
        targets: [frostHalo, glow],
        scale: 1.12,
        alpha: 0.1,
        duration: 1250,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.easeInOut',
      });

      return { container, bodyShape, eyes, glow };
    }

    case 'SHADE_WARDEN': {
      // Тень стража: рогатый шлем, рваный плащ и посох с тёмным пламенем.
      const aura = scene.add.circle(0, 0, r + 18, 0x1b0f2e, 0.4);
      const shadeHalo = scene.add
        .circle(0, 0, r + 32, light, 0.1)
        .setBlendMode(Phaser.BlendModes.ADD);
      const back = scene.add.graphics();

      // Рваный плащ.
      fillPolygon(
        back,
        [0, -r - 10, -r - 6, -r * 0.55, -r + 2, -r * 0.1, -r - 8, r * 0.25, -r - 2, r * 0.6, 0, r + 10],
        robe,
        accent,
        0.8
      );

      bodyShape = scene.add.circle(0, 0, r, flesh).setStrokeStyle(4, accent);

      const front = scene.add.graphics();

      // Нагрудник и пояс.
      plate(front, [r * 0.1, -r * 0.45, r * 0.55, -r * 0.15, r * 0.45, r * 0.3, 0, r * 0.5, -r * 0.25, r * 0.1, -r * 0.2, -r * 0.3], armorDark);
      rivet(front, r * 0.2, 0, armor, 2.2);
      seam(front, -r * 0.3, -r * 0.6, -r * 0.4, r * 0.5, light, 0.3, 2);

      // Рога шлема.
      const horn = [r * 0.05, -r * 0.55, r * 0.55, -r * 1.05, r * 0.5, -r * 0.45];
      plate(front, horn, armorDark);
      plate(front, mirrorCoords(horn), armorDark);

      // Посох с тёмным пламенем.
      seam(front, r * 0.9, -r * 0.95, r * 0.9, r * 1.05, 0x57534e, 0.95, 6);
      const flameOuter = scene.add.circle(r * 0.9, -r * 1.0, r * 0.34, accent, 0.4);
      const flameInner = scene.add.circle(r * 0.9, -r * 1.0, r * 0.18, light, 0.9);
      glow = scene.add.circle(r * 0.9, -r * 1.0, r * 0.1, 0xfaf5ff, 1);

      const e1 = scene.add.circle(r * 0.42, -r * 0.18, 6, cfg.eyeColor);
      const e2 = scene.add.circle(r * 0.42, r * 0.18, 6, cfg.eyeColor);
      eyes.push(e1, e2);

      container.add([
        shadeHalo,
        aura,
        back,
        bodyShape,
        front,
        flameOuter,
        flameInner,
        glow,
        e1,
        e2,
      ]);

      scene.tweens.add({
        targets: [flameOuter, flameInner],
        scale: 1.14,
        alpha: 0.55,
        duration: 700,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.easeInOut',
      });
      scene.tweens.add({
        targets: shadeHalo,
        scale: 1.1,
        alpha: 0.06,
        duration: 1400,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.easeInOut',
      });

      return { container, bodyShape, eyes, glow };
    }

    case 'FLAME_EATER':
    default: {
      // Пожиратель Пламени: рогатая туша, рёбра-клетка и пылающая пасть.
      const aura = scene.add.circle(0, 0, r + 16, 0x450a0a, 0.34);
      const emberHalo = scene.add
        .circle(0, 0, r + 28, 0xf97316, 0.12)
        .setBlendMode(Phaser.BlendModes.ADD);
      const back = scene.add.graphics();

      // Рога и плечи.
      const horn = [r * 0.15, -r * 0.5, r * 0.95, -r * 0.95, r * 0.7, -r * 0.3, r * 0.3, -r * 0.35];
      plate(back, horn, armorDark);
      plate(back, mirrorCoords(horn), armorDark);
      plate(back, [0, -r * 0.8, r * 0.6, -r * 1.0, r * 0.8, -r * 0.55, r * 0.25, -r * 0.5], armorDark);
      plate(back, mirrorCoords([0, -r * 0.8, r * 0.6, -r * 1.0, r * 0.8, -r * 0.55, r * 0.25, -r * 0.5]), armorDark);

      bodyShape = scene.add
        .polygon(
          0,
          0,
          [
            r * 0.95,
            -r * 0.3,
            r * 0.7,
            -r * 0.85,
            r * 0.05,
            -r,
            -r * 0.75,
            -r * 0.8,
            -r * 1.05,
            -r * 0.15,
            -r * 0.9,
            r * 0.55,
            -r * 0.25,
            r * 0.95,
            r * 0.6,
            r * 0.8,
            r * 0.95,
            r * 0.25,
          ],
          flesh
        )
        .setOrigin(0)
        .setStrokeStyle(4, accent);

      const front = scene.add.graphics();

      // Пылающая пасть.
      fillPolygon(front, [r * 0.55, -r * 0.35, r * 1.05, 0, r * 0.55, r * 0.35], 0x1a0505, OUTLINE);
      for (let i = 0; i < 3; i += 1) {
        const ty = -r * 0.22 + i * r * 0.18;
        fillPolygon(front, [r * 0.62 + i * 3, ty, r * 0.78 + i * 3, ty + 4, r * 0.62 + i * 3, ty + 8], bone, undefined);
      }

      // Рёбра-клетка над ядром.
      front.lineStyle(3.5, armor, 0.9);
      for (let i = -1; i <= 1; i += 1) {
        front.beginPath();
        front.arc(-r * 0.05, i * r * 0.12, r * 0.62, Math.PI * 0.55, Math.PI * 1.45);
        front.strokePath();
      }

      const flameGlow = scene.add
        .circle(0, 0, r * 0.62, 0xea580c, 0.22)
        .setBlendMode(Phaser.BlendModes.ADD);
      const flameOuter = scene.add.circle(0, 0, r * 0.42, 0xea580c, 0.85);
      const flameMid = scene.add.circle(0, 0, r * 0.27, 0xf97316, 0.95);
      const flameCore = scene.add.circle(0, 0, r * 0.14, 0xfef08a, 1).setStrokeStyle(1, 0xfff7ed);
      glow = flameCore;

      // Угли, поднимающиеся от тела.
      for (let i = 0; i < 6; i += 1) {
        const angle = (Math.PI * 2 * i) / 6 + 0.4;
        const ember = scene.add.circle(
          Math.cos(angle) * (r + 8),
          Math.sin(angle) * (r + 8),
          2.8,
          0xfbbf24,
          0.75
        );
        container.add(ember);
        scene.tweens.add({
          targets: ember,
          y: ember.y - 30,
          alpha: 0,
          duration: 1500 + i * 220,
          repeat: -1,
          ease: 'Sine.easeOut',
        });
      }

      const e1 = scene.add.circle(r * 0.5, -r * 0.45, 5.5, cfg.eyeColor);
      const e2 = scene.add.circle(r * 0.5, r * 0.45, 5.5, cfg.eyeColor);
      eyes.push(e1, e2);

      container.add([
        emberHalo,
        aura,
        back,
        bodyShape,
        front,
        flameGlow,
        flameOuter,
        flameMid,
        flameCore,
        e1,
        e2,
      ]);

      scene.tweens.add({
        targets: emberHalo,
        scale: 1.12,
        alpha: 0.06,
        duration: 1500,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.easeInOut',
      });
      scene.tweens.add({
        targets: [flameGlow, flameOuter, flameMid],
        scale: 1.12,
        alpha: 0.8,
        duration: 620,
        yoyo: true,
        repeat: -1,
        ease: 'Sine.easeInOut',
      });

      return { container, bodyShape, eyes, glow };
    }
  }
}
