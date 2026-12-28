# Putting Handwriter on the Chrome Web Store

Run `npm run extension` first. For every update, raise `version` in `extension/manifest.json`, or the store will refuse the zip.

1. Open the [Developer Dashboard](https://chrome.google.com/webstore/devconsole), sign in, and pay the one-time registration fee. The developer email cannot be changed later.
2. Click **Add new item**, choose `build/handwriter-extension.zip`, and click **Upload**.
3. Fill in the tabs with the text below, then click **Submit for Review**.

## Store Listing

**Description**

> Fill in forms and documents in your own handwriting.
>
> Take one photo of a few lines you have written. Handwriter finds your letters, draws any that are missing to match, and turns whatever you type into your handwriting. Place it anywhere on a PDF, Word file or image, then download the finished PDF.
>
> • Natural writing: letters vary, lines wander, the pen presses and lifts
> • Separate or joined (cursive) letters
> • Ballpoint, gel, fountain, felt tip, brush and pencil
> • Any ink colour, size and thickness
> • Several handwritings, each with its own name
> • Works offline. Your documents and photos never leave your computer
>
> Click the Handwriter icon to open it in a new tab. Only use handwriting that is yours, or that you have permission to use.

**Category:** a tools or productivity category. **Language:** English.

**Store icon:** `icons/128.png`. **Screenshots (1280 × 800):** `docs/edit.png`, `docs/pens.png`, `docs/letters.png`, `docs/start.png`.

## Privacy

- **Single purpose:** Lets you add text in your own handwriting to a document and save it as a PDF.
- **Permissions:** none to justify.
- **Remote code:** No, I am not using remote code.
- **Data usage:** Handwriter sends nothing anywhere. Chrome's policy still counts information handled only on the computer as something to disclose, which the privacy policy does. Read each box against that before you certify.
- **Privacy policy link:** https://github.com/Khush1t/Handwriter/blob/main/PRIVACY.md

## Distribution

Public puts it in search. Unlisted lets anyone with the link install it, which is a good way to try it with friends first.
