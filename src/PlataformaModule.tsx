// Panel del dueño de 99 ERP: todas las empresas de la plataforma, su plan, su prueba y cuánto usan el sistema.
// Solo muestra la ficha de cada empresa (nunca sus ventas ni sus clientes) y lo cambia la base con
// plataforma_actualizar_empresa, que verifica que quien llama sea el dueño.
import { useEffect, useMemo, useState } from "react";
import { Building2, ChevronRight, MessageCircle, RefreshCw, Search, X } from "lucide-react";
import { rpc } from "./supabase";
import { nombrePlan } from "./Registro";

export type EmpresaPlataforma = {
  id: string;
  nombre: string;
  plan: string;
  activa: boolean;
  prueba_hasta: string | null;
  suspendida_motivo: string | null;
  creado_en: string;
  ultimo_acceso: string | null;
  origen: string;
  ciudad: string | null;
  telefono: string | null;
  correo: string | null;
  registro: { giro?: string; sucursales?: string; fuente?: string } | null;
  notas: string | null;
  admin_nombre: string | null;
  admin_correo: string | null;
  usuarios: number;
  productos: number;
  clientes: number;
  documentos_30d: number;
  ultimo_movimiento: string | null;
};
type Filtro = "Todas" | "En prueba" | "Por vencer" | "Vencidas" | "De pago" | "Suspendidas";
const PLANES = ["prueba", "plan99", "basico", "profesional", "empresarial", "piloto", "cortesia"];
/** Precio al mes sin IVA (MXN) */
export const PRECIO_PLAN: Record<string, number> = { plan99: 85.34 /* $99 con IVA incluido */, basico: 349, profesional: 790, empresarial: 1490 };
const DIA = 86_400_000;

const fecha = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("es-MX", { day: "numeric", month: "short", year: "numeric" }) : "—");
const hace = (iso: string | null) => {
  if (!iso) return "nunca";
  const d = Math.floor((Date.now() - new Date(iso).getTime()) / DIA);
  return d <= 0 ? "hoy" : d === 1 ? "ayer" : `hace ${d} días`;
};
const diasPrueba = (e: EmpresaPlataforma) => (e.plan === "prueba" && e.prueba_hasta ? Math.ceil((new Date(e.prueba_hasta).getTime() - Date.now()) / DIA) : null);
export const estadoEmpresa = (e: EmpresaPlataforma): { texto: string; tono: string } => {
  if (!e.activa) return { texto: "Suspendida", tono: "bg-[#fff0eb] text-[#c9664f]" };
  const d = diasPrueba(e);
  if (d !== null && d <= 0) return { texto: "Prueba vencida", tono: "bg-[#fff0eb] text-[#c9664f]" };
  if (d !== null && d <= 3) return { texto: `Vence en ${d} día${d === 1 ? "" : "s"}`, tono: "bg-[#fff6df] text-[#8a651e]" };
  if (d !== null) return { texto: `Prueba · ${d} días`, tono: "bg-[#eef2ff] text-[#596ca6]" };
  return { texto: nombrePlan[e.plan] ?? e.plan, tono: "bg-[#edf6ef] text-[#2f6a45]" };
};
const coincide = (e: EmpresaPlataforma, f: Filtro) => {
  const d = diasPrueba(e);
  if (f === "Todas") return true;
  if (f === "Suspendidas") return !e.activa;
  if (!e.activa) return false;
  if (f === "En prueba") return d !== null && d > 0;
  if (f === "Por vencer") return d !== null && d > 0 && d <= 3;
  if (f === "Vencidas") return d !== null && d <= 0;
  return e.plan !== "prueba";
};

export default function PlataformaModule({ onToast }: { onToast: (m: string) => void }) {
  const [empresas, setEmpresas] = useState<EmpresaPlataforma[] | null>(null);
  const [error, setError] = useState("");
  const [filtro, setFiltro] = useState<Filtro>("Todas");
  const [busca, setBusca] = useState("");
  const [abierta, setAbierta] = useState<string | null>(null);
  const cargar = () =>
    rpc<EmpresaPlataforma[]>("plataforma_empresas")
      .then((r) => {
        setEmpresas(r);
        setError("");
      })
      .catch((e) => setError(e instanceof Error ? e.message : "No se pudo cargar"));
  useEffect(() => {
    void cargar();
  }, []);
  const lista = useMemo(
    () =>
      (empresas ?? []).filter(
        (e) => coincide(e, filtro) && `${e.nombre} ${e.admin_nombre ?? ""} ${e.admin_correo ?? ""} ${e.ciudad ?? ""}`.toLowerCase().includes(busca.toLowerCase()),
      ),
    [empresas, filtro, busca],
  );
  const cuenta = (f: Filtro) => (empresas ?? []).filter((e) => coincide(e, f)).length;
  const actual = empresas?.find((e) => e.id === abierta) ?? null;

  return (
    <>
      <section className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <p className="eyebrow">Dueño de 99 ERP</p>
          <h1 className="mt-2 text-3xl font-semibold tracking-[-0.04em] sm:text-[38px]">Plataforma</h1>
          <p className="mt-2 text-sm text-slate-500">Empresas que usan 99 ERP, su plan y cuánto usan el sistema. No se muestran sus datos.</p>
        </div>
        <button className="secondary-button bg-white" onClick={() => void cargar()}>
          <RefreshCw size={15} /> Actualizar
        </button>
      </section>

      {error && <p className="mt-6 rounded-xl bg-[#fff0eb] p-4 text-xs text-[#9a4a35]">{error}. ¿Ya corriste la actualización 0005 en esta base?</p>}

      <section className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {(
          [
            ["Empresas", (empresas ?? []).length, "registradas"],
            ["En prueba", cuenta("En prueba"), `${cuenta("Por vencer")} vencen en 3 días o menos`],
            [
              "De pago",
              cuenta("De pago"),
              `$${(empresas ?? []).filter((e) => e.activa).reduce((t, e) => t + (PRECIO_PLAN[e.plan] ?? 0), 0).toLocaleString("es-MX")} al mes + IVA`,
            ],
            ["Por atender", cuenta("Vencidas") + cuenta("Suspendidas"), "pruebas vencidas o suspendidas"],
          ] as const
        ).map(([t, v, d]) => (
          <div key={t} className="panel p-5">
            <p className="text-xs text-slate-500">{t}</p>
            <p className="mt-2 text-2xl font-semibold">{empresas ? v : "…"}</p>
            <p className="mt-1 text-[11px] text-slate-400">{d}</p>
          </div>
        ))}
      </section>

      <section className="panel mt-6 overflow-hidden">
        <div className="flex flex-wrap items-center gap-3 border-b border-slate-100 p-4">
          <div className="flex gap-1 overflow-x-auto rounded-xl bg-slate-100 p-1 text-[11px] font-semibold">
            {(["Todas", "En prueba", "Por vencer", "Vencidas", "De pago", "Suspendidas"] as Filtro[]).map((f) => (
              <button key={f} onClick={() => setFiltro(f)} className={`shrink-0 rounded-lg px-3 py-1.5 ${filtro === f ? "bg-white text-[#285e56] shadow-sm" : "text-slate-400"}`}>
                {f} <span className="ml-1 opacity-60">{cuenta(f)}</span>
              </button>
            ))}
          </div>
          <div className="relative ml-auto w-full sm:w-64">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar empresa, correo o ciudad" className="form-input h-9 pl-9 text-xs" />
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[860px] text-left text-xs">
            <thead>
              <tr className="bg-[#fafcfb] text-[9px] font-semibold uppercase tracking-wider text-slate-400">
                <th className="px-5 py-3">Empresa</th>
                <th className="px-3 py-3">Estado</th>
                <th className="px-3 py-3">Alta</th>
                <th className="px-3 py-3">Último acceso</th>
                <th className="px-3 py-3 text-right">Usuarios</th>
                <th className="px-3 py-3 text-right">Productos</th>
                <th className="px-3 py-3 text-right">Movimientos 30 días</th>
                <th />
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {lista.map((e) => {
                const est = estadoEmpresa(e);
                return (
                  <tr key={e.id} className="cursor-pointer hover:bg-[#fafcfb]" onClick={() => setAbierta(e.id)}>
                    <td className="px-5 py-3">
                      <p className="font-semibold">{e.nombre}</p>
                      <p className="mt-0.5 text-[10px] text-slate-400">
                        {e.admin_nombre ?? "—"} · {e.admin_correo ?? e.correo ?? "sin correo"}
                        {e.ciudad ? ` · ${e.ciudad}` : ""}
                      </p>
                    </td>
                    <td className="px-3 py-3">
                      <span className={`rounded-md px-2 py-1 text-[10px] font-semibold ${est.tono}`}>{est.texto}</span>
                    </td>
                    <td className="px-3 py-3 text-slate-500">{fecha(e.creado_en)}</td>
                    <td className="px-3 py-3 text-slate-500">{hace(e.ultimo_acceso)}</td>
                    <td className="px-3 py-3 text-right">{e.usuarios}</td>
                    <td className="px-3 py-3 text-right">{e.productos}</td>
                    <td className="px-3 py-3 text-right">{e.documentos_30d}</td>
                    <td className="pr-4">
                      <ChevronRight size={15} className="text-slate-300" />
                    </td>
                  </tr>
                );
              })}
              {empresas && !lista.length && (
                <tr>
                  <td colSpan={8} className="p-8 text-center text-slate-400">
                    No hay empresas con ese filtro.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {actual && (
        <FichaEmpresa
          key={actual.id}
          e={actual}
          onClose={() => setAbierta(null)}
          onGuardar={async (cambios, mensaje) => {
            try {
              await rpc("plataforma_actualizar_empresa", { p_empresa: actual.id, ...cambios });
              onToast(mensaje);
              await cargar();
            } catch (err) {
              onToast(err instanceof Error ? err.message : "No se pudo guardar");
            }
          }}
        />
      )}
    </>
  );
}

type Cambios = { p_plan?: string; p_prueba_hasta?: string; p_activa?: boolean; p_motivo?: string; p_notas?: string };

function FichaEmpresa({ e, onClose, onGuardar }: { e: EmpresaPlataforma; onClose: () => void; onGuardar: (c: Cambios, m: string) => Promise<void> }) {
  const [plan, setPlan] = useState(e.plan);
  const [notas, setNotas] = useState(e.notas ?? "");
  const [motivo, setMotivo] = useState("Falta de pago");
  const est = estadoEmpresa(e);
  const d = diasPrueba(e);
  const tel = (e.telefono ?? "").replace(/\D/g, "");
  const wa = tel ? `https://wa.me/${tel.length === 10 ? `52${tel}` : tel}` : "";
  const alargar = (dias: number) => {
    const base = Math.max(Date.now(), e.prueba_hasta ? new Date(e.prueba_hasta).getTime() : 0);
    void onGuardar({ p_plan: "prueba", p_prueba_hasta: new Date(base + dias * DIA).toISOString(), p_activa: true }, `${e.nombre}: prueba extendida ${dias} días`);
  };
  const dato = (t: string, v: React.ReactNode) => (
    <div className="flex justify-between gap-4 py-1.5">
      <span className="text-slate-400">{t}</span>
      <span className="text-right font-medium text-slate-700">{v}</span>
    </div>
  );
  return (
    <>
      <button className="fixed inset-0 z-40 bg-[#102521]/40 backdrop-blur-[2px]" onClick={onClose} aria-label="Cerrar" />
      <aside className="fixed inset-y-0 right-0 z-50 flex w-full max-w-lg flex-col bg-white shadow-2xl">
        <div className="flex items-start justify-between border-b border-slate-100 p-6">
          <div className="flex items-start gap-3">
            <span className="grid size-10 place-items-center rounded-xl bg-[var(--marca-suave)] text-[var(--marca)]">
              <Building2 size={18} />
            </span>
            <div>
              <h2 className="text-lg font-semibold">{e.nombre}</h2>
              <span className={`mt-1 inline-block rounded-md px-2 py-0.5 text-[10px] font-semibold ${est.tono}`}>{est.texto}</span>
              {e.suspendida_motivo && <span className="ml-2 text-[11px] text-[#9a4a35]">{e.suspendida_motivo}</span>}
            </div>
          </div>
          <button className="grid size-8 place-items-center rounded-lg bg-slate-100 text-slate-500" onClick={onClose} aria-label="Cerrar">
            <X size={16} />
          </button>
        </div>
        <div className="flex-1 space-y-6 overflow-y-auto p-6 text-xs">
          <section>
            <p className="eyebrow">Contacto</p>
            <div className="mt-2 divide-y divide-slate-100">
              {dato("Administrador", e.admin_nombre ?? "—")}
              {dato("Correo", e.admin_correo ?? e.correo ?? "—")}
              {dato(
                "WhatsApp",
                wa ? (
                  <a href={wa} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[var(--marca)]">
                    <MessageCircle size={12} /> {e.telefono}
                  </a>
                ) : (
                  "—"
                ),
              )}
              {dato("Ciudad", e.ciudad ?? "—")}
              {dato("Giro · sucursales", `${e.registro?.giro ?? "—"} · ${e.registro?.sucursales ?? "—"}`)}
              {e.registro?.fuente && dato("Llegó por", e.registro.fuente)}
            </div>
          </section>
          <section>
            <p className="eyebrow">Uso</p>
            <div className="mt-2 divide-y divide-slate-100">
              {dato("Alta", `${fecha(e.creado_en)} · ${e.origen === "registro" ? "se registró solo" : "alta manual"}`)}
              {dato("Último acceso", hace(e.ultimo_acceso))}
              {dato("Último movimiento", hace(e.ultimo_movimiento))}
              {dato("Usuarios con acceso", e.usuarios)}
              {dato("Productos · clientes", `${e.productos} · ${e.clientes}`)}
              {dato("Movimientos en 30 días", e.documentos_30d)}
            </div>
          </section>
          <section>
            <p className="eyebrow">Plan</p>
            <div className="mt-2 flex gap-2">
              <select value={plan} onChange={(x) => setPlan(x.target.value)} className="form-input h-9 flex-1">
                {PLANES.map((p) => (
                  <option key={p} value={p}>
                    {nombrePlan[p] ?? p}
                    {PRECIO_PLAN[p] ? ` · $${PRECIO_PLAN[p].toLocaleString("es-MX")} al mes` : ""}
                  </option>
                ))}
              </select>
              <button className="primary-button py-2 text-xs" disabled={plan === e.plan} onClick={() => void onGuardar({ p_plan: plan, p_activa: true }, `${e.nombre}: plan ${nombrePlan[plan] ?? plan}`)}>
                Guardar plan
              </button>
            </div>
            {e.plan === "prueba" && (
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <span className="text-slate-400">Prueba hasta {fecha(e.prueba_hasta)}{d !== null && d > 0 ? ` (${d} días)` : ""}:</span>
                <button className="secondary-button bg-white py-1.5 text-[11px]" onClick={() => alargar(7)}>
                  +7 días
                </button>
                <button className="secondary-button bg-white py-1.5 text-[11px]" onClick={() => alargar(14)}>
                  +14 días
                </button>
              </div>
            )}
          </section>
          <section>
            <p className="eyebrow">Estado de la cuenta</p>
            {e.activa ? (
              <div className="mt-2 flex gap-2">
                <input value={motivo} onChange={(x) => setMotivo(x.target.value)} className="form-input h-9 flex-1" aria-label="Motivo de la suspensión" />
                <button
                  className="secondary-button bg-white py-2 text-xs text-[#9a4a35]"
                  onClick={() => void onGuardar({ p_activa: false, p_motivo: motivo.trim() || "Cuenta suspendida" }, `${e.nombre}: suspendida`)}
                >
                  Suspender
                </button>
              </div>
            ) : (
              <button className="primary-button mt-2 py-2 text-xs" onClick={() => void onGuardar({ p_activa: true }, `${e.nombre}: reactivada`)}>
                Reactivar cuenta
              </button>
            )}
            <p className="mt-2 text-[10px] text-slate-400">Suspendida o con la prueba vencida, la empresa puede consultar y exportar, pero no registrar cambios. Sus datos no se borran.</p>
          </section>
          <section>
            <p className="eyebrow">Notas internas</p>
            <textarea value={notas} onChange={(x) => setNotas(x.target.value)} className="mt-2 min-h-24 w-full rounded-xl border border-[#dfe6e4] bg-[#f9fbfa] p-3 text-xs outline-none focus:border-[var(--marca)]" placeholder="Pagos, acuerdos, seguimiento… (el cliente no las ve)" />
            <button className="secondary-button mt-2 bg-white py-1.5 text-xs" disabled={notas === (e.notas ?? "")} onClick={() => void onGuardar({ p_notas: notas }, "Notas guardadas")}>
              Guardar notas
            </button>
          </section>
        </div>
      </aside>
    </>
  );
}
