// The picture: strings, bridge, cast plate, dampers. Everything that moves comes from numbers the engine really computes.
//   bins[352]  how loud every pitch in the sounding strings is right now (4 slots per semitone, from A0), without the knock of the hammer
//   own[88]    how loud each struck string is right now
const Harp = (() => {
  const LO = 21, HI = 108, BASS = 41, UNDAMPED = 90;                       // keys 21..40 are the copper bass strings that cross over; the top 19 have no damper
  const clamp = (x, a, b) => x < a ? a : x > b ? b : x, mix = (a, b, t) => a + (b - a) * t;
  const loud = a => a > 1e-5 ? clamp((20 * Math.log10(a) + 64) / 56, 0, 1) : 0;
  // What each piano looks like (engine/settings.js, PIANOS). plate: the cast iron, light and shade from left to right   edge: the light on its rim   board: the sound board, far to near, and the light on it   wood: the bridges and the light on them
  // bar: the struts   pins: the field of tuning pins   dark, bright: bass strings and the others, in the shade and in the light   warm, pale: the same two when they sound   felt: dampers   raised: a damper that is up
  const LOOKS = {
    salamander: {
      plate: ["#8b6a38", "#c09a5b", "#7d5d2f", "#a88348", "#5a4120"], edge: "255,236,196", board: ["#2b1a0e", "#3a2413", "#1a0f08"], sheen: "201,140,74", grain: "255,214,160", wood: ["#5d3b1e", "236,190,128"], bar: ["#d2ab69", "#96733d", "#4b3518"],
      pins: ["#caa362", "#8d6a37", "#6b4e27", "#35250f"], bass: ["150,84,44", "255,190,128"], steel: ["150,154,160", "250,250,246"], hitch: "#e9d3a6", warm: [1, .627, .361], pale: [1, .941, .847], glow: [[1, .667, .361], [1, .925, .808]], felt: 0x8e2430, raised: 0xcaa569,
    },
    steinway: {
      plate: ["#85827f", "#dcd9d3", "#77736f", "#b9b5ae", "#4d4a49"], edge: "255,253,248", board: ["#240d0b", "#43170f", "#160706"], sheen: "214,92,58", grain: "255,176,140", wood: ["#6d2a1a", "255,178,140"], bar: ["#e3e0da", "#94908a", "#43403f"],
      pins: ["#dad7d0", "#908c86", "#676460", "#2d2b2b"], bass: ["150,78,58", "255,186,150"], steel: ["150,158,170", "248,251,255"], hitch: "#f4f1ea", warm: [1, .56, .4], pale: [.93, .965, 1], glow: [[1, .6, .43], [.86, .93, 1]], felt: 0x1f5c4a, raised: 0xdedad2,
    },
  };
  const calm = matchMedia("(prefers-reduced-motion: reduce)");

  return function (plate, live) {
    const P = plate.getContext("2d"), S = [], show = new Float32Array(352), own = new Float32Array(88), lift = new Float32Array(88), hit = new Float64Array(88).fill(-1e9);
    let W = 0, H = 0, cap = 0, kw = 20, unit = 1, last = 0, edge = [], Q = LOOKS.salamander;

    // ── geometry: long bass strings on the left, short treble on the right; their far ends draw the curve of a grand
    function plan() {
      cap = H - clamp(H * .1, 20, 40); unit = clamp(H / 380, .45, 1.7); const top = H * .035; S.length = 0;
      for (let k = LO; k <= HI; k++) {
        const x0 = W * (k - LO + .5) / 88; let x1 = x0, y1;                  // strings are evenly spaced, like the back ends of real keys
        if (k < BASS) { const i = (k - LO) / (BASS - 1 - LO); x1 = x0 + W * mix(.118, .082, i); y1 = cap - (cap - top) * mix(.985, .9, i); }
        else { const t = (k - BASS) / (HI - BASS); y1 = cap - (cap - top) * (.105 + .84 / (1 + (t / .335) ** 2.15)); }
        const n = k < 31 ? 1 : k < BASS ? 2 : 3, gap = n < 2 ? 0 : clamp(kw * (n === 2 ? .2 : .15), 1.3, 5);
        S.push({ k, x0, x1, y1, bass: k < BASS, n, gap, thick: k < BASS ? mix(3, 1.7, (k - LO) / 19) * clamp(kw / 25, .7, 1.4) : mix(1.15, .8, (k - BASS) / 67) });
      }
      edge = []; const T = S.slice(BASS - LO); let j = 0;
      for (let x = -40; x <= W + 60; x += 6) { while (j < T.length - 2 && T[j + 1].x0 < x) j++; const a = T[j], b = T[j + 1], t = clamp((x - a.x0) / (b.x0 - a.x0), 0, 1); edge.push([x, mix(a.y1, b.y1, t)]); }
      for (let r = 0; r < 3; r++) edge = edge.map((p, i) => [p[0], i && i < edge.length - 1 ? (edge[i - 1][1] + 2 * p[1] + edge[i + 1][1]) / 4 : p[1]]);
    }
    function rim(c, d, close) {                                            // the curve pushed outwards by d
      c.beginPath(); edge.forEach(([x, y], i) => { const a = edge[Math.max(0, i - 1)], b = edge[Math.min(edge.length - 1, i + 1)], dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy); c[i ? "lineTo" : "moveTo"](x + dy / l * d, y - dx / l * d); });
      if (close) { c.lineTo(W + 80, H + 10); c.lineTo(-60, H + 10); c.closePath(); }
    }
    const along = (s, q, o = 0) => [mix(s.x0, s.x1, q) + o, mix(cap, s.y1, q)];

    // ── everything that never moves, drawn once per size
    function still() {
      P.clearRect(0, 0, W, H); const u = unit, M = 34 * u;
      P.save(); P.shadowColor = "#000"; P.shadowBlur = 26 * u; P.fillStyle = "#050507"; rim(P, M + 5 * u, true); P.fill(); P.restore();
      let g = P.createLinearGradient(0, 0, W, H); [0, .3, .46, .7, 1].forEach((x, i) => g.addColorStop(x, Q.plate[i])); P.fillStyle = g; rim(P, M, true); P.fill();   // cast plate
      P.strokeStyle = `rgba(${Q.edge},.75)`; P.lineWidth = 1.1; rim(P, M - 1); P.stroke(); P.strokeStyle = "rgba(255,255,255,.16)"; P.lineWidth = 1; rim(P, M + 6 * u); P.stroke();
      P.save(); rim(P, 13 * u, true); P.clip();                            // sound board, lying lower than the plate
      g = P.createLinearGradient(0, 0, 0, H); [0, .55, 1].forEach((x, i) => g.addColorStop(x, Q.board[i])); P.fillStyle = g; P.fillRect(0, 0, W, H);
      g = P.createRadialGradient(W * .24, H * .42, 0, W * .24, H * .42, W * .42); g.addColorStop(0, `rgba(${Q.sheen},.30)`); g.addColorStop(1, `rgba(${Q.sheen},0)`); P.fillStyle = g; P.fillRect(0, 0, W, H);
      P.lineWidth = 1; let r = 7; for (let x = -H; x < W + H; x += 3 + r % 6) { r = r * 73 % 101; P.strokeStyle = `rgba(${r % 2 ? Q.grain : "0,0,0"},${.02 + r % 5 * .011})`; P.beginPath(); P.moveTo(x, H); P.lineTo(x + H * .9, 0); P.stroke(); }
      P.strokeStyle = "rgba(0,0,0,.6)"; P.lineWidth = 16 * u; rim(P, 13 * u); P.stroke(); P.restore();

      const wood = (path, w) => { P.lineCap = "round"; P.strokeStyle = "rgba(0,0,0,.45)"; P.lineWidth = w + 5 * u; P.save(); P.translate(2 * u, 4 * u); path(); P.stroke(); P.restore(); P.strokeStyle = Q.wood[0]; P.lineWidth = w; path(); P.stroke(); P.strokeStyle = `rgba(${Q.wood[1]},.5)`; P.lineWidth = 1.2; P.save(); P.translate(-.5, -w / 2 + 1); path(); P.stroke(); P.restore(); };
      P.save(); P.beginPath(); P.rect(S[BASS - LO].x0 - 14 * u, 0, W, H); P.clip(); wood(() => rim(P, -9 * u), 8 * u); P.restore();                                                          // long bridge
      const bars = [[40, 41], [57, 58], [75, 76], [92, 93]];                                                                                                                             // plate struts between the string sections
      for (const [a, b] of bars) { const A = S[a - LO], B = S[b - LO], x = (A.x0 + B.x0) / 2, w = clamp(kw * .3, 3, 9), tx = a === 40 ? B.x0 - kw * .35 : x, y = B.y1 - 15 * u; P.fillStyle = "rgba(0,0,0,.45)"; P.beginPath(); P.moveTo(x - w / 2 + 3, H); P.lineTo(tx - w * .4 + 5, y + 46 * u); P.lineTo(tx + w * .4 + 6, y + 46 * u); P.lineTo(x + w / 2 + 5, H); P.fill(); g = P.createLinearGradient(x - w / 2, 0, x + w / 2, 0); [0, .35, 1].forEach((x, i) => g.addColorStop(x, Q.bar[i])); P.fillStyle = g; P.beginPath(); P.moveTo(x - w / 2, H); P.lineTo(tx - w * .4, y); P.lineTo(tx + w * .4, y); P.lineTo(x + w / 2, H); P.fill(); }
      const bb = S.slice(0, BASS - LO); wood(() => { P.beginPath(); bb.forEach((s, i) => P[i ? "lineTo" : "moveTo"](...along(s, .925))); }, 8 * u);                                       // bass bridge

      for (const s of [...S.slice(BASS - LO), ...bb]) for (let i = 0; i < s.n; i++) {                                                                                                     // strings: dark core, light catching them in one soft band
        const o = (i - (s.n - 1) / 2) * s.gap, [x0, y0] = along(s, 0, o), [x1, y1] = along(s, 1, o), y2 = H * (.36 + .16 * Math.sin((s.x0 / W + .1) * 3.1)), c = s.bass ? Q.bass : Q.steel;
        g = P.createLinearGradient(0, y1, 0, y0); const m = clamp((y2 - y1) / (y0 - y1), .12, .8), at = (p, k, a) => g.addColorStop(clamp(p, 0, 1), `rgba(${c[k]},${a})`); at(0, 0, .75); at(m - .12, 0, .62); at(m, 1, .95); at(m + .16, 0, .62); at(1, 0, .8);
        P.strokeStyle = "rgba(0,0,0,.4)"; P.lineWidth = s.thick; P.beginPath(); P.moveTo(x0 + 3 * u, y0 + 3); P.lineTo(x1 + 3 * u, y1 + 5); P.stroke(); P.strokeStyle = g; P.beginPath(); P.moveTo(x0, y0); P.lineTo(x1, y1 - 11 * u); P.stroke();
        P.fillStyle = Q.hitch; P.beginPath(); P.arc(x1, y1 - 12 * u, clamp(kw * .06, .9, 2), 0, 7); P.fill();                                                                           // hitch pin
      }
      g = P.createLinearGradient(0, cap, 0, H); [0, .14, .6, 1].forEach((x, i) => g.addColorStop(x, Q.pins[i])); P.fillStyle = "rgba(0,0,0,.5)"; P.fillRect(0, cap - 5, W, 5); P.fillStyle = g; P.fillRect(0, cap, W, H - cap);      // pin field
      const ph = H - cap, pr = clamp(kw * .075, .9, 2.4); for (const s of S) for (let i = 0; i < s.n; i++) { const x = s.x0 + (i - (s.n - 1) / 2) * s.gap * 1.15, y = cap + ph * (.36 + .2 * i + (s.k % 2 ? .08 : 0)); P.strokeStyle = s.bass ? "rgba(214,136,82,.8)" : "rgba(224,226,230,.55)"; P.lineWidth = .8; P.beginPath(); P.moveTo(s.x0 + (i - (s.n - 1) / 2) * s.gap, cap); P.lineTo(x, y); P.stroke(); P.fillStyle = "rgba(0,0,0,.55)"; P.beginPath(); P.arc(x + .8, y + 1.2, pr + .5, 0, 7); P.fill(); P.fillStyle = "#dcdee2"; P.beginPath(); P.arc(x, y, pr, 0, 7); P.fill(); }
    }
    function resize(width, height, keyWidth) {
      if (!width || !height) return; W = width; H = height; kw = keyWidth; const q = Math.min(devicePixelRatio || 1, 2);
      for (const c of [plate, live]) { c.width = Math.round(W * q); c.height = Math.round(H * q); } P.setTransform(plate.width / W, 0, 0, plate.height / H, 0, 0); plate.style.width = W + "px"; plate.style.height = H + "px"; same = false;
      plan(); still();
    }

    // ── one frame. A struck string swings in the real mix of its own partials, slowed down so an eye can follow it.
    // The graphics card does the bending: this file only tells it how loud every string and its partials are, in three calls per picture. Drawn line by line it took 40 times the processor time of the sound itself
    const STEPS = 48, SKINS = 9, swings = new Float32Array(88 * 16), flats = new Float32Array(900 * 10); let gl = null, bend, flat, same = false;
    const HEAD = "#version 300 es\nprecision highp float;", BEND = HEAD + `
      in vec2 p; in vec4 a, b, c, d; uniform vec4 u; uniform vec3 pale, warm; out vec2 edge; out vec4 ink;                                   // p: place along the string, skin and side   a: both ends   b, c: seven partials, number of the string   d: loudness, turn, thickness, copper   u: size of the picture, unit, pixels
      void main() {
        int skin = int(p.y) / 2; float side = mod(p.y, 2.) * 2. - 1., v = d.x, x = 0., slope = 0., w, k, A[7] = float[7](b.x, b.y, b.z, b.w, c.x, c.y, c.z); vec2 along = a.zw - a.xy, out_ = vec2(1, 0);
        if (skin < 3) { for (int n = 0; n < 7; n++) { float e = A[n] * sin(3.14159 * float(n + 1) * p.x); x += e * e; } w = sqrt(x) * (skin == 0 ? 1.25 : skin == 1 ? .8 : .4) + .6; k = v * (skin == 0 ? .1 : skin == 1 ? .14 : .2); x = 0.; }      // the blur a swinging string leaves
        else {
          if (skin == 3) { w = 4.5 * u.z; k = .07 * v; }                                                             // a soft light along it
          else {                                                                                                     // the string itself, and where it was a moment ago
            float ago = float(skin - 4), turn = d.y - ago * .034 * mix(1.5, 3.4, c.w / 87.);
            for (int i = 0; i < 7; i++) { float n = float(i + 1), s = A[i] * cos(6.28319 * n * turn + n * n * .7 + c.w); x += s * sin(3.14159 * n * p.x); slope += s * 3.14159 * n * cos(3.14159 * n * p.x); }
            w = ago > 0. ? .45 : .5 + d.z * .11; k = (ago > 0. ? .3 - ago * .05 : .8) * pow(v, .8);
          }
          vec2 t = normalize(along + vec2(slope, 0)); out_ = vec2(-t.y, t.x);
        }
        float reach = side * (w + 1. / u.w); vec2 at = (a.xy + along * p.x + vec2(x, 0) + out_ * reach) / u.xy; gl_Position = vec4(at.x * 2. - 1., 1. - at.y * 2., 0, 1);
        edge = vec2(reach, w) * u.w; ink = vec4(mix(pale, warm, d.w), 1) * k;
      }`, FLAT = HEAD + `
      in vec2 p; in vec4 a, c; in vec2 b; uniform vec4 u; out vec2 at; out vec2 size; out vec4 ink; out float soft;   // a straight bar from a.xy to a.zw, b.x wide to each side, or a round light in that box
      void main() {
        vec2 along = a.zw - a.xy; float len = length(along), px = 1. / u.w; vec2 t = along / len, n = vec2(-t.y, t.x); at = vec2((p.x - .5) * (len + 2. * px), p.y * (b.x + px)); size = vec2(len / 2., b.x); soft = b.y; ink = c;
        vec2 q = ((a.xy + a.zw) / 2. + t * at.x + n * at.y) / u.xy; gl_Position = vec4(q.x * 2. - 1., 1. - q.y * 2., 0, 1);
      }`;
    function strings() {
      bend = flat = null; gl = live.getContext("webgl2", { antialias: false }); if (!gl) return;                                       // without a graphics card the strings are a still picture; the sound does not need it
      const make = (vertex, fragment, corners, each) => {
        const g = gl.createProgram(); for (const [kind, code] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, HEAD + fragment]]) { const s = gl.createShader(kind); gl.shaderSource(s, code); gl.compileShader(s); gl.attachShader(g, s); }
        gl.linkProgram(g); if (!gl.getProgramParameter(g, gl.LINK_STATUS) && !gl.isContextLost()) console.error(gl.getProgramInfoLog(g)); const array = gl.createVertexArray(), data = gl.createBuffer(); gl.bindVertexArray(array);
        gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(corners), gl.STATIC_DRAW); const p = gl.getAttribLocation(g, "p"); gl.enableVertexAttribArray(p); gl.vertexAttribPointer(p, 2, gl.FLOAT, false, 0, 0);
        const width = each.reduce((s, x) => s + x[1], 0); gl.bindBuffer(gl.ARRAY_BUFFER, data); let o = 0; for (const [name, n] of each) { const q = gl.getAttribLocation(g, name); gl.enableVertexAttribArray(q); gl.vertexAttribPointer(q, n, gl.FLOAT, false, width * 4, o * 4); gl.vertexAttribDivisor(q, 1); o += n; }
        const [u, pale, warm] = ["u", "pale", "warm"].map(x => gl.getUniformLocation(g, x)); return { corners: corners.length / 2, width, fill(from, n) { gl.bindBuffer(gl.ARRAY_BUFFER, data); gl.bufferData(gl.ARRAY_BUFFER, from.subarray(0, n * width), gl.STREAM_DRAW); }, use() { gl.useProgram(g); gl.bindVertexArray(array); gl.uniform4f(u, W, H, unit, live.width / W); if (pale) { gl.uniform3fv(pale, Q.pale); gl.uniform3fv(warm, Q.warm); } } };
      };
      const strip = []; for (let s = 0; s < SKINS; s++) for (let q = 0; q <= STEPS; q++) { if (!q && s) strip.push(0, 2 * s); strip.push(q / STEPS, 2 * s, q / STEPS, 2 * s + 1); if (q === STEPS && s < SKINS - 1) strip.push(1, 2 * s + 1); }        // one ribbon per skin, joined by corners without area
      bend = make(BEND, "in vec2 edge; in vec4 ink; out vec4 o; void main() { o = ink * clamp(edge.y - abs(edge.x) + .5, 0., 1.); }", strip, [["a", 4], ["b", 4], ["c", 4], ["d", 4]]);
      flat = make(FLAT, "in vec2 at; in vec2 size; in vec4 ink; in float soft; uniform vec4 u; out vec4 o; void main() { vec2 e = clamp((size - abs(at)) * u.w + .5, 0., 1.); float r = length(at / size); o = ink * (soft > .5 ? r < .35 ? mix(1., .32, r / .35) : max(0., .32 * (1. - r) / .65) : e.x * e.y); }", [0, -1, 1, -1, 0, 1, 1, 1], [["a", 4], ["b", 2], ["c", 4]]);
      gl.enable(gl.BLEND); same = false;
    }
    function card() { try { strings(); } catch (e) { gl = bend = flat = null; console.warn("Strings", e.message); } }                 // a graphics card that gives up halfway counts as none: the window must open all the same
    live.addEventListener("webglcontextlost", e => e.preventDefault()); live.addEventListener("webglcontextrestored", card);

    const A = new Float32Array(8), near = i => { let m = 0; for (let j = i - 1; j <= i + 1; j++) if (j >= 0 && j < 352 && show[j] > m) m = show[j]; return m; };
    function draw(now, st) {                                               // st: { bins, own, down(k), pedal, still, glow }. glow: 0 only the struck strings, 1 normal, 2 the overtones as bright as they get. Tells whether anything moved
      if (!W || !flat || gl.isContextLost()) return false; const t = now / 1000, dt = Math.min(.1, (now - last) / 1000), slow = Math.min(1, dt * 13); last = now; let n = 0, m = 0, moved = false;
      for (let i = 0; i < 352; i++) { const h = loud(st.bins[i]); show[i] += (h - show[i]) * (h > show[i] ? .8 : slow); }
      for (let i = 0; i < 88; i++) { const h = loud(st.own[i]); own[i] += (h - own[i]) * (h > own[i] ? .9 : slow); }
      const F = flats, bar = (x0, y0, x1, y1, w, soft, c, k, a = k) => { const q = 10 * m++; F[q] = x0; F[q + 1] = y0; F[q + 2] = x1; F[q + 3] = y1; F[q + 4] = w; F[q + 5] = soft; F[q + 6] = c[0] * k; F[q + 7] = c[1] * k; F[q + 8] = c[2] * k; F[q + 9] = a; }, light = (x, y, r, c, k) => bar(x, y - r, x, y + r, r, 1, c, k);
      for (const s of S) {
        const i = s.k - LO, r = near(4 * i + 2), v = own[i]; if (st.still || (r < .05 && v < .04)) continue; const x0 = s.x0, y0 = cap, x1 = s.x1, y1 = s.y1;
        const lit = v < .04 ? Math.min(1, .85 * st.glow * r ** (st.glow > 1 ? 2.5 - st.glow / 2 : 2)) : .5 * r * r;
        if (r > .05 && lit > 0) for (let j = 0; j < s.n; j++) { const o = (j - (s.n - 1) / 2) * s.gap; bar(x0 + o, y0, x1 + o, y1, (s.thick + .5) / 2, 0, s.bass ? Q.warm : Q.pale, lit); }          // a pitch in this string's place is sounding
        if (v < .04) continue;
        const amp = (calm.matches ? .25 : 1) * Math.min(kw * .95, 26) * mix(1.25, .7, i / 87) * v ** 1.4 * clamp((y0 - y1) / 60, .5, 1.2) * 1.35; let sum = .001;
        for (let q = 1; q < 8; q++) { A[q] = near(Math.round((i + 12 * Math.log2(q)) * 4 + 2)) ** 2 / q ** .7; sum += A[q]; } for (let q = 1; q < 8; q++) A[q] *= amp / sum;
        swings.set([x0, y0, x1, y1, A[1], A[2], A[3], A[4], A[5], A[6], A[7], i, v, mix(1.5, 3.4, i / 87) * t % 1, s.thick * 2, +s.bass], 16 * n++);
        light(x1, y1 - 14 * unit, (34 + 50 * v) * unit, Q.glow[s.bass ? 0 : 1], .16 * v);                                                                                                                       // light spilling on the plate and lacquer
      }
      const y = cap - 20 * unit; for (let i = 0; i < 88; i++) { const a = 1 - (now - hit[i]) / 170; if (a > 0 && a <= 1 && !st.still) light(S[i].x0, y, (14 + 26 * (1 - a)) * unit, Q.glow[1], a * a); }
      const bright = m, dw = clamp(kw * .5, 5, 17), dh = 17 * unit, dy = cap - 34 * unit, block = (x, y, w, h, hex, a = 1) => bar(x + w / 2, y, x + w / 2, y + h, w / 2, 0, [hex >> 16, hex >> 8 & 255, hex & 255], a / 255, a);
      for (let k = LO; k < UNDAMPED; k++) {                                                                                                                                                                      // dampers: rest on the strings, lift with the key or the pedal, also while the strings stand still
        const i = k - LO, up = st.pedal || st.down(k) ? 1 : 0; if (lift[i] !== up) { moved = true; lift[i] += (up - lift[i]) * Math.min(1, Math.min(dt, .02) * (up ? 34 : 22)); if (Math.abs(up - lift[i]) < .004) lift[i] = up; }
        const e = lift[i], x = S[i].x0 + (S[i].x1 - S[i].x0) * .09 - dw / 2, yy = dy - 9 * e * unit;
        block(x + 2 + 3 * e, dy + 3 + 5 * e, dw, dh, 0, .6 - .3 * e); block(x + 1, yy + dh - 3 * unit, dw - 2, 3 * unit, e > .5 ? Q.raised : Q.felt); block(x, yy, dw, dh - 3 * unit, 0x131317); block(x, yy, dw, 1.4, e > .5 ? 0xa9abb6 : 0x50525c);
      }
      const busy = n > 0 || bright > 0 || moved; if (!busy && same) return false; same = !busy;                    // the same picture again: leave it on the screen
      gl.viewport(0, 0, live.width, live.height); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); flat.fill(flats, m); gl.blendFunc(gl.ONE, gl.ONE);
      if (n) { bend.fill(swings, n); bend.use(); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, bend.corners, n); }
      flat.use(); if (bright) gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, bright); flat.fill(flats.subarray(10 * bright), m - bright); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, m - bright);
      return busy;
    }
    card(); return { resize, draw, look(name) { if (Q === LOOKS[name]) return; Q = LOOKS[name]; same = false; if (W && H) still(); }, strike: k => { if (k >= LO && k <= HI) hit[k - LO] = performance.now(); } };
  };
})();
