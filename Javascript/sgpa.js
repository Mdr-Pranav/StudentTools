// SGPA calculator.
(function () {
    'use strict';

    const MAX_SUBJECTS = 12;
    const MAX_CREDITS = 5;
    const GRADE_POINTS = { S: 10, A: 9, B: 8, C: 7, D: 6, E: 5, F: 0 };
    const STORE_KEY = 'sgpa';

    // { count: number|null, rows: [{ grade, credits }] }
    let state = { count: null, rows: [] };

    function loadState() {
        const saved = ST.store.get(STORE_KEY, null);
        if (saved) return saved;

        // One-time import from the cookie-based version
        const legacy = ST.readLegacyCookies('sgpa_');
        const count = parseInt(legacy.subjectCount, 10);
        if (!count) return { count: null, rows: [] };
        const rows = [];
        for (let i = 1; i <= Math.min(count, MAX_SUBJECTS); i++) {
            const credits = parseInt(legacy['credits' + i], 10);
            rows.push({
                grade: GRADE_POINTS.hasOwnProperty(legacy['grade' + i]) ? legacy['grade' + i] : '',
                credits: credits >= 0 && credits <= MAX_CREDITS ? String(credits) : ''
            });
        }
        const imported = { count: Math.min(count, MAX_SUBJECTS), rows: rows };
        ST.store.set(STORE_KEY, imported);
        ST.clearLegacyCookies('sgpa_');
        return imported;
    }

    function save() { ST.store.set(STORE_KEY, state); }

    function option(value, label, selected) {
        const o = document.createElement('option');
        o.value = value;
        o.textContent = label;
        if (selected) o.selected = true;
        return o;
    }

    function renderRows() {
        const container = document.getElementById('rows');
        container.textContent = '';
        const count = state.count || 0;

        while (state.rows.length < count) state.rows.push({ grade: '', credits: '' });

        for (let i = 0; i < count; i++) {
            const n = i + 1;
            const row = state.rows[i];

            const fs = document.createElement('fieldset');
            fs.className = 'row';
            const legend = document.createElement('legend');
            legend.textContent = 'Subject ' + n;
            fs.appendChild(legend);

            const grid = document.createElement('div');
            grid.className = 'row-fields';

            // Grade
            const gField = document.createElement('div');
            gField.className = 'field';
            const gLabel = document.createElement('label');
            gLabel.htmlFor = 'grade' + n;
            gLabel.textContent = 'Grade';
            const gSelect = document.createElement('select');
            gSelect.id = 'grade' + n;
            gSelect.setAttribute('aria-describedby', 'row' + n + '-error');
            gSelect.appendChild(option('', 'Choose', row.grade === ''));
            Object.keys(GRADE_POINTS).forEach(function (g) {
                gSelect.appendChild(option(g, g + ' (' + GRADE_POINTS[g] + ')', row.grade === g));
            });
            gSelect.addEventListener('change', function () {
                state.rows[i].grade = gSelect.value;
                save();
                clearRowError(n);
            });
            gField.append(gLabel, gSelect);

            // Credits
            const cField = document.createElement('div');
            cField.className = 'field';
            const cLabel = document.createElement('label');
            cLabel.htmlFor = 'credits' + n;
            cLabel.textContent = 'Credits';
            const cSelect = document.createElement('select');
            cSelect.id = 'credits' + n;
            cSelect.setAttribute('aria-describedby', 'row' + n + '-error');
            cSelect.appendChild(option('', 'Choose', row.credits === ''));
            for (let c = 0; c <= MAX_CREDITS; c++) {
                cSelect.appendChild(option(String(c), String(c), row.credits === String(c)));
            }
            cSelect.addEventListener('change', function () {
                state.rows[i].credits = cSelect.value;
                save();
                clearRowError(n);
            });
            cField.append(cLabel, cSelect);

            grid.append(gField, cField);
            fs.appendChild(grid);

            const err = document.createElement('p');
            err.className = 'error';
            err.id = 'row' + n + '-error';
            fs.appendChild(err);

            container.appendChild(fs);
        }
    }

    function clearRowError(n) {
        const err = document.getElementById('row' + n + '-error');
        if (err) err.textContent = '';
        ['grade', 'credits'].forEach(function (p) {
            const el = document.getElementById(p + n);
            if (el && el.value !== '') el.removeAttribute('aria-invalid');
        });
    }

    function validateCount(input, showEmpty) {
        const raw = input.value.trim();
        const n = ST.parseNumber(raw);
        if (raw === '') {
            ST.setFieldError(input, showEmpty ? 'Enter how many subjects you took this semester.' : '');
            return null;
        }
        if (!Number.isInteger(n) || n < 1 || n > MAX_SUBJECTS) {
            ST.setFieldError(input, 'Enter a whole number from 1 to ' + MAX_SUBJECTS + '.');
            return null;
        }
        ST.setFieldError(input, '');
        return n;
    }

    function calculate(resultEl, countInput) {
        const count = validateCount(countInput, true);
        if (!count) {
            countInput.focus();
            ST.showResult(resultEl, 'empty', null, null, 'Fix the highlighted fields to see your SGPA.');
            return;
        }

        let firstInvalid = null;
        let points = 0;
        let credits = 0;

        for (let n = 1; n <= count; n++) {
            const g = document.getElementById('grade' + n);
            const c = document.getElementById('credits' + n);
            const missing = [];
            if (g.value === '') { missing.push('a grade'); g.setAttribute('aria-invalid', 'true'); firstInvalid = firstInvalid || g; }
            if (c.value === '') { missing.push('credits'); c.setAttribute('aria-invalid', 'true'); firstInvalid = firstInvalid || c; }
            const err = document.getElementById('row' + n + '-error');
            err.textContent = missing.length ? 'Choose ' + missing.join(' and ') + ' for Subject ' + n + '.' : '';
            if (missing.length) continue;

            const cr = parseInt(c.value, 10);
            points += GRADE_POINTS[g.value] * cr;
            credits += cr;
        }

        if (firstInvalid) {
            firstInvalid.focus();
            ST.showResult(resultEl, 'empty', null, null, 'Fix the highlighted fields to see your SGPA.');
            return;
        }

        if (credits === 0) {
            ST.showResult(resultEl, 'error', null, 'Every subject has 0 credits',
                'Give at least one subject 1 or more credits.');
            return;
        }

        const sgpa = points / credits;
        ST.showResult(resultEl, 'ok', sgpa.toFixed(2), 'SGPA',
            'From ' + count + (count === 1 ? ' subject' : ' subjects') + ' and ' + credits + (credits === 1 ? ' credit.' : ' credits.'));

        const actions = document.createElement('div');
        actions.className = 'result-actions';
        const add = document.createElement('button');
        add.type = 'button';
        add.className = 'btn btn-secondary';
        add.textContent = 'Add to CGPA';
        add.addEventListener('click', function () { addToCgpa(sgpa.toFixed(2), credits, actions); });
        actions.appendChild(add);
        resultEl.appendChild(actions);
    }

    // ---------- Send this semester to the CGPA calculator ----------

    const CGPA_KEY = 'cgpa';
    const MAX_SEMESTERS = 12;

    function addToCgpa(sgpa, credits, actionsEl) {
        const cgpa = ST.store.get(CGPA_KEY, null) || { count: null, rows: [] };
        const previous = JSON.parse(JSON.stringify(cgpa));
        const count = cgpa.count || 0;
        cgpa.rows = cgpa.rows || [];

        // Fill the first empty semester if there is one, otherwise add a semester.
        let index = -1;
        for (let i = 0; i < count; i++) {
            const r = cgpa.rows[i] || {};
            if (!String(r.sgpa || '').trim() && !String(r.credits || '').trim()) { index = i; break; }
        }
        if (index === -1) {
            if (count >= MAX_SEMESTERS) {
                ST.toast('CGPA already has ' + MAX_SEMESTERS + ' semesters. Clear one there first.');
                return;
            }
            index = count;
            cgpa.count = count + 1;
        }
        while (cgpa.rows.length <= index) cgpa.rows.push({ sgpa: '', credits: '' });
        cgpa.rows[index] = { sgpa: sgpa, credits: String(credits) };
        ST.store.set(CGPA_KEY, cgpa);

        const semester = index + 1;
        actionsEl.textContent = '';
        const done = document.createElement('a');
        done.className = 'btn btn-secondary';
        done.href = 'cgpa-calculator.html';
        done.textContent = 'Added as Semester ' + semester + ' · Open CGPA';
        actionsEl.appendChild(done);

        ST.toast('Added to CGPA as Semester ' + semester, {
            actions: [
                { label: 'Undo', onAction: function () {
                    ST.store.set(CGPA_KEY, previous);
                    actionsEl.textContent = '';
                    const again = document.createElement('button');
                    again.type = 'button';
                    again.className = 'btn btn-secondary';
                    again.textContent = 'Add to CGPA';
                    again.addEventListener('click', function () { addToCgpa(sgpa, credits, actionsEl); });
                    actionsEl.appendChild(again);
                    again.focus();
                } },
                { label: 'Open CGPA', onAction: function () { window.location.href = 'cgpa-calculator.html'; } }
            ]
        });
    }

    document.addEventListener('DOMContentLoaded', function () {
        const form = document.getElementById('sgpaForm');
        const countInput = document.getElementById('subjectCount');
        const resultEl = document.getElementById('result');

        state = loadState();
        if (state.count) countInput.value = state.count;
        renderRows();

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
            ST.showResult(resultEl, 'empty', null, null, 'Your SGPA will appear here.');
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
