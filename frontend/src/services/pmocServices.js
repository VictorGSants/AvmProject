import { getDocs, updateDoc, doc, addDoc, collection, serverTimestamp, Timestamp } from "firebase/firestore";
import { equipamentosRef } from "../config/firebasePaths";
import { db } from "../config/firebaseConfig";

export async function listarEquipamentosPMOC(empresaId, contratoId) {
  const snap = await getDocs(equipamentosRef(empresaId, contratoId));

  return snap.docs.map(d => ({
    id: d.id,
    ...d.data()
  }));
}

export function calcularProximaManutencao(data, periodicidade) {
  const nova = new Date(data);

  if (periodicidade === "mensal")
    nova.setMonth(nova.getMonth() + 1);

  if (periodicidade === "trimestral")
    nova.setMonth(nova.getMonth() + 3);

  if (periodicidade === "semestral")
    nova.setMonth(nova.getMonth() + 6);

  return nova;
}

// Quem está logado — gravado em cada manutenção para aparecer no histórico.
function tecnicoLogado() {
  return {
    tecnico:   localStorage.getItem("uid") || "",
    tecnicoId: localStorage.getItem("usuarioId") || "",
  };
}

export async function registrarPMOC(
  empresaId,
  contratoId,
  equipamento,
  descricao,
  observacao
) {
  const refEquip = doc(equipamentosRef(empresaId, contratoId), equipamento.id);
  const agora = new Date();
  const proxima = calcularProximaManutencao(agora, equipamento.periodicidade || "mensal");
  const { tecnico, tecnicoId } = tecnicoLogado();

  await addDoc(collection(refEquip, "manutencoes"), {
    tipo: "PMOC",
    descricao,
    observacao,
    tecnico,
    tecnicoId,
    data: serverTimestamp(),
  });

  await updateDoc(refEquip, {
    ultimaManutencao: serverTimestamp(),
    ultimaManutencaoPor: tecnico,
    proximaManutencao: proxima,
  });
}

export async function registrarPMOCComData(
  empresaId,
  contratoId,
  equipamento,
  descricao,
  data,
  observacao = ""
) {
  const refEquip = doc(equipamentosRef(empresaId, contratoId), equipamento.id);
  const proxima = calcularProximaManutencao(data, equipamento.periodicidade || "mensal");
  const tsData = Timestamp.fromDate(data);
  const { tecnico, tecnicoId } = tecnicoLogado();

  await addDoc(collection(refEquip, "manutencoes"), {
    tipo: "PMOC",
    descricao,
    observacao,
    tecnico,
    tecnicoId,
    data: tsData,
  });

  await updateDoc(refEquip, {
    ultimaManutencao: tsData,
    ultimaManutencaoPor: tecnico,
    proximaManutencao: proxima,
  });
}

export async function registrarLotePMOC(empresaId, contratoId, equipamentos, descricao, data, onProgress) {
  for (let i = 0; i < equipamentos.length; i++) {
    await registrarPMOCComData(empresaId, contratoId, equipamentos[i], descricao, data);
    if (onProgress) onProgress(i + 1, equipamentos.length);
  }
}

// ─── Ciclos do PMOC ────────────────────────────────────────────────────
// Cada ciclo dura 12 meses a partir de `pmocCicloInicio` ("YYYY-MM").
// As manutenções nunca são apagadas: o PDF só considera as que caem no
// ciclo, e o histórico do app continua mostrando tudo.

const pad2 = n => String(n).padStart(2, "0");

// Início "base" gravado no contrato. Mesmo cálculo do backend
// (resolver_inicio_ciclo) para contratos antigos que só têm `mes_inicio`/`ano`.
function cicloBase(contrato) {
  if (!contrato) return null;
  if (/^\d{4}-\d{2}$/.test(contrato.pmocCicloInicio || "")) return contrato.pmocCicloInicio;
  const mes = parseInt(contrato.mes_inicio || 1, 10);
  const anoContrato = parseInt(contrato.ano || new Date().getFullYear(), 10);
  const ano = mes > 1 ? anoContrato - 1 : anoContrato;
  return `${ano}-${pad2(mes)}`;
}

function somarAnos(ciclo, n) {
  const [ano, mes] = ciclo.split("-");
  return `${Number(ano) + n}-${mes}`;
}

const cicloDoMes = d => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}`;

// Renovação automática: passados 12 meses do início, o ciclo avança sozinho
// mais 12 meses (contrato renovado), sem ninguém precisar clicar em nada.
// Mesma regra do backend (resolver_inicio_ciclo).
export function cicloAtualInicio(contrato, hoje = new Date()) {
  let ciclo = cicloBase(contrato);
  if (!ciclo) return null;
  const mesAtual = cicloDoMes(hoje);
  while (somarAnos(ciclo, 1) <= mesAtual) ciclo = somarAnos(ciclo, 1);
  return ciclo;
}

// Ciclos já encerrados: os gravados ao iniciar um ciclo manualmente + os
// que a renovação automática deixou para trás. Mais recente primeiro.
export function listarCiclosAnteriores(contrato, hoje = new Date()) {
  const atual = cicloAtualInicio(contrato, hoje);
  if (!atual) return [];
  const set = new Set(Array.isArray(contrato.pmocCiclosAnteriores) ? contrato.pmocCiclosAnteriores : []);
  for (let c = cicloBase(contrato); c < atual; c = somarAnos(c, 1)) set.add(c);
  set.delete(atual);
  return [...set].sort().reverse();
}

export function cicloParaDate(ciclo) {
  const [ano, mes] = ciclo.split("-").map(Number);
  return new Date(ano, mes - 1, 1);
}

export function formatarPeriodoCiclo(ciclo) {
  if (!ciclo) return "";
  const inicio = cicloParaDate(ciclo);
  const fim = new Date(inicio.getFullYear(), inicio.getMonth() + 11, 1);
  return `${pad2(inicio.getMonth() + 1)}/${inicio.getFullYear()} a ${pad2(fim.getMonth() + 1)}/${fim.getFullYear()}`;
}

export async function iniciarNovoCicloPMOC(empresaId, contrato, novoInicio) {
  if (!/^\d{4}-\d{2}$/.test(novoInicio)) throw new Error("Informe mês/ano de início.");
  const atual = cicloAtualInicio(contrato);
  const novosAnteriores = [...new Set([...listarCiclosAnteriores(contrato), atual])]
    .filter(c => c && c !== novoInicio)
    .sort();
  const [ano, mes] = novoInicio.split("-").map(Number);

  await updateDoc(doc(db, "empresas", empresaId, "contratos", contrato.id), {
    pmocCicloInicio: novoInicio,
    pmocCiclosAnteriores: novosAnteriores,
    // Mantém os campos legados coerentes (backend antigo / outras telas).
    // `ano` segue a convenção antiga: para mes_inicio > 1 é o ano de término.
    mes_inicio: mes,
    ano: mes > 1 ? ano + 1 : ano,
    pmocCicloAtualizadoEm: serverTimestamp(),
  });
}
