// Chat interno del equipo. En modo conectado los mensajes se guardan en la base (documentos,
// colección "mensajes") y cada equipo revisa si hay nuevos cada pocos segundos: llegan solos,
// sin recargar la página. Hay canales por área y mensajes directos entre dos personas.
import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronRight, MessageCircle, RotateCcw, Search, Send, UserRound, Users, X } from "lucide-react";
import { LIVE, nuevoId } from "./entorno";
import { insert, select } from "./supabase";

export type Area = "Administrador" | "Ventas" | "Almacén";
export type Miembro = { id: string; name: string; area: Area; position?: string };
export type Mensaje = {
  id: string;
  canal: string;
  autorId: string;
  autor: string;
  texto: string;
  fechaISO: string;
  /** Solo en este equipo: se está mandando o falló */
  estado?: "enviando" | "error";
};
type Canal = { id: string; nombre: string; detalle: string; directo?: Miembro };

const COLECCION = "mensajes";
const CADA_MS = 4000;
const GRUPOS: { id: string; nombre: string; areas: Area[] }[] = [
  { id: "general", nombre: "Equipo general", areas: ["Administrador", "Ventas", "Almacén"] },
  { id: "ventas", nombre: "Ventas", areas: ["Administrador", "Ventas"] },
  { id: "almacen", nombre: "Almacén", areas: ["Administrador", "Almacén"] },
  { id: "rutas", nombre: "Rutas", areas: ["Administrador", "Almacén"] },
];
export const canalDirecto = (a: string, b: string) => `dm:${[a, b].sort().join("|")}`;
const iniciales = (n: string) =>
  n
    .split(" ")
    .filter(Boolean)
    .map((p) => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
const hora = (iso: string) => new Date(iso).toLocaleTimeString("es-MX", { hour: "2-digit", minute: "2-digit" });
const dia = (iso: string) => {
  const d = new Date(iso);
  const hoy = new Date();
  const ayer = new Date(Date.now() - 86_400_000);
  if (d.toDateString() === hoy.toDateString()) return "Hoy";
  if (d.toDateString() === ayer.toDateString()) return "Ayer";
  return d.toLocaleDateString("es-MX", { weekday: "long", day: "numeric", month: "long" });
};
const porFecha = (a: Mensaje, b: Mensaje) => a.fechaISO.localeCompare(b.fechaISO);

const demo = (yo: Miembro, equipo: Miembro[]): Mensaje[] => {
  const otro = (n: number) => equipo.filter((m) => m.id !== yo.id)[n] ?? yo;
  const hace = (min: number) => new Date(Date.now() - min * 60_000).toISOString();
  return [
    { id: "d1", canal: "general", autorId: otro(1).id, autor: otro(1).name, texto: "Ruta 02 terminada de surtir, sin faltantes.", fechaISO: hace(48) },
    { id: "d2", canal: "general", autorId: otro(0).id, autor: otro(0).name, texto: "La cotización C-298 ya está validada.", fechaISO: hace(40) },
    { id: "d3", canal: "ventas", autorId: otro(0).id, autor: otro(0).name, texto: "El cliente de Constructora MZ confirmó el pedido.", fechaISO: hace(30) },
  ];
};

// ---------- Estado del chat (uno por sesión, lo usan la tarjeta de Inicio, el botón y el panel) ----------
export function useChat({ yo, equipo, empresaId, onAviso }: { yo: Miembro; equipo: Miembro[]; empresaId: string; onAviso?: (m: Mensaje) => void }) {
  const [mensajes, setMensajes] = useState<Mensaje[]>(() => (LIVE ? [] : demo(yo, equipo)));
  const [abierto, setAbierto] = useState(false);
  const [canal, setCanal] = useState("general");
  const llaveLeido = `99erp.chat.leido.${yo.id}`;
  const [leido, setLeido] = useState<Record<string, string>>({});
  const vistos = useRef(new Set<string>());
  const cursor = useRef("");
  const estado = useRef({ abierto, canal });
  estado.current = { abierto, canal };
  const avisoRef = useRef(onAviso);
  avisoRef.current = onAviso;

  // Hasta dónde leyó cada canal (en este equipo); la primera vez, nada de lo anterior cuenta como nuevo
  useEffect(() => {
    if (!yo.id) return;
    try {
      const guardado = JSON.parse(localStorage.getItem(llaveLeido) ?? "null") as Record<string, string> | null;
      if (guardado) return setLeido(guardado);
    } catch {
      /* sin almacenamiento: se empieza de cero */
    }
    const inicial = { __desde: new Date().toISOString() };
    setLeido(inicial);
    try {
      localStorage.setItem(llaveLeido, JSON.stringify(inicial));
    } catch {
      /* nada */
    }
  }, [llaveLeido, yo.id]);

  const visibleParaMi = (c: string) => {
    if (c.startsWith("dm:")) return c.slice(3).split("|").includes(yo.id);
    const g = GRUPOS.find((x) => x.id === c);
    return !g || yo.area === "Administrador" || g.areas.includes(yo.area);
  };

  // Mensajes de la base: los últimos al entrar y luego cada pocos segundos
  useEffect(() => {
    if (!LIVE || !empresaId || !yo.id) return;
    let activo = true;
    vistos.current = new Set();
    cursor.current = "";
    const traer = async (inicial: boolean) => {
      try {
        const base = `select=id,datos,actualizado_en&empresa_id=eq.${empresaId}&coleccion=eq.${COLECCION}&eliminado=eq.false`;
        const desde = cursor.current ? new Date(new Date(cursor.current).getTime() - 10_000).toISOString() : "";
        const filas = await select<{ id: string; datos: Mensaje; actualizado_en: string }>(
          "documentos",
          inicial || !desde ? `${base}&order=actualizado_en.desc&limit=500` : `${base}&actualizado_en=gt.${encodeURIComponent(desde)}&order=actualizado_en`,
          inicial ? 500 : Infinity,
        );
        if (!activo) return;
        const nuevos: Mensaje[] = [];
        filas.forEach((f) => {
          if (f.actualizado_en > cursor.current) cursor.current = f.actualizado_en;
          if (vistos.current.has(f.id)) return;
          vistos.current.add(f.id);
          nuevos.push({ ...f.datos, id: f.id });
        });
        if (!nuevos.length) return;
        setMensajes((l) => [...l.filter((m) => !nuevos.some((n) => n.id === m.id)), ...nuevos].sort(porFecha));
        if (!inicial) {
          nuevos
            .filter((m) => m.autorId !== yo.id && visibleParaMi(m.canal) && !(estado.current.abierto && estado.current.canal === m.canal))
            .forEach((m) => avisoRef.current?.(m));
        }
      } catch {
        /* sin conexión: se reintenta en la siguiente vuelta */
      }
    };
    void traer(true);
    const t = window.setInterval(() => void traer(false), CADA_MS);
    const alVolver = () => document.visibilityState === "visible" && void traer(false);
    document.addEventListener("visibilitychange", alVolver);
    return () => {
      activo = false;
      window.clearInterval(t);
      document.removeEventListener("visibilitychange", alVolver);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [empresaId, yo.id]);

  const marcarLeido = (c: string) =>
    setLeido((l) => {
      const n = { ...l, [c]: new Date().toISOString() };
      try {
        localStorage.setItem(llaveLeido, JSON.stringify(n));
      } catch {
        /* nada */
      }
      return n;
    });
  // Lo que se ve en pantalla queda leído
  const ultimo = mensajes.filter((m) => m.canal === canal).at(-1)?.id;
  useEffect(() => {
    if (abierto) marcarLeido(canal);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [abierto, canal, ultimo]);

  const mandar = async (m: Mensaje) => {
    if (!LIVE) return setMensajes((l) => l.map((x) => (x.id === m.id ? { ...x, estado: undefined } : x)));
    try {
      const { estado: _e, ...datos } = m;
      void _e;
      await insert("documentos", [{ empresa_id: empresaId, coleccion: COLECCION, id: m.id, datos, eliminado: false }], { upsertOn: "empresa_id,coleccion,id", minimal: true });
      setMensajes((l) => l.map((x) => (x.id === m.id ? { ...x, estado: undefined } : x)));
    } catch {
      setMensajes((l) => l.map((x) => (x.id === m.id ? { ...x, estado: "error" } : x)));
    }
  };
  const enviar = (c: string, texto: string) => {
    const t = texto.trim();
    if (!t || !yo.id) return;
    const m: Mensaje = { id: nuevoId(`msg-${Date.now()}`), canal: c, autorId: yo.id, autor: yo.name, texto: t.slice(0, 2000), fechaISO: new Date().toISOString(), estado: "enviando" };
    vistos.current.add(m.id);
    setMensajes((l) => [...l, m]);
    void mandar(m);
  };
  const reintentar = (m: Mensaje) => {
    setMensajes((l) => l.map((x) => (x.id === m.id ? { ...x, estado: "enviando" } : x)));
    void mandar(m);
  };

  const canales: Canal[] = useMemo(() => {
    const grupos = GRUPOS.filter((g) => yo.area === "Administrador" || g.areas.includes(yo.area)).map((g) => {
      const n = equipo.filter((m) => m.area === "Administrador" || g.areas.includes(m.area)).length;
      return { id: g.id, nombre: g.nombre, detalle: `${n} ${n === 1 ? "persona" : "personas"}` };
    });
    const directos = equipo
      .filter((m) => m.id !== yo.id)
      .map((m) => ({ id: canalDirecto(yo.id, m.id), nombre: m.name, detalle: m.position || m.area, directo: m }));
    return [...grupos, ...directos];
  }, [equipo, yo.id, yo.area]);

  const desde = (c: string) => leido[c] ?? leido.__desde ?? "";
  const noLeidos = (c: string) => mensajes.filter((m) => m.canal === c && m.autorId !== yo.id && m.fechaISO > desde(c)).length;
  const totalNoLeidos = canales.reduce((s, c) => s + noLeidos(c.id), 0);

  return {
    yo,
    mensajes: mensajes.filter((m) => visibleParaMi(m.canal)),
    canales,
    canal,
    abierto,
    noLeidos,
    totalNoLeidos,
    enviar,
    reintentar,
    abrir: (c?: string) => {
      if (c) setCanal(c);
      setAbierto(true);
    },
    cerrar: () => setAbierto(false),
    elegir: (c: string) => setCanal(c),
  };
}
export type ChatEstado = ReturnType<typeof useChat>;

// ---------- Tarjeta de Inicio ----------
export function ChatTarjeta({ chat }: { chat: ChatEstado }) {
  const nombreCanal = (id: string) => chat.canales.find((c) => c.id === id)?.nombre ?? id;
  const recientes = chat.mensajes.slice(-3).reverse();
  return (
    <>
      <div className="flex items-start justify-between">
        <div>
          <div className="flex items-center gap-2">
            <p className="text-[10px] font-semibold uppercase tracking-[0.15em] text-[var(--marca-acento)]">Chat interno</p>
            {chat.totalNoLeidos > 0 && (
              <span className="grid min-w-4 place-items-center rounded-full bg-[#e5785f] px-1 text-[8px] font-bold text-white">{chat.totalNoLeidos}</span>
            )}
          </div>
          <h2 className="mt-1 text-lg font-semibold">Equipo conectado</h2>
        </div>
        <span className="grid size-9 place-items-center rounded-xl bg-white/10 text-white/70">
          <MessageCircle size={17} />
        </span>
      </div>
      <div className="mt-5 space-y-3">
        {recientes.map((m) => (
          <button key={m.id} className="flex w-full gap-3 rounded-xl p-1 text-left transition hover:bg-white/5" onClick={() => chat.abrir(m.canal)}>
            <span className={`grid size-8 shrink-0 place-items-center rounded-lg text-[10px] font-bold ${m.autorId === chat.yo.id ? "bg-[var(--marca-acento)] text-[var(--marca-oscuro)]" : "bg-white/10 text-white"}`}>
              {iniciales(m.autor)}
            </span>
            <span className="min-w-0 flex-1">
              <span className="flex items-center justify-between gap-2">
                <strong className="truncate text-xs text-white">
                  {m.autor}
                  <span className="ml-1.5 font-normal text-white/35">· {m.canal.startsWith("dm:") ? "directo" : nombreCanal(m.canal)}</span>
                </strong>
                <span className="shrink-0 text-[9px] text-white/30">{hora(m.fechaISO)}</span>
              </span>
              <span className="mt-1 block truncate text-[10px] text-white/55">{m.texto}</span>
            </span>
          </button>
        ))}
        {!recientes.length && <p className="text-[11px] text-white/45">Todavía no hay mensajes. Escribe al equipo desde aquí.</p>}
      </div>
      <button
        className="mt-4 flex w-full items-center justify-between rounded-xl bg-white/10 px-4 py-3 text-xs font-semibold text-white transition hover:bg-white/15"
        onClick={() => chat.abrir()}
      >
        <span className="flex items-center gap-2">
          <MessageCircle size={15} className="text-[var(--marca-acento)]" />
          Abrir conversaciones
        </span>
        <ChevronRight size={14} className="text-white/40" />
      </button>
    </>
  );
}

// ---------- Botón del encabezado (en todos los módulos) ----------
export function ChatBoton({ chat }: { chat: ChatEstado }) {
  return (
    <button
      className="relative grid size-10 place-items-center rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
      onClick={() => chat.abrir()}
      aria-label="Chat interno"
      title="Chat interno"
    >
      <MessageCircle size={18} />
      {chat.totalNoLeidos > 0 && (
        <span className="absolute -right-1 -top-1 grid min-w-5 place-items-center rounded-full bg-[#e5785f] px-1 text-[10px] font-bold text-white ring-2 ring-white">
          {chat.totalNoLeidos}
        </span>
      )}
    </button>
  );
}

// ---------- Panel de conversaciones ----------
export function ChatPanel({ chat }: { chat: ChatEstado }) {
  const [borrador, setBorrador] = useState("");
  const [busca, setBusca] = useState("");
  const fin = useRef<HTMLDivElement>(null);
  const actual = chat.canales.find((c) => c.id === chat.canal) ?? chat.canales[0];
  const lista = chat.mensajes.filter((m) => m.canal === actual?.id && (!busca || `${m.autor} ${m.texto}`.toLowerCase().includes(busca.toLowerCase())));
  useEffect(() => {
    fin.current?.scrollIntoView({ block: "end" });
  }, [lista.length, actual?.id]);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && chat.cerrar();
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [chat]);
  if (!chat.abierto || !actual) return null;
  const grupos = chat.canales.filter((c) => !c.directo);
  const directos = chat.canales.filter((c) => c.directo);
  const enviar = (e: React.FormEvent) => {
    e.preventDefault();
    chat.enviar(actual.id, borrador);
    setBorrador("");
  };
  const fila = (c: Canal) => {
    const n = chat.noLeidos(c.id);
    const activo = c.id === actual.id;
    return (
      <button
        key={c.id}
        className={`flex w-full items-center gap-3 rounded-xl p-2.5 text-left ${activo ? "bg-white text-[#285e56] shadow-sm" : "text-slate-500 hover:bg-white/70"}`}
        onClick={() => chat.elegir(c.id)}
      >
        <span className={`grid size-8 shrink-0 place-items-center rounded-lg text-[9px] font-bold ${activo ? "bg-[var(--marca-suave)] text-[var(--marca)]" : "bg-slate-200/60 text-slate-500"}`}>
          {c.directo ? iniciales(c.nombre) : <Users size={14} />}
        </span>
        <span className="min-w-0 flex-1">
          <span className={`block truncate text-xs ${n ? "font-bold text-slate-800" : "font-semibold"}`}>{c.nombre}</span>
          <span className="mt-0.5 block truncate text-[9px] text-slate-400">{c.detalle}</span>
        </span>
        {n > 0 && <span className="grid min-w-5 place-items-center rounded-full bg-[#e5785f] px-1 text-[9px] font-bold text-white">{n}</span>}
      </button>
    );
  };

  return (
    <div className="fixed inset-0 z-[60] grid place-items-center bg-[#102521]/65 p-3 text-[#162523] backdrop-blur-sm sm:p-5" onClick={chat.cerrar}>
      <div className="grid h-[min(760px,90vh)] w-full max-w-5xl overflow-hidden rounded-2xl bg-white shadow-2xl md:grid-cols-[270px_minmax(0,1fr)]" onClick={(e) => e.stopPropagation()}>
        <aside className="hidden min-h-0 border-r border-slate-200 bg-[#f7f9f8] md:flex md:flex-col">
          <div className="border-b border-slate-200 p-5">
            <div className="flex items-center gap-3">
              <span className="grid size-9 place-items-center rounded-xl bg-[var(--marca-oscuro)] text-[10px] font-black text-[var(--marca-acento)]">99</span>
              <div>
                <p className="text-sm font-semibold">Chat de equipo</p>
                <p className="mt-0.5 text-[9px] text-slate-400">{chat.yo.name}</p>
              </div>
            </div>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto p-3">
            <p className="mb-2 px-2 text-[9px] font-semibold uppercase tracking-wider text-slate-400">Canales</p>
            {grupos.map(fila)}
            <p className="mb-2 mt-4 px-2 text-[9px] font-semibold uppercase tracking-wider text-slate-400">Mensajes directos</p>
            {directos.map(fila)}
            {!directos.length && <p className="px-2 text-[10px] text-slate-400">Da de alta a tu equipo en Colaboradores.</p>}
          </div>
        </aside>

        <div className="flex min-h-0 min-w-0 flex-col">
          <header className="flex h-[70px] items-center gap-3 border-b border-slate-200 px-4 sm:px-5">
            <span className="grid size-9 place-items-center rounded-xl bg-[var(--marca-suave)] text-[var(--marca)]">{actual.directo ? <UserRound size={16} /> : <Users size={16} />}</span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold">{actual.nombre}</p>
              <p className="mt-0.5 text-[9px] text-slate-400">{actual.directo ? `Mensaje directo · ${actual.detalle}` : actual.detalle}</p>
            </div>
            <button className="grid size-9 place-items-center rounded-xl bg-slate-100 text-slate-500" onClick={chat.cerrar} aria-label="Cerrar chat">
              <X size={16} />
            </button>
          </header>
          <div className="border-b border-slate-100 p-3 md:hidden">
            <select value={actual.id} onChange={(e) => chat.elegir(e.target.value)} className="h-10 w-full rounded-xl border border-slate-200 bg-white px-3 text-xs outline-none" aria-label="Conversación">
              <optgroup label="Canales">
                {grupos.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nombre}
                    {chat.noLeidos(c.id) ? ` (${chat.noLeidos(c.id)})` : ""}
                  </option>
                ))}
              </optgroup>
              <optgroup label="Mensajes directos">
                {directos.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nombre}
                    {chat.noLeidos(c.id) ? ` (${chat.noLeidos(c.id)})` : ""}
                  </option>
                ))}
              </optgroup>
            </select>
          </div>
          <div className="border-b border-slate-100 p-3">
            <div className="relative">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input value={busca} onChange={(e) => setBusca(e.target.value)} className="h-9 w-full rounded-xl bg-slate-100 pl-9 pr-3 text-[10px] outline-none" placeholder="Buscar en esta conversación..." />
            </div>
          </div>
          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto bg-[#fafcfb] p-4 sm:p-6">
            {lista.map((m, i) => {
              const mio = m.autorId === chat.yo.id;
              const nuevoDia = i === 0 || dia(lista[i - 1].fechaISO) !== dia(m.fechaISO);
              return (
                <div key={m.id}>
                  {nuevoDia && <p className="mb-4 text-center text-[9px] font-semibold uppercase tracking-wider text-slate-300">{dia(m.fechaISO)}</p>}
                  <div className={`flex gap-2.5 ${mio ? "flex-row-reverse" : ""}`}>
                    <span className={`grid size-8 shrink-0 place-items-center rounded-lg text-[9px] font-bold ${mio ? "bg-[var(--marca-acento)] text-[var(--marca-oscuro)]" : "bg-[#dce8e5] text-[#285e56]"}`}>
                      {iniciales(m.autor)}
                    </span>
                    <div className={`max-w-[78%] ${mio ? "text-right" : ""}`}>
                      <p className="mb-1 text-[9px] font-semibold text-slate-400">
                        {mio ? "Tú" : m.autor} · {hora(m.fechaISO)}
                        {m.estado === "enviando" && " · enviando…"}
                      </p>
                      <p
                        className={`whitespace-pre-wrap break-words rounded-2xl px-3.5 py-2.5 text-left text-xs leading-relaxed ${
                          mio ? "rounded-tr-sm bg-[var(--marca)] text-white" : "rounded-tl-sm border border-slate-100 bg-white text-slate-600 shadow-sm"
                        } ${m.estado === "error" ? "opacity-60" : ""}`}
                      >
                        {m.texto}
                      </p>
                      {m.estado === "error" && (
                        <button className="mt-1 inline-flex items-center gap-1 text-[10px] font-semibold text-[#c9664f]" onClick={() => chat.reintentar(m)}>
                          <RotateCcw size={11} /> No se envió · reintentar
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
            {!lista.length && (
              <p className="py-10 text-center text-xs text-slate-400">{busca ? "No encontramos mensajes." : actual.directo ? `Escríbele a ${actual.nombre}.` : "Todavía no hay mensajes en este canal."}</p>
            )}
            <div ref={fin} />
          </div>
          <form className="flex items-center gap-2 border-t border-slate-200 bg-white p-3 sm:p-4" onSubmit={enviar}>
            <input
              value={borrador}
              onChange={(e) => setBorrador(e.target.value)}
              className="h-11 min-w-0 flex-1 rounded-xl border border-slate-200 bg-slate-50 px-4 text-xs outline-none focus:border-[var(--marca)]"
              placeholder={actual.directo ? `Mensaje para ${actual.nombre}...` : `Escribe en ${actual.nombre}...`}
              aria-label="Mensaje"
              autoFocus
            />
            <button
              type="submit"
              disabled={!borrador.trim()}
              className="grid size-11 shrink-0 place-items-center rounded-xl bg-[var(--marca)] text-white transition hover:bg-[var(--marca-hover)] disabled:opacity-40"
              aria-label="Enviar mensaje"
            >
              <Send size={17} />
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
