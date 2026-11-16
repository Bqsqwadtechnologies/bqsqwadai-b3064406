import { useEffect, useRef } from "react";
import type { CSSProperties } from "react";
import logo from "@/assets/bq-logo.png";

/** Keeps the official artwork and removes only its edge-connected dark matte. */
export function TransparentLogo({
  width = 128,
  height = 128,
  className,
  alt = "BQ Sqwad AI logo",
  style,
  src,
  onReady,
}: {
  width?: number;
  height?: number;
  className?: string;
  alt?: string;
  style?: CSSProperties;
  src?: string;
  onReady?: (dataUrl: string) => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const imageSource = src || logo;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let cancelled = false;
    const image = new Image();
    image.decoding = "async";
    image.onload = () => {
      if (cancelled) return;
      // Keep the source resolution for clean exports, but never let it control
      // the rendered layout size. CSS dimensions below remain width × height.
      const w = image.naturalWidth || width;
      const h = image.naturalHeight || height;
      canvas.width = w;
      canvas.height = h;
      const context = canvas.getContext("2d", { willReadFrequently: true });
      if (!context) return;
      context.clearRect(0, 0, w, h);
      context.drawImage(image, 0, 0, w, h);
      let frame: ImageData;
      try {
        frame = context.getImageData(0, 0, w, h);
      } catch {
        // Cross-origin uploads without canvas permission still render normally.
        return;
      }
      const pixels = frame.data;
      const visited = new Uint8Array(w * h);
      const stack = new Int32Array(w * h);
      let top = 0;

      const isMatte = (index: number) => {
        const offset = index * 4;
        const r = pixels[offset], g = pixels[offset + 1], b = pixels[offset + 2];
        return (r + g + b) / 3 < 76 && Math.max(r, g, b) - Math.min(r, g, b) < 42;
      };
      const seed = (index: number) => {
        if (!visited[index] && isMatte(index)) {
          visited[index] = 1;
          stack[top++] = index;
        }
      };

      for (let x = 0; x < w; x += 1) {
        seed(x);
        seed((h - 1) * w + x);
      }
      for (let y = 1; y < h - 1; y += 1) {
        seed(y * w);
        seed(y * w + w - 1);
      }
      while (top > 0) {
        const index = stack[--top];
        const x = index % w, y = Math.floor(index / w);
        if (x > 0) seed(index - 1);
        if (x + 1 < w) seed(index + 1);
        if (y > 0) seed(index - w);
        if (y + 1 < h) seed(index + w);
      }
      for (let index = 0; index < visited.length; index += 1) {
        if (visited[index]) pixels[index * 4 + 3] = 0;
      }
      for (let y = 1; y < h - 1; y += 1) {
        for (let x = 1; x < w - 1; x += 1) {
          const index = y * w + x;
          if (visited[index]) continue;
          if (!(visited[index - 1] || visited[index + 1] || visited[index - w] || visited[index + w])) continue;
          const offset = index * 4;
          const r = pixels[offset], g = pixels[offset + 1], b = pixels[offset + 2];
          const luminance = (r + g + b) / 3;
          if (luminance < 118 && Math.max(r, g, b) - Math.min(r, g, b) < 48) {
            pixels[offset + 3] = Math.min(pixels[offset + 3], Math.round((luminance / 118) * 210));
          }
        }
      }
      context.putImageData(frame, 0, 0);
      onReady?.(canvas.toDataURL("image/png"));
    };
    image.src = imageSource;
    return () => {
      cancelled = true;
      image.onload = null;
    };
  }, [width, height, imageSource, onReady]);

  return (
    <canvas
      ref={canvasRef}
      width={width}
      height={height}
      role={alt ? "img" : undefined}
      aria-label={alt || undefined}
      aria-hidden={alt ? undefined : true}
      className={className}
      style={{
        ...style,
        display: "block",
        background: "transparent",
        width: `${width}px`,
        height: `${height}px`,
        maxWidth: `${width}px`,
        maxHeight: `${height}px`,
        objectFit: "contain",
        flex: "0 0 auto",
      }}
    />
  );
}
