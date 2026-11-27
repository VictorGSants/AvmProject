import { useEffect, useState } from "react";
import Header from "../components/Header";
import {
  listarEquipamentosPMOC,
  registrarPMOC,
  registrarLotePMOC,
  cicloAtualInicio,
  cicloParaDate,
  formatarPeriodoCiclo,
  iniciarNovoCicloPMOC,
  listarCiclosAnteriores,
} from "../services/pmocServices";
import { getContrato } from "../services/contracts/contractsService";
import { useParams } from "react-router-dom";
import { toast } from "sonner";
import Modal from "../components/Modal";
import { CalendarDays, CheckCircle2, FileDown, Loader2, RefreshCw, Search } from "lucide-react";

const API_URL = import.meta.env.VITE_API_URL || "http://localhost:8000";

function paraDate(ts) {
  if (!ts) return null;
  return ts.toDate ? ts.toDate() : new Date(ts);
}

// Manutenção anterior ao início do ciclo atual não conta: o equipamento
// volta a ficar pendente no novo ciclo (o registro antigo continua no histórico).
function statusEquipamento(eq, inicioCiclo) {
  const ultima = paraDate(eq.ultimaManutencao);
  if (inicioCiclo && (!ultima || ultima < inicioCiclo)) return "pendente";
  if (!eq.proximaManutencao) return "pendente";
  const hoje = new Date();
  const prox = eq.proximaManutencao.toDate
    ? eq.proximaManutencao.toDate()
    : new Date(eq.proximaManutencao);
  if (prox < hoje) return "atrasado";
  if (prox.getMonth() === hoje.getMonth() && prox.getFullYear() === hoje.getFullYear())
    return "vence";
  return "ok";
}

function formatarData(ts) {
  if (!ts) return "—";
  const d = ts.toDate ? ts.toDate() : new Date(ts);
  return d.toLocaleDateString("pt-BR", { day: "2-digit", month: "short", year: "numeric" });
}

export default function PmocGestor() {
  const { contratoId, empresaId } = useParams();
  const isGestor = localStorage.getItem("tipoUsuario") !== "tecnico";

  const [equipamentos, setEquipamentos] = useState([]);
  const [contrato, setContrato] = useState(null);
  const [loading, setLoading] = useState(false);
  const [busca, setBusca] = useState("");

  // individual registration
  const [equipamentoSelecionado, setEquipamentoSelecionado] = useState(null);
  const [descricao, setDescricao] = useState("");
  const [observacao, setObservacao] = useState("");
  const [salvando, setSalvando] = useState(false);

  // batch registration
  const [modalLote, setModalLote] = useState(false);
  const [dataLote, setDataLote] = useState(() => new Date().toLocaleDateString("en-CA"));
  const [descricaoLote, setDescricaoLote] = useState("Manutenção preventiva mensal - PMOC");
  const [progresso, setProgresso] = useState(null); // null | { atual, total }
  const [loteConcluido, setLoteConcluido] = useState(false);

  // novo ciclo (renovação do contrato)
  const [modalCiclo, setModalCiclo] = useState(false);
  const [novoCiclo, setNovoCiclo] = useState(() => new Date().toLocaleDateString("en-CA").slice(0, 7));
  const [salvandoCiclo, setSalvandoCiclo] = useState(false);

  const cicloAtual = cicloAtualInicio(contrato);
  const inicioCiclo = cicloAtual ? cicloParaDate(cicloAtual) : null;
  const ciclosAnteriores = listarCiclosAnteriores(contrato);

  useEffect(() => {
    if (!contratoId || !empresaId) return;
    carregar();
    carregarContrato();
  }, [contratoId, empresaId]);

  function carregarContrato() {
    return getContrato(empresaId, contratoId).then(c => setContrato(c)).catch(() => {});
  }

  async function carregar() {
    try {
      setLoading(true);
      const dados = await listarEquipamentosPMOC(empresaId, contratoId);
      setEquipamentos(dados || []);
    } catch (e) {
      console.error(e);
      toast.error("Erro ao carregar equipamentos");
    } finally {
      setLoading(false);
    }
  }

  function abrirModal(eq) {
    setEquipamentoSelecionado(eq);
    setDescricao("");
    setObservacao("");
  }

  function fecharModal() {
    setEquipamentoSelecionado(null);
    setDescricao("");
    setObservacao("");
  }

  async function salvarPMOC() {
    if (!descricao.trim()) {
      toast.error("Descreva a manutenção realizada.");
      return;
    }
    setSalvando(true);
    try {
      await registrarPMOC(empresaId, contratoId, equipamentoSelecionado, descricao, observacao);
      toast.success("PMOC registrada com sucesso!");
      fecharModal();
      carregar();
    } catch (e) {
      console.error(e);
      toast.error("Erro ao registrar PMOC");
    } finally {
      setSalvando(false);
    }
  }

  function abrirModalLote() {
    setProgresso(null);
    setLoteConcluido(false);
    setModalLote(true);
  }

  function fecharModalLote() {
    if (progresso && !loteConcluido) return; // block close during progress
    setModalLote(false);
    setProgresso(null);
    setLoteConcluido(false);
  }

  async function executarLote() {
    if (!dataLote) { toast.error("Selecione a data da manutenção."); return; }
    if (!descricaoLote.trim()) { toast.error("Informe a descrição."); return; }

    const data = new Date(dataLote + "T12:00:00");
    setProgresso({ atual: 0, total: equipamentos.length });

    try {
      await registrarLotePMOC(
        empresaId,
        contratoId,
        equipamentos,
        descricaoLote,
        data,
        (atual, total) => setProgresso({ atual, total })
      );
      setLoteConcluido(true);
      toast.success(`${equipamentos.length} equipamentos registrados!`);
      carregar();
    } catch (e) {
      console.error(e);
      toast.error("Erro durante o registro em lote.");
      setProgresso(null);
    }
  }

  // Sem argumento → ciclo atual; com "YYYY-MM" → PDF de um ciclo anterior.
  function baixarPdf(ciclo) {
    const qs = typeof ciclo === "string" ? `?ciclo=${ciclo}` : "";
    window.open(`${API_URL}/pmoc-loading/${empresaId}/${contratoId}${qs}`, "_blank");
  }

  async function confirmarNovoCiclo() {
    if (!contrato) return;
    if (!/^\d{4}-\d{2}$/.test(novoCiclo)) { toast.error("Informe o mês de início."); return; }
    if (novoCiclo === cicloAtual) { toast.error("Esse já é o ciclo atual."); return; }
    setSalvandoCiclo(true);
    try {
      await iniciarNovoCicloPMOC(empresaId, contrato, novoCiclo);
      toast.success("Novo ciclo do PMOC iniciado!");
      setModalCiclo(false);
      await carregarContrato();
    } catch (e) {
      console.error(e);
      toast.error("Erro ao iniciar novo ciclo.");
    } finally {
      setSalvandoCiclo(false);
    }
  }

  const equipamentosFiltrados = equipamentos.filter(eq =>
    eq.nome?.toLowerCase().includes(busca.toLowerCase()) ||
    eq.codigo?.toLowerCase().includes(busca.toLowerCase()) ||
    eq.local?.toLowerCase().includes(busca.toLowerCase())
  );

  const blocos = {};
  equipamentosFiltrados.forEach(eq => {
    const bloco = eq.bloco || "SEM BLOCO";
    if (!blocos[bloco]) blocos[bloco] = [];
    blocos[bloco].push(eq);
  });

  return (
    <div className="max-w-6xl mx-auto p-4">
      <Header />

      <div className="flex flex-wrap items-center justify-between gap-3 mb-8">
        <h1 className="text-3xl font-bold">Controle de PMOC</h1>
        {isGestor && (
          <div className="flex flex-wrap gap-2">
            <button
              onClick={() => setModalCiclo(true)}
              className="flex items-center gap-2 bg-white border border-gray-300 text-gray-700 px-4 py-2.5 rounded-xl font-semibold hover:bg-gray-50 transition-colors shadow-sm"
            >
              <RefreshCw size={16} />
              Novo ciclo
            </button>
            <button
              onClick={() => baixarPdf()}
              className="flex items-center gap-2 bg-white border border-gray-300 text-gray-700 px-4 py-2.5 rounded-xl font-semibold hover:bg-gray-50 transition-colors shadow-sm"
            >
              <FileDown size={16} />
              Baixar PDF PMOC
            </button>
            <button
              onClick={abrirModalLote}
              className="flex items-center gap-2 bg-[#7b8cd4] text-white px-5 py-2.5 rounded-xl font-bold hover:bg-[#6677be] transition-colors shadow-sm"
            >
              <CalendarDays size={18} />
              Registrar PMOC em Lote
            </button>
          </div>
        )}
      </div>

      {cicloAtual && (
        <div className="mb-6 bg-[#f0f2ff] border border-[#d0d5f5] rounded-xl px-4 py-3 text-sm text-[#4a5799] flex flex-wrap items-center gap-x-4 gap-y-1">
          <span><strong>Ciclo atual do PMOC:</strong> {formatarPeriodoCiclo(cicloAtual)}</span>
          {isGestor && ciclosAnteriores.length > 0 && (
            <span className="flex flex-wrap items-center gap-2">
              PDF de ciclos anteriores:
              {ciclosAnteriores.map(c => (
                <button key={c} onClick={() => baixarPdf(c)} className="underline hover:text-[#2e3a75]">
                  {formatarPeriodoCiclo(c)}
                </button>
              ))}
            </span>
          )}
        </div>
      )}

      {/* Busca */}
      <div className="relative mb-6">
        <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
        <input
          type="text"
          placeholder="Pesquisar por nome, código ou local..."
          className="w-full pl-10 pr-4 py-3 border border-gray-300 rounded-xl shadow-sm focus:ring-2 focus:ring-[#7b8cd4] outline-none"
          value={busca}
          onChange={e => setBusca(e.target.value)}
        />
      </div>

      {loading && (
        <div className="flex justify-center py-16">
          <Loader2 size={28} className="animate-spin text-[#7b8cd4]" />
        </div>
      )}

      {!loading && Object.keys(blocos).sort().map(bloco => (
        <div key={bloco} className="mb-8 bg-white rounded-2xl shadow-sm border border-gray-200 overflow-hidden">
          <div className="bg-gray-50 border-b border-gray-200 px-6 py-4">
            <h2 className="font-extrabold text-xl text-gray-800 flex items-center gap-3">
              🏢 Bloco {bloco}
              <span className="text-sm font-medium bg-gray-200 text-gray-700 px-3 py-1 rounded-full">
                {blocos[bloco].length} equipamentos
              </span>
            </h2>
          </div>

          <div className="p-6 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {blocos[bloco].sort((a, b) => a.codigo.localeCompare(b.codigo)).map(eq => {
              const status = statusEquipamento(eq, inicioCiclo);
              const corBorda = status === "atrasado" ? "border-l-red-500" : status === "vence" ? "border-l-amber-400" : status === "pendente" ? "border-l-gray-400" : "border-l-green-500";
              const corBadge = status === "atrasado" ? "bg-red-100 text-red-800 border-red-200" : status === "vence" ? "bg-amber-100 text-amber-800 border-amber-200" : status === "pendente" ? "bg-gray-100 text-gray-600 border-gray-200" : "bg-green-100 text-green-800 border-green-200";
              const textoStatus = status === "atrasado" ? "🚨 Atrasado" : status === "vence" ? "⚠️ Fazer este mês" : status === "pendente" ? "📋 Pendente no ciclo" : "✅ Em dia";

              return (
                <div
                  key={eq.id}
                  onClick={() => abrirModal(eq)}
                  className={`relative flex flex-col justify-between p-5 bg-white border border-gray-200 border-l-4 rounded-xl shadow-sm cursor-pointer transition-all hover:shadow-md hover:-translate-y-1 ${corBorda}`}
                >
                  <div>
                    <div className="flex justify-between items-start mb-3">
                      <h3 className="font-bold text-gray-800 text-lg leading-tight pr-2">{eq.nome}</h3>
                      <span className="bg-gray-100 text-gray-600 text-xs font-extrabold px-2 py-1 rounded border border-gray-200 whitespace-nowrap">{eq.codigo}</span>
                    </div>
                    <p className="text-sm text-gray-500 mb-1">📍 {eq.local || "Local não informado"}</p>
                    {eq.ultimaManutencao && (
                      <p className="text-xs text-gray-400">
                        Última: {formatarData(eq.ultimaManutencao)}
                        {eq.ultimaManutencaoPor && ` · por ${eq.ultimaManutencaoPor}`}
                      </p>
                    )}
                  </div>
                  <div className="mt-auto pt-3 border-t border-gray-100 flex justify-between items-center">
                    <span className={`text-xs font-bold px-3 py-1.5 rounded-full border ${corBadge}`}>{textoStatus}</span>
                    <span className="text-gray-400 text-sm">Registrar ➔</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ))}

      {/* ── Modal: individual ───────────────────────────────────────────────── */}
      <Modal
        aberto={!!equipamentoSelecionado}
        onClose={fecharModal}
        titulo="Registrar PMOC"
      >
        <div className="max-h-[75vh] overflow-y-auto pr-1">
            <div className="space-y-4">
              <div className="bg-gray-50 p-4 rounded-xl border border-gray-200">
                <div className="flex justify-between items-start mb-3">
                  <h3 className="text-lg font-bold text-gray-800">{equipamentoSelecionado?.nome}</h3>
                  <span className="bg-[#f0f2ff] text-[#7b8cd4] text-xs font-extrabold px-3 py-1 rounded-full border border-[#d0d5f5]">
                    {equipamentoSelecionado?.codigo}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-3 text-sm">
                  <div>
                    <span className="text-[10px] font-semibold text-gray-400 uppercase tracking-wide">Local</span>
                    <p className="font-medium text-gray-800">{equipamentoSelecionado?.local || "—"}</p>
                  </div>
                  <div>
                    <span className="text-[10px] font-semibold text-gray-400 uppercase tracking-wide">Fabricante / Modelo</span>
                    <p className="font-medium text-gray-800">{equipamentoSelecionado?.fabricante || "—"} • {equipamentoSelecionado?.modelo || "—"}</p>
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-1">
                  Descrição da manutenção <span className="text-red-500">*</span>
                </label>
                <textarea
                  placeholder="Ex: Limpeza de filtros, medição de corrente, verificação de gás..."
                  className="w-full p-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-[#7b8cd4] outline-none resize-none text-sm"
                  rows={3}
                  value={descricao}
                  onChange={e => setDescricao(e.target.value)}
                  autoFocus
                />
              </div>

              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-1">Observações (opcional)</label>
                <textarea
                  placeholder="Ex: Equipamento apresentando ruído na turbina..."
                  className="w-full p-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-[#7b8cd4] outline-none resize-none text-sm"
                  rows={2}
                  value={observacao}
                  onChange={e => setObservacao(e.target.value)}
                />
              </div>

              <div className="flex gap-3 pt-2 border-t border-gray-100">
                <button onClick={fecharModal}
                  className="flex-1 py-3 px-4 bg-white border border-gray-300 text-gray-700 rounded-lg font-semibold hover:bg-gray-50 transition-colors text-sm">
                  Cancelar
                </button>
                <button onClick={salvarPMOC} disabled={salvando}
                  className="flex-1 py-3 px-4 bg-[#7b8cd4] text-white rounded-lg font-bold hover:bg-[#6677be] transition-colors text-sm disabled:opacity-50">
                  {salvando ? "Salvando..." : "Registrar PMOC"}
                </button>
              </div>
            </div>
        </div>
      </Modal>

      {/* ── Modal: novo ciclo ───────────────────────────────────────────── */}
      <Modal
        aberto={modalCiclo}
        onClose={() => !salvandoCiclo && setModalCiclo(false)}
        titulo="Iniciar novo ciclo do PMOC"
      >
        <div className="space-y-5">
          <div className="bg-blue-50 border border-blue-200 rounded-xl p-4 text-sm text-blue-800 space-y-1">
            <p>O ciclo <strong>renova sozinho a cada 12 meses</strong>. Use esta opção só se o contrato recomeçar em outro mês (ex.: renovação atrasada ou adiantada).</p>
            <p>O PDF mostra só as manutenções dos 12 meses do ciclo.</p>
            <p><strong>Nada é apagado:</strong> as manutenções antigas continuam no histórico do app e o PDF do ciclo anterior continua disponível.</p>
          </div>

          {cicloAtual && (
            <p className="text-sm text-gray-600">Ciclo atual: <strong>{formatarPeriodoCiclo(cicloAtual)}</strong></p>
          )}

          <div>
            <label className="block text-sm font-semibold text-gray-700 mb-1">
              Mês de início do novo ciclo <span className="text-red-500">*</span>
            </label>
            <input
              type="month"
              value={novoCiclo}
              onChange={e => setNovoCiclo(e.target.value)}
              className="w-full p-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-[#7b8cd4] outline-none text-sm"
            />
            {/^\d{4}-\d{2}$/.test(novoCiclo) && (
              <p className="text-xs text-gray-500 mt-1">Período: {formatarPeriodoCiclo(novoCiclo)}</p>
            )}
          </div>

          <div className="flex gap-3 pt-2 border-t border-gray-100">
            <button onClick={() => setModalCiclo(false)} disabled={salvandoCiclo}
              className="flex-1 py-3 px-4 bg-white border border-gray-300 text-gray-700 rounded-lg font-semibold hover:bg-gray-50 transition-colors text-sm disabled:opacity-50">
              Cancelar
            </button>
            <button onClick={confirmarNovoCiclo} disabled={salvandoCiclo || !contrato}
              className="flex-1 py-3 px-4 bg-[#7b8cd4] text-white rounded-lg font-bold hover:bg-[#6677be] transition-colors text-sm disabled:opacity-50">
              {salvandoCiclo ? "Salvando..." : "Iniciar novo ciclo"}
            </button>
          </div>
        </div>
      </Modal>

      {/* ── Modal: lote ─────────────────────────────────────────────────────── */}
      <Modal
        aberto={modalLote}
        onClose={fecharModalLote}
        titulo="Registrar PMOC em Lote"
      >
        <div className="space-y-5">

          {/* Info */}
          <div className="bg-blue-50 border border-blue-200 rounded-xl p-4 text-sm text-blue-800">
            <p className="font-bold mb-1">Como funciona?</p>
            <p>Registra a manutenção para <strong>todos os {equipamentos.length} equipamentos</strong> deste contrato de uma vez, com a data que você escolher.</p>
          </div>

          {/* Form */}
          {!progresso && (
            <>
              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-1">
                  Data da manutenção <span className="text-red-500">*</span>
                </label>
                <input
                  type="date"
                  value={dataLote}
                  onChange={e => setDataLote(e.target.value)}
                  className="w-full p-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-[#7b8cd4] outline-none text-sm"
                />
              </div>

              <div>
                <label className="block text-sm font-semibold text-gray-700 mb-1">
                  Descrição da manutenção <span className="text-red-500">*</span>
                </label>
                <textarea
                  rows={2}
                  value={descricaoLote}
                  onChange={e => setDescricaoLote(e.target.value)}
                  className="w-full p-3 border border-gray-300 rounded-lg focus:ring-2 focus:ring-[#7b8cd4] outline-none resize-none text-sm"
                />
              </div>

              <div className="flex gap-3 pt-2 border-t border-gray-100">
                <button onClick={fecharModalLote}
                  className="flex-1 py-3 px-4 bg-white border border-gray-300 text-gray-700 rounded-lg font-semibold hover:bg-gray-50 transition-colors text-sm">
                  Cancelar
                </button>
                <button onClick={executarLote}
                  className="flex-1 py-3 px-4 bg-[#7b8cd4] text-white rounded-lg font-bold hover:bg-[#6677be] transition-colors text-sm">
                  Registrar {equipamentos.length} equipamentos
                </button>
              </div>
            </>
          )}

          {/* Progress */}
          {progresso && !loteConcluido && (
            <div className="space-y-3 py-2">
              <p className="text-center text-sm font-semibold text-gray-700">
                Registrando... {progresso.atual} / {progresso.total}
              </p>
              <div className="w-full bg-gray-200 rounded-full h-3 overflow-hidden">
                <div
                  className="bg-[#7b8cd4] h-3 rounded-full transition-all duration-300"
                  style={{ width: `${(progresso.atual / progresso.total) * 100}%` }}
                />
              </div>
              <p className="text-center text-xs text-gray-400">Não feche esta janela</p>
            </div>
          )}

          {/* Concluído */}
          {loteConcluido && (
            <div className="space-y-4 py-2">
              <div className="flex flex-col items-center gap-2 text-green-700">
                <CheckCircle2 size={40} className="text-green-500" />
                <p className="font-bold text-lg">PMOC registrada com sucesso!</p>
                <p className="text-sm text-gray-500">{equipamentos.length} equipamentos atualizados</p>
              </div>
              <div className="flex gap-3 pt-2 border-t border-gray-100">
                <button onClick={fecharModalLote}
                  className="flex-1 py-3 px-4 bg-white border border-gray-300 text-gray-700 rounded-lg font-semibold hover:bg-gray-50 transition-colors text-sm">
                  Fechar
                </button>
                <button onClick={() => baixarPdf()}
                  className="flex-1 py-3 px-4 bg-green-600 text-white rounded-lg font-bold hover:bg-green-700 transition-colors text-sm">
                  Baixar PDF do PMOC
                </button>
              </div>
            </div>
          )}
        </div>
      </Modal>
    </div>
  );
}
