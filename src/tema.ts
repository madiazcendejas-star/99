// Colores de la interfaz por empresa. La app usa variables CSS (--marca, --marca-oscuro,
// --marca-acento, --marca-suave) en lugar de colores fijos; aquí se calculan y se aplican.

export type Tema = { marca: string; oscuro: string; acento: string; suave: string };

export const COLOR_99 = "#2f7468";

/** Combinaciones listas: el color principal y sus compañeros, ya revisados para que se lean bien */
export const TEMAS: { nombre: string; marca: string; oscuro: string; acento: string }[] = [
  { nombre: "Verde 99", marca: "#2f7468", oscuro: "#183b36", acento: "#b8f34a" },
  { nombre: "Azul", marca: "#1d5fa8", oscuro: "#0f2a4a", acento: "#8fd0ff" },
  { nombre: "Marino y oro", marca: "#24477a", oscuro: "#111f38", acento: "#f2c14e" },
  { nombre: "Turquesa", marca: "#0f7480", oscuro: "#0b2e33", acento: "#9cf0e6" },
  { nombre: "Rojo", marca: "#b3362f", oscuro: "#3d1412", acento: "#ffc2b8" },
  { nombre: "Naranja", marca: "#b0500f", oscuro: "#3a1c08", acento: "#ffd08a" },
  { nombre: "Vino", marca: "#8a2d4b", oscuro: "#2e0f19", acento: "#f5b8cc" },
  { nombre: "Morado", marca: "#6a3fa0", oscuro: "#26133d", acento: "#dcc0ff" },
  { nombre: "Grafito", marca: "#3f4a56", oscuro: "#1c2229", acento: "#a9e5ff" },
];

const HEX = /^#?([0-9a-f]{6})$/i;
export const esHex = (v: string) => HEX.test((v ?? "").trim());
const norm = (v: string) => `#${(v ?? "").trim().replace(/^#/, "").toLowerCase()}`;

function rgb(hex: string): [number, number, number] {
  const n = parseInt(norm(hex).slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
const aHex = (r: number, g: number, b: number) =>
  `#${[r, g, b].map((x) => Math.round(Math.min(255, Math.max(0, x))).toString(16).padStart(2, "0")).join("")}`;

function aHsl(hex: string): [number, number, number] {
  const [r, g, b] = rgb(hex).map((x) => x / 255);
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, s, l];
}
function deHsl(h: number, s: number, l: number): string {
  const k = (n: number) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return aHex(f(0) * 255, f(8) * 255, f(4) * 255);
}

function luminancia(hex: string) {
  const c = rgb(hex).map((x) => {
    const v = x / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}
/** Contraste WCAG entre dos colores (1 a 21) */
export function contraste(a: string, b: string) {
  const [x, y] = [luminancia(a), luminancia(b)].sort((m, n) => n - m);
  return (x + 0.05) / (y + 0.05);
}

/** Arma el tema completo a partir de un color. Si es una combinación lista, usa sus compañeros. */
export function temaDe(color?: string): Tema {
  const base = color && esHex(color) ? norm(color) : COLOR_99;
  const lista = TEMAS.find((t) => t.marca === base);
  const [h, s0] = aHsl(base);
  const s = Math.min(s0, 0.75);
  // Color principal: oscurece hasta que el texto blanco se lea bien (contraste AA de 4.5)
  let [, , l] = aHsl(base);
  let marca = base;
  while (contraste(marca, "#ffffff") < 4.5 && l > 0.08) {
    l -= 0.02;
    marca = deHsl(h, s0, l);
  }
  const suave = deHsl(h, Math.min(s, 0.35), 0.95);
  if (lista) return { marca, oscuro: lista.oscuro, acento: lista.acento, suave };
  return { marca, oscuro: deHsl(h, Math.min(s, 0.6), 0.15), acento: deHsl(h, Math.max(0.6, s), 0.8), suave };
}

const CLAVE = "99erp.tema";

/** Aplica el tema a toda la app; `recordar` lo guarda para el próximo arranque (evita el parpadeo) */
export function aplicarTema(color?: string, recordar = true) {
  if (typeof document === "undefined") return;
  const t = temaDe(color);
  const r = document.documentElement.style;
  r.setProperty("--marca", t.marca);
  r.setProperty("--marca-oscuro", t.oscuro);
  r.setProperty("--marca-acento", t.acento);
  r.setProperty("--marca-suave", t.suave);
  r.setProperty("--marca-texto-acento", t.oscuro);
  if (recordar) {
    try {
      localStorage.setItem(CLAVE, color && esHex(color) ? norm(color) : "");
    } catch {
      /* sin almacenamiento: no pasa nada */
    }
  }
}

/** El último color guardado de la empresa (para el arranque y para deshacer la vista previa) */
export function temaGuardado(): string {
  try {
    return localStorage.getItem(CLAVE) ?? "";
  } catch {
    return "";
  }
}
