import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { toast } from "sonner";
import { AlertTriangle, CloudOff, Loader2, Plus, Search, Trash2, X } from "lucide-react";
import Header from "../components/Header";
import FormEquipamento from "../components/equipamentos/FormEquipamento";
import { useOnline } from "../hooks/useOnline";
import { getContrato } from "../services/contracts/contractsService";
import {
  atualizarEquipamento,
  deletarEquipamento,
  equipamentoParaForm,
  listarEquipamentos,
  montarDadosEquipamento,
} from "../services/equipamentoService";

const comparar = (a, b) => String(a || "").localeCompare(String(b || ""), "pt-BR", { numeric: true });
const normalizar = s => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export default function EditarEquip() {
  const { contratoId, empresaId } = useParams();
  const online = useOnline();

  const [contrato, setContrato] = useState(null);
  const [equipamentos, setEquipamentos] = useState([]); // [{ id, raw, ...form }]
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState(null);
  const [busca, setBusca] = useState("");
  const [blocoFiltro, setBlocoFiltro] = useState("");

  const [selecionado, setSelecionado] = useState(null);
  const [confirmarExclusao, setConfirmarExclusao] = useState(false);
  const [salvando, setSalvando] = useState(false);

  const carregar = useCallback(async () => {
    if (!contratoId || !empresaId) {
      setErro("Contrato ou empresa não identificados na URL.");
      setCarregando(false);
      return;
    }
    setErro(null);
    try {
      const snap = await listarEquipamentos(contratoId, empresaId);
      setEquipamentos(snap.docs.map(d => ({ id: d.id, raw: d.data(), ...equipamentoParaForm(d.data()) })));
    } catch (e) {
      console.error("Erro ao carregar equipamentos:", e);
      setErro("Erro ao buscar equipamentos: " + (e.message || e));
    } finally {
      setCarregando(false);
    }
  }, [contratoId, empresaId]);

  useEffect(() => {
    carregar();
    if (contratoId && empresaId) getContrato(empresaId, contratoId).then(setContrato).catch(() => {});
  }, [carregar, contratoId, empresaId]);

  const blocos = useMemo(
    () => [...new Set(equipamentos.map(e => e.bloco || "SEM BLOCO"))].sort(comparar),
    [equipamentos]
  );

  const porBloco = useMemo(() => {
    const termo = normalizar(busca.trim());
    const grupos = {};
    equipamentos
      .filter(e => !blocoFiltro || (e.bloco || "SEM BLOCO") === blocoFiltro)
      .filter(e => !termo || [e.codigo, e.nome, e.tipo, e.local, e.bloco, e.modelo, e.fabricante, e.patrimonio]
        .some(c => normalizar(c).includes(termo)))
      .forEach(e => {
        const b = e.bloco || "SEM BLOCO";
        (grupos[b] ||= []).push(e);
      });
    Object.values(grupos).forEach(l => l.sort((a, b) => comparar(a.codigo, b.codigo)));
    return grupos;
  }, [equipamentos, busca, blocoFiltro]);

  const totalFiltrado = Object.values(porBloco).reduce((n, l) => n + l.length, 0);

  function abrir(eq) {
    setSelecionado(eq);
    setConfirmarExclusao(false);
  }

  function fechar() {
    if (salvando) return;
    setSelecionado(null);
    setConfirmarExclusao(false);
  }

  async function salvar(valores) {
    const eq = selecionado;
    const dados = montarDadosEquipamento(valores, eq.raw);
    setSalvando(true);
    try {
      const sincronizacao = await atualizarEquipamento(contratoId, empresaId, eq.id, dados, {
        onErroTardio: (e) => {
          console.error("Edição recusada ao sincronizar:", e);
          toast.error(`A alteração de ${dados.codigo} não foi aceita pelo servidor.`);
          carregar();
        },
      });
      // Atualiza a lista local já com os nomes canônicos (campos legados removidos).
      const raw = { ...eq.raw };
      Object.entries(dados).forEach(([k, v]) => {
        if (typeof v === "string") raw[k] = v; else delete raw[k];
      });
      setEquipamentos(prev => prev.map(e => e.id === eq.id ? { id: eq.id, raw, ...equipamentoParaForm(raw) } : e));
      toast[sincronizacao === "pendente" ? "warning" : "success"](
        sincronizacao === "pendente"
          ? `${dados.codigo} alterado no aparelho — será enviado quando voltar o sinal.`
          : `${dados.codigo} atualizado!`
      );
      setSelecionado(null);
    } catch (e) {
      console.error(e);
      toast.error("Erro ao salvar: " + (e.message || e));
    } finally {
      setSalvando(false);
    }
  }

  async function excluir() {
    const eq = selecionado;
    if (!online) {
      toast.error("Sem sinal. Exclua quando a conexão voltar.");
      return;
    }
    setSalvando(true);
    try {
      await deletarEquipamento(contratoId, empresaId, eq.id);
      setEquipamentos(prev => prev.filter(e => e.id !== eq.id));
      toast.success(`${eq.codigo} excluído.`);
      setSelecionado(null);
      setConfirmarExclusao(false);
    } catch (e) {
      console.error(e);
      toast.error("Erro ao excluir: " + (e.message || e));
    } finally {
      setSalvando(false);
    }
  }

  return (
    <div className="max-w-4xl mx-auto p-4 pb-16">
      <Header />

      <div className="flex flex-wrap items-start justify-between gap-3 mt-2 mb-5">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold">Equipamentos</h1>
          <p className="text-sm text-gray-500 mt-1">
            {contrato?.nome || contratoId}
            {!carregando && !erro && ` · ${equipamentos.length} cadastrado${equipamentos.length === 1 ? "" : "s"}`}
          </p>
        </div>
        <Link to={`/gestor/${empresaId}/${contratoId}/cadastrarEquipamento`}
          className="flex items-center gap-2 px-4 py-2 rounded-xl bg-[#7b8cd4] text-white text-sm font-bold hover:bg-[#6677be]">
          <Plus size={16} /> Novo equipamento
        </Link>
      </div>

      {!online && (
        <div className="mb-4 flex items-center gap-2 text-xs font-semibold px-3 py-2 rounded-lg bg-amber-50 text-amber-800 border border-amber-200">
          <CloudOff size={14} /> Sem sinal — mostrando o que está salvo no aparelho. Edições são enviadas quando a conexão voltar.
        </div>
      )}

      {carregando && (
        <div className="flex justify-center py-16"><Loader2 size={28} className="animate-spin text-[#7b8cd4]" /></div>
      )}

      {erro && (
        <div className="mt-8 bg-red-50 border border-red-200 rounded-xl p-4 text-center">
          <p className="text-red-600 text-sm font-semibold mb-1">Erro ao carregar</p>
          <p className="text-red-500 text-xs">{erro}</p>
        </div>
      )}

      {!carregando && !erro && equipamentos.length === 0 && (
        <div className="mt-8 bg-gray-50 border border-dashed border-gray-300 rounded-xl p-8 text-center">
          <p className="text-gray-600 font-semibold mb-1">Nenhum equipamento cadastrado</p>
          <p className="text-gray-400 text-sm mb-4">Comece o mapeamento cadastrando o primeiro.</p>
          <Link to={`/gestor/${empresaId}/${contratoId}/cadastrarEquipamento`}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#7b8cd4] text-white text-sm font-bold">
            <Plus size={16} /> Cadastrar equipamento
          </Link>
        </div>
      )}

      {!carregando && !erro && equipamentos.length > 0 && (
        <>
          <div className="relative mb-3">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
            <input
              type="search"
              placeholder="Buscar por código, nome, local, modelo..."
              value={busca}
              onChange={e => setBusca(e.target.value)}
              className="w-full pl-10 pr-4 py-3 border border-gray-300 rounded-xl text-base sm:text-sm focus:ring-2 focus:ring-[#7b8cd4] outline-none"
            />
          </div>

          {blocos.length > 1 && (
            <div className="flex gap-2 overflow-x-auto pb-2 mb-3">
              {["", ...blocos].map(b => (
                <button key={b || "todos"} onClick={() => setBlocoFiltro(b)}
                  className={`px-3 py-1.5 rounded-full text-sm whitespace-nowrap border ${
                    blocoFiltro === b ? "bg-[#7b8cd4] text-white border-[#7b8cd4]" : "bg-white text-gray-600 border-gray-300"
                  }`}>
                  {b ? `Bloco ${b}` : "Todos"}
                </button>
              ))}
            </div>
          )}

          {(busca || blocoFiltro) && (
            <p className="text-xs text-gray-500 mb-3">{totalFiltrado} de {equipamentos.length} equipamentos</p>
          )}

          {totalFiltrado === 0 && (
            <p className="text-center text-gray-400 py-10 text-sm">Nenhum equipamento encontrado.</p>
          )}

          {Object.keys(porBloco).sort(comparar).map(bloco => (
            <div key={bloco} className="mb-5 bg-white rounded-2xl border border-gray-200 overflow-hidden">
              <div className="bg-gray-50 border-b border-gray-200 px-4 py-2.5 flex items-center justify-between">
                <h2 className="font-bold text-gray-800">Bloco {bloco}</h2>
                <span className="text-xs text-gray-500">{porBloco[bloco].length}</span>
              </div>
              <ul className="divide-y divide-gray-100">
                {porBloco[bloco].map(eq => (
                  <li key={eq.id}>
                    <button onClick={() => abrir(eq)}
                      className="w-full text-left px-4 py-3 hover:bg-[#f7f8ff] flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm">
                          <span className="font-bold text-gray-800">{eq.codigo || "(sem código)"}</span>
                          <span className="text-gray-600"> · {eq.nome || eq.tipo || "—"}</span>
                        </p>
                        <p className="text-xs text-gray-400 truncate">
                          {[eq.local, eq.capacidadeDeRefrigeracao && `${eq.capacidadeDeRefrigeracao} BTU`, eq.fabricante]
                            .filter(Boolean).join(" · ") || "—"}
                        </p>
                      </div>
                      {!eq.tipo && (
                        <span className="text-[10px] font-semibold text-amber-700 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-full whitespace-nowrap">
                          sem tipo
                        </span>
                      )}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </>
      )}

      {/* ── Painel de edição (tela cheia no celular) ─────────────────────── */}
      {selecionado && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-stretch sm:items-center justify-center sm:p-4" onClick={fechar}>
          <div className="bg-white w-full sm:max-w-2xl sm:rounded-2xl shadow-xl flex flex-col max-h-full sm:max-h-[92vh]"
            onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between px-4 sm:px-6 py-4 border-b border-gray-100">
              <div className="min-w-0">
                <h2 className="text-lg font-bold truncate">Editar {selecionado.codigo}</h2>
                <p className="text-xs text-gray-400 truncate">Bloco {selecionado.bloco}{selecionado.local && ` · ${selecionado.local}`}</p>
              </div>
              <button onClick={fechar} className="p-2 text-gray-400 hover:text-gray-700" aria-label="Fechar"><X size={20} /></button>
            </div>

            <div className="overflow-y-auto px-4 sm:px-6 py-4">
              {!confirmarExclusao ? (
                <FormEquipamento
                  key={selecionado.id}
                  modo="editar"
                  valoresIniciais={selecionado}
                  equipamentos={equipamentos}
                  idAtual={selecionado.id}
                  salvando={salvando}
                  onSalvar={salvar}
                  onCancelar={fechar}
                  extraAcoes={
                    <button type="button" onClick={() => setConfirmarExclusao(true)} disabled={salvando}
                      className="w-full mt-2 flex items-center justify-center gap-2 py-3 rounded-xl text-red-600 font-semibold hover:bg-red-50 disabled:opacity-50">
                      <Trash2 size={16} /> Excluir equipamento
                    </button>
                  }
                />
              ) : (
                <div className="space-y-4">
                  <div className="flex gap-3 bg-red-50 border border-red-200 rounded-xl p-4">
                    <AlertTriangle size={22} className="text-red-500 flex-shrink-0" />
                    <div className="text-sm text-red-800 space-y-1">
                      <p className="font-bold">Excluir {selecionado.codigo} — {selecionado.nome || selecionado.tipo}?</p>
                      <p>Bloco {selecionado.bloco}{selecionado.local && ` · ${selecionado.local}`}</p>
                      <p>Ele sai da lista, do PMOC e do PDF, e o histórico de manutenções dele deixa de aparecer. Não dá para desfazer.</p>
                    </div>
                  </div>
                  <div className="flex flex-col sm:flex-row gap-2">
                    <button onClick={() => setConfirmarExclusao(false)} disabled={salvando}
                      className="sm:flex-1 py-3 rounded-xl border border-gray-300 text-gray-700 font-semibold hover:bg-gray-50 disabled:opacity-50">
                      Voltar
                    </button>
                    <button onClick={excluir} disabled={salvando}
                      className="sm:flex-1 py-3 rounded-xl bg-red-600 text-white font-bold hover:bg-red-700 disabled:opacity-50">
                      {salvando ? "Excluindo..." : "Sim, excluir"}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
