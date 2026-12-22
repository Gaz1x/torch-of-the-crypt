import Phaser from 'phaser';
import type { BossConfig, BossTypeKey } from './bosses';
import type { EnemyBehavior, EnemyConfig, EnemyTypeKey } from './gameConfig';

// ============================================================================
// ИНТЕРФЕЙСЫ ИГРОВЫХ СУЩНОСТЕЙ
// ============================================================================

export type EnemyState = 'CHASE' | 'WINDUP' | 'ATTACK' | 'RECOVER';

export interface EnemyEntity {
  type: EnemyTypeKey | BossTypeKey;
  config: EnemyConfig | BossConfig;
  behavior: EnemyBehavior;
  container: Phaser.GameObjects.Container;
  /** Внутренний контейнер тела: покачивание и отклик на попадание. */
  figure: Phaser.GameObjects.Container;
  bodyShape: Phaser.GameObjects.Shape;
  eyes: Phaser.GameObjects.Arc[];
  glow?: Phaser.GameObjects.Arc;
  eliteRing?: Phaser.GameObjects.Arc;
  hpBar?: Phaser.GameObjects.Rectangle;
  hpBarBack?: Phaser.GameObjects.Rectangle;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  inLight: boolean;
  /** Таймер следующей атаки (выстрел или рывок). */
  attackTimer: number;
  /** Таймер следующей особой способности (например, гашения факела). */
  specialTimer: number;
  /** Пауза перед следующим контактным уроном от этого врага. */
  contactCooldown: number;
  /** Оглушение от «Вспышки факела»: пока > 0, враг не двигается и не атакует. */
  stunTimer: number;
  /** Пауза до следующего удара «Жгучего света», пока враг в круге света. */
  searingTimer: number;
  state: EnemyState;
  stateTimer: number;
  chargeAngle: number;
  isBoss: boolean;
  hasEnraged: boolean;
}

export interface ProjectileEntity {
  container: Phaser.GameObjects.Container;
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  /** Сколько ещё врагов снаряд пробьёт, прежде чем исчезнуть. */
  pierce: number;
  /** Урон одного попадания (растёт от дара «Жаркий удар»). */
  damage: number;
  /** Враги, которые уже пропустили снаряд сквозь себя. */
  hitEnemies?: EnemyEntity[];
}

export interface EnemyProjectileEntity {
  container: Phaser.GameObjects.Container;
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  damage: number;
  /** Попадание замедляет игрока (стылый жнец). */
  slow?: boolean;
}

/** Лужа шлаковика: пока живёт, замедляет игрока внутри радиуса. */
export interface SlowPoolEntity {
  x: number;
  y: number;
  radius: number;
  timer: number;
  graphic: Phaser.GameObjects.Ellipse;
}

export interface ManaOrbEntity {
  container: Phaser.GameObjects.Container;
  x: number;
  y: number;
  value: number;
  life: number;
}
