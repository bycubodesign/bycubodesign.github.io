/**
 * Kreslení vrstevnic do plátna. Běží ve Web Workeru (OffscreenCanvas), takže
 * parsování cest i kreslení neblokuje hlavní vlákno a scroll zůstane plynulý.
 * Prohlížeče bez OffscreenCanvas používají stejnou třídu přímo na stránce.
 */
export interface ContourPhase { normal: string; index: string }
export interface Layout { cssW: number; cssH: number; dpr: number; scale: number; ox: number; oy: number }
export interface Colors { contour: string; index: string }
type AnyCanvas = HTMLCanvasElement | OffscreenCanvas;
type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

export class ContourRenderer {
  private paths: { normal: Path2D; index: Path2D }[] = [];
  private layout: Layout | null = null;
  private colors: Colors = { contour: '', index: '' };
  private shown: number[] = [0, 1]; // fáze nakreslená na plátně 0 a 1

  constructor(private canvases: AnyCanvas[]) {}

  setPhases(phases: ContourPhase[]) {
    this.paths = phases.map((p) => ({ normal: new Path2D(p.normal), index: new Path2D(p.index) }));
    this.redraw();
  }

  setLayout(layout: Layout) {
    this.layout = layout;
    for (const c of this.canvases) {
      c.width = Math.round(layout.cssW * layout.dpr);
      c.height = Math.round(layout.cssH * layout.dpr);
    }
    this.redraw();
  }

  setColors(colors: Colors) {
    this.colors = colors;
    this.redraw();
  }

  /** Nakreslí fázi `phase` na plátno `canvas` (0/1). */
  draw(canvas: number, phase: number) {
    this.shown[canvas] = phase;
    const c = this.canvases[canvas];
    const l = this.layout;
    if (!c || !l || !this.paths.length) return;
    const ctx = c.getContext('2d') as Ctx | null;
    if (!ctx) return;
    const p = this.paths[phase % this.paths.length];
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, c.width, c.height);
    ctx.setTransform(l.dpr * l.scale, 0, 0, l.dpr * l.scale, l.dpr * l.ox, l.dpr * l.oy);
    ctx.lineJoin = 'round';
    ctx.strokeStyle = this.colors.contour;
    ctx.lineWidth = 0.9 / l.scale;
    ctx.stroke(p.normal);
    ctx.strokeStyle = this.colors.index;
    ctx.lineWidth = 1.5 / l.scale;
    ctx.stroke(p.index);
  }

  private redraw() {
    this.draw(0, this.shown[0]);
    this.draw(1, this.shown[1]);
  }
}
