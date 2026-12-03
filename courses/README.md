# Courses

Dedicated courses by Sheikh Shakib Hossain. This folder is self-contained and
works over both `https://` (GitHub Pages) and `file://` (opened directly).
The one exception is the slide decks — browsers cannot read local files from a
page opened over `file://`, so the decks need the hosted site.

## Structure

```
courses/
  index.html        # directory page — add a card for each course
  refresh-slides.py # rebuilds every course's slides/manifest.js from the folder
  refresh-slides.sh # wrapper around the above
  install-slide-hook.sh  # installs a git pre-commit hook that does it on commit
  _template/        # starting point for a new course (not published)
    index.html
    styles.css
    scripts.js
  <course-slug>/    # one folder per course
    index.html
    styles.css      # optional, if the course needs its own styles
    scripts.js      # optional
    dc-sim.js       # optional, step-through algorithm simulations
```

## Adding a course

1. Copy the template:

   ```bash
   cp -r courses/_template courses/my-course-slug
   ```

2. Edit `courses/my-course-slug/index.html`:
   - the `<title>`, meta description and the `course-title` / `course-summary` text
   - one `<section class="lesson-section" id="lesson-1">` per lesson
   - one matching `<button class="lesson-item" data-lesson="lesson-1">` per lesson
     in the sidebar

   The `data-lesson` value must match the section `id`.

3. Add a card to `courses/index.html`:

   ```html
   <a href="my-course-slug/" class="course-card" data-title="keywords for the search box">
     <div class="card-top">
       <div class="card-meta">
         <span class="folder-tag">
           <svg class="icon" viewBox="0 0 24 24"><path d="M22 10v6M2 10l10-5 10 5-10 5z"></path><path d="M6 12v5c3 3 9 3 12 0v-5"></path></svg>
           my-course-slug
         </span>
         <span class="badge">Open</span>
       </div>
       <h2 class="course-name">My Course</h2>
       <p class="course-desc">What the course covers.</p>
       <div class="course-meta-row">
         <span class="meta-item">
           <svg class="icon" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline></svg>
           12 lessons
         </span>
         <span class="meta-item">
           <svg class="icon" viewBox="0 0 24 24"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path><circle cx="12" cy="7" r="4"></circle></svg>
           Beginner
         </span>
       </div>
       <div class="tags-container">
         <span class="tag-chip">Embedded</span>
       </div>
     </div>
     <div class="card-footer">
       <span class="folder-tag">📁 /courses/my-course-slug/</span>
       <span class="launch-link">
         Start
         <svg class="icon" viewBox="0 0 24 24"><line x1="5" y1="12" x2="19" y2="12"></line><polyline points="12 5 19 12 12 19"></polyline></svg>
       </span>
     </div>
   </a>
   ```

   The counter badge and the card count update automatically.

## Algorithm simulations

A lesson can embed a step-through simulation of an algorithm. The
simulation lives in the lesson markup as an empty anchor and is built by
the course's `dc-sim.js`:

```html
<div class="dc-sim" data-sim="merge-sort"></div>
```

Load the engine with a classic script tag at the end of `<body>`:

```html
<script src="dc-sim.js"></script>
```

`courses/cse-2217-dsa-ii/dc-sim.js` is the reference implementation. It
holds one *tracer* per algorithm. A tracer runs the real algorithm and
records a snapshot of the state at every interesting moment, so the
viewer can step through it forwards and backwards.

A step describes **one** visual shape. The engine picks the shape from the
keys the step carries, so a tracer only has to set the one it uses:

| Shape | Set by | Shows |
|---|---|---|
| array | `array` | a row of cells, with pointer marks |
| graph | `graph` | a weighted graph drawn as SVG |
| table | `table` | a grid, for dynamic-programming tables |
| string | `string` | the text and the pattern, character by character |
| forest | `forest` | a set of trees, for disjoint-set forests |

The array shape is the default. On top of the shape, a step can carry:

| Key | What it holds |
|---|---|
| `array` | a copy of the array at that point |
| `i`, `j` | the pointer positions, `-1` when unused |
| `pivot` | the pivot value, if the algorithm has one |
| `lo`, `hi`, `mid` | the active sub-range and split point |
| `tree` | a snapshot of the division tree at that point |
| `vars` | the extra variables shown in the state strip |
| `labels` | the per-node labels of a graph (for example the distances) |
| `kind` | see below |

`kind` decides the badge colour in the log, so it is worth setting it on
every step. The values are:

| `kind` | Used by |
|---|---|
| `note` | an explanation, no state change |
| `split` | the array is divided |
| `merge` | two runs are joined |
| `partition` | the array is split around a pivot |
| `compare` | two values are compared |
| `swap` | two values trade places |
| `assign` | a value is written |
| `base` | a base case is hit |
| `combine` | the final answer is stated |

### Graph steps

A graph step carries a `graph` object:

```js
{
  width: 460,
  height: 300,
  nodes: [{ id: 'A', x: 80, y: 150 }],
  edges: [{ from: 'A', to: 'B', w: 4 }]
}
```

The node positions are fixed by the tracer, so the drawing stays stable
while the learner steps. On top of that the step can carry:

| Key | Effect |
|---|---|
| `graphTree` | the edges that are in the spanning tree, keyed `from-to` |
| `graphTreeNodes` | the vertices that are in the tree |
| `frontier`, `frontierNodes` | the vertices whose distance is known but not final |
| `settledNodes` | the vertices whose distance is final |
| `dim`, `dimNodes` | the edges and vertices to fade out |
| `activeNode` | the vertex the step is about |
| `labels` | the text under each node, such as its distance |

**A graph step must not use the key `tree`.** `step.tree` is the division
tree of the recursive algorithms, and the engine shows that panel when it
is present.

### Table, string and forest steps

A table step carries `table: { headers, rows }`, where each row is
`{ cells, col }`. `activeRow` and `activeCol` mark the cell the step is
about, and `highlight` marks a range.

A string step carries `string: { text, pattern, offset, matches, window,
i, j }` — `window` is the alignment currently being compared, `i` and `j`
are the two character pointers and `matches` lists the positions where the
pattern was found.

A forest step carries `forest: { trees: [{ root, members, rank }] }`.

### Packing several numbers into one array cell

The array row shows plain numbers, so a tracer that needs more than one
value per item packs them into a single number and splits them again:

| What | Packing |
|---|---|
| activity selection | `start * 1000 + finish` |
| knapsack items | `weight * 10000 + value` |
| 0/1 knapsack | the items, then the capacity as the last value |
| coin change | the denominations, then the amount as the last value |
| disjoint set | `n`, then each operation as `first * 1000 + second` |

### Copying state that is still changing

If a tracer builds a set while it runs — the spanning tree, the settled
vertices — it must **copy** that set into the step. A step that points at
the same object every time shows the final state from the first step
onwards:

```js
function push(step) {
  step.graphTree = copyMap(tree);   // not step.graphTree = tree
  steps.push(step);
}
```

`copyMap` is defined next to `copyArray` at the top of `dc-sim.js`.

### Adding a new simulation

1. Write a tracer in `dc-sim.js` that returns an array of steps.
2. Register it in the `SIMS` registry:

   ```js
   'my-algorithm': {
     title: 'My algorithm',
     caption: 'One line describing what the learner is watching.',
     arrays: [
       { label: '6 elements', values: [5, 3, 8, 1, 9, 2] }
     ],
     trace: traceMyAlgorithm
   }
   ```

   `arrays` is the example picker. Every entry gets a button, and the
   tracer receives the `values` of the chosen entry.

3. Put the anchor in the lesson:

   ```html
   <div class="dc-sim" data-sim="my-algorithm"></div>
   ```

The engine supplies the whole widget: the visualisation, the division
tree, the variable strip, the log line, the step controls (previous /
play / next / reset / shuffle) and the example picker. The styles are in
the course's `styles.css` under the `Divide & Conquer — simulation
widgets` heading.

Like the rest of the course, the engine is plain ES5-compatible
JavaScript with no `fetch()`, no ESM `import()` and no libraries, so it
keeps working when the page is opened straight from the filesystem.

## Slide decks and documents

`courses/cse-2217-dsa-ii/` shows how to publish `.pptx` and `.pdf` material
that opens over the page with slide navigation, zoom and a presentation mode.
The layout is:

```
courses/cse-2217-dsa-ii/
  index.html
  styles.css
  scripts.js
  viewer.html              # the standalone viewer — one deck on its own page
  viewer.js
  viewer.css
  lib/                     # vendored renderers, loaded with script tags
    pptx-preview.umd.js
    pdf.min.js
    pdf.worker.min.js
  slides/
    manifest.js            # the deck list — GENERATED, do not edit by hand
    manifest.json          # the same list as JSON, used as a fallback
    02-algorithm-analysis-asymptotic-notation.pptx
    08-minimum-spanning-trees.pptx
    13-graph-searching.pdf
```

### Naming a deck

A deck file is named

```
<lesson>-<topic-slug>.<ext>
```

where `<lesson>` is the number of the course lesson the deck belongs to and
`<topic-slug>` is a short kebab-case description of what is inside it. So

```
02-algorithm-analysis-asymptotic-notation.pptx
```

is lesson 2 ("Algorithm Analysis") and gets the title **Algorithm Analysis
Asymptotic Notation**.

The lesson number is what the viewer groups the decks by, so a new deck only
needs the right prefix to land in the right place. Files without a numeric
prefix still work — they are collected at the end, after the numbered ones.

Within a lesson, the slide decks come before the reference documents, so the
lecture material is what opens first.

### The file tree

The **Slide Decks** section shows the `slides/` folder as a file tree, the way
a code editor would show it:

```
slides/                                    19 files
  02-algorithm-analysis/
    02-algorithm-analysis-asymptotic-notation.pptx   PPTX
    02-algorithm-analysis-intro-to-asymptotics.pptx   PPTX
  03-divide-and-conquer/
    03-divide-and-conquer-max-min.pptx               PPTX
    ...
  05-knapsack-fractional-and-0-1.pdf                 PDF
```

- The root row is the folder itself, with a file count.
- A lesson with **several** decks becomes a folder. Its name is the longest
  prefix shared by its files, so `02-algorithm-analysis-*.pptx` all land in
  `02-algorithm-analysis/`. The folder names are derived from the files, not
  from the lesson titles — rename the files and the folders follow.
- A lesson with **one** deck has no folder; the file simply sits in the root,
  next to the other single-deck lessons.
- Clicking a folder head folds it away; clicking a file opens the deck.
- The root row and the folders are `<button>`s with `aria-expanded`, and the
  tree uses the `tree` / `treeitem` / `group` roles, so it is usable with a
  keyboard and a screen reader.

### Opening a deck

Clicking a file opens the deck **over the page**, in an overlay that covers
the window. The overlay holds the slide and the toolbar (navigation, zoom,
thumbnails, presentation mode) and nothing else — no site header, no lesson
sidebar, no lesson text. The page underneath stays where it is, so the tree is
still there when the overlay is closed.

The overlay is part of the page rather than a second browser window, which
matters: a browser popup always keeps an address bar and a title bar, so it
could never show only the slide and its tools, and Chrome promotes a popup
that is larger than the screen to a full browser window.

`Esc` leaves presentation mode first and closes the overlay on a second press.
The Close button and a click on the dimmed backdrop do the same thing.

### Deep-linking a deck

A deck can be linked to directly, by naming it in the fragment of the course
page:

```html
<a href="courses/cse-2217-dsa-ii/#deck=13-graph-searching">
  Graph searching slides
</a>
```

`<id>` is the file name without its extension. The link opens the slides
section with that deck already showing in the overlay.

There is also a standalone page that shows one deck and nothing else, for a
link that should not bring the course page with it:

```html
<a href="courses/cse-2217-dsa-ii/viewer.html?deck=13-graph-searching">
  Graph searching slides
</a>
```

`viewer.html` has its own `viewer.js` and `viewer.css`; the component styles
come from `styles.css`, which both pages load.

Over `file://` the decks are not reachable at all, so these links only work on
the hosted site.

### Adding a deck

Drop the `.pptx` or `.pdf` into `slides/` and rebuild the manifest:

```bash
./courses/refresh-slides.sh
```

The tree, the counter and the thumbnails all follow from the folder
contents. `type` is taken from the file extension (`pptx` or `pdf`); the
title and the lesson grouping are derived from the filename.

To rebuild a single course, pass its slug:

```bash
./courses/refresh-slides.sh cse-2217-dsa-ii
```

### Letting git do it for you

Install the pre-commit hook once:

```bash
./courses/install-slide-hook.sh
```

The hook then rebuilds the manifests before every commit and stages them, so
adding a deck and committing is all that is needed.

### Why the manifest is a script and not just JSON

Chrome refuses to read local files over `file://` — both `fetch()` and
`XMLHttpRequest` are blocked. A `<script src>` tag is not, so the manifest is
loaded as a script and read off the `window.CSE2217_DECKS` global. The JSON
copy next to it is only a fallback for when the script tag fails to load.

The same restriction means a static host cannot list a directory at runtime,
which is why the folder has to be scanned on the machine and the result
written into the page. That is what `refresh-slides.py` does.

The `.pptx` and `.pdf` files themselves cannot be read over `file://` at all.
That is a browser rule, not something the page can work around — there is no
way to get the bytes of a local file into a page opened from disk (`fetch()`
and `XMLHttpRequest` are blocked, and a `<script src>` only loads scripts).
So the viewer detects `file://`, hides the file tree, and says plainly that the
decks are on the hosted site. Served over `http://` (which is how GitHub
Pages publishes it) everything is read normally and the bundled decks work
unattended.

### Presentation mode and shortcuts

| Key | Action |
|---|---|
| `←` `→` `PgUp` `PgDn` `Space` | Previous / next slide |
| `+` `−` | Zoom in / out |
| `0` | Reset zoom |
| `T` | Toggle the thumbnail strip |
| `F` | Presentation mode |
| `Esc` | Leave presentation mode, then close the overlay |

Presentation mode hides the page chrome, fills the window with the slide, and
dims the toolbar until the pointer is over it.

## Conventions

- **No build step.** Every page is plain HTML/CSS/JS with classic `<script src>`
  tags, so it also works from `file://`.
- **No `fetch()` or ESM `import()`.** Those are blocked over `file://`. If a
  course needs a library, vendor it into `courses/<slug>/lib/` and load it with
  a classic script tag.
- **Theme.** The template follows the site-wide behaviour: the system colour
  scheme is used by default, the stored preference wins once set, and the
  preference is shared between pages through `localStorage['theme-mode']`.
- **Design.** The monochrome token set in the template's `styles.css` matches
  the rest of the site.
