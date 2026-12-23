// GPU finishing pass for the map (WebGL2, no libraries). The 2D canvas is still drawn and still takes the input; this lays a second canvas over it that shows the same picture with moving water,
// bloom on warm lights, slow shafts of sunlight, a miniature-style soft edge and a little grading. Where WebGL2 is missing, or anything fails, the plain map is left as it was.
(() => {
    if (typeof document === "undefined" || typeof requestAnimationFrame !== "function" || typeof WebGL2RenderingContext === "undefined") return;
    const VS = `#version 300 es
    out vec2 uv; void main() { vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); uv = p; gl_Position = vec4(p * 2.0 - 1.0, 0, 1); }`;
    const FS = `#version 300 es
    precision highp float; in vec2 uv; out vec4 o; uniform sampler2D map; uniform vec2 size, cam; uniform float zoom, t;
    float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + 1.0), f.x), f.y); }
    float water(vec3 c) { return smoothstep(1.35, 1.7, c.b / (c.g + 0.01)) * smoothstep(1.55, 1.9, c.g / (c.r + 0.01)) * smoothstep(0.12, 0.22, c.b); }
    void main() {
        vec2 st = vec2(uv.x, 1.0 - uv.y), w = cam + (st - 0.5) * size / zoom, px = 1.0 / size;
        vec3 c = texture(map, st).rgb; float m = water(c), near = smoothstep(3.0, 14.0, zoom);
        if (m > 0.0) { // ripples, taken only where the displaced point is water too, so that the shore does not smear
            vec2 d = (vec2(n(w * 2.3 + t * 0.5), n(w * 2.3 - t * 0.4 + 7.0)) - 0.5) * 0.22 * zoom * px * near;
            vec3 r = texture(map, st + d).rgb; c = mix(c, r, m * water(r));
            float a = n(w * 1.7 + vec2(t * 0.35, t * 0.12)), b = n(w * 3.1 - vec2(t * 0.28, t * 0.4));
            float caust = pow(1.0 - abs(a - b), 9.0), spark = pow(n(w * 7.0 + t * 0.9) * n(w * 5.0 - t * 0.7), 5.0);
            c += m * near * (vec3(0.05, 0.13, 0.16) * caust + vec3(1.0, 0.95, 0.8) * spark * 1.1);
        }
        vec2 q = st - 0.5; float edge = smoothstep(0.3, 0.55, abs(q.y)) * smoothstep(10.0, 40.0, zoom); // soft top and bottom when close: the miniature look
        vec3 glow = vec3(0), soft = vec3(0);
        for (int i = 0; i < 24; i++) {
            float k = float(i), an = k * 2.39996, rd = sqrt(k + 0.5);
            vec2 dir = vec2(cos(an), sin(an)) * rd;
            vec3 s = texture(map, st + dir * px * 3.6).rgb;
            glow += s * smoothstep(0.55, 0.95, dot(s, vec3(0.45, 0.45, 0.1))) * smoothstep(0.02, 0.2, s.r - s.b);
            soft += texture(map, st + dir * px * 0.9).rgb;
        }
        c = mix(c, soft / 24.0, edge) + glow / 24.0 * 1.3;
        float ray = n(vec2((w.x + w.y * 0.6) * 0.09 - t * 0.06, t * 0.03)) * n(vec2((w.x + w.y * 0.6) * 0.23 + t * 0.04, 3.0));
        float lum = dot(c, vec3(0.3, 0.6, 0.1));
        c += vec3(1.0, 0.86, 0.55) * smoothstep(0.25, 0.7, ray) * 0.14 * smoothstep(0.08, 0.4, lum); // none at night
        c = mix(vec3(lum), c, 1.18); c = c * c * (3.0 - 2.0 * c) * 0.3 + c * 0.7; // saturation and a gentle S curve
        c *= 1.0 - 0.42 * smoothstep(0.35, 0.8, length(q));
        o = vec4(c, 1);
    }`;
    const KEY = "settlement.gpufx", calm = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
    let on = !calm; try { const v = localStorage.getItem(KEY); if (v !== null) on = v === "1"; } catch (e) { /* no storage */ }
    let src, cv, gl, U, btn, last = 0, dead = false;
    function setup() {
        cv = document.createElement("canvas"); cv.id = "mapfx"; cv.setAttribute("aria-hidden", "true");
        gl = cv.getContext("webgl2", { antialias: false, alpha: false, powerPreference: "high-performance" });
        if (!gl) throw new Error("no WebGL2");
        const prog = gl.createProgram();
        for (const [type, code] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, FS]]) { const s = gl.createShader(type); gl.shaderSource(s, code); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s)); gl.attachShader(prog, s); }
        gl.linkProgram(prog); if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog));
        gl.useProgram(prog); gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
        for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
        U = {}; for (const k of ["size", "cam", "zoom", "t"]) U[k] = gl.getUniformLocation(prog, k);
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
        if (now - last < 32 || document.hidden) return; last = now;
        try {
            src = document.getElementById("map"); if (!src || !src.width || typeof zoom === "undefined") return;
            if (!cv || cv.previousSibling !== src) { if (cv) cv.remove(); setup(); }
            cv.style.display = on ? "block" : "none";
            const box = src.getBoundingClientRect(); if (!on || box.bottom < 0 || box.top > innerHeight) return;
            if (cv.width !== src.width || cv.height !== src.height) { cv.width = src.width; cv.height = src.height; gl.viewport(0, 0, cv.width, cv.height); }
            cv.style.left = src.offsetLeft + "px"; cv.style.top = src.offsetTop + "px"; cv.style.width = src.offsetWidth + "px"; cv.style.height = src.offsetHeight + "px";
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, src);
            gl.uniform2f(U.size, src.clientWidth, src.clientHeight); gl.uniform2f(U.cam, cam.x, cam.y); gl.uniform1f(U.zoom, zoom); gl.uniform1f(U.t, (now / 1000) % 3600);
            gl.drawArrays(gl.TRIANGLES, 0, 3);
        } catch (e) { dead = true; if (cv) cv.remove(); console.warn("Settlement: GPU map effects are off (" + e.message + ")"); }
    }
    requestAnimationFrame(frame);
})();
