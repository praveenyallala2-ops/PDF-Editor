export class SignaturePad {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.drawing = false;
    this.hasInk = false;
    this.color = '#111827';
    this.bind();
  }

  bind() {
    this.canvas.addEventListener('pointerdown', event => {
      this.drawing = true;
      this.hasInk = true;
      this.canvas.setPointerCapture(event.pointerId);
      const point = this.point(event);
      this.ctx.beginPath();
      this.ctx.moveTo(point.x, point.y);
    });
    this.canvas.addEventListener('pointermove', event => {
      if (!this.drawing) return;
      const point = this.point(event);
      this.ctx.strokeStyle = this.color;
      this.ctx.lineWidth = 3;
      this.ctx.lineCap = 'round';
      this.ctx.lineTo(point.x, point.y);
      this.ctx.stroke();
    });
    this.canvas.addEventListener('pointerup', () => { this.drawing = false; });
    this.canvas.addEventListener('pointercancel', () => { this.drawing = false; });
  }

  point(event) {
    const rect = this.canvas.getBoundingClientRect();
    return {
      x: (event.clientX - rect.left) * this.canvas.width / rect.width,
      y: (event.clientY - rect.top) * this.canvas.height / rect.height
    };
  }

  clear() {
    this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    this.hasInk = false;
  }

  export() {
    return this.canvas.toDataURL('image/png');
  }
}
