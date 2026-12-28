import { useMemo, useRef, useState } from "react";
import { CircleCheck, FileUp, LoaderCircle, TriangleAlert, UserPlus, UserRound, X, XCircle } from "lucide-react";
import type { Customer, CustomerType } from "./CustomersModule";
import type { InventoryProduct } from "./InventoryModule";
import { policies } from "./config";
import { nuevoId } from "./entorno";
import { documentTotals } from "./Discount";
import {
  leerPalabrasClavePdf,
  parsearSolicitud,
  revisarSolicitud,
  type OrigenSolicitud,
  type RenglonRevisado,
  type SolicitudWeb,
} from "./solicitudPdf";

const money = (v: number) => v.toLocaleString("es-MX", { style: "currency", currency: "MXN" });
const fechaLegible = (iso: string) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return iso || "sin fecha";
  const meses = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
  return `${Number(m[3])} ${meses[Number(m[2]) - 1] ?? m[2]} ${m[1]}`;
};

export type ResultadoImportacion = {
  cliente: Customer;
  clienteNuevo: boolean;
  renglones: RenglonRevisado[];
  subtotal: number;
  iva: number;
  total: number;
  listaNombre: string;
  solicitud: SolicitudWeb;
  origen: Omit<OrigenSolicitud, "importadaEl">;
  /** Renglones que no entraron, para dejarlos anotados en la cotización */
  noIncluidos: RenglonRevisado[];
};

export default function ImportarSolicitud({
  productos,
  clientes,
  cotizaciones,
  onClose,
  onCrear,
}: {
  productos: InventoryProduct[];
  clientes: Customer[];
  cotizaciones: { id: string; status: string; solicitud?: OrigenSolicitud }[];
  onClose: () => void;
  onCrear: (r: ResultadoImportacion) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [leyendo, setLeyendo] = useState(false);
  const [error, setError] = useState("");
  const [archivo, setArchivo] = useState("");
  const [solicitud, setSolicitud] = useState<SolicitudWeb | null>(null);
  const [avisosEncabezado, setAvisosEncabezado] = useState<string[]>([]);
  const [sumarRepetidos, setSumarRepetidos] = useState(true);
  /** id del cliente elegido, o "nuevo" */
  const [eleccion, setEleccion] = useState<string>("");
  // El tipo del cliente nuevo lo elige quien importa (decide qué precios se autorizan); no viene del PDF
  const [nuevo, setNuevo] = useState({ negocio: "", contacto: "", telefono: "", correo: "", tipo: "" as CustomerType | "", lista: "" });

  const leer = async (f: File) => {
    setError("");
    setSolicitud(null);
    setArchivo(f.name);
    if (!/\.pdf$/i.test(f.name) && f.type !== "application/pdf") return setError("El archivo no es un PDF.");
    setLeyendo(true);
    try {
      const kw = await leerPalabrasClavePdf(f);
      const r = parsearSolicitud(kw);
      if (!r.ok) return setError(r.error);
      setSolicitud(r.solicitud);
      setAvisosEncabezado(r.avisos);
      const encontrados = revisarSolicitud(r.solicitud, { productos, clientes, cotizaciones, sumarRepetidos: true }).candidatos;
      setEleccion(encontrados.length === 1 ? encontrados[0].cliente.id : encontrados.length ? "" : "nuevo");
      setNuevo({
        negocio: r.solicitud.negocio || r.solicitud.contacto,
        contacto: r.solicitud.contacto,
        telefono: r.solicitud.telefono,
        correo: r.solicitud.correo,
        tipo: "",
        lista: "",
      });
    } catch (e) {
      setError(`No se pudo leer el PDF${e instanceof Error && e.message ? ` (${e.message})` : ""}. Revisa que no esté dañado ni protegido con contraseña.`);
    } finally {
      setLeyendo(false);
    }
  };

  const clienteElegido = eleccion && eleccion !== "nuevo" ? clientes.find((c) => c.id === eleccion) ?? null : null;
  const revision = useMemo(
    () =>
      solicitud
        ? revisarSolicitud(solicitud, {
            productos,
            clientes,
            cotizaciones,
            cliente: clienteElegido,
            clienteNuevo: eleccion === "nuevo" && nuevo.tipo ? { type: nuevo.tipo, priceList: nuevo.lista || undefined } : null,
            sumarRepetidos,
          })
        : null,
    [solicitud, productos, clientes, cotizaciones, clienteElegido, eleccion, nuevo.tipo, nuevo.lista, sumarRepetidos],
  );
  const entran = revision?.renglones.filter((r) => r.entra) ?? [];
  const noEntran = revision?.renglones.filter((r) => !r.entra) ?? [];
  const totales = documentTotals(entran.map((r) => ({ gross: r.importe ?? 0, discount: 0, net: r.importe ?? 0 })));
  const hayRepetidos = solicitud ? new Set(solicitud.partidas.map((p) => p.sku.trim().toUpperCase()).filter(Boolean)).size < solicitud.partidas.filter((p) => p.sku.trim()).length : false;
  const nuevoValido = nuevo.negocio.trim().length > 1 && !!(nuevo.telefono.trim() || nuevo.correo.trim()) && !!nuevo.tipo;
  /** Sin cliente definido (o sin tipo en el nuevo) todavía no se sabe qué precios aplican */
  const preciosDefinidos = !!clienteElegido || (eleccion === "nuevo" && !!nuevo.tipo);
  const clienteListo = eleccion === "nuevo" ? nuevoValido : !!clienteElegido;
  const puedeCrear = !!revision && !revision.duplicada && clienteListo && entran.length > 0;
  const motivoBloqueo = !revision
    ? ""
    : revision.duplicada
      ? `Esta solicitud ya se importó en la cotización ${revision.duplicada.id}.`
      : !clienteListo
        ? eleccion === "nuevo"
          ? !nuevo.tipo
            ? "Elige el tipo de cliente: de eso dependen los precios."
            : "Completa el nombre del negocio y un teléfono o correo para crear al cliente."
          : "Elige a qué cliente corresponde la solicitud."
        : entran.length === 0
          ? "Ningún renglón se puede agregar: revisa los errores."
          : "";

  const crear = () => {
    if (!solicitud || !revision || !puedeCrear) return;
    const cliente: Customer =
      clienteElegido ??
      ({
        id: nuevoId(`CL-${Date.now().toString(36).toUpperCase()}`),
        businessName: nuevo.negocio.trim(),
        contactName: nuevo.contacto.trim(),
        rfc: "",
        type: nuevo.tipo as CustomerType,
        priceList: nuevo.lista || undefined,
        status: "Activo",
        phone: nuevo.telefono.trim(),
        email: nuevo.correo.trim().toLowerCase(),
        address: "",
        city: "",
        creditDays: 0,
        creditLimit: 0,
        balance: 0,
        totalPurchases: 0,
        orders: 0,
        lastPurchase: "Sin compras",
        channel: "WhatsApp",
        notes: `Cliente creado desde la solicitud web ${solicitud.folio}.`,
      } satisfies Customer);
    onCrear({
      cliente,
      clienteNuevo: !clienteElegido,
      renglones: entran,
      subtotal: totales.subtotal,
      iva: totales.tax,
      total: totales.total,
      listaNombre: revision.listaNombre,
      solicitud,
      origen: { folio: solicitud.folio, fecha: solicitud.fecha },
      noIncluidos: noEntran,
    });
  };

  const field = "h-10 w-full rounded-xl border border-[#dfe6e4] bg-[#f9fbfa] px-3 text-xs outline-none focus:border-[var(--marca)]";

  return (
    <div className="fixed inset-0 z-[70] overflow-y-auto bg-[#102521]/65 p-4 backdrop-blur-sm">
      <div className="mx-auto my-6 w-full max-w-5xl overflow-hidden rounded-2xl bg-white shadow-2xl">
        <div className="flex items-start justify-between border-b border-slate-100 px-6 py-5">
          <div>
            <p className="eyebrow">Cotizaciones</p>
            <h2 className="mt-1 text-xl font-semibold">Importar solicitud del cotizador web</h2>
            <p className="mt-1 text-xs text-slate-400">Sube el PDF de la solicitud. Revisas todo antes de crear la cotización en borrador con los precios del ERP.</p>
          </div>
          <button className="grid size-8 place-items-center rounded-lg bg-slate-100 text-slate-500" onClick={onClose} aria-label="Cerrar">
            <X size={16} />
          </button>
        </div>

        <div className="space-y-5 p-6">
          <input
            ref={input}
            type="file"
            accept="application/pdf,.pdf"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void leer(f);
              e.target.value = "";
            }}
          />
          {!solicitud && (
            <button
              type="button"
              onClick={() => input.current?.click()}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                const f = e.dataTransfer.files?.[0];
                if (f) void leer(f);
              }}
              className="grid w-full place-items-center rounded-2xl border-2 border-dashed border-slate-200 bg-[#fafcfb] px-6 py-12 text-center hover:border-[var(--marca)]"
            >
              {leyendo ? <LoaderCircle size={26} className="animate-spin text-[var(--marca)]" /> : <FileUp size={26} className="text-[var(--marca)]" />}
              <p className="mt-3 text-sm font-semibold">{leyendo ? `Leyendo ${archivo}…` : "Elige el PDF o arrástralo aquí"}</p>
              <p className="mt-1 text-[11px] text-slate-400">Solo PDF generados por el cotizador web (traen los datos en sus Palabras clave).</p>
            </button>
          )}
          {error && (
            <div className="flex items-start gap-2 rounded-xl border border-[#f3c9bd] bg-[#fff0eb] p-3 text-xs text-[#9a4a35]">
              <XCircle size={15} className="mt-0.5 shrink-0" />
              <div>
                <p className="font-semibold">{archivo ? `${archivo}: ` : ""}no se pudo importar</p>
                <p className="mt-0.5">{error}</p>
              </div>
            </div>
          )}

          {solicitud && revision && (
            <>
              {/* Encabezado de la solicitud */}
              <div className="grid gap-3 rounded-2xl border border-slate-200 p-4 text-xs sm:grid-cols-4">
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Folio</p>
                  <p className="mt-0.5 font-semibold">{solicitud.folio}</p>
                </div>
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Fecha</p>
                  <p className="mt-0.5 font-semibold">{fechaLegible(solicitud.fecha)}</p>
                </div>
                <div className="sm:col-span-2">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Archivo</p>
                  <p className="mt-0.5 flex items-center justify-between gap-2">
                    <span className="truncate font-semibold">{archivo}</span>
                    <button type="button" className="shrink-0 text-[11px] font-semibold text-[var(--marca)] hover:underline" onClick={() => input.current?.click()}>
                      Cambiar PDF
                    </button>
                  </p>
                </div>
              </div>
              {revision.duplicada && (
                <div className="flex items-start gap-2 rounded-xl border border-[#f3c9bd] bg-[#fff0eb] p-3 text-xs text-[#9a4a35]">
                  <XCircle size={15} className="mt-0.5 shrink-0" />
                  <span>
                    <strong>Esta solicitud ya se importó</strong> en la cotización {revision.duplicada.id} ({revision.duplicada.status}). No se crea otra para no duplicar.
                  </span>
                </div>
              )}
              {avisosEncabezado.length > 0 && (
                <ul className="space-y-1 rounded-xl bg-[#fff6df] p-3 text-[11px] text-[#8a651e]">
                  {avisosEncabezado.map((a) => (
                    <li key={a} className="flex items-start gap-1.5">
                      <TriangleAlert size={12} className="mt-0.5 shrink-0" /> {a}
                    </li>
                  ))}
                </ul>
              )}

              {/* Cliente */}
              <section className="rounded-2xl border border-slate-200">
                <div className="border-b border-slate-100 px-4 py-3">
                  <p className="text-sm font-semibold">Cliente</p>
                  <p className="mt-0.5 text-[11px] text-slate-500">
                    En el PDF: <strong>{solicitud.negocio || "sin negocio"}</strong> · {solicitud.contacto || "sin contacto"} · {solicitud.telefono || "sin teléfono"}
                    {solicitud.correo ? ` · ${solicitud.correo}` : ""}
                  </p>
                </div>
                <div className="space-y-2 p-4">
                  {revision.candidatos.length === 0 && <p className="text-[11px] text-slate-500">No hay ningún cliente con ese teléfono ni con ese correo.</p>}
                  {revision.candidatos.length > 1 && (
                    <p className="flex items-start gap-1.5 text-[11px] text-[#8a651e]">
                      <TriangleAlert size={12} className="mt-0.5 shrink-0" /> Hay {revision.candidatos.length} clientes que coinciden. Elige el correcto.
                    </p>
                  )}
                  {revision.candidatos.map(({ cliente, por }) => (
                    <label
                      key={cliente.id}
                      className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3 text-xs ${eleccion === cliente.id ? "border-[var(--marca)] bg-[var(--marca-suave)]" : "border-slate-200"}`}
                    >
                      <input type="radio" name="cliente-solicitud" checked={eleccion === cliente.id} onChange={() => setEleccion(cliente.id)} className="mt-0.5 accent-[var(--marca)]" />
                      <UserRound size={15} className="mt-0.5 shrink-0 text-[var(--marca)]" />
                      <span className="min-w-0 flex-1">
                        <span className="font-semibold">{cliente.businessName}</span>
                        <span className="block text-[11px] text-slate-500">
                          {cliente.contactName || "sin contacto"} · {cliente.phone || "sin teléfono"}
                          {cliente.email ? ` · ${cliente.email}` : ""} · {cliente.type}
                        </span>
                      </span>
                      <span className="shrink-0 rounded-md bg-[#eaf6ef] px-2 py-0.5 text-[10px] font-semibold text-[#347652]">Coincide por {por.join(" y ")}</span>
                    </label>
                  ))}
                  <label
                    className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3 text-xs ${eleccion === "nuevo" ? "border-[var(--marca)] bg-[var(--marca-suave)]" : "border-slate-200"}`}
                  >
                    <input type="radio" name="cliente-solicitud" checked={eleccion === "nuevo"} onChange={() => setEleccion("nuevo")} className="mt-0.5 accent-[var(--marca)]" />
                    <UserPlus size={15} className="mt-0.5 shrink-0 text-[var(--marca)]" />
                    <span className="font-semibold">Crear cliente nuevo con los datos del PDF</span>
                  </label>
                  {eleccion === "nuevo" && revision.candidatos.length > 0 && (
                    <p className="flex items-start gap-1.5 text-[11px] text-[#8a651e]">
                      <TriangleAlert size={12} className="mt-0.5 shrink-0" /> Ya hay {revision.candidatos.length === 1 ? "un cliente" : "clientes"} con ese teléfono o correo. Crea uno nuevo solo si de verdad es otro negocio.
                    </p>
                  )}
                  {eleccion === "nuevo" && (
                    <div className="grid gap-3 rounded-xl bg-[#f7faf9] p-3 sm:grid-cols-3">
                      <label className="form-label sm:col-span-2">
                        Negocio *
                        <input className={field} value={nuevo.negocio} onChange={(e) => setNuevo((n) => ({ ...n, negocio: e.target.value }))} />
                      </label>
                      <label className="form-label">
                        Contacto
                        <input className={field} value={nuevo.contacto} onChange={(e) => setNuevo((n) => ({ ...n, contacto: e.target.value }))} />
                      </label>
                      <label className="form-label">
                        Teléfono
                        <input className={field} value={nuevo.telefono} onChange={(e) => setNuevo((n) => ({ ...n, telefono: e.target.value }))} />
                      </label>
                      <label className="form-label">
                        Correo
                        <input className={field} value={nuevo.correo} onChange={(e) => setNuevo((n) => ({ ...n, correo: e.target.value }))} />
                      </label>
                      <label className="form-label">
                        Tipo de cliente *
                        <select
                          className={`${field} ${!nuevo.tipo ? "border-[#e0a526] bg-[#fffaf0]" : ""}`}
                          value={nuevo.tipo}
                          onChange={(e) => setNuevo((n) => ({ ...n, tipo: e.target.value as CustomerType }))}
                        >
                          <option value="">Elige el tipo</option>
                          <option>Mostrador</option>
                          <option>Contratista</option>
                          <option>Mayorista</option>
                        </select>
                      </label>
                      <label className="form-label sm:col-span-3">
                        Lista de precios
                        <select className={field} value={nuevo.lista} onChange={(e) => setNuevo((n) => ({ ...n, lista: e.target.value }))}>
                          <option value="">La que corresponde a su tipo</option>
                          {policies.priceLists.map((l) => (
                            <option key={l.id} value={l.id}>
                              {l.name}
                            </option>
                          ))}
                        </select>
                      </label>
                    </div>
                  )}
                </div>
              </section>

              {/* Partidas */}
              <section className="overflow-hidden rounded-2xl border border-slate-200">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-4 py-3">
                  <div>
                    <p className="text-sm font-semibold">Productos</p>
                    <p className="mt-0.5 text-[11px] text-slate-500">
                      {preciosDefinidos ? (
                        <>
                          Precios de la lista <strong>{revision.listaNombre}</strong> ·{" "}
                        </>
                      ) : (
                        <span className="font-semibold text-[#9a6b18]">Elige el cliente y su tipo para ver los precios · </span>
                      )}
                      {entran.length} de {revision.renglones.length} renglones entran a la cotización
                    </p>
                  </div>
                  {hayRepetidos && (
                    <label className="flex cursor-pointer items-center gap-2 text-[11px] font-semibold text-slate-600">
                      <input type="checkbox" checked={sumarRepetidos} onChange={(e) => setSumarRepetidos(e.target.checked)} className="size-4 accent-[var(--marca)]" />
                      Sumar los SKU repetidos en un solo renglón
                    </label>
                  )}
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[820px] text-xs">
                    <thead>
                      <tr className="bg-[#f6f8f7] text-left text-[10px] uppercase tracking-wider text-slate-400">
                        <th className="px-3 py-2">#</th>
                        <th className="px-3 py-2">En el PDF</th>
                        <th className="px-3 py-2">En el ERP</th>
                        <th className="px-3 py-2 text-right">Cantidad</th>
                        <th className="px-3 py-2 text-right">Precio</th>
                        <th className="px-3 py-2 text-right">Importe</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {revision.renglones.map((r) => (
                        <tr key={r.n} className={`align-top ${r.estado === "error" ? "bg-[#fff8f5]" : ""}`}>
                          <td className="px-3 py-3">
                            <span
                              className={`grid size-6 place-items-center rounded-full text-[10px] font-bold ${
                                r.estado === "error" ? "bg-[#fde3db] text-[#c9664f]" : r.estado === "aviso" ? "bg-[#fff1cc] text-[#9a6b18]" : "bg-[#eaf6ef] text-[#347652]"
                              }`}
                              title={r.estado === "error" ? "No entra" : r.estado === "aviso" ? "Entra, revisar" : "Correcto"}
                            >
                              {r.n}
                            </span>
                          </td>
                          <td className="px-3 py-3">
                            <p className="font-semibold">{r.original.sku || "(sin SKU)"}</p>
                            <p className="text-[11px] text-slate-500">{[r.original.producto, r.original.medida].filter(Boolean).join(" · ") || "—"}</p>
                            <p className="text-[10px] text-slate-400">
                              {String(r.original.cantidad ?? "")} {r.original.unidad}
                            </p>
                          </td>
                          <td className="px-3 py-3">
                            {r.producto ? (
                              <>
                                <p className="font-semibold">{r.producto.name}</p>
                                <p className="text-[10px] text-slate-400">
                                  {r.producto.sku} · se vende por {r.producto.saleUnit}
                                </p>
                              </>
                            ) : (
                              <p className="text-[11px] text-slate-400">—</p>
                            )}
                            {r.mensajes.length > 0 && (
                              <ul className="mt-1.5 space-y-1">
                                {r.mensajes.map((m) => (
                                  <li key={m} className={`flex items-start gap-1 text-[11px] ${r.estado === "error" ? "text-[#b4533c]" : "text-[#8a651e]"}`}>
                                    {r.estado === "error" ? <XCircle size={12} className="mt-0.5 shrink-0" /> : <TriangleAlert size={12} className="mt-0.5 shrink-0" />}
                                    {m}
                                  </li>
                                ))}
                              </ul>
                            )}
                            {r.estado === "error" && <p className="mt-1 text-[10px] font-semibold text-[#b4533c]">No se agrega a la cotización.</p>}
                          </td>
                          <td className="whitespace-nowrap px-3 py-3 text-right">{r.entra ? `${r.cantidad} ${r.producto?.saleUnit}` : "—"}</td>
                          <td className="whitespace-nowrap px-3 py-3 text-right">{preciosDefinidos && r.entra && r.precio !== undefined ? money(r.precio) : "—"}</td>
                          <td className="whitespace-nowrap px-3 py-3 text-right font-semibold">{preciosDefinidos && r.entra && r.importe !== undefined ? money(r.importe) : "—"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="flex flex-wrap items-end justify-between gap-4 border-t border-slate-100 bg-[#fafcfb] px-4 py-3 text-xs">
                  <p className="text-[11px] text-slate-500">
                    <CircleCheck size={12} className="mr-1 inline text-[#347652]" />
                    {entran.filter((r) => r.estado === "ok").length} correctos ·{" "}
                    <TriangleAlert size={12} className="mr-1 inline text-[#9a6b18]" />
                    {entran.filter((r) => r.estado === "aviso").length} entran con aviso ·{" "}
                    <XCircle size={12} className="mr-1 inline text-[#c9664f]" />
                    {noEntran.length} no entran
                  </p>
                  <div className="w-56 space-y-0.5 text-right">
                    <p className="flex justify-between text-slate-500">
                      <span>Subtotal</span>
                      <span>{preciosDefinidos ? money(totales.subtotal) : "—"}</span>
                    </p>
                    <p className="flex justify-between text-slate-500">
                      <span>IVA</span>
                      <span>{preciosDefinidos ? money(totales.tax) : "—"}</span>
                    </p>
                    <p className="flex justify-between text-sm font-semibold">
                      <span>Total</span>
                      <span>{preciosDefinidos ? money(totales.total) : "—"}</span>
                    </p>
                  </div>
                </div>
              </section>
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-end gap-3 border-t border-slate-100 bg-[#fafcfb] px-6 py-4">
          {motivoBloqueo && <p className="mr-auto text-[11px] font-semibold text-[#9a4a35]">{motivoBloqueo}</p>}
          <button className="secondary-button bg-white" onClick={onClose}>
            Cancelar
          </button>
          <button className="primary-button disabled:cursor-not-allowed disabled:opacity-40" disabled={!puedeCrear} onClick={crear}>
            <CircleCheck size={16} /> Crear cotización en borrador
          </button>
        </div>
      </div>
    </div>
  );
}
