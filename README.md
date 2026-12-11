# Next Read

A small, static website in English and Norwegian that suggests five books based on what you're in the mood for. It mixes novels and nonfiction, and you can limit it to books that Warren Buffett, Charlie Munger, Nicolai Tangen, Bill Gates, Jeff Bezos, Oprah Winfrey or Arne Ulland have recommended. Every recommendation links to where the person made it.

There's no server, no database and no login. Everything runs in the browser.

## Files

| File | What it is |
| --- | --- |
| `index.html`, `style.css`, `app.js` | The page |
| `i18n.js` | All interface text in English and Norwegian. Book summaries stay in English |
| `model.js` | The matching model: sliders, filters, ranking and picking five |
| `books.js` | The catalog. Generated, don't edit by hand |
| `covers.js` | Cover image addresses from Open Library |
| `build/` | Source data (`data.py` for books and recommendations, `tags.py` for hashtags) and the script that writes `books.js` |
| `test/run.js` | Checks for the catalog and the model |

## Change the interface text

Edit `i18n.js`. Every key needs both an English and a Norwegian version, and `node test/run.js` checks that.

The page opens in Norwegian for visitors whose browser is set to Norwegian, and in English for everyone else. The switch at the top changes language, and a copied link keeps the language it was copied in.

## Add or change a book

1. Edit `build/data.py`. New books go in `NEW`; recommendations go in `CURATORS`, each with a source link. Give every new book three hashtags in `build/tags.py`.
2. Run `python3 build/build.py`.
3. Run `node test/run.js`.
4. Commit and push. Vercel deploys the new version automatically.

A new book without an entry in `covers.js` still works: the page looks up its cover on Open Library in the visitor's browser, and shows a plain jacket if it finds none.
