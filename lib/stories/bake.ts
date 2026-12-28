export type StoryTextLayer = {
  text: string;
  x: number;
  y: number;
  scale: number;
  rotation: number;
};

const FRAME_W = 1080;
const FRAME_H = 1920;

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('Could not read that photo.'));
    image.src = src;
  });
}

function drawCover(
  ctx: CanvasRenderingContext2D,
  image: HTMLImageElement,
  width: number,
  height: number
) {
  const scale = Math.max(width / image.width, height / image.height);
  const w = image.width * scale;
  const h = image.height * scale;
  ctx.drawImage(image, (width - w) / 2, (height - h) / 2, w, h);
}

function drawContain(
  ctx: CanvasRenderingContext2D,
  image: HTMLImageElement,
  width: number,
  height: number
) {
  const scale = Math.min(width / image.width, height / image.height);
  const w = image.width * scale;
  const h = image.height * scale;
  ctx.drawImage(image, (width - w) / 2, (height - h) / 2, w, h);
}

function wrapStoryLines(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const lines: string[] = [];
  for (const paragraph of text.split('\n')) {
    if (!paragraph) {
      lines.push('');
      continue;
    }
    let current = '';
    for (const word of paragraph.split(/(\s+)/)) {
      const next = current + word;
      if (current && ctx.measureText(next).width > maxWidth) {
        lines.push(current.replace(/\s+$/, ''));
        current = word.replace(/^\s+/, '');
        while (current && ctx.measureText(current).width > maxWidth && current.length > 1) {
          let cut = current.length - 1;
          while (cut > 1 && ctx.measureText(current.slice(0, cut)).width > maxWidth) cut -= 1;
          lines.push(current.slice(0, cut));
          current = current.slice(cut);
        }
      } else {
        current = next;
      }
    }
    lines.push(current);
  }
  return lines.length ? lines : [''];
}

/** Bake the 9:16 story, blurred fill, and one text field into a JPEG. */
export async function bakeStoryImage(photoUrl: string, layer: StoryTextLayer | null): Promise<Blob> {
  const image = await loadImage(photoUrl);
  const canvas = document.createElement('canvas');
  canvas.width = FRAME_W;
  canvas.height = FRAME_H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not prepare that photo.');

  ctx.save();
  ctx.filter = 'blur(28px)';
  drawCover(ctx, image, FRAME_W, FRAME_H);
  ctx.restore();
  drawContain(ctx, image, FRAME_W, FRAME_H);

  if (layer?.text.trim()) {
    const fontSize = Math.round(72 * layer.scale);
    ctx.save();
    ctx.translate(layer.x * FRAME_W, layer.y * FRAME_H);
    ctx.rotate((layer.rotation * Math.PI) / 180);
    ctx.font = `700 ${fontSize}px Figtree, sans-serif`;
    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = 'rgba(0,0,0,.55)';
    ctx.shadowBlur = 8;
    ctx.shadowOffsetY = 2;
    const lines = wrapStoryLines(ctx, layer.text.trim(), FRAME_W * 0.86);
    const lineHeight = fontSize * 1.15;
    const start = -((lines.length - 1) * lineHeight) / 2;
    lines.forEach((line, index) => {
      ctx.fillText(line, 0, start + index * lineHeight);
    });
    ctx.restore();
  }

  const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.9));
  if (!blob) throw new Error('Could not prepare that photo.');
  return blob;
}
