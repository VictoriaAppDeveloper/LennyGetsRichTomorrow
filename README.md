# portfolio3

Интерактивная короткая манга на Vue 3, Three.js, Vite и TypeScript.
Язык проекта — русский; режим — pet, без реальных данных и трекеров.

## Запуск

Node.js соответствует `engines` в `package.json`, пакетный менеджер — pnpm.
Арт-скриптам нужны Python 3.10+ и Pillow с поддержкой WebP (`art-pipeline-v3/requirements.txt`).
Зависимости фронтенда зафиксированы в `pnpm-lock.yaml`.

```sh
pnpm install --frozen-lockfile
pnpm dev
pnpm build
pnpm preview
```

`dev` и сборка синхронизируют технически принятые арты с движком.
Для проверки нового набора открой адрес приложения с `?art=v3`.
Без параметра работает прежний набор. В режиме v3 отсутствующие арты заменяются
заглушками из трёх красок; старые арты не используются. Черновики не подключаются.

Набор v3 произведён и принят полностью: 52 игровых изображения и 7 мастеров.
Статические предметы подключены к сценам поверх мебели. Клики по ним, переходы
к крупным планам и сюжетное появление вспышки идеи описаны как оставшаяся работа
в [инструкции пайплайна](art-pipeline-v3/README.md#связь-с-движком).

## Арт-пайплайн

Каноническое ТЗ — [art-pipeline-v3/art-brief.md](art-pipeline-v3/art-brief.md).
Реестр состояния — [art-manifest.json](art-pipeline-v3/art-manifest.json).
Рабочая инструкция — [README пайплайна](art-pipeline-v3/README.md).
Текущий контекст — [PROGRESS.md](art-pipeline-v3/PROGRESS.md).

```sh
pnpm art summary
pnpm art next
pnpm art show sanya_pose
pnpm art check
pnpm art:test
pnpm art:validate
```

Исходники, промпты, референсы и история генераций находятся в `art-pipeline-v3/`.
Игровые файлы v3 — в `public/art/v3/`; `src/engine/art.generated.json` создаёт
`pnpm art:sync`, включая только статусы `ready` и `done`.
`src/story/` содержит сюжет, `src/components/` — интерфейс,
`src/engine/` — сцену, текстуры и анимацию.
