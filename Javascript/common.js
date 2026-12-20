// Shared helpers for every Student Toolz page.
(function () {
    'use strict';

    // Kept from before the rename to Student Toolz, so saved data isn't lost.
    const PREFIX = 'studentTools:';

    // ---------- Storage (localStorage, with one-time import of old cookies) ----------

    const store = {
        get(key, fallback) {
            try {
                const raw = localStorage.getItem(PREFIX + key);
                return raw === null ? fallback : JSON.parse(raw);
            } catch (e) {
                return fallback;
            }
        },
        set(key, value) {
            try { localStorage.setItem(PREFIX + key, JSON.stringify(value)); } catch (e) { /* storage full or blocked */ }
        },
        remove(key) {
            try { localStorage.removeItem(PREFIX + key); } catch (e) { /* ignore */ }
        }
    };

    // Earlier versions saved data in cookies named e.g. "sgpa_grade1".
    function readLegacyCookies(prefix) {
        const out = {};
        document.cookie.split(';').forEach(function (part) {
            const eq = part.indexOf('=');
            if (eq === -1) return;
            const name = part.slice(0, eq).trim();
            if (name.indexOf(prefix) === 0) {
                out[name.slice(prefix.length)] = decodeURIComponent(part.slice(eq + 1));
            }
        });
        return out;
    }

    function clearLegacyCookies(prefix) {
        Object.keys(readLegacyCookies(prefix)).forEach(function (name) {
            document.cookie = prefix + name + '=;expires=Thu, 01 Jan 1970 00:00:00 GMT;path=/';
        });
    }

    // ---------- Toast with optional action (used for Undo) ----------

    let toastTimer = null;

    function toast(message, options) {
        options = options || {};
        let el = document.getElementById('toast');
        if (!el) {
            el = document.createElement('div');
            el.id = 'toast';
            el.className = 'toast';
            el.setAttribute('role', 'status');
            el.hidden = true;
            document.body.appendChild(el);
        }
        el.textContent = '';
        const text = document.createElement('span');
        text.textContent = message;
        el.appendChild(text);

        // Either { actionLabel, onAction } or { actions: [{ label, onAction }] }
        const actions = options.actions ||
            (options.actionLabel && options.onAction ? [{ label: options.actionLabel, onAction: options.onAction }] : []);
        if (actions.length) {
            const wrap = document.createElement('span');
            wrap.className = 'actions-inline';
            actions.forEach(function (action) {
                const btn = document.createElement('button');
                btn.type = 'button';
                btn.className = 'btn';
                btn.textContent = action.label;
                btn.addEventListener('click', function () {
                    action.onAction();
                    hide();
                });
                wrap.appendChild(btn);
            });
            el.appendChild(wrap);
        }

        function hide() {
            el.hidden = true;
            clearTimeout(toastTimer);
        }

        el.hidden = false;
        clearTimeout(toastTimer);
        toastTimer = setTimeout(hide, options.duration || 8000);
    }

    // ---------- Field errors ----------

    function setFieldError(input, message) {
        const errorEl = document.getElementById(input.id + '-error');
        if (message) {
            input.setAttribute('aria-invalid', 'true');
            if (errorEl) errorEl.textContent = message;
        } else {
            input.removeAttribute('aria-invalid');
            if (errorEl) errorEl.textContent = '';
        }
        return !message;
    }

    // ---------- Result panel ----------
    // state: 'empty' | 'ok' | 'error'

    function showResult(el, state, value, label, detail) {
        el.classList.toggle('is-empty', state === 'empty');
        el.classList.toggle('is-error', state === 'error');
        el.textContent = '';

        if (value !== undefined && value !== null && value !== '') {
            const v = document.createElement('span');
            v.className = 'result-value';
            v.textContent = value;
            el.appendChild(v);
        }
        if (label) {
            const l = document.createElement('span');
            l.className = 'result-label';
            l.textContent = label;
            el.appendChild(l);
        }
        if (detail) {
            const d = document.createElement('span');
            d.className = 'result-detail';
            d.textContent = detail;
            el.appendChild(d);
        }
    }

    function parseNumber(value) {
        if (value === null || value === undefined || String(value).trim() === '') return NaN;
        return Number(value);
    }

    window.ST = {
        store: store,
        readLegacyCookies: readLegacyCookies,
        clearLegacyCookies: clearLegacyCookies,
        toast: toast,
        setFieldError: setFieldError,
        showResult: showResult,
        parseNumber: parseNumber
    };
})();
