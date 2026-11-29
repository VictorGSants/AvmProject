import { useState } from "react";
import { useParams } from "react-router-dom";
import { toast } from "sonner";
import { AlertTriangle, Copy, Download, Loader2, Plus, Trash2, X } from "lucide-react";
import Header from "../components/Header";
import { useVeiculos } from "../hooks/useVeiculos";
import { EPIS } from "../hooks/useRotinas";
import {
  atualizarVeiculo,
  CATEGORIAS_CHECKLIST,
  criarVeiculo,
  excluirVeiculo,
  ICONES_VEICULO,
  importarVeiculosPadrao,
  novoIdItem,
} from "../services/veiculoService";

const VAZIO = { nome: "", placa: "", modelo: "", icone: "🚗", ativo: true, ferramentas: [] };

const inputCls = "w-full px-3 py-2.5 border border-gray-300 rounded-lg text-base sm:text-sm outline-none focus:ring-2 focus:ring-[#7b8cd4]";

function EditorVeiculo({ inicial, outros, salvando, onSalvar, onCancelar, onExcluir }) {
  const [v, setV] = useState({ ...VAZIO, ...inicial, ferramentas: [...(inicial.ferramentas || [])] });
  const [novoItem, setNovoItem] = useState({ categoria: "Ferramentas", item: "" });
  const [erro, setErro] = useState("");
  const [confirmarExclusao, setConfirmarExclusao] = useState(false);

  const set = (campo, valor) => setV(prev => ({ ...prev, [campo]: valor }));
  const categorias = [...new Set([...CATEGORIAS_CHECKLIST, ...v.ferramentas.map(f => f.categoria)])];

  function adicionarItem() {
    const texto = novoItem.item.trim();
    if (!texto) return;
    set("ferramentas", [...v.ferramentas, { id: novoIdItem(), categoria: novoItem.categoria, item: texto }]);
    setNovoItem(prev => ({ ...prev, item: "" }));
  }

  function removerItem(id) {
    set("ferramentas", v.ferramentas.filter(f => f.id !== id));
  }

  function editarItem(id, texto) {
    set("ferramentas", v.ferramentas.map(f => f.id === id ? { ...f, item: texto } : f));
  }

  function copiarDe(outroId) {
    const outro = outros.find(o => o.id === outroId);
    if (!outro) return;
    if (v.ferramentas.length && !confirm(`Substituir o checklist atual pelo do ${outro.nome}?`)) return;
    // Ids novos: itens de veículos diferentes não podem se confundir no histórico.
    set("ferramentas", (outro.ferramentas || []).map(f => ({ ...f, id: novoIdItem() })));
    toast.success(`Checklist do ${outro.nome} copiado. Ajuste o que for diferente.`);
  }

  function salvar() {
    if (!v.nome.trim()) { setErro("Informe o nome do veículo."); return; }
    const nomeRepetido = outros.some(o => o.nome.trim().toLowerCase() === v.nome.trim().toLowerCase());
    if (nomeRepetido) { setErro("Já existe um veículo com esse nome."); return; }
    setErro("");
    onSalvar(v);
  }

  if (confirmarExclusao) {
    return (
      <div className="space-y-4">
        <div className="flex gap-3 bg-red-50 border border-red-200 rounded-xl p-4 text-sm text-red-800">
          <AlertTriangle size={22} className="text-red-500 flex-shrink-0" />
          <div className="space-y-1">
            <p className="font-bold">Excluir {inicial.nome}?</p>
            <p>Ele some da agenda e da rotina diária. Agendamentos e checklists já registrados continuam com o nome dele.</p>
            <p>Se o carro só está parado ou foi vendido, prefira <strong>desativar</strong>.</p>
          </div>
        </div>
        <div className="flex flex-col sm:flex-row gap-2">
          <button onClick={() => setConfirmarExclusao(false)} disabled={salvando}
            className="sm:flex-1 py-3 rounded-xl border border-gray-300 text-gray-700 font-semibold">Voltar</button>
          <button onClick={onExcluir} disabled={salvando}
            className="sm:flex-1 py-3 rounded-xl bg-red-600 text-white font-bold disabled:opacity-50">
            {salvando ? "Excluindo..." : "Sim, excluir"}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label className="block text-sm font-semibold text-gray-700 mb-1">Nome <span className="text-red-500">*</span></label>
          <input value={v.nome} onChange={e => { set("nome", e.target.value); setErro(""); }}
            placeholder="Ex.: Saveiro" className={inputCls} />
          {inicial.id && inicial.nome && v.nome.trim() !== inicial.nome && (
            <p className="text-xs text-amber-600 mt-1">Registros antigos continuam com o nome “{inicial.nome}”.</p>
          )}
        </div>
        <div>
          <label className="block text-sm font-semibold text-gray-700 mb-1">Placa</label>
          <input value={v.placa} onChange={e => set("placa", e.target.value.toUpperCase())}
            placeholder="ABC1D23" autoCapitalize="characters" className={inputCls} />
        </div>
        <div>
          <label className="block text-sm font-semibold text-gray-700 mb-1">Modelo / ano</label>
          <input value={v.modelo} onChange={e => set("modelo", e.target.value)}
            placeholder="Ex.: VW Saveiro 2024" className={inputCls} />
        </div>
        <div>
          <label className="block text-sm font-semibold text-gray-700 mb-1">Ícone</label>
          <div className="flex gap-2 flex-wrap">
            {ICONES_VEICULO.map(i => (
              <button key={i} type="button" onClick={() => set("icone", i)}
                className={`w-11 h-11 text-xl rounded-xl border ${v.icone === i ? "border-[#7b8cd4] bg-[#f0f2ff] ring-2 ring-[#7b8cd4]" : "border-gray-200"}`}>
                {i}
              </button>
            ))}
          </div>
        </div>
      </div>

      <label className="flex items-center gap-3 text-sm">
        <input type="checkbox" checked={v.ativo} onChange={e => set("ativo", e.target.checked)} className="w-5 h-5 accent-[#7b8cd4]" />
        <span><strong>Ativo</strong> — aparece na agenda e na rotina diária</span>
      </label>

      {/* Checklist */}
      <div className="border-t border-gray-100 pt-4">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
          <h3 className="font-bold text-gray-800">Checklist de ferramentas ({v.ferramentas.length})</h3>
          {outros.length > 0 && (
            <label className="flex items-center gap-1.5 text-xs text-[#5a69b5] font-semibold">
              <Copy size={13} />
              <select value="" onChange={e => copiarDe(e.target.value)} className="bg-transparent outline-none cursor-pointer">
                <option value="">Copiar de outro veículo...</option>
                {outros.map(o => <option key={o.id} value={o.id}>{o.nome} ({(o.ferramentas || []).length} itens)</option>)}
              </select>
            </label>
          )}
        </div>
        <p className="text-xs text-gray-400 mb-3">Os {EPIS.length} EPIs (luvas, óculos, calçado, uniforme) entram em todo veículo automaticamente.</p>

        {categorias.map(cat => {
          const itens = v.ferramentas.filter(f => f.categoria === cat);
          if (!itens.length) return null;
          return (
            <div key={cat} className="mb-3">
              <p className="text-[11px] font-bold text-gray-400 uppercase tracking-wide mb-1">{cat}</p>
              <ul className="space-y-1">
                {itens.map(f => (
                  <li key={f.id} className="flex items-center gap-2">
                    <input value={f.item} onChange={e => editarItem(f.id, e.target.value)}
                      className="flex-1 px-2 py-1.5 border border-gray-200 rounded-lg text-base sm:text-sm outline-none focus:ring-2 focus:ring-[#7b8cd4]" />
                    <button type="button" onClick={() => removerItem(f.id)} className="p-2 text-gray-300 hover:text-red-500" aria-label="Remover item">
                      <X size={16} />
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          );
        })}

        <div className="flex flex-col sm:flex-row gap-2 mt-3 bg-slate-50 p-3 rounded-xl">
          <select value={novoItem.categoria} onChange={e => setNovoItem(p => ({ ...p, categoria: e.target.value }))}
            className="px-3 py-2.5 border border-gray-300 rounded-lg text-base sm:text-sm bg-white">
            {CATEGORIAS_CHECKLIST.map(c => <option key={c}>{c}</option>)}
          </select>
          <input value={novoItem.item} onChange={e => setNovoItem(p => ({ ...p, item: e.target.value }))}
            onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); adicionarItem(); } }}
            placeholder="Novo item, ex.: Bomba de vácuo" className={`${inputCls} bg-white`} />
          <button type="button" onClick={adicionarItem}
            className="flex items-center justify-center gap-1 px-4 py-2.5 rounded-lg bg-[#7b8cd4] text-white font-semibold text-sm">
            <Plus size={16} /> Adicionar
          </button>
        </div>
      </div>

      {erro && <p className="text-sm text-red-600">{erro}</p>}

      <div className="flex flex-col sm:flex-row gap-2 pt-2">
        <button onClick={onCancelar} disabled={salvando}
          className="sm:flex-1 py-3 rounded-xl border border-gray-300 text-gray-700 font-semibold disabled:opacity-50">Cancelar</button>
        <button onClick={salvar} disabled={salvando}
          className="sm:flex-[2] py-3 rounded-xl bg-[#7b8cd4] text-white font-bold hover:bg-[#6677be] disabled:opacity-50">
          {salvando ? "Salvando..." : inicial.id ? "Salvar alterações" : "Cadastrar veículo"}
        </button>
      </div>
      {inicial.id && onExcluir && (
        <button onClick={() => setConfirmarExclusao(true)} disabled={salvando}
          className="w-full flex items-center justify-center gap-2 py-3 rounded-xl text-red-600 font-semibold hover:bg-red-50">
          <Trash2 size={16} /> Excluir veículo
        </button>
      )}
    </div>
  );
}

export default function Frota() {
  const { empresaId } = useParams();
  const { veiculos, carregando, usandoPadrao, recarregar } = useVeiculos(empresaId);
  const [editando, setEditando] = useState(null); // null | {} (novo) | veículo
  const [salvando, setSalvando] = useState(false);

  async function importar() {
    setSalvando(true);
    try {
      await importarVeiculosPadrao(empresaId);
      await recarregar();
      toast.success("Frota importada! Agora você pode editar e adicionar veículos.");
    } catch (e) {
      console.error(e);
      toast.error("Erro ao importar: " + (e.message || e));
    } finally {
      setSalvando(false);
    }
  }

  async function salvar(dados) {
    setSalvando(true);
    try {
      if (editando.id) {
        await atualizarVeiculo(empresaId, editando.id, { ...dados, ordem: editando.ordem });
        toast.success(`${dados.nome} atualizado!`);
      } else {
        await criarVeiculo(empresaId, { ...dados, ordem: veiculos.length });
        toast.success(`${dados.nome} cadastrado!`);
      }
      await recarregar();
      setEditando(null);
    } catch (e) {
      console.error(e);
      toast.error("Erro ao salvar: " + (e.message || e));
    } finally {
      setSalvando(false);
    }
  }

  async function excluir() {
    setSalvando(true);
    try {
      await excluirVeiculo(empresaId, editando.id);
      toast.success(`${editando.nome} excluído.`);
      await recarregar();
      setEditando(null);
    } catch (e) {
      console.error(e);
      toast.error("Erro ao excluir: " + (e.message || e));
    } finally {
      setSalvando(false);
    }
  }

  const outros = veiculos.filter(v => !editando || v.id !== editando.id);

  return (
    <div className="min-h-screen bg-slate-50">
      <Header />
      <main className="max-w-3xl mx-auto p-4 pb-16">
        <div className="flex flex-wrap items-center justify-between gap-3 mt-2 mb-5">
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold">Frota</h1>
            <p className="text-sm text-gray-500 mt-1">Veículos usados na agenda e no checklist diário dos técnicos.</p>
          </div>
          {!usandoPadrao && !carregando && (
            <button onClick={() => setEditando({})}
              className="flex items-center gap-2 px-4 py-2 rounded-xl bg-[#7b8cd4] text-white text-sm font-bold hover:bg-[#6677be]">
              <Plus size={16} /> Novo veículo
            </button>
          )}
        </div>

        {carregando && <div className="flex justify-center py-16"><Loader2 size={28} className="animate-spin text-[#7b8cd4]" /></div>}

        {usandoPadrao && (
          <div className="mb-5 bg-blue-50 border border-blue-200 rounded-2xl p-4 text-sm text-blue-900 space-y-3">
            <p>
              A frota ainda está <strong>fixa no código</strong> (Kombi, Fiorino, Strada e Celta). Importe para o
              sistema para poder cadastrar o carro novo e editar os checklists. Os itens e o histórico continuam iguais.
            </p>
            <button onClick={importar} disabled={salvando}
              className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#1a5ea8] text-white font-bold disabled:opacity-50">
              {salvando ? <Loader2 size={16} className="animate-spin" /> : <Download size={16} />}
              Importar frota atual
            </button>
          </div>
        )}

        {!carregando && (
          <ul className="space-y-3">
            {veiculos.map(v => (
              <li key={v.id}>
                <button onClick={() => !usandoPadrao && setEditando(v)} disabled={usandoPadrao}
                  className={`w-full text-left bg-white border border-gray-200 rounded-2xl p-4 flex items-center gap-4 ${
                    usandoPadrao ? "opacity-70 cursor-default" : "hover:shadow-md transition-shadow"
                  }`}>
                  <span className="text-3xl">{v.icone || "🚗"}</span>
                  <div className="flex-1 min-w-0">
                    <p className="font-bold text-gray-800">
                      {v.nome}
                      {v.placa && <span className="ml-2 text-xs font-semibold text-gray-500 bg-gray-100 px-2 py-0.5 rounded">{v.placa}</span>}
                    </p>
                    <p className="text-xs text-gray-400 truncate">
                      {[v.modelo, `${(v.ferramentas || []).length} itens no checklist`].filter(Boolean).join(" · ")}
                    </p>
                  </div>
                  {v.ativo === false && (
                    <span className="text-[11px] font-semibold text-gray-500 bg-gray-100 border border-gray-200 px-2 py-0.5 rounded-full">Inativo</span>
                  )}
                </button>
              </li>
            ))}
          </ul>
        )}
      </main>

      {editando && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-stretch sm:items-center justify-center sm:p-4"
          onClick={() => !salvando && setEditando(null)}>
          <div className="bg-white w-full sm:max-w-2xl sm:rounded-2xl shadow-xl flex flex-col max-h-full sm:max-h-[92vh]"
            onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between px-4 sm:px-6 py-4 border-b border-gray-100">
              <h2 className="text-lg font-bold">{editando.id ? `Editar ${editando.nome}` : "Novo veículo"}</h2>
              <button onClick={() => !salvando && setEditando(null)} className="p-2 text-gray-400 hover:text-gray-700" aria-label="Fechar"><X size={20} /></button>
            </div>
            <div className="overflow-y-auto px-4 sm:px-6 py-4">
              <EditorVeiculo
                key={editando.id || "novo"}
                inicial={editando}
                outros={outros}
                salvando={salvando}
                onSalvar={salvar}
                onCancelar={() => setEditando(null)}
                onExcluir={editando.id ? excluir : null}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
