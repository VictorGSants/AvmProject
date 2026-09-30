import { db } from "../../config/firebaseConfig";
import { collection, addDoc, getDocs, getDoc, doc, updateDoc, query, orderBy, Timestamp, serverTimestamp } from "firebase/firestore";

// Cria a OS já no início do atendimento (status "em_andamento"), antes de
// existir relatório/assinatura — é o que dá às fotos e medições um osId
// real para se vincular durante toda a execução.
export async function criarOSRascunho(empresaId, dados) {
  const ref = collection(db, "empresas", empresaId, "ordensServico");
  const numero = `OS-${Date.now().toString().slice(-6)}`;

  const docRef = await addDoc(ref, {
    numero,
    status:               "em_andamento",
    agendamentoId:        dados.agendamentoId,
    tecnicoNome:          dados.tecnicoNome          || "",
    tecnicoIds:           dados.tecnicoIds           || [],
    tecnicosNomes:        dados.tecnicosNomes        || [dados.tecnicoNome || ""],
    clienteNome:          dados.clienteNome          || "",
    endereco:             dados.endereco             || "",
    tipoServico:          dados.tipoServico          || "",
    descricaoAgendamento: dados.descricaoAgendamento || "",
    veiculo:              dados.veiculo              || "",
    equipamentoId:        dados.equipamentoId        || null,
    equipamentoNome:      dados.equipamentoNome      || "",
    contagemFotos:        { antes: 0, durante: 0, depois: 0 },
    medicoes:             {},
    dataServico:          Timestamp.fromDate(dados.dataServico),
    criadoEm:             serverTimestamp(),
  });

  return { id: docRef.id, numero };
}

export async function buscarOS(empresaId, osId) {
  const snap = await getDoc(doc(db, "empresas", empresaId, "ordensServico", osId));
  if (!snap.exists()) return null;
  return { id: snap.id, ...snap.data() };
}

// Fecha a OS aberta por criarOSRascunho, gravando o relatório do serviço.
// materiaisUtilizados é uma lista [{descricao, qtd}] a partir daqui — OS
// antigas guardavam texto livre nesse campo, então quem lê precisa aceitar
// os dois formatos (ver renderMateriais em NovaOs.jsx).
export async function finalizarOS(empresaId, osId, dados) {
  const ref = doc(db, "empresas", empresaId, "ordensServico", osId);
  await updateDoc(ref, {
    status:                 "concluido",
    servicoExecutado:       dados.servicoExecutado,
    materiaisUtilizados:    dados.materiaisUtilizados || [],
    medicoes:               dados.medicoes || {},
    pendencias:             dados.pendencias || "",
    assinatura:             dados.assinatura || null,
    assinaturaClienteNome:  dados.assinaturaClienteNome || "",
    concluidoEm:            serverTimestamp(),
  });
}

// Atualiza o relatório de uma OS já concluída, sem alterar status/data de
// conclusão — usado quando técnico ou gestor precisa corrigir ou completar
// algo depois da finalização (relatório é editável a qualquer momento).
export async function atualizarRelatorioOS(empresaId, osId, dados) {
  const ref = doc(db, "empresas", empresaId, "ordensServico", osId);
  await updateDoc(ref, {
    servicoExecutado:       dados.servicoExecutado,
    materiaisUtilizados:    dados.materiaisUtilizados || [],
    medicoes:               dados.medicoes || {},
    pendencias:             dados.pendencias || "",
    assinatura:             dados.assinatura || null,
    assinaturaClienteNome:  dados.assinaturaClienteNome || "",
    relatorioAtualizadoEm:  serverTimestamp(),
  });
}

// Grava a assinatura na OS isoladamente, sem mudar o status — usado para
// persistir a assinatura assim que ela é confirmada, antes do restante do
// fluxo de finalização (que pode falhar por rede e não deve arriscar a
// assinatura já coletada do cliente).
export async function salvarAssinaturaOS(empresaId, osId, dados) {
  const ref = doc(db, "empresas", empresaId, "ordensServico", osId);
  await updateDoc(ref, {
    assinatura:            dados.assinatura || null,
    assinaturaClienteNome: dados.assinaturaClienteNome || "",
    assinaturaSalvaEm:     serverTimestamp(),
  });
}

export async function createOS(empresaId, dados) {
  const ref = collection(db, "empresas", empresaId, "ordensServico");
  const numero = `OS-${Date.now().toString().slice(-6)}`;

  const docRef = await addDoc(ref, {
    numero,
    agendamentoId:        dados.agendamentoId,
    tecnicoNome:          dados.tecnicoNome          || "",
    tecnicoIds:           dados.tecnicoIds           || [],
    tecnicosNomes:        dados.tecnicosNomes        || [dados.tecnicoNome || ""],
    clienteNome:          dados.clienteNome          || "",
    endereco:             dados.endereco             || "",
    tipoServico:          dados.tipoServico          || "",
    descricaoAgendamento: dados.descricaoAgendamento || "",
    servicoExecutado:     dados.servicoExecutado,
    materiaisUtilizados:  dados.materiaisUtilizados  || "",
    veiculo:              dados.veiculo              || "",
    fotos:                dados.fotos                || [],
    assinatura:           dados.assinatura           || null,
    dataServico:          Timestamp.fromDate(dados.dataServico),
    criadoEm:             Timestamp.now(),
  });

  return { id: docRef.id, numero };
}

export async function getOrdens(empresaId) {
  const ref = collection(db, "empresas", empresaId, "ordensServico");
  const q = query(ref, orderBy("criadoEm", "desc"));
  const snapshot = await getDocs(q);
  return snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
}

// Salva avaliações individuais por técnico.
// `avaliacao.avaliacoes` é um array: [{tecnicoId, tecnicoNome, desempenho, comissaoPct, comissaoValor, observacoes}]
export async function avaliarOS(empresaId, osId, avaliacao) {
  const ref = doc(db, "empresas", empresaId, "ordensServico", osId);
  await updateDoc(ref, {
    avaliada:      true,
    valorServico:  avaliacao.valorServico,
    comissaoTotal: avaliacao.comissaoTotal,
    avaliacoes:    avaliacao.avaliacoes,
    avaliadoPor:   avaliacao.avaliadoPor,
    avaliadoEm:    Timestamp.now(),
  });
}
