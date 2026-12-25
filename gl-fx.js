// GPU finishing pass for the map (WebGL2, no libraries). The 2D canvas is still drawn and still takes the input; this lays a second canvas over it that shows the same picture with moving water,
// bloom on warm lights, slow shafts of sunlight, a miniature-style soft edge and a little grading. Where WebGL2 is missing, or anything fails, the plain map is left as it was.
(() => {
    if (typeof document === "undefined" || typeof requestAnimationFrame !== "function" || typeof WebGL2RenderingContext === "undefined") return;
    const VS = `#version 300 es
    out vec2 uv; void main() { vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); uv = p; gl_Position = vec4(p * 2.0 - 1.0, 0, 1); }`;
    const FS = `#version 300 es
    precision highp float; in vec2 uv; out vec4 o; uniform sampler2D map, tiles, air; uniform vec2 size, cam, org, dim; uniform float zoom, t; uniform vec4 works[8];
    float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + 1.0), f.x), f.y); }
    float water(vec3 c) { return smoothstep(1.35, 1.7, c.b / (c.g + 0.01)) * smoothstep(1.55, 1.9, c.g / (c.r + 0.01)) * smoothstep(0.12, 0.22, c.b); }
    void main() {
        vec2 st = vec2(uv.x, 1.0 - uv.y), w = cam + (st - 0.5) * size / zoom, px = 1.0 / size;
        vec3 c = texture(map, st).rgb; float m = water(c), near = smoothstep(3.0, 14.0, zoom);
        float wet = m; // water is left out of the soft edge below, which blurs the unprocessed picture
        if (dim.x > 0.0) { // tiles: r = water, g = distance to land (6 tiles = 1), b = land that can have a beach
            vec2 wob = vec2(n(w * 2.1), n(w * 2.1 + 19.0)) - 0.5;
            vec4 T = texture(tiles, (w + wob * 0.34 - org) / dim);
            float lum0 = dot(c, vec3(0.3, 0.6, 0.1));
            float sandy = m < 0.5 ? smoothstep(0.05, 0.22, T.r + (n(w * 2.7) - 0.5) * 0.12) * smoothstep(0.45, 0.8, T.b / max(1.0 - T.r, 0.05)) * max(step(c.r * 1.02, c.g) * step(c.b, c.g), step(c.g, c.r) * step(c.b, c.g * 0.85)) * smoothstep(0.13, 0.22, lum0) : 0.0;
            if (sandy > 0.0) { // dry sand with grain, darker and wet towards the water
                vec3 sand = vec3(0.85, 0.77, 0.58) * (0.9 + 0.16 * n(w * 9.0) + 0.1 * h(floor(w * 38.0)));
                sand = mix(sand, sand * vec3(0.62, 0.6, 0.58), smoothstep(0.34, 0.5, T.r + 0.03 * sin(t * 1.3 + wob.x * 9.0)));
                c = mix(c, sand * clamp(lum0 / 0.34, 0.2, 1.1), sandy);
            }
            // lamplight shifts the colour of water, so where the tiles say water anything still bluish counts
            float sea = max(m * smoothstep(0.3, 0.55, T.r), smoothstep(0.45, 0.6, T.r) * smoothstep(1.03, 1.15, c.b / (max(c.r, c.g) + 0.01)) * (1.0 - smoothstep(0.5, 0.65, lum0)));
            wet = max(wet, sea);
            if (sea > 0.0) {
                float d = max(T.g * 6.0 + (n(w * 0.7) - 0.5) * 0.8, 0.0), deep = smoothstep(0.6, 4.5, d);
                vec2 p = w + wob * 0.8, slope = vec2(0); float height = 0.0, amp = 1.0;
                vec2 dirs[4] = vec2[](vec2(0.9, 0.44), vec2(0.55, 0.83), vec2(0.99, -0.12), vec2(0.2, 0.98));
                for (int i = 0; i < 4; i++) { // swell: longer waves first, each rougher than a plain sine
                    float f = 1.4 * pow(1.85, float(i)), ph = dot(p, dirs[i]) * f - t * sqrt(f) * 1.1 + n(p * 0.6 + float(i) * 5.0) * 3.5;
                    height += sin(ph) * amp; slope += dirs[i] * cos(ph) * amp; amp *= 0.62;
                }
                vec3 water = mix(vec3(0.13, 0.55, 0.56), vec3(0.04, 0.27, 0.45), smoothstep(0.1, 1.8, d));
                water = mix(water, vec3(0.015, 0.11, 0.24), deep);
                water *= 1.0 + slope.x * 0.19 + slope.y * 0.13 + height * 0.05;
                water += vec3(1.0, 0.95, 0.82) * pow(max(0.0, slope.x * 0.35 + slope.y * 0.25), 6.0) * n(w * 9.0 + t) * 1.5 * near;
                float surf = 1.0 - smoothstep(0.5, 0.98, T.r), lace = n(w * 8.0 + vec2(t * 0.4, -t * 0.3));
                float foam = smoothstep(0.75, 0.98, surf + (lace - 0.5) * 0.35) + smoothstep(0.82, 1.0, sin(surf * 11.0 + t * 1.8 + wob.y * 5.0)) * surf * smoothstep(0.35, 0.65, lace); // the lapping edge and the lines rolling in
                float caps = smoothstep(1.5, 2.1, height) * smoothstep(0.6, 0.8, n(w * 5.0 - t * 0.5)) * deep * 0.6;
                water = mix(water, vec3(0.93, 0.97, 0.98), clamp(foam + caps, 0.0, 1.0) * mix(0.35, 0.92, near));
                c = mix(c, water * clamp(lum0 / (0.25 + max(c.r - c.b * 0.35, 0.0) * 1.4), 0.16, 1.15) + vec3(1.0, 0.65, 0.25) * max(c.r - c.b * 0.35, 0.0) * 0.55, sea);
            }
        }
        vec2 q = st - 0.5; float edge = smoothstep(0.3, 0.55, abs(q.y)) * smoothstep(10.0, 40.0, zoom); // soft top and bottom when close: the miniature look
        vec3 glow = vec3(0), soft = vec3(0);
        for (int i = 0; i < 12; i++) {
            float k = float(i), an = k * 2.39996, rd = sqrt(k * 2.0 + 1.0);
            vec2 dir = vec2(cos(an), sin(an)) * rd;
            vec3 s = texture(map, st + dir * px * 3.6).rgb;
            glow += s * smoothstep(0.55, 0.95, dot(s, vec3(0.45, 0.45, 0.1))) * smoothstep(0.02, 0.2, s.r - s.b);
            soft += texture(map, st + dir * px * 0.9).rgb;
        }
        c = mix(c, soft / 12.0, edge * (1.0 - wet)) + glow / 12.0 * 1.3;
        float ray = n(vec2((w.x + w.y * 0.6) * 0.09 - t * 0.06, t * 0.03)) * n(vec2((w.x + w.y * 0.6) * 0.23 + t * 0.04, 3.0));
        float lum = dot(c, vec3(0.3, 0.6, 0.1));
        c += vec3(1.0, 0.86, 0.55) * smoothstep(0.25, 0.7, ray) * 0.14 * smoothstep(0.08, 0.4, lum); // none at night
        c = mix(vec3(lum), c, 1.18); c = c * c * (3.0 - 2.0 * c) * 0.3 + c * 0.7; // saturation and a gentle S curve
        if (dim.x > 0.0) { // smoke: the pollution field, torn and carried downwind by two layers of noise
            vec2 wind = vec2(t * 0.22, t * 0.06), curl = vec2(n(w * 0.8 - wind), n(w * 0.8 - wind + 31.0)) - 0.5;
            float dense = texture(air, (w + curl * 1.6 - org) / dim).r;
            if (dense > 0.0) {
                float puff = n(w * 1.3 - wind * 2.0 + curl) * 0.65 + n(w * 3.7 - wind * 4.0) * 0.35;
                float a = clamp(dense * smoothstep(0.15, 0.7, puff) * 1.9, 0.0, 0.75);
                c = mix(c, mix(vec3(0.24, 0.19, 0.15), vec3(0.62, 0.55, 0.45), puff) * clamp(lum * 1.8, 0.25, 1.0), a);
            }
        }
        for (int i = 0; i < 8; i++) { // Great Works: finished ones stand in a column of light with rising motes; the site throws sparks
            vec4 k = works[i]; if (k.z <= 0.0) continue;
            vec2 d = (w - k.xy) * zoom; float r = max(zoom * 0.6, 10.0);
            float up = smoothstep(r * 0.3, -r * 0.3, d.y), beam = exp(-pow(d.x / (r * 0.35), 2.0)) * up * exp(d.y / (r * 6.0)), halo = exp(-dot(d, d) / (r * r * 1.5));
            float motes = step(0.975, h(floor(vec2(d.x / 2.0, (d.y + t * 24.0) / 2.0)))) * exp(-pow(d.x / r, 2.0)) * smoothstep(-r * 3.0, 0.0, d.y) * step(d.y, r * 0.4);
            if (k.z > 1.5) c += vec3(1.0, 0.8, 0.4) * (beam * (0.35 + 0.1 * sin(t * 1.7 + k.x)) + halo * 0.22 + motes * 0.8);
            else c += vec3(1.0, 0.6, 0.2) * (motes * (0.6 + k.w) + halo * (0.08 + 0.06 * sin(t * 9.0)));
        }
        c *= 1.0 - 0.42 * smoothstep(0.35, 0.8, length(q));
        o = vec4(c, 1);
    }`;
    const KEY = "settlement.gpufx", calm = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
    let on = !calm; try { const v = localStorage.getItem(KEY); if (v !== null) on = v === "1"; } catch (e) { /* no storage */ }
    let src, cv, gl, U, btn, last = 0, dead = false;
    const QUALITY = [[1, 32], [0.7, 40], [0.5, 66], [0.4, 100]]; // [resolution, ms between frames]: steps down while the page cannot keep up
    let sent, sentCv, level = 0, gap = 16, tick = 0, since = 0;
    let key = "", airKey = "";
    function sendAir(x0, y0, cols, rows) { // smoke over the same window of tiles, sent when the field or the window changes
        const p = typeof pollution === "function" ? pollution(S) : null, k = [x0, y0, cols, rows, p && p.key, S.seed].join(); if (k === airKey) return; airKey = k;
        const data = new Uint8Array(cols * rows * 4);
        if (p) for (const at in p.at) { const i = at.indexOf(","), x = +at.slice(0, i) - x0, y = +at.slice(i + 1) - y0; if (x >= 0 && y >= 0 && x < cols && y < rows) data[(y * cols + x) * 4] = Math.round(255 * p.at[at]); }
        gl.activeTexture(gl.TEXTURE2); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, cols, rows, 0, gl.RGBA, gl.UNSIGNED_BYTE, data); gl.activeTexture(gl.TEXTURE0);
    }
    function sendWorks() {
        const v = new Float32Array(32), w = S.works; let n = 0;
        const put = (at, kind, frac) => { if (n < 8) { const [x, y] = at.split(",").map(Number); v.set([x + 0.5, y + 0.5, kind, frac], n++ * 4); } };
        if (w) { for (const id in w.done) if (!w.site || w.site.id !== id) put(w.done[id], 2, 1); if (w.site) put(w.site.key, 1, workProgress(S, w.site)); }
        gl.uniform4fv(U.works, v);
    }
    function sendTiles(w, h) { // the land and water around the view, sent again only when the view has moved some tiles or the world has changed
        const x0 = (Math.floor((cam.x - w / zoom / 2) / 8) - 1) * 8, y0 = (Math.floor((cam.y - h / zoom / 2) / 8) - 1) * 8, cols = Math.ceil(w / zoom / 8 + 3) * 8, rows = Math.ceil(h / zoom / 8 + 3) * 8;
        if (cols > 320 || rows > 320) { gl.uniform2f(U.dim, 0, 0); window.gpuSmoke = false; return; } // too far out to be worth it
        gl.uniform2f(U.org, x0, y0); gl.uniform2f(U.dim, cols, rows); sendAir(x0, y0, cols, rows); window.gpuSmoke = true;
        let probe = ""; for (let i = 0; i < 12; i++) probe += terrainAt(x0 + (i * 37) % cols, y0 + (i * 23) % rows)[0]; // a new game at the same place
        const k = [x0, y0, cols, rows, probe].join(); if (k === key) return; key = k;
        const data = new Uint8Array(cols * rows * 4), dist = new Float32Array(cols * rows);
        for (let y = 0, i = 0; y < rows; y++) for (let x = 0; x < cols; x++, i++) {
            const id = terrainAt(x0 + x, y0 + y), wet = !!TD[id].water;
            data[i * 4] = wet ? 255 : 0; data[i * 4 + 2] = wet || id === "forest" || id === "hills" ? 0 : 255; data[i * 4 + 3] = 255; dist[i] = wet ? 99 : 0;
        }
        const near = (i, j, c) => { if (dist[j] + c < dist[i]) dist[i] = dist[j] + c; };
        for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) { const i = y * cols + x; if (x) near(i, i - 1, 1); if (y) { near(i, i - cols, 1); if (x) near(i, i - cols - 1, 1.41); if (x < cols - 1) near(i, i - cols + 1, 1.41); } }
        for (let y = rows - 1; y >= 0; y--) for (let x = cols - 1; x >= 0; x--) { const i = y * cols + x; if (x < cols - 1) near(i, i + 1, 1); if (y < rows - 1) { near(i, i + cols, 1); if (x) near(i, i + cols - 1, 1.41); if (x < cols - 1) near(i, i + cols + 1, 1.41); } }
        for (let i = 0; i < dist.length; i++) data[i * 4 + 1] = Math.min(255, Math.max(0, dist[i] - 1) * 42);
        gl.activeTexture(gl.TEXTURE1); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, cols, rows, 0, gl.RGBA, gl.UNSIGNED_BYTE, data); gl.activeTexture(gl.TEXTURE0);
    }
    function setup() {
        cv = document.createElement("canvas"); cv.id = "mapfx"; cv.setAttribute("aria-hidden", "true");
        gl = cv.getContext("webgl2", { antialias: false, alpha: false, powerPreference: "high-performance" });
        if (!gl) throw new Error("no WebGL2");
        const prog = gl.createProgram();
        for (const [type, code] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, FS]]) { const s = gl.createShader(type); gl.shaderSource(s, code); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); gl.attachShader(prog, s); }
        gl.linkProgram(prog); if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
        gl.useProgram(prog); gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
        for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
        U = {}; for (const k of ["size", "cam", "zoom", "t", "org", "dim", "tiles", "air", "works"]) U[k] = gl.getUniformLocation(prog, k);
        gl.uniform1i(U.tiles, 1); gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
        for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
        gl.uniform1i(U.air, 2); gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
        for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
        gl.activeTexture(gl.TEXTURE0); key = ""; airKey = "";
        cv.addEventListener("webglcontextlost", () => { cv.remove(); cv = null; }); // built again on a later frame
        src.after(cv);
        if (!btn) {
            const bar = src.parentNode.querySelector(".mapbtns"); if (!bar) return;
            btn = document.createElement("button"); btn.textContent = "✨"; btn.title = "GPU effects on the map"; bar.append(btn);
            const show = () => btn.setAttribute("aria-pressed", String(on));
            btn.onclick = () => { on = !on; show(); try { localStorage.setItem(KEY, on ? "1" : "0"); } catch (e) { /* no storage */ } }; show();
        }
    }
    function frame(now) {
        if (dead) return;
        requestAnimationFrame(frame);
        if (document.hidden) { tick = 0; return; }
        if (tick && on) { // judged every couple of seconds: step down while slow, and give up (for this visit only) if even the lowest step crawls
            gap += (Math.min(now - tick, 500) - gap) * 0.2; since += now - tick;
            if (since > 2000) { since = 0; if (gap > 34 && level < QUALITY.length - 1) { level++; gap = 16; } else if (gap > 120) { on = false; if (btn) btn.setAttribute("aria-pressed", "false"); } }
        }
        tick = now;
        if (now - last < QUALITY[level][1]) return; last = now;
        try {
            src = document.getElementById("map"); if (!src || !src.width || typeof zoom === "undefined") return;
            if (!cv || cv.previousSibling !== src) { if (cv) cv.remove(); setup(); }
            cv.style.display = on ? "block" : "none"; if (!on) window.gpuSmoke = false;
            const box = src.getBoundingClientRect(); if (!on || box.bottom < 0 || box.top > innerHeight) return;
            const cw = Math.round(src.width * QUALITY[level][0]), ch = Math.round(src.height * QUALITY[level][0]); if (cv.width !== cw || cv.height !== ch) { cv.width = cw; cv.height = ch; gl.viewport(0, 0, cv.width, cv.height); }
            cv.style.left = src.offsetLeft + "px"; cv.style.top = src.offsetTop + "px"; cv.style.width = src.offsetWidth + "px"; cv.style.height = src.offsetHeight + "px";
            if (sent !== window.mapDrawn || sentCv !== cv) { sent = window.mapDrawn; sentCv = cv; gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, src); }
            gl.uniform2f(U.size, src.clientWidth, src.clientHeight); gl.uniform2f(U.cam, cam.x, cam.y); gl.uniform1f(U.zoom, zoom); gl.uniform1f(U.t, (now / 1000) % 3600);
            sendTiles(src.clientWidth, src.clientHeight); if (typeof S !== "undefined" && S) sendWorks();
            gl.drawArrays(gl.TRIANGLES, 0, 3);
        } catch (e) { dead = true; window.gpuSmoke = false; if (cv) cv.remove(); console.warn("Settlement: GPU map effects are off (" + e.message + ")"); }
    }
    requestAnimationFrame(frame);
})();
