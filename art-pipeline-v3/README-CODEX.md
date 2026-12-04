# Продолжение арт-пайплайна

Пайплайн уже интегрирован в portfolio3. Не копировать его файлы в корень повторно.
Прочитать `PROGRESS.md`, `AGENTS.md`, `art-brief.md`, `art-manifest.json`
и `skills/art-pipeline/SKILL.md`. Пути и команды — в `README.md` этой папки.
Из корня проекта: `pnpm art summary`, `pnpm art next`, `pnpm art show <id>`.

Основной генератор — встроенный `image_gen.imagegen`. Каждый запуск сохраняется
в `runs/`, обработанные варианты — в `candidates/`. Не считать предварительную
техническую проверку визуальным утверждением пользователя.
