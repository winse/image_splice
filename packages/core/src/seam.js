/**
 * Renders configurable splice seam indicators (none, solid, jagged, dashed)
 * onto a 2D CanvasRenderingContext2D.
 */
export function drawSeam(ctx, { axis, pos, span, gapSize, style, color = "#64748b", bgColor = "#ffffff" }) {
  if (!ctx || style === "none" || gapSize <= 0) return;

  ctx.save();
  if (style === "solid") {
    ctx.fillStyle = color;
    if (axis === "y") {
      ctx.fillRect(0, pos, span, gapSize);
    } else {
      ctx.fillRect(pos, 0, gapSize, span);
    }
  } else if (style === "dashed") {
    ctx.fillStyle = bgColor;
    if (axis === "y") {
      ctx.fillRect(0, pos, span, gapSize);
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.5;
      ctx.setLineDash([8, 6]);
      ctx.beginPath();
      ctx.moveTo(0, pos + gapSize / 2);
      ctx.lineTo(span, pos + gapSize / 2);
      ctx.stroke();
    } else {
      ctx.fillRect(pos, 0, gapSize, span);
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.5;
      ctx.setLineDash([8, 6]);
      ctx.beginPath();
      ctx.moveTo(pos + gapSize / 2, 0);
      ctx.lineTo(pos + gapSize / 2, span);
      ctx.stroke();
    }
  } else if (style === "jagged") {
    ctx.fillStyle = bgColor;
    const step = 10;
    const amp = Math.max(2, gapSize / 2 - 1);
    if (axis === "y") {
      ctx.fillRect(0, pos, span, gapSize);
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.25;
      const drawZigzag = (baseY) => {
        ctx.beginPath();
        ctx.moveTo(0, baseY);
        for (let x = 0; x <= span + step; x += step) {
          ctx.lineTo(x + step / 2, baseY + amp);
          ctx.lineTo(x + step, baseY);
        }
        ctx.stroke();
      };
      drawZigzag(pos + 1);
      drawZigzag(pos + gapSize - amp - 1);
    } else {
      ctx.fillRect(pos, 0, gapSize, span);
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.25;
      const drawZigzag = (baseX) => {
        ctx.beginPath();
        ctx.moveTo(baseX, 0);
        for (let y = 0; y <= span + step; y += step) {
          ctx.lineTo(baseX + amp, y + step / 2);
          ctx.lineTo(baseX, y + step);
        }
        ctx.stroke();
      };
      drawZigzag(pos + 1);
      drawZigzag(pos + gapSize - amp - 1);
    }
  }
  ctx.restore();
}
