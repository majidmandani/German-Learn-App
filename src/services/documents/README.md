# `services/documents` — PDF / EPUB / OCR

Turns a picked file into the `textbooks → textbook_sections → content_blocks` tree.

- `epub.ts` — unzip, parse XHTML spine → sections. **First target** (structured input, high yield).
- `pdf.ts` — `pdfjs-dist` text + layout extraction → sections/blocks. Fallback `pdf-parse`.
- `ocr.ts` — **optional**, `tesseract.js` + `sharp` deskew. Off the default import path (R6).
- `checksum.ts` — content hash for idempotent re-import.

Contract: extraction is *lossy by design*; the output is a structured tree the reader can render,
not a perfect text dump. Parsing failures are recorded on `import_jobs`, never thrown into the UI.
