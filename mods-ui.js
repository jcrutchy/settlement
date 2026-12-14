"use strict";
// The page side of packs (see mods.js): adds a pack's styles, and the Indicators panel, which draws what a pack's script records with Settlement.observe(S, key, value)
// against the pack's static reference trends (its "charts" list in mod.json). A dashed line is the reference, a solid one the model; a reference marked
// "placeholder" is labelled so in the chart.

Settlement.injectStyles = () => { // called once the page is up: every pack's CSS, and the selectors its features.hide hides
    Settlement.styleTexts().forEach(t => { const st = document.createElement("style"); st.textContent = t; document.head.append(st); });
};

function chartSvg(c, S) {
    const W = 320, H = 150, L = 38, R = 8, T = 8, B = 20, log = !!c.log;
    const mod = ((S.obs || {})[c.key] || []).filter(p => !log || p[1] > 0), ref = c.ref && Settlement.reference(c.ref), rp = ref ? ref.points.filter(p => !log || p[1] > 0) : [];
    const all = [...mod, ...rp]; if (!all.length) return `<div class="muted">Nothing recorded yet.</div>`;
    const f = v => log ? Math.log(v) : v, xs = all.map(p => p[0]), ys = all.map(p => f(p[1]));
    const x0 = Math.min(...xs), x1 = Math.max(...xs, x0 + 1e-9), y0 = Math.min(...ys), y1 = Math.max(...ys, y0 + 1e-9), px = x => L + (x - x0) / (x1 - x0) * (W - L - R), py = y => H - B - (f(y) - y0) / (y1 - y0) * (H - T - B);
    const line = (pts, st) => pts.length > 1 ? `<polyline fill="none" ${st} points="${pts.map(p => px(p[0]).toFixed(1) + "," + py(p[1]).toFixed(1)).join(" ")}"/>` : "";
    const lab = v => Math.abs(v) >= 1000 ? v.toExponential(1) : (+v.toPrecision(3)).toString(), vy0 = log ? Math.exp(y0) : y0, vy1 = log ? Math.exp(y1) : y1;
    let err = ""; if (ref && c.key) { const fe = Settlement.fitError(S, c.key, c.ref, { log }); if (fe.n) err = ` · error ${(fe.rmse * 100).toFixed(1)}${log ? "%" : ""} (${fe.n} points)`; }
    return `<svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto;display:block" role="img" aria-label="${esc(c.title || c.key)}">`
        + `<line x1="${L}" y1="${H - B}" x2="${W - R}" y2="${H - B}" stroke="var(--border)"/><line x1="${L}" y1="${T}" x2="${L}" y2="${H - B}" stroke="var(--border)"/>`
        + `<text x="${L - 3}" y="${T + 8}" text-anchor="end" font-size="9" fill="var(--muted)">${lab(vy1)}</text><text x="${L - 3}" y="${H - B}" text-anchor="end" font-size="9" fill="var(--muted)">${lab(vy0)}</text>`
        + `<text x="${L}" y="${H - 6}" font-size="9" fill="var(--muted)">${Math.round(x0)}</text><text x="${W - R}" y="${H - 6}" text-anchor="end" font-size="9" fill="var(--muted)">${Math.round(x1)}</text>`
        + line(rp, 'stroke="var(--muted)" stroke-width="1.5" stroke-dasharray="4 3"') + line(mod, 'stroke="var(--accent)" stroke-width="2"') + `</svg>`
        + `<div class="muted" style="font-size:.75rem">${ref ? `dashed: ${esc(ref.name)}${ref.unit ? " (" + esc(ref.unit) + ")" : ""}${ref.placeholder ? " <strong>placeholder data, not real figures</strong>" : ""}` : "solid: model"}${err}</div>`;
}

function renderIndicators() {
    const el = document.getElementById("ind-body"); if (!el || typeof S === "undefined" || !S) return;
    el.innerHTML = Settlement.charts().map(c => `<div class="ind-chart"><div class="ind-title">${esc(c.title || c.key)}</div>${chartSvg(c, S)}</div>`).join("");
}

Settlement.panel({ id: "indicators", order: 5, title: "Indicators", col: "b", html: `<div id="ind-body"></div>`, when: () => Settlement.charts().length > 0, build: renderIndicators, update: renderIndicators });
