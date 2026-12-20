// Phones: turn a page's cards into swipeable panels with tabs on top.
// Uses native horizontal scrolling with scroll-snap, so the swipe follows the
// finger and works with any input. Each panel scrolls vertically on its own and
// fits between the top bar and the tab bar, so the page doesn't grow forever.
// Wider screens keep the side-by-side layout and none of this runs.
(function () {
    'use strict';

    const MOBILE = window.matchMedia('(max-width: 759px)');
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

    function init(layout) {
        const panels = Array.prototype.slice.call(layout.querySelectorAll('[data-swipe-label]'));
        if (panels.length < 2) return;

        const storeKey = 'studentTools:swipe:' + location.pathname;
        const tabs = document.createElement('div');
        tabs.className = 'swipe-tabs';
        tabs.setAttribute('role', 'tablist');
        tabs.setAttribute('aria-label', 'Sections');

        const buttons = panels.map(function (panel, i) {
            if (!panel.id) panel.id = 'swipe-panel-' + i;
            const b = document.createElement('button');
            b.type = 'button';
            b.setAttribute('role', 'tab');
            b.setAttribute('aria-controls', panel.id);
            b.textContent = panel.getAttribute('data-swipe-label');
            b.addEventListener('click', function () { go(i, true); });
            b.addEventListener('keydown', function (e) {
                let j = null;
                if (e.key === 'ArrowRight') j = Math.min(panels.length - 1, i + 1);
                if (e.key === 'ArrowLeft') j = Math.max(0, i - 1);
                if (j !== null) { e.preventDefault(); go(j, true); buttons[j].focus(); }
            });
            tabs.appendChild(b);
            return b;
        });
        tabs.hidden = true;
        layout.parentNode.insertBefore(tabs, layout);

        let current = -1;
        let on = false;
        let lockUntil = 0;   // ignore scroll events while a tab tap glides to its panel

        function setActive(i) {
            if (i === current) return;
            current = i;
            buttons.forEach(function (b, k) {
                b.setAttribute('aria-selected', k === i ? 'true' : 'false');
                b.tabIndex = k === i ? 0 : -1;
            });
            const active = buttons[i];
            // Keep the active tab visible if the tab strip itself scrolls.
            tabs.scrollTo({ left: active.offsetLeft - (tabs.clientWidth - active.offsetWidth) / 2, behavior: 'auto' });
            try { sessionStorage.setItem(storeKey, String(i)); } catch (e) { /* ignore */ }
        }

        function go(i, animate) {
            const panel = panels[i];
            if (animate && !reduceMotion.matches) lockUntil = Date.now() + 500;
            const pad = parseFloat(getComputedStyle(layout).paddingLeft) || 0;
            layout.scrollTo({
                left: panel.offsetLeft - layout.offsetLeft - pad,
                behavior: animate && !reduceMotion.matches ? 'smooth' : 'auto'
            });
            setActive(i);
        }

        function nearest() {
            const pad = parseFloat(getComputedStyle(layout).paddingLeft) || 0;
            const x = layout.scrollLeft;
            let best = 0, bestDist = Infinity;
            panels.forEach(function (p, i) {
                const d = Math.abs(p.offsetLeft - layout.offsetLeft - pad - x);
                if (d < bestDist) { bestDist = d; best = i; }
            });
            return best;
        }

        // One swipe moves one panel: a hard flick can carry past the next
        // panel, so when the scroll settles, step back to the neighbour.
        let swipeFrom = null;
        let settleTimer = 0;
        function settle() {
            if (swipeFrom === null) return;
            const n = nearest();
            const from = swipeFrom;
            swipeFrom = null;
            if (Math.abs(n - from) > 1) go(from + (n > from ? 1 : -1), true);
        }
        layout.addEventListener('touchstart', function () {
            if (on && swipeFrom === null) swipeFrom = current;
        }, { passive: true });

        let ticking = false;
        layout.addEventListener('scroll', function () {
            if (!on) return;
            clearTimeout(settleTimer);
            settleTimer = setTimeout(settle, 120);
            if (ticking || Date.now() < lockUntil) return;
            ticking = true;
            requestAnimationFrame(function () { ticking = false; setActive(nearest()); });
        }, { passive: true });

        // Fit the panels between their top edge and the bottom tab bar.
        function fit() {
            if (!on) return;
            const tabbar = document.querySelector('.tabbar');
            const top = layout.getBoundingClientRect().top + window.scrollY;
            const bottom = tabbar ? tabbar.getBoundingClientRect().top - 12 : window.innerHeight - 16;
            layout.style.setProperty('--swipe-h', Math.max(280, Math.round(bottom - top)) + 'px');
        }

        // Collapsible cards (details) are always open as panels.
        function setDetails(open) {
            panels.forEach(function (p) {
                if (p.tagName === 'DETAILS') {
                    if (open) {
                        if (!p.hasAttribute('data-was-open')) p.setAttribute('data-was-open', p.open ? '1' : '0');
                        p.open = true;
                    } else if (p.hasAttribute('data-was-open')) {
                        p.open = p.getAttribute('data-was-open') === '1';
                        p.removeAttribute('data-was-open');
                    }
                }
            });
        }

        panels.forEach(function (p) {
            if (p.tagName !== 'DETAILS') return;
            const summary = p.querySelector('summary');
            if (summary) summary.addEventListener('click', function (e) { if (on) e.preventDefault(); });
        });

        function apply() {
            const want = MOBILE.matches;
            if (want === on) { fit(); return; }
            on = want;
            document.body.classList.toggle('swipe-mode', on);
            layout.classList.toggle('is-swipe', on);
            tabs.hidden = !on;
            setDetails(on);
            if (on) {
                window.scrollTo(0, 0);
                fit();
                let start = 0;
                try { start = Math.min(panels.length - 1, Math.max(0, parseInt(sessionStorage.getItem(storeKey), 10) || 0)); } catch (e) { /* ignore */ }
                current = -1;
                go(start, false);
            } else {
                layout.style.removeProperty('--swipe-h');
            }
        }

        // If something inside a panel takes focus (an error, an edit form),
        // make sure its panel is the one showing.
        layout.addEventListener('focusin', function (e) {
            if (!on) return;
            const panel = e.target.closest('[data-swipe-label]');
            const i = panels.indexOf(panel);
            if (i !== -1 && i !== current) go(i, true);
        });

        window.addEventListener('resize', function () { apply(); fit(); });
        if (MOBILE.addEventListener) MOBILE.addEventListener('change', apply);
        apply();
    }

    document.addEventListener('DOMContentLoaded', function () {
        document.querySelectorAll('[data-swipe]').forEach(init);
    });
})();
