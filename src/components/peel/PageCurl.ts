/**
 * WebGL page curl for the card's front sheet, modelled on the "paper" peel reference video.
 *
 * Geometry (card units, y down): the sheet lifts along a straight axis. Points past the axis (dot(p, n) > a)
 * wrap round a cylinder of radius r and come back flat, face down, on top of the sheet. n points toward
 * the edge being peeled. Seen from above, the shader draws, bottom to top: the unpeeled front, the roll's
 * shadow on whatever is below, the flap's shadow, then the back of the paper.
 *
 * The back is its own texture (see paintBack): the cover pattern, ringed by an even green then red outline.
 * Folding only mirrors and wraps the paper, so the outline keeps the same width at every angle.
 */

const VERT = `
attribute vec2 aPos;
void main() { gl_Position = vec4(aPos, 0.0, 1.0); }
`;

const FRAG = `
precision highp float;
uniform sampler2D uTex;   // snapshot of the front, premultiplied alpha
uniform sampler2D uBack;  // the back of the paper with its outline, premultiplied alpha
uniform vec2 uBuf;        // canvas size in device px
uniform float uDpr;
uniform vec2 uOrigin;     // card top-left, CSS px
uniform float uScale;     // CSS px per card unit
uniform vec2 uSheet;      // snapshot size, card units (card + padding)
uniform float uPad;       // snapshot padding around the card, card units
uniform vec2 uN;
uniform float uA;
uniform float uR;
uniform vec2 uShadow;     // offset step of the flap's soft shadow, card units

const float PI = 3.14159265;

vec2 uvOf(vec2 p) { return (p + uPad) / uSheet; }
bool outside(vec2 uv) { return uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0; }
vec4 sheet(vec2 p) { vec2 uv = uvOf(p); return outside(uv) ? vec4(0.0) : texture2D(uTex, uv); }
vec4 back(vec2 p) { vec2 uv = uvOf(p); return outside(uv) ? vec4(0.0) : texture2D(uBack, uv); }

// The paper itself, from the snapshot's alpha (its soft drop shadow stays below the threshold).
float paper(vec2 p) { return smoothstep(0.55, 0.85, sheet(p).a); }

// The flat, face-down part of the flap at p.
vec4 flatBack(vec2 p) {
  float s = dot(p, uN) - uA;
  return s < 0.0 ? back(p + uN * (PI * uR - 2.0 * s)) : vec4(0.0);
}

vec4 over(vec4 top, vec4 bottom) { return top + bottom * (1.0 - top.a); }

void main() {
  vec2 css = vec2(gl_FragCoord.x, uBuf.y - gl_FragCoord.y) / uDpr;
  vec2 x = (css - uOrigin) / uScale;
  float s = dot(x, uN) - uA;
  vec4 col = vec4(0.0);
  // Shadows only fall on paper: the front, or the photo sheet below, which has the same outline.
  // Past the card's scalloped edge there is nothing for them to land on.
  float below = paper(x);

  if (s < 0.0) {
    col = sheet(x); // the part of the front that has not lifted yet
  } else if (s > uR) {
    // soft shadow of the roll on the photo sheet, only where the roll actually has paper
    float roll = paper(x + uN * (uR * PI * 0.5 - s));
    col = vec4(0.0, 0.0, 0.0, 0.07 * below * roll * (1.0 - smoothstep(0.0, uR + 8.0, s - uR)));
  }

  if (s < uR) {
    float sh = 0.0;
    for (int i = 1; i <= 4; i++) sh += flatBack(x - uShadow * float(i)).a;
    col = over(vec4(0.0, 0.0, 0.0, sh * 0.012 * below), col);
  }

  if (s < 0.0) {
    col = over(flatBack(x), col);
  } else if (s <= uR) {
    // lower half of the roll: the front of the paper, turning away
    float t1 = asin(s / uR);
    col = over(sheet(x + uN * (uR * t1 - s)), col);
    // upper half: the back of the paper, outline included
    col = over(back(x + uN * (uR * (PI - t1) - s)), col);
  }

  gl_FragColor = col;
}
`;

/** Width of each outline layer on the back of the paper, card units. */
const RIM = 2.2;
const GREEN = "#036C30";
const RED = "#E20F14";

/** The back of the paper as it shows when lifted: the cover pattern (white until it has loaded), ringed by an even
 * green outline, then an even red one. The cover is laid out like the card's .bg image: 6 units left, 2 up, 12 bigger. */
function paintBack(front: HTMLCanvasElement, pxPerUnit: number, pad: number, cover: HTMLImageElement | null): HTMLCanvasElement {
  const { width, height } = front;
  const canvas = () => Object.assign(document.createElement("canvas"), { width, height });

  // hard-edged silhouette of the paper, leaving out the snapshot's soft drop shadow
  const shape = canvas();
  const sg = shape.getContext("2d", { willReadFrequently: true })!;
  sg.drawImage(front, 0, 0);
  const img = sg.getImageData(0, 0, width, height);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    d[i] = d[i + 1] = d[i + 2] = 255;
    d[i + 3] = 255 * Math.min(1, Math.max(0, (d[i + 3] / 255 - 0.55) / 0.3));
  }
  sg.putImageData(img, 0, 0);

  const tint = (color: string) => {
    const c = canvas();
    const g = c.getContext("2d")!;
    g.drawImage(shape, 0, 0);
    g.globalCompositeOperation = "source-in";
    g.fillStyle = color;
    g.fillRect(0, 0, width, height);
    return c;
  };

  const out = canvas();
  const g = out.getContext("2d")!;
  // grow a layer evenly in every direction by stamping it round a circle (two rings leave no gaps)
  const grow = (layer: HTMLCanvasElement, radius: number) => {
    for (const r of [radius, radius / 2])
      for (let i = 0; i < 32; i++) g.drawImage(layer, Math.cos((i / 32) * 2 * Math.PI) * r, Math.sin((i / 32) * 2 * Math.PI) * r);
  };
  grow(tint(RED), 2 * RIM * pxPerUnit);
  grow(tint(GREEN), RIM * pxPerUnit);
  if (!cover?.naturalWidth) {
    g.drawImage(shape, 0, 0);
    return out;
  }
  // the cover, cut to the paper's hard edge (its own soft shadow falls outside)
  const paperBack = canvas();
  const pg = paperBack.getContext("2d")!;
  const w = width / pxPerUnit - 2 * pad;
  const h = height / pxPerUnit - 2 * pad;
  pg.drawImage(cover, (pad - 6) * pxPerUnit, (pad - 2) * pxPerUnit, (w + 12) * pxPerUnit, (h + 12) * pxPerUnit);
  pg.globalCompositeOperation = "destination-in";
  pg.drawImage(shape, 0, 0);
  g.drawImage(paperBack, 0, 0);
  return out;
}

export type CurlParams = {
  /** Card top-left in CSS px and CSS px per card unit. */
  origin: { x: number; y: number };
  scale: number;
  /** Unit vector toward the peeled edge, axis offset and roll radius, in card units. */
  n: { x: number; y: number };
  a: number;
  r: number;
};

export class PageCurl {
  private gl: WebGLRenderingContext;
  private loc: Record<string, WebGLUniformLocation | null> = {};
  private sheet = { w: 1, h: 1, pad: 0 };
  private textures: [WebGLTexture, WebGLTexture];
  /** Size the back (white paper + outline) was painted for; it only depends on the card's outline, not its content. */
  private backSize = "";

  private constructor(private canvas: HTMLCanvasElement, gl: WebGLRenderingContext) {
    this.gl = gl;
    const program = gl.createProgram()!;
    for (const [type, src] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]] as const) {
      const shader = gl.createShader(type)!;
      gl.shaderSource(shader, src);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader) ?? "Shader failed to compile");
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program) ?? "Shader failed to link");
    gl.useProgram(program);
    for (const name of ["uTex", "uBack", "uBuf", "uDpr", "uOrigin", "uScale", "uSheet", "uPad", "uN", "uA", "uR", "uShadow"]) this.loc[name] = gl.getUniformLocation(program, name);

    // one triangle that covers the whole canvas
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const aPos = gl.getAttribLocation(program, "aPos");
    gl.enableVertexAttribArray(aPos);
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

    // unit 0: the front snapshot, unit 1: the back of the paper
    this.textures = [0, 1].map((unit) => {
      const tex = gl.createTexture()!;
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      return tex;
    }) as [WebGLTexture, WebGLTexture];
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.uniform1i(this.loc.uTex, 0);
    gl.uniform1i(this.loc.uBack, 1);
    // the flap's soft shadow falls down and a little right
    gl.uniform2f(this.loc.uShadow, 1.2, 3.5);
  }

  /** Null when WebGL is unavailable; the card then opens with a plain crossfade. */
  static create(canvas: HTMLCanvasElement): PageCurl | null {
    const gl = canvas.getContext("webgl", { alpha: true, premultipliedAlpha: true, antialias: false });
    if (!gl) return null;
    try {
      return new PageCurl(canvas, gl);
    } catch (error) {
      console.error(error);
      return null;
    }
  }

  /** Uploads a snapshot of the front. w/h/pad are in card units: the snapshot is the card plus pad on every side.
   * cover is the pattern printed on the back of the paper. */
  setTexture(source: HTMLCanvasElement, w: number, h: number, pad: number, cover: HTMLImageElement | null) {
    const { gl } = this;
    const size = `${source.width}x${source.height} ${cover?.currentSrc}`;
    // painting the back is the costly part (a full-size pixel pass and dozens of canvas copies): do it once per size
    const images = size === this.backSize ? [source] : [source, paintBack(source, source.width / w, pad, cover)];
    // a cover that hadn't loaded yet was painted white: try again next snapshot
    this.backSize = cover?.naturalWidth ? size : "";
    images.forEach((image, unit) => {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, this.textures[unit]);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
    });
    this.sheet = { w, h, pad };
  }

  /** Chrome can drop a WebGL context under GPU memory pressure; nothing draws until it's restored and rebuilt. */
  get lost() {
    return this.gl.isContextLost();
  }

  draw({ origin, scale, n, a, r }: CurlParams) {
    const { gl, canvas, loc } = this;
    const dpr = devicePixelRatio || 1;
    const w = Math.round(canvas.clientWidth * dpr);
    const h = Math.round(canvas.clientHeight * dpr);
    if (canvas.width !== w || canvas.height !== h) Object.assign(canvas, { width: w, height: h });
    gl.viewport(0, 0, w, h);
    gl.uniform2f(loc.uBuf, w, h);
    gl.uniform1f(loc.uDpr, dpr);
    gl.uniform2f(loc.uOrigin, origin.x, origin.y);
    gl.uniform1f(loc.uScale, scale);
    gl.uniform2f(loc.uSheet, this.sheet.w, this.sheet.h);
    gl.uniform1f(loc.uPad, this.sheet.pad);
    gl.uniform2f(loc.uN, n.x, n.y);
    gl.uniform1f(loc.uA, a);
    gl.uniform1f(loc.uR, Math.max(r, 0.5));
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
}
