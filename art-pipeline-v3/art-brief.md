# ТЗ на арты v3: «чернила + розовый»

Заменяет `art-spec.md`, `art-prompts.md` и `art-direction-v2.md`. Сюжет и порядок кадров те же (`src/story/story.ru.ts`).
Старые арты в `public/art/` не используются и не должны влиять на стиль.

## 0. Допущения (если не согласна, скажи до генерации)

1. Выражения лиц показываем **врезками-панелями**, а не подменой лица на теле.
2. Розовый **постоянный** у героя (один предмет), а не переходит по сюжету.
3. **В арте нет текста**: ни надписей, ни цифр, ни звукоподражаний. Весь текст рисует движок (иначе английскую версию придётся перерисовывать).
4. Сюжетные предметы (будильник, телефон, салфетка, монитор) рисуются **отдельными слоями**, чтобы по ним можно было кликать и «нырять» камерой.
5. Генератор рисует как получится, а палитру приводит к трём краскам мой скрипт. Точность цвета от ChatGPT не требуем.

## 1. Стиль

Чёрно-белая линогравюра/штриховка + один плашечный розовый. Как печать в 2 краски.

| Краска | Цвет | Где |
|---|---|---|
| Чёрная | `#0C0C0C` | контур, тени, заливка |
| Бумага | `#F4F3EE` | свет, фон |
| Розовая | `#FF4FB8` | свет/экран/тревога/один предмет героя |

Правила:
1. Серых и градиентов нет. Тона: чёрный, штриховка двух плотностей (параллельные линии), чистая бумага.
2. Розового на сцене **не больше 3 пятен**, всегда плоской заливкой.
3. Контур толстый, «живой», как кистью. Мелких деталей мало: в кадре читается 3–5 предметов.
4. Свет задаётся формой: большой розовый круг (солнце, лампа, экран), чёрные тени.
5. Кадр «Биржа» в **негативе**: чёрный фон, белая штриховка, розовые экраны.
6. Конкретные композиции и рисунки чужих сайтов не копируем: берём приёмы (масштаб, палитра, штриховка), сюжет свой.

## 2. Технический контракт

### Слои фона (на каждый кадр)

Холст **3000×1688** (16:9). Композиция живёт в **центральных 80%** (2400×1350, «безопасная зона»). Остальное это запас: камера качается и наезжает.
Запас дорисовывается продолжением сцены, не пустотой. Формат WebP (или PNG), палитра трёх красок.

| Файл | Что | Альфа |
|---|---|---|
| `far.webp` | небо/задняя стена, сплошной | нет |
| `back.webp` | дальний план (силуэты домов, задняя мебель) | да |
| `mid.webp` | предметы среднего плана | да |
| `near.webp` | передний план (то, что ближе героев) | да |
| `fore.webp` | самый ближний край (ветки, рама, угол мебели), по желанию | да |

Правила для слоёв:
- Все слои совмещаются по одной сетке без смещения: положив друг на друга, получаем готовый кадр.
- То, что закрыто ближним слоем, **дорисовано полностью** на своём слое (камера сдвигает слои друг относительно друга).
- Центр нижней трети оставляем спокойным: там стоят герои.
- Горизонт и линии перспективы на всех слоях на одной высоте.

### Предметы-«хотспоты» (кликабельные)

`obj_<имя>.webp`: холст как у слоёв (3000×1688), на прозрачном фоне **только предмет** на своём месте.
В слоях фона место под предметом дорисовано (что за ним).

### Крупные планы для «нырка»

`dive_<имя>.webp`: 3000×1688, предмет во весь кадр (циферблат, экран телефона и т. п.), экраны и циферблаты **пустые**, без цифр.

### Герои

`public/art/v3/<id>/pose.webp`: 1024×2048, 3/4 вправо, нейтральная поза, руки чуть отведены, ноги чуть расставлены, фон плоский зелёный `#00FF00` (ключ).
`<id>`: `lyokha`, `gosha`, `dima`, `sanya`.

### Врезки с лицом

`inset_<id>_<mood>.webp`: 1280×800, крупно лицо от бровей до подбородка с лёгким поворотом, фон зелёный `#00FF00`. Рамку рисует движок.

## 3. Герои

| Герой | Силуэт | Розовый предмет |
|---|---|---|
| Лёха | сутулый, оверсайз-худи, короткие всклокоченные волосы чёрной заливкой, тапки | полоса на худи |
| Гоша | прямая спина, шипастые волосы, короткая куртка | куртка |
| Дима | собранный, очки, рубашка, сумка через плечо | лямка сумки |
| Саня | расслабленный, мешковатый свитер, руки в карманах, сандалии с носками | свитер |

Лицо: минимум линий, выражение читается по бровям и рту, без штриховки на лице.

Выражения-врезки: Лёха `sleepy`, `dreamy`, `panic`, `grin`; Гоша `grin`, `smirk`; Дима `stern`; Саня `chill`.

## 4. Кадры

Принцип: общий план, детали, объект для «нырка». Масштаб как драматургия: герой то крошечный, то во весь кадр.

### 0. Обложка (`cover`)
- `far`: небо с огромным **розовым кругом-солнцем**, низко над горизонтом.
- `back`: чёрные силуэты панельных домов.
- `mid`: крыши, трубы, антенны.
- `near`: край крыши с парапетом.
- Нет объектов и врезок. Центр свободен под Лёху и титул.

### 1. Подъём (`alarm`)
- Спальня, вид чуть сверху. Кровать, окно с рассветом (розовая полоска), тумбочка.
- `far`: стена + окно. `back`: полки. `mid`: кровать, тумбочка. `near`: спинка стула и угол пледа.
- `obj_alarm`: будильник на тумбочке. `dive_alarm`: будильник крупно, вокруг розовые круги звона.
- Врезка: Лёха `sleepy`.

### 2. Баланс (`idea`)
- Кухня. Стол, чайник, окно во двор.
- `obj_phone`: телефон на столе. `dive_phone`: экран телефона целиком розовый (пустой).
- Лампочка-идея: розовый «взрыв» лучей, отдельный слой `obj_idea` (появляется по сюжету).
- Врезка: Лёха `panic`.

### 3. Друзья (`friends`)
- Двор: лавка, голое дерево, бельевые верёвки, арка.
- `back`: дома. `mid`: лавка, дерево. `near`: ветки сверху и угол машины. `fore`: ветка по краю.
- Врезки: Гоша `grin`, Дима `stern`, Саня `chill`.

### 4. Стратегия (`strategy`)
- Балкон кафе: столик, перила, крыши вдали.
- `obj_napkin`: салфетка на столе. `dive_napkin`: салфетка во весь кадр, **пустая** (схему рисует движок).
- Врезки: Лёха `dreamy`, Дима `stern`.

### 5. Биржа (`crypto`), в негативе
- Тёмная комната, свет только от монитора. Белое на чёрном, розовые экраны.
- `obj_monitor`: монитор на столе. `dive_monitor`: экран монитора, **пустой** (график рисует движок).
- `mid`: стол, кресло, банки энергетика. `near`: край кровати/плед.
- Врезка: Лёха `sleepy`.

### 6. Новый день (`finale`)
- **Та же комната и тот же ракурс, что в кадре 1**, но восход крупным розовым кругом вместо рассвета.
- Те же слои и `obj_alarm`, добавлена пустая банка энергетика.
- Врезки: Лёха `grin`, Гоша `smirk`.

## 5. Как генерировать в ChatGPT

Всё по одному герою или кадру в одном чате, референс прикладывать каждый раз. Результаты складывай как в разделе 2 (`public/art/v3/...`).
Если вариант не подошёл по стилю, переделывай целиком, а не правь точечно.

### 5.1 Общий блок стиля (вставлять в каждый промпт)

```
STYLE: original black-and-white linocut / woodcut ink illustration with ONE flat spot color.
Strict three-ink palette: ink black #0C0C0C, paper white #F4F3EE, spot pink #FF4FB8. No grays, no gradients, no blur, no airbrush.
Tones are made only with solid black fills and parallel hatching lines (two densities). Bold, slightly irregular brush-like outlines.
Few large readable shapes, minimal small detail. The pink is used only as flat solid shapes (light source, screen, one object).
No text, no letters, no numbers, no signature, no watermark.
```

### 5.2 Герой (референс-лист)

```
Character design sheet of an original character, full body 3/4 view facing right, neutral standing pose, arms slightly away from the body,
legs slightly apart, on a flat solid bright green #00FF00 background. Canvas tall (1:2).
[ОПИСАНИЕ ГЕРОЯ ИЗ РАЗДЕЛА 3: силуэт + розовый предмет]
Face: minimal lines, readable expression, no hatching on the face.
[STYLE BLOCK]
```

Лёха:
```
Lyokha, a young man in his mid-20s, slouching, tired but kind. Oversized hoodie with one wide PINK stripe across the chest, loose sweatpants, slippers.
Short messy hair as a solid black shape.
```
Гоша:
```
Gosha, a young man in his mid-20s, upright and confident, big grin energy. Spiky hair, short jacket filled entirely with the PINK spot color, jeans, sneakers.
```
Дима:
```
Dima, a young man in his late 20s, neat and strict, glasses, buttoned shirt, trousers, leather bag with a PINK strap across the chest.
```
Саня:
```
Sanya, a young man in his mid-20s, relaxed, hands in pockets, loose knit sweater filled entirely with the PINK spot color, sandals with socks.
```

### 5.3 Поза и врезки

Поза (прикладываешь референс-лист):
```
Use the attached image as the exact character reference. Draw the same character full body, 3/4 view facing right, neutral standing pose,
arms slightly away from the torso, legs slightly apart, every limb fully visible. Canvas 1024x2048, centered, feet near the bottom,
flat solid green #00FF00 background. Same style rules.
[STYLE BLOCK]
```

Врезка (прикладываешь референс):
```
Close-up of the same character's face, from eyebrows to chin, slightly turned, expression: [sleepy | dreamy | panic | grin | smirk | stern | chill].
Canvas 1280x800, flat solid green #00FF00 background, no hatching on the face, bold brow and mouth lines.
[STYLE BLOCK]
```

### 5.4 Фон кадра (по слоям)

Порядок работы:
1. Сначала весь кадр целиком (`[SCENE]` из раздела 4):
```
Wide establishing illustration, 16:9, no characters. [SCENE]. Composition lives in the central 80% of the canvas; the outer 10% on each side
continues the scene naturally (bleed). Keep the lower center calm and low-detail.
[STYLE BLOCK]
```
2. Потом, прикладывая результат, вырезаем слои по очереди (каждый на прозрачном/зелёном фоне, без сдвигов):
```
Same image, same framing. Keep ONLY [the sky and back wall / distant silhouettes / mid-ground objects / nearest foreground objects].
Erase everything else with solid flat green #00FF00. Do not move or resize anything. Paint in whatever was hidden behind removed objects
so the kept layer is complete.
```
3. Предмет-«хотспот» (прикладываешь полный кадр):
```
Same image, same framing. Keep ONLY the [alarm clock]. Erase everything else with solid flat green #00FF00. Do not move or resize it.
```
и отдельно «чистый фон без предмета»:
```
Same image, same framing. Remove the [alarm clock] and paint in what would be behind it. Change nothing else.
```
4. «Нырок» (прикладываешь предмет):
```
Draw this same object as a giant full-frame close-up, 16:9, the face/screen/surface left EMPTY (no digits, no text).
[STYLE BLOCK]
```

### 5.5 Сцены (`[SCENE]`)

1. `A rooftop at dusk, black silhouettes of panel apartment blocks, a huge flat pink sun disc low on the horizon, antennas and chimneys`
2. `A cramped bedroom viewed from slightly above, unmade bed, nightstand with an alarm clock, a window with a thin pink dawn sliver`
3. `A small kitchen, table with a phone and a cold cup, kettle on the stove, a window to a courtyard`
4. `A shabby courtyard of an apartment building at noon, a bench, a bare tree, laundry lines, an archway`
5. `A small cafe balcony in the afternoon, a table with two cups and a paper napkin, railing, rooftops in the distance`
6. `A dark room at night lit only by a monitor, desk, chair, energy drink cans, rumpled blanket. NEGATIVE look: black background, white hatching, pink screens`
7. `The same bedroom and the same camera angle as scene 2, sunrise as a huge flat pink disc in the window, an extra empty energy drink can on the nightstand`

## 6. Приёмка (что проверяю я)

- Скрипт приводит все картинки к трём краскам (порог + растр), я смотрю результат.
- Слои совмещаются, швов нет, запас есть.
- Нет текста, нет серых.
- Розовый не больше 3 пятен на сцену.
- Кадры 1 и 6 совпадают по ракурсу и расстановке.

## 7. Объём

Файлов примерно: 4 героя × 1 поза + 9 врезок + 7 кадров × 4–5 слоёв + 7 предметов + 4 «нырка» ≈ 65.
Закладывай 2–3 итерации на кадр: штриховка в ChatGPT выходит нестабильно.
