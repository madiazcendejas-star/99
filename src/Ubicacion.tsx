// Ubicaciones (almacén y clientes) para planear rutas.
// Se capturan pegando un link de Google Maps o las coordenadas ("19.4326, -99.1332").
import { useState } from "react";
import { CircleCheck, ExternalLink, MapPin, TriangleAlert } from "lucide-react";

export type Ubicacion = { lat: number; lng: number };

const valida = (lat: number, lng: number) => Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && !(lat === 0 && lng === 0);
const redondear = (n: number) => Math.round(n * 1e6) / 1e6;

/** Saca las coordenadas de un link de Google Maps o de un texto "lat, lng". "corto": link acortado que hay que abrir. */
export function leerUbicacion(texto: string): Ubicacion | "corto" | null {
  const t = decodeURIComponent(texto.trim());
  if (!t) return null;
  if (/maps\.app\.goo\.gl|goo\.gl\/maps|g\.co\/kgs/i.test(t)) return "corto";
  const patrones = [
    /!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/, // ubicación exacta del lugar
    /[?&](?:q|query|ll|destination|daddr|center)=(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)/,
    /@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/, // centro del mapa
    /^\s*\(?(-?\d{1,2}(?:\.\d+)?)\s*[, ]\s*(-?\d{1,3}(?:\.\d+)?)\)?\s*$/, // coordenadas sueltas
  ];
  for (const p of patrones) {
    const m = p.exec(t);
    if (m) {
      const lat = Number(m[1]);
      const lng = Number(m[2]);
      if (valida(lat, lng)) return { lat: redondear(lat), lng: redondear(lng) };
    }
  }
  return null;
}

export const linkMaps = (u: Ubicacion) => `https://www.google.com/maps?q=${u.lat},${u.lng}`;
export const textoUbicacion = (u: Ubicacion) => `${u.lat.toFixed(6)}, ${u.lng.toFixed(6)}`;

/** Campo para capturar una ubicación: link de Google Maps o coordenadas */
export function UbicacionInput({ value, onChange, placeholder }: { value?: Ubicacion; onChange: (u?: Ubicacion) => void; placeholder?: string }) {
  const [texto, setTexto] = useState("");
  const [aviso, setAviso] = useState<"" | "corto" | "invalido">("");

  const aplicar = (t: string) => {
    setTexto(t);
    if (!t.trim()) return setAviso("");
    const r = leerUbicacion(t);
    if (r === "corto") return setAviso("corto");
    if (!r) return setAviso("invalido");
    setAviso("");
    setTexto("");
    onChange(r);
  };

  return (
    <div className="space-y-1.5">
      {value ? (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-[#cfe3dd] bg-[#f2f8f6] px-3 py-2 text-xs text-[#235f55]">
          <CircleCheck size={14} />
          <span className="font-mono">{textoUbicacion(value)}</span>
          <a href={linkMaps(value)} target="_blank" rel="noreferrer" className="flex items-center gap-1 font-semibold underline">
            Ver en Google Maps <ExternalLink size={11} />
          </a>
          <button type="button" className="ml-auto text-[11px] font-semibold text-[#c9664f] hover:underline" onClick={() => onChange(undefined)}>
            Quitar
          </button>
        </div>
      ) : (
        <div className="relative">
          <MapPin size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            value={texto}
            onChange={(e) => aplicar(e.target.value)}
            className="form-input pl-8"
            placeholder={placeholder ?? "Pega el link de Google Maps o las coordenadas"}
            aria-label="Ubicación"
          />
        </div>
      )}
      {aviso === "corto" && (
        <p className="flex gap-1.5 text-[11px] text-[#9a4a35]">
          <TriangleAlert size={13} className="mt-0.5 shrink-0" />
          <span>
            Es un link corto (maps.app.goo.gl) y no trae las coordenadas. Ábrelo y copia las coordenadas: en la computadora, clic derecho sobre el punto y clic en los números
            que salen hasta arriba; en el celular, deja presionado el punto y copia los números del buscador. Pégalos aquí.
          </span>
        </p>
      )}
      {aviso === "invalido" && (
        <p className="text-[11px] text-[#9a4a35]">No encontré coordenadas. Pega un link completo de Google Maps o algo como 19.432608, -99.133209.</p>
      )}
    </div>
  );
}
