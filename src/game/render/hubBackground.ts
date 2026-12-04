import Phaser from 'phaser';
import { createVignette, ensureGlowTexture, spawnEmbers, UI_COLORS } from './uiKit';

// ============================================================================
// ФОН ЛАГЕРЯ
// Полноэкранная процедурная крипта: арки, колонны, туман, угли и силуэт
// стража с факелом. Рисуется целиком, без внешних ассетов.
// ============================================================================

const ARCHES = [
  { x: 330, width: 250, top: 220, height: 360 },
  { x: 640, width: 250, top: 220, height: 360 },
  { x: 950, width: 250, top: 220, height: 360 },
] as const;

const COLUMN_XS = [150, 480, 790, 1120] as const;

/** Graphics в Phaser 4 принимает точки только как полноценные Vector2. */
const point = (x: number, y: number): Phaser.Math.Vector2 =>
  new Phaser.Math.Vector2(x, y);

function drawStoneWall(graphics: Phaser.GameObjects.Graphics, width: number): void {
  graphics.fillStyle(0x0b1220, 1);
  graphics.fillRect(0, 170, width, 420);

  graphics.lineStyle(1, 0x1e293b, 0.4);
  for (let row = 0; row < 10; row++) {
    const y = 180 + row * 42;
    graphics.lineBetween(0, y, width, y);
    const offset = row % 2 === 0 ? 0 : 64;
    for (let x = offset; x < width; x += 128) {
      graphics.lineBetween(x, y, x, y + 42);
    }
  }
}

/** Детали стен лагеря: паутина, трещины и мох у основания. */
function drawCampWallDetails(graphics: Phaser.GameObjects.Graphics, width: number): void {
  // Паутина в плечах боковых арок.
  for (const arch of [ARCHES[0], ARCHES[2]]) {
    const sx = arch.x - arch.width / 2 + 14;
    const sy = arch.top + 18;
    graphics.lineStyle(1, 0x94a3b8, 0.12);
    for (let i = 0; i < 3; i++) {
      graphics.lineBetween(sx, sy + i * 10, sx + 40 - i * 8, sy);
    }
    graphics.lineBetween(sx, sy, sx + 18, sy + 26);
  }

  // Трещины на свободной кладке над арками и у пола.
  graphics.lineStyle(1, 0x02040a, 0.5);
  for (const [cx, cy, length] of [
    [560, 188, 16],
    [700, 194, 12],
    [840, 186, 14],
    [120, 520, 18],
  ] as const) {
    graphics.beginPath();
    graphics.moveTo(cx, cy);
    graphics.lineTo(cx + length * 0.45, cy + length * 0.35);
    graphics.lineTo(cx + length, cy + length * 0.1);
    graphics.strokePath();
  }

  // Мох у основания стены.
  graphics.fillStyle(0x1f3a2a, 0.16);
  for (let x = 40; x < width; x += 120) {
    graphics.fillEllipse(x, 586, 38, 7);
  }
}

/** Знамёна на колоннах: рисуются поверх колонн, но вне центральной арки. */
function drawCampBanners(graphics: Phaser.GameObjects.Graphics): void {
  for (const [x, tilt] of [
    [480, 1],
    [790, -1],
  ] as const) {
    graphics.fillStyle(0x4a2626, 1);
    graphics.fillRect(x - 15, 210, 30, 92);
    graphics.fillStyle(0x5a2d2d, 1);
    graphics.fillTriangle(x - 15, 302, x + 15, 302, x, 318);
    graphics.lineStyle(1, 0x8a6a3b, 0.9);
    graphics.strokeRect(x - 15, 210, 30, 92);
    graphics.lineStyle(2, 0x3f2a16, 1);
    graphics.lineBetween(x - 19, 204, x - 19, 318);

    graphics.fillStyle(0xf0c674, 0.65);
    graphics.fillPoints(
      [point(x, 232), point(x + 7, 244), point(x, 256), point(x - 7, 244)],
      true
    );
    graphics.lineStyle(1, 0xf0c674, 0.3);
    graphics.lineBetween(x - 11 + tilt, 268, x + 11 + tilt, 268);
  }
}

/** Выбоины, мох и солома на полу лагеря. */
function drawCampFloorDetails(
  graphics: Phaser.GameObjects.Graphics,
  width: number,
  height: number
): void {
  graphics.fillStyle(0x0b1220, 0.6);
  for (let i = 0; i < 18; i++) {
    const x = 40 + ((i * 137) % (width - 80));
    const y = 602 + ((i * 53) % Math.max(1, height - 622));
    graphics.fillEllipse(x, y, 8 + (i % 4) * 4, 3);
  }

  graphics.fillStyle(0x1f3a2a, 0.14);
  for (let x = 50; x < width; x += 110) {
    graphics.fillEllipse(x, 592, 34, 7);
  }

  // Солома вокруг лагеря.
  graphics.lineStyle(1, 0x8a6a3b, 0.22);
  for (let i = 0; i < 24; i++) {
    const x = 150 + ((i * 41) % 360);
    const y = 620 + ((i * 23) % 80);
    graphics.lineBetween(x, y, x + 7, y - 2);
  }

  // Тёплый отсвет костра на полу.
  graphics.fillStyle(0xf59e0b, 0.035);
  graphics.fillEllipse(300, 665, 420, 100);
}

/** Две цепи в центральной арке: качаются за спинами монстров. */
function createCampChains(
  scene: Phaser.Scene,
  parent: Phaser.GameObjects.Container
): void {
  const chains = scene.add.container(0, 0);

  for (const [x, direction] of [
    [532, 1],
    [748, -1],
  ] as const) {
    const chain = scene.add.container(x, 352);
    const links = scene.add.graphics();

    for (let link = 0; link < 6; link++) {
      links.lineStyle(2, 0x475569, 0.55);
      links.strokeEllipse(0, link * 10, 6, 11);
    }

    chain.add(links);
    scene.tweens.add({
      targets: chain,
      rotation: direction * 0.04,
      duration: 2600 + (x % 200),
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });
    chains.add(chain);
  }

  parent.add(chains);
}

function drawArches(graphics: Phaser.GameObjects.Graphics): void {
  for (const arch of ARCHES) {
    const radius = arch.width / 2;
    const shoulderY = arch.top + radius;

    graphics.fillStyle(0x03060b, 1);
    graphics.fillCircle(arch.x, shoulderY, radius);
    graphics.fillRect(arch.x - radius, shoulderY, arch.width, arch.height);

    graphics.lineStyle(10, 0x1b2536, 1);
    graphics.beginPath();
    graphics.arc(arch.x, shoulderY, radius, Math.PI, 0, false);
    graphics.strokePath();
    graphics.lineBetween(arch.x - radius, shoulderY, arch.x - radius, shoulderY + arch.height);
    graphics.lineBetween(arch.x + radius, shoulderY, arch.x + radius, shoulderY + arch.height);

    graphics.lineStyle(2, 0x2a3446, 0.7);
    graphics.beginPath();
    graphics.arc(arch.x, shoulderY, radius - 12, Math.PI, 0, false);
    graphics.strokePath();
  }
}

function drawColumns(graphics: Phaser.GameObjects.Graphics): void {
  for (const x of COLUMN_XS) {
    graphics.fillStyle(0x111a29, 1);
    graphics.fillRect(x - 26, 200, 52, 390);

    graphics.fillStyle(0x1c2638, 1);
    graphics.fillRect(x - 34, 186, 68, 18);
    graphics.fillRect(x - 34, 574, 68, 18);

    graphics.lineStyle(2, 0x2a3446, 0.75);
    for (let i = 1; i < 5; i++) {
      graphics.lineBetween(x - 20, 200 + i * 70, x + 20, 200 + i * 70);
    }
  }
}

function drawFloor(
  graphics: Phaser.GameObjects.Graphics,
  width: number,
  height: number
): void {
  graphics.fillStyle(0x070b12, 1);
  graphics.fillRect(0, 588, width, height - 588);

  graphics.lineStyle(1, 0x1e293b, 0.35);
  const vanishingX = width / 2;
  for (let i = 0; i <= 8; i++) {
    const x = (width / 8) * i;
    graphics.lineBetween(vanishingX, 588, x, height);
  }
  for (let i = 1; i <= 4; i++) {
    const y = 588 + (height - 588) * (i / 4);
    graphics.lineBetween(0, y, width, y);
  }
}

/**
 * Бразиер лагеря: каменная чаша с огнём. Огонь даёт световое пятно на полу
 * и тёплый ореол, поэтому фигура стража рядом читается без факела.
 */
function createBrazier(scene: Phaser.Scene): Phaser.GameObjects.Container {
  const brazier = scene.add.container(0, 0);

  const glowKey = ensureGlowTexture(scene);
  // Свет не должен заливать карточки классов над лагерем, поэтому пятна
  // компактнее, чем были раньше.
  const floorLight = scene.add
    .image(0, 8, glowKey)
    .setDisplaySize(280, 90)
    .setTint(UI_COLORS.ember)
    .setAlpha(0.2)
    .setBlendMode(Phaser.BlendModes.ADD);
  const glow = scene.add
    .image(0, -85, glowKey)
    .setDisplaySize(200, 200)
    .setTint(UI_COLORS.ember)
    .setAlpha(0.28)
    .setBlendMode(Phaser.BlendModes.ADD);

  const stone = scene.add.graphics();

  // Тень и железные ножки под чашей.
  stone.fillStyle(0x000000, 0.32);
  stone.fillEllipse(0, 6, 96, 18);
  stone.lineStyle(3, 0x1e293b, 1);
  stone.lineBetween(-16, -46, -26, 2);
  stone.lineBetween(16, -46, 26, 2);
  stone.lineBetween(0, -44, 0, 4);

  // Постамент с кладкой.
  const pedestal = [point(-26, 0), point(26, 0), point(16, -44), point(-16, -44)];
  stone.fillStyle(0x111a29, 1);
  stone.fillPoints(pedestal, true);
  stone.lineStyle(2, 0x2a3446, 0.8);
  stone.strokePoints(pedestal, true);
  stone.fillStyle(0x1c2638, 1);
  stone.fillRect(-32, -8, 64, 10);
  stone.lineStyle(1, 0x334155, 0.5);
  stone.lineBetween(-20, -38, -20, 0);
  stone.lineBetween(4, -40, 4, 0);
  stone.lineBetween(-24, -20, 24, -20);

  // Обручи и заклёпки.
  stone.fillStyle(0x334155, 1);
  stone.fillRect(-18, -32, 36, 4);
  stone.fillRect(-20, -16, 40, 4);
  stone.fillStyle(0x94a3b8, 0.8);
  for (const x of [-15, -5, 5, 15]) {
    stone.fillCircle(x, -30, 1.5);
    stone.fillCircle(x, -14, 1.5);
  }

  // Чаша, ручки и угли.
  stone.fillStyle(0x0b1220, 1);
  stone.fillEllipse(0, -50, 88, 24);
  stone.lineStyle(3, 0x334155, 1);
  stone.strokeEllipse(0, -54, 88, 22);
  stone.fillStyle(0x7c2d12, 1);
  stone.fillEllipse(0, -56, 64, 14);
  stone.lineStyle(2, 0x475569, 0.9);
  stone.strokeCircle(-48, -52, 8);
  stone.strokeCircle(48, -52, 8);

  const coals: [number, number, number, number][] = [
    [-20, -58, 5, 0x9a3412],
    [-8, -60, 6, 0xb45309],
    [4, -58, 5, 0xea580c],
    [16, -59, 4, 0x7c2d12],
    [0, -62, 4, 0xf59e0b],
  ];
  for (const [x, y, radius, color] of coals) {
    stone.fillStyle(color, 1);
    stone.fillCircle(x, y, radius);
  }

  const flameOuter = scene.add.ellipse(0, -88, 44, 66, 0xf97316, 0.8);
  const flameMid = scene.add.ellipse(0, -83, 30, 50, 0xfbbf24, 0.9);
  const flameCore = scene.add.ellipse(0, -78, 17, 32, 0xfef08a, 0.95);
  const flameLeft = scene.add.ellipse(-14, -76, 14, 30, 0xf97316, 0.45).setRotation(-0.35);
  const flameRight = scene.add.ellipse(13, -74, 13, 26, 0xf97316, 0.4).setRotation(0.35);
  const flameTip = scene.add.ellipse(2, -122, 10, 20, 0xfbbf24, 0.35).setRotation(0.12);

  // Дым: два медленных пятна, поднимающихся от огня.
  const smokeA = scene.add.ellipse(2, -130, 26, 12, 0x94a3b8, 0.06);
  const smokeB = scene.add.ellipse(-4, -140, 20, 10, 0x94a3b8, 0.045);
  scene.tweens.add({
    targets: smokeA,
    y: -182,
    scaleX: 1.8,
    alpha: 0,
    duration: 2400,
    repeat: -1,
    ease: 'Sine.easeOut',
  });
  scene.tweens.add({
    targets: smokeB,
    y: -196,
    scaleX: 2,
    alpha: 0,
    duration: 3100,
    delay: 900,
    repeat: -1,
    ease: 'Sine.easeOut',
  });

  // Пара угольков поднимается прямо из чаши.
  const embers: Phaser.GameObjects.Arc[] = [];
  for (let i = 0; i < 4; i++) {
    const ember = scene.add.circle(
      Phaser.Math.Between(-18, 18),
      Phaser.Math.Between(-64, -54),
      Phaser.Math.FloatBetween(1, 2),
      0xfbbf24,
      0.75
    );
    embers.push(ember);
    scene.tweens.add({
      targets: ember,
      x: ember.x + Phaser.Math.Between(-16, 16),
      y: ember.y - Phaser.Math.Between(50, 95),
      alpha: 0,
      duration: Phaser.Math.Between(1400, 2400),
      delay: Phaser.Math.Between(0, 1100),
      repeat: -1,
      onRepeat: () => {
        ember.setPosition(
          Phaser.Math.Between(-18, 18),
          Phaser.Math.Between(-64, -54)
        );
        ember.setAlpha(0.75);
      },
    });
  }

  brazier.add([
    floorLight,
    glow,
    stone,
    smokeA,
    smokeB,
    flameOuter,
    flameMid,
    flameCore,
    flameLeft,
    flameRight,
    flameTip,
    ...embers,
  ]);

  scene.tweens.add({
    targets: [flameOuter, flameMid, flameCore, flameLeft, flameRight, flameTip],
    scale: 1.14,
    alpha: 0.8,
    duration: 520,
    yoyo: true,
    repeat: -1,
    ease: 'Sine.easeInOut',
  });
  scene.tweens.add({
    targets: glow,
    alpha: 0.2,
    duration: 1600,
    yoyo: true,
    repeat: -1,
    ease: 'Sine.easeInOut',
  });

  return brazier;
}

/** Страж сидит у огня спиной к зрителю: мелкий масштаб скрывает условность. */
function createSeatedKnight(scene: Phaser.Scene): Phaser.GameObjects.Container {
  const knight = scene.add.container(100, 42);
  const art = scene.add.graphics();

  art.fillStyle(0x000000, 0.35);
  art.fillEllipse(0, 14, 62, 12);

  // Плащ за спиной со складками.
  art.fillStyle(0x2a0d0d, 1);
  art.fillPoints(
    [
      point(4, -36),
      point(18, -24),
      point(20, 4),
      point(2, 10),
      point(-8, -8),
      point(-4, -28),
    ],
    true
  );
  art.lineStyle(1, 0x4c1a1a, 0.8);
  art.lineBetween(8, -26, 10, 2);
  art.lineBetween(14, -18, 15, 2);

  // Корпус, наклонённый к огню.
  art.fillStyle(0x0f172a, 1);
  art.fillEllipse(-2, -18, 32, 38);

  // Кольчужная насечка.
  art.fillStyle(0x334155, 0.5);
  for (let i = 0; i < 9; i++) {
    art.fillCircle(-9 + (i % 3) * 7, -28 + Math.floor(i / 3) * 7, 1.2);
  }

  // Нога: бедро к огню, голень вниз, наколенник и сапог.
  art.fillStyle(0x0f172a, 1);
  art.fillRoundedRect(-36, -8, 32, 13, 5);
  art.fillRect(-38, -2, 10, 18);
  art.fillStyle(0x1e293b, 1);
  art.fillEllipse(-33, 17, 20, 9);
  art.fillStyle(0x334155, 1);
  art.fillCircle(-22, -6, 4);

  // Рука на колене и кружка у огня.
  art.fillStyle(0x1e293b, 1);
  art.fillRoundedRect(-30, -16, 32, 9, 4);
  art.fillStyle(0x475569, 1);
  art.fillCircle(-30, -11, 4);
  art.fillStyle(0x6b4423, 1);
  art.fillRoundedRect(-41, -17, 8, 10, 2);
  art.lineStyle(1, 0x6b4423, 1);
  art.strokeCircle(-41, -12, 4);

  // Пояс, пряжка и ножны.
  art.fillStyle(0x3f2a16, 1);
  art.fillRect(-16, -4, 24, 4);
  art.fillStyle(0xf0c674, 0.9);
  art.fillRect(-6, -5, 5, 6);
  art.lineStyle(3, 0x1e293b, 1);
  art.lineBetween(8, 0, 16, 22);

  // Шлем, забрало и плюмаж.
  art.fillStyle(0x111827, 1);
  art.fillCircle(-12, -40, 11);
  art.lineStyle(2, 0x475569, 0.9);
  art.strokeCircle(-12, -40, 11);
  art.fillStyle(0x334155, 1);
  art.fillRect(-14, -46, 4, 12);
  art.fillStyle(0xfbbf24, 0.85);
  art.fillRect(-21, -43, 4, 3);
  art.fillStyle(0x7f1d1d, 1);
  art.fillPoints(
    [point(-16, -50), point(-8, -56), point(-4, -48), point(-12, -46)],
    true
  );
  art.fillStyle(0xb91c1c, 0.8);
  art.fillPoints([point(-14, -51), point(-7, -54), point(-6, -49)], true);

  // Наплечник.
  art.fillStyle(0x1e293b, 1);
  art.fillEllipse(-10, -26, 18, 12);
  art.lineStyle(1, 0x475569, 0.8);
  art.strokeEllipse(-10, -26, 18, 12);

  // Тёплый контражур по спине.
  art.lineStyle(2, 0xf59e0b, 0.35);
  art.beginPath();
  art.moveTo(6, -36);
  art.lineTo(18, -24);
  art.lineTo(20, 4);
  art.strokePath();

  knight.add(art);

  // Едва заметное дыхание, чтобы фигура не выглядела статуей.
  scene.tweens.add({
    targets: knight,
    scaleY: 1.015,
    duration: 2600,
    yoyo: true,
    repeat: -1,
    ease: 'Sine.easeInOut',
  });

  return knight;
}

/** Вещи вокруг костра: бревно, щит, меч, котелок и сумка. */
function createCampProps(scene: Phaser.Scene): Phaser.GameObjects.Container {
  const props = scene.add.container(0, 0);
  const art = scene.add.graphics();

  // Каменная плита под лагерем.
  art.fillStyle(0x070b12, 0.85);
  art.fillEllipse(40, 44, 330, 70);
  art.lineStyle(1, 0x1e293b, 0.5);
  art.strokeEllipse(40, 44, 330, 70);
  art.lineStyle(1, 0x1e293b, 0.4);
  art.lineBetween(-60, 48, -20, 36);
  art.lineBetween(64, 56, 104, 44);
  art.lineBetween(130, 34, 166, 46);

  // Бревно-сиденье.
  art.fillStyle(0x3b2a1a, 1);
  art.fillRoundedRect(78, 50, 80, 18, 8);
  art.fillStyle(0x2a1d12, 1);
  art.fillEllipse(78, 59, 12, 16);
  art.fillEllipse(158, 59, 12, 16);
  art.lineStyle(1, 0x5b4126, 0.8);
  art.lineBetween(90, 54, 146, 54);
  art.lineBetween(94, 62, 150, 62);

  // Щит, прислонённый к бревну.
  const shield = [
    point(140, 16),
    point(158, 22),
    point(160, 48),
    point(140, 64),
    point(120, 48),
    point(122, 22),
  ];
  art.fillStyle(0x1e293b, 1);
  art.fillPoints(shield, true);
  art.lineStyle(2, 0x64748b, 0.9);
  art.strokePoints(shield, true);
  art.fillStyle(0xf0c674, 0.8);
  art.fillPoints(
    [point(140, 30), point(148, 38), point(140, 46), point(132, 38)],
    true
  );

  // Меч, воткнутый в землю.
  art.lineStyle(4, 0x94a3b8, 0.9);
  art.lineBetween(-66, -64, -66, 6);
  art.lineStyle(2, 0xf4ecd8, 0.8);
  art.lineBetween(-66, -64, -66, -2);
  art.fillStyle(0x6b4423, 1);
  art.fillRect(-78, -4, 24, 5);
  art.fillStyle(0x3f2a16, 1);
  art.fillRect(-69, 1, 6, 16);
  art.fillStyle(0xf0c674, 0.9);
  art.fillCircle(-66, 19, 4);

  // Камни у костра.
  const stones: [number, number, number][] = [
    [-38, 2, 6],
    [-28, 6, 5],
    [28, 4, 6],
    [40, 0, 5],
    [-48, -2, 4],
  ];
  art.fillStyle(0x1e293b, 1);
  for (const [x, y, radius] of stones) {
    art.fillEllipse(x, y, radius * 2, radius);
  }

  // Сумка стража.
  art.fillStyle(0x3b2a1a, 1);
  art.fillRoundedRect(38, 48, 24, 20, 5);
  art.lineStyle(1, 0x6b4423, 0.8);
  art.strokeRoundedRect(38, 48, 24, 20, 5);
  art.lineStyle(2, 0x2a1d12, 1);
  art.lineBetween(44, 50, 44, 66);

  // Котелок на камнях.
  art.fillStyle(0x111827, 1);
  art.fillEllipse(-92, 28, 30, 20);
  art.fillStyle(0x0b1220, 1);
  art.fillEllipse(-92, 22, 26, 10);
  art.lineStyle(2, 0x475569, 0.8);
  art.strokeEllipse(-92, 22, 26, 10);
  art.lineStyle(2, 0x334155, 1);
  art.lineBetween(-102, 32, -106, 44);
  art.lineBetween(-82, 32, -78, 44);

  // Ящик с припасами.
  art.fillStyle(0x3b2a1a, 1);
  art.fillRect(186, 18, 38, 34);
  art.fillStyle(0x2a1d12, 1);
  art.fillRect(186, 18, 38, 5);
  art.lineStyle(1, 0x6b4423, 0.8);
  art.strokeRect(186, 18, 38, 34);
  art.lineStyle(2, 0x64748b, 0.5);
  art.lineBetween(186, 29, 224, 29);
  art.lineBetween(186, 42, 224, 42);
  art.fillStyle(0x94a3b8, 0.7);
  art.fillCircle(190, 24, 1.4);
  art.fillCircle(220, 24, 1.4);

  // Бочка.
  art.fillStyle(0x3b2a1a, 1);
  art.fillEllipse(246, 32, 30, 42);
  art.fillStyle(0x2a1d12, 1);
  art.fillEllipse(246, 13, 30, 12);
  art.lineStyle(2, 0x64748b, 0.5);
  art.lineBetween(231, 24, 261, 24);
  art.lineBetween(231, 40, 261, 40);
  art.lineStyle(1, 0x5b4126, 0.7);
  art.lineBetween(238, 14, 238, 50);
  art.lineBetween(254, 14, 254, 50);

  // Стойка с копьём и топором.
  art.lineStyle(4, 0x3f2a16, 1);
  art.lineBetween(-150, -52, -150, 28);
  art.lineBetween(-170, 22, -130, 22);
  art.lineStyle(2, 0x94a3b8, 0.8);
  art.lineBetween(-160, -54, -160, 18);
  art.fillStyle(0x94a3b8, 0.9);
  art.fillTriangle(-160, -64, -165, -50, -155, -50);
  art.lineStyle(2, 0x6b4423, 1);
  art.lineBetween(-138, -46, -138, 20);
  art.fillStyle(0x64748b, 0.85);
  art.fillTriangle(-138, -48, -121, -42, -138, -31);

  props.add(art);

  const steam = scene.add.ellipse(-92, 12, 18, 8, 0x94a3b8, 0.08);
  props.add(steam);
  scene.tweens.add({
    targets: steam,
    y: -18,
    scaleX: 1.8,
    alpha: 0,
    duration: 2600,
    repeat: -1,
    ease: 'Sine.easeOut',
  });

  return props;
}

// ============================================================================
// МОНСТРЫ ЦЕНТРАЛЬНОЙ АРКИ (КРУПНЫЕ ГУМАНОИДНЫЕ СИЛУЭТЫ С ПЛАВНЫМИ ФОРМАМИ)
// ============================================================================

const CENTER_ARCH = ARCHES[1]; // x: 640, width: 250, top: 220, height: 360

/**
 * Строит идеально гладкий массив точек по квадратичной кривой Безье
 * (p0 -> контрольная p1 -> конечная p2).
 */
function quadCurvePoints(
  x0: number,
  y0: number,
  cx: number,
  cy: number,
  x1: number,
  y1: number,
  steps = 14
): Phaser.Math.Vector2[] {
  const pts: Phaser.Math.Vector2[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const inv = 1 - t;
    const x = inv * inv * x0 + 2 * inv * t * cx + t * t * x1;
    const y = inv * inv * y0 + 2 * inv * t * cy + t * t * y1;
    pts.push(point(x, y));
  }
  return pts;
}

/**
 * Создает замкнутую гладкую фигуру-серп (для рогов, клинков и оплечий)
 * из внешней и внутренней дуги Безье.
 */
function drawCurvedBlade(
  g: Phaser.GameObjects.Graphics,
  baseOuter: [number, number],
  ctrlOuter: [number, number],
  tip: [number, number],
  ctrlInner: [number, number],
  baseInner: [number, number],
  fillColor: number,
  highlightColor?: number,
  highlightAlpha = 0.35
): void {
  const outerPts = quadCurvePoints(
    baseOuter[0],
    baseOuter[1],
    ctrlOuter[0],
    ctrlOuter[1],
    tip[0],
    tip[1],
    14
  );
  const innerPts = quadCurvePoints(
    tip[0],
    tip[1],
    ctrlInner[0],
    ctrlInner[1],
    baseInner[0],
    baseInner[1],
    14
  );

  const polygon = [...outerPts, ...innerPts.slice(1)];
  g.fillStyle(fillColor, 1);
  g.fillPoints(polygon, true);

  if (highlightColor !== undefined && highlightAlpha > 0) {
    g.lineStyle(1.5, highlightColor, highlightAlpha);
    g.strokePoints(outerPts, false);
  }
}

/**
 * Создает выразительный светящийся глаз.
 */
function createGlowingEye(
  scene: Phaser.Scene,
  x: number,
  y: number,
  width: number,
  height: number,
  color: number,
  tilt = 0,
  slitPupil = true
): Phaser.GameObjects.Container {
  const eye = scene.add.container(x, y);
  eye.setRotation(tilt);

  const glowKey = ensureGlowTexture(scene);
  const glow = scene.add
    .image(0, 0, glowKey)
    .setDisplaySize(width * 3.8, height * 4.5)
    .setTint(color)
    .setAlpha(0.32)
    .setBlendMode(Phaser.BlendModes.ADD);

  const gfx = scene.add.graphics();

  const topArc = quadCurvePoints(-width / 2, 0, 0, -height * 0.85, width / 2, 0, 10);
  const botArc = quadCurvePoints(width / 2, 0, 0, height * 0.85, -width / 2, 0, 10);
  const eyePoly = [...topArc, ...botArc.slice(1)];

  gfx.fillStyle(color, 0.95);
  gfx.fillPoints(eyePoly, true);

  gfx.fillStyle(0xffffff, 0.65);
  gfx.fillEllipse(0, 0, width * 0.55, height * 0.55);

  if (slitPupil) {
    gfx.fillStyle(0x020409, 0.95);
    gfx.fillEllipse(0, 0, Math.max(1.8, width * 0.16), height * 0.85);
  }

  eye.add([glow, gfx]);

  scene.tweens.add({
    targets: eye,
    scaleY: 0.05,
    duration: 130,
    yoyo: true,
    delay: Phaser.Math.Between(1200, 4000),
    repeat: -1,
    repeatDelay: Phaser.Math.Between(3000, 6500),
    ease: 'Quad.easeInOut',
  });

  return eye;
}

/**
 * Вариант 1: «Владыка Пепла» (Рогатый Рыцарь Бездны)
 * Лаконичный силуэт: плащ, округлый шлем и два рога. Всё остальное — свет.
 */
function createAshLord(scene: Phaser.Scene): Phaser.GameObjects.Container {
  const root = scene.add.container(0, 0);

  const glowKey = ensureGlowTexture(scene);
  // Единственное свечение за фигурой: детали брони не рисуем намеренно.
  const backGlow = scene.add
    .image(0, -8, glowKey)
    .setDisplaySize(150, 180)
    .setTint(0xf59e0b)
    .setAlpha(0.1)
    .setBlendMode(Phaser.BlendModes.ADD);
  root.add(backGlow);

  const body = scene.add.container(0, 0);
  const gfx = scene.add.graphics();

  // Тень на полу: привязывает силуэт к земле.
  gfx.fillStyle(0x02040a, 0.55);
  gfx.fillEllipse(0, 96, 116, 18);

  // Плащ: плавное расширение книзу.
  const cloakLeft = quadCurvePoints(-34, -14, -46, 30, -54, 95, 16);
  const cloakRight = quadCurvePoints(54, 95, 46, 30, 34, -14, 16);
  const cloakNeck = quadCurvePoints(34, -14, 0, -30, -34, -14, 12);
  gfx.fillStyle(0x0e1626, 1);
  gfx.fillPoints([...cloakLeft, ...cloakRight, ...cloakNeck], true);

  // Тёплый контражур по левому краю плаща и холодный по правому.
  gfx.lineStyle(1.8, 0xf59e0b, 0.4);
  gfx.strokePoints(cloakLeft, false);
  gfx.lineStyle(1.4, 0x475569, 0.28);
  gfx.strokePoints(cloakRight, false);

  // Округлый шлем.
  gfx.fillStyle(0x111a2a, 1);
  gfx.fillEllipse(0, -28, 42, 48);

  // Два рога — главная деталь силуэта.
  drawCurvedBlade(
    gfx,
    [-14, -42],
    [-42, -48],
    [-36, -86],
    [-24, -60],
    [-8, -48],
    0x080e18,
    0xfbbf24,
    0.38
  );
  drawCurvedBlade(
    gfx,
    [14, -42],
    [42, -48],
    [36, -86],
    [24, -60],
    [8, -48],
    0x080e18,
    0x475569,
    0.28
  );

  body.add(gfx);

  // Узнаваемая деталь: тлеющая трещина в груди.
  const fissureGlow = scene.add
    .image(0, 24, glowKey)
    .setDisplaySize(46, 96)
    .setTint(0xf97316)
    .setAlpha(0.28)
    .setBlendMode(Phaser.BlendModes.ADD);

  const fissure = scene.add.graphics();
  const fissurePath: [number, number][] = [
    [1, -6],
    [-4, 12],
    [4, 28],
    [-2, 46],
    [2, 60],
  ];
  fissure.lineStyle(3, 0xf97316, 0.55);
  fissure.beginPath();
  fissurePath.forEach(([x, y], i) => (i === 0 ? fissure.moveTo(x, y) : fissure.lineTo(x, y)));
  fissure.strokePath();
  fissure.lineStyle(1, 0xfef08a, 0.9);
  fissure.beginPath();
  fissurePath.forEach(([x, y], i) => (i === 0 ? fissure.moveTo(x, y) : fissure.lineTo(x, y)));
  fissure.strokePath();

  body.add([fissureGlow, fissure]);

  // Угольки поднимаются из трещины.
  for (let i = 0; i < 3; i++) {
    const ember = scene.add.circle(0, 26 + i * 10, 1.8, 0xfbbf24, 0);
    body.add(ember);
    scene.tweens.add({
      targets: ember,
      y: ember.y - 34,
      alpha: { from: 0.9, to: 0 },
      duration: 1400 + i * 260,
      delay: i * 420,
      repeat: -1,
      ease: 'Sine.easeOut',
    });
  }

  scene.tweens.add({
    targets: fissureGlow,
    alpha: 0.16,
    duration: 900,
    yoyo: true,
    repeat: -1,
    ease: 'Sine.easeInOut',
  });

  body.add([
    createGlowingEye(scene, -8, -28, 8, 3.6, 0xfbbf24, 0.15, true),
    createGlowingEye(scene, 8, -28, 8, 3.6, 0xfbbf24, -0.15, true),
  ]);
  root.add(body);

  scene.tweens.add({
    targets: body,
    y: -4,
    rotation: 0.01,
    duration: 2100,
    yoyo: true,
    repeat: -1,
    ease: 'Sine.easeInOut',
  });

  return root;
}

/**
 * Вариант 2: «Багровый Палач» (Тёмный Инквизитор)
 * Высокая мантия и остроконечный капюшон с двумя багровыми глазами.
 */
function createCrimsonInquisitor(scene: Phaser.Scene): Phaser.GameObjects.Container {
  const root = scene.add.container(0, 0);

  const glowKey = ensureGlowTexture(scene);
  const auraGlow = scene.add
    .image(0, -8, glowKey)
    .setDisplaySize(150, 190)
    .setTint(0xef4444)
    .setAlpha(0.09)
    .setBlendMode(Phaser.BlendModes.ADD);
  root.add(auraGlow);

  const body = scene.add.container(0, 0);
  const gfx = scene.add.graphics();

  // Тень на полу: привязывает силуэт к земле.
  gfx.fillStyle(0x02040a, 0.55);
  gfx.fillEllipse(0, 96, 108, 18);

  // Мантия: узкий высокий силуэт до пола.
  const robeLeft = quadCurvePoints(-30, -8, -42, 30, -46, 95, 16);
  const robeRight = quadCurvePoints(46, 95, 42, 30, 30, -8, 16);
  gfx.fillStyle(0x0e1524, 1);
  gfx.fillPoints([...robeLeft, ...robeRight], true);
  gfx.lineStyle(1.6, 0xef4444, 0.34);
  gfx.strokePoints(robeLeft, false);
  gfx.lineStyle(1.4, 0xef4444, 0.18);
  gfx.strokePoints(robeRight, false);

  // Капюшон: плавное сужение к макушке.
  const hoodLeft = quadCurvePoints(0, -62, -24, -34, -22, 8, 16);
  const hoodBottom = quadCurvePoints(-22, 8, 0, 18, 22, 8, 10);
  const hoodRight = quadCurvePoints(22, 8, 24, -34, 0, -62, 16);
  gfx.fillStyle(0x111827, 1);
  gfx.fillPoints([...hoodLeft, ...hoodBottom.slice(1), ...hoodRight.slice(1)], true);
  gfx.lineStyle(1.6, 0xef4444, 0.36);
  gfx.strokePoints(hoodLeft, false);
  gfx.lineStyle(1.4, 0xef4444, 0.2);
  gfx.strokePoints(hoodRight, false);

  // Провал внутри капюшона.
  gfx.fillStyle(0x020409, 1);
  gfx.fillEllipse(0, -22, 26, 34);

  body.add(gfx);

  // Узнаваемая деталь: клинок палача остриём вниз.
  const blade = scene.add.container(22, -2);
  const bladeGlow = scene.add
    .image(0, 38, glowKey)
    .setDisplaySize(26, 86)
    .setTint(0xef4444)
    .setAlpha(0.16)
    .setBlendMode(Phaser.BlendModes.ADD);

  const bladeGfx = scene.add.graphics();
  const bladePts = [
    point(-3.5, 0),
    point(3.5, 0),
    point(2.5, 62),
    point(0, 76),
    point(-2.5, 62),
  ];
  bladeGfx.fillStyle(0x1b2536, 1);
  bladeGfx.fillPoints(bladePts, true);
  bladeGfx.lineStyle(1.2, 0xef4444, 0.6);
  bladeGfx.strokePoints(bladePts, true);
  bladeGfx.lineStyle(1, 0xf87171, 0.8);
  bladeGfx.lineBetween(-3, 3, -2, 60);

  // Гарда, рукоять и навершие.
  bladeGfx.fillStyle(0x475569, 1);
  bladeGfx.fillRect(-9, -4, 18, 3);
  bladeGfx.fillStyle(0x334155, 1);
  bladeGfx.fillRect(-2, -16, 4, 13);
  bladeGfx.fillStyle(0xb08a4a, 1);
  bladeGfx.fillCircle(0, -18, 2.6);

  blade.add([bladeGlow, bladeGfx]);

  // Блик, пробегающий по лезвию, оживляет клинок.
  const bladeGlint = scene.add.rectangle(-1, 4, 1.4, 14, 0xfca5a5, 0);
  blade.add(bladeGlint);
  scene.tweens.add({
    targets: bladeGlint,
    y: 58,
    alpha: { from: 0.8, to: 0 },
    duration: 900,
    delay: 1200,
    repeat: -1,
    repeatDelay: 2600,
    ease: 'Sine.easeInOut',
  });

  body.add(blade);

  scene.tweens.add({
    targets: blade,
    rotation: 0.035,
    duration: 3000,
    yoyo: true,
    repeat: -1,
    ease: 'Sine.easeInOut',
  });

  body.add([
    createGlowingEye(scene, -6, -22, 8, 3.4, 0xef4444, 0.2, true),
    createGlowingEye(scene, 6, -22, 8, 3.4, 0xef4444, -0.2, true),
  ]);
  root.add(body);

  scene.tweens.add({
    targets: body,
    y: -4,
    rotation: 0.012,
    duration: 2200,
    yoyo: true,
    repeat: -1,
    ease: 'Sine.easeInOut',
  });

  return root;
}

/**
 * Вариант 3: «Вестник Эхо» (Призрачный Жрец)
 * Долгая мантия, тонкий обод над головой и кристалл Эхо в руках.
 */
function createEchoWraith(scene: Phaser.Scene): Phaser.GameObjects.Container {
  const root = scene.add.container(0, 0);

  const glowKey = ensureGlowTexture(scene);
  const auraGlow = scene.add
    .image(0, -6, glowKey)
    .setDisplaySize(150, 190)
    .setTint(0x38bdf8)
    .setAlpha(0.09)
    .setBlendMode(Phaser.BlendModes.ADD);
  root.add(auraGlow);

  const body = scene.add.container(0, 0);
  const gfx = scene.add.graphics();

  // Тень на полу: привязывает силуэт к земле.
  gfx.fillStyle(0x02040a, 0.5);
  gfx.fillEllipse(0, 96, 100, 16);

  // Мантия: плавные линии от капюшона к полу.
  const robeLeft = quadCurvePoints(0, -46, -30, -30, -44, 95, 16);
  const robeRight = quadCurvePoints(44, 95, 30, -30, 0, -46, 16);
  gfx.fillStyle(0x0d1524, 1);
  gfx.fillPoints([...robeLeft, ...robeRight], true);
  gfx.lineStyle(1.6, 0x38bdf8, 0.34);
  gfx.strokePoints(robeLeft, false);
  gfx.lineStyle(1.4, 0x38bdf8, 0.18);
  gfx.strokePoints(robeRight, false);

  // Тёмный провал капюшона.
  const hoodLeft = quadCurvePoints(0, -38, -16, -26, -12, -6, 10);
  const hoodRight = quadCurvePoints(12, -6, 16, -26, 0, -38, 10);
  gfx.fillStyle(0x020409, 1);
  gfx.fillPoints([...hoodLeft, point(0, 0), ...hoodRight], true);

  // Тонкий обод над головой вместо короны с зубцами.
  gfx.lineStyle(1.6, 0x38bdf8, 0.4);
  gfx.beginPath();
  gfx.arc(0, -44, 26, Math.PI + 0.35, -0.35, false);
  gfx.strokePath();

  body.add(gfx);
  body.add([
    createGlowingEye(scene, -6, -20, 7.5, 3.5, 0x38bdf8, 0.15, false),
    createGlowingEye(scene, 6, -20, 7.5, 3.5, 0x38bdf8, -0.15, false),
  ]);
  root.add(body);

  // Кристалл Эхо в руках: ромб и мягкое свечение.
  const hands = scene.add.container(0, 16);
  const crystal = scene.add.graphics();
  const crystalPts = [point(0, -10), point(7, 0), point(0, 10), point(-7, 0)];
  crystal.fillStyle(0x38bdf8, 0.9);
  crystal.fillPoints(crystalPts, true);
  crystal.lineStyle(1.2, 0xe0f2fe, 0.8);
  crystal.strokePoints(crystalPts, true);

  const crystalGlow = scene.add
    .image(0, 0, glowKey)
    .setDisplaySize(44, 44)
    .setTint(0x38bdf8)
    .setAlpha(0.3)
    .setBlendMode(Phaser.BlendModes.ADD);

  hands.add([crystalGlow, crystal]);

  // Кристалл дышит: осколки на орбите подхватывают это движение.
  scene.tweens.add({
    targets: [crystal, crystalGlow],
    scale: 1.12,
    duration: 1100,
    yoyo: true,
    repeat: -1,
    ease: 'Sine.easeInOut',
  });

  // Узнаваемая деталь: два осколка Эхо на орбите вокруг кристалла.
  const shards: Phaser.GameObjects.Container[] = [];
  for (let i = 0; i < 2; i++) {
    const shard = scene.add.container(0, 0);
    const shardGfx = scene.add.graphics();
    const shardPts = [point(0, -5), point(3.2, 0), point(0, 5), point(-3.2, 0)];
    shardGfx.fillStyle(0x7dd3fc, 0.9);
    shardGfx.fillPoints(shardPts, true);
    shardGfx.lineStyle(1, 0xe0f2fe, 0.8);
    shardGfx.strokePoints(shardPts, true);

    const shardGlow = scene.add
      .image(0, 0, glowKey)
      .setDisplaySize(20, 20)
      .setTint(0x38bdf8)
      .setAlpha(0.32)
      .setBlendMode(Phaser.BlendModes.ADD);

    shard.add([shardGlow, shardGfx]);
    hands.add(shard);
    shards.push(shard);
  }

  // Орбита считается вручную: ромбы должны оставаться вертикальными.
  const orbit = { angle: 0 };
  scene.tweens.add({
    targets: orbit,
    angle: Math.PI * 2,
    duration: 6000,
    repeat: -1,
    ease: 'Linear',
    onUpdate: () => {
      shards.forEach((shard, i) => {
        const a = orbit.angle + i * Math.PI;
        shard.setPosition(Math.cos(a) * 26, Math.sin(a) * 11);
      });
    },
  });
  root.add(hands);

  scene.tweens.add({
    targets: hands,
    y: 12,
    duration: 1500,
    yoyo: true,
    repeat: -1,
    ease: 'Sine.easeInOut',
  });

  // Мантия едва заметно покачивается, как будто призрак дышит.
  scene.tweens.add({
    targets: body,
    y: -3,
    rotation: 0.008,
    duration: 2600,
    yoyo: true,
    repeat: -1,
    ease: 'Sine.easeInOut',
  });

  return root;
}

/**
 * Вариант 4: «Тлеющий Звонарь» (Хранитель погребального колокола)
 * Сутулая фигура в широком низком капюшоне и треснувший колокол на цепи.
 * Узнаваемый силуэт — чаша колокола, а не рога или клинок.
 */
function createEmberBellringer(scene: Phaser.Scene): Phaser.GameObjects.Container {
  const root = scene.add.container(0, 0);

  const glowKey = ensureGlowTexture(scene);
  const auraGlow = scene.add
    .image(0, -6, glowKey)
    .setDisplaySize(150, 180)
    .setTint(0xd97706)
    .setAlpha(0.08)
    .setBlendMode(Phaser.BlendModes.ADD);
  root.add(auraGlow);

  const body = scene.add.container(0, 0);
  const gfx = scene.add.graphics();

  // Тень на полу: привязывает силуэт к земле.
  gfx.fillStyle(0x02040a, 0.55);
  gfx.fillEllipse(0, 96, 104, 17);

  // Сутулая мантия: плечи смещены, подол широкий.
  const robeLeft = quadCurvePoints(-30, -18, -52, 34, -48, 95, 16);
  const robeRight = quadCurvePoints(50, 95, 46, 30, 34, -20, 16);
  const shoulder = quadCurvePoints(34, -20, 2, -38, -30, -18, 14);
  gfx.fillStyle(0x0d1420, 1);
  gfx.fillPoints([...robeLeft, ...robeRight, ...shoulder], true);
  gfx.lineStyle(1.6, 0xd97706, 0.3);
  gfx.strokePoints(robeLeft, false);
  gfx.lineStyle(1.3, 0x64748b, 0.2);
  gfx.strokePoints(robeRight, false);

  // Широкий низкий капюшон: силуэт отличается от острых капюшонов собратьев.
  const hood = [
    point(-34, -36),
    point(-26, -52),
    point(0, -58),
    point(28, -50),
    point(36, -34),
    point(20, -22),
    point(-20, -24),
  ];
  gfx.fillStyle(0x121a28, 1);
  gfx.fillPoints(hood, true);
  gfx.lineStyle(1.6, 0xd97706, 0.32);
  gfx.strokePoints(hood, true);

  // Тёмный провал лица.
  gfx.fillStyle(0x020409, 1);
  gfx.fillEllipse(-2, -34, 30, 20);

  body.add(gfx);

  // Колокол на цепи висит справа и медленно качается.
  const bell = scene.add.container(30, 14);
  const chain = scene.add.graphics();
  chain.lineStyle(1.4, 0x64748b, 0.5);
  for (let link = 0; link < 4; link++) {
    chain.strokeEllipse(-8, -26 + link * 7, 4, 7);
  }
  // Деревянная рукоять, за которую держится звонарь.
  chain.lineStyle(3, 0x5b4126, 1);
  chain.lineBetween(-14, -30, -2, -30);

  const bellGfx = scene.add.graphics();
  const bellBody = [
    point(-12, 0),
    point(12, 0),
    point(9, 24),
    point(13, 30),
    point(-13, 30),
    point(-9, 24),
  ];
  bellGfx.fillStyle(0x3b2a1a, 1);
  bellGfx.fillPoints(bellBody, true);
  bellGfx.lineStyle(1.4, 0x64748b, 0.55);
  bellGfx.strokePoints(bellBody, true);

  // Трещина, сквозь которую пробивается тлеющий свет.
  bellGfx.lineStyle(1, 0xfbbf24, 0.7);
  bellGfx.beginPath();
  bellGfx.moveTo(4, 4);
  bellGfx.lineTo(1, 12);
  bellGfx.lineTo(5, 18);
  bellGfx.lineTo(2, 27);
  bellGfx.strokePath();

  // Язык колокола.
  bellGfx.fillStyle(0x1e293b, 1);
  bellGfx.fillCircle(0, 30, 2.4);

  const bellGlow = scene.add
    .image(0, 18, glowKey)
    .setDisplaySize(34, 34)
    .setTint(0xfbbf24)
    .setAlpha(0.22)
    .setBlendMode(Phaser.BlendModes.ADD);

  bell.add([chain, bellGlow, bellGfx]);
  body.add(bell);

  scene.tweens.add({
    targets: bell,
    rotation: 0.16,
    duration: 1500,
    yoyo: true,
    repeat: -1,
    ease: 'Sine.easeInOut',
  });
  scene.tweens.add({
    targets: bellGlow,
    alpha: 0.1,
    scale: 0.85,
    duration: 900,
    yoyo: true,
    repeat: -1,
    ease: 'Sine.easeInOut',
  });

  // Глаза под капюшоном.
  body.add([
    createGlowingEye(scene, -7, -34, 7, 3.2, 0xfbbf24, 0.12, true),
    createGlowingEye(scene, 4, -34, 7, 3.2, 0xfbbf24, -0.12, true),
  ]);

  // Хлопья пепла поднимаются от подола.
  for (let i = 0; i < 4; i++) {
    const ash = scene.add.circle(-18 + i * 12, 60, 1.6, 0xd6d3d1, 0);
    body.add(ash);
    scene.tweens.add({
      targets: ash,
      y: ash.y - 54,
      x: ash.x + (i % 2 === 0 ? 6 : -6),
      alpha: { from: 0.4, to: 0 },
      duration: 2400 + i * 300,
      delay: i * 500,
      repeat: -1,
      ease: 'Sine.easeOut',
    });
  }

  root.add(body);

  scene.tweens.add({
    targets: body,
    y: -3,
    rotation: 0.008,
    duration: 2400,
    yoyo: true,
    repeat: -1,
    ease: 'Sine.easeInOut',
  });

  return root;
}

/**
 * Разлом под ногами монстра: тёмное пятно с цветным ободком и мягким светом.
 * Живёт в слое арки, поэтому маска арки обрезает его по краям.
 */
function createArchRift(
  scene: Phaser.Scene,
  layer: Phaser.GameObjects.Container,
  x: number,
  y: number,
  color: number
): void {
  const glowKey = ensureGlowTexture(scene);
  const rift = scene.add.container(x, y);

  const glow = scene.add
    .image(0, 0, glowKey)
    .setDisplaySize(120, 46)
    .setTint(color)
    .setAlpha(0.3)
    .setBlendMode(Phaser.BlendModes.ADD);

  const gfx = scene.add.graphics();
  gfx.fillStyle(0x02040a, 0.75);
  gfx.fillEllipse(0, 0, 92, 26);
  gfx.lineStyle(1.5, color, 0.55);
  gfx.strokeEllipse(0, 0, 92, 26);
  gfx.lineStyle(1, color, 0.35);
  gfx.strokeEllipse(0, 0, 64, 16);

  rift.add([glow, gfx]);
  layer.add(rift);
  rift.setScale(0.4, 0.6).setAlpha(0);

  scene.tweens.add({
    targets: rift,
    scaleX: 1.05,
    scaleY: 1,
    alpha: 0.85,
    duration: 420,
    ease: 'Cubic.easeOut',
    yoyo: true,
    hold: 220,
    onComplete: () => rift.destroy(),
  });
}

/**
 * Лёгкая дымка у подножия центральной арки: монстр читается внутри проёма,
 * а не поверх него. Рисуется после каменной рамки, поэтому ложится спереди.
 */
function createArchMist(
  scene: Phaser.Scene,
  parent: Phaser.GameObjects.Container
): void {
  const glowKey = ensureGlowTexture(scene);
  const baseY = CENTER_ARCH.top + CENTER_ARCH.width / 2 + 255;

  for (let i = 0; i < 3; i++) {
    const mist = scene.add
      .image(CENTER_ARCH.x + (i - 1) * 46, baseY - i * 6, glowKey)
      .setDisplaySize(180 - i * 24, 56 - i * 8)
      .setTint(0x94a3b8)
      .setAlpha(0.05 - i * 0.008)
      .setBlendMode(Phaser.BlendModes.ADD);

    parent.add(mist);

    scene.tweens.add({
      targets: mist,
      x: mist.x + (i % 2 === 0 ? 18 : -18),
      alpha: 0.08 - i * 0.008,
      duration: 5200 + i * 900,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });
  }
}

/**
 * Контроллер: управляет спавном в центральной арке.
 * Монстры крупные и появляются ТОЛЬКО снизу/сбоку (левый угол, центр, правый угол).
 */
function setupCentralArchMonsters(
  scene: Phaser.Scene,
  parent: Phaser.GameObjects.Container
): void {
  const archRadius = CENTER_ARCH.width / 2; // 125
  const shoulderY = CENTER_ARCH.top + archRadius; // 345
  const innerRadius = archRadius - 14; // Внутри декоративной обводки арки

  const maskGfx = scene.add.graphics();
  maskGfx.fillStyle(0xffffff);
  maskGfx.fillCircle(CENTER_ARCH.x, shoulderY, innerRadius);
  maskGfx.fillRect(
    CENTER_ARCH.x - innerRadius,
    shoulderY,
    innerRadius * 2,
    CENTER_ARCH.height - 10
  );
  maskGfx.setVisible(false);
  parent.add(maskGfx);

  const monsterLayer = scene.add.container(0, 0);
  monsterLayer.setMask(maskGfx.createGeometryMask());
  parent.add(monsterLayer);

  let isMonsterActive = false;

  const spawnMonster = () => {
    if (isMonsterActive) {
      scene.time.delayedCall(2000, spawnMonster);
      return;
    }

    isMonsterActive = true;

    const variants = [
      { create: createAshLord, color: 0xf59e0b },
      { create: createCrimsonInquisitor, color: 0xef4444 },
      { create: createEchoWraith, color: 0x38bdf8 },
      { create: createEmberBellringer, color: 0xd97706 },
    ];
    const picked = Phaser.Utils.Array.GetRandom(variants);
    const monster = picked.create(scene);

    // ТОЛЬКО 3 позиции на уровне земли (без зависания под потолком):
    // 0: Левый угол (выходит из-за левой колонны)
    // 1: Правый угол (выходит из-за правой колонны)
    // 2: По центру (поднимается из глубины проёма)
    const spotType = Phaser.Math.Between(0, 2);

    let startX = Number(CENTER_ARCH.x);
    let targetX = Number(CENTER_ARCH.x);
    // Привязываем по высоте к нижней половине проёма, чтобы подол мантии уходил в пол (588)
    let startY = shoulderY + 135;
    let targetY = shoulderY + 125;

    if (spotType === 0) {
      // Из левого угла
      startX = CENTER_ARCH.x - 82;
      targetX = CENTER_ARCH.x - 38;
      targetY = shoulderY + 130;
      startY = targetY + 18;
      monster.setScale(1.36);
      monster.setRotation(0.06);
    } else if (spotType === 1) {
      // Из правого угла
      startX = CENTER_ARCH.x + 82;
      targetX = CENTER_ARCH.x + 38;
      targetY = shoulderY + 130;
      startY = targetY + 18;
      monster.setScale(1.36);
      monster.setRotation(-0.06);
    } else {
      // По центру в полный рост (крупный план)
      startX = CENTER_ARCH.x + Phaser.Math.Between(-10, 10);
      targetX = startX;
      targetY = shoulderY + 120;
      startY = targetY + 40;
      monster.setScale(1.48);
    }

    monster.setPosition(startX, startY);
    monster.setAlpha(0);
    monsterLayer.add(monster);

    // Разлом раскрывается под ногами раньше, чем монстр поднимется.
    const feetY = targetY + 96 * monster.scaleY;
    createArchRift(scene, monsterLayer, targetX, feetY, picked.color);

    scene.tweens.chain({
      targets: monster,
      tweens: [
        {
          x: targetX,
          y: targetY,
          alpha: 0.95,
          duration: 2100,
          ease: 'Cubic.easeOut',
        },
        {
          y: targetY - 5,
          duration: 2800,
          yoyo: true,
          repeat: 1,
          ease: 'Sine.easeInOut',
        },
        {
          x: startX,
          y: startY,
          alpha: 0,
          duration: 1600,
          ease: 'Sine.easeIn',
          onStart: () => createArchRift(scene, monsterLayer, targetX, feetY, picked.color),
          onComplete: () => {
            monster.destroy();
            isMonsterActive = false;
          },
        },
      ],
    });

    scene.time.delayedCall(Phaser.Math.Between(5000, 10000), spawnMonster);
  };

  scene.time.delayedCall(2500, spawnMonster);
}

export function drawHubBackground(
  scene: Phaser.Scene,
  parent: Phaser.GameObjects.Container,
  width: number,
  height: number
): void {
  // 1. Задняя стена и черные пустоты арок
  const backGraphics = scene.add.graphics();
  backGraphics.fillGradientStyle(0x101a2b, 0x101a2b, 0x05070c, 0x05070c, 1);
  backGraphics.fillRect(0, 0, width, height);
  drawStoneWall(backGraphics, width);
  drawCampWallDetails(backGraphics, width);

  for (const arch of ARCHES) {
    const radius = arch.width / 2;
    const shoulderY = arch.top + radius;
    backGraphics.fillStyle(0x020409, 1);
    backGraphics.fillCircle(arch.x, shoulderY, radius);
    backGraphics.fillRect(arch.x - radius, shoulderY, arch.width, arch.height);
  }
  parent.add(backGraphics);

  // 2. Слой мерцающих монстров СТРОГО в центральной арке
  createCampChains(scene, parent);
  setupCentralArchMonsters(scene, parent);

  // 3. Каменные рамки арок, колонны и пол (перекрывают края)
  const archBorders = scene.add.graphics();
  for (const arch of ARCHES) {
    const radius = arch.width / 2;
    const shoulderY = arch.top + radius;
    archBorders.lineStyle(10, 0x1b2536, 1);
    archBorders.beginPath();
    archBorders.arc(arch.x, shoulderY, radius, Math.PI, 0, false);
    archBorders.strokePath();
    archBorders.lineBetween(arch.x - radius, shoulderY, arch.x - radius, shoulderY + arch.height);
    archBorders.lineBetween(arch.x + radius, shoulderY, arch.x + radius, shoulderY + arch.height);

    archBorders.lineStyle(2, 0x2a3446, 0.7);
    archBorders.beginPath();
    archBorders.arc(arch.x, shoulderY, radius - 12, Math.PI, 0, false);
    archBorders.strokePath();
  }
  drawColumns(archBorders);
  drawCampBanners(archBorders);
  drawFloor(archBorders, width, height);
  drawCampFloorDetails(archBorders, width, height);
  parent.add(archBorders);

  // Передняя дымка у подножия центральной арки: монстр остаётся внутри проёма.
  createArchMist(scene, parent);

  // 4. Фоновый туман: мягкие градиентные пятна вместо эллипсов.
  // У эллипса сплошная заливка и жёсткая граница, поэтому он читался
  // как круглое пятно. Здесь край растворяется в фоне.
  const fogKey = ensureGlowTexture(scene);
  const fogTints = [0x94a3b8, 0x7d8fa8, 0x64748b];
  const fogCount = 26;

  for (let i = 0; i < fogCount; i++) {
    // Пятна держатся у пола, лишь немного поднимаясь к аркам.
    const fogY = Phaser.Math.Between(500, 690);
    const fog = scene.add
      .image(
        Phaser.Math.Between(-60, width + 60),
        fogY,
        fogKey
      )
      .setDisplaySize(
        Phaser.Math.Between(180, 420),
        Phaser.Math.Between(40, 90)
      )
      .setTint(Phaser.Utils.Array.GetRandom(fogTints))
      .setAlpha(Phaser.Math.FloatBetween(0.03, 0.07))
      .setBlendMode(Phaser.BlendModes.ADD);

    parent.add(fog);

    // Медленный дрейф вбок и чуть вверх: дымка, а не падающий снег.
    scene.tweens.add({
      targets: fog,
      x: fog.x + Phaser.Math.Between(40, 140),
      y: fog.y - Phaser.Math.Between(4, 14),
      duration: Phaser.Math.Between(9000, 16000),
      delay: Phaser.Math.Between(0, 5000),
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });
  }

  // 5. Костер и сидящий страж на переднем плане. Сцена компактнее и ниже
  // карточек классов, чтобы те не перекрывали костёр.
  const camp = scene.add.container(300, 630).setScale(1.15);
  camp.add([createCampProps(scene), createBrazier(scene), createSeatedKnight(scene)]);
  parent.add(camp);

  spawnEmbers(scene, parent, width, height, 34);
  parent.add(createVignette(scene, width, height, UI_COLORS.void, 0.75));
}