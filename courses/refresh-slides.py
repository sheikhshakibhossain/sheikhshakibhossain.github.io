#!/usr/bin/env python3
"""Regenerate the slide manifests for every course.

Drop a .pptx or .pdf into a course's slides/ folder and run this script —
the deck list on the course page picks it up. No hand-editing needed.

The browser cannot list a directory over the network on a static host, and
Chrome blocks both fetch() and XMLHttpRequest for file:// URLs, so the list
has to be baked into the page. This script writes it out.

    python3 courses/refresh-slides.py            # refresh every course
    python3 courses/refresh-slides.py cse-2217-dsa-ii   # refresh one course

Each course gets two files, both regenerated:

    slides/manifest.js     the list, as a script (works over http:// and file://)
    slides/manifest.json   the same list as JSON, used as a fallback

File names
----------

A deck file is named

    <lesson>-<topic-slug>.<ext>

where <lesson> is the number of the course lesson the deck belongs to and
<topic-slug> is a short kebab-case description of its contents, e.g.

    02-algorithm-analysis-asymptotic-notation.pptx

The lesson number is what the viewer groups the decks by, so a new deck only
needs the right prefix to land in the right place. Files without a numeric
prefix still work — they are collected at the end, under no lesson.
"""

import json
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
COURSES_DIR = HERE

# Only these are shown by the viewer.
SLIDE_EXTENSIONS = ('.pptx', '.pdf')

# Files that live in the slides folder but are not decks.
SKIP_NAMES = ('manifest.js', 'manifest.json')

# The global each manifest.js publishes. The page reads it off `window`.
def global_name(course_slug):
    """window.CSE2217_DECKS for cse-2217-dsa-ii.

    Only the leading course-code part of the slug is used, so the name stays
    short and predictable: cse-2217-dsa-ii -> CSE2217_DECKS.
    """
    parts = [p for p in re.split(r'[-_]', course_slug) if p]
    if not parts:
        return 'DECKS'

    prefix = parts[0].upper()
    # A leading numeric part belongs to the code, e.g. 2217 -> 2217_DECKS.
    for part in parts[1:]:
        if part.isdigit():
            prefix += part
        else:
            break
    return prefix + '_DECKS'


# Words that should stay fully upper-case when they are acronyms.
ACRONYMS = {
    'bfs': 'BFS',
    'dfs': 'DFS',
    'mst': 'MST',
    'clrs': 'CLRS',
    'np': 'NP',
    'p': 'P',
    'sat': 'SAT',
    'dp': 'DP',
    'pdf': 'PDF',
    'pptx': 'PPTX',
    'ui': 'UI',
    '0-1': '0/1',
    'max': 'Max',
    'min': 'Min',
}


def title_from_words(words):
    """Turn a list of slug words into a readable title.

    "algorithm-analysis" -> "Algorithm Analysis", "0-1-knapsack" ->
    "0/1 Knapsack", "huffman-coding" -> "Huffman Coding".
    """
    parts = []
    for word in words:
        if not word:
            continue
        lower = word.lower()
        if lower in ACRONYMS:
            parts.append(ACRONYMS[lower])
        elif word.isdigit():
            parts.append(word)
        elif word.isupper() and len(word) > 1:
            parts.append(word)
        else:
            parts.append(word[:1].upper() + word[1:])
    return ' '.join(parts)


def parse_filename(filename):
    """Split a deck file name into (lesson number, title).

    "02-algorithm-analysis-intro-to-asymptotics.pptx" gives
    (2, "Algorithm Analysis Intro To Asymptotics").

    The leading number is the course lesson the deck belongs to. It is
    optional; a file without one is treated as belonging to no lesson, and
    the viewer lists it at the end.
    """
    stem = os.path.splitext(filename)[0]
    words = [w for w in re.split(r'[-_\s]+', stem) if w]
    if not words:
        return None, stem

    lesson = None
    if words[0].isdigit():
        lesson = int(words[0])
        words = words[1:]
        # A lesson number may be padded, e.g. "02"; keep the digits but drop
        # any leading zeros for the numeric value.

    # The first slug word after the number is the topic, and it is usually
    # repeated as the lesson's subject: "02-algorithm-analysis-...". It is
    # kept — the deck titles are more useful when they name the topic than
    # when they drop it.

    return lesson, title_from_words(words)


def collect(course_dir):
    """The decks in a course's slides/ folder, sorted for a stable list."""
    slides_dir = os.path.join(course_dir, 'slides')
    if not os.path.isdir(slides_dir):
        return []

    decks = []
    for filename in sorted(os.listdir(slides_dir)):
        if filename.startswith('.') or filename.startswith('~'):
            continue
        if filename in SKIP_NAMES:
            continue
        if not filename.lower().endswith(SLIDE_EXTENSIONS):
            continue

        path = os.path.join(slides_dir, filename)
        if not os.path.isfile(path):
            continue

        ext = os.path.splitext(filename)[1].lower().lstrip('.')
        lesson, title = parse_filename(filename)
        decks.append({
            'id': os.path.splitext(filename)[0],
            'title': title,
            'type': ext,
            'file': 'slides/' + filename,
            # null for a deck that is not tied to a lesson; the viewer lists
            # those last, under an "Other" heading.
            'lesson': lesson,
        })

    # Decks are ordered by the lesson they belong to, then by name. A deck
    # with no lesson number sorts last.
    #
    # Within a lesson, slide decks come before reference documents, so the
    # lecture material is what opens first.
    decks.sort(key=lambda d: (
        0 if d['lesson'] is not None else 1,
        d['lesson'] if d['lesson'] is not None else 0,
        0 if d['type'] == 'pptx' else 1,
        d['title'].lower(),
    ))
    return decks


def render_js(course_slug, decks):
    """The manifest as a classic script (see the module docstring)."""
    lines = [
        '/* Slide deck manifest — GENERATED FILE, do not edit by hand.',
        ' *',
        ' * Run `python3 courses/refresh-slides.py` after adding or removing a',
        ' * .pptx / .pdf in this folder; the list below is rebuilt from the folder.',
        ' *',
        ' * It is a script rather than JSON so it can be loaded with a classic',
        ' * <script src> tag: Chrome blocks fetch() and XMLHttpRequest against',
        ' * file:// URLs, so a JSON file could not be read when the course page',
        ' * is opened straight from disk.',
        ' */',
        'window.%s = {' % global_name(course_slug),
        '  decks: [',
    ]

    for index, deck in enumerate(decks):
        lines.append('    {')
        lines.append("      id: '%s'," % deck['id'].replace("'", "\\'"))
        lines.append("      title: '%s'," % deck['title'].replace("'", "\\'"))
        lines.append("      type: '%s'," % deck['type'])
        lesson = deck.get('lesson')
        if lesson is None:
            lines.append('      lesson: null,')
        else:
            lines.append('      lesson: %d,' % lesson)
        lines.append("      file: '%s'" % deck['file'].replace("'", "\\'"))
        lines.append('    }' + (',' if index < len(decks) - 1 else ''))

    lines.append('  ]')
    lines.append('};')
    lines.append('')
    return '\n'.join(lines)


def render_json(decks):
    """The same list as JSON, used as a fallback when the script tag fails."""
    return json.dumps({'decks': decks}, indent=2, ensure_ascii=False) + '\n'


def write_if_changed(path, content):
    """Only rewrite the file when the content actually changed."""
    try:
        with open(path, 'r', encoding='utf-8') as handle:
            if handle.read() == content:
                return False
    except (IOError, OSError):
        pass

    with open(path, 'w', encoding='utf-8') as handle:
        handle.write(content)
    return True


def refresh(slug=None):
    courses = []
    for entry in sorted(os.listdir(COURSES_DIR)):
        path = os.path.join(COURSES_DIR, entry)
        if not os.path.isdir(path) or entry.startswith(('.', '_')):
            continue
        if slug and entry != slug:
            continue
        courses.append((entry, path))

    if not courses:
        print('No course folders found in %s' % COURSES_DIR)
        return 1

    total = 0
    for course_slug, course_dir in courses:
        decks = collect(course_dir)
        slides_dir = os.path.join(course_dir, 'slides')

        js_path = os.path.join(slides_dir, 'manifest.js')
        json_path = os.path.join(slides_dir, 'manifest.json')

        if not os.path.isdir(slides_dir):
            print('%-24s no slides/ folder — skipped' % course_slug)
            continue

        changed = write_if_changed(js_path, render_js(course_slug, decks))
        changed |= write_if_changed(json_path, render_json(decks))

        total += len(decks)
        print('%-24s %d deck%s%s' % (
            course_slug,
            len(decks),
            '' if len(decks) == 1 else 's',
            '  (updated)' if changed else '  (unchanged)'))

    print('\n%d deck(s) listed across %d course(s).' % (total, len(courses)))
    return 0


if __name__ == '__main__':
    sys.exit(refresh(sys.argv[1] if len(sys.argv) > 1 else None))
