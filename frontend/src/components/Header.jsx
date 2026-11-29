import { useEffect, useState } from "react";
import { signOut } from "firebase/auth";
import { auth } from "../config/firebaseConfig";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, Snowflake, LogOut, FileText } from "lucide-react";
import { getContrato } from "../services/contracts/contractsService";

// Nome dos contratos já buscados nesta sessão (evita uma leitura por tela).
const nomesContrato = new Map();

// Faixa "Contrato: …" abaixo do cabeçalho em toda tela que tem :contratoId
// na rota — deixa claro em qual contrato se está mexendo.
function FaixaContrato({ empresaId, contratoId }) {
  const { pathname } = useLocation();
  const chave = `${empresaId}/${contratoId}`;
  const [nome, setNome] = useState(() => nomesContrato.get(chave) || "");

  useEffect(() => {
    if (nomesContrato.has(chave)) { setNome(nomesContrato.get(chave)); return; }
    let ativo = true;
    getContrato(empresaId, contratoId)
      .then(c => {
        const n = c?.nome || contratoId;
        nomesContrato.set(chave, n);
        if (ativo) setNome(n);
      })
      .catch(() => { if (ativo) setNome(contratoId); });
    return () => { ativo = false; };
  }, [chave, empresaId, contratoId]);

  const perfil = pathname.split("/")[1]; // gestor | tecnico | cliente
  const linkTrocar = perfil === "gestor" || perfil === "tecnico" ? `/${perfil}/${empresaId}/contratos` : null;

  return (
    <div className="bg-[#7b8cd4] text-white px-4 py-2 flex items-center justify-between gap-3 text-sm">
      <div className="flex items-center gap-2 min-w-0">
        <FileText size={15} className="flex-shrink-0 opacity-80" />
        <span className="opacity-80 flex-shrink-0">Contrato:</span>
        <span className="font-bold truncate">{nome || "…"}</span>
      </div>
      {linkTrocar && (
        <Link to={linkTrocar} className="flex-shrink-0 text-xs font-semibold underline underline-offset-2 opacity-90 hover:opacity-100">
          Trocar
        </Link>
      )}
    </div>
  );
}

export default function Header() {
  const navigate = useNavigate();
  const { empresaId, contratoId } = useParams();

  const handleLogout = async () => {
    try {
      await signOut(auth);
      navigate("/");
    } catch (error) {
      console.error("Erro ao sair:", error);
    }
  };

  return (
    <>
    <header className="bg-[#1a1a2e] text-white px-4 py-3 shadow-lg flex justify-between items-center">
      {/* Voltar */}
      <button
        onClick={() => window.history.back()}
        className="p-2 rounded-xl hover:bg-white/10 transition-colors"
        title="Voltar"
      >
        <ArrowLeft size={22} />
      </button>

      {/* Logo + nome da empresa
          Para usar a logo real: substitua o <div> abaixo por:
          <img src="/logo.png" alt="AVM" className="h-9 w-9 rounded-xl object-cover" /> */}
      <div className="flex items-center gap-2.5">
        <div className="w-9 h-9 rounded-xl bg-[#7b8cd4] flex items-center justify-center shadow-md">
          <Snowflake size={18} className="text-white" />
        </div>
        <div className="text-left leading-tight">
          <p className="text-sm font-extrabold tracking-wider text-white">A.V.M Ar</p>
          <p className="text-[10px] text-gray-400 tracking-widest uppercase">Campinas</p>
        </div>
      </div>

      {/* Sair */}
      <button
        onClick={handleLogout}
        className="p-2 rounded-xl hover:bg-white/10 transition-colors text-red-400 hover:text-red-300"
        title="Sair"
      >
        <LogOut size={20} />
      </button>
    </header>
    {empresaId && contratoId && <FaixaContrato empresaId={empresaId} contratoId={contratoId} />}
    </>
  );
}
