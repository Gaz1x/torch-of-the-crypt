# STAGE_1_REPORT — первая практика

**Коммиты этапа:** [`3ec9f7e`](https://github.com/Gaz1x/torch-of-the-crypt/commit/3ec9f7e7447628131eb8b2714f07b2c420b6feb2), [`9254d46`](https://github.com/Gaz1x/torch-of-the-crypt/commit/9254d46beb8e122d87a498b556146b78a1a4fe6e), [`fc35db0`](https://github.com/Gaz1x/torch-of-the-crypt/commit/fc35db0424f516df5bf977c7a6e2ad58d790d4b6), [`c5045d0`](https://github.com/Gaz1x/torch-of-the-crypt/commit/c5045d06ed74021a18b38b98d8a8ce4069eea066).

**Что вошло:** первый запуск игры, пауза по ESC, смена фаз факела по времени, затем по очкам. Ниже — раздел из журнала изменений; сводка по домашним заданиям и проверке собрана в [`HOMEWORKS_REPORTS.md`](./HOMEWORKS_REPORTS.md).

---

## Практика / домашняя работа №1

> Коммит: [`3ec9f7e`](https://github.com/Gaz1x/torch-of-the-crypt/commit/3ec9f7e7447628131eb8b2714f07b2c420b6feb2) — `feat: game start version` · [`9254d46`](https://github.com/Gaz1x/torch-of-the-crypt/commit/9254d46beb8e122d87a498b556146b78a1a4fe6e) — `feat: game pause` · [`fc35db0`](https://github.com/Gaz1x/torch-of-the-crypt/commit/fc35db0424f516df5bf977c7a6e2ad58d790d4b6) — `feat: phase switch by time` · [`c5045d0`](https://github.com/Gaz1x/torch-of-the-crypt/commit/c5045d06ed74021a18b38b98d8a8ce4069eea066) — `upd: phase switch by score`

**Что сделал:**

- перенёс файлы игры в `src/game/` и разбил их по папкам: `core/` (константы и баланс, интерфейсы сущностей) и `render/` (мир, рыцарь, враги, эффекты, HUD, экраны);
- обновил импорты в `GameScene.ts` и файлах `render/` под новую структуру;
- обновил `README.md`: описание игры, управление, где что менять и дерево структуры проекта;
- добавил паузу по ESC: заморозка всей логики и таймеров, кнопки «Продолжить» и «Начать заново»;
- добавил фазы факела: переключение по очкам (20 очков — факел погас, ещё 10 — загорелся), замедление персоножа во тьме и уведомление о смене фазы; пороги, свойства и условие — в `core/phases.ts`.

**Что пришлось убрать или упростить:**

- 

**Что оказалось сложнее, чем ожидалось:**

- 

**Где использовал AI и для чего:**

- AI разложил файлы игры по папкам `src/game/core/` и `src/game/render/`, поправил пути импортов и обновил документацию.

**Что пока не работает / что делать следующим:**

-
