// Animated walkthroughs for the home page and the How to Use page.
// Each demo is a list of steps; each step is a list of actions run against a
// mock screen (.demo-stage). Jumping to step N resets the mock and replays
// steps 0..N-1 instantly, so any step can be shown at any time.
(function () {
    'use strict';

    const reduceMQ = window.matchMedia('(prefers-reduced-motion: reduce)');
    const reduced = function () { return reduceMQ.matches; };
    const ABORT = { abort: true };
    const wait = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };

    // ---------- Engine ----------

    function Demo(root, cfg) {
        this.root = root;
        this.cfg = cfg;
        this.stage = root.querySelector('.demo-stage');
        this.cursor = document.createElement('span');
        this.cursor.className = 'demo-cursor';
        this.stage.appendChild(this.cursor);
        this.toggleBtn = root.querySelector('[data-demo-toggle]');
        this.restartBtn = root.querySelector('[data-demo-restart]');
        this.caption = root.querySelector('[data-demo-caption]');
        this.list = root.querySelector('.demo-steps');
        this.idx = 0;
        this.token = 0;
        this.playing = false;
        this.userPaused = false;
        this.userPlayed = false;
        this.done = false;
        this.visible = false;
        this.active = true;
        this.s = {};
        this.buttons = [];
        this.buildList();
        this.bind();
        this.showStatic(0);
    }

    Demo.prototype.q = function (sel) { return this.stage.querySelector(sel); };
    Demo.prototype.qa = function (sel) { return Array.prototype.slice.call(this.stage.querySelectorAll(sel)); };

    Demo.prototype.buildList = function () {
        if (!this.list) return;
        const self = this;
        this.cfg.steps.forEach(function (step, i) {
            const li = document.createElement('li');
            const b = document.createElement('button');
            b.type = 'button';
            b.innerHTML = '<span class="step-title"></span><span class="step-body"></span>';
            b.querySelector('.step-title').textContent = step.title;
            b.querySelector('.step-body').textContent = step.body || '';
            b.addEventListener('click', function () { self.jump(i); });
            li.appendChild(b);
            self.list.appendChild(li);
            self.buttons.push(b);
        });
    };

    Demo.prototype.bind = function () {
        const self = this;
        if (this.toggleBtn) this.toggleBtn.addEventListener('click', function () { self.toggle(); });
        if (this.restartBtn) this.restartBtn.addEventListener('click', function () { self.restart(); });
        if ('IntersectionObserver' in window) {
            new IntersectionObserver(function (entries) {
                self.visible = entries[0].isIntersecting;
                self.update();
            }, { threshold: 0.35 }).observe(this.stage);
        } else {
            this.visible = true;
        }
        document.addEventListener('visibilitychange', function () { self.update(); });
        reduceMQ.addEventListener && reduceMQ.addEventListener('change', function () { self.update(); });
        window.addEventListener('resize', function () {
            if (self.lastSel) self.placeCursor(self.lastSel, true);
        });
    };

    Demo.prototype.setActive = function (i) {
        this.buttons.forEach(function (b, k) {
            if (k === i) b.setAttribute('aria-current', 'step'); else b.removeAttribute('aria-current');
            b.classList.toggle('is-done', k < i);
        });
        if (this.caption) {
            const st = this.cfg.steps[i];
            if (st.caption) this.caption.innerHTML = st.caption;
            else {
                this.caption.textContent = '';
                const b = document.createElement('strong');
                b.textContent = (i + 1) + '. ' + st.title + '. ';
                this.caption.appendChild(b);
                this.caption.appendChild(document.createTextNode(st.body || ''));
            }
        }
    };

    Demo.prototype.instantly = function (fn) {
        this.stage.classList.add('is-instant');
        fn();
        void this.stage.offsetWidth;
        this.stage.classList.remove('is-instant');
    };

    Demo.prototype.resetAll = function () {
        this.qa('.is-pressed, .is-focus, .is-flash').forEach(function (el) {
            el.classList.remove('is-pressed', 'is-focus', 'is-flash');
        });
        this.cursor.classList.remove('is-visible', 'is-tap');
        this.lastSel = null;
        this.s = {};
        this.cfg.reset(this);
    };

    // Show the state at the start of step i, without playing it.
    Demo.prototype.showStatic = function (i) {
        const self = this;
        this.token++;
        this.idx = i;
        this.setActive(i);
        this.instantly(function () {
            self.resetAll();
            for (let k = 0; k < i; k++) self.runSync(self.cfg.steps[k]);
        });
        this.updateToggle();
    };

    Demo.prototype.go = async function (i, animate) {
        const self = this;
        const t = ++this.token;
        this.idx = i;
        this.setActive(i);
        this.instantly(function () {
            self.resetAll();
            for (let k = 0; k < i; k++) self.runSync(self.cfg.steps[k]);
        });
        try {
            if (animate) await this.runAnimated(this.cfg.steps[i], t);
            else this.instantly(function () { self.runSync(self.cfg.steps[i]); });
            if (!this.playing) { this.updateToggle(); return; }
            await this.sleep(animate ? (this.cfg.dwell || 1500) : 3200, t);
            if (i + 1 < this.cfg.steps.length) {
                this.go(i + 1, !reduced());
            } else if (this.cfg.loop) {
                await this.sleep(1000, t);
                this.go(0, !reduced());
            } else {
                this.playing = false;
                this.done = true;
                this.cursor.classList.remove('is-visible');
                this.buttons.forEach(function (b) { b.classList.add('is-done'); });
                this.updateToggle();
            }
        } catch (e) {
            if (e !== ABORT) throw e;
        }
    };

    Demo.prototype.sleep = async function (ms, t) {
        await wait(ms);
        if (t !== this.token) throw ABORT;
    };

    Demo.prototype.placeCursor = function (sel) {
        const el = this.q(sel);
        if (!el) return;
        this.lastSel = sel;
        const s = this.stage.getBoundingClientRect();
        const r = el.getBoundingClientRect();
        const x = r.left - s.left + Math.min(r.width * 0.6, r.width - 14);
        const y = r.top - s.top + r.height * 0.62;
        this.cursor.style.transform = 'translate(' + x + 'px,' + y + 'px)';
        this.cursor.classList.add('is-visible');
    };

    Demo.prototype.runSync = function (step) {
        const self = this;
        step.actions.forEach(function (a) {
            switch (a[0]) {
                case 'move': self.placeCursor(a[1]); break;
                case 'type': self.q(a[1]).textContent = a[2]; break;
                case 'do': a[1](self, false); break;
            }
        });
    };

    Demo.prototype.runAnimated = async function (step, t) {
        for (const a of step.actions) {
            if (t !== this.token) throw ABORT;
            switch (a[0]) {
                case 'move':
                    this.placeCursor(a[1]);
                    await this.sleep(a[2] || 650, t);
                    break;
                case 'tap': {
                    const target = this.lastSel ? this.q(this.lastSel) : null;
                    this.cursor.classList.remove('is-tap');
                    void this.cursor.offsetWidth;
                    this.cursor.classList.add('is-tap');
                    if (target) target.classList.add('is-pressed');
                    await this.sleep(150, t);
                    if (target) target.classList.remove('is-pressed');
                    await this.sleep(a[1] || 200, t);
                    break;
                }
                case 'type': {
                    const el = this.q(a[1]);
                    el.textContent = '';
                    el.classList.add('is-focus');
                    for (const ch of a[2]) {
                        el.textContent += ch;
                        await this.sleep(75, t);
                    }
                    await this.sleep(150, t);
                    el.classList.remove('is-focus');
                    break;
                }
                case 'do': a[1](this, true); break;
                case 'wait': await this.sleep(a[1], t); break;
            }
        }
    };

    // Number tween that stops when the demo moves on.
    Demo.prototype.tween = function (el, to, decimals, animate, suffix) {
        suffix = suffix || '';
        if (!animate) { el.textContent = to.toFixed(decimals) + suffix; return; }
        const t = this.token;
        const start = performance.now();
        const dur = 700;
        const step = function (now) {
            if (t !== this.token) return;
            const k = Math.min(1, (now - start) / dur);
            const e = 1 - Math.pow(1 - k, 3);
            el.textContent = (to * e).toFixed(decimals) + suffix;
            if (k < 1) requestAnimationFrame(step);
        }.bind(this);
        requestAnimationFrame(step);
    };

    Demo.prototype.shouldPlay = function () {
        if (!this.active || !this.visible || document.hidden || this.done) return false;
        if (this.userPaused) return false;
        return this.userPlayed || (!reduced() && this.cfg.autoplay !== false);
    };

    Demo.prototype.update = function () {
        const want = this.shouldPlay();
        if (want && !this.playing) {
            this.playing = true;
            this.go(this.idx, !reduced());
        } else if (!want && this.playing) {
            this.playing = false;
            this.showStatic(this.idx);
        }
        this.updateToggle();
    };

    Demo.prototype.updateToggle = function () {
        if (!this.toggleBtn) return;
        const label = this.playing ? 'Pause' : (this.done ? 'Replay' : 'Play');
        const icon = this.playing
            ? '<path d="M6 4v12M14 4v12"/>'
            : (this.done ? '<path d="M4 10a6 6 0 1 0 2-4.5M4 3v3.5h3.5"/>' : '<path d="M6 4l10 6-10 6z"/>');
        this.toggleBtn.innerHTML = '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + icon + '</svg>' + label;
    };

    Demo.prototype.toggle = function () {
        if (this.playing) {
            this.userPaused = true;
            this.userPlayed = false;
        } else {
            if (this.done) { this.done = false; this.idx = 0; }
            this.userPaused = false;
            this.userPlayed = true;
        }
        this.update();
    };

    Demo.prototype.restart = function () {
        this.done = false;
        this.userPaused = false;
        this.userPlayed = true;
        this.idx = 0;
        if (this.playing) this.go(0, !reduced());
        else this.update();
    };

    // Clicking a step plays just that step, then stops.
    Demo.prototype.jump = function (i) {
        this.userPaused = true;
        this.userPlayed = false;
        this.playing = false;
        this.done = false;
        this.go(i, !reduced());
        this.updateToggle();
    };

    Demo.prototype.setActiveDemo = function (on) {
        this.active = on;
        this.update();
    };

    // ---------- Shared mock helpers ----------

    function show(el, on) { el.classList.toggle('is-off', !on); }
    function gone(el, on) { el.classList.toggle('m-gone', on); }

    function bump(el, animate) {
        if (!animate) return;
        el.classList.remove('bump');
        void el.offsetWidth;
        el.classList.add('bump');
    }

    function flash(d, sel, text, animate) {
        const el = d.q(sel);
        el.textContent = text;
        if (!animate) return;
        el.classList.add('is-flash');
        setTimeout(function () { el.classList.remove('is-flash'); }, 450);
    }

    // Same rules as the Attendance page (Javascript/attendance.js).
    const EPS = 1e-9;
    const MIN = 75;

    function analyze(a, t) {
        const pct = (a / t) * 100;
        if (pct + EPS >= MIN) {
            const canMiss = Math.max(0, Math.floor((100 * a) / MIN - t + EPS));
            return canMiss > 0
                ? { state: 'safe', pct: pct, text: 'Can miss ' + canMiss + ' more' }
                : { state: 'edge', pct: pct, text: 'Don’t miss the next one' };
        }
        const need = Math.max(0, Math.ceil((MIN * t - 100 * a) / (100 - MIN) - EPS));
        return { state: 'risk', pct: pct, text: need === 1 ? 'Attend the next one to reach 75%' : 'Attend the next ' + need + ' to reach 75%' };
    }

    const STATUS = {
        safe: ['Safe', 'status-safe', '<path d="M3.5 8.5l3 3 6-7"/>'],
        edge: ['On the edge', 'status-edge', '<path d="M8 3.5v5M8 11.5v.5"/>'],
        risk: ['At risk', 'status-risk', '<path d="M4 4l8 8M12 4l-8 8"/>']
    };

    function renderSubject(d, animate) {
        const a = d.s.a, t = d.s.t;
        const r = analyze(a, t);
        const card = d.q('[data-t=subject]');
        const pctEl = d.q('[data-t=pct]');
        const status = d.q('[data-t=status]');
        const prev = card.getAttribute('data-state');
        pctEl.textContent = (Math.round(r.pct * 10) / 10) + '%';
        d.q('[data-t=count]').textContent = a + '/' + t;
        d.q('[data-t=fill]').style.transform = 'scaleX(' + (r.pct / 100) + ')';
        d.q('[data-t=advice]').textContent = r.text;
        const st = STATUS[r.state];
        status.className = 'status ' + st[1];
        status.innerHTML = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + st[2] + '</svg>' + st[0];
        card.classList.toggle('is-risk', r.state === 'risk');
        card.classList.toggle('is-edge', r.state === 'edge');
        card.setAttribute('data-state', r.state);
        bump(pctEl, animate);
        if (prev !== r.state) bump(status, animate);
    }

    function mark(attended) {
        return ['do', function (d, animate) {
            d.s.t += 1;
            if (attended) d.s.a += 1;
            renderSubject(d, animate);
        }];
    }

    function tapMark(attended) {
        return [['tap', 250], mark(attended), ['wait', 650]];
    }

    // ---------- Demo scripts ----------

    const CONFIGS = {};

    CONFIGS.hero = {
        loop: true,
        dwell: 1200,
        reset: function (d) {
            d.s.a = 30;
            d.s.t = 36;
            renderSubject(d, false);
        },
        steps: [
            { title: 'Tap Missed when you skip a class.',
              caption: '<strong>Skipped a class?</strong> Tap Missed. The card updates right away.',
              actions: [['wait', 700], ['move', '[data-t=missed]']].concat(tapMark(false)) },
            { title: 'It counts down what you can still miss.',
              caption: '<strong>It counts down</strong> how many more classes you can miss.',
              actions: [].concat(tapMark(false), tapMark(false)) },
            { title: 'Below 75%, it tells you how to recover.',
              caption: '<strong>Below 75%?</strong> It tells you exactly how many classes to attend.',
              actions: [].concat(tapMark(false), tapMark(false)) },
            { title: 'Tap Attended to climb back.',
              caption: '<strong>Tap Attended</strong> after each class to climb back over the line.',
              actions: [['move', '[data-t=attended]']].concat(tapMark(true), tapMark(true), tapMark(true)) }
        ]
    };

    CONFIGS.attendance = {
        reset: function (d) {
            ['name', 'att', 'tot'].forEach(function (k) { d.q('[data-t=' + k + ']').textContent = ''; });
            gone(d.q('[data-t=addform]'), false);
            gone(d.q('[data-t=subject]'), true);
            show(d.q('[data-t=subject]'), false);
            d.s.a = 30;
            d.s.t = 36;
        },
        steps: [
            { title: 'Add a subject',
              body: 'Type its name and the classes you’ve had so far, then tap Add Subject.',
              actions: [
                  ['move', '[data-t=name]'], ['tap'], ['type', '[data-t=name]', 'Physics'],
                  ['move', '[data-t=att]'], ['tap'], ['type', '[data-t=att]', '30'],
                  ['move', '[data-t=tot]'], ['tap'], ['type', '[data-t=tot]', '36'],
                  ['move', '[data-t=add]'], ['tap', 300],
                  ['do', function (d, animate) {
                      gone(d.q('[data-t=addform]'), true);
                      const card = d.q('[data-t=subject]');
                      gone(card, false);
                      renderSubject(d, false);
                      void card.offsetWidth;
                      show(card, true);
                  }]
              ] },
            { title: 'Tap Missed when you skip a class',
              body: 'Each tap adds one class and updates the count. Tapped by mistake? Every tap comes with Undo.',
              actions: [['move', '[data-t=missed]']].concat(tapMark(false)) },
            { title: 'Watch the status change',
              body: 'At the minimum, it turns On the edge. Below it, it turns At risk and says how to recover.',
              actions: [].concat(tapMark(false), tapMark(false), tapMark(false), tapMark(false)) },
            { title: 'Tap Attended to recover',
              body: 'It counts down the classes you need until you’re back at 75%.',
              actions: [['move', '[data-t=attended]']].concat(tapMark(true), tapMark(true), tapMark(true)) }
        ]
    };

    const GRADES = [['S (10)', 10, 4], ['A (9)', 9, 3], ['B (8)', 8, 3]];

    CONFIGS.sgpa = {
        reset: function (d) {
            d.q('[data-t=count]').textContent = '';
            d.qa('[data-t=row]').forEach(function (r) { show(r, false); });
            d.qa('.m-grade').forEach(function (el) { el.textContent = 'Grade'; });
            d.qa('.m-credit').forEach(function (el) { el.textContent = 'Credits'; });
            d.q('[data-t=value]').textContent = '–';
            d.q('[data-t=label]').textContent = 'Your SGPA appears here';
            const add = d.q('[data-t=add]');
            add.textContent = 'Add to CGPA';
            add.classList.remove('is-success');
            show(add, false);
            show(d.q('[data-t=toast]'), false);
        },
        steps: [
            { title: 'Set the number of subjects',
              body: 'One row appears for each subject.',
              actions: [
                  ['move', '[data-t=count]'], ['tap'], ['type', '[data-t=count]', '3'],
                  ['do', function (d) { d.qa('[data-t=row]').forEach(function (r) { show(r, true); }); }],
                  ['wait', 500]
              ] },
            { title: 'Pick a grade and credits',
              body: 'Choose from the lists, so there’s nothing to mistype. An F still counts its credits, at 0 points.',
              actions: [].concat.apply([], GRADES.map(function (g, i) {
                  const n = i + 1;
                  return [
                      ['move', '[data-t=g' + n + ']', 500], ['tap'],
                      ['do', function (d, animate) { flash(d, '[data-t=g' + n + ']', g[0], animate); }],
                      ['move', '[data-t=c' + n + ']', 450], ['tap'],
                      ['do', function (d, animate) { flash(d, '[data-t=c' + n + ']', String(g[2]), animate); }]
                  ];
              })) },
            { title: 'Tap Calculate SGPA',
              body: 'The result is weighted by credits: (10×4 + 9×3 + 8×3) ÷ 10.',
              actions: [
                  ['move', '[data-t=calc]'], ['tap', 250],
                  ['do', function (d, animate) {
                      d.tween(d.q('[data-t=value]'), 9.1, 2, animate);
                      d.q('[data-t=label]').textContent = 'SGPA over 10 credits';
                      show(d.q('[data-t=add]'), true);
                  }],
                  ['wait', 800]
              ] },
            { title: 'Add it to your CGPA',
              body: 'One tap saves it as your next semester on the CGPA page. The message has Undo.',
              actions: [
                  ['move', '[data-t=add]'], ['tap', 250],
                  ['do', function (d) {
                      const add = d.q('[data-t=add]');
                      add.textContent = 'Added as Semester 3';
                      add.classList.add('is-success');
                      show(d.q('[data-t=toast]'), true);
                  }],
                  ['wait', 600]
              ] }
        ]
    };

    function scrollTo(d, sel) {
        const inner = d.q('.m-scroll');
        const view = d.q('.m-screen');
        const target = d.q(sel);
        const max = Math.max(0, inner.scrollHeight - view.clientHeight);
        const y = Math.min(max, Math.max(0, target.offsetTop - 4));
        inner.style.transform = 'translateY(' + (-y) + 'px)';
    }

    const CGPA = (8.5 * 20 + 9.1 * 22) / 42;          // 8.81
    const CGPA2 = Number(CGPA.toFixed(2));
    const NEED = Math.ceil(((9 * 64 - 370.2) / 22) * 100 - 1e-9) / 100;   // 9.36
    const pct = function (x) { return Math.round(x * 100) / 100; };

    CONFIGS.cgpa = {
        reset: function (d) {
            ['s1', 'c1', 's2', 'c2', 'target', 'next'].forEach(function (k) { d.q('[data-t=' + k + ']').textContent = ''; });
            d.q('[data-t=value]').textContent = '–';
            d.q('[data-t=label]').textContent = 'Your CGPA appears here';
            d.q('[data-t=need]').textContent = '–';
            d.q('[data-t=needlabel]').textContent = 'SGPA needed next semester';
            d.q('[data-t=pct]').textContent = '–';
            d.qa('.m-seg span').forEach(function (s, i) { s.classList.toggle('is-on', i === 0); });
            d.q('.m-scroll').style.transform = '';
        },
        steps: [
            { title: 'Enter each semester',
              body: 'Type each semester’s SGPA and credits, or send them over from the SGPA page.',
              actions: [
                  ['move', '[data-t=s1]'], ['tap'], ['type', '[data-t=s1]', '8.50'],
                  ['move', '[data-t=c1]', 450], ['tap'], ['type', '[data-t=c1]', '20'],
                  ['move', '[data-t=s2]'], ['tap'], ['type', '[data-t=s2]', '9.10'],
                  ['move', '[data-t=c2]', 450], ['tap'], ['type', '[data-t=c2]', '22']
              ] },
            { title: 'Calculate your CGPA',
              body: 'It’s weighted by credits, so heavier semesters count more.',
              actions: [
                  ['move', '[data-t=calc]'], ['tap', 250],
                  ['do', function (d, animate) {
                      d.tween(d.q('[data-t=value]'), CGPA2, 2, animate);
                      d.q('[data-t=label]').textContent = 'CGPA over 42 credits';
                  }],
                  ['wait', 900]
              ] },
            { title: 'Find the SGPA you need',
              body: 'Enter a target CGPA and next semester’s credits. It works out the SGPA that gets you there.',
              actions: [
                  ['do', function (d) { scrollTo(d, '[data-t=targetcard]'); }], ['wait', 600],
                  ['move', '[data-t=target]'], ['tap'], ['type', '[data-t=target]', '9.00'],
                  ['move', '[data-t=next]', 450], ['tap'], ['type', '[data-t=next]', '22'],
                  ['move', '[data-t=calc2]'], ['tap', 250],
                  ['do', function (d, animate) { d.tween(d.q('[data-t=need]'), NEED, 2, animate); }],
                  ['wait', 900]
              ] },
            { title: 'Convert to a percentage',
              body: 'Your CGPA is filled in. Pick the formula your university uses.',
              actions: [
                  ['do', function (d, animate) {
                      scrollTo(d, '[data-t=pctcard]');
                      d.tween(d.q('[data-t=pct]'), pct(CGPA2 * 9.5), 2, animate, '%');
                  }],
                  ['wait', 1300],
                  ['move', '[data-t=x10]'], ['tap', 200],
                  ['do', function (d, animate) {
                      d.qa('.m-seg span').forEach(function (s) { s.classList.toggle('is-on', s.getAttribute('data-t') === 'x10'); });
                      flash(d, '[data-t=pct]', pct(CGPA2 * 10).toFixed(2) + '%', animate);
                  }],
                  ['wait', 600]
              ] }
        ]
    };

    CONFIGS.pdf = {
        reset: function (d) {
            const files = d.q('[data-t=files]');
            files.classList.remove('is-merging');
            gone(files, false);
            d.qa('[data-t=file]').forEach(function (f) { show(f, false); });
            gone(d.q('[data-t=merged]'), true);
            show(d.q('[data-t=merged]'), false);
            d.q('[data-t=combine]').textContent = 'Combine PDFs';
            gone(d.q('[data-t=download]'), true);
            show(d.q('[data-t=done]'), false);
        },
        steps: [
            { title: 'Choose your PDFs',
              body: 'Select two or more. They’re combined in the order you pick them.',
              actions: [
                  ['move', '[data-t=choose]'], ['tap', 300],
                  ['do', function (d) { d.qa('[data-t=file]').forEach(function (f) { show(f, true); }); }],
                  ['wait', 700]
              ] },
            { title: 'Tap Combine PDFs',
              body: 'It all happens on your device. Nothing is uploaded.',
              actions: [
                  ['move', '[data-t=combine]'], ['tap', 200],
                  ['do', function (d) {
                      d.q('[data-t=combine]').textContent = 'Combining…';
                      d.q('[data-t=files]').classList.add('is-merging');
                  }],
                  ['wait', 900],
                  ['do', function (d) {
                      gone(d.q('[data-t=files]'), true);
                      const m = d.q('[data-t=merged]');
                      gone(m, false);
                      void m.offsetWidth;
                      show(m, true);
                      d.q('[data-t=combine]').textContent = 'Combine PDFs';
                      gone(d.q('[data-t=download]'), false);
                  }],
                  ['wait', 500]
              ] },
            { title: 'Download the file',
              body: 'Give it a name first if you like. “.pdf” is added for you.',
              actions: [
                  ['move', '[data-t=download]'], ['tap', 250],
                  ['do', function (d) { show(d.q('[data-t=done]'), true); }],
                  ['wait', 600]
              ] }
        ]
    };

    // ---------- Page wiring ----------

    const demos = {};
    document.querySelectorAll('[data-demo]').forEach(function (root) {
        const name = root.getAttribute('data-demo');
        if (CONFIGS[name]) demos[name] = new Demo(root, CONFIGS[name]);
    });

    // Tabs on the How to Use page.
    const tablist = document.querySelector('[role="tablist"]');
    if (tablist) {
        const tabs = Array.prototype.slice.call(tablist.querySelectorAll('[role="tab"]'));
        const select = function (tab, focus) {
            tabs.forEach(function (t) {
                const on = t === tab;
                t.setAttribute('aria-selected', on ? 'true' : 'false');
                t.tabIndex = on ? 0 : -1;
                const panel = document.getElementById(t.getAttribute('aria-controls'));
                panel.hidden = !on;
                const demo = demos[panel.getAttribute('data-panel')];
                if (demo) demo.setActiveDemo(on);
            });
            if (focus) tab.focus();
            const id = tab.getAttribute('aria-controls').replace('panel-', '');
            if (location.hash !== '#' + id) history.replaceState(null, '', '#' + id);
        };
        tabs.forEach(function (tab, i) {
            tab.addEventListener('click', function () { select(tab, false); });
            tab.addEventListener('keydown', function (e) {
                let j = null;
                if (e.key === 'ArrowRight') j = (i + 1) % tabs.length;
                if (e.key === 'ArrowLeft') j = (i - 1 + tabs.length) % tabs.length;
                if (e.key === 'Home') j = 0;
                if (e.key === 'End') j = tabs.length - 1;
                if (j !== null) { e.preventDefault(); select(tabs[j], true); }
            });
        });
        const fromHash = function () {
            const id = location.hash.slice(1);
            const tab = tabs.find(function (t) { return t.getAttribute('aria-controls') === 'panel-' + id; });
            select(tab || tabs[0], false);
        };
        window.addEventListener('hashchange', fromHash);
        fromHash();
    }

    // Scroll reveal on the home page (only when motion is allowed).
    const revealEls = document.querySelectorAll('[data-reveal], .flow');
    if (!reduced() && 'IntersectionObserver' in window && revealEls.length) {
        document.documentElement.classList.add('js-motion');
        const io = new IntersectionObserver(function (entries) {
            entries.forEach(function (e) {
                if (e.isIntersecting) {
                    e.target.classList.add('is-in');
                    io.unobserve(e.target);
                }
            });
        }, { threshold: 0.2, rootMargin: '0px 0px -40px 0px' });
        revealEls.forEach(function (el) { io.observe(el); });
    }
})();
