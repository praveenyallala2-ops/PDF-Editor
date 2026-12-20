export class AnnotationManager {
  constructor(canvas, {
    onChange = () => {},
    getPage = () => 1,
    getColor = () => '#202020',
    getSize = () => 16,
    getTextItems = () => []
  } = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.onChange = onChange;
    this.getPage = getPage;
    this.getColor = getColor;
    this.getSize = getSize;
    this.getTextItems = getTextItems;
    this.byPage = new Map();
    this.images = new Map();
    this.tool = 'select';
    this.draft = null;
    this.history = [];
    this.redo = [];
    this.bind();
  }

  list(page = this.getPage()) {
    if (!this.byPage.has(page)) this.byPage.set(page, []);
    return this.byPage.get(page);
  }

  snapshot() {
    this.history.push(JSON.stringify([...this.byPage.entries()]));
    if (this.history.length > 50) this.history.shift();
    this.redo = [];
    this.onChange();
  }

  undo() {
    if (!this.history.length) return;
    this.redo.push(JSON.stringify([...this.byPage.entries()]));
    this.byPage = new Map(JSON.parse(this.history.pop()));
    this.draw();
    this.onChange();
  }

  redoAction() {
    if (!this.redo.length) return;
    this.history.push(JSON.stringify([...this.byPage.entries()]));
    this.byPage = new Map(JSON.parse(this.redo.pop()));
    this.draw();
    this.onChange();
  }

  deletePage(pageNumber) {
    this.byPage.delete(pageNumber);
    const shifted = new Map();
    for (const [page, list] of this.byPage) shifted.set(page > pageNumber ? page - 1 : page, list);
    this.byPage = shifted;
    this.history = [];
    this.redo = [];
    this.draw();
    this.onChange();
  }

  setTool(tool) {
    this.tool = tool;
    this.canvas.style.cursor = tool === 'select' ? 'text' : 'crosshair';
    this.draw();
  }

  textBounds(annotation) {
    const layout = this.textLayout(annotation);
    const padding = 4;
    return {
      x: annotation.x - padding,
      y: annotation.y - annotation.size - padding,
      width: layout.width + padding * 2,
      height: layout.height + padding * 2
    };
  }

  textLayout(annotation) {
    const context = this.ctx;
    const fontSize = Math.max(4, Number(annotation.size) || 16);
    context.save();
    context.font = this.fontString(annotation, fontSize);
    const availableWidth = Math.max(16, this.canvas.width - annotation.x - 8);
    const measuredWidth = context.measureText(annotation.text).width;
    const maxWidth = Math.min(
      availableWidth,
      annotation.boxWidth || Math.max(24, measuredWidth + 2)
    );
    const lines = [];
    for (const paragraph of String(annotation.text).split(/\r?\n/)) {
      const words = paragraph.split(/\s+/).filter(Boolean);
      if (!words.length) {
        lines.push('');
        continue;
      }
      let line = '';
      for (const word of words) {
        const candidate = line ? `${line} ${word}` : word;
        if (line && context.measureText(candidate).width > maxWidth) {
          lines.push(line);
          line = word;
        } else {
          line = candidate;
        }
        if (context.measureText(line).width > maxWidth) {
          const characters = [...line];
          line = '';
          for (const character of characters) {
            const fragment = line + character;
            if (line && context.measureText(fragment).width > maxWidth) {
              lines.push(line);
              line = character;
            } else {
              line = fragment;
            }
          }
        }
      }
      lines.push(line);
    }
    const width = Math.min(maxWidth, Math.max(1, ...lines.map(line => context.measureText(line).width)));
    context.restore();
    return {
      lines,
      width,
      height: Math.max(fontSize * 1.25, lines.length * fontSize * 1.25),
      lineHeight: fontSize * 1.25
    };
  }

  fontString(annotation, fontSize = annotation.size) {
    const style = annotation.fontStyle === 'italic' ? 'italic ' : '';
    const weight = annotation.fontWeight === 'bold' ? 'bold ' : '';
    const family = ['Arial', 'Times New Roman', 'Courier New'].includes(annotation.fontFamily)
      ? annotation.fontFamily
      : 'Arial';
    return `${style}${weight}${fontSize}px "${family}"`;
  }

  point(event) {
    const rect = this.canvas.getBoundingClientRect();
    return {
      x: (event.clientX - rect.left) * this.canvas.width / rect.width,
      y: (event.clientY - rect.top) * this.canvas.height / rect.height
    };
  }

  bind() {
    this.canvas.addEventListener('pointerdown', event => {
      if (this.tool === 'select') return;
      this.canvas.setPointerCapture(event.pointerId);
      const point = this.point(event);
      this.draft = {
        type: this.tool,
        x: point.x,
        y: point.y,
        points: [point],
        text: '',
        color: this.getColor(),
        size: Number(this.getSize())
      };

      if (this.tool === 'text') {
        const value = prompt('Enter text to add:');
        if (value) {
          this.snapshot();
          this.list().push({ ...this.draft, text: value });
        }
        this.draft = null;
        this.draw();
      }
    });

    this.canvas.addEventListener('pointermove', event => {
      if (!this.draft) return;
      this.draft.points.push(this.point(event));
      this.draw();
    });

    const finishDraft = () => {
      if (!this.draft) return;
      this.snapshot();
      this.list().push(this.draft);
      this.draft = null;
      this.draw();
    };

    this.canvas.addEventListener('pointerup', finishDraft);
    this.canvas.addEventListener('pointercancel', finishDraft);
  }

  resize(width, height) {
    this.canvas.width = width;
    this.canvas.height = height;
    this.draw();
  }

  draw() {
    const context = this.ctx;
    context.clearRect(0, 0, this.canvas.width, this.canvas.height);
    for (const annotation of [...this.list(), ...(this.draft ? [this.draft] : [])]) {
      context.save();
      context.strokeStyle = annotation.color;
      context.fillStyle = annotation.color;
      context.lineWidth = annotation.size;
      context.lineCap = 'round';
      context.lineJoin = 'round';

      if (annotation.type === 'text') {
        const layout = this.textLayout(annotation);
        context.font = this.fontString(annotation);
        layout.lines.forEach((line, index) => {
          context.fillText(line, annotation.x, annotation.y + layout.lineHeight * index);
        });
      } else if (annotation.type === 'image') {
        this.drawImage(annotation);
      } else if (annotation.type === 'whiteout') {
        context.fillStyle = '#fff';
        const point = annotation.points[annotation.points.length - 1];
        context.fillRect(
          Math.min(annotation.x, point.x),
          Math.min(annotation.y, point.y),
          Math.abs(point.x - annotation.x),
          Math.abs(point.y - annotation.y)
        );
      } else if (annotation.type === 'highlight') {
        context.globalAlpha = 0.3;
        context.lineWidth = Math.max(12, annotation.size * 1.5);
        this.path(annotation.points);
      } else {
        this.path(annotation.points);
      }
      context.restore();
    }
    if (this.tool === 'select') {
      context.save();
      context.strokeStyle = '#5274ee';
      context.lineWidth = 1;
      context.setLineDash([3, 3]);
      for (const annotation of this.list()) {
        if (annotation.type !== 'text') continue;
        const bounds = this.textBounds(annotation);
        context.strokeRect(bounds.x, bounds.y, bounds.width, bounds.height);
      }
      context.strokeStyle = '#8491a8';
      context.setLineDash([2, 3]);
      for (const item of this.getTextItems()) {
        context.strokeRect(item.x, item.y, item.width, item.height);
      }
      context.restore();
    }
  }

  drawImage(annotation) {
    let image = this.images.get(annotation.dataUrl);
    if (!image) {
      image = new Image();
      this.images.set(annotation.dataUrl, image);
      image.onload = () => this.draw();
      image.src = annotation.dataUrl;
    }
    if (image.complete && image.naturalWidth) {
      this.ctx.drawImage(image, annotation.x, annotation.y, annotation.w, annotation.h);
    }
  }

  path(points) {
    if (!points?.length) return;
    if (points.length === 1) {
      this.ctx.beginPath();
      this.ctx.arc(points[0].x, points[0].y, Math.max(1, this.ctx.lineWidth / 2), 0, Math.PI * 2);
      this.ctx.fill();
      return;
    }
    this.ctx.beginPath();
    this.ctx.moveTo(points[0].x, points[0].y);
    for (const point of points.slice(1)) this.ctx.lineTo(point.x, point.y);
    this.ctx.stroke();
  }

  addImage(dataUrl) {
    const page = this.getPage();
    const image = new Image();
    image.onload = () => {
      const width = Math.min(220, image.naturalWidth, this.canvas.width - 40);
      const height = width * image.naturalHeight / image.naturalWidth;
      this.snapshot();
      this.list(page).push({
        type: 'image',
        dataUrl,
        x: 20,
        y: 20,
        w: width,
        h: Math.min(height, this.canvas.height - 40)
      });
      this.draw();
    };
    image.onerror = () => this.onChange(new Error('The selected image could not be loaded.'));
    image.src = dataUrl;
  }

  addSignature(dataUrl) {
    this.addImage(dataUrl);
  }

  getAll() {
    return this.byPage;
  }
}
