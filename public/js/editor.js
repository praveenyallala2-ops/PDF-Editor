import { PdfRenderer } from './pdf-renderer.js';
import { AnnotationManager } from './annotations.js';
import { SignaturePad } from './signature.js';

const $ = id => document.getElementById(id);
const MAX_FILE_SIZE = 25 * 1024 * 1024;
const A4_PAGE_SIZE = { width: 595.28, height: 841.89 };
const state = {
  bytes: null,
  pageCount: 0,
  currentPage: 1,
  rotations: new Map(),
  sourcePages: [],
  pageSizes: [],
  textItems: new Map(),
  pendingTextEdit: null
};

const renderer = new PdfRenderer($('pdfCanvas'));
const annotations = new AnnotationManager($('overlayCanvas'), {
  getPage: () => state.currentPage,
  getColor: () => $('colorInput').value,
  getSize: () => $('sizeInput').value,
  getTextItems: () => (state.textItems.get(state.currentPage) || []).filter(item => !isPdfTextReplaced(item)),
  onChange: error => {
    updateHistoryButtons();
    if (state.bytes && !error) $('saveStatus').textContent = 'Unsaved changes';
    if (error) toast(error.message);
  }
});
const signature = new SignaturePad($('signatureCanvas'));

function toast(message) {
  const element = $('toast');
  element.textContent = message;
  element.classList.add('show');
  clearTimeout(toast.timeout);
  toast.timeout = setTimeout(() => element.classList.remove('show'), 2600);
}

function updateHistoryButtons() {
  $('undoBtn').disabled = annotations.history.length === 0;
  $('redoBtn').disabled = annotations.redo.length === 0;
}

async function uploadToServer(file) {
  const form = new FormData();
  form.append('pdf', file);
  const response = await fetch('/api/pdf/upload', { method: 'POST', body: form });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || 'PDF upload failed.');
}

async function openFile(file) {
  if (!file || (!file.type.includes('pdf') && !file.name.toLowerCase().endsWith('.pdf'))) {
    throw new Error('Please choose a PDF file.');
  }
  if (file.size > MAX_FILE_SIZE) throw new Error('PDF must be 25 MB or smaller.');

  const bytes = await file.arrayBuffer();
  const pages = await renderer.load(bytes);
  await uploadToServer(file);

  state.bytes = bytes;
  state.pageCount = pages;
  state.currentPage = 1;
  state.rotations.clear();
  state.sourcePages = Array.from({ length: pages }, (_, index) => index + 1);
  state.pageSizes = Array.from({ length: pages }, () => null);
  annotations.byPage.clear();
  annotations.history = [];
  annotations.redo = [];
  state.textItems.clear();
  $('welcome').hidden = true;
  $('pageWrap').hidden = false;
  $('downloadBtn').disabled = false;
  $('pageCount').textContent = pages;
  $('documentTitle').textContent = file.name;
  $('saveStatus').textContent = `${pages} page${pages === 1 ? '' : 's'} · Ready`;
  updateHistoryButtons();
  await renderPage();
  await renderThumbnails();
  toast('PDF opened successfully.');
}

function currentRotation(pageNumber = state.currentPage) {
  return state.rotations.get(pageNumber) || 0;
}

async function renderPage() {
  if (state.currentPage < 1 || state.currentPage > state.pageCount) return;
  const sourcePage = state.sourcePages[state.currentPage - 1];
  let dimensions;

  if (sourcePage === null) {
    const pageSize = state.pageSizes[state.currentPage - 1] || A4_PAGE_SIZE;
    const rotated = currentRotation() % 180 !== 0;
    dimensions = {
      width: (rotated ? pageSize.height : pageSize.width) * renderer.scale,
      height: (rotated ? pageSize.width : pageSize.height) * renderer.scale
    };
    const canvas = $('pdfCanvas');
    canvas.width = dimensions.width;
    canvas.height = dimensions.height;
    const context = canvas.getContext('2d');
    context.fillStyle = '#fff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    state.textItems.set(state.currentPage, []);
  } else {
    dimensions = await renderer.render(sourcePage, currentRotation());
    state.pageSizes[state.currentPage - 1] = await renderer.getPageDimensions(sourcePage);
    state.textItems.set(state.currentPage, await renderer.getTextItems(sourcePage, currentRotation()));
  }

  annotations.resize(dimensions.width, dimensions.height);
  $('pageLabel').textContent = `Page ${state.currentPage} of ${state.pageCount}`;
  $('prevBtn').disabled = state.currentPage === 1;
  $('nextBtn').disabled = state.currentPage === state.pageCount;
}

async function renderThumbnails() {
  const list = $('pageList');
  list.replaceChildren();

  for (let pageNumber = 1; pageNumber <= state.pageCount; pageNumber++) {
    const item = document.createElement('div');
    item.className = `thumb${pageNumber === state.currentPage ? ' active' : ''}`;
    item.setAttribute('role', 'button');
    item.tabIndex = 0;

    const canvas = document.createElement('canvas');
    const label = document.createElement('span');
    label.textContent = `Page ${pageNumber}`;
    item.append(canvas, label);
    list.append(item);

    const selectPage = async () => {
      state.currentPage = pageNumber;
      await renderPage();
      await renderThumbnails();
    };
    item.addEventListener('click', () => run(selectPage));
    item.addEventListener('keydown', event => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        run(selectPage);
      }
    });

    const sourcePage = state.sourcePages[pageNumber - 1];
    if (sourcePage !== null) {
      await renderer.renderThumbnail(sourcePage, canvas, currentRotation(pageNumber));
    } else {
      const pageSize = state.pageSizes[pageNumber - 1] || A4_PAGE_SIZE;
      const rotated = currentRotation(pageNumber) % 180 !== 0;
      canvas.width = (rotated ? pageSize.height : pageSize.width) * 0.22;
      canvas.height = (rotated ? pageSize.width : pageSize.height) * 0.22;
      const context = canvas.getContext('2d');
      context.fillStyle = '#fff';
      context.fillRect(0, 0, canvas.width, canvas.height);
    }
  }
}

async function addBlankPage() {
  const pageSize = state.pageSizes[state.currentPage - 1] || A4_PAGE_SIZE;
  state.pageCount++;
  state.sourcePages.push(null);
  state.pageSizes.push({ ...pageSize });
  state.currentPage = state.pageCount;
  $('pageCount').textContent = state.pageCount;
  await renderPage();
  await renderThumbnails();
}

async function rotatePage() {
  state.rotations.set(state.currentPage, (currentRotation() + 90) % 360);
  await renderPage();
  await renderThumbnails();
}

function mapDisplayPoint(x, y, width, height, rotation) {
  const px = x / renderer.scale;
  const py = y / renderer.scale;
  switch ((rotation % 360 + 360) % 360) {
    case 90: return { x: py, y: px };
    case 180: return { x: width - px, y: py };
    case 270: return { x: width - py, y: height - px };
    default: return { x: px, y: height - py };
  }
}

function mapDisplayRect(x, y, width, height, pageWidth, pageHeight, rotation) {
  const corners = [
    mapDisplayPoint(x, y, pageWidth, pageHeight, rotation),
    mapDisplayPoint(x + width, y, pageWidth, pageHeight, rotation),
    mapDisplayPoint(x, y + height, pageWidth, pageHeight, rotation),
    mapDisplayPoint(x + width, y + height, pageWidth, pageHeight, rotation)
  ];
  const xs = corners.map(point => point.x);
  const ys = corners.map(point => point.y);
  return {
    x: Math.min(...xs),
    y: Math.min(...ys),
    width: Math.max(...xs) - Math.min(...xs),
    height: Math.max(...ys) - Math.min(...ys)
  };
}

async function exportPdf() {
  if (!state.bytes) return;
  $('downloadBtn').disabled = true;
  try {
    const { PDFDocument, StandardFonts, rgb, degrees } = PDFLib;
    const source = await PDFDocument.load(state.bytes);
    const output = await PDFDocument.create();
    const embeddedFonts = new Map();

    for (let pageNumber = 1; pageNumber <= state.pageCount; pageNumber++) {
      const sourcePageNumber = state.sourcePages[pageNumber - 1];
      let page;
      let rotation = currentRotation(pageNumber);

      if (sourcePageNumber === null) {
        const pageSize = state.pageSizes[pageNumber - 1] || A4_PAGE_SIZE;
        page = output.addPage([pageSize.width, pageSize.height]);
      } else {
        const [copiedPage] = await output.copyPages(source, [sourcePageNumber - 1]);
        page = output.addPage(copiedPage);
        rotation = (page.getRotation().angle + rotation) % 360;
      }
      if (rotation) page.setRotation(degrees(rotation));

      const { width, height } = page.getSize();
      for (const annotation of annotations.getAll().get(pageNumber) || []) {
        if (annotation.type === 'text') {
          const point = mapDisplayPoint(annotation.x, annotation.y, width, height, rotation);
          const layout = annotations.textLayout(annotation);
          const fontName = standardFontName(annotation);
          if (!embeddedFonts.has(fontName)) {
            embeddedFonts.set(fontName, await output.embedFont(StandardFonts[fontName]));
          }
          page.drawText(layout.lines.join('\n'), {
            x: point.x,
            y: point.y,
            size: annotation.size / renderer.scale,
            font: embeddedFonts.get(fontName),
            color: hexRgb(annotation.color),
            lineHeight: layout.lineHeight / renderer.scale
          });
        } else if (annotation.type === 'whiteout') {
          const point = annotation.points[annotation.points.length - 1];
          const rectangle = mapDisplayRect(
            Math.min(annotation.x, point.x),
            Math.min(annotation.y, point.y),
            Math.abs(point.x - annotation.x),
            Math.abs(point.y - annotation.y),
            width,
            height,
            rotation
          );
          page.drawRectangle({
            x: rectangle.x,
            y: rectangle.y,
            width: rectangle.width,
            height: rectangle.height,
            color: rgb(1, 1, 1)
          });
        } else if (annotation.type === 'pen' || annotation.type === 'highlight') {
          for (let index = 1; index < annotation.points.length; index++) {
            const start = mapDisplayPoint(
              annotation.points[index - 1].x,
              annotation.points[index - 1].y,
              width,
              height,
              rotation
            );
            const end = mapDisplayPoint(
              annotation.points[index].x,
              annotation.points[index].y,
              width,
              height,
              rotation
            );
            page.drawLine({
              start,
              end,
              thickness: annotation.size / renderer.scale,
              color: hexRgb(annotation.color),
              opacity: annotation.type === 'highlight' ? 0.3 : 1
            });
          }
        } else if (annotation.type === 'image' && annotation.dataUrl) {
          const imageBytes = await dataUrlToBytes(annotation.dataUrl);
          const image = annotation.dataUrl.startsWith('data:image/jpeg')
            ? await output.embedJpg(imageBytes)
            : await output.embedPng(imageBytes);
          const rectangle = mapDisplayRect(
            annotation.x,
            annotation.y,
            annotation.w,
            annotation.h,
            width,
            height,
            rotation
          );
          page.drawImage(image, rectangle);
        }
      }
    }

    const bytes = await output.save();
    const file = new File([bytes], 'edited.pdf', { type: 'application/pdf' });
    const form = new FormData();
    form.append('pdf', file);
    form.append('filename', $('filenameInput').value || 'edited-document.pdf');
    const response = await fetch('/api/pdf/export', { method: 'POST', body: form });
    if (!response.ok) {
      const result = await response.json();
      throw new Error(result.error || 'PDF export failed.');
    }

    const url = URL.createObjectURL(await response.blob());
    const link = document.createElement('a');
    link.href = url;
    link.download = safeDownloadName($('filenameInput').value);
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast('Edited PDF downloaded.');
  } catch (error) {
    toast(error.message || 'Could not export this PDF.');
  } finally {
    $('downloadBtn').disabled = false;
  }
}

function hexRgb(hex) {
  const value = Number.parseInt(hex.replace('#', ''), 16);
  return PDFLib.rgb(((value >> 16) & 255) / 255, ((value >> 8) & 255) / 255, (value & 255) / 255);
}

function standardFontName(annotation) {
  const family = annotation.fontFamily === 'Times New Roman'
    ? 'TimesRoman'
    : annotation.fontFamily === 'Courier New'
      ? 'Courier'
      : 'Helvetica';
  const bold = annotation.fontWeight === 'bold';
  const italic = annotation.fontStyle === 'italic';

  if (family === 'TimesRoman') {
    if (bold && italic) return 'TimesRomanBoldItalic';
    if (bold) return 'TimesRomanBold';
    if (italic) return 'TimesRomanItalic';
    return 'TimesRoman';
  }
  if (family === 'Courier') {
    if (bold && italic) return 'CourierBoldOblique';
    if (bold) return 'CourierBold';
    if (italic) return 'CourierOblique';
    return 'Courier';
  }
  if (bold && italic) return 'HelveticaBoldOblique';
  if (bold) return 'HelveticaBold';
  if (italic) return 'HelveticaOblique';
  return 'Helvetica';
}

function safeDownloadName(name) {
  const safeName = name.replace(/[^a-zA-Z0-9._-]/g, '_') || 'edited-document.pdf';
  return safeName.toLowerCase().endsWith('.pdf') ? safeName : `${safeName}.pdf`;
}

async function dataUrlToBytes(dataUrl) {
  const response = await fetch(dataUrl);
  return new Uint8Array(await response.arrayBuffer());
}

async function setZoom(scale) {
  renderer.scale = Math.max(0.5, Math.min(2.5, scale));
  $('zoomLabel').textContent = `${Math.round(renderer.scale * 100)}%`;
  if (state.bytes) await renderPage();
}

function run(action) {
  Promise.resolve().then(action).catch(error => toast(error.message || 'The action could not be completed.'));
}

$('pdfInput').addEventListener('change', event => {
  const file = event.target.files[0];
  event.target.value = '';
  run(() => openFile(file));
});
$('downloadBtn').addEventListener('click', () => run(exportPdf));
$('undoBtn').addEventListener('click', () => annotations.undo());
$('redoBtn').addEventListener('click', () => annotations.redoAction());
$('zoomOutBtn').addEventListener('click', () => run(() => setZoom(renderer.scale - 0.25)));
$('zoomInBtn').addEventListener('click', () => run(() => setZoom(renderer.scale + 0.25)));

document.querySelectorAll('[data-tool]').forEach(button => {
  button.addEventListener('click', () => {
    document.querySelectorAll('[data-tool]').forEach(tool => tool.classList.toggle('active', tool === button));
    annotations.setTool(button.dataset.tool);
  });
});

$('prevBtn').addEventListener('click', () => run(async () => {
  state.currentPage = Math.max(1, state.currentPage - 1);
  await renderPage();
  await renderThumbnails();
}));
$('nextBtn').addEventListener('click', () => run(async () => {
  state.currentPage = Math.min(state.pageCount, state.currentPage + 1);
  await renderPage();
  await renderThumbnails();
}));
$('addPageBtn').addEventListener('click', () => run(addBlankPage));
$('rotateBtn').addEventListener('click', () => run(rotatePage));
$('deletePageBtn').addEventListener('click', () => run(async () => {
  if (state.pageCount <= 1) {
    toast('A PDF must contain at least one page.');
    return;
  }
  const deletedPage = state.currentPage;
  state.sourcePages.splice(deletedPage - 1, 1);
  state.pageSizes.splice(deletedPage - 1, 1);
  state.pageCount--;
  const shiftedRotations = new Map();
  for (const [page, angle] of state.rotations) {
    if (page < deletedPage) shiftedRotations.set(page, angle);
    else if (page > deletedPage) shiftedRotations.set(page - 1, angle);
  }
  state.rotations = shiftedRotations;
  state.currentPage = Math.min(deletedPage, state.pageCount);
  $('pageCount').textContent = state.pageCount;
  annotations.deletePage(deletedPage);
  await renderPage();
  await renderThumbnails();
  toast('Page deleted.');
}));

$('imageInput').addEventListener('change', event => {
  const file = event.target.files[0];
  if (file) {
    const reader = new FileReader();
    reader.onload = () => annotations.addImage(reader.result);
    reader.onerror = () => toast('The selected image could not be read.');
    reader.readAsDataURL(file);
  }
  event.target.value = '';
});

$('signatureBtn').addEventListener('click', () => {
  signature.clear();
  $('signatureDialog').showModal();
});
$('clearSignature').addEventListener('click', () => signature.clear());
$('cancelSignature').addEventListener('click', () => $('signatureDialog').close());
$('applySignature').addEventListener('click', () => {
  if (!signature.hasInk) {
    toast('Draw a signature before inserting it.');
    return;
  }
  $('signatureDialog').close();
  annotations.addSignature(signature.export());
  toast('Signature added.');
});

function openTextEditor(item) {
  state.pendingTextEdit = item;
  $('textEditInput').value = item.text;
  const defaultSize = item.annotation?.size || (item.fontSize && item.fontSize * renderer.scale) || item.height;
  $('textEditSize').value = String(Math.max(4, Math.min(72, defaultSize)));
  $('textEditColor').value = item.annotation?.color || item.color || $('colorInput').value;
  $('textEditHint').textContent = `Selected: "${item.text}"`;
  $('textEditDialog').showModal();
  requestAnimationFrame(() => {
    $('textEditInput').focus();
    $('textEditInput').select();
  });
}

function findTextObject(point) {
  for (const annotation of [...annotations.list(state.currentPage)].reverse()) {
    if (annotation.type !== 'text') continue;
    const bounds = annotations.textBounds(annotation);

    if (
      point.x >= bounds.x &&
      point.x <= bounds.x + bounds.width &&
      point.y >= bounds.y &&
      point.y <= bounds.y + bounds.height
    ) {
      return {
        kind: 'annotation',
        text: annotation.text,
        ...bounds,
        annotation
      };
    }
  }
  return null;
}

function closeTextEditor() {
  state.pendingTextEdit = null;
  $('textEditDialog').close();
}

function findTextAt(point) {
  const annotation = findTextObject(point);
  if (annotation) return annotation;
  const item = (state.textItems.get(state.currentPage) || []).find(candidate => !isPdfTextReplaced(candidate) &&
    point.x >= candidate.x - 4 &&
    point.x <= candidate.x + candidate.width + 4 &&
    point.y >= candidate.y - 4 &&
    point.y <= candidate.y + candidate.height + 4
  );
  return item ? { kind: 'pdf', sourceItem: item, ...item } : null;
}

function isPdfTextReplaced(item) {
  const id = item.sourceItem ? item.sourceItem.id : item.id;
  return annotations.list(state.currentPage).some(annotation =>
    annotation.type === 'whiteout' && annotation.sourceTextId === id
  );
}

function createPdfReplacement(item, text, size, color) {
  const padding = Math.max(1, item.height * 0.12);
  annotations.list(state.currentPage).push({
    type: 'whiteout',
    x: item.x - padding,
    y: item.y - padding,
    sourceTextId: item.sourceItem ? item.sourceItem.id : item.id,
    points: [{
      x: item.x + item.width + padding,
      y: item.y + item.height + padding
    }],
    color: '#fff',
    size: 1
  });
  const annotation = {
    type: 'text',
    x: item.x,
    y: item.y + item.height * 0.82,
    text,
    color,
    size,
    fontFamily: item.fontFamily || 'Arial',
    fontWeight: item.fontWeight || 'normal',
    fontStyle: item.fontStyle || 'normal',
    boxWidth: undefined
  };
  annotations.list(state.currentPage).push(annotation);
  return annotation;
}

let textDrag = null;
const overlayCanvas = $('overlayCanvas');
overlayCanvas.addEventListener('pointerdown', event => {
  if (annotations.tool !== 'select') return;
  const point = annotations.point(event);
  const target = findTextAt(point);
  if (!target) return;
  event.preventDefault();
  overlayCanvas.setPointerCapture(event.pointerId);
  textDrag = {
    target,
    pointerId: event.pointerId,
    start: point,
    moved: false,
    originalX: target.kind === 'annotation' ? target.annotation.x : target.x,
    originalY: target.kind === 'annotation'
      ? target.annotation.y
      : target.y + target.height * 0.82
  };
});

overlayCanvas.addEventListener('pointermove', event => {
  if (!textDrag || textDrag.pointerId !== event.pointerId) return;
  const point = annotations.point(event);
  const dx = point.x - textDrag.start.x;
  const dy = point.y - textDrag.start.y;
  if (!textDrag.moved && Math.hypot(dx, dy) < 3) return;
  if (!textDrag.moved) {
    annotations.snapshot();
    textDrag.moved = true;
    if (textDrag.target.kind === 'pdf') {
      textDrag.target.annotation = createPdfReplacement(
        textDrag.target,
        textDrag.target.text,
        Math.max(6, textDrag.target.height),
        $('colorInput').value
      );
      textDrag.target.kind = 'annotation';
    }
  }
  textDrag.target.annotation.x = textDrag.originalX + dx;
  textDrag.target.annotation.y = textDrag.originalY + dy;
  annotations.draw();
});

function finishTextDrag(event) {
  if (!textDrag || (event && textDrag.pointerId !== event.pointerId)) return;
  const drag = textDrag;
  textDrag = null;
  if (!drag.moved) openTextEditor(drag.target);
  else {
    $('saveStatus').textContent = 'Unsaved changes';
    toast('Text moved.');
  }
}

overlayCanvas.addEventListener('pointerup', finishTextDrag);
overlayCanvas.addEventListener('pointercancel', finishTextDrag);

$('cancelTextEdit').addEventListener('click', closeTextEditor);
$('cancelTextEditAction').addEventListener('click', closeTextEditor);
$('applyTextEdit').addEventListener('click', () => {
  const item = state.pendingTextEdit;
  const value = $('textEditInput').value.trim();
  if (!item) return;
  if (!value) {
    toast('Enter replacement text.');
    return;
  }

  annotations.snapshot();
  if (item.kind === 'annotation') {
    item.annotation.text = value;
    item.annotation.size = Number($('textEditSize').value);
    item.annotation.color = $('textEditColor').value;
    item.annotation.boxWidth = undefined;
    annotations.draw();
    closeTextEditor();
    $('saveStatus').textContent = 'Unsaved changes';
    toast('Text updated.');
    return;
  }
  createPdfReplacement(item, value, Number($('textEditSize').value), $('textEditColor').value);
  annotations.draw();
  closeTextEditor();
  $('saveStatus').textContent = 'Unsaved changes';
  toast('Existing text replaced.');
});

document.querySelector('.viewer').addEventListener('dragover', event => {
  if (event.dataTransfer.types.includes('Files')) {
    event.preventDefault();
    event.currentTarget.classList.add('drag-over');
  }
});
document.querySelector('.viewer').addEventListener('dragleave', event => {
  if (!event.currentTarget.contains(event.relatedTarget)) event.currentTarget.classList.remove('drag-over');
});
document.querySelector('.viewer').addEventListener('drop', event => {
  event.preventDefault();
  event.currentTarget.classList.remove('drag-over');
  run(() => openFile(event.dataTransfer.files[0]));
});
