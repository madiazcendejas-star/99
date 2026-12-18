// Autorizaciones del administrador para cancelar notas de venta, órdenes de surtido y cotizaciones.
// Un administrador cancela directo (con motivo). Cualquier otro perfil pide autorización: a los
// administradores les aparece en la campana de 99 un código de 6 dígitos; se lo dictan a quien lo
// pidió y con ese código se completa la cancelación.
import { useEffect, useState } from "react";
import { LIVE } from "./entorno";
import { empresaActual } from "./guardar";
import { rpc } from "./supabase";

export type Solicitud = { id: string; accion: string; folio: string; motivo: string; solicitante: string; codigo: string; creadoEn: string };
type Resultado = "ok" | "incorrecto" | "rechazada" | "vencida";

// ---------- Modo demostración: las solicitudes viven en la memoria del navegador ----------
const demo: (Solicitud & { estado: "Pendiente" | "Usada" | "Rechazada"; intentos: number })[] = [];
const oyentes = new Set<() => void>();
const avisar = () => oyentes.forEach((f) => f());

export async function solicitarAutorizacion(accion: string, folio: string, motivo: string, nombre: string): Promise<string> {
  if (LIVE) return rpc<string>("solicitar_autorizacion", { p_empresa: empresaActual(), p_accion: accion, p_folio: folio, p_motivo: motivo, p_nombre: nombre });
  const s = {
    id: `aut-${Date.now()}`,
    accion,
    folio,
    motivo,
    solicitante: nombre,
    codigo: String(Math.floor(Math.random() * 1_000_000)).padStart(6, "0"),
    creadoEn: new Date().toISOString(),
    estado: "Pendiente" as const,
    intentos: 0,
  };
  demo.unshift(s);
  avisar();
  return s.id;
}

export async function usarAutorizacion(id: string, codigo: string): Promise<Resultado> {
  if (LIVE) return rpc<Resultado>("usar_autorizacion", { p_id: id, p_codigo: codigo.trim() });
  const s = demo.find((x) => x.id === id);
  if (!s) return "vencida";
  if (s.estado === "Rechazada") return "rechazada";
  if (s.estado === "Usada") return "vencida";
  if (s.codigo === codigo.trim()) {
    s.estado = "Usada";
    avisar();
    return "ok";
  }
  s.intentos += 1;
  if (s.intentos >= 5) s.estado = "Rechazada";
  avisar();
  return "incorrecto";
}

export async function autorizacionesPendientes(): Promise<Solicitud[]> {
  if (LIVE) {
    const filas = await rpc<{ id: string; accion: string; folio: string; motivo: string; solicitante_nombre: string; codigo: string; creado_en: string }[]>(
      "autorizaciones_pendientes",
      { p_empresa: empresaActual() },
    );
    return (filas ?? []).map((f) => ({ id: f.id, accion: f.accion, folio: f.folio, motivo: f.motivo, solicitante: f.solicitante_nombre, codigo: f.codigo, creadoEn: f.creado_en }));
  }
  return demo.filter((s) => s.estado === "Pendiente");
}

export async function rechazarAutorizacion(id: string, nombre: string) {
  if (LIVE) return void (await rpc("rechazar_autorizacion", { p_id: id, p_nombre: nombre }));
  const s = demo.find((x) => x.id === id);
  if (s) s.estado = "Rechazada";
  avisar();
}

/** Para administradores: solicitudes pendientes (se revisan cada 15 s en modo conectado) */
export function useSolicitudesPendientes(activo: boolean) {
  const [lista, setLista] = useState<Solicitud[]>([]);
  useEffect(() => {
    if (!activo) return setLista([]);
    let vivo = true;
    const cargar = () =>
      autorizacionesPendientes()
        .then((l) => vivo && setLista(l))
        .catch(() => undefined);
    void cargar();
    oyentes.add(cargar);
    const t = LIVE ? window.setInterval(cargar, 15_000) : undefined;
    return () => {
      vivo = false;
      oyentes.delete(cargar);
      if (t) window.clearInterval(t);
    };
  }, [activo]);
  return { lista, recargar: () => autorizacionesPendientes().then(setLista).catch(() => undefined) };
}

const hace = (iso: string) => {
  const min = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60_000));
  return min < 1 ? "ahora" : min < 60 ? `hace ${min} min` : `hace ${Math.round(min / 60)} h`;
};

/** Lista de solicitudes con su código, para la campana del administrador */
export function AvisosAutorizacion({ lista, admin, onCambio }: { lista: Solicitud[]; admin: string; onCambio: () => void }) {
  if (!lista.length) return null;
  return (
    <>
      {lista.map((s) => (
        <div key={s.id} className="border-t border-slate-100 bg-[#fffaf0] px-4 py-3 text-xs text-slate-600">
          <strong className="block text-slate-800">
            {s.solicitante} pide: {s.accion} {s.folio}
          </strong>
          <span className="block">Motivo: {s.motivo}</span>
          <span className="mt-2 flex items-center justify-between gap-2">
            <span>
              Código:{" "}
              <span className="rounded bg-[var(--marca-oscuro)] px-2 py-0.5 font-mono text-sm font-bold tracking-widest text-[var(--marca-acento)]">{s.codigo}</span>
            </span>
            <span className="text-[10px] text-slate-400">{hace(s.creadoEn)}</span>
          </span>
          <span className="mt-1 block text-[10px] text-slate-400">Si estás de acuerdo, dicta el código a {s.solicitante}.</span>
          <button
            className="mt-2 text-[11px] font-semibold text-[#c9664f] hover:underline"
            onClick={() => void rechazarAutorizacion(s.id, admin).then(onCambio)}
          >
            Rechazar solicitud
          </button>
        </div>
      ))}
    </>
  );
}

/**
 * Ventana para cancelar un documento. `bloqueo`: si viene, explica por qué no se puede cancelar.
 * `onConfirm` recibe el motivo y quién autorizó.
 */
export function CancelarDocumento({
  titulo,
  accion,
  folio,
  detalle,
  bloqueo,
  esAdmin,
  usuario,
  onConfirm,
  onClose,
}: {
  titulo: string;
  accion: string;
  folio: string;
  detalle?: string;
  bloqueo?: string;
  esAdmin: boolean;
  usuario: string;
  onConfirm: (motivo: string, autorizo: string) => void;
  onClose: () => void;
}) {
  const [motivo, setMotivo] = useState("");
  const [solicitud, setSolicitud] = useState<string | null>(null);
  const [codigo, setCodigo] = useState("");
  const [error, setError] = useState("");
  const [ocupado, setOcupado] = useState(false);

  const solicitar = async () => {
    if (!motivo.trim()) return setError("Escribe el motivo de la cancelación.");
    if (esAdmin) return onConfirm(motivo.trim(), usuario);
    setOcupado(true);
    setError("");
    try {
      setSolicitud(await solicitarAutorizacion(accion, folio, motivo.trim(), usuario));
    } catch (e) {
      setError(e instanceof Error ? `No se pudo enviar la solicitud: ${e.message}` : "No se pudo enviar la solicitud.");
    } finally {
      setOcupado(false);
    }
  };
  const validar = async () => {
    if (!solicitud) return;
    if (!/^\d{6}$/.test(codigo.trim())) return setError("El código tiene 6 números.");
    setOcupado(true);
    setError("");
    try {
      const r = await usarAutorizacion(solicitud, codigo);
      if (r === "ok") return onConfirm(motivo.trim(), "Administrador (código)");
      setError(
        r === "incorrecto"
          ? "Código incorrecto. Revísalo con el administrador."
          : r === "rechazada"
            ? "El administrador rechazó la solicitud (o hubo demasiados intentos)."
            : "La solicitud ya no es válida. Pide una nueva.",
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo validar el código.");
    } finally {
      setOcupado(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[70] grid place-items-center bg-[#102521]/65 p-4 backdrop-blur-sm">
      <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
        <p className="eyebrow text-[#c9664f]">Cancelación</p>
        <h2 className="mt-1 text-lg font-semibold">{titulo}</h2>
        {detalle && <p className="mt-1 text-xs text-slate-500">{detalle}</p>}

        {bloqueo ? (
          <>
            <p className="mt-4 rounded-xl bg-[#fff4ef] p-3 text-xs text-[#9a4a35]">{bloqueo}</p>
            <div className="mt-5 flex justify-end">
              <button className="secondary-button" onClick={onClose}>
                Entendido
              </button>
            </div>
          </>
        ) : !solicitud ? (
          <>
            <label className="mt-4 block text-xs font-semibold text-slate-600">
              Motivo
              <textarea
                autoFocus
                value={motivo}
                onChange={(e) => setMotivo(e.target.value)}
                rows={3}
                className="mt-1 w-full rounded-xl border border-slate-200 p-3 text-sm outline-none focus:border-[var(--marca)]"
                placeholder="Ej. el cliente ya no lo quiere, se capturó dos veces…"
              />
            </label>
            {!esAdmin && (
              <p className="mt-2 text-[11px] text-slate-500">
                Necesitas autorización de un administrador. Al enviar, le aparecerá un código en su campana de avisos.
              </p>
            )}
            {error && <p className="mt-2 text-xs font-medium text-[#c9664f]">{error}</p>}
            <div className="mt-5 flex justify-end gap-2">
              <button className="secondary-button" onClick={onClose}>
                No cancelar
              </button>
              <button className="primary-button bg-[#c9664f] hover:bg-[#b5573f]" disabled={ocupado} onClick={() => void solicitar()}>
                {esAdmin ? `Cancelar ${folio}` : "Solicitar autorización"}
              </button>
            </div>
          </>
        ) : (
          <>
            <p className="mt-4 rounded-xl bg-[var(--marca-suave)] p-3 text-xs text-[#235f55]">
              Solicitud enviada. Pide al administrador el <strong>código de 6 números</strong> que le apareció en su campana 🔔 y escríbelo aquí.
            </p>
            <input
              autoFocus
              inputMode="numeric"
              maxLength={6}
              value={codigo}
              onChange={(e) => setCodigo(e.target.value.replace(/\D/g, ""))}
              onKeyDown={(e) => e.key === "Enter" && void validar()}
              className="mt-3 w-full rounded-xl border border-slate-200 p-3 text-center font-mono text-2xl tracking-[0.5em] outline-none focus:border-[var(--marca)]"
              placeholder="••••••"
              aria-label="Código de autorización"
            />
            {error && <p className="mt-2 text-xs font-medium text-[#c9664f]">{error}</p>}
            <div className="mt-5 flex justify-end gap-2">
              <button className="secondary-button" onClick={onClose}>
                Cerrar
              </button>
              <button className="primary-button bg-[#c9664f] hover:bg-[#b5573f]" disabled={ocupado} onClick={() => void validar()}>
                Validar y cancelar
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
