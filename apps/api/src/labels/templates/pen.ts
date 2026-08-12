/**
 * Drawing a label onto a PDF page, in the same coordinates the preview uses.
 *
 * The templates are authored in pixels against a fixed canvas — 400x600 for a
 * 4x6in label — and every method here multiplies by one scale factor on its way
 * to PDFKit. That is deliberate: the browser preview lays the same template out
 * in those pixels, so a coordinate that reads `y + 12` means the identical spot
 * in both. The old generator hand-placed points while the preview used CSS, and
 * the two drifted until a seller's chosen design and their printed label were
 * different layouts entirely.
 *
 * Type is Helvetica and Courier — PDFKit's built-ins, so no font ships with the
 * app. They cover Latin and digits but not the rupee sign, which is why amounts
 * print as "Rs." on both sides rather than as a missing glyph on one.
 */
import PDFDocument from 'pdfkit';

type Doc = InstanceType<typeof PDFDocument>;

export interface TextStyle {
  /** Pixel font size, scaled on the way out. */
  size?: number;
  bold?: boolean;
  mono?: boolean;
  /** Fraction of the font size, matching CSS `letter-spacing: .13em`. */
  tracking?: number;
  color?: string;
  /** 0–1, for the muted caption grey the templates use. */
  opacity?: number;
  width?: number;
  align?: 'left' | 'center' | 'right';
  /** Extra leading between wrapped lines, in pixels. */
  lineGap?: number;
  upper?: boolean;
}

export interface RectStyle {
  fill?: string;
  stroke?: string;
  lineWidth?: number;
  /** Dash length in pixels; omitted for a solid edge. */
  dash?: number;
}

export class Pen {
  constructor(
    readonly doc: Doc,
    /** Pixels to points. */
    readonly s: number,
    /**
     * Page height in the same pixels the templates use.
     *
     * PDFKit starts a new page as soon as a line of text would cross the bottom
     * edge. On a label that is never what anyone wanted: one value placed a few
     * pixels too low turns a 200-label batch into 400 pages, and the only
     * symptom is a print run twice as long as it should be. Text that would
     * land off the page is dropped instead, and said so on the console.
     */
    readonly hPx = Infinity,
  ) {}

  /** Pixels to points, for the rare caller that needs the raw number. */
  pt(px: number): number {
    return px * this.s;
  }

  private font(style: TextStyle): string {
    if (style.mono) return style.bold ? 'Courier-Bold' : 'Courier';
    return style.bold ? 'Helvetica-Bold' : 'Helvetica';
  }

  /**
   * A single line of text at an exact spot.
   *
   * Wrapping is off unless a width is given, because a label has no room to
   * reflow: a name that runs long should be clipped at the cell edge, not push
   * the block below it off the bottom of the page.
   */
  text(str: string, x: number, y: number, style: TextStyle = {}): void {
    const value = style.upper ? String(str).toUpperCase() : String(str);
    if (!value) return;

    if (y >= this.hPx) {
      console.warn(`[labels] dropped text past the page edge at y=${Math.round(y)}px: ${value.slice(0, 40)}`);
      return;
    }

    const size = (style.size ?? 10) * this.s;
    this.doc.font(this.font(style)).fontSize(size);
    this.doc.fillColor(style.color ?? '#000');
    if (style.opacity !== undefined) this.doc.fillOpacity(style.opacity);

    this.doc.text(value, x * this.s, y * this.s, {
      width: style.width !== undefined ? style.width * this.s : undefined,
      align: style.align ?? 'left',
      lineGap: (style.lineGap ?? 0) * this.s,
      lineBreak: style.width !== undefined,
      // Letter-spacing is a per-call text option in PDFKit, not a document
      // mode — setting it and forgetting to clear it is not a hazard here.
      characterSpacing: (style.tracking ?? 0) * (style.size ?? 10) * this.s,
      // A height is always given. Without one, PDFKit treats the bottom of the
      // page as a reason to start another: a value that wraps to one line more
      // than its cell expected quietly doubles every page in the batch. Capping
      // the block at the page edge turns that into a visible ellipsis instead.
      height:
        style.width === undefined
          ? size * 1.4
          : Number.isFinite(this.hPx)
            ? Math.max(size, (this.hPx - y) * this.s)
            : undefined,
      ellipsis: true,
    });

    if (style.opacity !== undefined) this.doc.fillOpacity(1);
  }

  /**
   * The small uppercase caption above nearly every block — CSS class `.k` in
   * the preview. Defined once so all eleven templates caption identically.
   */
  kicker(str: string, x: number, y: number, style: TextStyle = {}): void {
    this.text(str, x, y, {
      size: 7.5,
      bold: true,
      tracking: 0.13,
      opacity: 0.62,
      upper: true,
      ...style,
    });
  }

  /** Wrapped body copy: an address, a description. */
  para(str: string, x: number, y: number, width: number, style: TextStyle = {}): void {
    this.text(str, x, y, { size: 10.5, lineGap: 2, ...style, width });
  }

  /**
   * How wide a string will set, in pixels.
   *
   * Cells on a label are fixed, so a caller that has to fit a caption beside a
   * figure can shrink until it does instead of letting the two overlap — which
   * on a payment bar means an amount printed on top of the words telling a
   * rider to collect it.
   */
  widthOf(str: string, style: TextStyle = {}): number {
    const size = (style.size ?? 10) * this.s;
    this.doc.font(this.font(style)).fontSize(size);
    const w = this.doc.widthOfString(String(style.upper ? String(str).toUpperCase() : str), {
      characterSpacing: (style.tracking ?? 0) * (style.size ?? 10) * this.s,
    });
    return w / this.s;
  }

  /** How tall `para` will run, so a caller can place what follows it. */
  paraHeight(str: string, width: number, style: TextStyle = {}): number {
    const size = (style.size ?? 10.5) * this.s;
    this.doc.font(this.font(style)).fontSize(size);
    const h = this.doc.heightOfString(String(str), {
      width: width * this.s,
      lineGap: (style.lineGap ?? 2) * this.s,
    });
    return h / this.s;
  }

  rect(x: number, y: number, w: number, h: number, style: RectStyle = {}): void {
    this.doc.rect(x * this.s, y * this.s, w * this.s, h * this.s);
    if (style.dash) this.doc.dash(style.dash * this.s, { space: style.dash * this.s });
    if (style.fill && style.stroke) {
      this.doc.lineWidth((style.lineWidth ?? 1) * this.s).fillAndStroke(style.fill, style.stroke);
    } else if (style.fill) {
      this.doc.fill(style.fill);
    } else {
      this.doc.lineWidth((style.lineWidth ?? 1) * this.s).stroke(style.stroke ?? '#000');
    }
    if (style.dash) this.doc.undash();
  }

  /** A rounded panel — the two colour templates build their blocks from these. */
  roundRect(x: number, y: number, w: number, h: number, r: number, style: RectStyle = {}): void {
    this.doc.roundedRect(x * this.s, y * this.s, w * this.s, h * this.s, r * this.s);
    if (style.fill && style.stroke) {
      this.doc.lineWidth((style.lineWidth ?? 1) * this.s).fillAndStroke(style.fill, style.stroke);
    } else if (style.fill) {
      this.doc.fill(style.fill);
    } else {
      this.doc.lineWidth((style.lineWidth ?? 1) * this.s).stroke(style.stroke ?? '#000');
    }
  }

  line(x1: number, y1: number, x2: number, y2: number, style: RectStyle = {}): void {
    if (style.dash) this.doc.dash(style.dash * this.s, { space: style.dash * this.s });
    this.doc
      .moveTo(x1 * this.s, y1 * this.s)
      .lineTo(x2 * this.s, y2 * this.s)
      .lineWidth((style.lineWidth ?? 1) * this.s)
      .stroke(style.stroke ?? '#000');
    if (style.dash) this.doc.undash();
  }

  hline(y: number, x1: number, x2: number, style: RectStyle = {}): void {
    this.line(x1, y, x2, y, style);
  }

  vline(x: number, y1: number, y2: number, style: RectStyle = {}): void {
    this.line(x, y1, x, y2, style);
  }

  /** An image already rendered to a buffer — a barcode or a QR block. */
  image(buf: Buffer | null, x: number, y: number, w: number, h: number): void {
    if (!buf) return;
    try {
      this.doc.image(buf, x * this.s, y * this.s, { width: w * this.s, height: h * this.s });
    } catch {
      // A barcode that will not embed is not worth losing the batch over; the
      // human-readable number is printed beside it on every template.
    }
  }

  /**
   * Text turned on its side — the courier spine of template 1 and the rotated
   * barcode captions of template 4.
   *
   * `up` reads bottom-to-top, the convention for a left-hand spine; `down`
   * reads top-to-bottom for a right-hand margin. Either way `(x, y)` is where
   * the run begins — the bottom of it going up, the top of it going down — and
   * it extends `length` pixels from there. `x` is the edge the glyphs grow away
   * from, so it is the left edge for `up` and the right edge for `down`.
   *
   * Everything stays in pixels: rotating changes which way an axis points, not
   * what a unit means.
   */
  rotatedText(
    str: string,
    x: number,
    y: number,
    length: number,
    direction: 'up' | 'down',
    style: TextStyle = {},
  ): void {
    this.doc.save();
    this.doc.translate(x * this.s, y * this.s);
    this.doc.rotate(direction === 'up' ? -90 : 90);
    this.text(str, 0, 0, { ...style, width: length, align: 'center' });
    this.doc.restore();
  }

  /** An image turned on its side, for a barcode running down a margin. */
  rotatedImage(buf: Buffer | null, x: number, y: number, w: number, h: number): void {
    if (!buf) return;
    this.doc.save();
    this.doc.translate(x * this.s, y * this.s);
    this.doc.rotate(90);
    try {
      this.doc.image(buf, 0, 0, { width: w * this.s, height: h * this.s });
    } catch {
      /* see image() */
    }
    this.doc.restore();
  }

  /**
   * One of the badge marks, from the same 24x24 SVG path the preview renders.
   *
   * Drawing the vector rather than embedding a bitmap keeps the mark sharp on a
   * 203dpi thermal head, where a 12px PNG turns to mush.
   */
  icon(path: string, x: number, y: number, size: number, color = '#000'): void {
    this.doc.save();
    this.doc.translate(x * this.s, y * this.s);
    const k = (size * this.s) / 24;
    this.doc.scale(k);
    try {
      this.doc
        .path(path)
        .lineWidth(2.75)
        .lineCap('round')
        .lineJoin('round')
        .stroke(color);
    } catch {
      // An unparseable path should cost the icon, not the label.
    }
    this.doc.restore();
  }
}
