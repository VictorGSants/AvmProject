import { useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import Modal from "../Modal";
import FotoUpload from "./FotoUpload";
import FotoCapturaOS from "../os/FotoCapturaOS";
import VisualizadorFoto from "../os/VisualizadorFoto";
import RelatorioServicoOS from "../os/RelatorioServicoOS";
import { criarOSRascunho, buscarOS } from "../../services/os/osService";
import { getAppointment } from "../../services/agenda/getAppointment";
import { gerarPdfRelatorioServico } from "../../services/relatorioServicoPdf";
import {
  MapPin, Clock, User, FileText, CheckCircle,
  Play, Trash2, ChevronRight, Car, ArrowLeft, Pencil, Wrench, FileDown, ClipboardList,
} from "lucide-react";
import { nomesParaSelecao, useVeiculos } from "../../hooks/useVeiculos";

const TIPOS_SERVICO = [
  "Instalação",
  "Manutenção preventiva",
  "Manutenção corretiva",
  "Revisão",
  "Chamado emergencial",
  "Outro",
];

const COR_STATUS = {
  agendado:     "bg-blue-100 text-blue-700",
  em_andamento: "bg-amber-100 text-amber-700",
  concluido:    "bg-green-100 text-green-700",
  cancelado:    "bg-red-100 text-red-700",
};
const LABEL_STATUS = {
  agendado:     "Agendado",
  em_andamento: "Em andamento",
  concluido:    "Concluído",
  cancelado:    "Cancelado",
};

function formatarData(ts) {
  return ts.toDate().toLocaleDateString("pt-BR", {
    weekday: "long", day: "2-digit", month: "long", year: "numeric",
  });
}
function formatarHora(ts) {
  return ts.toDate().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
}

function InfoLinha({ Icone, label, children }) {
  return (
    <div className="flex gap-3">
      <Icone size={15} className="text-gray-400 flex-shrink-0 mt-0.5" />
      <div className="min-w-0">
        <p className="text-[10px] font-semibold text-gray-400 uppercase tracking-wide mb-0.5">{label}</p>
        {children}
      </div>
    </div>
  );
}

// Etapas do fluxo:
// "detalhes" → "edicao" (gestor, status agendado)
// Agendamento com contrato só mostra lembrete de PMOC ao técnico.
// "detalhes" → "finalizar" (RelatorioServicoOS, modo finalizar) → fecha a OS (técnico)
// "detalhes" → "editarRelatorio" (RelatorioServicoOS, modo editar) → corrige
//              relatório de uma OS já concluída (técnico revisitando)
export default function DetalheAgendamento({ evento, tecnicos, contratos = [], aberto, onFechar, onAtualizar, onEditar, onExcluir }) {
  const { empresaId } = useParams();
  const navigate = useNavigate();
  const { ativos: veiculosAtivos } = useVeiculos(empresaId);
  const [etapa, setEtapa] = useState("detalhes");
  const [salvando, setSalvando] = useState(false);
  const [fotoAmpliada, setFotoAmpliada] = useState(null);
  const [osParaRelatorio, setOsParaRelatorio] = useState(null);

  // Estado do formulário de edição
  const [editForm, setEditForm] = useState(null);
  const [errosEdit, setErrosEdit] = useState({});

  const tipoUsuario = localStorage.getItem("tipoUsuario");
  const eTecnico  = tipoUsuario === "tecnico";
  const eGestor   = tipoUsuario === "gestor" || tipoUsuario === "patrao";

  if (!evento) return null;

  // ─── Edição ────────────────────────────────────────────────────────────
  function iniciarEdicao() {
    const inicio = evento.inicio.toDate();
    const fim = evento.fim.toDate();
    const pad = n => String(n).padStart(2, "0");
    setEditForm({
      tecnicosSelecionados: evento.tecnicos ?? [],
      contratoId: evento.contratoId ?? "",
      data: `${inicio.getFullYear()}-${pad(inicio.getMonth() + 1)}-${pad(inicio.getDate())}`,
      horaInicio: `${pad(inicio.getHours())}:${pad(inicio.getMinutes())}`,
      horaFim: `${pad(fim.getHours())}:${pad(fim.getMinutes())}`,
      tipo: evento.tipo ?? "",
      clienteNome: evento.clienteNome ?? "",
      endereco: evento.endereco ?? "",
      descricao: evento.descricao ?? "",
      veiculos: evento.veiculos ?? (evento.veiculo ? [evento.veiculo] : []),
    });
    setErrosEdit({});
    setEtapa("edicao");
  }

  function atualizarEdit(campo, valor) {
    setEditForm(prev => ({ ...prev, [campo]: valor }));
    if (errosEdit[campo]) setErrosEdit(prev => ({ ...prev, [campo]: null }));
  }

  function selecionarContratoEdit(contratoId) {
    const contrato = contratos.find(c => c.id === contratoId);
    setEditForm(prev => ({
      ...prev,
      contratoId,
      clienteNome: contrato ? contrato.nome : prev.clienteNome,
    }));
  }

  function toggleVeiculoEdit(v) {
    setEditForm(prev => ({
      ...prev,
      veiculos: prev.veiculos.includes(v)
        ? prev.veiculos.filter(x => x !== v)
        : [...prev.veiculos, v],
    }));
  }

  function toggleTecnicoEdit(id) {
    setEditForm(prev => ({
      ...prev,
      tecnicosSelecionados: prev.tecnicosSelecionados.includes(id)
        ? prev.tecnicosSelecionados.filter(t => t !== id)
        : [...prev.tecnicosSelecionados, id],
    }));
    if (errosEdit.tecnicosSelecionados) setErrosEdit(prev => ({ ...prev, tecnicosSelecionados: null }));
  }

  function validarEdit() {
    const e = {};
    if (editForm.tecnicosSelecionados.length === 0) e.tecnicosSelecionados = "Selecione ao menos um técnico.";
    if (!editForm.data) e.data = "Informe a data.";
    if (!editForm.horaInicio) e.horaInicio = "Informe a hora de início.";
    if (!editForm.horaFim) e.horaFim = "Informe a hora de fim.";
    if (editForm.horaInicio && editForm.horaFim && editForm.horaFim <= editForm.horaInicio)
      e.horaFim = "O horário de fim deve ser após o início.";
    if (!editForm.tipo) e.tipo = "Selecione o tipo de serviço.";
    return e;
  }

  async function salvarEdicao() {
    const novosErros = validarEdit();
    if (Object.keys(novosErros).length > 0) { setErrosEdit(novosErros); return; }

    setSalvando(true);
    try {
      await onEditar(evento.id, {
        tecnicos: editForm.tecnicosSelecionados,
        contratoId: editForm.contratoId || null,
        inicio: new Date(`${editForm.data}T${editForm.horaInicio}`),
        fim: new Date(`${editForm.data}T${editForm.horaFim}`),
        tipo: editForm.tipo,
        clienteNome: editForm.clienteNome,
        endereco: editForm.endereco,
        descricao: editForm.descricao,
        veiculos: editForm.veiculos,
      });
      setEtapa("detalhes");
    } catch (err) {
      setErrosEdit({ geral: err.message });
    } finally {
      setSalvando(false);
    }
  }

  const nomeTecnicos =
    evento.tecnicos
      ?.map(id => tecnicos.find(t => t.id === id)?.nome)
      .filter(Boolean)
      .join(", ") ?? "—";

  // Fotos livres do gestor seguem vinculadas ao agendamento (recurso à parte
  // da evidência fotográfica da OS, que agora vive em ordensServico/{osId}/fotos)
  const fotosEvento = evento.fotos ?? [];

  // ─── OS (Ordem de Serviço) ──────────────────────────────────────────────
  async function criarRascunhoOS(equipamento) {
    const tecnicoNome = localStorage.getItem("uid") || "";
    const tecnicosDoEvento = (evento.tecnicos || []).map(id => {
      const tec = tecnicos.find(t => t.id === id);
      return { id, nome: tec?.nome || "" };
    });
    return criarOSRascunho(empresaId, {
      agendamentoId:        evento.id,
      tecnicoNome,
      tecnicoIds:           tecnicosDoEvento.map(t => t.id),
      tecnicosNomes:        tecnicosDoEvento.map(t => t.nome),
      clienteNome:          evento.clienteNome,
      endereco:             evento.endereco,
      tipoServico:          evento.tipo,
      descricaoAgendamento: evento.descricao,
      veiculo:              evento.veiculo,
      equipamentoId:        equipamento?.id || null,
      equipamentoNome:      equipamento?.nome || "",
      dataServico:          evento.inicio.toDate(),
    });
  }

  // ─── Ações ────────────────────────────────────────────────────────────
  // Agendamento de contrato não marca mais PMOC pela agenda — só exibe um
  // lembrete; o registro é feito pelo técnico na tela do PMOC do contrato.
  async function iniciarServico() {
    setSalvando(true);
    try {
      const { id, numero } = await criarRascunhoOS(null);
      await onAtualizar(evento.id, { status: "em_andamento", osId: id, osNumero: numero });
      setEtapa("detalhes");
    } finally {
      setSalvando(false);
    }
  }

  function abrirPmocDoContrato() {
    const contratoId = evento.contratoId;
    handleFechar();
    navigate(`/tecnico/${empresaId}/${contratoId}/pmoc`);
  }

  function avancarParaFinalizar() {
    setEtapa("finalizar");
  }

  // Verifica se outro técnico do mesmo agendamento já finalizou, evitando
  // que dois concluam a mesma OS em paralelo.
  async function verificarDuplicidadeFinal() {
    const atual = await getAppointment(empresaId, evento.id);
    if (atual?.status === "concluido") {
      alert(`Este serviço já foi finalizado.\nOS gerada: ${atual.osNumero ?? ""}`);
      return true;
    }
    return false;
  }

  async function aoConcluirFinalizacao(payload) {
    // Não fecha aqui — RelatorioServicoOS mostra a telinha de sucesso
    // (baixar PDF / editar / sair) e só fecha quando o técnico confirmar.
    await onAtualizar(evento.id, {
      status:                "concluido",
      assinatura:            payload.assinatura,
      assinaturaClienteNome: payload.assinaturaClienteNome,
    });
  }

  async function aoConcluirEdicaoRelatorio(payload) {
    // Assinatura/nome também vivem duplicados no agendamento (exibição em
    // modo leitura na etapa "detalhes") — mantém os dois em sincronia.
    await onAtualizar(evento.id, {
      assinatura:            payload.assinatura,
      assinaturaClienteNome: payload.assinaturaClienteNome,
    });
    fecharRelatorio();
  }

  async function abrirEdicaoRelatorio() {
    setSalvando(true);
    try {
      const os = await buscarOS(empresaId, evento.osId);
      setOsParaRelatorio(os || {});
      setEtapa("editarRelatorio");
    } finally {
      setSalvando(false);
    }
  }

  async function gerarPdfRelatorio() {
    setSalvando(true);
    try {
      const os = await buscarOS(empresaId, evento.osId);
      await gerarPdfRelatorioServico(os || {});
    } catch (e) {
      alert("Não foi possível gerar o PDF: " + e.message);
    } finally {
      setSalvando(false);
    }
  }

  async function atualizarFotosGestor(novasFotos) {
    // Fotos/observações livres do gestor — recurso à parte, não faz parte
    // da evidência fotográfica da OS.
    await onAtualizar(evento.id, { fotos: novasFotos });
  }

  async function excluir() {
    if (!window.confirm("Excluir este agendamento?")) return;
    setSalvando(true);
    try { await onExcluir(evento.id); handleFechar(); }
    finally { setSalvando(false); }
  }

  function handleFechar() {
    setEtapa("detalhes");
    setEditForm(null);
    setErrosEdit({});
    setOsParaRelatorio(null);
    onFechar();
  }

  const exibirRelatorio = etapa === "finalizar" || etapa === "editarRelatorio";

  // Dados de identificação do atendimento (a OS ainda não tem relatório
  // nenhum ao chegar aqui) — servem pro cabeçalho do PDF gerado na telinha
  // de sucesso, sem precisar buscar a OS de novo.
  const dadosIdentificacaoFinalizar = {
    numero:               evento.osNumero || "",
    clienteNome:          evento.clienteNome || "",
    endereco:             evento.endereco || "",
    tipoServico:          evento.tipo || "",
    equipamentoNome:      evento.equipamentoNome || "",
    dataServico:          evento.inicio,
    descricaoAgendamento: evento.descricao || "",
    tecnicosNomes:        (evento.tecnicos || []).map(id => tecnicos.find(t => t.id === id)?.nome).filter(Boolean),
  };

  function fecharRelatorio() {
    setEtapa("detalhes");
    setOsParaRelatorio(null);
  }

  // ─── Render ───────────────────────────────────────────────────────────
  return (
    <>
    <Modal aberto={aberto && !exibirRelatorio} onClose={handleFechar} titulo={
      etapa === "edicao" ? "Editar Agendamento" : evento.tipo
    }>
      <div className="max-h-[75vh] overflow-y-auto pr-1 space-y-4">

        {/* ── ETAPA: DETALHES ─────────────────────────────── */}
        {etapa === "detalhes" && (
          <>
            {/* Status + ações do gestor */}
            <div className="flex items-center justify-between">
              <span className={`text-xs font-semibold px-3 py-1 rounded-full ${COR_STATUS[evento.status] ?? COR_STATUS.agendado}`}>
                {LABEL_STATUS[evento.status] ?? evento.status}
              </span>
              {eGestor && (
                <div className="flex items-center gap-3">
                  {(evento.status === "agendado" || evento.status === "em_andamento") && (
                    <button onClick={iniciarEdicao} disabled={salvando}
                      className="flex items-center gap-1 text-xs text-[#7b8cd4] hover:text-[#6677be] transition-colors disabled:opacity-50">
                      <Pencil size={13} /> Editar
                    </button>
                  )}
                  {evento.status !== "concluido" && (
                    <button onClick={excluir} disabled={salvando}
                      className="flex items-center gap-1 text-xs text-red-400 hover:text-red-600 transition-colors disabled:opacity-50">
                      <Trash2 size={13} /> Excluir
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* OS gerada */}
            {evento.osNumero && (
              <div className="bg-green-50 border border-green-200 rounded-xl px-3 py-2 text-xs font-semibold text-green-700">
                OS gerada: {evento.osNumero}
              </div>
            )}

            <InfoLinha Icone={Clock} label="Data e horário">
              <p className="text-sm text-gray-700 capitalize">{formatarData(evento.inicio)}</p>
              <p className="text-sm text-gray-500">{formatarHora(evento.inicio)} – {formatarHora(evento.fim)}</p>
            </InfoLinha>

            {evento.clienteNome && (
              <InfoLinha Icone={User} label="Cliente / Local">
                <p className="text-sm text-gray-700">{evento.clienteNome}</p>
              </InfoLinha>
            )}

            {evento.equipamentoNome && (
              <InfoLinha Icone={Wrench} label="Equipamento">
                <p className="text-sm text-gray-700">{evento.equipamentoNome}</p>
              </InfoLinha>
            )}

            {evento.endereco && (
              <InfoLinha Icone={MapPin} label="Endereço">
                <p className="text-sm text-gray-700">{evento.endereco}</p>
              </InfoLinha>
            )}

            <InfoLinha Icone={User} label="Técnico(s)">
              <p className="text-sm text-gray-700">{nomeTecnicos}</p>
            </InfoLinha>

            {(evento.veiculos?.length > 0 || evento.veiculo) && (
              <InfoLinha Icone={Car} label="Veículo">
                <p className="text-sm text-gray-700">
                  {evento.veiculos?.length > 0 ? evento.veiculos.join(", ") : evento.veiculo}
                </p>
              </InfoLinha>
            )}

            {evento.descricao && (
              <InfoLinha Icone={FileText} label="Observações">
                <p className="text-sm text-gray-700 whitespace-pre-wrap">{evento.descricao}</p>
              </InfoLinha>
            )}

            {/* Lembrete de PMOC — agendamento vinculado a contrato */}
            {eTecnico && evento.contratoId && evento.status !== "cancelado" && (
              <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 space-y-2">
                <div className="flex gap-2 text-sm text-amber-800">
                  <ClipboardList size={16} className="flex-shrink-0 mt-0.5" />
                  <p>
                    <strong>Lembrete:</strong> este atendimento é de contrato. Não esqueça de
                    registrar o PMOC dos equipamentos atendidos.
                  </p>
                </div>
                <button onClick={abrirPmocDoContrato}
                  className="w-full py-2 text-sm font-semibold text-amber-800 border border-amber-300 rounded-lg hover:bg-amber-100 transition-colors">
                  Abrir PMOC do contrato
                </button>
              </div>
            )}

            {/* Registro fotográfico da OS — técnico, durante o atendimento */}
            {eTecnico && evento.status === "em_andamento" && evento.osId && (
              <div>
                <p className="text-[10px] font-semibold text-gray-400 uppercase tracking-wide mb-2">
                  Fotos do serviço
                </p>
                <FotoCapturaOS
                  empresaId={empresaId}
                  osId={evento.osId}
                  autorId={localStorage.getItem("usuarioId") || ""}
                  autorNome={localStorage.getItem("uid") || ""}
                />
              </div>
            )}

            {/* Fotos — gestor/patrão pode adicionar observações livres em qualquer status (exceto cancelado) */}
            {eGestor && evento.status !== "cancelado" && (
              <FotoUpload
                empresaId={empresaId}
                agendamentoId={evento.id}
                fotosIniciais={fotosEvento}
                onFotosChange={atualizarFotosGestor}
                label="Fotos / Observações"
              />
            )}

            {/* Mesmas fotos/observações do gestor, em modo leitura para o técnico */}
            {eTecnico && fotosEvento.length > 0 && (
              <div>
                <p className="text-[10px] font-semibold text-gray-400 uppercase tracking-wide mb-2">
                  Fotos / Observações do gestor
                </p>
                <div className="flex flex-wrap gap-2">
                  {fotosEvento.map((url, i) => (
                    <img
                      key={i}
                      src={url}
                      alt={`Observação ${i + 1}`}
                      onClick={() => setFotoAmpliada(url)}
                      className="w-20 h-20 object-cover rounded-xl border border-gray-200 cursor-pointer hover:opacity-80 transition-opacity"
                    />
                  ))}
                </div>
              </div>
            )}

            {/* Registro fotográfico da OS (concluído) — exibe para técnico */}
            {eTecnico && evento.status === "concluido" && evento.osId && (
              <div>
                <p className="text-[10px] font-semibold text-gray-400 uppercase tracking-wide mb-2">
                  Fotos do serviço
                </p>
                <FotoCapturaOS
                  empresaId={empresaId}
                  osId={evento.osId}
                  somenteLeitura
                />
              </div>
            )}

            {/* Assinatura salva */}
            {evento.status === "concluido" && evento.assinatura && (
              <div>
                <p className="text-[10px] font-semibold text-gray-400 uppercase tracking-wide mb-2">
                  Assinatura coletada {evento.assinaturaClienteNome && `· ${evento.assinaturaClienteNome}`}
                </p>
                <img src={evento.assinatura} alt="Assinatura"
                  className="w-full max-h-28 object-contain border border-gray-200 rounded-xl bg-gray-50" />
              </div>
            )}

            {/* Ações do técnico */}
            {eTecnico && evento.status !== "concluido" && evento.status !== "cancelado" && (
              <div className="pt-1">
                {evento.status === "agendado" && (
                  <button onClick={iniciarServico} disabled={salvando}
                    className="w-full flex items-center justify-center gap-2 py-3 text-sm font-semibold text-white bg-[#7b8cd4] rounded-xl hover:bg-[#6677be] disabled:opacity-50 transition-colors">
                    <Play size={16} />
                    {salvando ? "Atualizando..." : "Iniciar Serviço"}
                  </button>
                )}
                {evento.status === "em_andamento" && (
                  <button onClick={avancarParaFinalizar}
                    className="w-full flex items-center justify-center gap-2 py-3 text-sm font-semibold text-white bg-green-600 rounded-xl hover:bg-green-700 transition-colors">
                    <CheckCircle size={16} />
                    Finalizar Serviço
                    <ChevronRight size={16} />
                  </button>
                )}
              </div>
            )}

            {evento.status === "concluido" && (
              <div className="flex items-center justify-center gap-2 text-green-600 py-1">
                <CheckCircle size={16} />
                <span className="text-sm font-medium">Serviço concluído · {evento.osNumero ?? ""}</span>
              </div>
            )}

            {/* PDF do relatório, pra entregar ao cliente do agendamento */}
            {evento.status === "concluido" && evento.osId && (
              <button onClick={gerarPdfRelatorio} disabled={salvando}
                className="w-full flex items-center justify-center gap-2 py-2.5 text-sm font-semibold text-white bg-[#14213D] rounded-xl hover:bg-[#1c2c52] disabled:opacity-50 transition-colors">
                <FileDown size={14} />
                {salvando ? "Gerando PDF..." : "Gerar PDF do relatório"}
              </button>
            )}

            {/* Relatório é editável a qualquer momento, mesmo já concluído */}
            {eTecnico && evento.status === "concluido" && evento.osId && (
              <button onClick={abrirEdicaoRelatorio} disabled={salvando}
                className="w-full flex items-center justify-center gap-2 py-2.5 text-sm font-semibold text-[#7b8cd4] border border-[#7b8cd4] rounded-xl hover:bg-[#f0f2ff] disabled:opacity-50 transition-colors">
                <Pencil size={14} />
                {salvando ? "Abrindo..." : "Editar relatório"}
              </button>
            )}
          </>
        )}

        {/* ── ETAPA: EDIÇÃO ───────────────────────────────── */}
        {etapa === "edicao" && editForm && (
          <div className="space-y-4">
            {errosEdit.geral && (
              <div className="bg-red-50 border border-red-200 text-red-700 text-sm p-3 rounded-lg">
                {errosEdit.geral}
              </div>
            )}

            {/* Técnicos */}
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                Técnico(s) <span className="text-red-500">*</span>
              </label>
              <div className="flex flex-wrap gap-2">
                {tecnicos.map(tec => (
                  <button
                    key={tec.id}
                    type="button"
                    onClick={() => toggleTecnicoEdit(tec.id)}
                    className={`px-3 py-1.5 text-sm rounded-full border transition-colors ${
                      editForm.tecnicosSelecionados.includes(tec.id)
                        ? "bg-[#7b8cd4] text-white border-[#7b8cd4]"
                        : "bg-white text-gray-700 border-gray-300 hover:border-[#7b8cd4]"
                    }`}
                  >
                    {tec.nome}
                  </button>
                ))}
              </div>
              {errosEdit.tecnicosSelecionados && (
                <p className="text-red-500 text-xs mt-1">{errosEdit.tecnicosSelecionados}</p>
              )}
            </div>

            {/* Data */}
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Data <span className="text-red-500">*</span>
              </label>
              <input type="date" value={editForm.data}
                onChange={e => atualizarEdit("data", e.target.value)}
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#7b8cd4]" />
              {errosEdit.data && <p className="text-red-500 text-xs mt-1">{errosEdit.data}</p>}
            </div>

            {/* Horários */}
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Início <span className="text-red-500">*</span>
                </label>
                <input type="time" value={editForm.horaInicio}
                  onChange={e => atualizarEdit("horaInicio", e.target.value)}
                  className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#7b8cd4]" />
                {errosEdit.horaInicio && <p className="text-red-500 text-xs mt-1">{errosEdit.horaInicio}</p>}
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Fim <span className="text-red-500">*</span>
                </label>
                <input type="time" value={editForm.horaFim}
                  onChange={e => atualizarEdit("horaFim", e.target.value)}
                  className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#7b8cd4]" />
                {errosEdit.horaFim && <p className="text-red-500 text-xs mt-1">{errosEdit.horaFim}</p>}
              </div>
            </div>

            {/* Tipo */}
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Tipo de serviço <span className="text-red-500">*</span>
              </label>
              <select value={editForm.tipo} onChange={e => atualizarEdit("tipo", e.target.value)}
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#7b8cd4]">
                <option value="">Selecione...</option>
                {TIPOS_SERVICO.map(t => <option key={t} value={t}>{t}</option>)}
              </select>
              {errosEdit.tipo && <p className="text-red-500 text-xs mt-1">{errosEdit.tipo}</p>}
            </div>

            {/* Contrato */}
            {contratos.length > 0 && (
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Contrato</label>
                <select value={editForm.contratoId}
                  onChange={e => selecionarContratoEdit(e.target.value)}
                  className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#7b8cd4]">
                  <option value="">— Selecione um contrato —</option>
                  {contratos.map(c => (
                    <option key={c.id} value={c.id}>{c.nome}</option>
                  ))}
                </select>
              </div>
            )}

            {/* Cliente */}
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Cliente / Local</label>
              <input type="text" value={editForm.clienteNome}
                onChange={e => atualizarEdit("clienteNome", e.target.value)}
                placeholder="Nome do cliente ou local"
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#7b8cd4]" />
            </div>

            {/* Endereço */}
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Endereço</label>
              <input type="text" value={editForm.endereco}
                onChange={e => atualizarEdit("endereco", e.target.value)}
                placeholder="Rua, número, bairro, cidade"
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#7b8cd4]" />
            </div>

            {/* Veículos — seleção múltipla */}
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                Veículo(s)
                {editForm.veiculos.length > 0 && (
                  <span className="ml-2 text-xs font-normal text-gray-400">
                    {editForm.veiculos.join(", ")}
                  </span>
                )}
              </label>
              <div className="grid grid-cols-2 gap-2">
                {nomesParaSelecao(veiculosAtivos, editForm.veiculos).map(v => (
                  <button key={v} type="button"
                    onClick={() => toggleVeiculoEdit(v)}
                    className={`py-2 rounded-xl text-sm font-semibold border transition-all active:scale-95 ${
                      editForm.veiculos.includes(v)
                        ? "bg-[#1a1a2e] text-white border-[#1a1a2e]"
                        : "bg-white text-gray-600 border-gray-200 hover:border-[#7b8cd4]"
                    }`}
                  >
                    {v}
                  </button>
                ))}
              </div>
            </div>

            {/* Observações */}
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Observações</label>
              <textarea value={editForm.descricao}
                onChange={e => atualizarEdit("descricao", e.target.value)}
                rows={3} placeholder="Detalhes do serviço, equipamentos, etc."
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#7b8cd4] resize-none" />
            </div>

            {/* Ações */}
            <div className="flex gap-3 pt-1">
              <button type="button" onClick={() => setEtapa("detalhes")} disabled={salvando}
                className="flex items-center gap-1 px-4 py-2 text-sm text-gray-600 border border-gray-300 rounded-lg hover:bg-gray-50 transition-colors disabled:opacity-50">
                <ArrowLeft size={14} /> Voltar
              </button>
              <button type="button" onClick={salvarEdicao} disabled={salvando}
                className="flex-1 flex items-center justify-center gap-2 py-2 text-sm font-semibold text-white bg-[#7b8cd4] rounded-lg hover:bg-[#6677be] transition-colors disabled:opacity-50">
                {salvando ? "Salvando..." : "Salvar alterações"}
              </button>
            </div>
          </div>
        )}

      </div>

      <VisualizadorFoto url={fotoAmpliada} onClose={() => setFotoAmpliada(null)} />
    </Modal>

    <RelatorioServicoOS
      aberto={aberto && exibirRelatorio}
      modo={etapa === "finalizar" ? "finalizar" : "editar"}
      empresaId={empresaId}
      osId={evento.osId}
      autorId={localStorage.getItem("usuarioId") || ""}
      autorNome={localStorage.getItem("uid") || ""}
      dadosIniciais={etapa === "editarRelatorio" ? (osParaRelatorio || {}) : dadosIdentificacaoFinalizar}
      onFechar={fecharRelatorio}
      onVerificarDuplicidade={etapa === "finalizar" ? verificarDuplicidadeFinal : undefined}
      onConcluir={etapa === "finalizar" ? aoConcluirFinalizacao : aoConcluirEdicaoRelatorio}
    />
    </>
  );
}
