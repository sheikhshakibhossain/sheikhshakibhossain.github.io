/* ======================================================================
   Divide & Conquer — step-through simulations
   ======================================================================
   Every algorithm below is written as a *tracer*: it runs the real
   algorithm and, at each interesting moment, appends a snapshot of the
   state to a trace array. The trace is then replayed by the UI, one step
   at a time, so the learner can watch the pointers move.

   The traces are plain data — no fetch(), no ESM, no libraries — so the
   page keeps working when it is opened straight from the filesystem.
   ====================================================================== */

(function () {
  'use strict';

  /* ----------------------------------------------------------------------
     Step shape
     ----------------------------------------------------------------------
     Every step is an object with these keys:

       kind    'split' | 'merge' | 'partition' | 'compare' | 'swap'
               | 'assign' | 'base' | 'combine' | 'note'
       text    the log line shown under the array
       array   a copy of the array at this point
       i, j    pointer positions (-1 when not used)
       pivot   the pivot value (or null)
       lo, hi  the active sub-range [lo, hi]
       mid     the split point, when there is one
       tree    the division tree at this point
       vars    extra variables shown in the "state" strip
     ---------------------------------------------------------------------- */

  function copyArray(a) {
    return a.slice();
  }

  // A shallow copy of a plain map. Steps that record the state of a set that
  // is still being built have to copy it, otherwise every step would end up
  // pointing at the same object and would show the final state.
  function copyMap(o) {
    var out = {};
    if (!o) return out;
    for (var k in o) {
      if (Object.prototype.hasOwnProperty.call(o, k)) out[k] = o[k];
    }
    return out;
  }

  function fmt(a) {
    return '[' + a.join(', ') + ']';
  }

  /* ----------------------------------------------------------------------
     The division tree
     ----------------------------------------------------------------------
     A node is { label, kind, children: [] }. The tree is built as the
     algorithm recurses, so at any point it shows the calls that have
     happened so far — the subtree that is currently being worked on is
     marked as 'active'.
     ---------------------------------------------------------------------- */

  function Tree(label, kind) {
    return { label: label, kind: kind || 'call', children: [], active: false };
  }

  function clearActive(node) {
    if (!node) return;
    node.active = false;
    for (var i = 0; i < node.children.length; i++) clearActive(node.children[i]);
  }

  // The tree is built while the algorithm runs, so every step would
  // otherwise end up pointing at the same, finished tree. A snapshot
  // copies the tree as it stands at that moment, which is what lets the
  // tree grow on screen as the recursion descends.
  function snapshotTree(node) {
    if (!node) return null;
    var copy = {
      label: node.label,
      kind: node.kind,
      active: node.active,
      range: node.range,
      meta: node.meta,
      children: []
    };
    for (var i = 0; i < node.children.length; i++) {
      copy.children.push(snapshotTree(node.children[i]));
    }
    return copy;
  }

  function countNodes(node) {
    if (!node) return 0;
    var total = 1;
    for (var i = 0; i < node.children.length; i++) total += countNodes(node.children[i]);
    return total;
  }

  /* ----------------------------------------------------------------------
     Merge sort
     ----------------------------------------------------------------------
     The trace follows the textbook MERGE-SORT / MERGE pair: split, sort
     the left half, sort the right half, then merge the two sorted halves
     with the three pointers i, j and k.
     ---------------------------------------------------------------------- */

  function traceMergeSort(input) {
    var steps = [];
    var uid = 0;

    var arr = copyArray(input);

    // The root of the tree is the first call itself, so the tree is not
    // wrapped in an extra level.
    // The root of the tree is the first call itself, so the tree is not
    // wrapped in an extra level.
    var root = Tree('MERGE-SORT(A, 0, ' + (input.length - 1) + ')', 'root');
    root.id = 'n' + (uid++);
    root.range = [0, input.length - 1];

    function push(step) {
      step.array = copyArray(arr);
      step.tree = snapshotTree(root);
      steps.push(step);
    }

    function sort(lo, hi, parent) {
      var node;
      if (parent) {
      var node = Tree('MERGE-SORT(A, ' + lo + ', ' + hi + ')', 'call');
        node.id = 'n' + (uid++);
        node.range = [lo, hi];
        parent.children.push(node);
      } else {
        // The first call adopts the pre-created tree root, so the
        // root of the tree and the first call are the same node.
        node = root;
      }

      if (lo >= hi) {
        node.kind = 'base';
        push({
          kind: 'base',
          text: 'Base case — A[' + lo + '] = ' + arr[lo] + ' is already a single sorted element.',
          lo: lo,
          hi: hi,
          vars: (function () {
            var v = {};
            v['A[' + lo + ']'] = arr[lo];
            return v;
          })()
        });
        return;
      }

      var mid = Math.floor((lo + hi) / 2);

      node.kind = 'split';
      clearActive(root);
      node.active = true;

      push({
        kind: 'split',
        text: 'Split: q = floor((' + lo + ' + ' + hi + ') / 2) = ' + mid
          + '  →  left sub-array A[' + lo + '..' + mid + '], right sub-array A[' + (mid + 1) + '..' + hi + '].',
        lo: lo,
        hi: hi,
        mid: mid,
        vars: { 'p': lo, 'q': mid, 'r': hi }
      });

      sort(lo, mid, node);
      sort(mid + 1, hi, node);

      // --- MERGE(A, lo, mid, hi) -------------------------------------
      var left = arr.slice(lo, mid + 1);
      var right = arr.slice(mid + 1, hi + 1);
      var temp = [];
      var i = 0, j = 0, k = lo;

      clearActive(root);
      node.active = true;

      push({
        kind: 'merge',
        text: 'MERGE(A, ' + lo + ', ' + mid + ', ' + hi + '): copy the two sorted halves into temp '
          + '— left = ' + fmt(left) + ', right = ' + fmt(right) + '.',
        lo: lo,
        hi: hi,
        mid: mid,
        vars: { 'i': 0, 'j': 0, 'k': k, 'temp': '[' + left.concat(right).join(', ') + ']' }
      });

      while (i < left.length && j < right.length) {
        if (left[i] <= right[j]) {
          push({
            kind: 'compare',
            text: 'Compare left[i] = ' + left[i] + ' with right[j] = ' + right[j]
              + ' → left[i] is smaller, so temp[' + k + '] = ' + left[i] + '.',
            lo: lo,
            hi: hi,
            mid: mid,
            i: lo + i,
            j: mid + 1 + j,
            vars: { 'i': i, 'j': j, 'k': k, 'compare': left[i] + ' ≤ ' + right[j] }
          });
          temp.push(left[i]);
          i++;
          k++;
        } else {
          push({
            kind: 'compare',
            text: 'Compare left[i] = ' + left[i] + ' with right[j] = ' + right[j]
              + ' → right[j] is smaller, so temp[' + k + '] = ' + right[j] + '.',
            lo: lo,
            hi: hi,
            mid: mid,
            i: lo + i,
            j: mid + 1 + j,
            vars: { 'i': i, 'j': j, 'k': k, 'compare': left[i] + ' ≤ ' + right[j] }
          });
          temp.push(right[j]);
          j++;
          k++;
        }
      }

      while (i < left.length) {
        push({
          kind: 'compare',
          text: 'Left half exhausted — copy the remaining left[i] = ' + left[i] + ' into temp[' + k + '].',
          lo: lo,
          hi: hi,
          mid: mid,
          i: lo + i,
          j: -1,
          vars: { 'i': i, 'j': j, 'k': k }
        });
        temp.push(left[i]);
        i++;
        k++;
      }

      while (j < right.length) {
        push({
          kind: 'compare',
          text: 'Right half exhausted — copy the remaining right[j] = ' + right[j] + ' into temp[' + k + '].',
          lo: lo,
          hi: hi,
          mid: mid,
          i: -1,
          j: mid + 1 + j,
          vars: { 'i': i, 'j': j, 'k': k }
        });
        temp.push(right[j]);
        j++;
        k++;
      }

      // Copy temp back into A.
      for (var t = 0; t < temp.length; t++) {
        arr[lo + t] = temp[t];
        push({
          kind: 'assign',
          text: 'Copy back: A[' + (lo + t) + '] = temp[' + t + '] = ' + temp[t] + '.',
          lo: lo,
          hi: hi,
          mid: mid,
          i: lo + t,
          vars: (function () {
            var v = { 'k': t };
            v['A[' + (lo + t) + ']'] = temp[t];
            return v;
          })()
        });
      }

      node.kind = 'merged';
    }

    push({
      kind: 'note',
      text: 'Starting array ' + fmt(arr) + '. Merge sort divides, sorts both halves recursively, '
        + 'then merges them back together in linear time.',
      lo: 0,
      hi: arr.length - 1,
      vars: { 'n': arr.length }
    });

    sort(0, arr.length - 1, null);

    push({
      kind: 'note',
      text: 'Sorted: ' + fmt(arr) + '.  The recursion tree has ' + countNodes(root)
        + ' calls; every level of the tree costs Θ(n) in the merge step, giving Θ(n log n).',
      lo: 0,
      hi: arr.length - 1,
      vars: { 'result': fmt(arr) }
    });

    return steps;
  }

  /* ----------------------------------------------------------------------
     Quicksort — Lomuto partition
     ----------------------------------------------------------------------
     The pivot is the last element. The two pointers i (the boundary of the
     "smaller than pivot" region) and j (the element currently under test)
     walk the array, and A[i] / A[j] are swapped whenever A[j] turns out
     to be smaller than the pivot.
     ---------------------------------------------------------------------- */

  function traceQuickSort(input) {
    var steps = [];
    var uid = 0;
    var arr = copyArray(input);

    var root = Tree('QUICK-SORT(A, 0, ' + (input.length - 1) + ')', 'root');
    root.id = 'n' + (uid++);
    root.range = [0, input.length - 1];

    function push(step) {
      step.array = copyArray(arr);
      step.tree = snapshotTree(root);
      steps.push(step);
    }

    function sort(lo, hi, parent) {
      var node;
      if (parent) {
      var node = Tree('QUICK-SORT(A, ' + lo + ', ' + hi + ')', 'call');
        node.id = 'n' + (uid++);
        node.range = [lo, hi];
        parent.children.push(node);
      } else {
        // The first call adopts the pre-created tree root, so the
        // root of the tree and the first call are the same node.
        node = root;
      }

      if (lo >= hi) {
        node.kind = 'base';
        push({
          kind: 'base',
          text: 'Base case — the sub-array A[' + lo + '..' + hi + '] has at most one element, so it is already sorted.',
          lo: lo,
          hi: hi,
          vars: { 'size': hi - lo + 1 }
        });
        return;
      }

      clearActive(root);
      node.active = true;

      var pivot = arr[hi];

      push({
        kind: 'partition',
        text: 'Choose the pivot: x = A[' + hi + '] = ' + pivot + ' (last element, Lomuto partition).',
        lo: lo,
        hi: hi,
        pivot: pivot,
        vars: { 'pivot': pivot, 'i': lo - 1 }
      });

      var i = lo - 1;

      for (var j = lo; j < hi; j++) {
        push({
          kind: 'compare',
          text: 'Compare A[j] = ' + arr[j] + ' with pivot x = ' + pivot
            + ' → ' + (arr[j] <= pivot ? 'A[j] ≤ x, it belongs in the left region.' : 'A[j] > x, leave it on the right.'),
          lo: lo,
          hi: hi,
          pivot: pivot,
          i: i,
          j: j,
          vars: { 'i': i, 'j': j, 'x': pivot, 'compare': arr[j] + ' ≤ ' + pivot }
        });

        if (arr[j] <= pivot) {
          i++;
          if (i !== j) {
            var tmp = arr[i];
            arr[i] = arr[j];
            arr[j] = tmp;
            push({
              kind: 'swap',
              text: 'Swap A[' + i + '] and A[' + j + '] → A[' + i + '] = ' + arr[i] + ', A[' + j + '] = ' + arr[j] + '.',
              lo: lo,
              hi: hi,
              pivot: pivot,
              i: i,
              j: j,
              vars: { 'i': i, 'j': j, 'swap': 'A[' + i + '] ↔ A[' + j + ']' }
            });
          } else {
            push({
              kind: 'assign',
              text: 'i advances to ' + i + ' — A[' + i + '] = ' + arr[i] + ' is already in the left region, so no swap is needed.',
              lo: lo,
              hi: hi,
              pivot: pivot,
              i: i,
              j: j,
              vars: { 'i': i, 'j': j }
            });
          }
        }
      }

      // Swap the pivot into its final position.
      i++;
      var tmp2 = arr[i];
      arr[i] = arr[hi];
      arr[hi] = tmp2;

      push({
        kind: 'swap',
        text: 'Swap the pivot with A[' + i + '] → A[' + i + '] = ' + arr[i] + ' is now in its final sorted position, '
          + 'and the pivot ' + pivot + ' moves to A[' + hi + '].',
        lo: lo,
        hi: hi,
        pivot: pivot,
        i: i,
        j: hi,
        vars: { 'i': i, 'swap': 'A[' + i + '] ↔ A[' + hi + ']' }
      });

      node.kind = 'partitioned';
      node.pivot = arr[i];

      sort(lo, i - 1, node);
      sort(i + 1, hi, node);
    }

    push({
      kind: 'note',
      text: 'Starting array ' + fmt(arr) + '. Quicksort partitions around a pivot, then recurses into the two partitions.',
      lo: 0,
      hi: arr.length - 1,
      vars: { 'n': arr.length }
    });

    sort(0, arr.length - 1, null);

    push({
      kind: 'note',
      text: 'Sorted: ' + fmt(arr) + '.  The pivot at each level splits the array into a left and a right subtree; '
        + 'the partition step is in place, so quicksort needs only Θ(log n) auxiliary space.',
      lo: 0,
      hi: arr.length - 1,
      vars: { 'result': fmt(arr) }
    });

    return steps;
  }

  /* ----------------------------------------------------------------------
     Max-min problem
     ----------------------------------------------------------------------
     The elements are paired off and compared. Each pair produces a winner
     (the larger) and a loser (the smaller). The recursion continues on the
     winners and on the losers, which is what makes the tree two-sided.
     ---------------------------------------------------------------------- */

  function traceMaxMin(input) {
    var steps = [];
    var uid = 0;
    var arr = copyArray(input);

    var root = Tree('MAX-MIN(A, 0, ' + (input.length - 1) + ')', 'root');
    root.id = 'n' + (uid++);
    root.range = [0, input.length - 1];

    function push(step) {
      step.array = copyArray(arr);
      step.tree = snapshotTree(root);
      steps.push(step);
    }

    function solve(lo, hi, parent) {
      var node;
      if (parent) {
      var node = Tree('MAX-MIN(A, ' + lo + ', ' + hi + ')', 'call');
        node.id = 'n' + (uid++);
        node.range = [lo, hi];
        parent.children.push(node);
      } else {
        // The first call adopts the pre-created tree root, so the
        // root of the tree and the first call are the same node.
        node = root;
      }

      if (lo === hi) {
        node.kind = 'base';
        push({
          kind: 'base',
          text: 'Base case — a single element A[' + lo + '] = ' + arr[lo] + ' is both the maximum and the minimum.',
          lo: lo,
          hi: hi,
          vars: { 'max': arr[lo], 'min': arr[lo] }
        });
        return { max: arr[lo], min: arr[lo] };
      }

      if (hi - lo === 1) {
        node.kind = 'base';
        var hiVal = Math.max(arr[lo], arr[hi]);
        var loVal = Math.min(arr[lo], arr[hi]);
        push({
          kind: 'compare',
          text: 'Compare the pair A[' + lo + '] = ' + arr[lo] + ' and A[' + hi + '] = ' + arr[hi]
            + ' → winner (larger) = ' + hiVal + ', loser (smaller) = ' + loVal + '.',
          lo: lo,
          hi: hi,
          i: lo,
          j: hi,
          vars: { 'compare': arr[lo] + ' vs ' + arr[hi], 'winner': hiVal, 'loser': loVal }
        });
        return { max: hiVal, min: loVal };
      }

      clearActive(root);
      node.active = true;

      var mid = Math.floor((lo + hi) / 2);

      push({
        kind: 'split',
        text: 'Split the ' + (hi - lo + 1) + ' elements into two halves at index ' + mid
          + ': left = ' + fmt(arr.slice(lo, mid + 1)) + ', right = ' + fmt(arr.slice(mid + 1, hi + 1)) + '.',
        lo: lo,
        hi: hi,
        mid: mid,
        vars: { 'mid': mid }
      });

      // Pair off the elements, keeping the winners and the losers apart.
      var winners = [];
      var losers = [];
      var a = lo;
      var b = mid + 1;

      while (a <= mid && b <= hi) {
        var x = arr[a];
        var y = arr[b];
        var win = Math.max(x, y);
        var lose = Math.min(x, y);
        winners.push(win);
        losers.push(lose);

        push({
          kind: 'compare',
          text: 'Compare the pair A[' + a + '] = ' + x + ' and A[' + b + '] = ' + y
            + ' → the larger ' + win + ' goes to the winners list, the smaller ' + lose + ' goes to the losers list.',
          lo: lo,
          hi: hi,
          mid: mid,
          i: a,
          j: b,
          vars: { 'compare': x + ' vs ' + y, 'winners': '[' + winners.join(', ') + ']', 'losers': '[' + losers.join(', ') + ']' }
        });

        a++;
        b++;
      }

      // Any element left over (odd count) is a winner by default — it was
      // never compared, so it must stay in the winners list.
      while (a <= mid) {
        winners.push(arr[a]);
        push({
          kind: 'assign',
          text: 'A[' + a + '] = ' + arr[a] + ' has no partner (odd count) → it goes straight into the winners list.',
          lo: lo,
          hi: hi,
          mid: mid,
          i: a,
          vars: { 'winners': '[' + winners.join(', ') + ']', 'losers': '[' + losers.join(', ') + ']' }
        });
        a++;
      }

      while (b <= hi) {
        winners.push(arr[b]);
        push({
          kind: 'assign',
          text: 'A[' + b + '] = ' + arr[b] + ' has no partner (odd count) → it goes straight into the winners list.',
          lo: lo,
          hi: hi,
          mid: mid,
          j: b,
          vars: { 'winners': '[' + winners.join(', ') + ']', 'losers': '[' + losers.join(', ') + ']' }
        });
        b++;
      }

      var left = Tree('MAX-MIN(winners)', 'call');
      left.id = 'n' + (uid++);
      left.kind = 'winners';
      left.range = [lo, hi];
      node.children.push(left);

      var right = Tree('MAX-MIN(losers)', 'call');
      right.id = 'n' + (uid++);
      right.kind = 'losers';
      right.range = [lo, hi];
      node.children.push(right);

      push({
        kind: 'split',
        text: 'Recurse on the winners ' + fmt(winners) + ' (left subtree) and on the losers '
          + fmt(losers) + ' (right subtree).',
        lo: lo,
        hi: hi,
        mid: mid,
        vars: { 'winners': '[' + winners.join(', ') + ']', 'losers': '[' + losers.join(', ') + ']' }
      });

      var winResult = solveList(winners, left);
      var loseResult = solveList(losers, right);

      push({
        kind: 'combine',
        text: 'Combine — the maximum comes from the winners subtree (' + winResult.max
          + ') and the minimum comes from the losers subtree (' + loseResult.min + ').',
        lo: lo,
        hi: hi,
        mid: mid,
        vars: { 'max': winResult.max, 'min': loseResult.min }
      });

      node.kind = 'done';
      return { max: winResult.max, min: loseResult.min };
    }

    // Solving a list of winners or losers is the same procedure applied to
    // the survivors, so it reuses the pairing logic through a helper that
    // keeps its own (smaller) array.
    function solveList(list, parent) {
      var node = Tree(list.length ? 'pair-up(' + list.length + ')' : 'MAX-MIN(∅)', 'call');
      node.id = 'n' + (uid++);
      node.kind = list.length > 2 ? 'call' : 'base';
      parent.children.push(node);

      if (list.length === 0) {
        push({
          kind: 'base',
          text: 'Nothing left to compare — this branch of the tree is empty.',
          lo: -1,
          hi: -1,
          vars: { 'list': '[]' }
        });
        return { max: -Infinity, min: Infinity };
      }

      if (list.length === 1) {
        push({
          kind: 'base',
          text: 'Only one survivor (' + list[0] + ') is left in this branch — it is the answer for this branch.',
          lo: -1,
          hi: -1,
          vars: { 'value': list[0] }
        });
        return { max: list[0], min: list[0] };
      }

      var winners = [];
      var losers = [];
      for (var k = 0; k < list.length; k += 2) {
        if (k + 1 < list.length) {
          var x = list[k];
          var y = list[k + 1];
          var win = Math.max(x, y);
          var lose = Math.min(x, y);
          winners.push(win);
          losers.push(lose);
          push({
            kind: 'compare',
            text: 'Compare ' + x + ' and ' + y + ' → winner ' + win + ', loser ' + lose + '.',
            lo: -1,
            hi: -1,
            vars: { 'compare': x + ' vs ' + y, 'winners': '[' + winners.join(', ') + ']', 'losers': '[' + losers.join(', ') + ']' }
          });
        } else {
          winners.push(list[k]);
          push({
            kind: 'assign',
            text: list[k] + ' has no partner → it goes straight into the winners list.',
            lo: -1,
            hi: -1,
            vars: { 'winners': '[' + winners.join(', ') + ']' }
          });
        }
      }

      var left = Tree('MAX-MIN(winners)', 'call');
      left.id = 'n' + (uid++);
      left.kind = 'winners';
      node.children.push(left);

      var right = Tree('MAX-MIN(losers)', 'call');
      right.id = 'n' + (uid++);
      right.kind = 'losers';
      node.children.push(right);

      var winResult = solveList(winners, left);
      var loseResult = solveList(losers, right);

      return { max: winResult.max, min: loseResult.min };
    }

    push({
      kind: 'note',
      text: 'Starting array ' + fmt(arr) + '. The max-min problem compares elements in pairs, '
        + 'then recurses on the winners and on the losers — 3n/2 − 2 comparisons in total.',
      lo: 0,
      hi: arr.length - 1,
      vars: { 'n': arr.length }
    });

    var result = solve(0, arr.length - 1, null);

    push({
      kind: 'note',
      text: 'Result — maximum = ' + result.max + ', minimum = ' + result.min
        + '.  The recurrence is T(n) = 2T(n/2) + Θ(1) = Θ(n).',
      lo: 0,
      hi: arr.length - 1,
      vars: { 'max': result.max, 'min': result.min }
    });

    return steps;
  }

  /* ----------------------------------------------------------------------
     Maximum sum subarray (CLRS 4.1)
     ----------------------------------------------------------------------
     The recursive solution splits at the midpoint and combines the four
     candidates: left half, right half, the best suffix of the left half
     and the best prefix of the right half.
     ---------------------------------------------------------------------- */

  function traceMaxSubarray(input) {
    var steps = [];
    var uid = 0;
    var arr = copyArray(input);

    var root = Tree('MAX-SUM(A, 0, ' + (input.length - 1) + ')', 'root');
    root.id = 'n' + (uid++);
    root.range = [0, input.length - 1];

    function push(step) {
      step.array = copyArray(arr);
      step.tree = snapshotTree(root);
      steps.push(step);
    }

    function solve(lo, hi, parent) {
      var node;
      if (parent) {
      var node = Tree('MAX-SUM(A, ' + lo + ', ' + hi + ')', 'call');
        node.id = 'n' + (uid++);
        node.range = [lo, hi];
        parent.children.push(node);
      } else {
        // The first call adopts the pre-created tree root, so the
        // root of the tree and the first call are the same node.
        node = root;
      }

      if (lo === hi) {
        node.kind = 'base';
        push({
          kind: 'base',
          text: 'Base case — the single element A[' + lo + '] = ' + arr[lo] + ' is its own best subarray.',
          lo: lo,
          hi: hi,
          vars: (function () {
            var v = { 'best': arr[lo] };
            v['A[' + lo + ']'] = arr[lo];
            return v;
          })()
        });
        return { total: arr[lo], prefix: arr[lo], suffix: arr[lo], best: arr[lo] };
      }

      clearActive(root);
      node.active = true;

      var mid = Math.floor((lo + hi) / 2);

      push({
        kind: 'split',
        text: 'Split at mid = ' + mid + ' — left sub-array ' + fmt(arr.slice(lo, mid + 1))
          + ', right sub-array ' + fmt(arr.slice(mid + 1, hi + 1)) + '.',
        lo: lo,
        hi: hi,
        mid: mid,
        vars: { 'mid': mid }
      });

      var left = solve(lo, mid, node);
      var right = solve(mid + 1, hi, node);

      // --- combine: best suffix of the left half ----------------------
      var sum = 0;
      var bestSuffix = -Infinity;
      var suffixAt = -1;
      for (var s = mid; s >= lo; s--) {
        sum += arr[s];
        push({
          kind: 'compare',
          text: 'Scan the left half from the middle outwards: sum += A[' + s + '] = ' + arr[s]
            + ' → running sum = ' + sum + (sum > bestSuffix ? ' (new best suffix).' : '.'),
          lo: lo,
          hi: hi,
          mid: mid,
          i: s,
          vars: { 'sum': sum, 'bestSuffix': bestSuffix === -Infinity ? '—' : bestSuffix }
        });
        if (sum > bestSuffix) {
          bestSuffix = sum;
          suffixAt = s;
        }
      }

      // --- combine: best prefix of the right half ---------------------
      sum = 0;
      var bestPrefix = -Infinity;
      for (var t = mid + 1; t <= hi; t++) {
        sum += arr[t];
        push({
          kind: 'compare',
          text: 'Scan the right half from the middle outwards: sum += A[' + t + '] = ' + arr[t]
            + ' → running sum = ' + sum + (sum > bestPrefix ? ' (new best prefix).' : '.'),
          lo: lo,
          hi: hi,
          mid: mid,
          i: t,
          vars: { 'sum': sum, 'bestPrefix': bestPrefix === -Infinity ? '—' : bestPrefix }
        });
        if (sum > bestPrefix) bestPrefix = sum;
      }

      var crossing = bestSuffix + bestPrefix;

      push({
        kind: 'combine',
        text: 'Combine the four candidates — left = ' + left.best + ', right = ' + right.best
          + ', crossing = ' + bestSuffix + ' + ' + bestPrefix + ' = ' + crossing + '.',
        lo: lo,
        hi: hi,
        mid: mid,
        vars: { 'left': left.best, 'right': right.best, 'crossing': crossing }
      });

      var best = Math.max(left.best, right.best, crossing);
      var prefix = Math.max(left.prefix, left.total + right.prefix);
      var suffix = Math.max(right.suffix, right.total + left.suffix);
      var total = left.total + right.total;

      push({
        kind: 'note',
        text: 'The best subarray of A[' + lo + '..' + hi + '] has sum ' + best
          + '  (prefix = ' + prefix + ', suffix = ' + suffix + ', total = ' + total + ').',
        lo: lo,
        hi: hi,
        mid: mid,
        vars: { 'best': best, 'prefix': prefix, 'suffix': suffix, 'total': total }
      });

      node.kind = 'done';
      return { total: total, prefix: prefix, suffix: suffix, best: best };
    }

    push({
      kind: 'note',
      text: 'Starting array ' + fmt(arr) + '. The recursive solution splits at the midpoint and combines '
        + 'the best left subarray, the best right subarray and the best subarray that crosses the midpoint.',
      lo: 0,
      hi: arr.length - 1,
      vars: { 'n': arr.length }
    });

    var result = solve(0, arr.length - 1, null);

    push({
      kind: 'note',
      text: 'Result — the maximum sum of a contiguous sub-array is ' + result.best
        + '.  The recurrence is T(n) = 2T(n/2) + Θ(n) = Θ(n log n).',
      lo: 0,
      hi: arr.length - 1,
      vars: { 'result': result.best }
    });

    return steps;
  }

  /* ----------------------------------------------------------------------
     Master theorem — the recursion tree of T(n) = aT(n/b) + f(n)
     ----------------------------------------------------------------------
     Here the "array" is the size of the subproblem at each level, so the
     row of cells shows the work f(n/k^i) done at each node of a level.
     ---------------------------------------------------------------------- */

  function traceMasterTheorem(a, b, f, n) {
    var steps = [];
    var uid = 0;
    var root = Tree('T(' + n + ')', 'root');
    root.id = 'n' + (uid++);

    function push(step) {
      step.array = copyArray(step.array || []);
      step.tree = snapshotTree(root);
      steps.push(step);
    }

    // The tree is grown level by level. Every node of a level spawns `a`
    // children of size/size-b, which is exactly the shape of the recursion
    // tree of T(n) = aT(n/b) + f(n).
    var level = 0;
    var subproblems = 1;
    var size = n;
    var current = [root];

    push({
      kind: 'note',
      text: 'The recursion tree of T(n) = ' + a + 'T(n/' + b + ') + f(n) with n = ' + n
        + '. At level i there are ' + a + 'ⁱ nodes, each doing f(n/' + b + 'ⁱ) work.',
      lo: 0,
      hi: 0,
      array: [n],
      vars: { 'a': a, 'b': b, 'n': n, 'T(n)': a + 'T(n/' + b + ') + f(n)' }
    });

    while (size >= 1) {
      var perNode = f(size);
      var levelTotal = perNode * subproblems;

      // The children of this level are attached before the step is recorded,
      // so the tree on screen already shows the level that is about to be
      // described.
      var childSize = size / b;
      var next = [];
      current.forEach(function (parent) {
        var kids = [];
        for (var c = 0; c < a; c++) {
          var kid = Tree('T(' + childSize + ')', 'call');
          kid.id = 'n' + (uid++);
          kid.range = [0, 0];
          kids.push(kid);
          next.push(kid);
        }
        parent.children = kids;
      });

      current = next;

      push({
        kind: 'note',
        text: 'Level ' + level + ': ' + subproblems + ' subproblem(s) of size ' + size
          + ', each doing f(' + size + ') = ' + perNode + ' work → level cost = '
          + subproblems + ' × ' + perNode + ' = ' + levelTotal + '.',
        lo: 0,
        hi: 0,
        array: [size, perNode, levelTotal],
        vars: {
          'level': level,
          'subproblems': subproblems,
          'size': size,
          'f(size)': perNode,
          'level cost': levelTotal
        }
      });

      level++;
      subproblems *= a;
      size = childSize;
    }

    push({
      kind: 'note',
      text: 'The recursion tree has ' + level + ' levels. The total work is the sum of the level costs, '
        + 'which is what the master theorem compares against n^(log_' + b + ' ' + a + ').',
      lo: 0,
      hi: 0,
      array: [level],
      vars: { 'levels': level }
    });

    return steps;
  }

  /* ----------------------------------------------------------------------
     Greedy strategy — activity selection
     ----------------------------------------------------------------------
     The activities are sorted by finish time and each one is taken if it
     starts after the last activity that was accepted. The array row shows
     the finish times; the pointer marks the activity being considered and
     the accepted ones are held in the state strip.
     ---------------------------------------------------------------------- */

  function traceActivitySelection(input) {
    var steps = [];

    // Each activity arrives packed as start * 1000 + finish, so the array
    // row can still show one readable number per activity.
    var acts = input.map(function (packed) {
      return { start: Math.floor(packed / 1000), finish: packed % 1000 };
    });

    var finishes = acts.map(function (a) { return a.finish; });

    function push(step) {
      if (!step.array) step.array = copyArray(finishes);
      steps.push(step);
    }

    push({
      kind: 'note',
      text: 'Sort the activities by finishing time — the greedy algorithm always picks the '
        + 'compatible activity that finishes earliest. The array holds the finish times in that order: '
        + fmt(finishes) + '.',
      lo: 0,
      hi: input.length - 1,
      array: finishes,
      vars: { 'activities': acts.length }
    });

    var lastFinish = -Infinity;
    var chosen = [];

    for (var k = 0; k < acts.length; k++) {
      var act = acts[k];

      if (act.start >= lastFinish) {
        chosen.push(k);
        lastFinish = act.finish;
        push({
          kind: 'assign',
          array: finishes,
          text: 'Activity ' + (k + 1) + ' starts at ' + act.start + ', which is not before the last '
            + 'accepted activity finished at ' + (chosen.length > 1 ? acts[chosen[chosen.length - 2]].finish : 'start')
            + ' → accept it. The greedy set now holds ' + chosen.length + ' activities.',
          lo: k,
          hi: k,
          i: k,
          vars: {
            'last finish': lastFinish,
            'accepted': chosen.map(function (i2) { return 'a' + (i2 + 1); }).join(', ') || '—',
            'count': chosen.length
          }
        });
      } else {
        push({
          kind: 'compare',
          array: finishes,
          text: 'Activity ' + (k + 1) + ' starts at ' + act.start + ', before the last accepted '
            + 'activity finished at ' + lastFinish + ' → it overlaps, so skip it.',
          lo: k,
          hi: k,
          i: k,
          vars: {
            'last finish': lastFinish,
            'accepted': chosen.map(function (i2) { return 'a' + (i2 + 1); }).join(', ') || '—',
            'count': chosen.length
          }
        });
      }
    }

    push({
      kind: 'combine',
      array: finishes,
      text: 'Done. The greedy set holds ' + chosen.length + ' of ' + acts.length + ' activities — '
        + 'the exchange argument proves no schedule can hold more.',
      lo: 0,
      hi: acts.length - 1,
      vars: {
        'accepted': chosen.map(function (i2) { return 'a' + (i2 + 1); }).join(', '),
        'count': chosen.length
      }
    });

    return steps;
  }

  /* ----------------------------------------------------------------------
     Greedy strategy — Huffman coding
     ----------------------------------------------------------------------
     The two least frequent symbols are merged again and again until one
     symbol is left. The division tree is reused to draw the Huffman tree
     as it grows, and the array row shows the current symbol frequencies.
     ---------------------------------------------------------------------- */

  function traceHuffman(input) {
    var steps = [];

    // input is the list of character frequencies, packed into the array so
    // the picker can switch between examples.
    var freqs = input.slice();

    function push(step) {
      step.array = copyArray(freqs);
      steps.push(step);
    }

    // The Huffman tree is rebuilt from the merge history at every step.
    // A merge replaces two nodes with a new internal node that holds them
    // as its two children, so the tree stays a proper tree (no node has two
    // parents) and the snapshot is always finite.
    var leaves = [];
    var i;
    for (i = 0; i < freqs.length; i++) {
      leaves.push({ label: 'w' + (i + 1), freq: freqs[i], range: null });
    }

    // history records each merge as the two entries it consumed.
    var history = [];

    function buildTree() {
      var root = { label: 'HUFFMAN', kind: 'root', range: null, children: [] };
      if (!history.length) {
        for (var k = 0; k < leaves.length; k++) {
          root.children.push({
            label: leaves[k].label, kind: 'call', range: leaves[k].range, children: []
          });
        }
        return root;
      }

      // Replay the merges: every leaf and every merged node is identified by
      // its index in the "slots" list, and a merge consumes two slots.
      var slots = [];
      for (k = 0; k < leaves.length; k++) {
        slots.push({
          label: leaves[k].label, kind: 'call', range: null,
          meta: 'weight ' + leaves[k].freq, children: []
        });
      }

      var m;
      for (m = 0; m < history.length; m++) {
        var merge = history[m];
        var left = slots[merge.left];
        var right = slots[merge.right];
        var mergeWeight = merge.weight;
        slots[merge.left] = null;
        slots[merge.right] = null;
        slots.push({
          label: String(mergeWeight),
          kind: 'merged',
          range: null,
          meta: 'weight ' + mergeWeight,
          children: [left, right]
        });
        merge.slot = slots.length - 1;
      }

      // The last merge produced the root.
      if (history.length) {
        var last = history[history.length - 1];
        return slots[last.slot];
      }
      return root;
    }

    push({
      kind: 'note',
      text: 'Start with one node per character, each holding its frequency. The array shows those '
        + 'frequencies: ' + fmt(freqs) + '.',
      lo: 0,
      hi: freqs.length - 1,
      tree: snapshotTree(buildTree()),
      vars: { 'symbols': freqs.length }
    });

    // The pool holds the nodes still waiting to be merged.
    var pool = [];
    for (i = 0; i < leaves.length; i++) {
      pool.push({ freq: leaves[i].freq, slot: i });
    }

    while (pool.length > 1) {
      // Take the two least frequent nodes.
      pool.sort(function (a, b) { return a.freq - b.freq; });
      var x = pool.shift();
      var y = pool.shift();

      // The new node takes the next free slot.
      var slot = leaves.length + history.length;
      history.push({ left: x.slot, right: y.slot, slot: slot, weight: x.freq + y.freq });
      pool.push({ freq: x.freq + y.freq, slot: slot });

      freqs = pool.map(function (n) { return n.freq; });

      push({
        kind: 'merge',
        text: 'Take the two least frequent symbols (' + x.freq + ' and ' + y.freq + ') and merge them '
          + 'into a symbol of weight ' + (x.freq + y.freq) + '.',
        lo: 0,
        hi: pool.length - 1,
        tree: snapshotTree(buildTree()),
        vars: {
          'x': x.freq,
          'y': y.freq,
          'merged': x.freq + y.freq,
          'remaining': pool.length
        }
      });
    }

    push({
      kind: 'combine',
      text: 'One symbol is left with weight ' + (pool.length ? pool[0].freq : 0) + '. Reading the tree '
        + 'left = 0 and right = 1 gives a prefix-free code, so the encoded text decodes '
        + 'unambiguously.',
      lo: 0,
      hi: 0,
      tree: snapshotTree(buildTree()),
      vars: { 'total weight': pool.length ? pool[0].freq : 0 }
    });

    return steps;
  }

  /* ----------------------------------------------------------------------
     Knapsack — fractional (greedy) and 0/1 (dynamic programming)
     ----------------------------------------------------------------------
     The two versions are traced side by side because the lesson's point is
     that greedy by value density is right for the fractional problem and
     wrong for the 0/1 problem.
     ---------------------------------------------------------------------- */

  function traceFractionalKnapsack(input) {
    var steps = [];

    // input packs each item as weight * 10000 + value.
    var items = input.map(function (packed, index) {
      var weight = Math.floor(packed / 10000);
      var value = packed % 10000;
      return { id: index + 1, weight: weight, value: value, density: value / weight };
    });

    // Sort by decreasing value density — the greedy choice.
    var order = items.slice().sort(function (a, b) { return b.density - a.density; });

    var capacity = 50;

    function push(step) {
      if (!step.array) step.array = order.map(function (it) { return it.density.toFixed(1); });
      steps.push(step);
    }

    push({
      kind: 'note',
      text: 'Sort the ' + items.length + ' items by decreasing value density v/w. The array holds the '
        + 'densities in that order: ' + fmt(order.map(function (it) { return it.density.toFixed(1); })) + '.',
      lo: 0,
      hi: order.length - 1,
      vars: { 'capacity': capacity, 'items': items.length }
    });

    var remaining = capacity;
    var total = 0;

    for (var k = 0; k < order.length; k++) {
      var it = order[k];

      if (it.weight <= remaining) {
        remaining -= it.weight;
        total += it.value;
        push({
          kind: 'assign',
          text: 'Item ' + it.id + ' (weight ' + it.weight + ', value ' + it.value + ', density '
            + it.density.toFixed(2) + ') fits in the remaining ' + (remaining + it.weight)
            + ' → take it whole. Running value = ' + total + '.',
          lo: k,
          hi: k,
          i: k,
          vars: { 'remaining': remaining, 'value': total, 'density': it.density.toFixed(2) }
        });
      } else {
        // Take a fraction of the first item that does not fit, then stop.
        var frac = remaining / it.weight;
        var gained = it.value * frac;
        total += gained;
        push({
          kind: 'combine',
          text: 'Item ' + it.id + ' (weight ' + it.weight + ', value ' + it.value + ') does not fit in '
            + 'the remaining ' + remaining + '. The fractional version allows a piece: take '
            + (frac * 100).toFixed(0) + '% of it for value ' + gained.toFixed(1)
            + ', then stop — the knapsack is full.',
          lo: k,
          hi: k,
          i: k,
          vars: { 'remaining': 0, 'value': total.toFixed(1), 'density': it.density.toFixed(2) }
        });
        break;
      }
    }

    push({
      kind: 'combine',
      text: 'Greedy by density gives a total value of ' + total.toFixed(1) + ' for capacity '
        + capacity + '. The fractional relaxation is a linear program, so this is optimal.',
      lo: 0,
      hi: order.length - 1,
      vars: { 'capacity': capacity, 'value': total.toFixed(1) }
    });

    return steps;
  }

  function traceZeroOneKnapsack(input) {
    var steps = [];

    // input packs each item as weight * 10000 + value, then the capacity.
    var capacity = input[input.length - 1];
    var items = input.slice(0, input.length - 1).map(function (packed, index) {
      var weight = Math.floor(packed / 10000);
      var value = packed % 10000;
      return { id: index + 1, weight: weight, value: value, density: value / weight };
    });

    var headers = ['w \\ v'].concat(function () {
      var row = [];
      for (var c = 0; c <= capacity; c++) row.push(c);
      return row;
    }());

    function tableFor(dp) {
      var rows = [];
      for (var i = 0; i < items.length; i++) {
        var cells = [items[i].id + ' (w' + items[i].weight + ', v' + items[i].value + ')'];
        for (var c = 0; c <= capacity; c++) cells.push(dp[i + 1][c]);
        rows.push({ cells: cells, col: i });
      }
      return { headers: headers, rows: rows };
    }

    // dp[i][c] = best value using the first i items with capacity c.
    var dp = [];
    for (var i = 0; i <= items.length; i++) {
      dp.push([]);
      for (var c = 0; c <= capacity; c++) dp[i].push(0);
    }

    function push(step) {
      steps.push(step);
    }

    push({
      kind: 'note',
      text: 'Build the table bottom-up. Each cell dp[i][c] holds the best value obtainable from the '
        + 'first i items with a capacity of c. Start with dp[0][c] = 0 for every c.',
      table: tableFor(dp),
      vars: { 'capacity': capacity, 'items': items.length }
    });

    for (var i = 1; i <= items.length; i++) {
      var it = items[i - 1];
      for (var c = 0; c <= capacity; c++) {
        if (it.weight > c) {
          dp[i][c] = dp[i - 1][c];
          push({
            kind: 'note',
            table: tableFor(dp),
            text: 'Item ' + it.id + ' weighs ' + it.weight + ', which is more than the capacity '
              + c + ' → dp[' + i + '][' + c + '] = dp[' + (i - 1) + '][' + c + '] = ' + dp[i][c] + '.',
            vars: { 'i': i, 'c': c, 'dp': dp[i][c] }
          });
        } else {
          var skip = dp[i - 1][c];
          var take = dp[i - 1][c - it.weight] + it.value;
          dp[i][c] = Math.max(skip, take);
          push({
            kind: 'assign',
            table: tableFor(dp),
            text: 'Item ' + it.id + ' (w' + it.weight + ', v' + it.value + ') at capacity ' + c
              + ': skip it gives ' + skip + ', take it gives dp[' + (i - 1) + '][' + (c - it.weight)
              + '] + ' + it.value + ' = ' + take + ' → dp[' + i + '][' + c + '] = ' + dp[i][c] + '.',
            vars: { 'i': i, 'c': c, 'skip': skip, 'take': take, 'dp': dp[i][c] }
          });
        }
      }
    }

    // The greedy answer, for the comparison the lesson draws.
    var greedyOrder = items.slice().sort(function (a, b) { return b.density - a.density; });
    var greedyValue = 0;
    var greedyWeight = 0;
    for (var g = 0; g < greedyOrder.length; g++) {
      if (greedyWeight + greedyOrder[g].weight <= capacity) {
        greedyWeight += greedyOrder[g].weight;
        greedyValue += greedyOrder[g].value;
      }
    }

    push({
      kind: 'combine',
      table: tableFor(dp),
      text: 'The answer is dp[' + items.length + '][' + capacity + '] = ' + dp[items.length][capacity]
        + '. Greedy by density would have given only ' + greedyValue
        + ' — the integer constraint is exactly why 0/1 knapsack needs dynamic programming.',
      vars: { 'optimal': dp[items.length][capacity], 'greedy': greedyValue }
    });

    return steps;
  }

  /* ----------------------------------------------------------------------
     Coin change — dynamic programming, and where greedy fails
     ---------------------------------------------------------------------- */

  function traceCoinChange(input) {
    var steps = [];

    // The last value is the amount; the rest are the denominations.
    var amount = input[input.length - 1];
    var coins = input.slice(0, input.length - 1);

    function push(step) {
      if (!step.array) step.array = coins.slice();
      steps.push(step);
    }

    var dp = [];
    for (var i = 0; i <= amount; i++) dp.push(Infinity);
    dp[0] = 0;

    var headers = ['amount'].concat(function () {
      var row = [];
      for (var c = 0; c <= amount; c++) row.push(c);
      return row;
    }());

    function tableFor() {
      var rows = [];
      for (var a = 0; a <= amount; a++) {
        rows.push({
          cells: [a, dp[a] === Infinity ? '∞' : dp[a]],
          col: a
        });
      }
      return { headers: headers, rows: rows };
    }

    push({
      kind: 'note',
      text: 'dp[0] = 0 and every other entry starts at ∞. For each amount i, try every coin c ≤ i '
        + 'and keep the smallest dp[i − c] + 1. The denominations are ' + fmt(coins) + '.',
      table: tableFor(),
      vars: { 'amount': amount, 'coins': coins.length }
    });

    for (var a = 1; a <= amount; a++) {
      for (var ci = 0; ci < coins.length; ci++) {
        var c = coins[ci];
        if (c > a) continue;
        var cand = dp[a - c] + 1;
        if (cand < dp[a]) {
          dp[a] = cand;
          push({
            kind: 'assign',
            table: tableFor(),
            text: 'Amount ' + a + ': using coin ' + c + ' gives dp[' + (a - c) + '] + 1 = ' + cand
              + ', which beats the current best → dp[' + a + '] = ' + dp[a] + '.',
            vars: { 'amount': a, 'coin': c, 'dp': dp[a] }
          });
        } else {
          push({
            kind: 'compare',
            table: tableFor(),
            text: 'Amount ' + a + ': using coin ' + c + ' would give dp[' + (a - c) + '] + 1 = ' + cand
              + ', which does not beat ' + (dp[a] === Infinity ? '∞' : dp[a]) + ' → keep the current best.',
            vars: { 'amount': a, 'coin': c, 'dp': dp[a] === Infinity ? '∞' : dp[a] }
          });
        }
      }
    }

    // The greedy answer, to show where it fails.
    var greedyCount = 0;
    var rest = amount;
    for (var g = coins.length - 1; g >= 0 && rest > 0; g--) {
      while (rest >= coins[g]) { rest -= coins[g]; greedyCount++; }
    }

    push({
      kind: 'combine',
      table: tableFor(),
      text: 'The minimum number of coins for ' + amount + ' is dp[' + amount + '] = ' + dp[amount]
        + '. Greedy (always the largest usable coin) would use ' + greedyCount
        + ' coins, so it is not always optimal.',
      vars: { 'optimal': dp[amount], 'greedy': greedyCount }
    });

    return steps;
  }

  /* ----------------------------------------------------------------------
     Dynamic programming — memoised Fibonacci
     ---------------------------------------------------------------------- */

  function traceFibonacci(input) {
    var steps = [];

    var n = input[0];

    var memo = {};
    var calls = 0;

    function push(step) {
      if (!step.array) {
        step.array = [];
        for (var i = 0; i <= n; i++) step.array.push(i <= 1 ? i : (memo[i] !== undefined ? memo[i] : '?'));
      }
      steps.push(step);
    }

    function fib(k) {
      calls++;
      if (k <= 1) {
        memo[k] = k;
        push({
          kind: 'base',
          text: 'FIB(' + k + ') hits the base case → return ' + k + '.',
          i: k,
          vars: { ['F(' + k + ')']: k, 'calls': calls }
        });
        return k;
      }

      if (memo[k] !== undefined) {
        push({
          kind: 'note',
          text: 'FIB(' + k + ') is already in the memo table (' + memo[k] + ') → return it without '
            + 'recomputing. This is what turns the exponential recursion into linear time.',
          i: k,
          vars: { ['F(' + k + ')']: memo[k], 'calls': calls }
        });
        return memo[k];
      }

      push({
        kind: 'note',
        text: 'FIB(' + k + ') = FIB(' + (k - 1) + ') + FIB(' + (k - 2) + ') — not memoised yet, so '
          + 'recurse into both.',
        i: k,
          vars: { 'calls': calls }
      });

      var value = fib(k - 1) + fib(k - 2);
      memo[k] = value;

      push({
        kind: 'assign',
        text: 'FIB(' + k + ') = ' + memo[k - 1] + ' + ' + memo[k - 2] + ' = ' + value
          + '. Store it in the memo table.',
        i: k,
        vars: { ['F(' + k + ')']: value, 'calls': calls }
      });

      return value;
    }

    fib(n);

    push({
      kind: 'combine',
      text: 'F(' + n + ') = ' + memo[n] + '. The naive recursion would make ' + calls
        + ' calls; memoisation brings it down to a small constant multiple of n.',
      vars: { ['F(' + n + ')']: memo[n], 'calls': calls }
    });

    return steps;
  }

  /* ----------------------------------------------------------------------
     Disjoint sets — union by rank and path compression
     ----------------------------------------------------------------------
     The forest view shows one row per tree with the representative marked.
     The array row holds the parent pointer of every element, so the effect
     of path compression is visible as the parents move up towards the root.
     ---------------------------------------------------------------------- */

  function traceDisjointSet(input) {
    var steps = [];

    var n = input[0];
    // The remaining values are the operations, as pairs packed as
    // first * 1000 + second.
    var ops = input.slice(1).map(function (packed) {
      return { a: Math.floor(packed / 1000), b: packed % 1000 };
    });

    var parent = [];
    var rank = [];
    for (var i = 0; i <= n; i++) { parent[i] = i; rank[i] = 0; }

    function find(x) {
      // Path compression: point every node on the path straight at the root.
      var root = x;
      while (parent[root] !== root) root = parent[root];

      var walked = [];
      var cur = x;
      while (parent[cur] !== root) {
        walked.push(cur);
        cur = parent[cur];
      }
      if (walked.length) {
        for (var w = 0; w < walked.length; w++) parent[walked[w]] = root;
      }
      return root;
    }

    function forestState(highlight) {
      // Collect the members of every tree, keyed by the representative.
      var groups = {};
      for (var i = 1; i <= n; i++) {
        var r = find(i);
        if (!groups[r]) groups[r] = { root: r, members: [], rank: rank[r] };
        groups[r].members.push(i);
      }
      // The representative always comes first in its own row.
      var trees = Object.keys(groups).map(function (k) {
        var g = groups[k];
        g.members = [g.root].concat(g.members.filter(function (m) { return m !== g.root; }));
        return g;
      });
      trees.sort(function (a, b) { return a.root - b.root; });
      return { trees: trees, highlight: highlight || [] };
    }

    function push(step) {
      if (!step.array) step.array = parent.slice(1);
      steps.push(step);
    }

    push({
      kind: 'note',
      forest: forestState(),
      text: 'MAKE-SET for every element: each one starts as its own representative with rank 0. '
        + 'The array shows the parent pointer of each element.',
      vars: { 'elements': n, 'sets': n }
    });

    for (var k = 0; k < ops.length; k++) {
      var op = ops[k];
      var aRoot = find(op.a);
      var bRoot = find(op.b);

      if (aRoot === bRoot) {
        push({
          kind: 'compare',
          forest: forestState([op.a, op.b]),
          text: 'UNION(' + op.a + ', ' + op.b + '): both are already in the set with representative '
            + aRoot + ' → nothing changes.',
          vars: { ['FIND(' + op.a + ')']: aRoot, ['FIND(' + op.b + ')']: bRoot }
        });
        continue;
      }

      // Union by rank: the lower-rank tree hangs under the higher-rank one.
      var childRoot, parentRoot;
      if (rank[aRoot] > rank[bRoot]) { parentRoot = aRoot; childRoot = bRoot; }
      else if (rank[aRoot] < rank[bRoot]) { parentRoot = bRoot; childRoot = aRoot; }
      else { parentRoot = aRoot; childRoot = bRoot; rank[aRoot] = rank[aRoot] + 1; }

      parent[childRoot] = parentRoot;

      push({
        kind: 'assign',
        forest: forestState([op.a, op.b]),
        text: 'UNION(' + op.a + ', ' + op.b + '): rank(' + aRoot + ') = ' + rank[aRoot]
          + ', rank(' + bRoot + ') = ' + rank[bRoot] + ' → attach ' + childRoot + ' under '
          + parentRoot + (rank[aRoot] === rank[bRoot] ? ' and raise its rank to ' + rank[aRoot] : '')
          + '.',
        vars: {
          ['rank(' + parentRoot + ')']: rank[parentRoot],
          ['rank(' + childRoot + ')']: rank[childRoot],
          'sets': countSets()
        }
      });
    }

    function countSets() {
      var seen = {};
      var count = 0;
      for (var i = 1; i <= n; i++) {
        var r = find(i);
        if (!seen[r]) { seen[r] = true; count++; }
      }
      return count;
    }

    push({
      kind: 'combine',
      forest: forestState(),
      text: 'All operations are done. The forest holds ' + countSets() + ' set(s) over ' + n
        + ' elements, and the trees are shallow — that is what keeps the amortised cost at '
        + 'Θ(m α(n)).',
      vars: { 'sets': countSets(), 'elements': n }
    });

    return steps;
  }

  /* ----------------------------------------------------------------------
     Graph helpers
     ----------------------------------------------------------------------
     The graph algorithms all draw the same weighted picture, so the layout
     and the edge list live in one place. A graph is described as a list of
     nodes with a position and a list of edges with a weight.
     ---------------------------------------------------------------------- */

  function makeGraph() {
    return {
      width: 460,
      height: 300,
      nodes: [
        { id: 'A', x: 80, y: 150 },
        { id: 'B', x: 190, y: 60 },
        { id: 'C', x: 190, y: 240 },
        { id: 'D', x: 320, y: 90 },
        { id: 'E', x: 320, y: 220 },
        { id: 'F', x: 410, y: 150 }
      ],
      edges: [
        { from: 'A', to: 'B', w: 4 },
        { from: 'A', to: 'C', w: 8 },
        { from: 'B', to: 'C', w: 8 },
        { from: 'B', to: 'D', w: 5 },
        { from: 'C', to: 'D', w: 6 },
        { from: 'C', to: 'E', w: 12 },
        { from: 'D', to: 'E', w: 3 },
        { from: 'D', to: 'F', w: 7 },
        { from: 'E', to: 'F', w: 9 }
      ]
    };
  }

  function edgeKey(a, b) {
    return a < b ? (a + '-' + b) : (b + '-' + a);
  }

  /* ----------------------------------------------------------------------
     Minimum spanning tree — Kruskal
     ---------------------------------------------------------------------- */

  function traceKruskal(input) {
    var steps = [];
    var graph = makeGraph();

    // input[0] is the starting vertex; the rest are the edge indices to
    // consider, so the examples can show different edge orders.
    var start = input[0] || 'A';
    var edgeOrder = input.slice(1);

    var edges = graph.edges.slice().sort(function (a, b) { return a.w - b.w; });
    if (edgeOrder.length) {
      edges = edgeOrder.map(function (i) { return graph.edges[i]; });
      edges.sort(function (a, b) { return a.w - b.w; });
    }

    var parent = {};
    function makeSet(v) { parent[v] = v; }
    function find(v) { while (parent[v] !== v) { parent[v] = parent[parent[v]]; v = parent[v]; } return v; }

    graph.nodes.forEach(function (n) { makeSet(n.id); });

    var tree = {};
    var treeNodes = {};
    var total = 0;
    var taken = 0;

    function push(step) {
      if (!step.graph) step.graph = graph;
      // The tree keeps growing, so each step gets its own copy of it.
      // These live under step.graphTree, not step.tree — step.tree is the
      // division tree of the recursive algorithms.
      step.graphTree = copyMap(tree);
      step.graphTreeNodes = copyMap(treeNodes);
      steps.push(step);
    }

    push({
      kind: 'note',
      text: 'MST-KRUSKAL: sort the edges by weight and add each one that does not close a cycle. '
        + 'Cycle detection uses a disjoint-set forest — one set per element to begin with.',
      vars: { 'edges': edges.length, 'weight': 0 }
    });

    for (var i = 0; i < edges.length; i++) {
      var e = edges[i];
      var a = find(e.from), b = find(e.to);

      if (a !== b) {
        parent[b] = a;
        tree[edgeKey(e.from, e.to)] = true;
        treeNodes[e.from] = true;
        treeNodes[e.to] = true;
        total += e.w;
        taken++;

        push({
          kind: 'assign',
          text: 'Edge (' + e.from + ', ' + e.to + ') has weight ' + e.w + '. FIND-SET(' + e.from
            + ') = ' + a + ' and FIND-SET(' + e.to + ') = ' + b + ' are different → take it. '
            + 'The tree now has ' + taken + ' edge(s) and weighs ' + total + '.',
          activeNode: e.from,
          vars: { 'edge': '(' + e.from + ',' + e.to + ')', 'weight': e.w, 'total': total, 'edges': taken }
        });
      } else {
        push({
          kind: 'compare',
          text: 'Edge (' + e.from + ', ' + e.to + ') has weight ' + e.w + '. Both ends are already in '
            + 'the set with representative ' + a + ' → it would close a cycle, so skip it.',
          activeNode: e.to,
          vars: { 'edge': '(' + e.from + ',' + e.to + ')', 'weight': e.w, 'total': total, 'edges': taken }
        });
      }
    }

    push({
      kind: 'combine',
      text: 'The spanning tree has ' + taken + ' edges (n − 1 for ' + graph.nodes.length
        + ' vertices) and total weight ' + total + '. Kruskal runs in Θ(E log E), dominated by the sort.',
      vars: { 'total weight': total, 'edges': taken }
    });

    return steps;
  }

  /* ----------------------------------------------------------------------
     Minimum spanning tree — Prim
     ---------------------------------------------------------------------- */

  function tracePrim(input) {
    var steps = [];
    var graph = makeGraph();

    var start = input[0] || 'A';

    var inTree = {};
    var tree = {};
    var treeNodes = {};
    var key = {};
    var parent = {};
    graph.nodes.forEach(function (n) { key[n.id] = Infinity; parent[n.id] = null; });
    key[start] = 0;

    function push(step) {
      if (!step.graph) step.graph = graph;
      // The tree keeps growing, so each step gets its own copy of it.
      // These live under step.graphTree, not step.tree — step.tree is the
      // division tree of the recursive algorithms.
      step.graphTree = copyMap(tree);
      step.graphTreeNodes = copyMap(treeNodes);
      steps.push(step);
    }

    push({
      kind: 'note',
      text: 'MST-PRIM: grow one tree from ' + start + '. Every vertex outside the tree holds a key — the '
        + 'weight of the cheapest edge that would connect it to the tree.',
      labels: keyLabel(key, Infinity),
      vars: { 'start': start }
    });

    var total = 0;
    var taken = 0;

    while (Object.keys(inTree).length < graph.nodes.length) {
      // Extract the minimum key among the vertices still outside the tree.
      var best = null;
      graph.nodes.forEach(function (n) {
        if (inTree[n.id]) return;
        if (best === null || key[n.id] < key[best]) best = n.id;
      });
      if (best === null) break;

      inTree[best] = true;
      treeNodes[best] = true;

      if (parent[best] !== null) {
        tree[edgeKey(parent[best], best)] = true;
        total += key[best];
        taken++;
        push({
          kind: 'assign',
          text: 'EXTRACT-MIN picks ' + best + ' with key ' + key[best] + ' — the cheapest edge out of '
            + 'the tree is (' + parent[best] + ', ' + best + '). Add it. The tree now weighs ' + total + '.',
          activeNode: best,
          labels: keyLabel(key, Infinity),
          vars: { 'picked': best, 'key': key[best], 'total': total, 'edges': taken }
        });
      } else {
        push({
          kind: 'note',
          text: 'EXTRACT-MIN picks ' + best + ' — the root of the tree, so there is no edge to add yet.',
          activeNode: best,
          labels: keyLabel(key, Infinity),
          vars: { 'picked': best, 'total': total, 'edges': taken }
        });
      }

      // Relax the edges leaving the vertex just added.
      graph.edges.forEach(function (e) {
        var other = null;
        if (e.from === best) other = e.to;
        else if (e.to === best) other = e.from;
        if (!other || inTree[other]) return;

        if (e.w < key[other]) {
          var oldKey = key[other];
          key[other] = e.w;
          parent[other] = best;
          push({
            kind: 'assign',
            text: 'Relax the edge (' + best + ', ' + other + ') of weight ' + e.w + ': it beats the old '
              + 'key of ' + (oldKey === Infinity ? '∞' : oldKey) + ' → key[' + other + '] = ' + e.w + '.',
            activeNode: other,
            labels: keyLabel(key, Infinity),
            vars: { 'relaxed': other, 'key': e.w }
          });
        }
      });
    }

    push({
      kind: 'combine',
      text: 'The spanning tree has ' + taken + ' edges and total weight ' + total
        + '. Prim runs in Θ(E log V) with a binary heap.',
      vars: { 'total weight': total, 'edges': taken }
    });

    return steps;
  }

  function keyLabel(key, infinity) {
    var out = {};
    Object.keys(key).forEach(function (k) {
      out[k] = key[k] === Infinity ? '∞' : key[k];
    });
    return out;
  }

  /* ----------------------------------------------------------------------
     Single-source shortest paths — Bellman-Ford
     ---------------------------------------------------------------------- */

  function traceBellmanFord(input) {
    var steps = [];
    var graph = makeGraph();

    var start = input[0] || 'A';
    var ids = graph.nodes.map(function (n) { return n.id; });

    var dist = {};
    var prev = {};
    ids.forEach(function (id) { dist[id] = Infinity; prev[id] = null; });
    dist[start] = 0;

    var edgeSet = {};
    graph.edges.forEach(function (e) { edgeSet[edgeKey(e.from, e.to)] = e; });

    function push(step) {
      if (!step.graph) step.graph = graph;
      step.labels = keyLabel(dist, Infinity);
      steps.push(step);
    }

    push({
      kind: 'note',
      text: 'BELLMAN-FORD from ' + start + ': set dist[' + start + '] = 0 and every other distance to '
        + '∞, then relax all ' + graph.edges.length + ' edges once per round.',
      vars: { 'source': start, 'rounds': 0 }
    });

    var rounds = graph.nodes.length - 1;

    for (var round = 1; round <= rounds; round++) {
      var changed = false;

      for (var i = 0; i < graph.edges.length; i++) {
        var e = graph.edges[i];
        var u = e.from, v = e.to;

        if (dist[u] === Infinity) continue;

        if (dist[u] + e.w < dist[v]) {
          var old = dist[v];
          dist[v] = dist[u] + e.w;
          prev[v] = u;
          changed = true;

          push({
            kind: 'assign',
            text: 'Round ' + round + ', edge (' + u + ', ' + v + ') of weight ' + e.w + ': dist[' + u
              + '] + ' + e.w + ' = ' + dist[v] + ' beats the old distance ' + (old === Infinity ? '∞' : old)
              + ' → relax it and record ' + u + ' as the parent of ' + v + '.',
            activeNode: v,
            vars: { 'round': round, 'edge': '(' + u + ',' + v + ')', 'dist': dist[v] }
          });
        }
      }

      if (!changed) {
        push({
          kind: 'note',
          text: 'Round ' + round + ' changed nothing — every distance is final, so stop early. '
            + 'This is the sign that there is no negative-weight cycle.',
          vars: { 'round': round, 'rounds': rounds }
        });
        break;
      }

      push({
        kind: 'note',
        text: 'Round ' + round + ' finished. Every path of at most ' + round
          + ' edges has been considered.',
        vars: { 'round': round, 'rounds': rounds }
      });
    }

    push({
      kind: 'combine',
      text: 'The shortest distances from ' + start + ' are: ' + ids.map(function (id) {
        return id + '=' + (dist[id] === Infinity ? '∞' : dist[id]);
      }).join(', ') + '. Bellman-Ford runs in Θ(V · E).',
      vars: { 'source': start }
    });

    return steps;
  }

  /* ----------------------------------------------------------------------
     Single-source shortest paths — Dijkstra
     ---------------------------------------------------------------------- */

  function traceDijkstra(input) {
    var steps = [];
    var graph = makeGraph();

    var start = input[0] || 'A';

    var dist = {};
    var prev = {};
    var settled = {};
    var frontier = {};
    graph.nodes.forEach(function (n) {
      dist[n.id] = Infinity;
      prev[n.id] = null;
      frontier[n.id] = true;
    });
    dist[start] = 0;

    function push(step) {
      if (!step.graph) step.graph = graph;
      step.labels = keyLabel(dist, Infinity);
      // Both sets keep changing, so each step gets its own copy.
      step.settledNodes = copyMap(settled);
      step.frontierNodes = copyMap(frontier);
      steps.push(step);
    }

    push({
      kind: 'note',
      text: 'DIJKSTRA from ' + start + ': dist[' + start + '] = 0, everything else ∞. The frontier holds '
        + 'the vertices whose distance is known but not yet final.',
      vars: { 'source': start }
    });

    while (Object.keys(settled).length < graph.nodes.length) {
      // Extract the minimum.
      var best = null;
      Object.keys(frontier).forEach(function (id) {
        if (frontier[id] && (best === null || dist[id] < dist[best])) best = id;
      });
      if (best === null || dist[best] === Infinity) break;

      delete frontier[best];
      settled[best] = true;

      push({
        kind: 'assign',
        text: 'EXTRACT-MIN settles ' + best + ' with distance ' + dist[best]
          + '. Because every edge weight is non-negative, no later path can improve it.',
        activeNode: best,
        vars: { 'settled': best, 'dist': dist[best] }
      });

      graph.edges.forEach(function (e) {
        var other = null;
        if (e.from === best) other = e.to;
        else if (e.to === best) other = e.from;
        if (!other || settled[other]) return;

        if (dist[best] + e.w < dist[other]) {
          var old = dist[other];
          dist[other] = dist[best] + e.w;
          prev[other] = best;
          frontier[other] = true;

          push({
            kind: 'assign',
            text: 'Relax the edge (' + best + ', ' + other + ') of weight ' + e.w + ': dist[' + best
              + '] + ' + e.w + ' = ' + dist[other] + ' beats ' + (old === Infinity ? '∞' : old)
              + ' → update the key of ' + other + '.',
            activeNode: other,
            vars: { 'relaxed': other, 'dist': dist[other] }
          });
        }
      });
    }

    push({
      kind: 'combine',
      text: 'Dijkstra is done. The shortest distances from ' + start + ' are: '
        + graph.nodes.map(function (n) {
          return n.id + '=' + (dist[n.id] === Infinity ? '∞' : dist[n.id]);
        }).join(', ') + '. With a binary heap it runs in Θ(E log V).',
      vars: { 'source': start }
    });

    return steps;
  }

  /* ----------------------------------------------------------------------
     Hash tables — chaining and open addressing
     ----------------------------------------------------------------------
     The array row shows the slots of the table. Each slot holds either a
     key or a chain of keys, so the cells are drawn as the table looks at
     that moment.
     ---------------------------------------------------------------------- */

  function traceHashChaining(input) {
    var steps = [];

    // input[0] is the number of slots; the rest are the keys to insert.
    var m = input[0];
    var keys = input.slice(1);

    function push(step) {
      if (!step.array) step.array = [];
      steps.push(step);
    }

    // The slots are shown as strings: a key, or "key1,key2" for a chain.
    function slotView(table) {
      var out = [];
      for (var i = 0; i < m; i++) {
        out.push(table[i].length ? table[i].join(' ') : '·');
      }
      return out;
    }

    var table = [];
    for (var i = 0; i < m; i++) table.push([]);

    push({
      kind: 'note',
      array: slotView(table),
      text: 'A hash table with ' + m + ' slots and h(k) = k mod ' + m + '. An empty slot shows ·. '
        + 'Each slot keeps a chain of the keys that hash to it.',
      vars: { 'slots': m, 'keys': keys.length, 'load factor': '0' }
    });

    for (var k = 0; k < keys.length; k++) {
      var key = keys[k];
      var slot = key % m;
      var collided = table[slot].length > 0;

      table[slot].push(key);

      push({
        kind: collided ? 'compare' : 'assign',
        array: slotView(table),
        text: collided
          ? 'Insert ' + key + ': h(' + key + ') = ' + key + ' mod ' + m + ' = ' + slot
            + ', and that slot is already taken → a collision. Chain ' + key + ' onto the list there.'
          : 'Insert ' + key + ': h(' + key + ') = ' + key + ' mod ' + m + ' = ' + slot
            + ', which is free → put it there.',
        i: slot,
        vars: { 'key': key, 'h(key)': slot, 'chain length': table[slot].length }
      });
    }

    push({
      kind: 'combine',
      array: slotView(table),
      text: 'All ' + keys.length + ' keys are inserted. The load factor is n/m = ' + keys.length
        + '/' + m + ' = ' + (keys.length / m).toFixed(2) + '. A good hash function keeps the expected '
        + 'chain length near n/m, so a lookup costs Θ(1).',
      vars: { 'load factor': (keys.length / m).toFixed(2), 'chains': keys.length }
    });

    return steps;
  }

  function traceOpenAddressing(input) {
    var steps = [];

    // input[0] is the number of slots; the rest are the keys to insert.
    var m = input[0];
    var keys = input.slice(1);

    function push(step) {
      if (!step.array) step.array = [];
      steps.push(step);
    }

    // A slot is '·' when empty and the key when it holds one.
    function slotView(table) {
      var out = [];
      for (var i = 0; i < m; i++) out.push(table[i] === null ? '·' : table[i]);
      return out;
    }

    var table = [];
    for (var i = 0; i < m; i++) table.push(null);

    push({
      kind: 'note',
      array: slotView(table),
      text: 'Open addressing with linear probing and ' + m + ' slots. A collision is resolved by '
        + 'walking forward to the next free slot — the probe sequence is k, k+1, k+2, …',
      vars: { 'slots': m, 'keys': keys.length }
    });

    for (var k = 0; k < keys.length; k++) {
      var key = keys[k];
      var home = key % m;
      var probes = 0;
      var slot = home;

      while (table[slot] !== null && table[slot] !== key) {
        probes++;
        slot = (slot + 1) % m;
      }

      var collided = probes > 0;
      table[slot] = key;

      push({
        kind: collided ? 'compare' : 'assign',
        array: slotView(table),
        text: collided
          ? 'Insert ' + key + ': h(' + key + ') = ' + home + ' is occupied by ' + table[slot]
            + ' → probe on. The key lands in slot ' + slot + ' after ' + probes + ' probe(s).'
          : 'Insert ' + key + ': h(' + key + ') = ' + home + ' is free → put it there.',
        i: slot,
        vars: { 'key': key, 'home slot': home, 'slot': slot, 'probes': probes }
      });
    }

    push({
      kind: 'combine',
      array: slotView(table),
      text: 'All ' + keys.length + ' keys are inserted. The load factor is ' + (keys.length / m).toFixed(2)
        + '. Linear probing suffers from primary clustering — a long run of occupied slots makes '
        + 'later insertions probe further.',
      vars: { 'load factor': (keys.length / m).toFixed(2) }
    });

    return steps;
  }

  /* ----------------------------------------------------------------------
     String matching — naive and Rabin-Karp
     ---------------------------------------------------------------------- */

  function traceNaiveMatch(input) {
    var steps = [];

    // input packs the text as the first value and the pattern length
    // afterwards; the pattern itself is packed the same way.
    var text = String(input[0]);
    var pattern = String(input[1]);

    var n = text.length;
    var m = pattern.length;

    function push(step) {
      if (!step.string) step.string = {};
      steps.push(step);
    }

    push({
      kind: 'note',
      string: { text: text, pattern: pattern, offset: 0, matches: [], window: [0, m - 1] },
      text: 'NAIVE-STRING-MATCH: try the pattern at every one of the ' + (n - m + 1)
        + ' alignments of T against P, comparing ' + m + ' characters each time.',
      vars: { 'n': n, 'm': m, 'alignments': n - m + 1 }
    });

    var matches = [];

    for (var s = 0; s <= n - m; s++) {
      var k = 0;
      while (k < m && text[s + k] === pattern[k]) k++;

      if (k === m) {
        matches.push(s);
        push({
          kind: 'combine',
          string: { text: text, pattern: pattern, offset: s, matches: matches.slice(), window: [s, s + m - 1] },
          text: 'Alignment at s = ' + s + ': all ' + m + ' characters match → report an occurrence at '
            + 'position ' + s + '.',
          vars: { 's': s, 'comparisons': m, 'matches': matches.length }
        });
      } else {
        push({
          kind: 'compare',
          string: { text: text, pattern: pattern, offset: s, matches: matches.slice(), window: [s, s + m - 1], i: s + k },
          text: 'Alignment at s = ' + s + ': the first ' + k + ' character(s) match, then T[' + (s + k)
            + '] = "' + text[s + k] + '" differs from P[' + k + '] = "' + pattern[k] + '" → no match here.',
          vars: { 's': s, 'comparisons': k + 1 }
        });
      }
    }

    push({
      kind: 'combine',
      string: { text: text, pattern: pattern, offset: 0, matches: matches.slice() },
      text: 'Done. The pattern occurs ' + matches.length + ' time(s), at position(s) '
        + (matches.length ? matches.join(', ') : '—') + '. The worst case is Θ((n − m + 1)m).',
      vars: { 'matches': matches.length }
    });

    return steps;
  }

  function traceRabinKarp(input) {
    var steps = [];

    var text = String(input[0]);
    var pattern = String(input[1]);

    var n = text.length;
    var m = pattern.length;

    var BASE = 256;
    var Q = 101; // a prime modulus

    function hashOf(str) {
      var h = 0;
      for (var i = 0; i < str.length; i++) h = (h * BASE + str.charCodeAt(i)) % Q;
      return h;
    }

    function push(step) {
      if (!step.string) step.string = {};
      steps.push(step);
    }

    var hp = hashOf(pattern);
    var ht = hashOf(text.substring(0, m));

    push({
      kind: 'note',
      string: { text: text, pattern: pattern, offset: 0, matches: [], window: [0, m - 1] },
      text: 'RABIN-KARP: compare fingerprints rather than characters. The pattern hashes to h(P) = '
        + hp + ' and the first window of the text to h(T[0..' + (m - 1) + ']) = ' + ht + '.',
      vars: { 'h(P)': hp, 'h(T)': ht, 'base': BASE, 'mod': Q }
    });

    var matches = [];
    var highest = Math.pow(BASE, m - 1);

    for (var s = 0; s <= n - m; s++) {
      if (ht === hp) {
        // The fingerprints agree — verify character by character.
        var k = 0;
        while (k < m && text[s + k] === pattern[k]) k++;

        if (k === m) {
          matches.push(s);
          push({
            kind: 'combine',
            string: { text: text, pattern: pattern, offset: s, matches: matches.slice(), window: [s, s + m - 1] },
            text: 'At s = ' + s + ' the fingerprints match (' + ht + ' = ' + hp + '), so verify the '
              + 'characters — all ' + m + ' match → report an occurrence at position ' + s + '.',
            vars: { 's': s, 'h(T)': ht, 'h(P)': hp, 'matches': matches.length }
          });
        } else {
          push({
            kind: 'compare',
            string: { text: text, pattern: pattern, offset: s, matches: matches.slice(), window: [s, s + m - 1], i: s + k },
            text: 'At s = ' + s + ' the fingerprints match (' + ht + ' = ' + hp + ') — but this is a '
              + 'false alarm: T[' + (s + k) + '] = "' + text[s + k] + '" differs from P[' + k
              + '] = "' + pattern[k] + '". Verify first, report second.',
            vars: { 's': s, 'h(T)': ht, 'h(P)': hp }
          });
        }
      } else {
        push({
          kind: 'compare',
          string: { text: text, pattern: pattern, offset: s, matches: matches.slice(), window: [s, s + m - 1] },
          text: 'At s = ' + s + ' the fingerprints differ (' + ht + ' ≠ ' + hp + ') → no match is '
            + 'possible here, and no character comparison is needed.',
          vars: { 's': s, 'h(T)': ht, 'h(P)': hp }
        });
      }

      // Roll the fingerprint forward one position.
      if (s < n - m) {
        ht = ((ht - text.charCodeAt(s) * highest) * BASE + text.charCodeAt(s + m)) % Q;
        if (ht < 0) ht += Q;
      }
    }

    push({
      kind: 'combine',
      string: { text: text, pattern: pattern, offset: 0, matches: matches.slice() },
      text: 'Done. The pattern occurs ' + matches.length + ' time(s), at position(s) '
        + (matches.length ? matches.join(', ') : '—') + '. Each position cost O(1) to roll, so the '
        + 'expected running time is Θ(n + m).',
      vars: { 'matches': matches.length }
    });

    return steps;
  }

  /* ----------------------------------------------------------------------
     The registry
     ---------------------------------------------------------------------- */

  var SIMS = {
    'merge-sort': {
      title: 'Merge sort',
      caption: 'Divide the array, sort both halves recursively, then merge them back with the '
        + 'i / j / k pointers.',
      arrays: [
        { label: '8 elements', values: [38, 27, 43, 3, 9, 82, 10] },
        { label: '6 elements', values: [5, 4, 3, 2, 1, 9] },
        { label: '5 elements', values: [7, 2, 9, 1, 5] },
        { label: '8 elements, near-sorted', values: [12, 11, 13, 5, 6, 7, 1, 4] }
      ],
      trace: traceMergeSort
    },
    'quick-sort': {
      title: 'Quicksort',
      caption: 'Partition around a pivot (Lomuto), then recurse into the left and right subtrees. '
        + 'Watch i and j as they walk the array.',
      arrays: [
        { label: '8 elements', values: [38, 27, 43, 3, 9, 82, 10] },
        { label: '7 elements', values: [5, 4, 3, 2, 1, 9, 7] },
        { label: '6 elements', values: [10, 80, 30, 90, 40, 20] },
        { label: '5 elements', values: [7, 2, 9, 1, 5] }
      ],
      trace: traceQuickSort
    },
    'max-min': {
      title: 'Max-min problem',
      caption: 'Compare the elements in pairs; recurse on the winners (left subtree) and on the '
        + 'losers (right subtree).',
      arrays: [
        { label: '8 elements', values: [38, 27, 43, 3, 9, 82, 10, 5] },
        { label: '7 elements', values: [5, 4, 3, 2, 1, 9, 7] },
        { label: '6 elements', values: [12, 11, 13, 5, 6, 7] },
        { label: '4 elements', values: [3, 9, 2, 7] }
      ],
      trace: traceMaxMin
    },
    'max-subarray': {
      title: 'Maximum sum subarray',
      caption: 'Split at the midpoint and combine the best left, best right and best crossing '
        + 'subarrays.',
      arrays: [
        { label: '8 elements', values: [-2, -3, 4, -1, -4, 3, 2, 5] },
        { label: '6 elements', values: [3, -2, 5, -1, 4, 2] },
        { label: '7 elements', values: [5, -3, 2, -8, 7, 4, -1] },
        { label: '4 elements', values: [1, -2, 3, -4] }
      ],
      trace: traceMaxSubarray
    },
    'master-theorem': {
      title: 'Recursion tree (master theorem)',
      caption: 'The work done at each level of the recursion tree, compared against '
        + 'n^(log_b a). The array packs a, b and n.',
      arrays: [
        { label: 'merge sort  a=2 b=2 n=8', values: [2, 2, 8] },
        { label: 'binary search a=2 b=2 n=16', values: [2, 2, 16] },
        { label: 'a=1 b=2 n=8', values: [1, 2, 8] },
        { label: 'a=3 b=2 n=9', values: [3, 2, 9] }
      ],
      trace: function (input) {
        return traceMasterTheorem(input[0], input[1], function (size) { return size; }, input[2]);
      }
    },

    /* ---------------- greedy strategy ---------------- */

    'activity-selection': {
      title: 'Activity selection',
      caption: 'Sort the activities by finishing time and always take the compatible one that '
        + 'finishes earliest. Each number packs a start and a finish time.',
      arrays: [
        // start * 1000 + finish
        { label: '4 activities', values: [1003, 2005, 3009, 4007] },
        { label: '5 activities', values: [1002, 2004, 3005, 4008, 5009] },
        { label: '6 activities', values: [1001, 2003, 3004, 4006, 5007, 6009] }
      ],
      trace: traceActivitySelection
    },

    'huffman': {
      title: 'Huffman coding',
      caption: 'Merge the two least frequent symbols again and again until one symbol is left, then '
        + 'read the codes off the tree.',
      treeTitle: 'Huffman tree',
      arrays: [
        { label: '4 symbols', values: [5, 2, 9, 6] },
        { label: '5 symbols', values: [3, 7, 4, 8, 6] },
        { label: '6 symbols', values: [12, 4, 7, 3, 9, 5] }
      ],
      trace: traceHuffman
    },

    /* ---------------- knapsack & coin change ---------------- */

    'fractional-knapsack': {
      title: 'Fractional knapsack (greedy)',
      caption: 'Sort the items by decreasing value density v/w, take each one that fits whole, then a '
        + 'fraction of the first one that does not.',
      arrays: [
        // weight * 10000 + value
        { label: '3 items, W = 50', values: [100060, 201000, 301200] },
        { label: '4 items, W = 50', values: [100040, 201000, 301200, 401060] },
        { label: '5 items, W = 60', values: [100055, 201000, 301200, 401030, 501090] }
      ],
      trace: traceFractionalKnapsack
    },

    'zero-one-knapsack': {
      title: '0/1 knapsack (dynamic programming)',
      caption: 'Fill the table bottom-up: each cell takes the better of skipping the item or taking '
        + 'it. The last value is the capacity.',
      arrays: [
        { label: '3 items, W = 50', values: [100060, 201000, 301200, 50] },
        { label: '4 items, W = 30', values: [100040, 201000, 301200, 401060, 30] },
        { label: '5 items, W = 40', values: [100055, 201000, 301200, 401030, 501090, 40] }
      ],
      trace: traceZeroOneKnapsack
    },

    'coin-change': {
      title: 'Coin change (dynamic programming)',
      caption: 'dp[i] is the fewest coins that make the amount i. The last value is the amount; the '
        + 'rest are the denominations.',
      arrays: [
        { label: '{1,3,4}, n = 6', values: [1, 3, 4, 6] },
        { label: '{1,5,10,25}, n = 63', values: [1, 5, 10, 25, 63] },
        { label: '{1,2,5}, n = 11', values: [1, 2, 5, 11] }
      ],
      trace: traceCoinChange
    },

    /* ---------------- dynamic programming ---------------- */

    'fibonacci-memo': {
      title: 'Memoised Fibonacci',
      caption: 'Fibonacci recomputed from scratch takes exponential time. Storing each result turns '
        + 'it into linear time.',
      arrays: [
        { label: 'F(8)', values: [8] },
        { label: 'F(12)', values: [12] },
        { label: 'F(16)', values: [16] }
      ],
      trace: traceFibonacci
    },

    /* ---------------- disjoint sets ---------------- */

    'disjoint-set': {
      title: 'Union by rank and path compression',
      caption: 'MAKE-SET, UNION and FIND-SET over a small universe. The row shows the parent pointer '
        + 'of every element.',
      arrays: [
        // n, then the operations packed as first * 1000 + second
        { label: '4 elements', values: [4, 2001, 3002, 1002] },
        { label: '6 elements', values: [6, 2001, 4002, 3004, 5003, 1002] },
        { label: '8 elements', values: [8, 2001, 4002, 6003, 8004, 3005, 7006, 1004] }
      ],
      trace: traceDisjointSet
    },

    /* ---------------- minimum spanning trees ---------------- */

    'kruskal': {
      title: "Kruskal's algorithm",
      caption: 'Sort the edges by weight and add each one that does not close a cycle. The first value '
        + 'is the vertex to start from.',
      arrays: [
        { label: 'from A', values: ['A'] },
        { label: 'from B', values: ['B'] },
        { label: 'from F', values: ['F'] }
      ],
      trace: traceKruskal
    },

    'prim': {
      title: "Prim's algorithm",
      caption: 'Grow one tree from a single vertex, always adding the cheapest edge that leaves the '
        + 'current tree.',
      arrays: [
        { label: 'from A', values: ['A'] },
        { label: 'from C', values: ['C'] },
        { label: 'from F', values: ['F'] }
      ],
      trace: tracePrim
    },

    /* ---------------- single-source shortest paths ---------------- */

    'bellman-ford': {
      title: 'Bellman-Ford',
      caption: 'Relax every edge once per round, for V − 1 rounds. It also detects negative-weight '
        + 'cycles, which Dijkstra cannot.',
      arrays: [
        { label: 'from A', values: ['A'] },
        { label: 'from B', values: ['B'] },
        { label: 'from D', values: ['D'] }
      ],
      trace: traceBellmanFord
    },

    'dijkstra': {
      title: "Dijkstra's algorithm",
      caption: 'Settle the nearest unsettled vertex, then relax the edges leaving it. This needs '
        + 'non-negative edge weights.',
      arrays: [
        { label: 'from A', values: ['A'] },
        { label: 'from B', values: ['B'] },
        { label: 'from F', values: ['F'] }
      ],
      trace: traceDijkstra
    },

    /* ---------------- hash tables ---------------- */

    'hash-chaining': {
      title: 'Hash table with chaining',
      caption: 'h(k) = k mod m. Keys that hash to the same slot are kept in a chain hanging off it.',
      arrays: [
        { label: 'm = 8, 6 keys', values: [8, 3, 11, 4, 19, 2, 10] },
        { label: 'm = 5, 6 keys', values: [5, 3, 11, 4, 19, 2] },
        { label: 'm = 10, 8 keys', values: [10, 5, 15, 22, 3, 17, 8, 12] }
      ],
      trace: traceHashChaining
    },

    'open-addressing': {
      title: 'Open addressing with linear probing',
      caption: 'No chains — a collision is resolved by walking forward to the next free slot.',
      arrays: [
        { label: 'm = 8, 6 keys', values: [8, 3, 11, 4, 19, 2, 10] },
        { label: 'm = 5, 6 keys', values: [5, 3, 11, 4, 19, 2] },
        { label: 'm = 10, 8 keys', values: [10, 5, 15, 22, 3, 17, 8, 12] }
      ],
      trace: traceOpenAddressing
    },

    /* ---------------- string matching ---------------- */

    'naive-match': {
      title: 'Naive string matching',
      caption: 'Try the pattern at every alignment and compare character by character.',
      arrays: [
        { label: 'abababa / abab', values: ['abababa', 'abab'] },
        { label: 'aaaaa / aaa', values: ['aaaaa', 'aaa'] },
        { label: 'aabaaabaaaba / aabaa', values: ['aabaaabaaaba', 'aabaa'] }
      ],
      trace: traceNaiveMatch
    },

    'rabin-karp': {
      title: 'Rabin-Karp',
      caption: 'Compare a rolling fingerprint instead of the characters, and verify only when the '
        + 'fingerprints agree.',
      arrays: [
        { label: 'abababa / abab', values: ['abababa', 'abab'] },
        { label: 'aaaaa / aaa', values: ['aaaaa', 'aaa'] },
        { label: 'aabaaabaaaba / aabaa', values: ['aabaaabaaaba', 'aabaa'] }
      ],
      trace: traceRabinKarp
    }
  };

  /* ======================================================================
     Extra visual shapes
     ======================================================================
     The first five simulations all work on a flat array, so the array row
     above covers them. The remaining topics need other shapes: a graph for
     the graph algorithms, a table for the dynamic-programming ones and a
     character row for string matching.

     A step may carry one of these instead of `array`:

       graph  { nodes, edges, tree, frontier, path }  a weighted graph
       table  { headers, rows, active }               a DP table
       string { text, pattern, matches, i, j }        a text/pattern row
     ====================================================================== */

  /* ---------------- graph rendering ---------------- */

  // The graph is laid out by hand: every simulation ships the position of
  // each node, so the picture is the same on every run and needs no
  // layout code.
  function renderGraph(step, host) {
    host.innerHTML = '';
    var g = step.graph;
    if (!g || !g.nodes) return;

    var NS = 'http://www.w3.org/2000/svg';
    var svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('class', 'dc-graph-svg');
    svg.setAttribute('viewBox', '0 0 ' + g.width + ' ' + g.height);
    svg.setAttribute('preserveAspectRatio', 'xMidYMid meet');
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', 'Weighted graph');

    var pos = {};
    g.nodes.forEach(function (n) { pos[n.id] = n; });

    // Edges first, so the node circles sit on top of them.
    (g.edges || []).forEach(function (e) {
      var a = pos[e.from], b = pos[e.to];
      if (!a || !b) return;
      var line = document.createElementNS(NS, 'line');
      line.setAttribute('x1', a.x);
      line.setAttribute('y1', a.y);
      line.setAttribute('x2', b.x);
      line.setAttribute('y2', b.y);
      line.setAttribute('class', 'dc-edge');

      var inTree = step.graphTree && step.graphTree[e.from + '-' + e.to];
      if (inTree) line.classList.add('in-tree');
      if (step.frontier && step.frontier[e.from + '-' + e.to]) line.classList.add('is-frontier');
      if (step.dim && step.dim[e.from + '-' + e.to]) line.classList.add('is-dim');

      svg.appendChild(line);

      // The weight sits at the midpoint of the edge.
      var label = document.createElementNS(NS, 'text');
      label.setAttribute('x', (a.x + b.x) / 2);
      label.setAttribute('y', (a.y + b.y) / 2 - 5);
      label.setAttribute('class', 'dc-edge-weight');
      label.textContent = e.w;
      svg.appendChild(label);
    });

    // Nodes.
    g.nodes.forEach(function (n) {
      var group = document.createElementNS(NS, 'g');
      group.setAttribute('class', 'dc-gnode');

      if (step.graphTreeNodes && step.graphTreeNodes[n.id]) group.classList.add('in-tree');
      if (step.frontierNodes && step.frontierNodes[n.id]) group.classList.add('is-frontier');
      if (step.activeNode === n.id) group.classList.add('is-active');
      if (step.settledNodes && step.settledNodes[n.id]) group.classList.add('is-settled');
      if (step.dimNodes && step.dimNodes[n.id]) group.classList.add('is-dim');

      var circle = document.createElementNS(NS, 'circle');
      circle.setAttribute('cx', n.x);
      circle.setAttribute('cy', n.y);
      circle.setAttribute('r', 17);
      circle.setAttribute('class', 'dc-gnode-circle');
      group.appendChild(circle);

      var text = document.createElementNS(NS, 'text');
      text.setAttribute('x', n.x);
      text.setAttribute('y', n.y + 5);
      text.setAttribute('class', 'dc-gnode-label');
      text.textContent = n.id;
      group.appendChild(text);

      // The running distance / key under the node.
      if (step.labels && step.labels[n.id] !== undefined) {
        var val = document.createElementNS(NS, 'text');
        val.setAttribute('x', n.x);
        val.setAttribute('y', n.y + 34);
        val.setAttribute('class', 'dc-gnode-value');
        val.textContent = step.labels[n.id];
        group.appendChild(val);
      }

      svg.appendChild(group);
    });

    host.appendChild(svg);
  }

  /* ---------------- table rendering ---------------- */

  function renderTable(step, host) {
    host.innerHTML = '';
    var t = step.table;
    if (!t || !t.rows) return;

    var wrap = el('div', 'dc-table-wrap');
    var table = el('table', 'dc-table');

    if (t.headers && t.headers.length) {
      var thead = el('thead');
      var hrow = el('tr');
      t.headers.forEach(function (h) {
        var th = el('th', null, String(h));
        hrow.appendChild(th);
      });
      thead.appendChild(hrow);
      table.appendChild(thead);
    }

    var tbody = el('tbody');
    t.rows.forEach(function (row, r) {
      var tr = el('tr');
      if (t.activeRow !== undefined && t.activeRow === r) tr.classList.add('is-active');
      if (t.activeCol !== undefined && t.activeCol === row.col) tr.classList.add('has-active-col');

      row.cells.forEach(function (c, ci) {
        var td = el('td', null, String(c));
        if (t.activeRow === r && t.activeCol === ci) td.classList.add('is-active');
        if (t.highlight && t.highlight.indexOf(r + ':' + ci) !== -1) td.classList.add('is-highlight');
        tr.appendChild(td);
      });

      tbody.appendChild(tr);
    });

    table.appendChild(tbody);
    wrap.appendChild(table);
    host.appendChild(wrap);
  }

  /* ---------------- forest rendering ---------------- */

  // The disjoint-set forest is drawn as one row per tree, with the
  // representative at the top of its column.
  function renderForest(step, host) {
    host.innerHTML = '';
    var f = step.forest;
    if (!f || !f.trees) return;

    var wrap = el('div', 'dc-forest');

    f.trees.forEach(function (tree) {
      var row = el('div', 'dc-forest-row');

      var members = tree.members.map(function (id) {
        var cell = el('div', 'dc-forest-cell');
        cell.classList.add(tree.root === id ? 'is-root' : 'is-child');
        if (step.highlight && step.highlight.indexOf(id) !== -1) cell.classList.add('is-active');
        if (tree.root === id) cell.classList.add('is-root');

        var box = el('div', 'dc-forest-box', id);
        cell.appendChild(box);

        var rank = el('div', 'dc-forest-rank', 'r' + (tree.rank !== undefined ? tree.rank : 0));
        cell.appendChild(rank);

        return cell;
      });

      var list = el('div', 'dc-forest-members');
      members.forEach(function (m) { list.appendChild(m); });
      row.appendChild(list);

      var rootTag = el('div', 'dc-forest-root-tag', 'rep ' + tree.root);
      row.appendChild(rootTag);

      wrap.appendChild(row);
    });

    host.appendChild(wrap);
  }

  /* ---------------- string rendering ---------------- */

  function renderString(step, host) {
    host.innerHTML = '';

    var s = step.string;
    if (!s) return;

    // The text row.
    var textRow = el('div', 'dc-string-row');
    textRow.appendChild(el('span', 'dc-string-label', 'T'));

    var textHost = el('div', 'dc-string-chars');
    (s.text || '').split('').forEach(function (ch, i) {
      var cell = el('span', 'dc-char', ch);
      if (s.matches && s.matches.indexOf(i) !== -1) cell.classList.add('is-match');
      if (s.window && i >= s.window[0] && i <= s.window[1]) cell.classList.add('in-window');
      if (s.i === i) cell.classList.add('ptr-i');
      if (s.j === i) cell.classList.add('ptr-j');
      textHost.appendChild(cell);
    });
    textRow.appendChild(textHost);
    host.appendChild(textRow);

    // The pattern row, sitting under the alignment it is compared at.
    var patRow = el('div', 'dc-string-row');
    patRow.appendChild(el('span', 'dc-string-label', 'P'));

    var patHost = el('div', 'dc-string-chars');
    var offset = s.offset || 0;
    for (var i = 0; i < offset; i++) patHost.appendChild(el('span', 'dc-char dc-char-blank', ''));
    (s.pattern || '').split('').forEach(function (ch, i) {
      var cell = el('span', 'dc-char', ch);
      if (s.i !== undefined && s.i === offset + i) cell.classList.add('ptr-i');
      if (s.j !== undefined && s.j === offset + i) cell.classList.add('ptr-j');
      if (s.matches && s.matches.length && s.matches.indexOf(s.offset) !== -1) {
        cell.classList.add('is-match');
      }
      patHost.appendChild(cell);
    });
    patRow.appendChild(patHost);
    host.appendChild(patRow);
  }

  /* ======================================================================
     The UI
     ====================================================================== */

  const ICONS = {
    play: '<path d="M6 4l14 8-14 8z"></path>',
    pause: '<path d="M8 5v14M16 5v14"></path>',
    prev: '<path d="M15 18l-6-6 6-6"></path>',
    next: '<path d="M9 18l6-6-6-6"></path>',
    reset: '<path d="M3 12a9 9 0 1 0 3-6.7"></path><path d="M3 4v5h5"></path>',
    shuffle: '<path d="M16 3h5v5"></path><path d="M21 3l-7 7"></path><path d="M8 21H3v-5"></path><path d="M3 21l7-7"></path><path d="M21 16v5h-5"></path><path d="M14 14l7 7"></path>'
  };

  function icon(name) {
    return '<svg class="dc-icon" viewBox="0 0 24 24" aria-hidden="true">' + ICONS[name] + '</svg>';
  }

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  /* ---------------- tree rendering ---------------- */

  // The tree is drawn level by level: every node of level i sits directly
  // above the nodes it spawned, and a connector is drawn between a parent
  // and its children.
  function renderTree(node, container) {
    container.innerHTML = '';
    if (!node) return;

    // Collect the nodes level by level. The loop keeps going as long as the
    // last level still has children — a level that holds a single node is
    // still a level worth expanding.
    var levels = [[node]];
    var depth = 0;
    while (depth < 12) {
      var next = [];
      levels[levels.length - 1].forEach(function (item) {
        (item.children || []).forEach(function (kid) {
          // The first child of a call is the left subtree and the second is
          // the right one — the split the algorithm performs.
          kid.side = (item.children.length === 2)
            ? (item.children[0] === kid ? 'left' : 'right')
            : '';
          next.push(kid);
        });
      });
      if (!next.length) break;
      levels.push(next);
      depth++;
    }

    levels.forEach(function (row, index) {
      const level = el('div', 'dc-tree-level');
      level.setAttribute('data-level', String(index));

      const line = el('div', 'dc-tree-row');
      row.forEach(function (item) {
        line.appendChild(treeNode(item));
      });
      level.appendChild(line);
      container.appendChild(level);
    });
  }

  function treeNode(node) {
    const box = el('div', 'dc-tree-node');
    box.classList.add('kind-' + (node.kind || 'call'));

    if (node.active) box.classList.add('active');

    const label = el('span', 'dc-tree-label');
    label.textContent = node.label;
    box.appendChild(label);

    if (node.side === 'left' || node.side === 'right') {
      const side = el('span', 'dc-tree-side');
      side.textContent = node.side === 'left' ? '← left subtree' : 'right subtree →';
      box.appendChild(side);
    }

    if (node.meta) {
      const meta = el('span', 'dc-tree-meta');
      meta.textContent = node.meta;
      box.appendChild(meta);
    } else if (node.range && node.range[1] >= node.range[0] && node.range[0] >= 0) {
      const meta = el('span', 'dc-tree-meta');
      meta.textContent = node.kind === 'winners'
        ? 'winners'
        : (node.kind === 'losers' ? 'losers' : 'A[' + node.range[0] + '..' + node.range[1] + ']');
      box.appendChild(meta);
    }

    if (node.children && node.children.length) {
      const count = el('span', 'dc-tree-count');
      count.textContent = node.children.length + ' branch' + (node.children.length === 1 ? '' : 'es');
      box.appendChild(count);
    }

    return box;
  }

  /* ---------------- array rendering ---------------- */

  function renderArray(step, host) {
    host.innerHTML = '';

    const values = step.array || [];

    values.forEach(function (value, index) {
      const cell = el('div', 'dc-cell');

      const inRange = step.lo >= 0 && step.hi >= 0 && index >= step.lo && index <= step.hi;
      if (inRange) cell.classList.add('in-range');

      if (step.i === index) cell.classList.add('ptr-i');
      if (step.j === index) cell.classList.add('ptr-j');
      if (step.pivot !== null && step.pivot !== undefined && step.pivot === value && inRange) {
        cell.classList.add('is-pivot');
      }

      const box = el('div', 'dc-cell-box');
      box.textContent = String(value);
      cell.appendChild(box);

      const marks = el('div', 'dc-cell-marks');
      if (step.i === index) marks.appendChild(el('span', 'dc-mark mark-i', 'i'));
      if (step.j === index) marks.appendChild(el('span', 'dc-mark mark-j', 'j'));
      if (step.pivot !== null && step.pivot !== undefined && step.pivot === value && inRange) {
        marks.appendChild(el('span', 'dc-mark mark-p', 'pivot'));
      }
      cell.appendChild(marks);

      const idx = el('div', 'dc-cell-index', String(index));
      cell.appendChild(idx);

      host.appendChild(cell);
    });
  }

  /* ---------------- the simulation widget ---------------- */

  function buildSim(root, spec) {
    root.classList.add('dc-sim');

    const head = el('div', 'dc-head');
    const headText = el('div', 'dc-head-text');
    const title = el('h4', 'dc-title');
    title.textContent = 'Simulation — ' + spec.title;
    headText.appendChild(title);

    const caption = el('p', 'dc-caption');
    caption.textContent = spec.caption;
    headText.appendChild(caption);

    head.appendChild(headText);
    root.appendChild(head);

    // --- array picker -------------------------------------------------
    const picker = el('div', 'dc-picker');
    if (spec.arrays.length > 1) {
      const pickerLabel = el('span', 'dc-picker-label', 'Example array');
      picker.appendChild(pickerLabel);

      spec.arrays.forEach(function (entry, index) {
        const btn = el('button', 'dc-chip');
        btn.type = 'button';
        btn.textContent = entry.label;
        btn.addEventListener('click', function () {
          Array.prototype.forEach.call(picker.querySelectorAll('.dc-chip'), function (chip) {
            chip.classList.remove('active');
          });
          btn.classList.add('active');
          load(entry.values);
        });
        if (index === 0) btn.classList.add('active');
        picker.appendChild(btn);
      });
    }
    root.appendChild(picker);

    // --- array row ----------------------------------------------------
    const arrayHost = el('div', 'dc-array');
    root.appendChild(arrayHost);

    // --- the extra shapes ----------------------------------------------
    // A simulation that works on a graph, a table or a string hides the
    // array row and shows one of these instead.
    const graphHost = el('div', 'dc-graph');
    root.appendChild(graphHost);

    const tableHost = el('div', 'dc-table-host');
    root.appendChild(tableHost);

    const stringHost = el('div', 'dc-string');
    root.appendChild(stringHost);

    const forestHost = el('div', 'dc-forest-host');
    root.appendChild(forestHost);

    // --- tree ---------------------------------------------------------
    const treeWrap = el('div', 'dc-tree-wrap');
    const treeTitle = el('div', 'dc-sub-title', spec.treeTitle || 'Division tree');
    treeWrap.appendChild(treeTitle);
    const treeHost = el('div', 'dc-tree');
    treeWrap.appendChild(treeHost);
    root.appendChild(treeWrap);

    // --- state strip --------------------------------------------------
    const varsHost = el('div', 'dc-vars');
    root.appendChild(varsHost);

    // --- log ----------------------------------------------------------
    const log = el('div', 'dc-log');
    root.appendChild(log);

    // --- controls -----------------------------------------------------
    const controls = el('div', 'dc-controls');

    const btnPrev = el('button', 'dc-btn');
    btnPrev.type = 'button';
    btnPrev.innerHTML = icon('prev');
    btnPrev.title = 'Previous step';
    btnPrev.setAttribute('aria-label', 'Previous step');

    const btnPlay = el('button', 'dc-btn dc-btn-primary');
    btnPlay.type = 'button';
    btnPlay.innerHTML = icon('play');
    btnPlay.title = 'Play / pause';
    btnPlay.setAttribute('aria-label', 'Play');

    const btnNext = el('button', 'dc-btn');
    btnNext.type = 'button';
    btnNext.innerHTML = icon('next');
    btnNext.title = 'Next step';
    btnNext.setAttribute('aria-label', 'Next step');

    const btnReset = el('button', 'dc-btn');
    btnReset.type = 'button';
    btnReset.innerHTML = icon('reset');
    btnReset.title = 'Back to the first step';
    btnReset.setAttribute('aria-label', 'Reset');

    const btnShuffle = el('button', 'dc-btn');
    btnShuffle.type = 'button';
    btnShuffle.innerHTML = icon('shuffle');
    btnShuffle.title = 'Try another array';
    btnShuffle.setAttribute('aria-label', 'Shuffle');

    const counter = el('div', 'dc-counter');
    const counterText = el('span', 'dc-counter-text');
    counter.appendChild(counterText);

    const progress = el('div', 'dc-progress');
    const progressFill = el('div', 'dc-progress-fill');
    progress.appendChild(progressFill);

    controls.appendChild(btnPrev);
    controls.appendChild(btnPlay);
    controls.appendChild(btnNext);
    controls.appendChild(btnReset);
    controls.appendChild(btnShuffle);
    controls.appendChild(counter);
    controls.appendChild(progress);
    root.appendChild(controls);

    // --- state ---------------------------------------------------------
    let steps = [];
    let index = 0;
    let timer = null;
    let values = spec.arrays.length ? spec.arrays[0].values.slice() : [];

    function stop() {
      if (timer) {
        window.clearInterval(timer);
        timer = null;
      }
      btnPlay.innerHTML = icon('play');
      btnPlay.classList.remove('playing');
      btnPlay.setAttribute('aria-label', 'Play');
    }

    function play() {
      if (timer) { stop(); return; }
      if (index >= steps.length - 1) index = 0;
      btnPlay.innerHTML = icon('pause');
      btnPlay.classList.add('playing');
      btnPlay.setAttribute('aria-label', 'Pause');
      timer = window.setInterval(function () {
        if (index >= steps.length - 1) { stop(); return; }
        index++;
        render();
      }, 900);
    }

    function render() {
      if (!steps.length) return;
      var step = steps[index];

      // The array row is the default; a step that carries another shape
      // replaces it.
      var shape = step.graph ? 'graph'
        : (step.table ? 'table'
        : (step.string ? 'string'
        : (step.forest ? 'forest' : 'array')));

      arrayHost.hidden = shape !== 'array';
      graphHost.hidden = shape !== 'graph';
      tableHost.hidden = shape !== 'table';
      stringHost.hidden = shape !== 'string';
      forestHost.hidden = shape !== 'forest';

      if (shape === 'graph') renderGraph(step, graphHost);
      else if (shape === 'table') renderTable(step, tableHost);
      else if (shape === 'string') renderString(step, stringHost);
      else if (shape === 'forest') renderForest(step, forestHost);
      else renderArray(step, arrayHost);

      // The division tree only makes sense for the recursive algorithms.
      treeWrap.hidden = !step.tree;
      renderTree(step.tree, treeHost);

      varsHost.innerHTML = '';
      if (step.vars) {
        Object.keys(step.vars).forEach(function (key) {
          const chip = el('div', 'dc-var');
          const name = el('span', 'dc-var-name', key);
          const value = el('span', 'dc-var-value', String(step.vars[key]));
          chip.appendChild(name);
          chip.appendChild(value);
          varsHost.appendChild(chip);
        });
      }

      log.innerHTML = '';
      const line = el('div', 'dc-log-line');
      line.classList.add('kind-' + (step.kind || 'note'));
      const badge = el('span', 'dc-log-badge', kindLabel(step.kind));
      line.appendChild(badge);
      const text = el('span', 'dc-log-text');
      text.textContent = step.text;
      line.appendChild(text);
      log.appendChild(line);

      counterText.textContent = 'Step ' + (index + 1) + ' / ' + steps.length;
      progressFill.style.width = steps.length > 1
        ? Math.round((index / (steps.length - 1)) * 100) + '%'
        : '0%';

      btnPrev.disabled = index <= 0;
      btnNext.disabled = index >= steps.length - 1;
    }

    function load(nextValues) {
      stop();
      values = nextValues.slice();
      steps = spec.trace(values);
      index = 0;
      render();
    }

    function shuffle() {
      const shuffled = values.slice();
      for (var i = shuffled.length - 1; i > 0; i--) {
        var j = Math.floor(Math.random() * (i + 1));
        var tmp = shuffled[i];
        shuffled[i] = shuffled[j];
        shuffled[j] = tmp;
      }
      load(shuffled);
    }

    btnPrev.addEventListener('click', function () {
      stop();
      if (index > 0) { index--; render(); }
    });
    btnNext.addEventListener('click', function () {
      stop();
      if (index < steps.length - 1) { index++; render(); }
    });
    btnPlay.addEventListener('click', play);
    btnReset.addEventListener('click', function () {
      stop();
      index = 0;
      render();
    });
    btnShuffle.addEventListener('click', shuffle);

    // Keyboard: left/right arrows step through, space plays.
    root.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowRight') { e.preventDefault(); btnNext.click(); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); btnPrev.click(); }
      else if (e.key === ' ') { e.preventDefault(); btnPlay.click(); }
    });

    load(values);
  }

  function kindLabel(kind) {
    switch (kind) {
      case 'split': return 'split';
      case 'merge': return 'merge';
      case 'partition': return 'pivot';
      case 'compare': return 'compare';
      case 'swap': return 'swap';
      case 'assign': return 'update';
      case 'base': return 'base case';
      case 'combine': return 'combine';
      default: return 'note';
    }
  }

  /* ======================================================================
     Boot
     ====================================================================== */

  function boot() {
    const blocks = document.querySelectorAll('.dc-sim');
    Array.prototype.forEach.call(blocks, function (block) {
      const key = block.getAttribute('data-sim');
      const spec = SIMS[key];
      if (!spec) return;

      // The markup only carries the anchor; everything else is built here so
      // the HTML stays readable.
      block.innerHTML = '';
      buildSim(block, spec);
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
