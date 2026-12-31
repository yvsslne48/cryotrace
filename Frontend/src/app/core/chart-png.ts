import { Chart, ChartOptions, LegendItem } from 'chart.js';

export interface ChartPngOptions {
  title: string;
  subtitle: string;
  background: string;
  text: string;
  muted: string;
  /** Remplace la légende par défaut (ex. barres colorées selon leur valeur). */
  legend?: LegendItem[];
}

const WIDTH = 1200;
const HEIGHT = 600;

/**
 * Redessine un graphique hors écran, avec son titre, sa période et sa légende.
 * L'image a toujours la même taille (2400 × 1200 px), quel que soit l'écran.
 */
export function chartToPngCanvas(source: Chart, o: ChartPngOptions): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const font = (size: number, weight: number) => ({ family: 'Inter, sans-serif', size, weight });
  const base = source.config.options as ChartOptions;
  // Texte et traits agrandis : l'image est plus large que la carte à l'écran.
  const scales = Object.fromEntries(
    Object.entries(base.scales ?? {}).map(([id, s]) => [
      id,
      { ...s, ticks: { ...s?.ticks, font: font(15, 400) } },
    ]),
  );
  // Une série vide (prévision masquée) ne doit pas figurer dans la légende.
  const datasets = source.data.datasets
    .filter((d) => d.data.some((v) => v !== null))
    .map((d) => ({
      ...d,
      data: [...d.data],
      ...(typeof d.borderWidth === 'number' ? { borderWidth: d.borderWidth * 1.5 } : {}),
      ...('barThickness' in d ? { barThickness: 56 } : {}),
    }));

  const copy = new Chart(canvas, {
    type: (source.config as { type: 'line' | 'bar' }).type,
    data: {
      labels: [...(source.data.labels ?? [])],
      datasets,
    },
    options: {
      ...base,
      scales,
      animation: false,
      responsive: false,
      devicePixelRatio: 2,
      events: [],
      layout: { padding: 32 },
      plugins: {
        tooltip: { enabled: false },
        title: {
          display: true,
          text: o.title,
          align: 'start',
          color: o.text,
          font: font(24, 600),
          padding: { bottom: 4 },
        },
        subtitle: {
          display: true,
          text: o.subtitle,
          align: 'start',
          color: o.muted,
          font: font(15, 400),
          padding: { bottom: 14 },
        },
        legend: {
          display: true,
          position: 'bottom',
          align: 'start',
          labels: {
            color: o.muted,
            font: font(15, 400),
            usePointStyle: true,
            pointStyle: 'line',
            pointStyleWidth: 28,
            padding: 18,
            ...(o.legend ? { generateLabels: () => o.legend! } : {}),
          },
        },
      },
    } as ChartOptions,
    plugins: [
      {
        id: 'pngBackground',
        beforeDraw: ({ ctx, width, height }) => {
          ctx.save();
          ctx.fillStyle = o.background;
          ctx.fillRect(0, 0, width, height);
          ctx.restore();
        },
      },
    ],
  });

  // destroy() efface le canevas : on garde une copie de l'image.
  const image = document.createElement('canvas');
  image.width = canvas.width;
  image.height = canvas.height;
  image.getContext('2d')!.drawImage(canvas, 0, 0);
  copy.destroy();
  return image;
}

export function downloadCanvas(canvas: HTMLCanvasElement, filename: string): void {
  canvas.toBlob((blob) => {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  }, 'image/png');
}
