import { addDoc, collection, deleteDoc, doc, getDocs, updateDoc, writeBatch } from "firebase/firestore";
import { db } from "../config/firebaseConfig";
import { FERRAMENTAS_POR_VEICULO } from "../hooks/useRotinas";

// empresas/{empresaId}/veiculos/{id}
// { nome, placa, modelo, icone, ativo, ordem, ferramentas: [{ id, categoria, item }] }
//
// Agendamentos e rotinas guardam o veículo pelo NOME (texto) — é o que já
// existe nos registros antigos. Por isso renomear um veículo não altera o
// histórico, e excluir não apaga nada do que já foi registrado.

export const ICONES_VEICULO = ["🚐", "🚚", "🛻", "🚗", "🚙", "🏍️"];

export const CATEGORIAS_CHECKLIST = [
  "Ferramentas", "Refrigeração", "Elétrico", "Medição", "Limpeza", "Materiais", "Veículo",
];

// Frota que estava fixa no código até a tela de Frota existir.
export const VEICULOS_PADRAO = [
  { nome: "Kombi",   icone: "🚐" },
  { nome: "Fiorino", icone: "🚚" },
  { nome: "Strada",  icone: "🛻" },
  { nome: "Celta",   icone: "🚗" },
].map((v, i) => ({
  id: `padrao-${v.nome}`,
  ...v,
  placa: "",
  modelo: "",
  ativo: true,
  ordem: i,
  ferramentas: FERRAMENTAS_POR_VEICULO[v.nome] || [],
  padrao: true,
}));

const veiculosRef = (empresaId) => collection(db, "empresas", empresaId, "veiculos");

export function novoIdItem() {
  return `i_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export async function listarVeiculos(empresaId) {
  const snap = await getDocs(veiculosRef(empresaId));
  return snap.docs
    .map(d => ({ id: d.id, ...d.data() }))
    .sort((a, b) => (a.ordem ?? 999) - (b.ordem ?? 999) || String(a.nome).localeCompare(String(b.nome), "pt-BR"));
}

function limpar(dados) {
  return {
    nome:   String(dados.nome || "").trim(),
    placa:  String(dados.placa || "").trim().toUpperCase(),
    modelo: String(dados.modelo || "").trim(),
    icone:  dados.icone || "🚗",
    ativo:  dados.ativo !== false,
    ordem:  Number.isFinite(dados.ordem) ? dados.ordem : 999,
    ferramentas: (dados.ferramentas || [])
      .map(f => ({ id: f.id || novoIdItem(), categoria: f.categoria || "Ferramentas", item: String(f.item || "").trim() }))
      .filter(f => f.item),
  };
}

export async function criarVeiculo(empresaId, dados) {
  const ref = await addDoc(veiculosRef(empresaId), { ...limpar(dados), criadoEm: new Date() });
  return ref.id;
}

export async function atualizarVeiculo(empresaId, id, dados) {
  await updateDoc(doc(veiculosRef(empresaId), id), { ...limpar(dados), atualizadoEm: new Date() });
}

export async function excluirVeiculo(empresaId, id) {
  await deleteDoc(doc(veiculosRef(empresaId), id));
}

// Grava a frota antiga (com os mesmos ids de itens, para o histórico de
// checklists continuar mostrando o nome de cada item).
export async function importarVeiculosPadrao(empresaId) {
  const batch = writeBatch(db);
  VEICULOS_PADRAO.forEach(v => {
    batch.set(doc(veiculosRef(empresaId)), { ...limpar(v), criadoEm: new Date() });
  });
  await batch.commit();
}
