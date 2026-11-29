import { deleteDoc, deleteField, doc, getDocs, updateDoc, getDoc, collection, setDoc } from "firebase/firestore";
import { db } from "../config/firebaseConfig";

// --- REFERÊNCIAS ---
// Função auxiliar para obter a referência da subcoleção de equipamentos
const getEquipamentosRef = (contratoId, empresaId) => {
    return collection(db, "empresas", empresaId, "contratos", contratoId, "equipamentos");
};

// --- CAMPOS ---
// Nomes canônicos gravados a partir de agora. Contratos antigos usam outros
// nomes para o mesmo dado (Piracicaba: `btus`/`gas`; Policlínica:
// `Gas_Refrigerante`) — a leitura aceita todos e a edição migra para o canônico.
export const CAMPOS_EQUIPAMENTO = [
    "tipo", "nome", "codigo", "bloco", "local", "fabricante", "modelo",
    "capacidadeDeRefrigeracao", "gas_refrigerante", "tensao", "status",
    "numeroSerie", "patrimonio", "fabricacao", "frequencia", "faseamento",
    "protecao", "observacoes",
];

export const VALORES_VAZIOS = {
    tipo: "", nome: "", codigo: "", bloco: "", local: "", fabricante: "", modelo: "",
    capacidadeDeRefrigeracao: "", gas_refrigerante: "", tensao: "", status: "Ativo",
    numeroSerie: "", patrimonio: "", fabricacao: "", frequencia: "", faseamento: "",
    protecao: "", observacoes: "",
};

const CAMPOS_LEGADOS = {
    capacidadeDeRefrigeracao: ["btus"],
    gas_refrigerante: ["Gas_Refrigerante", "gas"],
};

// Os tipos batem com as chaves de checklist do PDF do PMOC (backend/main.py,
// _CHECKLIST_ORDEM): é o tipo que decide quais atividades entram na ficha.
export const TIPOS_EQUIPAMENTO = [
    "Split", "Cassete/K7", "Piso Teto", "Splitão", "Fancoil", "Fancolete",
    "Chiller", "Condensadora", "Câmara Fria", "Exaustor", "Ventilador",
    "Módulo Ventilador", "Lavadora da Coifa", "Outro",
];

const normalizar = s => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase();

// Mesma ordem de prioridade do backend (mais específico primeiro).
const ORDEM_INFERENCIA = [
    ["MODULO VENTILADOR", "Módulo Ventilador"], ["CASSETE", "Cassete/K7"], ["K7", "Cassete/K7"],
    ["PISO TETO", "Piso Teto"], ["SPLITAO", "Splitão"], ["FANCOLETE", "Fancolete"],
    ["FANCOIL", "Fancoil"], ["CONDENSADORA", "Condensadora"], ["CAMARA FRIA", "Câmara Fria"],
    ["LAVADORA", "Lavadora da Coifa"], ["EXAUSTOR", "Exaustor"], ["VENTILADOR", "Ventilador"],
    ["CHILLER", "Chiller"], ["SPLIT", "Split"],
];

// Para equipamentos antigos sem `tipo`: deduz pelo nome ("K7", "Split"...).
export function inferirTipo(eq) {
    const texto = normalizar(`${eq.tipo || ""} ${eq.nome || ""}`);
    if (!texto.trim()) return "";
    const exato = TIPOS_EQUIPAMENTO.find(t => normalizar(t) === normalizar(eq.tipo));
    if (exato) return exato;
    const achado = ORDEM_INFERENCIA.find(([chave]) => texto.includes(chave));
    return achado ? achado[1] : "";
}

// Documento do Firestore → valores do formulário (sempre strings, sem espaços sobrando).
export function equipamentoParaForm(raw = {}) {
    const valores = {};
    CAMPOS_EQUIPAMENTO.forEach(campo => {
        let v = raw[campo];
        if ((v === undefined || v === null || v === "") && CAMPOS_LEGADOS[campo]) {
            const legado = CAMPOS_LEGADOS[campo].find(k => raw[k] !== undefined && raw[k] !== null && raw[k] !== "");
            if (legado) v = raw[legado];
        }
        valores[campo] = v === undefined || v === null ? "" : String(v).trim();
    });
    if (!valores.tipo) valores.tipo = inferirTipo(raw);
    if (valores.status === "SEM STATUS CADASTRADO") valores.status = "";
    return valores;
}

// Valores do formulário → dados a gravar. Campos vazios que o documento não
// tinha não são criados; campos legados são removidos ao migrar.
export function montarDadosEquipamento(valores, original = null) {
    const dados = {};
    CAMPOS_EQUIPAMENTO.forEach(campo => {
        let v = String(valores[campo] ?? "").replace(/\s+/g, " ").trim();
        if (campo === "codigo") v = v.toUpperCase();
        if (v !== "" || (original && campo in original)) dados[campo] = v;
    });
    if (!dados.nome) dados.nome = dados.tipo || "";
    if (original) {
        Object.values(CAMPOS_LEGADOS).flat().forEach(k => {
            if (k in original) dados[k] = deleteField();
        });
    }
    return dados;
}

// Espera a confirmação do servidor por alguns segundos; sem sinal, a escrita
// já está salva no cache do aparelho e é enviada depois sozinha.
// Erro antes do limite → rejeita (quem chamou mostra o erro na hora).
// Depois do limite → onErroTardio / onSincronizadoTardio quando o servidor responder.
function aguardarSincronizacao(escrita, { onErroTardio, onSincronizadoTardio } = {}) {
    let respondeu = false;
    const limite = new Promise(r => setTimeout(r, navigator.onLine ? 5000 : 0, "pendente"));
    const confirmada = escrita.then(() => "sincronizado");
    escrita.then(
        () => { if (respondeu && onSincronizadoTardio) onSincronizadoTardio(); },
        e => { if (respondeu && onErroTardio) onErroTardio(e); },
    );
    return Promise.race([confirmada, limite]).finally(() => { respondeu = true; });
}

// --- FUNÇÕES ---

// Retorna { id, sincronizacao: "sincronizado" | "pendente" }.
export async function criarEquipamento(contratoId, empresaId, dados, callbacks = {}) {
    const ref = doc(getEquipamentosRef(contratoId, empresaId));
    const escrita = setDoc(ref, { ...dados, criadoEm: new Date() });
    const sincronizacao = await aguardarSincronizacao(escrita, callbacks);
    return { id: ref.id, sincronizacao };
}

// Offline, o getDocs responde com o que estiver no cache do aparelho.
export async function listarEquipamentos(contratoId, empresaId) {
    return await getDocs(getEquipamentosRef(contratoId, empresaId));
}

export async function atualizarEquipamento(contratoId, empresaId, equipamentoId, dados, callbacks = {}) {
    const ref = doc(getEquipamentosRef(contratoId, empresaId), equipamentoId);
    const escrita = updateDoc(ref, { ...dados, atualizadoEm: new Date() });
    return aguardarSincronizacao(escrita, callbacks);
}

export async function deletarEquipamento(contratoId, empresaId, equipamentoId) {
    const ref = doc(getEquipamentosRef(contratoId, empresaId), equipamentoId);
    return await deleteDoc(ref);
}

export async function buscarEquipamento(contratoId, empresaId, equipamentoId) {
    const ref = doc(getEquipamentosRef(contratoId, empresaId), equipamentoId);
    const snapshot = await getDoc(ref);

    if (!snapshot.exists()) return null;

    return {
        id: snapshot.id,
        ...snapshot.data()
    };
}
