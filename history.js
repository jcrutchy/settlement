"use strict";
// Stats history: periodic samples of the player's settlement, kept in localStorage for stats.html (the live-charts page).
// Three tiers: 10 s samples for 1 h, then 5 min averages for 24 h, then hourly averages for 14 days.
// Stored in two keys so the 10 s write stays small: HKEY0 holds the 10 s tier alone and is rewritten at every sample (about 450 KB); HKEY holds the two slow tiers and
// is rewritten only when one of them gets a new row (every 5 minutes), when the tab is hidden, or when the columns change. A history from before the split (one key
// with all three tiers) is read as it is and split at the next write.
const HWAR = ["army:soldiers", "army:ships", "war:mine", "war:their", "war:front", "war:fallen", "war:killed", "war:taken", "war:lost", "war:sea"]; // appended to the end of every row: soldiers and warships built, strength of both sides, the front (-1 to +1, mean over the wars with a border), running totals over all wars, and sea control (mean over wars)
const WKEY = "settlement_wars_v1"; // the war records (now and finished) for stats.html, kept apart from the history so they are small and read whole
const HKEY = "settlement_history_v1", HKEY0 = "settlement_history_v1_recent", HEVERY = [30, 12], HCAP = [360, 288, 336], HSTEP = 10000;

let H = null, lastSample = 0;

const histKeys = () => ["pop", "house", "idle", "owned"].concat(G.resources.flatMap(r => [r.id + ":l", r.id + ":p", r.id + ":c"]), G.deposits.map(d => "dep:" + d.id), (G.gauges || []).map(g => "gauge:" + g.id), HWAR);

function ensureHist() {
    const keys = histKeys(), sig = keys.join();
    if (!H) H = readHist();
    if (H && H.seed === S.seed && H.sig !== sig && Array.isArray(H.keys) && H.keys.length < keys.length && H.keys.every((k, i) => k === keys[i])) { // only columns were added at the end (an update): keep what is recorded, with zeros for the new ones
        const pad = keys.length - H.keys.length; H.tiers.forEach(T => T.forEach(row => { for (let i = 0; i < pad; i++) row.push(0); })); H.keys = keys; H.sig = sig; H.slow = true;
    }
    if (!H || H.seed !== S.seed || H.sig !== sig) H = { seed: S.seed, sig, keys, tiers: [[], [], []], n: [0, 0], slow: true };
}

function readHist() { // both keys as one history, or null
    let h = null; try { h = JSON.parse(localStorage.getItem(HKEY)); } catch (e) { h = null; }
    if (!h || !Array.isArray(h.tiers)) return null;
    try { const r = JSON.parse(localStorage.getItem(HKEY0)); if (r && r.seed === h.seed && Array.isArray(r.rows) && (!r.rows.length || r.rows[0].length === h.keys.length + 1)) h.tiers[0] = r.rows; } catch (e) { /* no recent tier: what the slow key holds is all there is */ }
    return h;
}

function persistHist(all) { // the recent tier always; the slow tiers when they changed (or all: the tab is being hidden)
    try {
        localStorage.setItem(HKEY0, JSON.stringify({ seed: H.seed, rows: H.tiers[0] }));
        if (all || H.slow) { localStorage.setItem(HKEY, JSON.stringify({ seed: H.seed, sig: H.sig, keys: H.keys, n: H.n, tiers: [[], H.tiers[1], H.tiers[2]] })); H.slow = false; }
    } catch (e) { /* storage full: stats stop persisting, the game is unaffected */ }
}

function pushTier(i, row) {
    const T = H.tiers[i]; T.push(row); if (T.length > HCAP[i]) T.shift();
    if (i) H.slow = true;
    if (i < 2 && ++H.n[i] % HEVERY[i] === 0) {
        const w = T.slice(-HEVERY[i]);
        pushTier(i + 1, row.map((_, k) => { const v = w.reduce((a, x) => a + x[k], 0) / w.length; return k ? Math.round(v * 100) / 100 : Math.round(v); }));
    }
}

function warSample(S) { // the HWAR columns
    const ws = Object.keys(S.war || {}).map(p => S.war[p]), fronts = ws.filter(w => w.contact), L = (S.rivals || []).map(r => r.ledger || {});
    const tot = k => ws.reduce((n, w) => n + (w[k] || 0), 0) + L.reduce((n, l) => n + (l[k] || 0), 0);
    return [poolPeek(S, "soldiers").n, poolPeek(S, "warships").n, Math.round(ws.reduce((n, w) => n + (w.A || 0), 0)), Math.round(ws.reduce((n, w) => n + (w.D || 0), 0)),
        fronts.length ? Math.round(fronts.reduce((n, w) => n + w.p, 0) / fronts.length * 100) / 100 : 0, tot("fallen"), tot("killed"), tot("taken"), tot("lost"),
        ws.length ? Math.round(ws.reduce((n, w) => n + (w.sea || 0), 0) / ws.length * 100) / 100 : 0];
}

function saveWars(S) { // the war records for the stats page; removed when there is nothing to show
    if (Settlement.activeIds && Settlement.activeIds().length) return;
    const names = {}; (S.rivals || []).forEach((r, i) => names[i + 1] = r.name);
    const cur = Object.keys(S.war || {}).map(p => Object.assign({ pid: +p, name: names[p] || "a neighbour" }, S.war[p])), log = S.warLog || [];
    try { if (cur.length || log.length) localStorage.setItem(WKEY, JSON.stringify({ seed: S.seed, game: Math.round(S.time), cur, log })); else localStorage.removeItem(WKEY); } catch (e) { /* storage full */ }
}

function sampleHist(force) {
    if (Settlement.activeIds && Settlement.activeIds().length) return; // the stats page shows the plain game; a run with mods leaves its history alone
    const now = Date.now();
    if (!force && now - lastSample < HSTEP) return;
    lastSample = now; ensureHist();
    const { R } = flows(S, 1), r2 = x => Math.round(x * 100) / 100;
    pushTier(0, [now, S.pop, housing(S), getIdle(S), ownedCount(S)]
        .concat(G.resources.flatMap(r => [r2(S.res[r.id]), r2(R[r.id].p), r2(R[r.id].c)]), G.deposits.map(d => r2(S.dep[d.id].amt)), (G.gauges || []).map(g => r2(S.gauge[g.id])), warSample(S)));
    saveWars(S);
    persistHist(!!force);
}
