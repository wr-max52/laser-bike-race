// The five skies, as shaders. They are far too much work to run for every pixel of every
// frame, so each is painted once, when its circuit comes on, onto the inside of a cube
// (and its planets, moons and far landmarks onto one sheet of cards): see sky.js. Each frame
// then only looks the answer up.
//
// `P` is the palette in the circuit's `sky` row, `SUN` the way to its sun, and haze(d) the
// color the air has in direction d, which is also exactly what the track fades into.

// What far things fade into: one color at the horizon, others straight up and straight down,
// and a glow round the sun. Shared with every material's fog (sky.js), so a tower a long way
// off melts into the sky that is really behind it. All zeros but the first is plain fog.
export const HAZE_UNIFORMS = 'uniform vec3 uHazeUp, uHazeDown, uHazeSun;\nuniform vec4 uHazeDir;\n';
export const HAZE_FN = `
vec3 hazeAt(vec3 level, vec3 d) {
  float w = 1.0 - abs(d.y); w *= w;
  return level + (d.y > 0.0 ? uHazeUp : uHazeDown) * (1.0 - w * w) + uHazeSun * exp2((dot(d, uHazeDir.xyz) - 1.0) * uHazeDir.w);
}
`;

const TOOLS = `
precision highp float;
uniform vec3 P[7];
uniform vec3 SUN, uLevel;
${HAZE_UNIFORMS}${HAZE_FN}
vec3 haze(vec3 d) { return hazeAt(uLevel, d); }
float hash(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
vec3 hash3(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx); }
float noise(vec3 x) {
  vec3 i = floor(x), f = fract(x);
  f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z);
}
const mat3 TURN = mat3(0.00, 0.80, 0.60, -0.80, 0.36, -0.48, -0.60, -0.48, 0.64);
float fbm(vec3 p, int octaves) {
  float a = 0.5, s = 0.0, t = 0.0;
  for (int i = 0; i < octaves; i++) { s += a * noise(p); t += a; a *= 0.5; p = TURN * p * 2.03; }
  return s / t;
}
// Folded noise: thin bright threads.
float threads(vec3 p, int octaves) {
  float a = 0.5, s = 0.0, t = 0.0;
  for (int i = 0; i < octaves; i++) { float n = 1.0 - abs(2.0 * noise(p) - 1.0); s += a * n * n; t += a; a *= 0.5; p = TURN * p * 2.07; }
  return s / t;
}
// Distance to the nearest of a scatter of points, and to the edge between two of them.
vec2 cells(vec3 x) {
  vec3 i = floor(x), f = fract(x);
  float a = 8.0, b = 8.0;
  for (int k = -1; k <= 1; k++) for (int j = -1; j <= 1; j++) for (int h = -1; h <= 1; h++) {
    vec3 g = vec3(h, j, k), r = g + hash3(i + g) - f;
    float d = dot(r, r);
    if (d < a) { b = a; a = d; } else if (d < b) b = d;
  }
  return vec2(sqrt(a), sqrt(b) - sqrt(a));
}
float sq(float x) { return x * x; }
float glow(vec3 d, vec3 at, float k) { return exp2((dot(d, normalize(at)) - 1.0) * k); }
`;

// Each gives the color in direction d. The fourth number: above the horizon, how clear the
// view of the sun is; below it, how much that spot shimmers (see the dome in sky.js).
const SKIES = {
  // Deep space: a river of violet and blue gas with dust across it.
  orbital: `
vec4 sky(vec3 d) {
  vec3 w = vec3(fbm(d * 1.7 + 3.1, 4), fbm(d * 1.7 + 17.7, 4), fbm(d * 1.7 + 31.3, 4)) - 0.5;
  vec3 q = d * 2.0 + w * 2.6;
  float n = fbm(q, 7), m = fbm(q * 1.7 + 5.0, 6);
  float river = exp(-sq(dot(d, normalize(vec3(0.42, 0.75, -0.25))) + (w.x + w.y) * 0.35) * 9.0);
  float gas = smoothstep(0.40, 0.80, n * 0.72 + river * 0.34);
  float fil = threads(q * 1.3 + 9.0, 6);
  vec3 tone = mix(P[0], P[1], smoothstep(0.38, 0.62, m));
  tone = mix(tone, P[2], smoothstep(0.52, 0.72, fbm(d * 1.4 + 21.0, 3)));
  vec3 c = haze(d) * (0.75 + 0.5 * n);
  c += tone * gas * (0.14 + 1.05 * fil * fil);
  c += P[3] * pow(gas * fil, 3.0) * 1.3;
  float dust = smoothstep(0.50, 0.66, fbm(q * 1.5 + 40.0, 6)) * smoothstep(0.1, 0.7, river);
  c *= 1.0 - 0.8 * dust;
  // Stars too many and too far to tell apart.
  c += P[4] * river * (1.0 - dust) * pow(noise(d * 380.0), 10.0) * 0.35;
  return vec4(c, 1.0);
}`,
  // Inside a cloud that is making stars: glowing gas in layers, dark pillars in front.
  veil: `
vec4 sky(vec3 d) {
  vec3 s2 = vec3(0.8, -0.25, -0.6), s3 = vec3(0.3, 0.6, 0.8), s4 = vec3(-0.75, -0.35, 0.55);
  vec3 w = vec3(fbm(d * 1.5 + 2.0, 4), fbm(d * 1.5 + 13.0, 4), fbm(d * 1.5 + 27.0, 4)) - 0.5;
  vec3 q = d * 1.7 + w * 3.0;
  float n = fbm(q, 7);
  vec3 toward = normalize(SUN - d * dot(SUN, d) + 1e-4);
  float lit = clamp((n - fbm(q + toward * 0.16, 7)) * 5.0 + 0.45, 0.0, 1.0); // the side facing the big star
  float fil = threads(q * 1.2 + 6.0, 6);
  float near = 0.8 * glow(d, SUN, 6.0) + 0.55 * glow(d, s2, 6.0) + 0.45 * glow(d, s3, 7.0) + 0.4 * glow(d, s4, 7.0);
  float hue = fbm(d * 1.1 + w + 50.0, 4) + 0.35 * (glow(d, SUN, 2.0) - 0.45);
  vec3 tone = mix(P[0], P[1], smoothstep(0.34, 0.60, hue));
  tone = mix(tone, P[2], smoothstep(0.62, 0.42, fbm(d * 1.6 - w + 80.0, 4)) * 0.55);
  float gas = smoothstep(0.30, 0.72, n);
  vec3 c = haze(d) * (0.6 + 0.8 * n);
  c += tone * gas * (0.10 + 0.80 * lit * lit) * (0.42 + 0.75 * near);
  c += tone * fil * fil * fil * (0.30 + 0.9 * near) * 0.8;
  c += P[3] * pow(near, 2.0) * gas * (0.25 + lit) * 0.16;
  // Dark pillars, edged with light where the star catches them.
  float k = fbm(q * 1.25 + 60.0, 7), k2 = fbm(q * 1.25 + toward * 0.10 + 60.0, 7);
  float dark = smoothstep(0.53, 0.63, k);
  c = mix(c, haze(d) * 0.35, dark * 0.9);
  c += P[4] * smoothstep(0.49, 0.545, k) * (1.0 - dark) * clamp((k - k2) * 9.0, 0.0, 1.0) * (0.10 + 0.9 * near) * 0.75;
  // Around each newborn star.
  c += P[3] * (glow(d, SUN, 160.0) * 0.4 + glow(d, s2, 260.0) * 0.45) + P[1] * glow(d, s3, 300.0) * 0.7 + P[5] * glow(d, s4, 300.0) * 0.6;
  return vec4(c, 1.0 - 0.6 * dark);
}`,
  // The sun going down over a warm sea dotted with sand bars.
  coast: `
vec3 overhead(vec3 d) { return haze(d); }
vec4 clouds(vec3 d, float scale, float edge, float soft, vec3 seed, vec2 stretch) {
  vec2 p = d.xz / (d.y + 0.16) * scale * stretch, s = normalize(SUN.xz) * 0.10 * stretch;
  vec3 q = vec3(p.x, p.y, 0.0) + seed;
  q.xy += (vec2(fbm(q * 0.7, 4), fbm(q * 0.7 + 9.0, 4)) - 0.5) * 1.5;
  float n = fbm(q, 7), ahead = fbm(q + vec3(s, 0.0) * scale, 7);
  float body = smoothstep(edge, edge + soft, n);
  return vec4(body, clamp((n - ahead) * 5.0 + 0.45, 0.0, 1.0), n, 0.0);
}
vec4 sky(vec3 d) {
  float near = glow(d, SUN, 5.0);
  if (d.y > 0.0) {
    vec3 c = overhead(d);
    float clear = 1.0, low = smoothstep(0.015, 0.12, d.y);
    // Thin high streaks, then heaped cloud below them. The sun is under them, so it is
    // their bottoms and near sides that catch fire.
    vec4 hi = clouds(d, 1.1, 0.50, 0.30, vec3(3.0, 1.0, 5.0), vec2(0.5, 1.3));
    vec3 hc = mix(P[1], P[0], hi.y * 0.8 + near * 0.4);
    c = mix(c, hc, hi.x * low * 0.55);
    vec4 lo = clouds(d, 1.75, 0.53, 0.15, vec3(11.0, 6.0, 9.0), vec2(0.62, 1.0));
    float thick = smoothstep(0.53, 0.78, lo.z), fire = lo.y * (1.0 - 0.6 * thick);
    vec3 lc = mix(P[2], P[1], smoothstep(0.1, 0.6, fire));
    lc = mix(lc, P[0], smoothstep(0.5, 1.0, fire) * (0.45 + 0.55 * near));
    lc += P[3] * pow(near, 3.0) * (1.0 - thick) * 0.55;
    lc = mix(lc, c, 0.25 + 0.45 * smoothstep(0.35, 0.05, d.y));
    c = mix(c, lc, lo.x * low * 0.95);
    clear = 1.0 - 0.75 * lo.x * low;
    // Far headlands, blue with distance.
    float a = atan(d.x, -d.z);
    for (int i = 0; i < 2; i++) {
      float f = float(i), ridge = (fbm(vec3(a * (3.5 + f * 3.0), f * 7.0, 2.0), 6) - 0.47 - f * 0.02) * (0.34 - 0.13 * f) * smoothstep(0.30, 0.75, abs(a - 0.05));
      float land = smoothstep(-0.0012, 0.0012, ridge - d.y);
      c = mix(c, mix(P[2] * 0.75, overhead(vec3(d.x, 0.02, d.z)), 0.62 - 0.27 * f), land);
      clear *= 1.0 - land;
    }
    return vec4(c, clear);
  }
  // The sea, seen from a height: it mirrors the sky at a glance and shows its own color below.
  float t = max(-d.y, 0.0015), far = smoothstep(0.35, 0.02, t);
  vec2 p = d.xz / t * 2.2;
  vec3 q = vec3(p, 0.0);
  float e = 0.05 + 0.02 / t, fade = 1.0 / (1.0 + 0.010 / (t * t));
  float h = fbm(q * vec3(1.6, 2.6, 1.0), 6), hx = fbm((q + vec3(e, 0, 0)) * vec3(1.6, 2.6, 1.0), 6), hy = fbm((q + vec3(0, e, 0)) * vec3(1.6, 2.6, 1.0), 6);
  vec2 slope = vec2(h - hx, h - hy) * 1.5 * mix(0.35, 1.0, fade);
  vec3 up = normalize(vec3(slope.x, 1.0, slope.y)), r = reflect(d, up);
  r.y = abs(r.y);
  float mirror = 0.06 + 0.94 * pow(1.0 - max(dot(-d, up), 0.0), 4.0);
  // Sand bars with shallow water round them.
  float bar = fbm(q * 0.30 + vec3(4.0, 9.0, 3.0), 7) + 0.02 * (h - 0.5);
  float shallow = smoothstep(0.50, 0.60, bar) * (1.0 - far * 0.85), sand = smoothstep(0.605, 0.615, bar) * (1.0 - far);
  vec3 c = mix(mix(P[4], P[5], shallow * 0.85), overhead(r), mirror * (1.0 - 0.5 * shallow));
  float foam = smoothstep(0.590, 0.602, bar + 0.012 * noise(q * 9.0)) * (1.0 - sand) * (1.0 - far);
  c = mix(c, vec3(0.62, 0.42, 0.44), foam * 0.6);
  float dune = fbm(q * 5.0, 5);
  c = mix(c, mix(P[2], P[6], 0.25 + dune * 0.6) * 0.62, sand);
  // The sun's road across the water: narrow at the horizon, wide and broken nearer by.
  float off = length(d.xz) > 0.0 ? dot(normalize(d.xz), normalize(vec2(-SUN.z, SUN.x))) : 1.0;
  float ahead = step(0.0, dot(d.xz, SUN.xz)), width = 0.05 + 0.42 * t;
  float road = ahead * exp(-sq(off / width)) * smoothstep(0.75, 0.0, t) * (1.0 - sand);
  float chop = noise(vec3(p.x * 9.0, p.y * 9.0, 1.0)) * 0.55 + noise(vec3(p.x * 23.0, p.y * 23.0, 4.0)) * 0.45;
  float glint = smoothstep(0.62 - 0.32 * road, 0.80 - 0.2 * road, mix(0.62, chop, clamp(fade + 0.45, 0.0, 1.0)));
  c += P[3] * road * (0.16 + 1.0 * glint);
  c = mix(c, overhead(d), smoothstep(0.045, 0.0, t) * 0.75);
  return vec4(c, clamp(road * glint, 0.0, 1.0) * smoothstep(0.012, 0.05, t));
}`,
  // A city that goes on for ever: low cloud lit from below, and streets of light underneath.
  city: `
float line(float x, float w) { float a = abs(fract(x - 0.5) - 0.5), f = fwidth(x); return smoothstep(w + f, w - f * 0.5, a) * clamp(w * 1.5 / max(f, 1e-5), 0.0, 1.0); }
vec4 sky(vec3 d) {
  if (d.y > 0.0) {
    vec2 p = d.xz / (d.y + 0.20);
    vec3 q = vec3(p * 1.3, 2.0);
    q.xy += (vec2(fbm(q * 0.8, 4), fbm(q * 0.8 + 9.0, 4)) - 0.5) * 1.8;
    float n = fbm(q, 7), n2 = fbm(q + vec3(0.12, 0.10, 0.0), 6);
    float body = smoothstep(0.44, 0.72, n), lift = clamp((n - n2) * 5.0 + 0.5, 0.0, 1.0);
    float under = fbm(vec3(p * 0.6, 7.0), 3); // some districts burn brighter than others
    vec3 c = haze(d);
    float low = 1.0 - smoothstep(0.0, 0.75, d.y);
    vec3 cc = mix(P[0], P[1], smoothstep(0.42, 0.64, under) * 0.8) * (0.30 + 0.85 * lift) * (0.30 + 0.9 * low);
    cc += P[2] * glow(d, SUN, 30.0) * 0.9 * lift;
    c = mix(c, cc + haze(d) * 0.35, body * 0.85 * smoothstep(0.0, 0.10, d.y));
    c += P[2] * (glow(d, SUN, 90.0) * 0.08 + glow(d, SUN, 700.0) * 0.16);
    return vec4(c, 1.0 - body);
  }
  float t = max(-d.y, 0.002), far = smoothstep(0.55, 0.06, t);
  vec2 p = d.xz / t * 1.5;
  // No city is one perfect grid: each district has its own, and boulevards run between them.
  vec3 home = vec3(0.0); float a1 = 8.0, a2 = 8.0;
  vec2 dp = p * 0.36 + 0.6 * (vec2(noise(vec3(p * 0.7, 1.0)), noise(vec3(p * 0.7, 9.0))) - 0.5);
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec3 id = vec3(floor(dp) + vec2(i, j), 2.0); vec3 rnd = hash3(id); vec2 e = id.xy + 0.15 + 0.7 * rnd.xy - dp; float m = dot(e, e);
    if (m < a1) { a2 = a1; a1 = m; home = rnd; } else if (m < a2) a2 = m;
  }
  float edge = sqrt(a2) - sqrt(a1);
  float turn = home.z * 3.0; p = mat2(cos(turn), sin(turn), -sin(turn), cos(turn)) * (p + home.xy);
  // Avenues, streets, and blocks of roofs between them with a few lit yards and signs.
  vec2 s = p * 5.0, b = floor(s + 0.5);
  float wob = 0.6 + 0.8 * fbm(vec3(p * 0.9, 3.0), 4), hot = clamp(0.15 + 0.55 * home.x + smoothstep(0.40, 0.70, fbm(vec3(p * 0.8, 8.0), 4)) - 0.35, 0.0, 1.0);
  float ave = max(line(p.x, 0.010), line(p.y * 0.5, 0.005)), st = max(line(s.x, 0.026) * step(0.25, hash(vec3(floor(s.x + 0.5), floor(s.y * 0.25), 1.0))), line(s.y * 1.5, 0.036) * step(0.35, hash(vec3(floor(s.y * 1.5 + 0.5), floor(s.x * 0.33), 4.0))));
  ave = max(ave, smoothstep(0.022, 0.008, edge) * 1.1);
  float cars = 0.55 + 0.45 * noise(vec3(p * 55.0, 1.0));
  float quiet = 0.25 + 0.75 * hot;
  vec3 c = haze(d) * 0.15 + P[3] * (0.12 + 0.5 * hash(vec3(b, 3.0))) * (1.0 - st) + P[1] * hot * 0.035;
  c += P[1] * st * (0.04 + 0.34 * hot) * wob * cars + P[4] * ave * (0.16 + 0.55 * hot) * cars;
  vec2 g = s * 5.0, gi = floor(g); float r = hash(vec3(gi, 5.0)), fw = fwidth(g.x) + fwidth(g.y);
  float dotty = smoothstep(0.30, 0.18, length(fract(g) - 0.5)) * step(0.90 - 0.28 * hot, r) * clamp(0.8 / max(fw, 0.4), 0.0, 1.0);
  vec3 tone = r > 0.985 ? P[6] : r > 0.96 ? P[5] : P[4];
  c += tone * dotty * quiet * (0.10 + 0.6 * hash(vec3(gi, 6.0)));
  c = mix(c, haze(d) * (0.75 + 0.6 * hot), far * 0.93);
  return vec4(c, clamp(dotty + ave * cars, 0.0, 1.0) * (1.0 - far) * quiet);
}`,
  // Under an ash cloud, over a plain of cooling lava.
  forge: `
vec4 sky(vec3 d) {
  vec3 mount = normalize(vec3(SUN.x, 0.12, SUN.z));
  float near = glow(d, mount, 5.0);
  if (d.y > 0.0) {
    vec2 p = d.xz / (d.y + 0.22);
    vec3 q = vec3(p * 1.15, 4.0);
    vec2 w = vec2(fbm(q * 0.8, 4), fbm(q * 0.8 + 9.0, 4)) - 0.5;
    q.xy += w * 2.4;
    float n = fbm(q, 7), puff = 1.0 - threads(q * 1.1 + 5.0, 6);
    float bulge = n * 0.6 + puff * 0.4;                         // how far each billow hangs down
    float below = fbm(vec3(p * 0.7 + 3.0, 1.0), 3);             // where the ground beneath is burning
    float fire = (0.16 + 0.9 * smoothstep(0.45, 0.70, below)) * (1.0 - 0.7 * smoothstep(0.1, 0.8, d.y)) + 0.8 * near;
    fire *= 0.62;
    float lit = smoothstep(0.38, 0.72, bulge);
    vec3 c = mix(P[0], P[1], smoothstep(0.30, 0.62, n)) * 0.8;
    fire = max(0.0, fire - 0.10) * 1.1;
    c += P[2] * lit * fire * 0.75 + P[3] * pow(lit, 3.0) * fire * fire * 0.55;
    float gap = smoothstep(0.60, 0.44, puff) * smoothstep(0.42, 0.62, n);
    c += P[2] * gap * fire * 0.5;
    // Lightning asleep in the ash: a pale vein here and there.
    c = mix(haze(d), c, smoothstep(0.0, 0.30, d.y) * 0.92);
    // Broken hills along the edge of the world.
    float a = atan(d.x, -d.z);
    for (int i = 0; i < 2; i++) {
      float f = float(i), ridge = 0.012 + (threads(vec3(a * (2.4 + f * 2.2), f * 9.0, 3.0), 5) - 0.22) * (0.16 - 0.06 * f);
      float rock = smoothstep(-0.0015, 0.0015, ridge - d.y);
      c = mix(c, mix(P[1] * 0.6, haze(vec3(d.x, 0.0, d.z)), 0.55 - 0.3 * f), rock);
    }
    return vec4(c, 1.0);
  }
  float t = max(-d.y, 0.002), far = smoothstep(0.40, 0.02, t);
  vec2 p = d.xz / t * 1.6;
  vec3 q = vec3(p, 0.0);
  q.xy += (vec2(fbm(q * 1.3, 4), fbm(q * 1.3 + 9.0, 4)) - 0.5) * 0.9;
  vec2 big = cells(q * 0.9), small = cells(q * 3.1 + 7.0);
  float heat = fbm(q * 0.45 + 30.0, 4);
  vec2 at = SUN.xz / -min(SUN.y, -0.05) * 1.6;                   // the lake the circuit's light comes from
  float shore = length((p - at) * vec2(0.75, 0.55)) + (fbm(q * 1.6 + 3.0, 5) - 0.5) * 1.6;
  float lake = max(smoothstep(1.05, 0.85, shore), smoothstep(0.66, 0.69, heat));
  float crack = smoothstep(0.075, 0.0, big.y) + 0.5 * smoothstep(0.10, 0.0, small.y) * smoothstep(0.42, 0.62, heat);
  crack *= 0.35 + 1.1 * smoothstep(0.35, 0.65, heat);
  float crust = fbm(q * 6.0, 6);
  vec3 c = P[0] * (0.35 + 1.3 * crust) + P[2] * 0.035 * smoothstep(0.35, 0.0, big.y);
  c += P[2] * crack * 0.42 + P[3] * pow(clamp(crack, 0.0, 1.0), 4.0) * 0.45;
  // Open lava: bright, with darker skin drifting on it.
  float skin = threads(q * 2.2 + 13.0, 5);
  vec3 melt = P[2] * (0.10 + 0.45 * smoothstep(0.15, 0.5, skin)) + P[3] * pow(skin, 3.0) * 1.3;
  c = mix(c, melt, lake);
  c += P[2] * smoothstep(2.6, 0.9, shore) * (1.0 - lake) * 0.05;
  c = mix(c, haze(d), far * 0.9);
  return vec4(c, clamp(max(crack, lake * (0.3 + skin)), 0.0, 1.0) * (1.0 - far) * smoothstep(0.02, 0.10, t));
}`,
};

// Things with a sharp outline (planets, moons, a volcano): each is a picture on a card.
// q is the place on the card, -1 to 1 across; `aspect` is height over width; L is the way to
// the sun as seen from the card (x right, y up, z toward us). Colors come back already
// multiplied by how solid they are, so color with a 0 there is light added to the sky.
const CARDS = `
uniform vec3 L;
uniform float uAspect;
vec3 ringAxis = vec3(0.0);
float ringAt(float r) {
  float in0 = smoothstep(1.38, 1.46, r) * smoothstep(2.30, 2.24, r);
  float gap = 1.0 - 0.92 * smoothstep(0.045, 0.02, abs(r - 1.93)) - 0.5 * smoothstep(0.02, 0.008, abs(r - 1.66));
  float grain = 0.45 + 0.75 * noise(vec3(r * 26.0, 1.0, 1.0)) * (0.55 + 0.6 * noise(vec3(r * 90.0, 4.0, 1.0)));
  return clamp(in0 * gap * grain, 0.0, 1.0);
}
vec4 planet(vec2 p, bool ringed) {
  vec3 N = normalize(vec3(-0.34, 0.86, 0.36));
  float r2 = dot(p, p), px = fwidth(p.x) * 1.2;
  vec4 body = vec4(0.0);
  if (r2 < 1.12) {
    float rim = sqrt(r2);
    vec3 n = vec3(p, sqrt(max(0.0, 1.0 - r2)));
    float lat = dot(n, N);
    vec3 along = normalize(cross(N, vec3(0.0, 0.0, 1.0))), depth = cross(along, N);
    vec3 m = vec3(dot(n, along), lat, dot(n, depth));
    float swirl = fbm(m * vec3(2.2, 7.0, 2.2) + 3.0, 6) - 0.5;
    float curl = fbm(m * vec3(4.0, 16.0, 4.0) + vec3(swirl * 3.0, 0.0, 0.0), 6) - 0.5;
    float v = lat * 5.2 + swirl * 1.0 + curl * 0.45;
    vec3 c = mix(P[0], P[1], 0.5 + 0.5 * sin(v * 2.1));
    c = mix(c, P[2], smoothstep(0.35, 0.95, sin(v * 1.3 + 1.7)));
    c = mix(c, P[5], smoothstep(0.55, 1.0, sin(v * 3.7 + 0.6)) * 0.6);
    c *= 0.86 + 0.55 * curl;
    // One great storm.
    vec2 s = (vec2(m.x, m.y) - vec2(-0.25, -0.34)) * vec2(1.0, 2.0);
    float eye = length(s) + curl * 0.10;
    c = mix(c, mix(P[5], P[2], 0.5 + 0.5 * sin(eye * 60.0 + atan(s.y, s.x) * 2.0)), smoothstep(0.30, 0.16, eye) * step(0.0, m.z + 0.2) * 0.9);
    float sun = dot(n, L), day = smoothstep(-0.12, 0.75, sun);
    float shade = 1.0;
    if (ringed) {
      float k = -dot(n, N) / dot(L, N);
      if (k > 0.0) shade = 1.0 - 0.82 * ringAt(length(n + L * k));
    }
    vec3 dusk = mix(P[1], vec3(1.0), smoothstep(0.0, 0.5, day));
    c = c * (day * shade * dusk * 1.15 + haze(vec3(0.0, 1.0, 0.0)) * 0.5 + 0.012);
    // The air round its edge.
    float air = pow(clamp(1.0 - n.z, 0.0, 1.0), 3.0);
    c = mix(c, P[3] * (0.08 + 0.95 * smoothstep(-0.3, 0.6, sun)), air * 0.75);
    float in1 = smoothstep(1.0 + px, 1.0 - px, rim);
    body = vec4(c * in1, in1);
    float halo = exp(-max(rim - 1.0, 0.0) * 42.0) * (1.0 - in1) * smoothstep(-0.4, 0.7, dot(vec3(p / max(rim, 1e-3), 0.0), L));
    body.rgb += P[3] * halo * 0.55 * smoothstep(1.06, 1.0, rim);
  }
  if (!ringed) return body;
  vec3 h = vec3(p, -dot(p, N.xy) / N.z);
  float rr = length(h), a = ringAt(rr);
  float back = dot(h, L), aside = length(h - L * back);
  float dark = back < 0.0 ? smoothstep(1.06, 0.94, aside) : 0.0;
  vec3 rc = mix(P[2], P[3], smoothstep(1.5, 2.2, rr)) * (0.55 + 0.7 * noise(vec3(rr * 11.0, 8.0, 2.0)));
  rc *= (1.0 - 0.94 * dark) * 0.95;
  vec4 ring = vec4(rc, 1.0) * a * 0.92;
  bool front = h.z > 0.0 || r2 > 1.0;
  return front ? ring + body * (1.0 - ring.a) : body + ring * (1.0 - body.a);
}
vec4 moon(vec2 p, vec3 tone, float seed) {
  float rim = length(p), px = fwidth(p.x) * 1.2;
  if (rim > 1.05) return vec4(0.0);
  vec3 n = vec3(p, sqrt(max(0.0, 1.0 - rim * rim))), b = n;
  float h = 0.0;
  // Craters: round dents with a raised lip, in three sizes.
  vec3 q = n * 2.2 + seed;
  for (int i = 0; i < 3; i++) {
    vec3 x = q * pow(2.1, float(i)), id = floor(x), f = fract(x);
    for (int k = -1; k <= 1; k++) for (int j = -1; j <= 1; j++) for (int g = -1; g <= 1; g++) {
      vec3 o = vec3(g, j, k), rnd = hash3(id + o + seed), r = o + 0.2 + rnd * 0.6 - f;
      float size = 0.16 + 0.30 * rnd.x * rnd.y, u = length(r) / size;
      if (u < 1.4) { float slope = u < 1.0 ? u * 1.1 : -(1.4 - u) * 2.0; b += normalize(r + 1e-4) * slope * 0.42; h -= smoothstep(1.0, 0.3, u) * 0.10; }
    }
  }
  float seas = fbm(n * 1.9 + seed * 3.0, 6);
  vec3 c = tone * (0.55 + 0.55 * smoothstep(0.36, 0.60, seas) + h + 0.35 * (fbm(n * 14.0, 5) - 0.5));
  c *= smoothstep(-0.02, 0.6, dot(normalize(b), L)) * smoothstep(-0.12, 0.12, dot(n, L)) * 1.15 + 0.012;
  float in1 = smoothstep(1.0 + px, 1.0 - px, rim);
  return vec4((c + haze(vec3(0.0, 1.0, 0.0)) * 0.6) * in1, in1);
}
// A star too bright to have an outline.
vec4 star(vec2 p, vec3 tone) {
  float r = length(p) + 1e-3, edge = smoothstep(1.0, 0.45, r);
  vec2 a = abs(p), b = abs(mat2(0.7071, 0.7071, -0.7071, 0.7071) * p);
  float ray = exp(-a.y * 70.0) * exp(-a.x * 5.0) + exp(-a.x * 70.0) * exp(-a.y * 5.0) + 0.35 * (exp(-b.y * 90.0) * exp(-b.x * 9.0) + exp(-b.x * 90.0) * exp(-b.y * 9.0));
  vec3 c = tone * (0.012 / (r * r + 0.012) + ray * 0.8 + 0.16 * exp(-r * 6.0)) + vec3(0.9) * exp(-r * r * 900.0) * 3.0;
  return vec4(c * edge, 0.0);
}
`;

const CARD_SETS = {
  orbital: `
vec4 card(vec2 q, int id) {
  if (id == 0) return planet(vec2(q.x, q.y * uAspect) * 2.36, true);
  return moon(q * 1.03, id == 1 ? P[4] : P[6], id == 1 ? 1.7 : 5.3);
}`,
  veil: `
vec4 card(vec2 q, int id) {
  if (id == 0) return planet(q * 1.08, false);
  return star(q, id == 1 ? P[3] : id == 2 ? P[1] * 1.6 : P[5] * 1.4);
}`,
  // A city of sails and spires far down the coast, with the sunset behind it.
  coast: `
vec4 card(vec2 q, int id) {
  vec2 p = vec2(q.x, (q.y * 0.5 + 0.5) * uAspect * 2.0);
  float a = 0.0, lamp = 0.0, px = fwidth(p.x) * 1.2;
  float ground = 0.022 * smoothstep(1.0, 0.75, abs(p.x)) + 0.012 * noise(vec3(p.x * 14.0, 0.0, 0.0)) * smoothstep(1.0, 0.8, abs(p.x));
  a = smoothstep(px, -px, p.y - ground);
  for (int i = 0; i < 26; i++) {
    vec3 r = hash3(vec3(float(i) * 1.7, 4.0, 9.0));
    float mid = exp(-sq((r.x - 0.5) * 3.4)), x = (r.x - 0.5) * 1.7, w = 0.012 + 0.022 * r.y, h = (0.07 + 0.40 * mid * r.z * r.z + 0.10 * mid) * min(1.0, uAspect * 2.4);
    float up = clamp(p.y / h, 0.0, 1.0), kind = fract(r.y * 7.0), half0;
    if (kind < 0.34) half0 = w * sqrt(max(0.0, 1.0 - up * up));                 // a sail
    else if (kind < 0.67) half0 = w * mix(1.0, 0.16, smoothstep(0.0, 1.0, up)); // a needle
    else half0 = w * (0.62 + 0.38 * cos(up * 5.0)) * step(up, 0.985);            // a waisted tower
    float dx = p.x - x - (kind < 0.34 ? w * up * 0.8 : 0.0);
    float in1 = smoothstep(px, -px, abs(dx) - half0) * smoothstep(px, -px, p.y - h);
    vec2 g = vec2(dx / w * 3.0, p.y * 150.0);
    lamp = mix(lamp, step(0.80, hash(vec3(floor(g), float(i)))) * step(0.35, fract(g.y)), in1);
    a = max(a, in1);
  }
  vec3 c = mix(P[2] * 0.55, haze(normalize(vec3(-0.5, 0.0, -1.0))), 0.36 + 0.30 * smoothstep(0.10, 0.0, p.y));
  c += P[3] * lamp * 0.55;
  return vec4(c, 1.0) * a;
}`,
  city: `
vec4 card(vec2 q, int id) { return moon(q * 1.03, P[2], 2.6); }`,
  // The mountain the lava comes from.
  forge: `
float cone(float x) {
  float a = abs(x), rough = (fbm(vec3(x * 7.0, 1.0, 1.0), 6) - 0.5);
  float h = 0.62 * pow(max(0.0, 1.0 - a), 2.3) + 0.05 * (1.0 - a);
  h = min(h, 0.50 + 0.02 * sin(x * 40.0) - 0.5 * max(0.0, 0.06 - a) * 0.5);
  return h + rough * 0.07 * smoothstep(0.02, 0.35, a) * (1.0 - a);
}
vec4 card(vec2 q, int id) {
  float tall = uAspect * 2.0;
  vec2 p = vec2(q.x * 1.02, (q.y * 0.5 + 0.5) * tall - 0.03);
  float h = cone(p.x), px = fwidth(p.x) * 1.3, top = 0.49;
  // Ash climbing out of the crater and leaning with the wind.
  float up = max(p.y - top, 0.0), lean = up * up * 0.35;
  vec2 s = vec2(p.x - lean, up);
  vec3 q3 = vec3(s.x * 4.6, s.y * 3.4, 6.0);
  q3.xy += (vec2(fbm(q3 * 1.4, 5), fbm(q3 * 1.4 + 8.0, 5)) - 0.5) * 1.7;
  float n = fbm(q3, 7), puff = 1.0 - threads(q3 * 1.2, 5), wide = 0.055 + 0.42 * pow(up, 0.75);
  float body = smoothstep(1.0, 0.35, abs(s.x) / wide + (0.5 - n) * 1.3) * step(top - 0.02, p.y);
  body *= smoothstep(tall - 0.06, tall - 0.42, p.y) * smoothstep(1.0, 0.7, abs(p.x));
  float hot = exp(-up * 5.5), side = smoothstep(-0.4, 0.8, puff + (n - 0.5) * 2.0);
  vec3 ash = mix(P[0] * 1.4, P[1] * 1.5, n) + P[2] * side * (0.12 + 1.2 * hot) + P[3] * hot * hot * side * 0.9;
  vec4 c = vec4(ash, 1.0) * body * 0.94;
  // The glow over the crater, and rock thrown up out of it.
  c.rgb += P[2] * exp(-length(vec2(p.x, (p.y - top) * 0.8)) * 9.0) * 0.8 * (1.0 - body * 0.5);
  for (int i = 0; i < 9; i++) {
    float f = float(i), vx = (hash(vec3(f, 1.0, 2.0)) - 0.5) * 0.34, vy = 0.10 + 0.17 * hash(vec3(f, 3.0, 2.0));
    float k = p.x / vx, y = top - 0.01 + 4.0 * vy * k * (1.0 - k * 0.9);
    c.rgb += P[3] * smoothstep(0.006, 0.0, abs(p.y - y) / (1.0 + abs(4.0 * vy * (1.0 - 1.8 * k) / vx) * 0.6)) * step(0.0, k) * step(k, 0.95) * (1.0 - k * 0.7) * 0.9;
  }
  float in1 = smoothstep(px, -px, p.y - h);
  if (in1 > 0.0) {
    float e = 0.012, slope = fbm(vec3(p * 9.0, 2.0), 6) - fbm(vec3((p + vec2(e, e)) * 9.0, 2.0), 6);
    vec3 rock = P[1] * (0.35 + 0.6 * fbm(vec3(p * 20.0, 5.0), 5) + slope * 6.0) + P[2] * 0.12 * smoothstep(0.25, 0.5, p.y);
    float lava = 0.0, spread = 0.0;
    for (int i = 0; i < 6; i++) {
      float f = float(i), down = top - p.y, dir = (f - 2.5) * 0.36;
      float x = dir * down * (0.7 + down) + (fbm(vec3(p.y * 6.0, f * 5.0, 1.0), 4) - 0.5) * 0.30 * smoothstep(0.0, 0.2, down);
      float w = 0.004 + 0.010 * hash(vec3(f, 9.0, 4.0)) * (1.0 - down), d0 = abs(p.x - x), len = 0.22 + 0.32 * hash(vec3(f, 2.0, 8.0));
      float on = smoothstep(len, len - 0.10, down);
      lava = max(lava, smoothstep(w, w * 0.2, d0) * on); spread += exp(-d0 * 34.0) * on;
    }
    rock += P[2] * spread * 0.30 + mix(P[2], P[3], 0.55) * lava * 1.5;
    rock += P[3] * smoothstep(0.035, 0.0, abs(p.y - top)) * smoothstep(0.10, 0.05, abs(p.x)) * 0.9;
    rock = mix(rock, haze(normalize(vec3(SUN.x, 0.0, SUN.z))), 0.12 + 0.75 * smoothstep(0.20, -0.02, p.y) * (1.0 - lava * 0.6));
    c = mix(c, vec4(rock, 1.0), in1);
  }
  float foot = smoothstep(-0.03, 0.03, p.y) * smoothstep(1.0, 0.86, abs(q.x));
  return c * foot;
}`,
};

// One face of the cube. The square root keeps the steps between dark shades finer than the
// eye can see; the dome squares it again.
export const skyShader = (kind) => `${TOOLS}
uniform int uFace;
uniform float uSize;
${SKIES[kind]}
void main() {
  vec2 q = gl_FragCoord.xy / uSize * 2.0 - 1.0;
  vec3 d = uFace == 0 ? vec3(1.0, -q.y, -q.x) : uFace == 1 ? vec3(-1.0, -q.y, q.x) : uFace == 2 ? vec3(q.x, 1.0, q.y)
         : uFace == 3 ? vec3(q.x, -1.0, -q.y) : uFace == 4 ? vec3(q.x, -q.y, 1.0) : vec3(-q.x, -q.y, -1.0);
  vec4 c = sky(normalize(d));
  c.rgb = sqrt(clamp(c.rgb, 0.0, 1.0)) + (hash(vec3(gl_FragCoord.xy, float(uFace))) - 0.5) / 255.0;
  gl_FragColor = c;
}`;

// The sheet of cards: `uRect` is the card being painted, in pixels.
export const cardShader = (kind) => `${TOOLS}${CARDS}
uniform vec4 uRect;
uniform int uCard;
${CARD_SETS[kind]}
void main() {
  vec4 c = vec4(0.0);
  for (int i = 0; i < 4; i++) {
    vec2 o = vec2(i & 1, i >> 1) * 0.5 - 0.25;
    c += clamp(card((gl_FragCoord.xy + o - uRect.xy) / uRect.zw * 2.0 - 1.0, uCard), 0.0, 1.0);
  }
  c *= 0.25;
  gl_FragColor = vec4(sqrt(c.rgb), c.a);
}`;
