# pretty_eyes

A little ASCII portrait page, made as a surprise.

Open `index.html` in a browser (double-clicking works, no server needed).

- It opens on her eye, decodes it out of random characters, then pulls back to her profile.
- Moving the cursor over her bends the characters, and clicking sends out a ripple and floating hearts.
- The buttons switch palette (true color, peacock, rose, mono) and glyphs (classic, blocks, words), copy the portrait as text, or replay it.

## Make it yours

Edit the `CONFIG` block at the top of `main.js`:

- `name`: what the message calls her
- `from`: how you sign it
- `lines`, `signoff`, `caption`, `intro`: the words
- `loveText`: the text the "words" glyph set is drawn with

## Files

- `index.html`, `style.css`, `main.js`: the page
- `assets/portrait.webp`: her photo, cut out from the background
- `assets/portrait.js`: the same photo embedded as data, so the page works when opened straight from disk
