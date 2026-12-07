# KiCanvas — local patches

Vendored bundle: `kicanvas.js` from <https://kicanvas.org/kicanvas/kicanvas.js>
(unmodified upstream build). Re-apply these patches if the bundle is updated.

## 1 · Leading-dot numbers (`.254`)

KiCad 9/10 writes numbers without the leading zero — `(stroke (width .254) ...)`.
Upstream's tokenizer only starts a number on `0-9`, `+`, `-`, so the whole file
fails with `Unexpected character at index N: .` and the viewer stays blank.

Change in the tokenizer (`function* $n(s)`, state `r === 0`):

```diff
-} else if (l === "-" || l === "+" || is_digit(l)) { r = 2; i = o; continue }
+} else if (l === "-" || l === "+" || l === "." || is_digit(l)) { r = 2; i = o; continue }
```

Minified text to search for:

```
else if(l==="-"||l=="+"||_3(l)){r=2,i=o;continue}
```
