"use strict";
// Settlement kernel: the one object every module (and every mod) shares.
//
// All scripts are plain classic scripts loaded in the order listed in modules.json and share one global scope, so there is no import
// machinery: a module defines functions, a mod defines more and subscribes to events. Engine functions take the settlement they act on as
// their first argument (S), so any number of settlements can exist at once: yours, AI neighbours, a test fixture.
//
// Events (listeners get the arguments shown; a listener that throws is logged and skipped, it never breaks the game):
//   "tick"      (S, dt, away)       after each simulation step of the player's settlement (away: part of a long catch-up)
//   "ticked"    (S, dt)             after each live tick is complete (not during a catch-up); your automation runs here
//   "command"   (S, { at, name, args })  a player command was run, at game time "at"
//   "away"      (S, totalSec)       after a catch-up of more than 10 s has been simulated
//   "log"       (S)                 a line was added to S.logs
//   "changed"   (S)                 structure changed (built, researched, adopted...): a full redraw is due
//   "dirty"     (S)                 only numbers changed: a light redraw is due
//   "built"     (S, tile, id)       a building was placed
//   "demolished"(S, tile)           a building was removed
//   "newgame"   (S, options, val)   a fresh run was set up (val(option) gives the chosen value)
//   "load"      (S)                 a saved settlement was loaded and brought up to date
//   "beforeStep"(S, dt)             just before any settlement's simulation step (yours or a neighbour's); "afterStep" (S, dt) just after it
// Settlement.panel({...}) (added by ui-core.js) registers a panel for the page; see the header of ui-core.js.
// Mods add scripts after the core ones in modules.json ("mods"); a mod typically calls Settlement.mod({...}) and Settlement.on(...).
const Settlement = (() => {
    const hooks = {};
    return {
        hooks,
        on(ev, fn) { (hooks[ev] = hooks[ev] || []).push(fn); return fn; },
        off(ev, fn) { hooks[ev] = (hooks[ev] || []).filter(f => f !== fn); },
        emit(ev, ...args) { for (const fn of (hooks[ev] || []).slice()) { try { fn(...args); } catch (e) { console.error(`Settlement: a "${ev}" listener failed`, e); } } },
        // Overrides: a mod can replace or wrap a piece of the simulation. Settlement.override("step", (S, dt, next) => {...}) wraps the built-in step (the override registered last is the outermost): call next(S, dt) to run
        // what was there before (the built-in step, or the override registered earlier), or leave it out to replace it. The engine reaches the overridable pieces through
        // Settlement.run(name, base, ...args); the names are "step" (one simulation step of any settlement) and "flows" (what a settlement makes and uses per second).
        // An override that throws is logged and skipped (the previous layer runs instead, unless it already ran).
        overrides: {},
        override(name, fn) { (this.overrides[name] = this.overrides[name] || []).push(fn); return fn; },
        unoverride(name, fn) { this.overrides[name] = (this.overrides[name] || []).filter(f => f !== fn); },
        run(name, base, ...args) {
            const list = this.overrides[name]; if (!list || !list.length) return base(...args);
            const at = i => i < 0 ? base : (...a) => {
                let ran = false; const next = (...b) => { ran = true; return at(i - 1)(...b); };
                try { return list[i](...a, next); } catch (e) { console.error(`Settlement: an override of "${name}" failed`, e); return ran ? undefined : at(i - 1)(...a); }
            };
            return at(list.length - 1)(...args);
        },
        mods: [], // what each loaded mod registered through Settlement.mod
        mod(info) { this.mods.push(info); return info; },
        start: null // set by main.js; the loader calls it once every script and mod is in
    };
})();
