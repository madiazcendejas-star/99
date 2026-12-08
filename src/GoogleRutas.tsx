// Rutas con Google Maps: mapa real, km y tiempo por calle (con tráfico), orden óptimo de paradas y casetas.
// Usa la clave de Google de la empresa (Configuración → Políticas → Rutas y camionetas).
import { useEffect, useRef } from "react";
import type { Fuel, Vehicle } from "./config";

/* eslint-disable @typescript-eslint/no-explicit-any */
declare global {
  interface Window {
    google?: any;
    __99MapsListo?: () => void;
  }
}

export type Punto = { lat: number; lng: number };
export type Parada = Punto & { id: string; nombre: string };
export type ResultadoRuta = {
  km: number;
  minutos: number;
  /** Ids de las paradas en el orden que propone Google */
  orden: string[];
  /** Tramos en orden: almacén → 1, 1 → 2, …, última → almacén */
  tramos: { km: number; minutos: number }[];
  /** Costo de casetas en pesos; null si hay casetas pero Google no conoce su precio; 0 si no hay */
  casetas: number | null;
  polyline?: string;
};

// ---------- Cargar el mapa (una sola vez por página) ----------
let cargando: Promise<any> | null = null;
let claveCargada = "";
export function cargarGoogleMaps(clave: string): Promise<any> {
  if (window.google?.maps && claveCargada === clave) return Promise.resolve(window.google);
  if (cargando && claveCargada === clave) return cargando;
  claveCargada = clave;
  cargando = new Promise((resolve, reject) => {
    window.__99MapsListo = () => resolve(window.google);
    const s = document.createElement("script");
    s.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(clave)}&libraries=geometry&language=es&region=MX&callback=__99MapsListo`;
    s.async = true;
    s.onerror = () => {
      cargando = null;
      reject(new Error("No se pudo cargar Google Maps"));
    };
    document.head.appendChild(s);
  });
  return cargando;
}

// ---------- Calcular la ruta (Routes API) ----------
const cache = new Map<string, ResultadoRuta>();
const latLng = (p: Punto) => ({ location: { latLng: { latitude: p.lat, longitude: p.lng } } });

export async function calcularRuta(clave: string, almacen: Punto, paradas: Parada[], combustible: Fuel = "Magna"): Promise<ResultadoRuta> {
  const llave = JSON.stringify([almacen, paradas.map((p) => [p.id, p.lat, p.lng]), combustible]);
  const guardado = cache.get(llave);
  if (guardado) return guardado;
  const res = await fetch("https://routes.googleapis.com/directions/v2:computeRoutes", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Goog-Api-Key": clave,
      "X-Goog-FieldMask":
        "routes.distanceMeters,routes.duration,routes.polyline.encodedPolyline,routes.optimizedIntermediateWaypointIndex,routes.legs.distanceMeters,routes.legs.duration,routes.travelAdvisory.tollInfo",
    },
    body: JSON.stringify({
      origin: latLng(almacen),
      destination: latLng(almacen),
      intermediates: paradas.map(latLng),
      travelMode: "DRIVE",
      routingPreference: "TRAFFIC_AWARE",
      optimizeWaypointOrder: paradas.length > 1,
      extraComputations: ["TOLLS"],
      routeModifiers: { vehicleInfo: { emissionType: combustible === "Diésel" ? "DIESEL" : "GASOLINE" } },
      languageCode: "es-MX",
      units: "METRIC",
    }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.error?.message || `Google respondió ${res.status}`);
  const r = data.routes?.[0];
  if (!r) throw new Error("Google no encontró una ruta para esas ubicaciones");
  const seg = (d?: string) => Math.round((Number(String(d ?? "0s").replace("s", "")) || 0) / 60);
  const indices: number[] = r.optimizedIntermediateWaypointIndex?.length ? r.optimizedIntermediateWaypointIndex : paradas.map((_, i) => i);
  const toll = r.travelAdvisory?.tollInfo;
  const precio = toll?.estimatedPrice?.find((p: any) => p.currencyCode === "MXN") ?? toll?.estimatedPrice?.[0];
  const resultado: ResultadoRuta = {
    km: Math.round((r.distanceMeters ?? 0) / 100) / 10,
    minutos: seg(r.duration),
    orden: indices.map((i) => paradas[i].id),
    tramos: (r.legs ?? []).map((l: any) => ({ km: Math.round((l.distanceMeters ?? 0) / 100) / 10, minutos: seg(l.duration) })),
    casetas: toll ? (precio ? Number(precio.units ?? 0) + Number(precio.nanos ?? 0) / 1e9 : null) : 0,
    polyline: r.polyline?.encodedPolyline,
  };
  cache.set(llave, resultado);
  return resultado;
}

// ---------- Evaluar si la ruta conviene ----------
export type Evaluacion = {
  nivel: "verde" | "amarillo" | "rojo";
  titulo: string;
  mensajes: string[];
  litros: number;
  combustible: number;
  casetas: number | null;
  costo: number;
  pctValor: number | null;
  horas: number;
};
const MIN_POR_PARADA = 15;
const money = (n: number) => n.toLocaleString("es-MX", { style: "currency", currency: "MXN", maximumFractionDigits: 0 });

export function evaluarRuta(
  r: ResultadoRuta,
  paradas: Parada[],
  opciones: { vehiculo?: Vehicle; precioLitro?: number; valorEntregado: number },
): Evaluacion {
  const rendimiento = opciones.vehiculo?.kmPerLiter || 0;
  const litros = rendimiento ? r.km / rendimiento : 0;
  const combustible = litros * (opciones.precioLitro || 0);
  const costo = combustible + (r.casetas ?? 0);
  const pctValor = opciones.valorEntregado > 0 && costo > 0 ? (costo / opciones.valorEntregado) * 100 : null;
  const horas = (r.minutos + paradas.length * MIN_POR_PARADA) / 60;
  const mensajes: string[] = [];
  let puntos = 0;

  // Parada que más alarga la ruta: lo que se ahorra si se quita (aprox. con los tramos de Google)
  if (r.orden.length >= 2 && r.tramos.length === r.orden.length + 1) {
    let peor = { id: "", ahorro: 0 };
    r.orden.forEach((id, i) => {
      const entra = r.tramos[i].km;
      const sale = r.tramos[i + 1].km;
      const directo = Math.min(entra + sale, Math.abs(entra - sale) * 1.2 + 1);
      const ahorro = entra + sale - directo;
      if (ahorro > peor.ahorro) peor = { id, ahorro };
    });
    if (peor.id && (peor.ahorro > 25 || peor.ahorro > r.km * 0.35)) {
      const p = paradas.find((x) => x.id === peor.id);
      const pesos = rendimiento && opciones.precioLitro ? ` y unos ${money((peor.ahorro / rendimiento) * opciones.precioLitro)} de combustible` : "";
      mensajes.push(`${p?.nombre ?? "Una parada"} queda lejos del resto: sin ella la ruta se acorta unos ${Math.round(peor.ahorro)} km${pesos}. Considera mandarla en otra ruta.`);
      puntos += 1;
    }
  }
  if (horas > 9) {
    mensajes.push(`La ruta tomaría unas ${horas.toFixed(1)} h con las entregas: rebasa una jornada. Divídela en dos.`);
    puntos += 2;
  } else if (horas > 7) {
    mensajes.push(`Ruta larga: unas ${horas.toFixed(1)} h con las entregas.`);
    puntos += 1;
  }
  if (pctValor !== null) {
    if (pctValor > 12) {
      mensajes.push(`El costo de la ruta (${money(costo)}) es el ${pctValor.toFixed(1)}% de lo que se entrega: no conviene así. Junta más entregas de la zona o cámbiala de día.`);
      puntos += 2;
    } else if (pctValor > 6) {
      mensajes.push(`El costo de la ruta es el ${pctValor.toFixed(1)}% de lo que se entrega.`);
      puntos += 1;
    }
  }
  if (r.casetas === null) mensajes.push("La ruta pasa por casetas cuyo precio Google no conoce: confírmalo con el chofer.");
  if (!rendimiento) mensajes.push("Elige una camioneta (con su rendimiento) para calcular el combustible.");
  else if (!opciones.precioLitro) mensajes.push("Captura el precio del litro en Configuración → Políticas para calcular el combustible.");

  const nivel = puntos >= 2 ? "rojo" : puntos === 1 ? "amarillo" : "verde";
  return {
    nivel,
    titulo: nivel === "verde" ? "La ruta conviene" : nivel === "amarillo" ? "Revisa la ruta" : "La ruta no conviene así",
    mensajes,
    litros,
    combustible,
    casetas: r.casetas,
    costo,
    pctValor,
    horas,
  };
}

// ---------- Mapa ----------
export function MapaRuta({ clave, almacen, paradas, polyline, onError }: { clave: string; almacen: Punto; paradas: Parada[]; polyline?: string; onError?: (m: string) => void }) {
  const caja = useRef<HTMLDivElement>(null);
  const mapa = useRef<any>(null);
  const capas = useRef<any[]>([]);

  useEffect(() => {
    let vivo = true;
    cargarGoogleMaps(clave)
      .then((g) => {
        if (!vivo || !caja.current) return;
        if (!mapa.current) mapa.current = new g.maps.Map(caja.current, { center: almacen, zoom: 12, mapTypeControl: false, streetViewControl: false, fullscreenControl: true });
        capas.current.forEach((c) => c.setMap(null));
        capas.current = [];
        const limites = new g.maps.LatLngBounds();
        const almacenMarca = new g.maps.Marker({
          position: almacen,
          map: mapa.current,
          title: "Almacén",
          icon: { path: g.maps.SymbolPath.CIRCLE, scale: 9, fillColor: "#183b36", fillOpacity: 1, strokeColor: "#b8f34a", strokeWeight: 3 },
        });
        capas.current.push(almacenMarca);
        limites.extend(almacen);
        paradas.forEach((p, i) => {
          capas.current.push(
            new g.maps.Marker({ position: p, map: mapa.current, title: `${i + 1}. ${p.nombre}`, label: { text: String(i + 1), color: "#ffffff", fontSize: "11px", fontWeight: "700" } }),
          );
          limites.extend(p);
        });
        if (polyline && g.maps.geometry?.encoding) {
          capas.current.push(new g.maps.Polyline({ path: g.maps.geometry.encoding.decodePath(polyline), map: mapa.current, strokeColor: "#2f7468", strokeOpacity: 0.9, strokeWeight: 4 }));
        }
        if (paradas.length) mapa.current.fitBounds(limites, 40);
        else mapa.current.setCenter(almacen);
      })
      .catch((e) => onError?.(e instanceof Error ? e.message : "No se pudo cargar el mapa"));
    return () => {
      vivo = false;
    };
  }, [clave, almacen.lat, almacen.lng, JSON.stringify(paradas.map((p) => [p.id, p.lat, p.lng])), polyline]);

  return <div ref={caja} className="h-72 w-full rounded-xl bg-[#f3f7f6]" />;
}
