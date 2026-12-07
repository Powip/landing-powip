/**
 * Marca de la empresa en el rastreo: solo cambia el aspecto (fondo, color, logo y nombre).
 * Los textos de estado, pagos y claves son los mismos para todas las empresas.
 *
 * Cómo funciona: las clases de Tailwind v4 leen sus colores de variables CSS (`var(--color-purple-500)`).
 * El contenedor `[data-rastreo-brand]` redefine esas variables a partir del color de la empresa, así que la
 * página no cambia su código de colores. Sin marca, la página se ve exactamente como antes.
 */

export type TrackingBrandTheme = "dark" | "light";

export interface TrackingBrand {
  theme: TrackingBrandTheme;
  color: string | null;
  displayName: string | null;
  logoUrl: string | null;
}

/** Persian blue del brandbook de Powip: el color por defecto. */
export const POWIP_ACCENT = "#4c2fb5";
const INK = "#111827";
const WHITE = "#ffffff";
const BLACK = "#000000";
const HEX = /^#[0-9a-f]{6}$/i;

type Rgb = [number, number, number];

function rgb(hex: string): Rgb {
  const value = hex.replace("#", "");
  return [0, 2, 4].map((i) => parseInt(value.slice(i, i + 2), 16)) as Rgb;
}

function toHex([r, g, b]: Rgb): string {
  return `#${[r, g, b].map((c) => Math.round(Math.min(255, Math.max(0, c))).toString(16).padStart(2, "0")).join("")}`;
}

/** Mezcla `amount` (0..1) de `other` sobre `hex`. */
export function mix(hex: string, other: string, amount: number): string {
  const a = rgb(hex);
  const b = rgb(other);
  return toHex([0, 1, 2].map((i) => a[i] + (b[i] - a[i]) * amount) as Rgb);
}

function luminance(hex: string): number {
  const [r, g, b] = rgb(hex).map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Contraste WCAG entre dos colores (1 a 21). */
export function contrastRatio(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** Texto legible sobre un botón del color de la empresa: blanco u oscuro, el que contraste más. */
export function onAccent(accent: string): string {
  return contrastRatio(accent, WHITE) >= contrastRatio(accent, INK) ? WHITE : INK;
}

const LIGHT_STEPS: Array<[number, number]> = [
  [50, 0.92],
  [100, 0.85],
  [200, 0.7],
  [300, 0.5],
  [400, 0.25],
];
const DARK_STEPS: Array<[number, number]> = [
  [600, 0.15],
  [700, 0.3],
  [800, 0.45],
  [900, 0.6],
  [950, 0.75],
];

const DARK_BG = "#0f172a";

/** Acerca `color` a `toward` de a poco hasta que contraste `min` con `background` (colores muy claros u oscuros). */
export function readableOn(color: string, background: string, toward: string, min: number): string {
  let value = color;
  for (let i = 0; i < 20 && contrastRatio(value, background) < min; i += 1) value = mix(value, toward, 0.15);
  return value;
}

/** Escala 50–950 a partir del color de la empresa (500 = su color). */
export function accentScale(accent: string): Record<number, string> {
  const scale: Record<number, string> = { 500: accent };
  for (const [step, amount] of LIGHT_STEPS) scale[step] = mix(accent, WHITE, amount);
  for (const [step, amount] of DARK_STEPS) scale[step] = mix(accent, BLACK, amount);
  return scale;
}

/** Color válido de la empresa, o el de Powip. */
export function brandAccent(brand: Pick<TrackingBrand, "color"> | null | undefined): string {
  return brand?.color && HEX.test(brand.color) ? brand.color.toLowerCase() : POWIP_ACCENT;
}

/**
 * Variables CSS del contenedor. En fondo claro los tonos claros (300, 400…) se usan como texto, así que se
 * oscurecen para que se lean sobre blanco.
 */
export function brandCssVars(brand: TrackingBrand): Record<string, string> {
  const accent = brandAccent(brand);
  const scale = accentScale(accent);
  const light = brand.theme === "light";
  const text = (step: number) => {
    if (step >= 500) return scale[step];
    if (!light) return readableOn(scale[step], DARK_BG, WHITE, 4.5);
    // 400 → acento algo oscuro; 300/200/100 → más oscuro, para texto sobre fondo claro.
    const amount = step === 400 ? 0.1 : step === 300 ? 0.25 : step === 200 ? 0.35 : 0.45;
    return readableOn(mix(accent, BLACK, amount), WHITE, BLACK, step === 400 ? 3 : 4.5);
  };
  const vars: Record<string, string> = {
    "--rb-accent": accent,
    "--rb-on-accent": onAccent(accent),
  };
  for (const step of [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950]) {
    vars[`--color-purple-${step}`] = text(step);
  }
  // El degradado de la línea de tiempo (purple → pink) queda en el mismo color.
  for (const step of [300, 400, 500, 600]) vars[`--color-pink-${step}`] = text(Math.max(300, step - 100));
  if (light) {
    vars.background = `linear-gradient(135deg, #f8fafc 0%, ${mix(accent, WHITE, 0.88)} 50%, #f8fafc 100%)`;
    vars.color = INK;
  }
  return vars;
}

/** Iniciales para cuando la empresa no subió logo. */
export function brandInitials(name: string | null | undefined): string {
  const words = (name ?? "").trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "";
  const letters = words.length === 1 ? words[0].slice(0, 2) : `${words[0][0]}${words[1][0]}`;
  return letters.toUpperCase();
}

/** Marca usable o null (respuesta vieja, campo ausente o datos raros = rastreo de Powip). */
export function readTrackingBrand(raw: unknown): TrackingBrand | null {
  if (!raw || typeof raw !== "object") return null;
  const value = raw as Record<string, unknown>;
  const color = typeof value.color === "string" && HEX.test(value.color) ? value.color.toLowerCase() : null;
  const displayName =
    typeof value.displayName === "string" && value.displayName.trim() ? value.displayName.trim().slice(0, 80) : null;
  const logoUrl =
    typeof value.logoUrl === "string" && /^(https?:)?\/\//.test(value.logoUrl) ? value.logoUrl : null;
  return { theme: value.theme === "light" ? "light" : "dark", color, displayName, logoUrl };
}
