/**
 * Общий «печатный» код для слоёв и героев: рисо-мисрегистрация, прижим к трём краскам, чернильный разлив.
 * Все эффекты включаются uniform'ами (по умолчанию выключены), поэтому лист-спрайты и старый стиль не затронуты.
 */
const PRINT = /* glsl */ `
const vec3 P_INK = vec3(0.0012);
const vec3 P_PAPER = vec3(0.908, 0.899, 0.858);
const vec3 P_PINK = vec3(1.0, 0.076, 0.487);

float pLuma(vec3 c) {
  return dot(c, vec3(0.2126, 0.7152, 0.0722));
}

float pPink(vec3 c) {
  return smoothstep(0.3, 0.55, c.r - c.g);
}

float pHash(vec2 p) {
  return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453);
}

float pNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(pHash(i), pHash(i + vec2(1.0, 0.0)), u.x), mix(pHash(i + vec2(0.0, 1.0)), pHash(i + vec2(1.0, 1.0)), u.x), u.y);
}

/** Мягко прижимает цвет к ближайшей из трёх красок: убирает серые ореолы фильтрации, не ломая сглаживание линий. */
vec3 pSnap(vec3 c, float amount) {
  vec3 bw = mix(P_INK, P_PAPER, smoothstep(0.25, 0.6, pLuma(c)));
  return mix(c, mix(bw, P_PINK, pPink(c)), amount);
}

/**
 * Рисо: розовая форма печатается чуть мимо чёрной. c — исходный пиксель, shifted — тот же рисунок со сдвигом розовой формы,
 * grain — координаты ячеек зерна. Чёрные линии остаются на месте, розовый съезжает и местами не докрашивает бумагу.
 */
vec4 pRiso(vec4 c, vec4 shifted, vec2 grain) {
  float own = pPink(c.rgb) * c.a;
  vec3 col = mix(P_PAPER, mix(c.rgb, P_PAPER, own), step(0.01, c.a));
  float pm = pPink(shifted.rgb) * shifted.a;
  pm *= 1.0 - step(0.985, pHash(floor(grain)));
  float paperness = smoothstep(0.3, 0.7, pLuma(col));
  col = mix(col, P_PINK, pm * mix(1.0, paperness, c.a));
  return vec4(col, max(c.a, pm));
}

/** Порог чернильного разлива: меньше нуля — пиксель ещё залит чернилами (discard), меньше 0.06 — розовая кромка. */
float pRevealT(float shown) {
  vec2 p = gl_FragCoord.xy * 0.006;
  float n = 0.65 * pNoise(p + 3.0) + 0.35 * pNoise(p * 4.0 + 11.0);
  return shown * 1.3 - 0.15 - n;
}
`

/** Деформация «куклы» из одной картинки: ходьба, дыхание, покачивание, поворот головы. */
export const actorVertex = /* glsl */ `
uniform vec2 uSize;
uniform float uTime;
uniform float uWalk;
uniform float uPhase;
uniform float uHip;
uniform vec2 uNeck;
uniform float uLook;
varying vec2 vUv;

void main() {
  vUv = uv;
  vec3 p = position;
  float v = uv.y;
  float side = clamp((uv.x - 0.5) * 10.0, -1.0, 1.0);
  float legs = 1.0 - smoothstep(0.0, uHip, v);
  float upper = smoothstep(uHip, 1.0, v);
  float s = sin(uPhase);

  p.x += legs * side * s * uWalk * 0.06 * uSize.y;
  p.y += legs * max(0.0, side * cos(uPhase)) * uWalk * 0.025 * uSize.y;
  p.y += abs(s) * uWalk * 0.012 * uSize.y;
  p.x += upper * (sin(uPhase * 0.5) * uWalk * 0.02 + sin(uTime * 0.8) * 0.004) * uSize.y;

  p.y += v * sin(uTime * 1.7) * 0.004 * uSize.y;

  float head = smoothstep(uNeck.y - 0.02, uNeck.y + 0.05, v);
  vec2 pivot = (uNeck - 0.5) * uSize;
  float a = -uLook * 0.1 * head;
  vec2 d = p.xy - pivot;
  p.xy = pivot + vec2(cos(a) * d.x - sin(a) * d.y, sin(a) * d.x + cos(a) * d.y);

  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}
`

/** Подмена лица в прямоугольнике + вырезание ключевого зелёного (#00FF00). */
export const actorFragment = /* glsl */ `
${PRINT}
uniform sampler2D uBase;
uniform sampler2D uFace;
uniform vec4 uFaceBox;
uniform sampler2D uPoseB;
uniform float uPoseMix;
uniform sampler2D uPoseGesture;
uniform float uGestureMix;
uniform sampler2D uFaceAnim;
uniform float uHasFaceAnim;
uniform vec4 uFaceAnimBox;
uniform vec2 uFaceAnimGrid;
uniform vec2 uFaceAnimCellSize;
uniform float uEyeCell;
uniform float uMouthCell;
uniform float uFade;
uniform float uStyle;
uniform float uRiso;
uniform float uHide;
varying vec2 vUv;

vec4 keyedPose(vec4 c) {
  float g = c.g - max(c.r, c.b);
  float spill = smoothstep(0.03, 0.12, g) * (1.0 - smoothstep(0.1, 0.25, max(c.r, c.b)));
  c.g = mix(c.g, max(c.r, c.b), spill);
  c.a *= 1.0 - smoothstep(0.3, 0.6, g);
  return c;
}

vec4 over(vec4 top, vec4 under) {
  float alpha = top.a + under.a * (1.0 - top.a);
  return vec4((top.rgb * top.a + under.rgb * under.a * (1.0 - top.a)) / max(alpha, 0.00001), alpha);
}

vec4 faceCell(float cell, vec2 local) {
  vec2 halfTexel = 0.5 / uFaceAnimCellSize;
  vec2 tile = vec2(mod(cell, uFaceAnimGrid.x), uFaceAnimGrid.y - 1.0 - floor(cell / uFaceAnimGrid.x));
  return texture2D(uFaceAnim, (tile + clamp(local, halfTexel, 1.0 - halfTexel)) / uFaceAnimGrid);
}

/** Весь рисунок героя в точке uv: поза, лицо, смена позы и жест. Вызывается дважды: для чёрной и для сдвинутой розовой формы. */
vec4 compose(vec2 uv) {
  vec4 base = texture2D(uBase, uv);
  vec4 face = texture2D(uFace, uv);
  vec2 e = vec2(0.02);
  float m = smoothstep(uFaceBox.x, uFaceBox.x + e.x, uv.x) * (1.0 - smoothstep(uFaceBox.z - e.x, uFaceBox.z, uv.x))
          * smoothstep(uFaceBox.y, uFaceBox.y + e.y, uv.y) * (1.0 - smoothstep(uFaceBox.w - e.y, uFaceBox.w, uv.y));
  vec4 c = keyedPose(mix(base, face, m));
  // Hard cut at the midpoint: a cross-fade of two different silhouettes smears into a ghost double.
  if (uPoseMix >= 0.5) c = keyedPose(texture2D(uPoseB, uv));
  if (uGestureMix >= 0.5) c = keyedPose(texture2D(uPoseGesture, uv));
  if (uHasFaceAnim > 0.5) {
    // Source UV follows the same vertex deformation as the original head.
    vec2 local = (uv - uFaceAnimBox.xy) / uFaceAnimBox.zw;
    if (all(greaterThanEqual(local, vec2(0.0))) && all(lessThanEqual(local, vec2(1.0)))) {
      if (uEyeCell >= 0.0) c = over(faceCell(uEyeCell, local), c);
      if (uMouthCell >= 0.0) c = over(faceCell(uMouthCell, local), c);
    }
  }
  return c;
}

const vec2 POSE_TEXEL = vec2(1.0 / 1024.0, 1.0 / 2048.0);

void main() {
  vec2 uv = vUv;
  if (uStyle > 0.5 && uRiso > 0.5) {
    // Неровный край оттиска: статичное микросмещение выборки.
    vec2 q = vUv / POSE_TEXEL / 9.0;
    uv += (vec2(pNoise(q), pNoise(q + 17.0)) - 0.5) * POSE_TEXEL * 2.5;
  }
  vec4 c = compose(uv);
  if (uStyle > 0.5) {
    if (uRiso > 0.5) c = pRiso(c, compose(uv - POSE_TEXEL * vec2(5.0, -3.5)), vUv / POSE_TEXEL / 2.0);
    c.rgb = pSnap(c.rgb, 0.6);
  }
  float t = pRevealT(1.0 - uHide);
  if (t < 0.0) discard;
  if (t < 0.06) c.rgb = P_PINK;
  if (c.a < 0.02) discard;
  gl_FragColor = vec4(c.rgb, c.a * uFade);
  #include <colorspace_fragment>
}
`

/** Тень героя на полу: силуэт позы, сплющенный и сдвинутый вправо (свет слева сверху), закрашенный штриховкой. */
export const shadowVertex = /* glsl */ `
uniform vec2 uSize;
varying vec2 vUv;

void main() {
  vUv = uv;
  vec3 p = position;
  p.y = -uSize.y * 0.5 + uv.y * uSize.y * 0.12;
  p.x += uv.y * uSize.y * 0.22;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}
`

export const shadowFragment = /* glsl */ `
${PRINT}
uniform sampler2D uBase;
uniform vec2 uSize;
uniform float uFlip;
uniform float uHide;
varying vec2 vUv;

void main() {
  vec2 uv = vec2(uFlip < 0.0 ? 1.0 - vUv.x : vUv.x, vUv.y);
  vec4 c = texture2D(uBase, uv);
  float g = c.g - max(c.r, c.b);
  float alpha = c.a * (1.0 - smoothstep(0.3, 0.6, g));
  float stripe = step(fract((uv.x * uSize.x * 0.6 + uv.y * uSize.y * 0.25) * 11.0), 0.45);
  float a = step(0.5, alpha) * stripe;
  if (a < 0.5 || pRevealT(1.0 - uHide) < 0.0) discard;
  gl_FragColor = vec4(P_INK, 1.0);
  #include <colorspace_fragment>
}
`

export const overlayVertex = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`

/** Бумажное зерно (тёмные и светлые крапинки, 12 к/с) и виньетка поверх сцены (премультиплицированный альфа). */
export const overlayFragment = /* glsl */ `
uniform float uTime;
uniform float uSpeed;
uniform float uAspect;
uniform float uVig;
uniform float uFlash;
varying vec2 vUv;

float hash(vec2 p) {
  return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453);
}

void main() {
  float vig = smoothstep(0.45, 1.05, length(vUv - 0.5) * 1.4) * uVig;
  float g = hash(gl_FragCoord.xy + floor(uTime * 12.0));
  float dark = smoothstep(0.62, 1.0, g) * 0.14;
  float light = smoothstep(0.62, 1.0, 1.0 - g) * 0.16;
  float grain = dark + light;
  vec3 gc = vec3(light);
  float a = vig + grain * (1.0 - vig);
  vec3 rgb = gc * (1.0 - vig);
  if (uSpeed > 0.001) {
    // скоростные линии (фокус-линии манги): чёрные лучи от центра к краям, дёргаются 12 раз в секунду
    vec2 p = (vUv - 0.5) * vec2(uAspect, 1.0);
    float ang = atan(p.y, p.x);
    float ray = hash(vec2(floor(ang * 70.0), floor(uTime * 12.0)));
    float len = smoothstep(0.3, 0.55, length(p) * (0.7 + 0.6 * hash(vec2(floor(ang * 70.0), 3.0))));
    float la = step(0.7, ray) * len * smoothstep(0.0, 0.5, uSpeed);
    rgb *= 1.0 - la;
    a = a + la * (1.0 - a);
  }
  // вспышка на ударе: белый кадр, быстро гаснет
  rgb = rgb * (1.0 - uFlash) + vec3(uFlash);
  a = a + uFlash * (1.0 - a);
  gl_FragColor = vec4(rgb, a);
}
`

/**
 * Слой фона в стиле «чернила + розовый»: тона из самой картинки приводятся к чёрному, штриховке двух плотностей и бумаге,
 * тёплое насыщенное становится розовым. Нижняя и верхняя границы кадра рваные (шов между кадрами).
 */
export const layerVertex = /* glsl */ `
uniform vec2 uGrid;
uniform float uCell;
uniform vec2 uSlide;
uniform float uSkew;
varying vec2 vUv;
varying vec3 vWorld;
void main() {
  // спрайт-лист: ячейка uCell, строки считаются сверху; у обычного слоя сетка 1×1
  vUv = (vec2(mod(uCell, uGrid.x) + uv.x, uGrid.y - 1.0 - floor(uCell / uGrid.x) + uv.y)) / uGrid;
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorld = w.xyz;
  // вход обложки: слой заезжает со своей стороны (сдвиг в мировых единицах) уже после расчёта vWorld, поэтому обрезка по кадру не страдает
  w.xy += uSlide;
  // слой на ходу скошен по ходу движения, как рисованный кадр с динамикой
  w.x += w.y * uSkew;
  gl_Position = projectionMatrix * viewMatrix * w;
}
`

export const layerFragment = /* glsl */ `
${PRINT}
uniform sampler2D uMap;
uniform vec2 uTexel;
uniform vec3 uQ;
uniform float uInk;
uniform float uAspect;
uniform float uK;
uniform vec2 uBand;
uniform float uTear;
uniform float uTearInk;
uniform float uSeam;
uniform float uTime;
uniform float uBoil;
uniform vec4 uFxBox;
uniform vec4 uFx;
uniform float uAppearAt;
uniform float uRiso;
uniform float uBleed;
uniform float uHalftone;
uniform float uSnap;
uniform float uHide;
uniform vec4 uCut;
varying vec2 vUv;
varying vec3 vWorld;

const vec3 INK = vec3(0.0012);
const vec3 PAPER = vec3(0.908, 0.899, 0.858);
const vec3 PINK = vec3(1.0, 0.076, 0.487);

float luma(vec3 c) {
  return dot(pow(c, vec3(1.0 / 2.2)), vec3(0.2126, 0.7152, 0.0722));
}

vec3 rgb2hsv(vec3 c) {
  vec4 K = vec4(0.0, -1.0 / 3.0, 2.0 / 3.0, -1.0);
  vec4 p = mix(vec4(c.bg, K.wz), vec4(c.gb, K.xy), step(c.b, c.g));
  vec4 q = mix(vec4(p.xyw, c.r), vec4(c.r, p.yzx), step(p.x, c.r));
  float d = q.x - min(q.w, q.y);
  return vec3(abs(q.z + (q.w - q.y) / (6.0 * d + 1e-10)), d / (q.x + 1e-10), q.x);
}

float hatch(float coord, float freq, float width) {
  float f = fract(coord * freq);
  float aa = fwidth(coord * freq) * 1.2;
  return 1.0 - smoothstep(width - aa, width + aa, f);
}

float tear(float x, float seed) {
  return (sin(x * 1.7 + seed) + 0.6 * sin(x * 4.3 + seed * 2.1) + 0.3 * sin(x * 11.0 + seed * 3.7)) * uTear;
}

float hash11(float n) {
  return fract(sin(n * 127.1) * 43758.5453);
}

float hash21(vec2 p) {
  return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453);
}

/** Гладкий value-noise: без скачков на границах ячеек, иначе кипение даёт видимую сетку. */
float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x), mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x), u.y);
}

/** Шейдерные эффекты слоя (см. src/engine/motion.ts): uFx = (режим, амплитуда, частота, период), uFxBox — рамка в uv (y вверх). */
vec2 fxUv(vec2 uv) {
  float m = uFx.x;
  if (m < 0.5) return uv;
  vec2 c = (uFxBox.xy + uFxBox.zw) * 0.5;
  vec2 hs = (uFxBox.zw - uFxBox.xy) * 0.5;
  vec2 p = (uv - c) / hs;
  float mask = 1.0 - smoothstep(0.85, 1.25, max(abs(p.x), abs(p.y)));
  if (mask <= 0.0) return uv;
  float t = uTime;
  vec2 d = vec2(0.0);
  if (m < 1.5) {
    // дрожь всплесками: треть периода звенит, остальное время тихо
    float env = step(fract(t / uFx.w), 0.33);
    d = vec2(sin(t * uFx.z), cos(t * uFx.z * 1.3)) * uFx.y * env;
  } else if (m < 2.5) {
    // качание, закреплено сверху: чем ниже, тем сильнее
    float k = clamp((uFxBox.w - uv.y) / (uFxBox.w - uFxBox.y), 0.0, 1.0);
    d = vec2(sin(t * uFx.z + k * 2.0) * uFx.y * k, 0.0);
  } else if (m < 3.5) {
    // пульс: масштаб вокруг центра рамки
    d = (uv - c) * (1.0 / (1.0 + uFx.y * sin(t * uFx.z)) - 1.0);
  } else if (m < 4.5) {
    // глитч: отдельные строки рамки на короткое время съезжают вбок
    float row = floor((uv.y - uFxBox.y) / (uFxBox.w - uFxBox.y) * uFx.z);
    float n = hash11(row + floor(t * 8.0) * 7.0);
    d = vec2(step(0.88, n) * (n - 0.88) * 8.0 * uFx.y, 0.0);
  } else {
    // «выскакивание»: рост с перелётом от центра рамки за полсекунды после включения
    float a = clamp((t - uAppearAt) / 0.5, 0.0, 1.0);
    float s = 1.0 + 2.70158 * pow(a - 1.0, 3.0) + 1.70158 * pow(a - 1.0, 2.0);
    d = (uv - c) * (1.0 / max(s, 0.05) - 1.0);
  }
  return uv + d * mask;
}

void main() {
  float nx = vWorld.x / uK;
  float lo = uBand.x + tear(nx, 1.0);
  float hi = uBand.y - tear(nx, 5.0);
  if (vWorld.y < lo || vWorld.y > hi) discard;
  // вырез (x0, y0, x1, y1 в uv, y вверх): под ним лежит анимированный спрайт; пустой вырез ничего не режет
  if (uCut.z > uCut.x && vUv.x > uCut.x && vUv.x < uCut.z && vUv.y > uCut.y && vUv.y < uCut.w) discard;

  // кипение контура: микро-смещение по ячейкам, меняется 8 раз в секунду
  float bt = floor(uTime * 8.0) * 3.7;
  vec2 boil = (vec2(vnoise(vUv * 24.0 + bt), vnoise(vUv * 24.0 + 31.0 - bt)) - 0.5) * uBoil;
  // Неровный край оттиска: статичное микросмещение выборки (только v3-слои, где uBleed > 0).
  vec2 bleedQ = vec2(vUv.x * uAspect, vUv.y) * 220.0;
  vec2 bleed = (vec2(pNoise(bleedQ), pNoise(bleedQ + 17.0)) - 0.5) * uTexel * 2.5 * uBleed;
  vec2 srcUv = fxUv(vUv) + boil + bleed;
  vec4 src = texture2D(uMap, srcUv);
  if (uRiso > 0.5) {
    // Розовая форма съезжает на пару пикселей: рисо-печать.
    src = pRiso(src, texture2D(uMap, srcUv - uTexel * vec2(3.0, -2.0)), vUv / uTexel / 2.0);
  }
  if (src.a < 0.01) discard;
  float reveal = pRevealT(1.0 - uHide);
  if (reveal < 0.0) discard;

  // v3: арт уже в стиле, стилизация не нужна — обходим тяжёлые выборки (контур, штриховка)
  if (uInk < 0.5) {
    vec3 plain = src.rgb;
    if (uSnap > 0.0) plain = pSnap(plain, uSnap);
    if (uHalftone > 0.0) {
      // Растр воздушной перспективы: бумага зарастает точками к низу кадра (дальше от зрителя — гуще).
      float gy = clamp((vWorld.y - lo) / max(hi - lo, 0.001), 0.0, 1.0);
      float radius = uHalftone * 0.42 * smoothstep(0.15, 1.0, 1.0 - gy);
      vec2 g = vec2(vUv.x * uAspect, vUv.y) * 110.0;
      g = vec2(g.x + g.y, g.x - g.y) * 0.7071;
      float cellD = length(fract(g) - 0.5);
      float aa = fwidth(cellD) * 1.2;
      // при нулевом радиусе сглаживание края оставляло бы серую точку в центре каждой ячейки: гасим малые радиусы
      float dotM = (1.0 - smoothstep(radius - aa, radius + aa, cellD)) * smoothstep(0.03, 0.09, radius);
      float paperM = smoothstep(0.6, 0.85, pLuma(plain)) * (1.0 - pPink(plain));
      plain = mix(plain, P_INK, dotM * paperM);
    }
    if (reveal < 0.06) plain = P_PINK;
    float sw = uSeam * uK;
    if (uTearInk > 0.5 && (vWorld.y < lo + sw || vWorld.y > hi - sw)) plain = INK;
    gl_FragColor = vec4(plain, src.a);
    #include <colorspace_fragment>
    return;
  }

  float t = luma(src.rgb);
  float d1 = (vUv.x * uAspect + vUv.y) * 0.7071;
  float d2 = (vUv.x * uAspect - vUv.y) * 0.7071;
  float ink = step(t, uQ.x);
  ink = max(ink, step(uQ.x, t) * step(t, uQ.y) * hatch(d1, 120.0, 0.36));
  ink = max(ink, step(uQ.y, t) * step(t, uQ.z) * hatch(d2, 75.0, 0.22));

  vec2 o = uTexel * 1.5;
  float edge = abs(luma(texture2D(uMap, vUv + vec2(o.x, 0.0)).rgb) - luma(texture2D(uMap, vUv - vec2(o.x, 0.0)).rgb))
             + abs(luma(texture2D(uMap, vUv + vec2(0.0, o.y)).rgb) - luma(texture2D(uMap, vUv - vec2(0.0, o.y)).rgb))
             + abs(texture2D(uMap, vUv + vec2(o.x, 0.0)).a - texture2D(uMap, vUv - vec2(o.x, 0.0)).a)
             + abs(texture2D(uMap, vUv + vec2(0.0, o.y)).a - texture2D(uMap, vUv - vec2(0.0, o.y)).a);
  float contour = smoothstep(0.12, 0.2, edge);
  ink = max(ink, contour);

  vec3 hsv = rgb2hsv(pow(src.rgb, vec3(1.0 / 2.2)));
  float warm = clamp(step(hsv.x, 0.08) + step(0.86, hsv.x), 0.0, 1.0);
  float pinkMask = step(0.35, hsv.y) * step(0.52, hsv.z) * warm * (1.0 - contour);

  vec3 styled = mix(PAPER, INK, ink);
  styled = mix(styled, PINK, pinkMask);
  vec3 col = mix(src.rgb, styled, uInk);

  float w = uSeam * uK;
  if (uTearInk > 0.5 && (vWorld.y < lo + w || vWorld.y > hi - w)) col = INK;

  gl_FragColor = vec4(col, src.a);
  #include <colorspace_fragment>
}
`
