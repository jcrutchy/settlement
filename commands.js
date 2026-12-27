"use strict";
// Commands: the only way a player changes the game. No page code here, so the same list serves the page, a worker or a server.
// A command is queued, then run between two simulation ticks, never inside one. Listeners to "command" (S, { at, name, args }) see each one with
// the game time it ran at; the same seed and the same commands at the same times give the same game (tests/replay.js).

const ACTIONS = {
    gather: (S, id) => gather(S, id),
    research: (S, id) => research(S, id),
    togglePolicy: (S, id) => togglePolicy(S, id),
    build: (S, id) => build(S, id),
    adjustJob: (S, id, d) => adjustJob(S, id, d),
    buildBoat: S => buildBoat(S),
    claimAt: (S, x, y) => claimAt(S, x, y),
    expedition: (S, x, y, town) => expedition(S, x, y, !!town),
    buildRoad: (S, x, y) => buildRoad(S, x, y),
    moveBuilding: (S, from, to) => moveBuilding(S, from, to),
    demolish: (S, key) => demolish(S, key),
    buildUnit: (S, pool) => buildUnit(S, pool),
    disbandUnit: (S, pool) => disbandUnit(S, pool),
    declareWar: (S, pid) => declareWar(S, pid),
    proposePeace: (S, pid) => proposePeace(S, pid),
    acceptPeace: (S, pid) => acceptPeace(S, pid),
    humanTrade: (S, pid, give, get, qty) => humanTrade(S, pid, give, get, qty),
    acceptOffer: (S, id) => acceptOffer(S, id),
    declineOffer: (S, id) => declineOffer(S, id),
    addRival: S => { if (!addRival(S)) log(S, "There's no room to settle another neighbour."); },
    setAiLevel: (S, v) => setAiLevel(S, v),
    setAiSpread: (S, v) => setAiSpread(S, v),
    setAuto: (S, key, on) => { S.auto = S.auto || {}; S.auto[key] = !!on; S.rev++; },
    setAutoOrder: (S, order) => { S.autoOrder = order; S.rev++; },
    setAutoFocus: (S, id, v) => { S.autoFocus = S.autoFocus || {}; S.autoFocus[id] = v; S.rev++; },
    setAutoExpand: (S, v) => { S.autoExpand = v; S.rev++; }
};

function queueCommand(S, name, args = []) {
    if (!Object.prototype.hasOwnProperty.call(ACTIONS, name)) throw new Error("unknown action: " + name);
    RUN(S).queue.push({ name, args: JSON.parse(JSON.stringify(args)) });
}

function runCommands(S) { // runs what is waiting, in order; returns what the last one returned
    const q = RUN(S).queue; let r;
    while (q.length) {
        const c = q.shift(), at = S.time;
        try { r = ACTIONS[c.name](S, ...c.args); Settlement.emit("command", S, { at, name: c.name, args: c.args }); }
        catch (e) { console.error(`Settlement: the command "${c.name}" failed`, e); }
    }
    return r;
}
