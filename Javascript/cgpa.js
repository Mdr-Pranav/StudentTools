// CGPA calculator.
(function () {
    'use strict';

    const MAX_SEMESTERS = 12;
    const MAX_SGPA = 10;
    const MAX_CREDITS = 80;
    const STORE_KEY = 'cgpa';

    // { count: number|null, rows: [{ sgpa, credits }] }  (values kept as strings)
    let state = { count: null, rows: [] };

    function loadState() {
        const saved = ST.store.get(STORE_KEY, null);
        if (saved) return saved;

        const legacy = ST.readLegacyCookies('cgpa_');
        const count = parseInt(legacy.semesterCount, 10);
        if (!count) return { count: null, rows: [] };
        const rows = [];
        for (let i = 1; i <= Math.min(count, MAX_SEMESTERS); i++) {
            rows.push({ sgpa: legacy['sgpa' + i] || '', credits: legacy['credits' + i] || '' });
        }
        const imported = { count: Math.min(count, MAX_SEMESTERS), rows: rows };
        ST.store.set(STORE_KEY, imported);
        ST.clearLegacyCookies('cgpa_');
        return imported;
    }

    function save() { ST.store.set(STORE_KEY, state); }

    function sgpaError(raw) {
        if (raw.trim() === '') return '';
        const v = ST.parseNumber(raw);
        if (isNaN(v) || v < 0 || v > MAX_SGPA) return 'SGPA must be between 0 and ' + MAX_SGPA + '.';
        return '';
    }

    function creditsError(raw) {
        if (raw.trim() === '') return '';
        const v = ST.parseNumber(raw);
        if (!Number.isInteger(v) || v < 0 || v > MAX_CREDITS) return 'Credits must be a whole number from 0 to ' + MAX_CREDITS + '.';
        return '';
    }

    function makeNumberField(id, labelText, value, attrs, onInput) {
        const field = document.createElement('div');
        field.className = 'field';
        const label = document.createElement('label');
        label.htmlFor = id;
        label.textContent = labelText;
        const input = document.createElement('input');
        input.type = 'number';
        input.id = id;
        input.value = value;
        Object.keys(attrs).forEach(function (k) { input.setAttribute(k, attrs[k]); });
        input.setAttribute('aria-describedby', id + '-error');
        input.addEventListener('input', onInput);
        const err = document.createElement('p');
        err.className = 'error';
        err.id = id + '-error';
        field.append(label, input, err);
        return field;
    }

    function renderRows() {
        const container = document.getElementById('rows');
        container.textContent = '';
        const count = state.count || 0;
        while (state.rows.length < count) state.rows.push({ sgpa: '', credits: '' });

        for (let i = 0; i < count; i++) {
            const n = i + 1;
            const fs = document.createElement('fieldset');
            fs.className = 'row';
            const legend = document.createElement('legend');
            legend.textContent = 'Semester ' + n;
            fs.appendChild(legend);

            const grid = document.createElement('div');
            grid.className = 'row-fields';

            grid.appendChild(makeNumberField('sgpa' + n, 'SGPA', state.rows[i].sgpa,
                { inputmode: 'decimal', step: '0.01', min: '0', max: String(MAX_SGPA), placeholder: 'e.g. 8.4' },
                function (e) {
                    state.rows[i].sgpa = e.target.value;
                    save();
                    ST.setFieldError(e.target, sgpaError(e.target.value));
                }));

            grid.appendChild(makeNumberField('credits' + n, 'Credits', state.rows[i].credits,
                { inputmode: 'numeric', step: '1', min: '0', max: String(MAX_CREDITS), placeholder: 'e.g. 22' },
                function (e) {
                    state.rows[i].credits = e.target.value;
                    save();
                    ST.setFieldError(e.target, creditsError(e.target.value));
                }));

            fs.appendChild(grid);
            container.appendChild(fs);
        }
    }

    function validateCount(input, showEmpty) {
        const raw = input.value.trim();
        const n = ST.parseNumber(raw);
        if (raw === '') {
            ST.setFieldError(input, showEmpty ? 'Enter how many semesters you’ve completed.' : '');
            return null;
        }
        if (!Number.isInteger(n) || n < 1 || n > MAX_SEMESTERS) {
            ST.setFieldError(input, 'Enter a whole number from 1 to ' + MAX_SEMESTERS + '.');
            return null;
        }
        ST.setFieldError(input, '');
        return n;
    }

    function calculate(resultEl, countInput) {
        const count = validateCount(countInput, true);
        if (!count) {
            countInput.focus();
            ST.showResult(resultEl, 'empty', null, null, 'Fix the highlighted fields to see your CGPA.');
            return;
        }

        let firstInvalid = null;
        let weighted = 0;
        let credits = 0;

        for (let n = 1; n <= count; n++) {
            const s = document.getElementById('sgpa' + n);
            const c = document.getElementById('credits' + n);

            const sMsg = s.value.trim() === '' ? 'Enter the SGPA for Semester ' + n + '.' : sgpaError(s.value);
            const cMsg = c.value.trim() === '' ? 'Enter the credits for Semester ' + n + '.' : creditsError(c.value);
            ST.setFieldError(s, sMsg);
            ST.setFieldError(c, cMsg);
            if (sMsg) firstInvalid = firstInvalid || s;
            if (cMsg) firstInvalid = firstInvalid || c;
            if (sMsg || cMsg) continue;

            const cr = parseInt(c.value, 10);
            weighted += Number(s.value) * cr;
            credits += cr;
        }

        if (firstInvalid) {
            firstInvalid.focus();
            ST.showResult(resultEl, 'empty', null, null, 'Fix the highlighted fields to see your CGPA.');
            return;
        }

        if (credits === 0) {
            ST.showResult(resultEl, 'error', null, 'Every semester has 0 credits',
                'Give at least one semester 1 or more credits.');
            return;
        }

        const cgpa = (weighted / credits).toFixed(2);
        ST.showResult(resultEl, 'ok', cgpa, 'CGPA',
            'From ' + count + (count === 1 ? ' semester' : ' semesters') + ' and ' + credits + (credits === 1 ? ' credit.' : ' credits.'));

        // Carry the result into the percentage converter
        const convert = document.getElementById('convertCgpa');
        convert.value = cgpa;
        convert.dispatchEvent(new Event('input'));
    }

    // Weighted totals from the saved semesters, or null if any row is incomplete or invalid.
    function summarize() {
        const count = state.count || 0;
        if (!count) return null;
        let weighted = 0;
        let credits = 0;
        for (let i = 0; i < count; i++) {
            const r = state.rows[i] || {};
            const s = String(r.sgpa || '');
            const c = String(r.credits || '');
            if (!s.trim() || !c.trim() || sgpaError(s) || creditsError(c)) return null;
            weighted += Number(s) * parseInt(c, 10);
            credits += parseInt(c, 10);
        }
        if (!credits) return null;
        return { weighted: weighted, credits: credits, count: count, cgpa: weighted / credits };
    }

    // ---------- Target CGPA ----------

    const TARGET_KEY = 'cgpaTarget';
    const ceil2 = function (n) { return Math.ceil(n * 100 - 1e-9) / 100; };

    function calculateTarget() {
        const targetEl = document.getElementById('targetCgpa');
        const creditsEl = document.getElementById('nextCredits');
        const out = document.getElementById('targetResult');

        const T = ST.parseNumber(targetEl.value);
        const c = ST.parseNumber(creditsEl.value);
        let ok = ST.setFieldError(targetEl, targetEl.value.trim() === '' ? 'Enter the CGPA you’re aiming for.'
            : (T >= 0 && T <= MAX_SGPA ? '' : 'Enter a CGPA between 0 and ' + MAX_SGPA + '.'));
        ok = ST.setFieldError(creditsEl, creditsEl.value.trim() === '' ? 'Enter next semester’s credits.'
            : (Number.isInteger(c) && c >= 1 && c <= MAX_CREDITS ? '' : 'Enter a whole number from 1 to ' + MAX_CREDITS + '.')) && ok;
        if (!ok) {
            document.querySelector('#targetForm [aria-invalid="true"]').focus();
            ST.showResult(out, 'empty', null, null, 'Fix the highlighted fields to see the SGPA you need.');
            return;
        }
        ST.store.set(TARGET_KEY, { target: targetEl.value, credits: creditsEl.value });

        const sum = summarize();
        if (!sum) {
            ST.showResult(out, 'error', null, 'Fill in your semesters first',
                'Enter the SGPA and credits for every semester above, then try again.');
            return;
        }

        const W = sum.weighted;
        const C = sum.credits;
        const now = 'Your CGPA is ' + sum.cgpa.toFixed(2) + ' over ' + C + ' credits. ';
        const need = (T * (C + c) - W) / c;

        if (need <= 0) {
            ST.showResult(out, 'ok', 'Any', 'SGPA keeps you on target',
                now + 'Even a 0 next semester leaves you at ' + (W / (C + c)).toFixed(2) + '.');
            return;
        }

        if (need > MAX_SGPA + 1e-9) {
            const best = (W + MAX_SGPA * c) / (C + c);
            let detail = now + 'Even a perfect 10 next semester gives ' + best.toFixed(2) + '. ';
            if (T < MAX_SGPA) {
                const k = Math.ceil((T * C - W) / (c * (MAX_SGPA - T)) - 1e-9);
                detail += 'With 10 every semester (' + c + ' credits each), you’d reach ' + T + ' after ' + k + ' semesters.';
            } else {
                detail += 'A 10.00 CGPA can only be reached if every semester is a 10.';
            }
            ST.showResult(out, 'error', null, 'Not reachable next semester', detail);
            return;
        }

        ST.showResult(out, 'ok', ceil2(need).toFixed(2), 'SGPA needed next semester',
            now + 'Scoring this over ' + c + ' credits brings you to ' + T + '.');
    }

    // ---------- CGPA to percentage ----------

    const PERCENT_KEY = 'cgpaPercent';
    const FORMULAS = {
        'x9.5': { label: 'CGPA × 9.5', fn: function (g) { return g * 9.5; } },
        'x10': { label: 'CGPA × 10', fn: function (g) { return g * 10; } },
        'm0.75': { label: '(CGPA − 0.75) × 10', fn: function (g) { return (g - 0.75) * 10; } },
        'm0.5': { label: '(CGPA − 0.5) × 10', fn: function (g) { return (g - 0.5) * 10; } }
    };

    function convertPercent() {
        const input = document.getElementById('convertCgpa');
        const formula = document.getElementById('formula').value;
        const out = document.getElementById('percentResult');
        ST.store.set(PERCENT_KEY, { formula: formula, cgpa: input.value });

        if (input.value.trim() === '') {
            ST.setFieldError(input, '');
            ST.showResult(out, 'empty', null, null, 'Enter a CGPA to convert it.');
            return;
        }
        const g = ST.parseNumber(input.value);
        if (!ST.setFieldError(input, g >= 0 && g <= MAX_SGPA ? '' : 'Enter a CGPA between 0 and ' + MAX_SGPA + '.')) {
            ST.showResult(out, 'empty', null, null, 'Enter a CGPA to convert it.');
            return;
        }
        const pct = Math.min(100, Math.max(0, FORMULAS[formula].fn(g)));
        ST.showResult(out, 'ok', (Math.round(pct * 100) / 100).toFixed(2) + '%', 'Percentage',
            FORMULAS[formula].label + ' = ' + g + ' → ' + pct.toFixed(2) + '%');
    }

    function initExtras() {
        // Target
        const savedTarget = ST.store.get(TARGET_KEY, null);
        const targetEl = document.getElementById('targetCgpa');
        const creditsEl = document.getElementById('nextCredits');
        if (savedTarget) {
            targetEl.value = savedTarget.target || '';
            creditsEl.value = savedTarget.credits || '';
        }
        if (!creditsEl.value) {
            const sum = summarize();
            if (sum) creditsEl.value = Math.round(sum.credits / sum.count);
        }
        document.getElementById('targetForm').addEventListener('submit', function (e) {
            e.preventDefault();
            calculateTarget();
        });
        [targetEl, creditsEl].forEach(function (el) {
            el.addEventListener('input', function () { if (el.value.trim()) ST.setFieldError(el, ''); });
        });

        // Percentage
        const savedPct = ST.store.get(PERCENT_KEY, null);
        const convert = document.getElementById('convertCgpa');
        const formula = document.getElementById('formula');
        if (savedPct && FORMULAS[savedPct.formula]) formula.value = savedPct.formula;
        if (savedPct && savedPct.cgpa) convert.value = savedPct.cgpa;
        else {
            const sum = summarize();
            if (sum) convert.value = sum.cgpa.toFixed(2);
        }
        convert.addEventListener('input', convertPercent);
        formula.addEventListener('change', convertPercent);
        convertPercent();
    }

    document.addEventListener('DOMContentLoaded', function () {
        const form = document.getElementById('cgpaForm');
        const countInput = document.getElementById('semesterCount');
        const resultEl = document.getElementById('result');

        state = loadState();
        if (state.count) countInput.value = state.count;
        renderRows();
        initExtras();

        countInput.addEventListener('input', function () {
            const n = validateCount(countInput, false);
            if (n) {
                state.count = n;
                save();
                renderRows();
            }
        });

        form.addEventListener('submit', function (e) {
            e.preventDefault();
            calculate(resultEl, countInput);
        });

        document.getElementById('clearSaved').addEventListener('click', function () {
            const previous = JSON.parse(JSON.stringify(state));
            state = { count: null, rows: [] };
            ST.store.remove(STORE_KEY);
            countInput.value = '';
            ST.setFieldError(countInput, '');
            renderRows();
            ST.showResult(resultEl, 'empty', null, null, 'Your CGPA will appear here.');
            ST.toast('Saved grades cleared', {
                actionLabel: 'Undo',
                onAction: function () {
                    state = previous;
                    save();
                    countInput.value = state.count || '';
                    renderRows();
                }
            });
        });
    });
})();
