#!/bin/sh
# Rebuild the slide manifests for every course.
#
# Drop a .pptx or .pdf into a course's slides/ folder and run this from the
# repository root:
#
#     ./courses/refresh-slides.sh
#
# The deck list on the course page then picks the new file up automatically.
#
# Pass a course slug to refresh just one course:
#
#     ./courses/refresh-slides.sh cse-2217-dsa-ii

set -e

DIR=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)

if command -v python3 >/dev/null 2>&1; then
  exec python3 "$DIR/refresh-slides.py" "$@"
elif command -v python >/dev/null 2>&1; then
  exec python "$DIR/refresh-slides.py" "$@"
else
  echo "python3 is required to rebuild the slide manifests." >&2
  exit 1
fi
