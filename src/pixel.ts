// Pixel de Meta (Facebook e Instagram) para medir los registros que llegan de los anuncios.
// Solo se carga en la app de clientes nuevos: el proyecto de Vercel define VITE_META_PIXEL
// y tiene el registro abierto. Dipepsa y la demostración no lo cargan.
import { REGISTRO_ABIERTO } from "./entorno";

const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env ?? {};
const PIXEL_ID = (env.VITE_META_PIXEL ?? "").replace(/\D/g, "");

type Fbq = ((...args: unknown[]) => void) & { queue?: unknown[]; loaded?: boolean; version?: string; push?: unknown };
declare global {
  interface Window {
    fbq?: Fbq;
    _fbq?: Fbq;
  }
}

let iniciado = false;

/** Carga el pixel y registra la visita (una sola vez) */
export function iniciarPixel() {
  if (iniciado || !PIXEL_ID || !REGISTRO_ABIERTO || typeof window === "undefined") return;
  iniciado = true;
  if (!window.fbq) {
    const f = function (...args: unknown[]) {
      (f.queue as unknown[]).push(args);
    } as Fbq;
    f.queue = [];
    f.loaded = true;
    f.version = "2.0";
    window.fbq = f;
    window._fbq = f;
    const s = document.createElement("script");
    s.async = true;
    s.src = "https://connect.facebook.net/en_US/fbevents.js";
    document.head.appendChild(s);
  }
  window.fbq("init", PIXEL_ID);
  window.fbq("track", "PageView");
}

/** Evento estándar de Meta, por ejemplo CompleteRegistration cuando se crea la empresa */
export function eventoPixel(nombre: string, datos?: Record<string, unknown>) {
  if (!PIXEL_ID || !REGISTRO_ABIERTO || typeof window === "undefined" || !window.fbq) return;
  window.fbq("track", nombre, datos ?? {});
}
