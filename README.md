# Student Toolz

A free, no-sign-up toolkit for college students — work out how many classes you can skip, calculate your SGPA and CGPA, and merge PDFs, all in the browser.

**Live site:** [student-tools-topaz.vercel.app](https://student-tools-topaz.vercel.app/)

## Tools

| Tool | What it does |
|---|---|
| **Attendance** | Keep a list of subjects, each marked *Safe*, *On the edge* or *At risk* against your minimum (e.g. 75%), or against its own minimum (e.g. 80% for a lab). Add a **Weekly Timetable** and the **Today** card lists the day's classes with one-tap **Attended** / **Missed** (with Undo), a **Mark All Attended** button, and a warning if skipping the rest of the day would put a subject at risk. You can go back up to a week to mark days you missed. A **Quick Check** below does a one-off calculation of how many classes you can skip or need to attend. |
| **SGPA Calculator** | Pick a grade and credits for each subject; computes your semester GPA on a 10-point scale (S = 10, A = 9, B = 8, C = 7, D = 6, E = 5, F = 0). A failed subject still counts its credits, at 0 points. **Add to CGPA** sends the result to the CGPA calculator as the next semester. |
| **CGPA Calculator** | Enter each semester's SGPA and credits; computes your credit-weighted cumulative GPA. **Target CGPA** tells you the SGPA you need next semester to reach a goal (or how many semesters it would take). **Convert to Percentage** offers common formulas: ×9.5, ×10, (CGPA − 0.75) × 10 and (CGPA − 0.5) × 10. |
| **PDF Combiner** | Select several PDFs and merge them into one file — entirely in your browser, nothing is uploaded. |

On wider screens each tool's cards sit side by side. On phones they become swipeable panels: swipe left or right (or tap the tabs above them) to switch, and each panel scrolls on its own, so the page never turns into one endless scroll.

New here? **How to Use** (`how-to-use.html`, linked from the top bar of every page) has a short animated walkthrough of each tool. Tap any step to jump to it, and use Play/Pause to control it.

## Privacy

There's no backend or database. Everything runs in the browser. Your subjects, grades, credits and attendance numbers are saved in your browser's **localStorage** on your own device so they're still there next time you visit (data saved by the older cookie-based version is moved over automatically). **Clear Saved Grades** removes it, with an Undo. PDF merging runs locally with [pdf-lib](https://pdf-lib.js.org/).

## Tech stack

Plain HTML, CSS and JavaScript — no build step. PDF merging uses `pdf-lib` from cdnjs.

## Accessibility

- Follows the system light/dark appearance and respects Increase Contrast, Reduce Motion and Reduce Transparency.
- Pinch-zoom is allowed; text uses `rem` so it scales with browser settings.
- Walkthrough animations play only while visible, can be paused, and don't autoplay when Reduce Motion is on: the steps can still be stepped through without movement.
- Every control is at least 44×44 px, labelled, and reachable by keyboard; results are announced to screen readers.

## Running locally

```bash
git clone https://github.com/Mdr-Pranav/StudentTools.git
cd StudentTools
python3 -m http.server 8000   # or just open index.html in a browser
```

Then open http://localhost:8000.

## Project structure

```
StudentTools/
├── index.html                 # Landing page with a live attendance demo
├── how-to-use.html            # Animated walkthroughs + FAQ
├── attendance-calculator.html
├── sgpa-calc.html
├── cgpa-calculator.html
├── pdf.html                   # PDF combiner
├── favicon.png
├── CSS/common.css             # Light/dark themes, reduced motion, shared components
├── CSS/demo.css               # Home page, How to Use page, walkthrough animations
└── Javascript/                # common.js (storage, toast, form helpers), attendance.js, sgpa.js, cgpa.js, pdf.js,
                               # demo.js (walkthrough player, tabs, scroll reveal), swipe.js (phone panels)
```

## License

[MIT](LICENSE)
