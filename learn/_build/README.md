# Course source (Starfighter Academy)

The HTML pages in `learn/` are generated from these files. You only need this if you change the game's code
and want the course's code snippets and line numbers to follow your changes.

    cd learn/_build
    python build.py          # rebuilds every page into learn/ and reports broken references

- `pages/*.html`: the lesson text (HTML fragments with `{{code:...}}` / `{{ref:...}}` placeholders)
- `parts/*`: per-lesson quiz questions, exercises and glossary terms
- `assets/`: shared CSS and JavaScript inlined into every page
- `AUTHORING.md`: the placeholder syntax and page conventions

Code snippets are looked up by function name or by a line of text, so most edits to the game keep working.
If the build reports "text not found" or "symbol not found", update that placeholder in the page.
