"use strict";
// Filter boxes for the long item lists (jobs, techs, buildings): type to narrow by name or description, or tick "Available now" to keep only what you
// can do right now (its button is enabled). Rows are hidden, never rebuilt, so the game's own refresh is not disturbed; the choice is re-applied after
// every refresh. A list with only a few rows hides its filter bar until there is something to filter.

const LIST_FILTERS = {}; // list id -> { q, now }, kept for this page view only
const LIST_FILTER_MIN = 8;

const filterBar = (listId, withNow) => `<div class="list-filter" data-filter-for="${listId}" hidden><input type="search" placeholder="Filter…" aria-label="Filter" data-filter-q>${withNow ? '<label><input type="checkbox" data-filter-now> Available now</label>' : ""}<span class="filter-count muted"></span></div>`;

function listFilterShow(row, f) { // does this row pass the current filter?
    const words = f.q.toLowerCase().split(/\s+/).filter(Boolean), text = (row.querySelector(".row-info") || row).textContent.toLowerCase();
    if (!words.every(w => text.includes(w))) return false;
    if (f.now) { const b = row.querySelector("button[data-act]"); if (b && b.disabled) return false; }
    return true;
}

function listFilterApply() { // run after every refresh and every keystroke
    if (!document.querySelectorAll) return; // the test stand-in for a page has no selectors
    document.querySelectorAll("[data-filter-for]").forEach(bar => {
        const list = document.getElementById(bar.dataset.filterFor); if (!list) return;
        const f = LIST_FILTERS[bar.dataset.filterFor] || { q: "", now: false }, rows = Array.from(list.children).filter(r => r.classList.contains("row-item"));
        const active = !!(f.q || f.now);
        bar.hidden = rows.length < LIST_FILTER_MIN && !active;
        let shown = 0; rows.forEach(r => { const ok = !active || listFilterShow(r, f); r.hidden = !ok; if (ok) shown++; });
        const c = bar.querySelector(".filter-count"); if (c) c.textContent = active ? (shown ? `${shown} of ${rows.length}` : "No matches") : `${rows.length}`;
    });
}

function bindListFilters() { // one listener serves every filter box
    document.addEventListener("input", e => {
        const t = e.target, bar = t && t.closest ? t.closest("[data-filter-for]") : null; if (!bar) return;
        const id = bar.dataset.filterFor, f = LIST_FILTERS[id] || (LIST_FILTERS[id] = { q: "", now: false });
        if (t.hasAttribute("data-filter-q")) f.q = t.value; else if (t.hasAttribute("data-filter-now")) f.now = t.checked;
        listFilterApply();
    });
}
