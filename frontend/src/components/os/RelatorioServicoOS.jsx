import { useEffect, useState } from "react";
import { ArrowLeft, ArrowRight, Check, RotateCcw, CheckCircle2, FileDown, Pencil } from "lucide-react";
import AssinaturaPad from "../agenda/AssinaturaPad";
import FotoCapturaOS from "./FotoCapturaOS";
import { finalizarOS, atualizarRelatorioOS, salvarAssinaturaOS } from "../../services/os/osService";
import { salvarRascunhoLocal, carregarRascunhoLocal, limparRascunhoLocal } from "../../services/os/osRascunhoLocal";
import { gerarPdfRelatorioServico } from "../../services/relatorioServicoPdf";

const STEPS = ["Relatório", "Fotos", "Assinatura"];

// Toques rápidos pra montar "serviço executado" sem digitar — o texto livre
// abaixo continua disponível pra quem quiser complementar.
const PRESETS_SERVICO = [
  "Limpeza", "Troca de peça", "Carga de gás", "Instalação",
  "Reparo elétrico", "Revisão geral", "Troca de filtro", "Ajuste/regulagem",
];

const MEDICOES_VAZIAS = { temperatura: "", pressaoGas: "", amperagem: "" };

// OS antigas guardavam materiais como texto livre — converte pra lista pra
// poder editar no mesmo formato das novas, sem perder o que já tinha.
function materiaisIniciais(valor) {
  if (Array.isArray(valor)) return valor;
  if (typeof valor === "string" && valor.trim()) return [{ descricao: valor, qtd: 1 }];
  return [];
}

// Tela cheia de relatório de serviço (relatório + fotos + assinatura), no
// mesmo padrão de wizard usado na criação de orçamentos — pensada pra ser
// simples de preencher em campo, pelo técnico.
//
// modo "finalizar": usada ao concluir o atendimento (Agenda). Passo 1 exige
// serviço executado antes de avançar; passo 3 exige nome + assinatura.
// Autosalva rascunho local por OS, then limpa ao concluir com sucesso.
//
// modo "editar": usada para corrigir/completar um relatório já salvo (ver
// OS do gestor, ou o próprio técnico revisitando uma OS concluída). Sem
// rascunho local, navegação livre entre passos, assinatura existente fica
// preservada a menos que o usuário peça pra coletar de novo.
export default function RelatorioServicoOS({
  aberto, modo = "finalizar", empresaId, osId, autorId, autorNome,
  dadosIniciais = {}, onFechar, onVerificarDuplicidade, onConcluir,
}) {
  const [step, setStep] = useState(0);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");
  const [rascunhoRecuperado, setRascunhoRecuperado] = useState(false);

  // Tela de sucesso — só aparece quando a sessão começou como "finalizar"
  // (ver `modo` abaixo). "Editar relatório" ali dentro passa a se comportar
  // como modo editar (modoPosSucesso), sem precisar fechar e reabrir a tela.
  const [sucesso, setSucesso] = useState(false);
  const [modoPosSucesso, setModoPosSucesso] = useState(false);
  const [osFinalizado, setOsFinalizado] = useState(null);
  const [gerandoPdf, setGerandoPdf] = useState(false);
  const modoEfetivo = modoPosSucesso ? "editar" : modo;

  const [chipsServico, setChipsServico] = useState([]);
  const [servicoTexto, setServicoTexto] = useState("");
  const [materiais, setMateriais] = useState([]);
  const [medicoes, setMedicoes] = useState(MEDICOES_VAZIAS);
  const [pendencias, setPendencias] = useState("");
  const [nomeCliente, setNomeCliente] = useState("");
  const [assinatura, setAssinatura] = useState(null);
  const [reassinar, setReassinar] = useState(false);

  useEffect(() => {
    if (!aberto || !osId) return;
    setStep(0);
    setErro("");
    setReassinar(false);
    setSucesso(false);
    setModoPosSucesso(false);
    setOsFinalizado(null);

    const draft = modo === "finalizar" ? carregarRascunhoLocal(osId) : null;
    if (draft) {
      setChipsServico(draft.chipsServico || []);
      setServicoTexto(draft.servicoTexto || "");
      setMateriais(draft.materiais || []);
      setMedicoes({ ...MEDICOES_VAZIAS, ...(draft.medicoes || {}) });
      setPendencias(draft.pendencias || "");
      setNomeCliente(draft.nomeCliente || "");
      setAssinatura(draft.assinatura || null);
      setRascunhoRecuperado(true);
    } else {
      setChipsServico([]);
      setServicoTexto(dadosIniciais.servicoExecutado || "");
      setMateriais(materiaisIniciais(dadosIniciais.materiaisUtilizados));
      setMedicoes({ ...MEDICOES_VAZIAS, ...(dadosIniciais.medicoes || {}) });
      setPendencias(dadosIniciais.pendencias || "");
      setNomeCliente(dadosIniciais.assinaturaClienteNome || "");
      setAssinatura(dadosIniciais.assinatura || null);
      setRascunhoRecuperado(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aberto, osId, modo]);

  // Autosalva o progresso só durante a finalização — é o momento em que
  // perder o preenchimento (rede cair, app fechar) obrigaria a repetir tudo
  // e, pior, pedir a assinatura do cliente de novo.
  useEffect(() => {
    if (!aberto || modo !== "finalizar" || !osId) return;
    if (!servicoTexto && chipsServico.length === 0 && materiais.length === 0 && !nomeCliente && !assinatura) return;
    salvarRascunhoLocal(osId, { chipsServico, servicoTexto, materiais, medicoes, pendencias, nomeCliente, assinatura });
  }, [aberto, modo, osId, chipsServico, servicoTexto, materiais, medicoes, pendencias, nomeCliente, assinatura]);

  if (!aberto) return null;

  function toggleChip(item) {
    setChipsServico(prev => prev.includes(item) ? prev.filter(x => x !== item) : [...prev, item]);
  }
  function montarServicoExecutado() {
    const partes = [...chipsServico];
    if (servicoTexto.trim()) partes.push(servicoTexto.trim());
    return partes.join(" · ");
  }
  const passo1Valido = chipsServico.length > 0 || servicoTexto.trim().length > 0;
  const passo3Valido = nomeCliente.trim().length > 0 && !!assinatura;
  const podeNavegarLivre = modoEfetivo === "editar";

  function montarPayload() {
    return {
      servicoExecutado:      montarServicoExecutado(),
      materiaisUtilizados:   materiais.filter(m => (m.descricao || "").trim()),
      medicoes,
      pendencias,
      assinatura,
      assinaturaClienteNome: nomeCliente.trim(),
    };
  }

  async function confirmarAssinatura(base64) {
    setAssinatura(base64);
    setReassinar(false);
  }

  async function finalizar() {
    const payload = montarPayload();
    // Guarda a assinatura no rascunho antes de qualquer chamada de rede —
    // se a conexão cair a partir daqui, ela não se perde.
    salvarRascunhoLocal(osId, { chipsServico, servicoTexto, materiais, medicoes, pendencias, nomeCliente, assinatura: payload.assinatura });

    setSalvando(true);
    setErro("");
    try {
      // Persiste a assinatura isoladamente, antes de qualquer outra escrita —
      // mesmo que o restante falhe por rede, a assinatura já coletada do
      // cliente não fica só no dispositivo, também está salva na nuvem.
      await salvarAssinaturaOS(empresaId, osId, {
        assinatura:            payload.assinatura,
        assinaturaClienteNome: payload.assinaturaClienteNome,
      });

      if (onVerificarDuplicidade) {
        const jaFinalizado = await onVerificarDuplicidade();
        if (jaFinalizado) { limparRascunhoLocal(osId); onFechar(); return; }
      }
      await finalizarOS(empresaId, osId, payload);
      limparRascunhoLocal(osId);
      await onConcluir?.(payload);
      // Sessão nasceu como finalização — mostra a telinha de sucesso em vez
      // de fechar (o técnico decide dali se baixa o PDF, edita ou sai).
      if (modo === "finalizar") {
        setOsFinalizado({ ...dadosIniciais, ...payload });
        setSucesso(true);
      }
    } catch (e) {
      setErro(
        "A assinatura do cliente já foi salva e não será perdida. Só não foi possível concluir agora: " +
        e.message + ". Tente novamente quando a conexão voltar."
      );
    } finally {
      setSalvando(false);
    }
  }

  async function salvarEdicao() {
    const payload = montarPayload();
    setSalvando(true);
    setErro("");
    try {
      await atualizarRelatorioOS(empresaId, osId, payload);
      await onConcluir?.(payload);
      // Editando depois de um "Concluir Serviço" nesta mesma sessão — volta
      // pra telinha de sucesso em vez de fechar sozinho.
      if (modo === "finalizar") {
        setOsFinalizado({ ...dadosIniciais, ...payload });
        setSucesso(true);
      }
    } catch (e) {
      setErro("Não foi possível salvar: " + e.message);
    } finally {
      setSalvando(false);
    }
  }

  async function handleBaixarPdf() {
    setGerandoPdf(true);
    setErro("");
    try {
      await gerarPdfRelatorioServico(osFinalizado || dadosIniciais);
    } catch (e) {
      setErro("Não foi possível gerar o PDF: " + e.message);
    } finally {
      setGerandoPdf(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-slate-50 flex flex-col">
      <div className="bg-white border-b border-gray-100 px-4 py-3 flex-shrink-0">
        <div className="flex items-center justify-between max-w-lg mx-auto mb-2">
          <button onClick={onFechar} disabled={salvando} className="text-gray-500 disabled:opacity-50">
            <ArrowLeft size={18} />
          </button>
          <h1 className="text-sm font-bold text-gray-800">
            {sucesso ? "Concluído!" : modoEfetivo === "finalizar" ? "Finalizar Serviço" : "Editar Relatório"}
          </h1>
          <div className="w-[18px]" />
        </div>
        {!sucesso && (
        <div className="flex items-center justify-between max-w-lg mx-auto">
          {STEPS.map((s, i) => (
            <div key={s} className="flex items-center gap-1">
              <button
                type="button"
                disabled={!podeNavegarLivre}
                onClick={() => podeNavegarLivre && setStep(i)}
                className={`flex items-center gap-1.5 ${i <= step ? "opacity-100" : "opacity-40"} ${podeNavegarLivre ? "cursor-pointer" : "cursor-default"}`}
              >
                <div className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold transition-colors ${
                  i < step ? "bg-green-500 text-white"
                  : i === step ? "bg-[#14213D] text-white"
                  : "bg-gray-200 text-gray-400"}`}>
                  {i < step ? "✓" : i + 1}
                </div>
                <span className={`text-xs font-medium hidden sm:block ${i === step ? "text-[#14213D]" : "text-gray-500"}`}>{s}</span>
              </button>
              {i < STEPS.length - 1 && (
                <div className={`w-8 sm:w-12 h-0.5 mx-1 ${i < step ? "bg-green-400" : "bg-gray-200"}`} />
              )}
            </div>
          ))}
        </div>
        )}
      </div>

      {sucesso ? (
        <main className="flex-grow overflow-y-auto p-6 max-w-lg mx-auto w-full flex flex-col items-center justify-center text-center gap-5">
          <div className="w-20 h-20 rounded-full bg-green-100 flex items-center justify-center">
            <CheckCircle2 size={44} className="text-green-600" />
          </div>

          <div>
            <h2 className="text-lg font-bold text-gray-800">Serviço concluído com sucesso!</h2>
            <p className="text-sm text-gray-500 mt-1">
              O relatório foi salvo. Baixe o PDF ou revise antes de encerrar.
            </p>
          </div>

          {erro && (
            <div className="w-full bg-red-50 border border-red-200 text-red-600 text-sm p-3 rounded-lg text-left">{erro}</div>
          )}

          <div className="w-full bg-red-600 text-white font-extrabold text-center rounded-xl px-4 py-4 text-base leading-snug shadow-lg">
            ENVIE A O.S. PARA O ANDRÉ AO FINALIZAR O SERVIÇO
          </div>

          <div className="w-full flex flex-col gap-2.5">
            <button
              onClick={handleBaixarPdf}
              disabled={gerandoPdf}
              className="w-full flex items-center justify-center gap-2 py-3 text-sm font-semibold text-white bg-[#14213D] rounded-xl hover:bg-[#1c2c52] disabled:opacity-50 transition-colors"
            >
              <FileDown size={16} /> {gerandoPdf ? "Gerando PDF..." : "Baixar PDF do relatório"}
            </button>
            <button
              onClick={() => { setModoPosSucesso(true); setSucesso(false); setStep(0); }}
              className="w-full flex items-center justify-center gap-2 py-3 text-sm font-semibold text-[#7b8cd4] border border-[#7b8cd4] rounded-xl hover:bg-[#f0f2ff] transition-colors"
            >
              <Pencil size={15} /> Editar relatório
            </button>
            <button
              onClick={onFechar}
              className="w-full py-2.5 text-sm text-gray-500 hover:text-gray-700 transition-colors"
            >
              Concluir e voltar
            </button>
          </div>
        </main>
      ) : (
      <>
      <main className="flex-grow overflow-y-auto p-4 max-w-lg mx-auto w-full space-y-4">
        {rascunhoRecuperado && (
          <div className="bg-blue-50 border border-blue-200 text-blue-700 text-xs p-2.5 rounded-lg">
            Continuando de onde você parou — nada foi perdido.
          </div>
        )}
        {erro && (
          <div className="bg-red-50 border border-red-200 text-red-600 text-sm p-3 rounded-lg">{erro}</div>
        )}

        {/* ── Passo 1: Relatório ──────────────────────────────── */}
        {step === 0 && (
          <div className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                Serviço executado <span className="text-red-500">*</span>
              </label>
              <div className="flex flex-wrap gap-2 mb-2">
                {PRESETS_SERVICO.map(item => (
                  <button
                    key={item}
                    type="button"
                    onClick={() => toggleChip(item)}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-full border transition-colors ${
                      chipsServico.includes(item)
                        ? "bg-[#7b8cd4] text-white border-[#7b8cd4]"
                        : "bg-white text-gray-600 border-gray-300 hover:border-[#7b8cd4]"
                    }`}
                  >
                    {item}
                  </button>
                ))}
              </div>
              <textarea
                value={servicoTexto}
                onChange={e => setServicoTexto(e.target.value)}
                rows={2}
                placeholder="Detalhes adicionais"
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#7b8cd4] resize-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-gray-500 mb-1">
                Recomendações <span className="text-gray-400 font-normal">(opcional)</span>
              </label>
              <textarea
                value={pendencias}
                onChange={e => setPendencias(e.target.value)}
                rows={2}
                placeholder="Alguma recomendação pro cliente? Ex: revisão em 6 meses, cuidados de uso..."
                className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm text-gray-600 focus:outline-none focus:ring-1 focus:ring-gray-300 resize-none"
              />
            </div>
          </div>
        )}

        {/* ── Passo 2: Fotos ──────────────────────────────────── */}
        {step === 1 && (
          <FotoCapturaOS empresaId={empresaId} osId={osId} autorId={autorId} autorNome={autorNome} />
        )}

        {/* ── Passo 3: Assinatura ─────────────────────────────── */}
        {step === 2 && (
          <div className="space-y-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Nome de quem está assinando <span className="text-red-500">*</span>
              </label>
              <input
                type="text"
                value={nomeCliente}
                onChange={e => setNomeCliente(e.target.value)}
                placeholder="Nome completo do cliente/responsável"
                className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-[#7b8cd4]"
              />
            </div>

            {assinatura && !reassinar ? (
              <div>
                <p className="text-[10px] font-semibold text-gray-400 uppercase tracking-wide mb-2">
                  Assinatura coletada
                </p>
                <img src={assinatura} alt="Assinatura"
                  className="w-full max-h-28 object-contain border border-gray-200 rounded-xl bg-gray-50" />
                <button
                  type="button"
                  onClick={() => setReassinar(true)}
                  className="w-full mt-2 flex items-center justify-center gap-1.5 py-2 text-xs text-gray-500 border border-gray-300 rounded-lg hover:bg-gray-50"
                >
                  <RotateCcw size={12} /> Coletar assinatura novamente
                </button>
              </div>
            ) : nomeCliente.trim() ? (
              <AssinaturaPad onConfirmar={confirmarAssinatura} onCancelar={() => setReassinar(false)} />
            ) : (
              <p className="text-xs text-gray-400 text-center">
                Informe o nome do cliente para habilitar a assinatura.
              </p>
            )}
          </div>
        )}
      </main>

      <div className="bg-white border-t border-gray-100 p-4 flex-shrink-0">
        <div className="max-w-lg mx-auto flex gap-3">
          {modoEfetivo === "editar" ? (
            <button
              onClick={salvarEdicao}
              disabled={salvando}
              className="flex-1 flex items-center justify-center gap-2 py-2.5 text-sm font-semibold text-white bg-[#7b8cd4] rounded-xl hover:bg-[#6677be] disabled:opacity-40 transition-colors"
            >
              <Check size={14} /> {salvando ? "Salvando..." : "Salvar alterações"}
            </button>
          ) : (
            <>
              {step > 0 && (
                <button
                  onClick={() => setStep(s => s - 1)}
                  disabled={salvando}
                  className="flex items-center gap-1 px-4 py-2.5 text-sm text-gray-600 border border-gray-300 rounded-xl hover:bg-gray-50 disabled:opacity-50 transition-colors"
                >
                  <ArrowLeft size={14} /> Voltar
                </button>
              )}
              {step < STEPS.length - 1 && (
                <button
                  onClick={() => setStep(s => s + 1)}
                  disabled={step === 0 && !passo1Valido}
                  className="flex-1 flex items-center justify-center gap-2 py-2.5 text-sm font-semibold text-white bg-[#14213D] rounded-xl hover:bg-[#1c2c52] disabled:opacity-40 transition-colors"
                >
                  Avançar <ArrowRight size={14} />
                </button>
              )}
              {step === STEPS.length - 1 && (
                <button
                  onClick={finalizar}
                  disabled={!passo3Valido || salvando}
                  className="flex-1 flex items-center justify-center gap-2 py-2.5 text-sm font-semibold text-white bg-green-600 rounded-xl hover:bg-green-700 disabled:opacity-40 transition-colors"
                >
                  <Check size={14} /> {salvando ? "Concluindo..." : "Concluir Serviço"}
                </button>
              )}
            </>
          )}
        </div>
        {salvando && (
          <p className="text-center text-xs text-gray-500 animate-pulse mt-2">
            {modoEfetivo === "finalizar" ? "Salvando assinatura e concluindo..." : "Salvando alterações..."}
          </p>
        )}
      </div>
      </>
      )}
    </div>
  );
}
