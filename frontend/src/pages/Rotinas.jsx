import { useState } from "react";
import Header from "../components/Header";
import ItemChecklist from "../components/rotinas/ItemChecklist";
import { useRotinas } from "../hooks/useRotinas";
import { useVeiculos } from "../hooks/useVeiculos";
import { registrarRotina } from "../services/rotinaService";
import { useParams } from "react-router-dom";
import { toast } from "sonner";
import { RotateCcw, CheckSquare, ClipboardCheck, Car, ClipboardList, Loader2 } from "lucide-react";

const COR_CATEGORIA = {
  EPIs:           "bg-red-100 text-red-700 border-red-200",
  Ferramentas:    "bg-orange-100 text-orange-700 border-orange-200",
  "Refrigeração": "bg-blue-100 text-blue-700 border-blue-200",
  Medição:        "bg-purple-100 text-purple-700 border-purple-200",
  Materiais:      "bg-yellow-100 text-yellow-700 border-yellow-200",
  Veículo:        "bg-slate-100 text-slate-700 border-slate-200",
};

export default function Rotinas() {
  const { empresaId } = useParams();
  const { veiculos, ativos, carregando: carregandoVeiculos } = useVeiculos(empresaId);
  const {
    checklist, categorias, marcados, veiculo, setVeiculo,
    total, totalMarcado, toggleItem, resetar,
  } = useRotinas(veiculos);

  const [registrando, setRegistrando] = useState(false);
  const [registro, setRegistro] = useState(null); // { nome, hora } após salvar

  const porcentagem = total > 0 ? Math.round((totalMarcado / total) * 100) : 0;
  const tudoOk = total > 0 && totalMarcado === total;

  async function handleRegistrar() {
    if (!veiculo) { toast.error("Selecione o veículo antes de registrar."); return; }
    if (totalMarcado === 0) { toast.error("Marque ao menos um item antes de registrar."); return; }

    setRegistrando(true);
    try {
      const nome = localStorage.getItem("uid") || "Técnico";
      const uid  = localStorage.getItem("usuarioId") || "";

      await registrarRotina(empresaId, {
        tecnicoId:    uid,
        tecnicoNome:  nome,
        veiculo,
        itensMarcados: marcados,
        totalItens:   total,
        totalMarcado,
      });

      const hora = new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
      setRegistro({ nome, hora });
      toast.success("Rotina registrada!");
    } catch (e) {
      console.error(e);
      toast.error("Erro ao registrar rotina.");
    } finally {
      setRegistrando(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <Header />

      <main className="p-4 md:p-6 max-w-xl mx-auto pb-10">

        {/* Título */}
        <div className="flex items-center justify-between mb-1">
          <div className="flex items-center gap-2">
            <ClipboardCheck size={22} className="text-[#7b8cd4]" />
            <h1 className="text-xl font-bold text-gray-800">Rotina Diária</h1>
          </div>
          <button
            onClick={resetar}
            className="flex items-center gap-1.5 text-xs text-gray-400 hover:text-gray-600 transition-colors"
          >
            <RotateCcw size={13} />
            Reiniciar
          </button>
        </div>
        <p className="text-sm text-gray-500 mb-4">
          Confirme todos os itens antes de sair para o campo.
        </p>

        {/* Seletor de veículo */}
        <div className="bg-white rounded-2xl p-4 mb-4 shadow-sm border border-gray-100">
          <p className="text-sm font-semibold text-gray-700 mb-3 flex items-center gap-2">
            <Car size={16} className="text-[#7b8cd4]" />
            Veículo de hoje
          </p>
          <div className="grid grid-cols-2 gap-2">
            {ativos.map(v => (
              <button
                key={v.id}
                onClick={() => setVeiculo(v.nome)}
                className={`py-2.5 px-2 rounded-xl text-sm font-semibold border transition-all active:scale-95 flex flex-col items-center justify-center ${
                  veiculo === v.nome
                    ? "bg-[#1a1a2e] text-white border-[#1a1a2e] shadow-sm"
                    : "bg-white text-gray-600 border-gray-200 hover:border-[#7b8cd4]"
                }`}
              >
                <span className="flex items-center gap-2"><span>{v.icone || "🚗"}</span>{v.nome}</span>
                {v.placa && <span className="text-[10px] font-normal opacity-70">{v.placa}</span>}
              </button>
            ))}
          </div>
          {carregandoVeiculos && ativos.length === 0 && (
            <p className="text-xs text-gray-400 text-center py-2">Carregando veículos...</p>
          )}
          {veiculo && !carregandoVeiculos && !ativos.some(v => v.nome === veiculo) && (
            <p className="text-xs text-amber-600 mt-2 text-center">
              “{veiculo}” não está mais ativo na frota — escolha outro veículo.
            </p>
          )}
          {!veiculo && (
            <p className="text-xs text-amber-500 mt-2 text-center">
              Selecione o veículo para ver o checklist completo
            </p>
          )}
        </div>

        {/* Barra de progresso */}
        <div className="bg-white rounded-2xl p-4 mb-5 shadow-sm border border-gray-100">
          <div className="flex justify-between text-sm mb-2">
            <span className="font-medium text-gray-700">
              {totalMarcado} <span className="text-gray-400 font-normal">de {total} itens</span>
            </span>
            <span className={`font-bold ${tudoOk ? "text-green-600" : "text-[#7b8cd4]"}`}>
              {porcentagem}%
            </span>
          </div>
          <div className="w-full h-3 bg-gray-100 rounded-full overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-500 ${
                tudoOk ? "bg-green-500" : "bg-[#7b8cd4]"
              }`}
              style={{ width: `${porcentagem}%` }}
            />
          </div>
          {tudoOk && (
            <div className="flex items-center gap-2 mt-3 text-green-600">
              <CheckSquare size={16} />
              <span className="text-sm font-semibold">Tudo verificado! Bom trabalho.</span>
            </div>
          )}
        </div>

        {/* Categorias e itens */}
        <div className="space-y-5">
          {categorias.map(categoria => {
            const itens = checklist.filter(i => i.categoria === categoria);
            const marcadosNaCategoria = itens.filter(i => marcados.includes(i.id)).length;
            const completa = marcadosNaCategoria === itens.length;

            return (
              <div key={categoria}>
                <div className="flex items-center justify-between mb-2">
                  <span className={`text-xs font-bold px-3 py-1 rounded-full border ${
                    COR_CATEGORIA[categoria] ?? "bg-gray-100 text-gray-600 border-gray-200"
                  }`}>
                    {categoria}
                  </span>
                  <span className={`text-xs font-medium ${completa ? "text-green-500" : "text-gray-400"}`}>
                    {marcadosNaCategoria}/{itens.length}
                  </span>
                </div>
                <div className="space-y-2">
                  {itens.map(item => (
                    <ItemChecklist
                      key={item.id}
                      item={item}
                      marcado={marcados.includes(item.id)}
                      onToggle={toggleItem}
                    />
                  ))}
                </div>
              </div>
            );
          })}
        </div>

        {/* Botão registrar */}
        {veiculo && (
          <div className="mt-8">
            {registro ? (
              <div className="bg-green-50 border border-green-200 rounded-2xl p-5 text-center space-y-1">
                <CheckSquare size={28} className="text-green-500 mx-auto" />
                <p className="font-bold text-green-800">Rotina registrada!</p>
                <p className="text-sm text-green-700">
                  por <span className="font-semibold">{registro.nome}</span> às <span className="font-semibold">{registro.hora}</span>
                </p>
                <p className="text-xs text-green-600">{totalMarcado} de {total} itens verificados · {veiculo}</p>
              </div>
            ) : (
              <button
                onClick={handleRegistrar}
                disabled={registrando || totalMarcado === 0}
                className={`w-full flex items-center justify-center gap-2 py-4 rounded-2xl font-bold text-base transition-all active:scale-95
                  ${tudoOk
                    ? "bg-green-600 hover:bg-green-700 text-white shadow-md"
                    : "bg-[#7b8cd4] hover:bg-[#6677be] text-white shadow-sm"
                  }
                  disabled:opacity-40 disabled:cursor-not-allowed`}
              >
                {registrando
                  ? <Loader2 size={18} className="animate-spin" />
                  : <ClipboardList size={18} />}
                {registrando ? "Registrando..." : tudoOk ? "Registrar Rotina Completa" : `Registrar Rotina (${totalMarcado}/${total})`}
              </button>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
