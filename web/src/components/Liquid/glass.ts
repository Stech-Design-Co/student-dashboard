// @ts-nocheck -- taken as it is from Sid's page "Liquid glass, close match" (https://claude.ai/artifact/BPEnN7zY8qPa8Nzkpcp1tt).
// Change it there first, then copy it here. How this app uses it: glassPage.ts.
/* glass.js: a WebGL 1 renderer for glass that is fitted to Apple's published pictures of its
   Liquid Glass material. No dependencies. CSS pixels, y pointing down.

   const glass = new GlassRenderer(canvas);
   glass.resize(width, height, pixelRatio);
   glass.frame({ light, touch, dim, drawScene, sceneInks, sceneAlt, layers: [layer, ...] });

   layer = { shapes, inks, edge?, altInks? }
     shapes   pieces of glass (see drawGlass)
     inks     lettering and flat pills drawn on top of them
     edge     { top, bottom, blur, topColor, bottomColor }: content melts away under bars
     altInks  the same lettering in its selected look. The next layer's glass shows this
              version, which is how a lifted selector turns the labels inside it bold.  */

const MAX_SHAPES = 6;

const VERT = `
attribute vec2 a;
uniform vec4 uRect; uniform vec2 uSize;
varying vec2 vP, vUv;
void main() {
  vP = uRect.xy + a * uRect.zw; vUv = a;
  gl_Position = vec4(vP.x / uSize.x * 2. - 1., 1. - vP.y / uSize.y * 2., 0., 1.);
}`;
const FRAG_SPRITE = `
precision highp float;
uniform sampler2D uTex; uniform float uAlpha; varying vec2 vUv;
void main() { gl_FragColor = texture2D(uTex, vUv) * uAlpha; }`;
const FRAG_COPY = `
precision highp float;
uniform sampler2D uTex; uniform vec2 uSize; varying vec2 vP;
void main() { gl_FragColor = vec4(texture2D(uTex, vec2(vP.x / uSize.x, 1. - vP.y / uSize.y)).rgb, 1.); }`;
const FRAG_HALVE = `
precision highp float;
uniform sampler2D uTex; uniform vec2 uSize, uTexel; varying vec2 vP;
void main() {
  vec2 u = vec2(vP.x / uSize.x, 1. - vP.y / uSize.y);
  vec3 c = texture2D(uTex, u).rgb * 4.;
  c += texture2D(uTex, u + uTexel * vec2( 1.,  1.)).rgb + texture2D(uTex, u + uTexel * vec2(-1.,  1.)).rgb;
  c += texture2D(uTex, u + uTexel * vec2( 1., -1.)).rgb + texture2D(uTex, u + uTexel * vec2(-1., -1.)).rgb;
  gl_FragColor = vec4(c / 8., 1.);
}`;
const FRAG_INK = `
precision highp float;
uniform sampler2D uTex; uniform float uAlpha; uniform vec4 uColor; varying vec2 vUv;
void main() { float m = texture2D(uTex, vUv).r * uAlpha * uColor.a; gl_FragColor = vec4(uColor.rgb * m, m); }`;
const FRAG_PILL = `
precision highp float;
uniform vec4 uRect, uColor; uniform float uAlpha, uPx, uRadius, uSoft; varying vec2 vUv;
void main() {
  vec2 b = uRect.zw * .5 - uSoft, p = (vUv - .5) * uRect.zw; float r = min(uRadius, min(b.x, b.y));
  vec2 w = abs(p) - (b - r);
  float d = length(max(w, 0.)) + min(max(w.x, w.y), 0.) - r;
  gl_FragColor = vec4(uColor.rgb, 1.) * (uSoft > 0. ? smoothstep(1., -1., d / uSoft) : clamp(.5 - d * uPx, 0., 1.)) * uColor.a * uAlpha;
}`;

/* Reading the scene at any softness from five ever smaller copies of it. */
const GLSL_BEHIND = `
uniform sampler2D uT0, uT1, uT2, uT3, uT4; uniform vec2 uSize, uTexSize;
vec3 level(float l, vec2 u) {
  if (l < .5) return texture2D(uT0, u).rgb;
  if (l < 1.5) return texture2D(uT1, u).rgb;
  if (l < 2.5) return texture2D(uT2, u).rgb;
  if (l < 3.5) return texture2D(uT3, u).rgb;
  return texture2D(uT4, u).rgb;
}
vec3 soft(float l, vec2 u) {                  // cubic filter in four reads: no visible blocks
  if (l < .5) return texture2D(uT0, u).rgb;
  vec2 res = floor(uTexSize / exp2(l) + .5), st = u * res - .5, i = floor(st), f = st - i;
  vec2 w0 = (1. - f) * (1. - f) * (1. - f) / 6., w1 = (4. - 6. * f * f + 3. * f * f * f) / 6.;
  vec2 w3 = f * f * f / 6., w2 = 1. - w0 - w1 - w3, s0 = w0 + w1, s1 = w2 + w3;
  vec2 a = (i - .5 + w1 / s0) / res, b = (i + 1.5 + w3 / s1) / res;
  return (level(l, a) * s0.x + level(l, vec2(b.x, a.y)) * s1.x) * s0.y
       + (level(l, vec2(a.x, b.y)) * s0.x + level(l, b) * s1.x) * s1.y;
}
vec3 behind(vec2 p, float lod) {
  vec2 u = vec2(p.x / uSize.x, 1. - p.y / uSize.y); float l = clamp(lod, 0., 4.), k = min(floor(l), 3.);
  return mix(soft(k, u), soft(k + 1., u), l - k);
}`;

/* Scroll edge: under a bar, content softens and sinks into the page colour. */
const FRAG_EDGE = `
precision highp float;
${GLSL_BEHIND}
uniform vec4 uEdge, uTop, uBottom; varying vec2 vP;   // uEdge: top height, bottom height, softness, pixels per px
void main() {
  float t = uEdge.x > 0. ? clamp(1. - vP.y / uEdge.x, 0., 1.) : 0.;
  float b = uEdge.y > 0. ? clamp(1. - (uSize.y - vP.y) / uEdge.y, 0., 1.) : 0.;
  float k = max(t, b); k = k * k * (3. - 2. * k);
  vec3 c = k > 0. ? behind(vP, log2(1. + k * uEdge.z * uEdge.w)) : texture2D(uT0, vec2(vP.x / uSize.x, 1. - vP.y / uSize.y)).rgb;
  gl_FragColor = vec4(mix(c, t > b ? uTop.rgb : uBottom.rgb, k * (t > b ? uTop.a : uBottom.a)), 1.);
}`;

const FRAG_GLASS = `
#extension GL_OES_standard_derivatives : enable
precision highp float;
#define N_MAX ${MAX_SHAPES}
${GLSL_BEHIND}
uniform int uN;
uniform vec4 uBox[N_MAX];     // centre x, y, half width, half height
uniform vec4 uForm[N_MAX];    // corner radius, merge distance, zoom, presence
uniform vec4 uInv[N_MAX];     // inverse of the 2x2 stretch
uniform vec4 uBend[N_MAX];    // reach of the bending, width of the bending edge, lens (0 bar, 1 lens, 2 lens that pulls from its centre), colour split
uniform vec4 uMat[N_MAX];     // tone (0 dark, 1 light), tint, frost in px, shadow
uniform vec4 uAccent[N_MAX];  // colour of tinted glass, and how much of it
uniform float uPx, uDim, uContrast;
uniform vec2 uLight;          // towards the light
uniform vec4 uTouch;          // finger x, y, glow, radius
varying vec2 vP;

struct Field { float d; vec2 g; vec2 c; vec2 b; vec4 form; vec4 bend; vec4 mat; vec4 accent; };

/* Distance to a box whose corners leave the straight sides gradually, not on a plain arc.
   Circles stay circles, capsules bulge a little, panels most (exponents 2, 2.2, 2.5). */
vec3 roundBox(vec2 p, vec2 b, float r) {
  float lo = min(b.x, b.y), hi = max(b.x, b.y);
  float n = 2. + max(.2 * clamp((hi / lo - 1.) * 2., 0., 1.), .5 * clamp((1. - r / lo) * 5., 0., 1.));
  r = min(r * (1. + (n - 2.) * .22), lo);
  vec2 w = abs(p) - (b - r), s = vec2(p.x < 0. ? -1. : 1., p.y < 0. ? -1. : 1.);
  float m = max(w.x, w.y); vec2 q = max(w, 0.);
  if (min(w.x, w.y) <= 0. || m <= 0.) return vec3(m - r, s * (w.x > w.y ? vec2(1., 0.) : vec2(0., 1.)));
  float l = pow(pow(q.x, n) + pow(q.y, n), 1. / n);
  vec2 g = pow(q / l, vec2(n - 1.)); float gl = length(g);
  return vec3((l - r) / gl, s * g / gl);
}

Field field(vec2 p) {
  Field f;
  for (int i = 0; i < N_MAX; i++) {
    if (i >= uN) break;
    vec4 box = uBox[i], iv = uInv[i];
    vec2 q = p - box.xy; q = vec2(iv.x * q.x + iv.y * q.y, iv.z * q.x + iv.w * q.y);
    vec3 s = roundBox(q, box.zw, uForm[i].x);
    vec2 g = vec2(iv.x * s.y + iv.z * s.z, iv.y * s.y + iv.w * s.z);
    float gl = max(length(g), 1e-4); s.x /= gl; g /= gl;
    if (i == 0) { f.d = s.x; f.g = g; f.c = box.xy; f.b = box.zw; f.form = uForm[i]; f.bend = uBend[i]; f.mat = uMat[i]; f.accent = uAccent[i]; }
    else {
      float k = max(uForm[i].y, .01), h = clamp(.5 + .5 * (f.d - s.x) / k, 0., 1.);
      f.d = mix(f.d, s.x, h) - k * h * (1. - h); f.g = mix(f.g, g, h); f.c = mix(f.c, box.xy, h); f.b = mix(f.b, box.zw, h);
      f.form = mix(f.form, uForm[i], h); f.bend = mix(f.bend, uBend[i], h); f.mat = mix(f.mat, uMat[i], h); f.accent = mix(f.accent, uAccent[i], h);
    }
  }
  return f;
}
float luma(vec3 c) { return dot(c, vec3(.299, .587, .114)); }

void main() {
  vec2 p = vP;
  Field f = field(p);
  float here = clamp(f.form.w, 0., 1.), lens = min(f.bend.z, 1.), pull = clamp(f.bend.z - 1., 0., 1.), tone = f.mat.x;
  float cover = clamp(.5 - f.d * uPx, 0., 1.), small = min(f.b.x, f.b.y);

  /* Bending. Zero in the middle, steep at the rim, always pulling the picture in from the
     middle, so the rim repeats what lies deeper inside. A lens keeps it to a thin band; a
     thumb pulls all the way from its centre: that is why a slider's colour runs round the thumb. */
  float u = 1. - clamp((-f.d - .6 * lens) / max(f.bend.y, 1.), 0., 1.);
  float curve = mix(u * sqrt(u), u * u * u * mix(1., u, .5), lens);
  vec2 base = p + (f.c - p) * (1. - 1. / max(f.form.z, .01)) * here;
  vec2 way = mix(-f.g * f.bend.x, (f.c - p) * .97, pull) * curve * here;
  vec2 q = base + way;
  float squeeze = log2(max(max(length(dFdx(q)), length(dFdy(q))) * uPx, 1.));

  /* Shadow: wide, low and soft; it picks up a little of the colour under the glass. */
  float shade = 0.;
  if (cover < 1.) {
    float reach = mix(13., 26., smoothstep(34., 120., small)) * mix(1., .62, lens);
    float ds = field(p - vec2(0., reach * .34)).d;
    float s = clamp(.5 - ds / (2. * reach), 0., 1.);
    shade = s * s * (3. - 2. * s) * f.mat.w * here;
    shade += exp(-max(f.d, 0.) * 2.2) * mix(.16, .22, tone) * (1. - .5 * lens) * (.7 + .3 * dot(f.g, -uLight)) * here;   // the fine dark line outside
  }
  vec3 cast_ = behind(p, 4.) * .32 * step(.001, shade);
  if (cover <= 0.) { gl_FragColor = vec4(cast_ * shade, shade); return; }

  float lod = max(min(squeeze + .6 * lens * smoothstep(.5, .9, u), 2.5), log2(1. + f.mat.z * uPx * .9 * here));
  vec3 col;
  float split = f.bend.w * curve * here;
  if (split * length(way) < .25) col = behind(q, lod);
  else col = vec3(behind(base + way * (1. + f.bend.w), lod).r, behind(q, lod).g, behind(base + way * (1. - f.bend.w), lod).b);
  float bg = uDim > 0. ? luma(behind(p, 4.)) : 0.;
  col *= 1. - uDim * (1. + .28 * smoothstep(.75, 1., bg)) * here * (1. - lens) * smoothstep(.25, .7, bg);

  /* The body. Light glass lifts everything towards white but never quite reaches it in the
     middle; dark glass presses it towards a cool near-black. */
  float grey = luma(col); col = clamp(mix(vec3(grey), col, 1. + mix(.3, .9, smoothstep(.33, .42, f.mat.y)) * f.mat.y * tone * here), 0., 1.);
  vec3 lit = mix(col, vec3(1.), f.mat.y * here), sunk = mix(col, vec3(.096, .102, .150), min(f.mat.y * 1.9, .97) * here);
  lit = mix(lit, min(lit, vec3(.945)), (1. - lens) * here * step(.2, f.mat.y));
  col = mix(sunk, lit, tone);
  vec3 stain = f.accent.rgb * (.80 + .34 * grey);
  col = mix(col, stain, f.accent.a * here);

  /* Light held inside the edge, strongest along the top and bottom. */
  float in_ = max(-f.d, 0.), vert = f.g.y * f.g.y, plain = (1. - lens) * here;
  float glow = exp(-in_ / clamp(small * .16, 2.5, 6.)) * vert * plain;
  col = mix(col, vec3(1.), glow * mix(.13, .34, tone) * (1. - f.accent.a * .9) * smoothstep(0., .3, f.mat.y));
  float v = (p.y - f.c.y) / max(f.b.y, 1.);
  float held = lens * here;
  col += held * mix(.6, 1., tone) * (.035 * smoothstep(-.1, .9, v) - .024 * smoothstep(.0, .9, -v) + .08 * exp(-in_ / 3.5) * max(f.g.y, 0.));

  /* Light from the fingertip. */
  float far = dot(p - uTouch.xy, p - uTouch.xy) / (uTouch.w * uTouch.w), near = exp(-far) + .35 * exp(-far * .08);
  col = mix(col, vec3(1.), uTouch.z * here * (1. - lens) * near * mix(.17, .40, tone));

  /* The bright hairline just inside the rim: full where it faces the light or turns its back. */
  float wide = mix(1.2, .45, smoothstep(26., 60., small)) * mix(1., .8, lens);
  float face = abs(dot(f.g, uLight)), line = clamp(1. - (abs(f.d + wide * .5) - wide * .5) * uPx, 0., 1.);
  float shine = mix(.22 + .78 * pow(face, 1.5), .30 + .70 * smoothstep(-.5, .95, f.g.y), lens);
  vec3 bright = mix(clamp(col * 1.22 + .07, 0., 1.), vec3(1.), mix(mix(.12, .60, smoothstep(26., 60., small)), .8, lens));
  col = mix(col, bright, line * shine * here * mix(mix(.44, .92, tone), 1., lens) * (1. - .35 * f.accent.a));
  col = mix(col, vec3(1. - tone), uContrast * clamp(1.6 - abs(f.d + .8), 0., 1.) * here);

  float a = cover * clamp(here * 12., 0., 1.);
  gl_FragColor = vec4(col * a + cast_ * shade * (1. - a), a + shade * (1. - a));
}`;

export class GlassRenderer {
  constructor(canvas, gl?) {
    this.canvas = canvas;
    gl = this.gl = gl || canvas.getContext('webgl', { alpha: false, antialias: false, depth: false, powerPreference: 'high-performance' });
    if (!gl || !gl.getExtension('OES_standard_derivatives')) throw new Error('WebGL is not available');
    this.maxTexture = Math.min(gl.getParameter(gl.MAX_TEXTURE_SIZE), 4096);
    for (const [k, src] of Object.entries({ sprite: FRAG_SPRITE, copy: FRAG_COPY, halve: FRAG_HALVE, ink: FRAG_INK, pill: FRAG_PILL, edge: FRAG_EDGE, glass: FRAG_GLASS })) this[k] = this.program(src);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.disable(gl.DEPTH_TEST); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    this.pyramids = [];
  }
  program(frag) {
    const gl = this.gl, p = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, frag]]) {
      const s = gl.createShader(type); gl.shaderSource(s, src.trim()); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(s));
      gl.attachShader(p, s);
    }
    gl.bindAttribLocation(p, 0, 'a'); gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(p));
    const at = {};
    for (let i = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS) - 1; i >= 0; i--) { const n = gl.getActiveUniform(p, i).name; at[n.replace('[0]', '')] = gl.getUniformLocation(p, n); }
    return { p, at };
  }
  use(prog) { const gl = this.gl; gl.useProgram(prog.p); gl.uniform2f(prog.at.uSize, this.w, this.h); return prog.at; }

  resize(w, h, pixelRatio) {
    this.w = w; this.h = h; this.px = pixelRatio;
    const pw = this.canvas.width = Math.max(1, Math.round(w * pixelRatio)), ph = this.canvas.height = Math.max(1, Math.round(h * pixelRatio));
    for (const pyr of this.pyramids) for (const t of pyr || []) { this.gl.deleteTexture(t.tex); this.gl.deleteFramebuffer(t.fbo); }
    this.pyramids = []; this.sizes = [0, 1, 2, 3, 4].map(l => [Math.max(1, Math.round(pw / 2 ** l)), Math.max(1, Math.round(ph / 2 ** l))]);
  }
  pyramid(i) { return this.pyramids[i] ||= this.sizes.map(([w, h]) => this.target(w, h)); }
  target(w, h) {
    const gl = this.gl, tex = this.blankTexture(), fbo = gl.createFramebuffer();
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    return { tex, fbo, w, h };
  }
  blankTexture() {
    const gl = this.gl, tex = gl.createTexture(); this.bind(0, tex);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    return tex;
  }
  upload(source, tex) {
    const gl = this.gl; if (tex) this.bind(0, tex); else tex = this.blankTexture();
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source); return tex;
  }
  discard(tex) { this.gl.deleteTexture(tex); }
  into(t) { const gl = this.gl; gl.bindFramebuffer(gl.FRAMEBUFFER, t ? t.fbo : null); gl.viewport(0, 0, t ? t.w : this.canvas.width, t ? t.h : this.canvas.height); }
  bind(unit, tex) { this.gl.activeTexture(this.gl.TEXTURE0 + unit); this.gl.bindTexture(this.gl.TEXTURE_2D, tex); }
  quad(at, x, y, w, h) { this.gl.uniform4f(at.uRect, x, y, w, h); this.gl.drawArrays(this.gl.TRIANGLE_STRIP, 0, 4); }
  drawSprite(tex, x, y, w, h, alpha = 1) { const at = this.use(this.sprite); this.gl.uniform1f(at.uAlpha, alpha); this.bind(0, tex); this.quad(at, x, y, w, h); }
  blit(from, to) { this.gl.disable(this.gl.BLEND); this.into(to); const at = this.use(this.copy); this.bind(0, from.tex); this.quad(at, 0, 0, this.w, this.h); this.gl.enable(this.gl.BLEND); }
  read(at, pyr) { pyr.forEach((t, l) => { this.bind(l, t.tex); this.gl.uniform1i(at['uT' + l], l); }); this.gl.uniform2f(at.uTexSize, pyr[0].w, pyr[0].h); }
  shrink(pyr) {
    const gl = this.gl; gl.disable(gl.BLEND); const at = this.use(this.halve);
    for (let l = 1; l < pyr.length; l++) { this.into(pyr[l]); this.bind(0, pyr[l - 1].tex); gl.uniform2f(at.uTexel, 1 / pyr[l - 1].w, 1 / pyr[l - 1].h); this.quad(at, 0, 0, this.w, this.h); }
    gl.enable(gl.BLEND);
  }

  frame({ light, touch, dim = 0, contrast = 0, drawScene, sceneInks = [], sceneAlt, layers }) {
    const gl = this.gl, env = { light, touch, dim, contrast };
    let below = this.pyramid(0), next = this.pyramid(1), alt = null;
    const letter = (out, inks, selected) => {
      alt = null;
      if (selected) { alt = this.pyramid(2); this.blit(out, alt[0]); this.drawInks(selected); this.shrink(alt); this.into(out); }
      this.drawInks(inks);
    };
    this.into(below[0]); gl.enable(gl.BLEND); drawScene(this); letter(below[0], sceneInks, sceneAlt);
    layers.forEach((layer, i) => {
      const last = i === layers.length - 1, out = last ? null : next[0];
      this.shrink(below);
      if (layer.edge) {
        gl.disable(gl.BLEND); this.into(out); const at = this.use(this.edge); this.read(at, below);
        gl.uniform4f(at.uEdge, layer.edge.top, layer.edge.bottom, layer.edge.blur, this.px); gl.uniform4fv(at.uTop, layer.edge.topColor); gl.uniform4fv(at.uBottom, layer.edge.bottomColor); this.quad(at, 0, 0, this.w, this.h); gl.enable(gl.BLEND);
      } else this.blit(below[0], out);
      this.drawGlass(layer.shapes, alt || below, env);
      letter(out, layer.inks || [], last ? null : layer.altInks);
      [below, next] = [next, below];
    });
  }

  /* shape = { x, y (centre), w, h, r, merge, zoom, show, stretch,
               reach, edge, lens, split,  tone, tint, frost, shadow,  accent: [r, g, b, a] } */
  drawGlass(shapes, below, env) {
    const gl = this.gl, at = this.use(this.glass);
    this.read(at, below);
    gl.uniform1f(at.uPx, this.px); gl.uniform1f(at.uDim, env.dim); gl.uniform1f(at.uContrast, env.contrast);
    gl.uniform2f(at.uLight, env.light.x, env.light.y); gl.uniform4f(at.uTouch, env.touch.x, env.touch.y, env.touch.glow, env.touch.radius);
    for (const g of this.groups(shapes)) {
      const n = g.shapes.length, F = () => new Float32Array(n * 4), box = F(), form = F(), inv = F(), bend = F(), mat = F(), acc = F();
      g.shapes.forEach((s, i) => {
        const [a, b, c, d] = s.stretch || [1, 0, 0, 1], det = a * d - b * c, o = i * 4;
        box.set([s.x, s.y, s.w / 2, s.h / 2], o); form.set([Math.min(s.r, s.w / 2, s.h / 2), s.merge, s.zoom || 1, s.show ?? 1], o);
        inv.set([d / det, -b / det, -c / det, a / det], o); bend.set([s.reach, s.edge, s.lens || 0, s.split || 0], o);
        mat.set([s.tone, s.tint, s.frost, s.shadow], o); acc.set(s.accent || [0, 0, 0, 0], o);
      });
      gl.uniform1i(at.uN, n);
      for (const [k, v] of [['uBox', box], ['uForm', form], ['uInv', inv], ['uBend', bend], ['uMat', mat], ['uAccent', acc]]) gl.uniform4fv(at[k], v);
      const x = Math.max(0, g.x0), y = Math.max(0, g.y0); this.quad(at, x, y, Math.min(this.w, g.x1) - x, Math.min(this.h, g.y1) - y);
    }
  }
  groups(shapes) {
    const list = [];
    for (const s of shapes) {
      if (s.w < 1 || s.h < 1 || s.show <= .004) continue;
      const m = s.stretch || [1, 0, 0, 1], hx = (Math.abs(m[0]) * s.w + Math.abs(m[1]) * s.h) / 2, hy = (Math.abs(m[2]) * s.w + Math.abs(m[3]) * s.h) / 2;
      const pad = (Math.min(s.w, s.h) > 90 ? 38 : 22) + s.merge / 2;
      let g = { x0: s.x - hx - pad, y0: s.y - hy - pad, x1: s.x + hx + pad, y1: s.y + hy + pad, shapes: [s] };
      if (s.merge) for (let i = 0; i < list.length; i++) {
        const o = list[i];
        if (o.shapes[0].merge && g.x0 < o.x1 && o.x0 < g.x1 && g.y0 < o.y1 && o.y0 < g.y1 && g.shapes.length + o.shapes.length <= MAX_SHAPES) {
          g = { x0: Math.min(g.x0, o.x0), y0: Math.min(g.y0, o.y0), x1: Math.max(g.x1, o.x1), y1: Math.max(g.y1, o.y1), shapes: [...o.shapes, ...g.shapes] };
          list.splice(i, 1); i = -1;
        }
      }
      list.push(g);
    }
    return list;
  }
  /* inks: { tex, x, y, w, h, color, alpha } or { pill: true, x, y, w, h, r, color, alpha } */
  drawInks(inks) {
    const gl = this.gl;
    for (const k of inks) {
      if (k.alpha <= .004) continue;
      const at = this.use(k.pill ? this.pill : this.ink); if (k.multiply) gl.blendFunc(gl.DST_COLOR, gl.ONE_MINUS_SRC_ALPHA);
      gl.uniform1f(at.uAlpha, k.alpha ?? 1); gl.uniform4fv(at.uColor, k.color);
      if (k.pill) { gl.uniform1f(at.uPx, this.px); gl.uniform1f(at.uRadius, k.r ?? 999); gl.uniform1f(at.uSoft, k.soft || 0); } else this.bind(0, k.tex);
      this.quad(at, k.x, k.y, k.w, k.h); if (k.multiply) gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    }
  }
}
/* material.js: the numbers that turn a shape into one of the kinds of glass.
   Measured off Apple's published pictures; lengths are CSS pixels.
     bar    small floating controls: barely frosted, the bending reaches the middle
     panel  menus and sheets: thicker, softer, deeper shadow
     clear  the see-through variant, for use over photos
     lens   a lifted selector: no frost at all, a sharp bent rim
     thumb  a lifted slider or switch thumb: the same, and its rim shows what lies at its centre  */
export function material(kind, height, tone) {
  const half = height / 2, rim = Math.min(half, 13 + half * .12);
  if (kind === 'thumb') return { tone, reach: half, edge: half * .46, lens: 2, split: .06, tint: .10, frost: 0, shadow: .13 };
  if (kind === 'lens') return { tone, reach: half * .5, edge: half * .3, lens: 1, split: .012, tint: 0, frost: 0, shadow: .13 };
  if (kind === 'clear') return { tone, reach: rim * 1.3, edge: rim, lens: 0, split: .04, tint: .10, frost: 3, shadow: .12 };
  if (kind === 'panel') return { tone, reach: rim * 1.4, edge: rim, lens: 0, split: .02, tint: tone > .5 ? .42 : .50, frost: 8.5, shadow: .16 };
  return { tone, reach: half * 1.3, edge: half, lens: 0, split: .02, tint: .33, frost: 3 + Math.max(0, height - 44) * .12, shadow: .10 };
}
