# Numbrik

Числовая головоломка (N×N, цепочка 1…N²) для Яндекс Игр. DOM + CSS Grid, без игрового движка. План разработки — в [`numbrik-plan.md`](./numbrik-plan.md).

## Команды

| Команда | Что делает |
| --- | --- |
| `npm run dev` | локальный dev-сервер Vite |
| `npm run build` | проверка типов (`tsc --noEmit`) и сборка в `dist/` |
| `npm run test` | тесты Vitest (генератор, решатель, состояние) |
| `npm run levels` | генерация `public/levels.json` (CLI: `--size`, `--count`, `--difficulty`, `--seed`) |
| `npm run levels:check` | независимая проверка `public/levels.json` |
| `npm run pack` | сборка + упаковка `dist/` в `numbrik.zip` (index.html в корне архива) |

Генератор запускается через `tsx` (например: `npm run levels -- --size 5 --count 100 --difficulty easy --seed 12345`).

## Структура

```text
index.html               # точка входа, место под SDK Яндекс Игр (этап 4)
vite.config.ts           # base: './' — относительные пути для iframe Яндекса
public/
  levels.json            # результат работы генератора (не редактировать вручную)
src/
  core/                  # чистая логика: БЕЗ DOM и Node API
    types.ts             # Level, Grid, Difficulty, LevelsFile
    grid.ts              # соседи, манхэттен, чётность        (этап 1)
    rng.ts               # детерминированный ГСЧ (seed)         (этап 1)
    validate.ts          # проверка решения и ошибок            (этап 2)
  game/                  # клиентская часть
    main.ts              # точка входа
    state.ts             # состояние партии, undo               (этап 3)
    board.ts             # отрисовка и ввод                      (этап 3)
    storage.ts           # прогресс через platform.ts            (этап 3)
    i18n.ts              # строки ru/en                          (этап 3)
    platform.ts          # обёртка платформы: заглушка → SDK Яндекса (этап 4)
    styles.css
tools/                   # только Node, в бандл не попадает
  generate.ts            # CLI генерации levels.json             (этап 1)
  path.ts                # гамильтонов путь (backbite)           (этап 1)
  solver.ts              # решатель, единственность решения      (этап 1)
  difficulty.ts          # оценка сложности                      (этап 1)
  verify.ts              # проверка levels.json                  (этап 1)
  pack.mjs               # упаковка dist/ → numbrik.zip
tests/                   # тесты Vitest
```

Правила: `tools/` не импортируется из `src/game/`; `src/core/` не использует ни `document`, ни `fs`; в генераторе запрещён `Math.random()`; строки интерфейса — только через `i18n.ts`; доступ к SDK/времени/хранению — только через `platform.ts`.

## Статус

Выполнена подготовка (шапка этапа 0): проект Vite + TypeScript (strict, `noUncheckedIndexedAccess`, `noImplicitOverride`), структура папок, скрипты, заглушки модулей. **Этап 1 (генератор головоломок) не начат** — файлы `src/core/grid.ts`, `rng.ts`, `tools/*` содержат только описания запланированного API.
