// Bundled into vendor.js (npm run build) so index.html works by double-click, offline.
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import * as worker from 'pdfjs-dist/legacy/build/pdf.worker.mjs';
import * as PDFLib from 'pdf-lib';
import { renderAsync } from 'docx-preview';
import { animate } from 'motion/mini';
import jbig2 from 'pdfjs-dist/wasm/jbig2.wasm';
import openjpeg from 'pdfjs-dist/wasm/openjpeg.wasm';
import qcms from 'pdfjs-dist/wasm/qcms_bg.wasm';
import f1 from 'pdfjs-dist/standard_fonts/FoxitDingbats.pfb';
import f2 from 'pdfjs-dist/standard_fonts/FoxitFixed.pfb';
import f3 from 'pdfjs-dist/standard_fonts/FoxitFixedBold.pfb';
import f4 from 'pdfjs-dist/standard_fonts/FoxitFixedBoldItalic.pfb';
import f5 from 'pdfjs-dist/standard_fonts/FoxitFixedItalic.pfb';
import f6 from 'pdfjs-dist/standard_fonts/FoxitSerif.pfb';
import f7 from 'pdfjs-dist/standard_fonts/FoxitSerifBold.pfb';
import f8 from 'pdfjs-dist/standard_fonts/FoxitSerifBoldItalic.pfb';
import f9 from 'pdfjs-dist/standard_fonts/FoxitSerifItalic.pfb';
import f10 from 'pdfjs-dist/standard_fonts/FoxitSymbol.pfb';
import l1 from 'pdfjs-dist/standard_fonts/LiberationSans-Bold.ttf';
import l2 from 'pdfjs-dist/standard_fonts/LiberationSans-BoldItalic.ttf';
import l3 from 'pdfjs-dist/standard_fonts/LiberationSans-Italic.ttf';
import l4 from 'pdfjs-dist/standard_fonts/LiberationSans-Regular.ttf';

const files = {
  'jbig2.wasm': jbig2, 'openjpeg.wasm': openjpeg, 'qcms_bg.wasm': qcms,
  'FoxitDingbats.pfb': f1, 'FoxitFixed.pfb': f2, 'FoxitFixedBold.pfb': f3, 'FoxitFixedBoldItalic.pfb': f4,
  'FoxitFixedItalic.pfb': f5, 'FoxitSerif.pfb': f6, 'FoxitSerifBold.pfb': f7, 'FoxitSerifBoldItalic.pfb': f8,
  'FoxitSerifItalic.pfb': f9, 'FoxitSymbol.pfb': f10, 'LiberationSans-Bold.ttf': l1,
  'LiberationSans-BoldItalic.ttf': l2, 'LiberationSans-Italic.ttf': l3, 'LiberationSans-Regular.ttf': l4,
};
class BinaryDataFactory {
  async fetch({ filename }) {
    // ponytail: CJK cmaps not bundled; add them here if a Chinese/Japanese PDF shows blank text
    if (!files[filename]) throw new Error('Not bundled: ' + filename);
    return files[filename].slice();
  }
}
globalThis.pdfjsWorker = worker; // run on the main thread: file:// pages cannot start workers
globalThis.openPdf = data => pdfjs.getDocument({
  data, BinaryDataFactory, useWorkerFetch: false, isEvalSupported: false,
  wasmUrl: 'x/', standardFontDataUrl: 'x/',
  verbosity: 0, // errors only: running without a worker is on purpose, and Chrome lists the warning as an extension error
}).promise;
globalThis.PDFLib = PDFLib;
globalThis.renderDocx = renderAsync;
globalThis.motionAnimate = animate;
