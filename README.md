# Handwriter

Fill in PDFs, Word files and images in **your own handwriting**. Take one photo of a few lines you have written, type what the document should say, and drop it anywhere on the page.

![Handwriter with a form being filled in by hand](docs/edit.png)

- **Learns from one photo.** It finds each letter in your photo and draws the ones that are missing, plus numbers and symbols, to match.
- **Looks written, not typed.** No two letters are the same, lines wander a little, and the pen presses and lifts the way a hand does.
- **Separate or joined (cursive)** letters, and Neat, Natural or Hurried writing.
- **Six pens:** ballpoint, gel, fountain, felt tip, brush and pencil, in any colour and three thicknesses.
- **Several handwritings,** each with its own name.
- **Private.** Your documents and photos never leave your computer. No account, no uploads, no tracking. See [PRIVACY.md](PRIVACY.md).

| Choose a pen | See and redraw your letters |
|---|---|
| ![Pen choices](docs/pens.png) | ![Letters panel](docs/letters.png) |

## Use it

**In your browser, nothing to install:** open **[khush1t.github.io/Handwriter](https://khush1t.github.io/Handwriter/)**. Your documents and photos still stay on your computer.

**As a Chrome extension** (the same zip works on Mac, Windows, Linux and Chromebook):

1. Download `handwriter-extension.zip` from [Releases](../../releases) and unzip it (on a Mac, double-click it). Keep the folder somewhere permanent: Chrome runs the extension from there.
2. Open `chrome://extensions` and turn on **Developer mode** (top right).
3. Click **Load unpacked** and choose the unzipped folder.
4. Click the Handwriter icon in the toolbar. If you can't see it, click the puzzle piece and pin it.

**Offline, without the extension:** download this project and double-click `index.html`.

### Tips for the photo

- Write on plain white paper with a dark pen, leaving clear gaps between words.
- Include every letter for the closest match: *The quick brown fox jumps over the lazy dog*.
- Take the photo from straight above, in even light. iPhone HEIC photos need saving as JPEG first.

## Good to know

- Word files are shown approximately. For an exact copy, save the file as a PDF first.
- Handwriting is saved in the browser you added it in, so the website, the extension and the double-click version each keep their own.
- Only use handwriting that is yours, or that you have permission to use.

## Build

Needs [Node.js](https://nodejs.org).

```bash
npm install
npm test             # checks the handwriting engine
npm run extension    # makes the extension folder and zip in build/
npm run build        # rebuilds vendor.js, only after changing a library
```

## License

[MIT](LICENSE). The bundled libraries keep their own licences, listed in [THIRD-PARTY.md](THIRD-PARTY.md).
