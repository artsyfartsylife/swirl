# Swirl

A calm color pouring puzzle for iPhone (installable web app).

Tap a tube, then tap where to pour. Color only goes onto the same color or into an empty tube. Fill every tube with one color. Undo is free and unlimited (hold it to keep going back), Restart can be undone too, and Hint shows a good next pour.

- 500 levels (then it loops), every one checked solvable by `node test/levels.test.mjs`
- Levels made by `node tools/gen-levels.mjs`, icons by `python3 tools/make-icons.py`
- Piano notes: Salamander Grand Piano by Alexander Holm, CC BY 3.0

Releases: bump `VERSION` in `sw.js` and `?v=` in `index.html`, push `main` and `main:gh-pages`.
<!-- live on Pages -->
