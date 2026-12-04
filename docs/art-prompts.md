# Промпты для ChatGPT (генерация артов)

Сопровождает `docs/art-spec.md`. Промпты на английском: картинки так выходят стабильнее. Всё в `[скобках]` подставляешь сам.

## Как это устроено

Ничего резать не нужно. На каждого героя нужно: референс-лист, одна поза и 1–4 вариации лица (правка той же картинки).
Фон просим плоский зелёный `#00FF00`, движок вырезает его сам.

Советы:
- Всё по одному герою делай **в одном чате** и прикладывай референс каждый раз: так лицо не «плывёт».
- Вариации просим «поменяй только лицо, остальное не трогай, тот же холст и кадр». Если вариация сдвинула голову или позу, сделай заново.
- Не называй в промптах конкретное аниме и его персонажей: просим «свой оригинальный персонаж» и задаём палитру цифрами.
- Прозрачный фон в интерфейсе ChatGPT выходит нестабильно, зелёный надёжнее.

## Общий блок стиля (вставляй в каждый промпт)

```
STYLE: original anime character illustration, clean confident lineart, flat cel shading with one soft shadow tone,
slightly desaturated warm colors, modern Japanese TV-anime look, expressive but simple face, no text, no watermark.
PALETTE: cream #EFEEE2, ink black #252525, yellow #FFB400, mint #9CCFA8, teal #3E8F7E, sky blue #5BA7DC, rust brown #A9622F.
BACKGROUND: solid flat bright green #00FF00, no shadows on the background, no gradient.
```

## 1. Референс-листы

Один чат на персонажа. Результат сохраняем как `ref.png`.

### Лёха (герой)

```
Create a character reference sheet of an original anime character: a young man in his mid-20s named Lyokha.
Messy mint-green hair #9CCFA8, dark circles under his eyes, sleepy half-lidded look, but a warm kind face.
Rumpled oversized hoodie in cream #EFEEE2 with a rust #A9622F stripe, dark sweatpants, slippers.
Slouching, relaxed posture, looks like he has not slept for three days but is not a bad person.
Sheet layout: full body 3/4 view facing right in the center, plus three head close-ups: neutral, sleepy, dreamy looking up.
[STYLE BLOCK]
```

### Гоша

```
Reference sheet of an original anime character: Gosha, a young man in his mid-20s, energetic, confident grin,
sarcastic sparkle in the eyes. Spiky yellow hair #FFB400, short jacket in sky blue #5BA7DC, jeans, sneakers.
Full body 3/4 view facing right in the center, plus three head close-ups: grin, smirk, deadpan.
[STYLE BLOCK]
```

### Дима

```
Reference sheet of an original anime character: Dima, a young man in his late 20s, strict and tidy, looks like a person
with a mortgage and a plan. Neat teal hair #3E8F7E, button-up shirt in cream #EFEEE2, dark trousers, glasses,
a leather work bag. Full body 3/4 view facing right in the center, plus three head close-ups: stern, worried, small smile.
[STYLE BLOCK]
```

### Саня

```
Reference sheet of an original anime character: Sanya, a young man in his mid-20s, laid-back, "just dropped by to chat".
Messy rust-brown hair #A9622F, loose knit sweater in mint #9CCFA8, relaxed posture with hands in pockets, sandals with socks.
Full body 3/4 view facing right in the center, plus three head close-ups: chill, laughing, curious.
[STYLE BLOCK]
```

## 2. Базовая поза (`pose.webp`)

Прикладываешь `ref.png`.

```
Use the attached image as the exact character reference. Draw this same character, full body, 3/4 view facing right,
standing in a neutral relaxed pose, arms slightly away from the torso and legs slightly apart so that every limb is fully
visible and does not overlap the body. Perfectly the same face, hair, clothes and colors as the reference.
Canvas 1024x2048, character centered, feet near the bottom.
[STYLE BLOCK]
```

## 3. Вариации лица (`face_<mood>.webp`)

Прикладываешь позу из п. 2. Для каждого пункта: **«Change only X, keep everything else identical, same framing»**.

Глаза:

```
Same image, same framing. Change only the eyes: [open, wide awake | half-closed sleepy | fully closed | looking up and to the side, dreamy].
Do not change anything else.
```

Брови: `neutral | angry, lowered inner corners | raised, surprised`.

Рот: `closed | gentle smile | open, speaking | frown`.

Сохраняешь целую картинку как `face_<mood>.webp` (какие нужны — в `art-spec.md`). Движок берёт из неё только лицо.

## 4. Фоны кадров

Размер 2400×1350 (16:9). Для параллакса нужны три слоя, делаем так:

1. Генерируем полный фон.
2. Прикладываем его и просим выделить передний план отдельно.
3. `far` остаётся тем, что осталось после вырезания переднего и среднего планов (дорисовываем недостающее).

Промпт на полный фон:

```
Anime background art, 16:9, no characters. [SCENE]. Painterly flat colors with soft cel shading, slightly muted,
cozy lived-in details, strong readable depth: clear foreground, midground and distant background.
Palette leaning on cream #EFEEE2, ink #252525, yellow #FFB400, mint #9CCFA8, sky #5BA7DC, rust #A9622F. No text.
```

Подстановка `[SCENE]` по кадрам:

1. `A cramped messy bedroom at 7 am, unmade bed, alarm clock on the nightstand, cold morning light from the window`
2. `A small kitchen, morning light, a table with a phone showing a low balance, cold tea, crumpled napkins`
3. `A shabby courtyard of an apartment building at noon, a bench, a bare tree, laundry lines`
4. `A small cafe balcony in the afternoon, two cups on a table, city rooftops in the distance`
5. `A dark room at 4:47 am lit only by a monitor glow showing candlestick charts, energy drink cans, a rumpled blanket`
6. `The same bedroom as scene 1, the alarm clock, but with early sunrise light and an empty energy drink can`

Передний план (прикладывай фон):

```
Same image. Keep only the foreground objects (nearest to the camera) and erase everything else with a solid flat green #00FF00.
Do not change the position or size of the remaining objects.
```

## Что присылать мне

Кладёшь файлы в `public/art/<id>/` и `public/art/frames/<кадр>/` по `art-spec.md`. Чего нет, будет плейсхолдером.
