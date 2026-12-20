// Attendance: saved per-subject tracker + one-off quick check.
// Closed-form math only, so no input can hang the page.
(function () {
    'use strict';

    const EPS = 1e-9;
    const STORE_KEY = 'attendanceSubjects';
    const QUICK_KEY = 'attendance';
    const MAX_NAME = 40;

    // ---------- Math ----------

    // Largest m with a / (t + m) >= p/100
    function classesYouCanMiss(a, t, p) {
        return Math.max(0, Math.floor((100 * a) / p - t + EPS));
    }

    // Smallest n with (a + n) / (t + n) >= p/100   (p < 100)
    function classesToAttend(a, t, p) {
        return Math.max(0, Math.ceil((p * t - 100 * a) / (100 - p) - EPS));
    }

    // state: 'none' (no classes yet) | 'safe' | 'edge' (at/above but can't miss any) | 'risk' | 'impossible'
    function analyze(a, t, p) {
        if (t === 0) return { state: 'none', pct: null };
        const pct = (a / t) * 100;
        if (pct + EPS >= p) {
            const canMiss = classesYouCanMiss(a, t, p);
            return { state: canMiss > 0 ? 'safe' : 'edge', pct: pct, canMiss: canMiss };
        }
        if (p >= 100) return { state: 'impossible', pct: pct, missed: t - a };
        return { state: 'risk', pct: pct, need: classesToAttend(a, t, p) };
    }

    function fmtPct(n) { return (Math.round(n * 10) / 10) + '%'; }
    function classes(n) { return n + (n === 1 ? ' class' : ' classes'); }

    function advice(r, p) {
        switch (r.state) {
            case 'none': return 'No classes recorded yet.';
            case 'safe': return r.canMiss === 1
                ? 'You can miss 1 more class and stay at or above ' + fmtPct(p) + '.'
                : 'You can miss ' + classes(r.canMiss) + ' in a row and stay at or above ' + fmtPct(p) + '.';
            case 'edge': return 'Don’t miss the next class. It would take you below ' + fmtPct(p) + '.';
            case 'risk': return r.need === 1
                ? 'Attend the next class to get back to ' + fmtPct(p) + '.'
                : 'Attend the next ' + classes(r.need) + ' in a row to get back to ' + fmtPct(p) + '.';
            case 'impossible': return 'You’ve missed ' + classes(r.missed) + ', so ' + fmtPct(p) + ' is out of reach.';
        }
        return '';
    }

    // Short form for the subject list; the full sentence stays for screen readers.
    function shortAdvice(r, p) {
        switch (r.state) {
            case 'none': return 'Mark your first class below';
            case 'safe': return 'Can miss ' + r.canMiss + ' more';
            case 'edge': return 'Don’t miss the next one';
            case 'risk': return r.need === 1
                ? 'Attend the next one to reach ' + fmtPct(p)
                : 'Attend the next ' + r.need + ' to reach ' + fmtPct(p);
            case 'impossible': return fmtPct(p) + ' is out of reach';
        }
        return '';
    }

    const ICON_EDIT = '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M13.5 3.5l3 3L7 16H4v-3z"/></svg>';
    const ICON_CLOSE = '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M5 5l10 10M15 5L5 15"/></svg>';
    const ICON_PLUS = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.5 8.5l3 3 6-7"/></svg>';
    const ICON_MINUS = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M4.5 4.5l7 7M11.5 4.5l-7 7"/></svg>';

    const STATUS = {
        none: { label: 'No classes', cls: 'status-none', icon: '<circle cx="8" cy="8" r="6"/>' },
        safe: { label: 'Safe', cls: 'status-safe', icon: '<path d="M3.5 8.5l3 3 6-7"/>' },
        edge: { label: 'On the edge', cls: 'status-edge', icon: '<path d="M8 3.5v5M8 11.5v.5"/>' },
        risk: { label: 'At risk', cls: 'status-risk', icon: '<path d="M4 4l8 8M12 4l-8 8"/>' },
        impossible: { label: 'At risk', cls: 'status-risk', icon: '<path d="M4 4l8 8M12 4l-8 8"/>' }
    };

    // ---------- Subject tracker ----------

    let data = { minimum: 75, subjects: [], timetable: {}, log: {} };
    let editingId = null;
    let viewOffset = 0;          // Today card: days from today, -7 to 7
    const MAX_OFFSET = 7;
    const KEEP_LOG_DAYS = 60;
    const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0];

    function pad(n) { return (n < 10 ? '0' : '') + n; }
    function dayKey(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }

    function save() {
        // Keep the marking log small: drop days older than KEEP_LOG_DAYS.
        const cutoff = new Date();
        cutoff.setDate(cutoff.getDate() - KEEP_LOG_DAYS);
        const oldest = dayKey(cutoff);
        Object.keys(data.log).forEach(function (k) { if (k < oldest) delete data.log[k]; });
        ST.store.set(STORE_KEY, data);
    }

    // A subject's own minimum, or the overall one.
    function minFor(s) { return typeof s.minimum === 'number' ? s.minimum : data.minimum; }

    function newId() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }

    function findSubject(id) {
        for (let i = 0; i < data.subjects.length; i++) if (data.subjects[i].id === id) return i;
        return -1;
    }

    function el(tag, className, text) {
        const e = document.createElement(tag);
        if (className) e.className = className;
        if (text !== undefined) e.textContent = text;
        return e;
    }

    function button(label, className, action, id, ariaLabel) {
        const b = el('button', 'btn ' + className, label);
        b.type = 'button';
        b.dataset.action = action;
        b.dataset.id = id;
        if (ariaLabel) b.setAttribute('aria-label', ariaLabel);
        return b;
    }

    function numberField(id, label, value, min) {
        const f = el('div', 'field');
        const l = el('label', null, label);
        l.htmlFor = id;
        const i = document.createElement('input');
        i.type = 'number';
        i.id = id;
        i.inputMode = 'numeric';
        i.min = String(min);
        i.step = '1';
        i.value = value;
        i.setAttribute('aria-describedby', id + '-error');
        const e = el('p', 'error');
        e.id = id + '-error';
        f.append(l, i, e);
        return f;
    }

    function renderSubject(s) {
        const p = minFor(s);
        const r = analyze(s.attended, s.total, p);
        const st = STATUS[r.state];

        const li = el('li', 'subject');
        li.dataset.id = s.id;
        const editing = editingId === s.id;

        // Row 1: name, counts and percentage
        const top = el('div', 'subject-top');
        top.appendChild(el('h3', 'subject-name', s.name));
        const metaEl = el('span', 'subject-meta', s.attended + '/' + s.total);
        metaEl.setAttribute('aria-label', s.attended + ' of ' + classes(s.total));
        top.append(metaEl, el('span', 'subject-pct', r.pct === null ? '–' : fmtPct(r.pct)));
        li.appendChild(top);

        // Row 2: progress meter with a tick at the minimum (decorative: the text carries the same information)
        const meter = el('div', 'meter');
        meter.setAttribute('aria-hidden', 'true');
        const fill = el('span', 'meter-fill');
        fill.dataset.state = r.state;
        fill.style.width = (r.pct === null ? 0 : Math.min(100, r.pct)) + '%';
        const mark = el('span', 'meter-mark');
        mark.style.left = 'calc(' + Math.min(100, p) + '% - 1px)';
        meter.append(fill, mark);
        li.appendChild(meter);

        // Row 3: status and short advice
        const info = el('p', 'subject-info');
        const chip = el('span', 'status ' + st.cls);
        chip.innerHTML = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + st.icon + '</svg>';
        chip.appendChild(document.createTextNode(st.label));
        const adv = el('span', 'subject-advice');
        const advShort = el('span', null, shortAdvice(r, p));
        advShort.setAttribute('aria-hidden', 'true');
        adv.append(advShort, el('span', 'visually-hidden', advice(r, p)));
        info.append(chip, document.createTextNode(' '), el('span', 'subject-sep', '·'), document.createTextNode(' '), adv);
        if (typeof s.minimum === 'number') {
            info.append(document.createTextNode(' '), el('span', 'subject-sep', '·'), document.createTextNode(' '),
                el('span', 'subject-own-min', 'needs ' + fmtPct(s.minimum)));
        }
        li.appendChild(info);

        // Row 4: actions
        const actions = el('div', 'subject-actions');
        const att = button('', 'btn-primary', 'attended', s.id, 'Mark ' + s.name + ' attended');
        att.innerHTML = ICON_PLUS + '<span>Attended</span>';
        const mis = button('', 'btn-secondary', 'missed', s.id, 'Mark ' + s.name + ' missed');
        mis.innerHTML = ICON_MINUS + '<span>Missed</span>';
        const edit = button('', 'btn-quiet btn-icon', 'edit', s.id, (editing ? 'Close editing ' : 'Edit ') + s.name);
        edit.innerHTML = editing ? ICON_CLOSE : ICON_EDIT;
        edit.setAttribute('aria-expanded', editing ? 'true' : 'false');
        edit.title = editing ? 'Close' : 'Edit';
        actions.append(att, mis, edit);
        li.appendChild(actions);

        if (editingId === s.id) {
            const form = el('form', 'subject-edit');
            form.noValidate = true;
            form.dataset.id = s.id;

            const nf = el('div', 'field');
            const nl = el('label', null, 'Subject name');
            nl.htmlFor = 'edit-name';
            const ni = document.createElement('input');
            ni.type = 'text';
            ni.id = 'edit-name';
            ni.maxLength = MAX_NAME;
            ni.value = s.name;
            ni.setAttribute('aria-describedby', 'edit-name-error');
            const ne = el('p', 'error');
            ne.id = 'edit-name-error';
            nf.append(nl, ni, ne);
            form.appendChild(nf);

            const grid = el('div', 'row-fields');
            grid.append(numberField('edit-attended', 'Attended', s.attended, 0), numberField('edit-total', 'Total so far', s.total, 0));
            form.appendChild(grid);

            const mf = numberField('edit-minimum', 'Minimum for this subject (%)', typeof s.minimum === 'number' ? s.minimum : '', 1);
            const mi = mf.querySelector('input');
            mi.max = '100';
            mi.step = 'any';
            mi.inputMode = 'decimal';
            mi.placeholder = 'Overall (' + fmtPct(data.minimum) + ')';
            mi.setAttribute('aria-describedby', 'edit-minimum-hint edit-minimum-error');
            const mh = el('p', 'hint', 'Leave empty to use the overall minimum.');
            mh.id = 'edit-minimum-hint';
            mf.insertBefore(mh, mf.querySelector('.error'));
            mf.classList.add('subject-edit-min');
            form.appendChild(mf);

            const ea = el('div', 'edit-actions');
            const saveBtn = el('button', 'btn btn-primary', 'Save');
            saveBtn.type = 'submit';
            ea.append(saveBtn, button('Cancel', 'btn-quiet', 'cancel', s.id),
                button('Delete Subject', 'btn-danger-quiet', 'delete', s.id, 'Delete ' + s.name));
            form.appendChild(ea);
            li.appendChild(form);
        }

        return li;
    }

    function renderSummary() {
        const summary = document.getElementById('summary');
        const n = data.subjects.length;
        if (!n) { summary.textContent = ''; return; }
        let risk = 0, edge = 0;
        data.subjects.forEach(function (s) {
            const st = analyze(s.attended, s.total, minFor(s)).state;
            if (st === 'risk' || st === 'impossible') risk++;
            else if (st === 'edge') edge++;
        });
        const parts = [];
        if (risk) parts.push(risk + ' at risk');
        if (edge) parts.push(edge + ' on the edge');
        summary.textContent = parts.length
            ? parts.join(', ') + ' of ' + n + (n === 1 ? ' subject' : ' subjects')
            : 'All ' + n + (n === 1 ? ' subject is' : ' subjects are') + ' safe';
    }

    function render(focus) {
        const list = document.getElementById('subjectList');
        list.textContent = '';
        data.subjects.forEach(function (s) { list.appendChild(renderSubject(s)); });
        document.getElementById('emptyState').hidden = data.subjects.length > 0;
        renderSummary();
        renderToday();
        renderTimetable();

        if (focus) {
            let target;
            if (typeof focus === 'function') target = focus();
            else if (typeof focus === 'string') target = document.getElementById(focus);
            else target = list.querySelector('[data-id="' + focus.id + '"][data-action="' + focus.action + '"]');
            if (target) target.focus();
        }
    }

    function snapshot() { return JSON.parse(JSON.stringify(data)); }

    function restore(prev, focus) {
        data = prev;
        save();
        render(focus);
    }

    function mark(id, attended) {
        const i = findSubject(id);
        if (i === -1) return;
        const prev = snapshot();
        const s = data.subjects[i];
        s.total += 1;
        if (attended) s.attended += 1;
        save();
        render({ id: id, action: attended ? 'attended' : 'missed' });
        ST.toast(s.name + ': marked ' + (attended ? 'attended' : 'missed') + ' (' + s.attended + ' of ' + s.total + ')', {
            actionLabel: 'Undo',
            onAction: function () { restore(prev, { id: id, action: attended ? 'attended' : 'missed' }); }
        });
    }

    function validateCounts(attEl, totEl) {
        const a = attEl.value.trim() === '' ? 0 : ST.parseNumber(attEl.value);
        const t = totEl.value.trim() === '' ? 0 : ST.parseNumber(totEl.value);
        let ok = true;
        ok = ST.setFieldError(totEl, !Number.isInteger(t) || t < 0 ? 'Enter a whole number, 0 or more.' : '') && ok;
        let aMsg = '';
        if (!Number.isInteger(a) || a < 0) aMsg = 'Enter a whole number, 0 or more.';
        else if (Number.isInteger(t) && a > t) aMsg = 'Attended can’t be more than total.';
        ok = ST.setFieldError(attEl, aMsg) && ok;
        return ok ? { attended: a, total: t } : null;
    }

    function validateName(input) {
        const name = input.value.trim();
        return ST.setFieldError(input, name ? '' : 'Enter a subject name.') ? name.slice(0, MAX_NAME) : null;
    }

    function initTracker() {
        const saved = ST.store.get(STORE_KEY, null);
        if (saved && Array.isArray(saved.subjects)) data = saved;
        if (!data.timetable || typeof data.timetable !== 'object') data.timetable = {};
        if (!data.log || typeof data.log !== 'object') data.log = {};
        initToday();
        initTimetable();

        const minEl = document.getElementById('minimum');
        minEl.value = data.minimum;
        minEl.addEventListener('input', function () {
            const v = ST.parseNumber(minEl.value);
            if (ST.setFieldError(minEl, v > 0 && v <= 100 ? '' : 'Enter a percentage from 1 to 100.')) {
                data.minimum = v;
                save();
                render();
            }
        });

        const list = document.getElementById('subjectList');

        list.addEventListener('click', function (e) {
            const btn = e.target.closest('button[data-action]');
            if (!btn) return;
            const id = btn.dataset.id;
            switch (btn.dataset.action) {
                case 'attended': mark(id, true); break;
                case 'missed': mark(id, false); break;
                case 'edit':
                    editingId = editingId === id ? null : id;
                    render(editingId ? 'edit-name' : { id: id, action: 'edit' });
                    break;
                case 'cancel':
                    editingId = null;
                    render({ id: id, action: 'edit' });
                    break;
                case 'delete': {
                    const i = findSubject(id);
                    if (i === -1) return;
                    const prev = snapshot();
                    const name = data.subjects[i].name;
                    data.subjects.splice(i, 1);
                    Object.keys(data.timetable).forEach(function (d) {
                        data.timetable[d] = data.timetable[d].filter(function (x) { return x !== id; });
                    });
                    editingId = null;
                    save();
                    render('newName');
                    ST.toast('Deleted ' + name, {
                        actionLabel: 'Undo',
                        onAction: function () { restore(prev, { id: id, action: 'edit' }); }
                    });
                    break;
                }
            }
        });

        list.addEventListener('submit', function (e) {
            e.preventDefault();
            const form = e.target;
            const id = form.dataset.id;
            const i = findSubject(id);
            if (i === -1) return;
            const name = validateName(document.getElementById('edit-name'));
            const counts = validateCounts(document.getElementById('edit-attended'), document.getElementById('edit-total'));
            const minEl = document.getElementById('edit-minimum');
            let ownMin = null;
            if (minEl.value.trim() !== '') {
                const v = ST.parseNumber(minEl.value);
                if (ST.setFieldError(minEl, v > 0 && v <= 100 ? '' : 'Enter a percentage from 1 to 100, or leave it empty.')) ownMin = v;
                else ownMin = undefined;
            } else {
                ST.setFieldError(minEl, '');
            }
            if (name === null || !counts || ownMin === undefined) {
                const bad = form.querySelector('[aria-invalid="true"]');
                if (bad) bad.focus();
                return;
            }
            data.subjects[i].name = name;
            data.subjects[i].attended = counts.attended;
            data.subjects[i].total = counts.total;
            if (ownMin === null) delete data.subjects[i].minimum;
            else data.subjects[i].minimum = ownMin;
            editingId = null;
            save();
            render({ id: id, action: 'edit' });
            ST.toast('Saved ' + name);
        });

        const addForm = document.getElementById('addSubjectForm');
        const nameEl = document.getElementById('newName');
        const attEl = document.getElementById('newAttended');
        const totEl = document.getElementById('newTotal');

        [attEl, totEl].forEach(function (input) {
            input.addEventListener('input', function () { validateCounts(attEl, totEl); });
        });
        nameEl.addEventListener('input', function () { if (nameEl.value.trim()) ST.setFieldError(nameEl, ''); });

        addForm.addEventListener('submit', function (e) {
            e.preventDefault();
            const name = validateName(nameEl);
            const counts = validateCounts(attEl, totEl);
            if (name === null || !counts) {
                const bad = addForm.querySelector('[aria-invalid="true"]');
                if (bad) bad.focus();
                return;
            }
            data.subjects.push({ id: newId(), name: name, attended: counts.attended, total: counts.total });
            save();
            addForm.reset();
            render('newName');
            ST.toast('Added ' + name);
        });

        render();
    }

    // ---------- Today (classes from the weekly timetable) ----------

    function viewDate() {
        const d = new Date();
        d.setHours(12, 0, 0, 0);
        d.setDate(d.getDate() + viewOffset);
        return d;
    }

    function dayLabel(off, d) {
        if (off === 0) return 'Today';
        if (off === -1) return 'Yesterday';
        if (off === 1) return 'Tomorrow';
        return DAY_NAMES[d.getDay()];
    }

    function hasTimetable() {
        return Object.keys(data.timetable).some(function (k) { return data.timetable[k].length > 0; });
    }

    // Slots for a date: [{ i: index in that day's list, s: subject }]
    function slotsFor(d) {
        const out = [];
        (data.timetable[d.getDay()] || []).forEach(function (id, i) {
            const k = findSubject(id);
            if (k !== -1) out.push({ i: i, s: data.subjects[k] });
        });
        return out;
    }

    function slotEntry(key, slot) {
        const log = data.log[key];
        if (!log || !log[slot.i] || log[slot.i].id !== slot.s.id) return null;
        return log[slot.i];
    }

    function statusChip(state) {
        const st = STATUS[state];
        const chip = el('span', 'status ' + st.cls);
        chip.innerHTML = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + st.icon + '</svg>';
        chip.appendChild(document.createTextNode(st.label));
        return chip;
    }

    function joinList(items) {
        if (items.length <= 1) return items.join('');
        return items.slice(0, -1).join(', ') + ' and ' + items[items.length - 1];
    }

    // What happens to each subject if every unmarked class that day is missed.
    function forecast(slots, key, off, d) {
        const pending = {};
        slots.forEach(function (slot) {
            if (!slotEntry(key, slot)) pending[slot.s.id] = (pending[slot.s.id] || 0) + 1;
        });
        const ids = Object.keys(pending);
        if (!ids.length) return null;
        const when = off === 0 ? 'the rest of today' : off === 1 ? 'tomorrow' : DAY_NAMES[d.getDay()] + '’s classes';
        const hurt = [];
        ids.forEach(function (id) {
            const s = data.subjects[findSubject(id)];
            const after = analyze(s.attended, s.total + pending[id], minFor(s));
            if (after.state === 'risk' || after.state === 'impossible') hurt.push(s.name + ' at risk (' + fmtPct(after.pct) + ')');
            else if (after.state === 'edge') hurt.push(s.name + ' on the edge');
        });
        return hurt.length
            ? { ok: false, text: 'Skipping ' + when + ' would put ' + joinList(hurt) + '.' }
            : { ok: true, text: 'Skipping ' + when + ' would keep every subject safe.' };
    }

    function renderToday() {
        const body = document.getElementById('todayBody');
        if (!body) return;
        const d = viewDate();
        const key = dayKey(d);
        const off = viewOffset;
        document.getElementById('todayTitle').textContent = dayLabel(off, d);
        document.getElementById('todayDate').textContent = d.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
        document.getElementById('prevDay').disabled = off <= -MAX_OFFSET;
        document.getElementById('nextDay').disabled = off >= MAX_OFFSET;
        document.getElementById('backToToday').hidden = off === 0;
        body.textContent = '';

        if (!data.subjects.length) {
            body.appendChild(el('p', 'empty-state', 'Add your subjects below, then set up your weekly timetable to mark each day’s classes in one tap.'));
            return;
        }
        if (!hasTimetable()) {
            const wrap = el('div', 'empty-state');
            wrap.appendChild(el('p', null, 'Set up your weekly timetable to mark each day’s classes in one tap.'));
            const b = el('button', 'btn btn-secondary', 'Set Up Timetable');
            b.type = 'button';
            b.dataset.action = 'open-timetable';
            wrap.appendChild(b);
            body.appendChild(wrap);
            return;
        }

        const slots = slotsFor(d);
        if (!slots.length) {
            body.appendChild(el('p', 'empty-state', 'No classes on ' + DAY_NAMES[d.getDay()] + '.'));
            return;
        }

        const future = off > 0;
        const ul = el('ul', 'today-list');
        ul.setAttribute('aria-label', 'Classes on ' + DAY_NAMES[d.getDay()]);
        let unmarked = 0;

        slots.forEach(function (slot) {
            const s = slot.s;
            const r = analyze(s.attended, s.total, minFor(s));
            const entry = slotEntry(key, slot);
            const li = el('li', 'slot' + (entry ? ' is-marked' : ''));

            const info = el('div', 'slot-info');
            info.appendChild(el('p', 'slot-name', s.name));
            const meta = el('p', 'slot-meta');
            meta.appendChild(statusChip(r.state));
            if (r.pct !== null) meta.appendChild(el('span', null, fmtPct(r.pct)));
            info.appendChild(meta);
            li.appendChild(info);

            const actions = el('div', 'slot-actions');
            if (entry) {
                const done = el('span', 'slot-done ' + (entry.v === 'a' ? 'is-attended' : 'is-missed'));
                done.innerHTML = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' +
                    (entry.v === 'a' ? '<path d="M3.5 8.5l3 3 6-7"/>' : '<path d="M4 4l8 8M12 4l-8 8"/>') + '</svg>';
                done.appendChild(document.createTextNode(entry.v === 'a' ? 'Attended' : 'Missed'));
                const undo = el('button', 'btn btn-quiet', 'Undo');
                undo.type = 'button';
                undo.dataset.action = 'slot-undo';
                undo.dataset.slot = slot.i;
                undo.setAttribute('aria-label', 'Undo ' + s.name + ' ' + (entry.v === 'a' ? 'attended' : 'missed'));
                actions.append(done, undo);
            } else if (!future) {
                unmarked++;
                const a = el('button', 'btn btn-primary', 'Attended');
                a.type = 'button';
                a.dataset.action = 'slot-attended';
                a.dataset.slot = slot.i;
                a.setAttribute('aria-label', 'Mark ' + s.name + ' attended');
                const m = el('button', 'btn btn-secondary', 'Missed');
                m.type = 'button';
                m.dataset.action = 'slot-missed';
                m.dataset.slot = slot.i;
                m.setAttribute('aria-label', 'Mark ' + s.name + ' missed');
                actions.append(a, m);
            }
            if (actions.childNodes.length) li.appendChild(actions);
            ul.appendChild(li);
        });
        body.appendChild(ul);

        if (off >= 0) {
            const f = forecast(slots, key, off, d);
            if (f) body.appendChild(el('p', 'forecast ' + (f.ok ? 'is-ok' : 'is-warn'), f.text));
        }

        if (unmarked > 1) {
            const all = el('button', 'btn btn-quiet btn-block', 'Mark All Attended');
            all.type = 'button';
            all.dataset.action = 'slot-all';
            body.appendChild(all);
        }
    }

    function slotButton(slot, action) {
        return function () {
            return document.querySelector('#todayBody [data-slot="' + slot + '"][data-action="' + action + '"]') ||
                document.querySelector('#todayBody [data-slot="' + slot + '"]') ||
                document.getElementById('todayTitle');
        };
    }

    function markSlot(slotIndex, attended) {
        const d = viewDate();
        const key = dayKey(d);
        const slot = slotsFor(d).filter(function (x) { return x.i === slotIndex; })[0];
        if (!slot || slotEntry(key, slot)) return;
        const prev = snapshot();
        slot.s.total += 1;
        if (attended) slot.s.attended += 1;
        (data.log[key] = data.log[key] || {})[slotIndex] = { id: slot.s.id, v: attended ? 'a' : 'm' };
        save();
        render(slotButton(slotIndex, 'slot-undo'));
        ST.toast(slot.s.name + ': marked ' + (attended ? 'attended' : 'missed') + ' (' + slot.s.attended + ' of ' + slot.s.total + ')', {
            actionLabel: 'Undo',
            onAction: function () { restore(prev, slotButton(slotIndex, attended ? 'slot-attended' : 'slot-missed')); }
        });
    }

    function unmarkSlot(slotIndex) {
        const d = viewDate();
        const key = dayKey(d);
        const slot = slotsFor(d).filter(function (x) { return x.i === slotIndex; })[0];
        const entry = slot && slotEntry(key, slot);
        if (!entry) return;
        const s = slot.s;
        s.total = Math.max(0, s.total - 1);
        if (entry.v === 'a') s.attended = Math.max(0, s.attended - 1);
        s.attended = Math.min(s.attended, s.total);
        delete data.log[key][slotIndex];
        save();
        render(slotButton(slotIndex, 'slot-attended'));
        ST.toast(s.name + ': unmarked (' + s.attended + ' of ' + s.total + ')');
    }

    function markAll() {
        const d = viewDate();
        const key = dayKey(d);
        const todo = slotsFor(d).filter(function (slot) { return !slotEntry(key, slot); });
        if (!todo.length) return;
        const prev = snapshot();
        data.log[key] = data.log[key] || {};
        todo.forEach(function (slot) {
            slot.s.total += 1;
            slot.s.attended += 1;
            data.log[key][slot.i] = { id: slot.s.id, v: 'a' };
        });
        save();
        render('todayTitle');
        ST.toast('Marked ' + classes(todo.length) + ' attended', {
            actionLabel: 'Undo',
            onAction: function () { restore(prev, 'todayTitle'); }
        });
    }

    function initToday() {
        const card = document.getElementById('today');
        if (!card) return;
        document.getElementById('prevDay').addEventListener('click', function () {
            if (viewOffset > -MAX_OFFSET) { viewOffset--; renderToday(); }
        });
        document.getElementById('nextDay').addEventListener('click', function () {
            if (viewOffset < MAX_OFFSET) { viewOffset++; renderToday(); }
        });
        document.getElementById('backToToday').addEventListener('click', function () {
            viewOffset = 0;
            renderToday();
            document.getElementById('todayTitle').focus();
        });
        document.getElementById('todayBody').addEventListener('click', function (e) {
            const btn = e.target.closest('button[data-action]');
            if (!btn) return;
            const slot = Number(btn.dataset.slot);
            switch (btn.dataset.action) {
                case 'slot-attended': markSlot(slot, true); break;
                case 'slot-missed': markSlot(slot, false); break;
                case 'slot-undo': unmarkSlot(slot); break;
                case 'slot-all': markAll(); break;
                case 'open-timetable': {
                    const tt = document.getElementById('timetableCard');
                    tt.open = true;
                    tt.scrollIntoView({ block: 'start' });
                    const first = tt.querySelector('select');
                    if (first) first.focus();
                    break;
                }
            }
        });
    }

    // ---------- Weekly timetable editor ----------

    function renderTimetable() {
        const body = document.getElementById('timetableBody');
        if (!body) return;
        body.textContent = '';
        if (!data.subjects.length) {
            body.appendChild(el('p', 'empty-state', 'Add a subject first. Then pick which days it’s on.'));
            return;
        }
        WEEK_ORDER.forEach(function (day) {
            const row = el('div', 'tt-day');
            const name = el('h3', 'tt-day-name', DAY_NAMES[day]);
            name.id = 'tt-name-' + day;
            row.appendChild(name);

            const ids = data.timetable[day] || [];
            const chips = el('ul', 'tt-chips');
            chips.setAttribute('aria-labelledby', name.id);
            ids.forEach(function (id, idx) {
                const k = findSubject(id);
                if (k === -1) return;
                const li = el('li', 'tt-chip');
                li.appendChild(el('span', null, data.subjects[k].name));
                const x = el('button', 'tt-remove');
                x.type = 'button';
                x.dataset.action = 'tt-remove';
                x.dataset.day = day;
                x.dataset.idx = idx;
                x.setAttribute('aria-label', 'Remove ' + data.subjects[k].name + ' from ' + DAY_NAMES[day]);
                x.innerHTML = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4.5 4.5l7 7M11.5 4.5l-7 7"/></svg>';
                li.appendChild(x);
                chips.appendChild(li);
            });
            if (!chips.childNodes.length) chips.appendChild(el('li', 'tt-none', 'No classes'));
            row.appendChild(chips);

            const label = el('label', 'visually-hidden', 'Add a class on ' + DAY_NAMES[day]);
            label.htmlFor = 'tt-add-' + day;
            const sel = document.createElement('select');
            sel.id = 'tt-add-' + day;
            sel.className = 'tt-add';
            sel.dataset.day = day;
            sel.appendChild(new Option('Add a class…', ''));
            data.subjects.forEach(function (s) { sel.appendChild(new Option(s.name, s.id)); });
            row.append(label, sel);
            body.appendChild(row);
        });
    }

    function initTimetable() {
        const body = document.getElementById('timetableBody');
        if (!body) return;
        body.addEventListener('change', function (e) {
            const sel = e.target.closest('select.tt-add');
            if (!sel || !sel.value) return;
            const day = sel.dataset.day;
            const k = findSubject(sel.value);
            (data.timetable[day] = data.timetable[day] || []).push(sel.value);
            save();
            render('tt-add-' + day);
            ST.toast('Added ' + data.subjects[k].name + ' on ' + DAY_NAMES[day]);
        });
        body.addEventListener('click', function (e) {
            const btn = e.target.closest('button[data-action="tt-remove"]');
            if (!btn) return;
            const day = btn.dataset.day;
            const idx = Number(btn.dataset.idx);
            const list = data.timetable[day] || [];
            const prev = snapshot();
            const k = findSubject(list[idx]);
            const name = k === -1 ? 'class' : data.subjects[k].name;
            list.splice(idx, 1);
            save();
            render('tt-add-' + day);
            ST.toast('Removed ' + name + ' from ' + DAY_NAMES[day], {
                actionLabel: 'Undo',
                onAction: function () { restore(prev, 'tt-add-' + day); }
            });
        });
    }

    // ---------- Quick check (one-off, not saved to subjects) ----------

    function initQuickCheck() {
        const form = document.getElementById('attendanceForm');
        const attendedEl = document.getElementById('attendedClasses');
        const totalEl = document.getElementById('totalClasses');
        const percentEl = document.getElementById('percentage');
        const output = document.getElementById('output');

        const saved = ST.store.get(QUICK_KEY, null);
        if (saved) {
            if (saved.attended !== undefined) attendedEl.value = saved.attended;
            if (saved.total !== undefined) totalEl.value = saved.total;
            if (saved.percent !== undefined) percentEl.value = saved.percent;
        }

        function validate(onlyTouched) {
            const attended = ST.parseNumber(attendedEl.value);
            const total = ST.parseNumber(totalEl.value);
            const percent = ST.parseNumber(percentEl.value);
            let ok = true;

            function check(input, message) {
                if (input.value.trim() === '' && onlyTouched) { ST.setFieldError(input, ''); return false; }
                return ST.setFieldError(input, message);
            }

            let totalMsg = '';
            if (totalEl.value.trim() === '') totalMsg = 'Enter the total number of classes held so far.';
            else if (!Number.isInteger(total) || total < 1) totalMsg = 'Enter a whole number of classes, 1 or more.';
            ok = check(totalEl, totalMsg) && ok;

            let attendedMsg = '';
            if (attendedEl.value.trim() === '') attendedMsg = 'Enter how many classes you attended.';
            else if (!Number.isInteger(attended) || attended < 0) attendedMsg = 'Enter a whole number of classes, 0 or more.';
            else if (Number.isInteger(total) && attended > total) attendedMsg = 'Classes attended can’t be more than total classes.';
            ok = check(attendedEl, attendedMsg) && ok;

            let percentMsg = '';
            if (percentEl.value.trim() === '') percentMsg = 'Enter your minimum attendance percentage.';
            else if (!(percent > 0 && percent <= 100)) percentMsg = 'Enter a percentage from 1 to 100.';
            ok = check(percentEl, percentMsg) && ok;

            return { ok: ok, attended: attended, total: total, percent: percent };
        }

        function calculate() {
            const v = validate(false);
            if (!v.ok) {
                const firstInvalid = form.querySelector('[aria-invalid="true"]');
                if (firstInvalid) firstInvalid.focus();
                ST.showResult(output, 'empty', null, null, 'Fix the highlighted fields to see the result.');
                return;
            }
            ST.store.set(QUICK_KEY, { attended: v.attended, total: v.total, percent: v.percent });

            const r = analyze(v.attended, v.total, v.percent);
            const now = 'You’re at ' + fmtPct(r.pct) + ' (' + v.attended + ' of ' + v.total + '). ';

            if (r.state === 'safe' || r.state === 'edge') {
                ST.showResult(output, 'ok', String(r.canMiss),
                    r.canMiss === 1 ? 'class you can miss' : 'classes you can miss in a row',
                    now + advice(r, v.percent));
            } else if (r.state === 'impossible') {
                ST.showResult(output, 'error', null, 'You can’t reach 100% any more', now + 'Try a lower minimum.');
            } else {
                ST.showResult(output, 'error', String(r.need),
                    r.need === 1 ? 'class to attend' : 'classes to attend in a row',
                    now + 'That brings you back to ' + fmtPct(v.percent) + '.');
            }
        }

        [attendedEl, totalEl, percentEl].forEach(function (input) {
            input.addEventListener('input', function () { validate(true); });
        });

        form.addEventListener('submit', function (e) {
            e.preventDefault();
            calculate();
        });

        if (saved && validate(true).ok) calculate();
    }

    document.addEventListener('DOMContentLoaded', function () {
        initTracker();
        initQuickCheck();
    });
})();
