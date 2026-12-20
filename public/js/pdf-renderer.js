export class PdfRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.document = null;
    this.scale = 1.25;
  }

  async load(bytes) {
    if (!window.pdfjsLib) throw new Error('PDF.js did not load. Check your internet connection.');
    pdfjsLib.GlobalWorkerOptions.workerSrc = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
    this.document = await pdfjsLib.getDocument({ data: new Uint8Array(bytes.slice(0)) }).promise;
    return this.document.numPages;
  }

  async render(pageNumber, addedRotation = 0) {
    const page = await this.document.getPage(pageNumber);
    const viewport = page.getViewport({ scale: this.scale, rotation: (page.rotate + addedRotation) % 360 });
    this.canvas.width = viewport.width;
    this.canvas.height = viewport.height;
    await page.render({ canvasContext: this.ctx, viewport }).promise;
    return { width: viewport.width, height: viewport.height, scale: this.scale };
  }

  async renderThumbnail(pageNumber, canvas, addedRotation = 0) {
    const page = await this.document.getPage(pageNumber);
    const viewport = page.getViewport({ scale: 0.22, rotation: (page.rotate + addedRotation) % 360 });
    canvas.width = viewport.width;
    canvas.height = viewport.height;
    await page.render({ canvasContext: canvas.getContext('2d'), viewport }).promise;
  }

  async getPageDimensions(pageNumber) {
    const page = await this.document.getPage(pageNumber);
    return {
      width: page.view[2] - page.view[0],
      height: page.view[3] - page.view[1]
    };
  }

  async getTextItems(pageNumber, addedRotation = 0) {
    if (!this.document) return [];
    const page = await this.document.getPage(pageNumber);
    const viewport = page.getViewport({ scale: this.scale, rotation: (page.rotate + addedRotation) % 360 });
    const content = await page.getTextContent();

    const items = content.items
      .filter(item => item.str && item.str.trim())
      .map((item, index) => {
        const [a, b, c, d, e, f] = item.transform;
        const fontSize = Math.max(4, Math.hypot(a, b));
        const fontHeight = fontSize;
        const height = fontHeight * this.scale;
        const width = Math.max(
          height * 0.25,
          (item.width || item.str.length * fontHeight * 0.55) * this.scale
        );
        const origin = viewport.convertToViewportPoint(e, f);
        const rotation = (viewport.rotation || 0) % 360;
        const style = content.styles[item.fontName] || {};
        const ascent = Number.isFinite(style.ascent) ? style.ascent : 0.82;
        const descent = Number.isFinite(style.descent) ? style.descent : -0.22;

        let x;
        let y;
        if (rotation === 90 || rotation === 270) {
          x = origin[0] - height * Math.max(0.1, ascent - descent);
          y = origin[1] - width;
        } else {
          x = origin[0];
          y = origin[1] - height * ascent;
        }

        return {
          id: `${pageNumber}:${index}`,
          text: item.str,
          x: Math.min(x, x + width),
          y: Math.min(y, y + height),
          width,
          height: height * Math.max(0.5, ascent - descent),
          fontSize,
          fontFamily: normalizeFontFamily(style.fontFamily, item.fontName),
          fontWeight: isBold(style.fontWeight, item.fontName) ? 'bold' : 'normal',
          fontStyle: isItalic(style, item.fontName) ? 'italic' : 'normal'
        };
      });

    const raster = this.ctx.getImageData(0, 0, this.canvas.width, this.canvas.height);
    for (const item of items) item.color = this.sampleTextColor(item, raster);
    return items;
  }

  sampleTextColor(item, raster) {
    const left = Math.max(0, Math.floor(item.x));
    const top = Math.max(0, Math.floor(item.y));
    const right = Math.min(this.canvas.width, Math.ceil(item.x + item.width));
    const bottom = Math.min(this.canvas.height, Math.ceil(item.y + item.height));
    if (right <= left || bottom <= top) return '#202020';

    const pixels = raster.data;
    const backgroundIndex = (Math.min(this.canvas.height - 1, top + 2) * this.canvas.width +
      Math.min(this.canvas.width - 1, left + 2)) * 4;
    const background = [
      pixels[backgroundIndex],
      pixels[backgroundIndex + 1],
      pixels[backgroundIndex + 2]
    ];
    let bestColor = [32, 32, 32];
    let bestContrast = 0;
    for (let y = top; y < bottom; y++) {
      for (let x = left; x < right; x++) {
        const index = (y * this.canvas.width + x) * 4;
        if (pixels[index + 3] < 32) continue;
        const red = pixels[index];
        const green = pixels[index + 1];
        const blue = pixels[index + 2];
        const contrast = Math.abs(red - background[0]) +
          Math.abs(green - background[1]) +
          Math.abs(blue - background[2]);
        if (contrast > bestContrast) {
          bestContrast = contrast;
          bestColor = [red, green, blue];
        }
      }
    }
    return `#${bestColor.map(value => value.toString(16).padStart(2, '0')).join('')}`;
  }
}

function normalizeFontFamily(fontFamily = '', fontName = '') {
  const family = `${fontFamily} ${fontName}`.toLowerCase();
  if (/courier|mono|typewriter/.test(family)) return 'Courier New';
  if (/times|serif|garamond|georgia|palatino/.test(family)) return 'Times New Roman';
  if (/arial|helvetica|sans|calibri|verdana|gothic/.test(family)) return 'Arial';
  return 'Arial';
}

function isBold(fontWeight, fontName = '') {
  return Number(fontWeight) >= 600 || /bold|black|demi|heavy/i.test(`${fontWeight} ${fontName}`);
}

function isItalic(style, fontName = '') {
  return Boolean(style.italic) || /italic|oblique/i.test(fontName);
}
