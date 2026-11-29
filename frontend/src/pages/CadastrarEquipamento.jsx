import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { toast } from "sonner";
import { CheckCircle2, CloudOff, Clock, List, Loader2, Wifi } from "lucide-react";
import Header from "../components/Header";
import { useOnline } from "../hooks/useOnline";
import FormEquipamento from "../components/equipamentos/FormEquipamento";
import { getContrato } from "../services/contracts/contractsService";
import {
  VALORES_VAZIOS,
  criarEquipamento,
  equipamentoParaForm,
  listarEquipamentos,
  montarDadosEquipamento,
} from "../services/equipamentoService";

// Campos que continuam preenchidos em "Salvar e cadastrar próximo" — no
// mapeamento, os equipamentos vizinhos costumam ser do mesmo bloco/tipo.
const CAMPOS_MANTIDOS = ["tipo", "bloco", "local", "fabricante", "gas_refrigerante", "tensao", "status"];

export default function CadastrarEquipamento() {
  const { contratoId, empresaId } = useParams();
  const navigate = useNavigate();
  const online = useOnline();

  const [contrato, setContrato] = useState(null);
  const [equipamentos, setEquipamentos] = useState([]);
  const [carregando, setCarregando] = useState(true);
  const [salvando, setSalvando] = useState(false);
  const [valoresIniciais, setValoresIniciais] = useState(VALORES_VAZIOS);
  const [formKey, setFormKey] = useState(0);
  const [cadastradosAgora, setCadastradosAgora] = useState([]);

  useEffect(() => {
    if (!contratoId || !empresaId) return;
    getContrato(empresaId, contratoId).then(setContrato).catch(() => {});
    listarEquipamentos(contratoId, empresaId)
      .then(snap => setEquipamentos(snap.docs.map(d => ({ id: d.id, ...equipamentoParaForm(d.data()) }))))
      .catch(e => { console.error(e); toast.error("Não foi possível carregar os equipamentos do contrato."); })
      .finally(() => setCarregando(false));
  }, [contratoId, empresaId]);

  async function salvar(valores, { continuar }) {
    if (!contratoId || !empresaId) {
      toast.error("Contrato não identificado.");
      return;
    }
    setSalvando(true);
    const dados = montarDadosEquipamento(valores);
    try {
      const { id, sincronizacao } = await criarEquipamento(contratoId, empresaId, dados, {
        onErroTardio: (e) => {
          console.error("Cadastro recusado ao sincronizar:", e);
          toast.error(`O equipamento ${dados.codigo} não foi aceito pelo servidor. Cadastre de novo.`);
          setCadastradosAgora(prev => prev.map(c => c.id === id ? { ...c, sincronizacao: "erro" } : c));
          setEquipamentos(prev => prev.filter(c => c.id !== id));
        },
        onSincronizadoTardio: () => {
          setCadastradosAgora(prev => prev.map(c => c.id === id ? { ...c, sincronizacao: "sincronizado" } : c));
        },
      });

      const novo = { id, ...equipamentoParaForm(dados) };
      setEquipamentos(prev => [...prev, novo]);
      setCadastradosAgora(prev => [{ ...novo, sincronizacao }, ...prev]);

      if (sincronizacao === "pendente") {
        toast.warning(`${dados.codigo} salvo no aparelho — será enviado quando voltar o sinal.`);
      } else {
        toast.success(`${dados.codigo} cadastrado!`);
      }

      if (continuar) {
        const mantidos = Object.fromEntries(CAMPOS_MANTIDOS.map(c => [c, valores[c] || ""]));
        setValoresIniciais({ ...VALORES_VAZIOS, ...mantidos });
        setFormKey(k => k + 1);
        window.scrollTo({ top: 0, behavior: "smooth" });
      } else {
        navigate(`/gestor/${empresaId}/${contratoId}/editarEquip`);
      }
    } catch (erro) {
      console.error("Erro ao salvar:", erro);
      toast.error("Erro ao salvar equipamento: " + (erro.message || erro));
    } finally {
      setSalvando(false);
    }
  }

  // Ajuda a sugerir o próximo código: o último cadastrado nesta sessão.
  const ultimoCodigo = cadastradosAgora[0]?.codigo || "";

  return (
    <div className="max-w-3xl mx-auto p-4 pb-16">
      <Header />

      <div className="flex flex-wrap items-start justify-between gap-3 mt-2 mb-5">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold">Cadastrar equipamento</h1>
          <p className="text-sm text-gray-500 mt-1">
            {contrato?.nome || contratoId}
            {!carregando && ` · ${equipamentos.length} equipamento${equipamentos.length === 1 ? "" : "s"} no contrato`}
          </p>
        </div>
        <Link to={`/gestor/${empresaId}/${contratoId}/editarEquip`}
          className="flex items-center gap-2 px-4 py-2 rounded-xl border border-gray-300 bg-white text-sm font-semibold text-gray-700 hover:bg-gray-50">
          <List size={16} /> Ver / editar equipamentos
        </Link>
      </div>

      <div className={`mb-4 flex items-center gap-2 text-xs font-semibold px-3 py-2 rounded-lg ${
        online ? "bg-green-50 text-green-700" : "bg-amber-50 text-amber-800 border border-amber-200"
      }`}>
        {online ? <Wifi size={14} /> : <CloudOff size={14} />}
        {online
          ? "Online — os cadastros vão direto para o sistema."
          : "Sem sinal — pode continuar cadastrando. Fica salvo no aparelho e é enviado quando a conexão voltar. Não limpe os dados do navegador."}
      </div>

      <div className="bg-white shadow-sm border border-gray-200 p-4 sm:p-6 rounded-2xl">
        {carregando ? (
          <div className="flex justify-center py-12">
            <Loader2 size={26} className="animate-spin text-[#7b8cd4]" />
          </div>
        ) : (
          <FormEquipamento
            key={formKey}
            modo="novo"
            valoresIniciais={valoresIniciais}
            equipamentos={equipamentos}
            ultimoCodigo={ultimoCodigo}
            salvando={salvando}
            onSalvar={salvar}
          />
        )}
      </div>

      {cadastradosAgora.length > 0 && (
        <div className="mt-6">
          <h2 className="text-sm font-bold text-gray-600 mb-2">
            Cadastrados agora ({cadastradosAgora.length})
          </h2>
          <ul className="bg-white border border-gray-200 rounded-2xl divide-y divide-gray-100">
            {cadastradosAgora.map(c => (
              <li key={c.id} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm">
                <div className="min-w-0">
                  <span className="font-bold text-gray-800">{c.codigo}</span>
                  <span className="text-gray-500"> · {c.nome || c.tipo}</span>
                  <p className="text-xs text-gray-400 truncate">Bloco {c.bloco}{c.local && ` · ${c.local}`}</p>
                </div>
                {c.sincronizacao === "sincronizado" && (
                  <span className="flex items-center gap-1 text-xs text-green-600 whitespace-nowrap"><CheckCircle2 size={14} /> Enviado</span>
                )}
                {c.sincronizacao === "pendente" && (
                  <span className="flex items-center gap-1 text-xs text-amber-600 whitespace-nowrap"><Clock size={14} /> No aparelho</span>
                )}
                {c.sincronizacao === "erro" && (
                  <span className="text-xs text-red-600 font-semibold whitespace-nowrap">Não salvo</span>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
