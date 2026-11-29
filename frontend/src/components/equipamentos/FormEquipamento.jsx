import { useMemo, useState } from "react";
import { ChevronDown, ChevronUp, Wand2 } from "lucide-react";
import { TIPOS_EQUIPAMENTO, VALORES_VAZIOS } from "../../services/equipamentoService";

const STATUS_PADRAO = ["Ativo", "Necessita reparo", "Inoperante", "Desativado"];
const FABRICANTES_COMUNS = [
  "Carrier", "Springer", "Midea", "LG", "Samsung", "Daikin", "Elgin", "Fujitsu",
  "Gree", "Komeco", "Trane", "York", "Hitachi", "Consul", "Electrolux", "Philco", "Agratto", "TCL",
];
const CAPACIDADES_COMUNS = ["7000", "9000", "12000", "18000", "22000", "24000", "30000", "36000", "48000", "57000", "60000"];
const GASES_COMUNS = ["R-410A", "R-32", "R-22", "R-134a", "R-407C", "R-404A"];
const TENSOES_COMUNS = ["127V", "220V", "380V"];
const CAMPOS_DETALHE = ["numeroSerie", "patrimonio", "fabricacao", "frequencia", "faseamento", "protecao", "observacoes"];

const unicos = lista =>
  [...new Set(lista.map(v => String(v || "").trim()).filter(Boolean))]
    .sort((a, b) => a.localeCompare(b, "pt-BR", { numeric: true }));

// "UE-BD-05" → "UE-BD-06" (mantém os zeros à esquerda).
function proximoCodigo(codigo) {
  const m = String(codigo || "").match(/^(.*?)(\d+)(\D*)$/);
  if (!m) return "";
  const n = String(Number(m[2]) + 1).padStart(m[2].length, "0");
  return `${m[1]}${n}${m[3]}`;
}

// Maior código já usado com o mesmo prefixo + 1 (evita sugerir um repetido).
function sugerirCodigo(base, codigosExistentes) {
  let sugestao = proximoCodigo(base);
  let tentativas = 0;
  while (sugestao && codigosExistentes.has(sugestao) && tentativas < 500) {
    sugestao = proximoCodigo(sugestao);
    tentativas++;
  }
  return sugestao;
}

function Campo({ label, obrigatorio, erro, dica, children }) {
  return (
    <div>
      <label className="block text-sm font-semibold text-gray-700 mb-1">
        {label} {obrigatorio && <span className="text-red-500">*</span>}
      </label>
      {children}
      {erro && <p className="text-red-600 text-xs mt-1">{erro}</p>}
      {!erro && dica && <p className="text-gray-400 text-xs mt-1">{dica}</p>}
    </div>
  );
}

const inputCls = (erro) =>
  `w-full px-3 py-2.5 border rounded-lg text-base sm:text-sm outline-none focus:ring-2 focus:ring-[#7b8cd4] ${
    erro ? "border-red-400 bg-red-50" : "border-gray-300"
  }`;

/**
 * Formulário de equipamento usado no cadastro e na edição.
 *
 * - `equipamentos`: lista (já em formato de form) do contrato — alimenta as
 *   sugestões e a checagem de código duplicado.
 * - `idAtual`: id do equipamento em edição (não conta como duplicado de si mesmo).
 * - `onSalvar(valores, { continuar })`: `continuar` = "Salvar e cadastrar próximo".
 */
export default function FormEquipamento({
  valoresIniciais = VALORES_VAZIOS,
  equipamentos = [],
  idAtual = null,
  ultimoCodigo = "",
  modo = "novo",
  salvando = false,
  onSalvar,
  onCancelar,
  extraAcoes = null,
}) {
  const [v, setV] = useState({ ...VALORES_VAZIOS, ...valoresIniciais });
  const [erros, setErros] = useState({});
  const [detalhesAbertos, setDetalhesAbertos] = useState(
    () => CAMPOS_DETALHE.some(c => valoresIniciais[c])
  );

  const sugestoes = useMemo(() => ({
    blocos:      unicos(equipamentos.map(e => e.bloco)),
    locais:      unicos(equipamentos.filter(e => !v.bloco || e.bloco === v.bloco).map(e => e.local)),
    fabricantes: unicos([...FABRICANTES_COMUNS, ...equipamentos.map(e => e.fabricante)]),
    modelos:     unicos(equipamentos.filter(e => !v.fabricante || e.fabricante === v.fabricante).map(e => e.modelo)),
    nomes:       unicos(equipamentos.map(e => e.nome)),
    capacidades: unicos([...CAPACIDADES_COMUNS, ...equipamentos.map(e => e.capacidadeDeRefrigeracao)]),
    gases:       unicos([...GASES_COMUNS, ...equipamentos.map(e => e.gas_refrigerante)]),
    tensoes:     unicos([...TENSOES_COMUNS, ...equipamentos.map(e => e.tensao)]),
  }), [equipamentos, v.bloco, v.fabricante]);

  const codigosExistentes = useMemo(
    () => new Set(equipamentos.filter(e => e.id !== idAtual).map(e => String(e.codigo || "").trim().toUpperCase())),
    [equipamentos, idAtual]
  );

  const codigoNormalizado = v.codigo.trim().toUpperCase();
  const codigoDuplicado = codigoNormalizado && codigosExistentes.has(codigoNormalizado);
  const codigoSugerido = modo === "novo" && ultimoCodigo ? sugerirCodigo(ultimoCodigo, codigosExistentes) : "";

  const opcoesStatus = v.status && !STATUS_PADRAO.includes(v.status) ? [...STATUS_PADRAO, v.status] : STATUS_PADRAO;

  function set(campo, valor) {
    setV(prev => ({ ...prev, [campo]: valor }));
    if (erros[campo]) setErros(prev => ({ ...prev, [campo]: null }));
  }

  function validar() {
    const e = {};
    if (modo === "novo" && !v.tipo) e.tipo = "Escolha o tipo — ele define o checklist do PMOC.";
    if (!codigoNormalizado) e.codigo = "Informe o código / TAG.";
    else if (codigoDuplicado) e.codigo = `Já existe um equipamento com o código ${codigoNormalizado} neste contrato.`;
    if (!v.bloco.trim()) e.bloco = "Informe o bloco.";
    return e;
  }

  function enviar(continuar) {
    const e = validar();
    setErros(e);
    if (Object.keys(e).length) {
      const primeiro = document.querySelector(`[name="${Object.keys(e)[0]}"]`);
      primeiro?.focus();
      return;
    }
    onSalvar({ ...v, codigo: codigoNormalizado }, { continuar });
  }

  return (
    <form
      onSubmit={e => { e.preventDefault(); enviar(modo === "novo"); }}
      className="space-y-4"
      noValidate
    >
      <datalist id="dl-blocos">{sugestoes.blocos.map(o => <option key={o} value={o} />)}</datalist>
      <datalist id="dl-locais">{sugestoes.locais.map(o => <option key={o} value={o} />)}</datalist>
      <datalist id="dl-fabricantes">{sugestoes.fabricantes.map(o => <option key={o} value={o} />)}</datalist>
      <datalist id="dl-modelos">{sugestoes.modelos.map(o => <option key={o} value={o} />)}</datalist>
      <datalist id="dl-nomes">{sugestoes.nomes.map(o => <option key={o} value={o} />)}</datalist>
      <datalist id="dl-capacidades">{sugestoes.capacidades.map(o => <option key={o} value={o} />)}</datalist>
      <datalist id="dl-gases">{sugestoes.gases.map(o => <option key={o} value={o} />)}</datalist>
      <datalist id="dl-tensoes">{sugestoes.tensoes.map(o => <option key={o} value={o} />)}</datalist>

      {/* Identificação */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <Campo label="Tipo" obrigatorio={modo === "novo"} erro={erros.tipo}
          dica={modo !== "novo" && !v.tipo ? "Sem tipo: o PDF usa só “Inspeção Geral”." : null}>
          <select name="tipo" value={v.tipo} onChange={e => set("tipo", e.target.value)} className={inputCls(erros.tipo)}>
            <option value="">Selecione...</option>
            {TIPOS_EQUIPAMENTO.map(t => <option key={t} value={t}>{t}</option>)}
          </select>
        </Campo>

        <Campo label="Código / TAG" obrigatorio erro={erros.codigo || (codigoDuplicado ? `Código já usado neste contrato.` : null)}>
          <div className="flex gap-2">
            <input
              name="codigo"
              value={v.codigo}
              onChange={e => set("codigo", e.target.value.toUpperCase())}
              placeholder="Ex.: UE-BA-01"
              autoCapitalize="characters"
              autoComplete="off"
              className={inputCls(erros.codigo || codigoDuplicado)}
            />
            {codigoSugerido && codigoSugerido !== codigoNormalizado && (
              <button type="button" onClick={() => set("codigo", codigoSugerido)}
                title="Usar o próximo código"
                className="flex items-center gap-1 px-3 rounded-lg border border-[#d0d5f5] bg-[#f0f2ff] text-[#5a69b5] text-sm font-semibold whitespace-nowrap hover:bg-[#e3e7ff]">
                <Wand2 size={14} /> {codigoSugerido}
              </button>
            )}
          </div>
        </Campo>

        <Campo label="Nome / descrição" dica="Se ficar vazio, usa o tipo.">
          <input name="nome" list="dl-nomes" value={v.nome} onChange={e => set("nome", e.target.value)}
            placeholder={v.tipo || "Ex.: Split Hi-Wall"} className={inputCls()} />
        </Campo>

        <Campo label="Status">
          <select name="status" value={v.status} onChange={e => set("status", e.target.value)} className={inputCls()}>
            <option value="">—</option>
            {opcoesStatus.map(s => <option key={s} value={s}>{s}</option>)}
          </select>
        </Campo>
      </div>

      {/* Localização */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <Campo label="Bloco" obrigatorio erro={erros.bloco}>
          <input name="bloco" list="dl-blocos" value={v.bloco} onChange={e => set("bloco", e.target.value)}
            placeholder="Ex.: A" autoComplete="off" className={inputCls(erros.bloco)} />
        </Campo>
        <Campo label="Local">
          <input name="local" list="dl-locais" value={v.local} onChange={e => set("local", e.target.value)}
            placeholder="Ex.: Recepção, Sala 12..." autoComplete="off" className={inputCls()} />
        </Campo>
      </div>

      {/* Dados técnicos */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <Campo label="Fabricante">
          <input name="fabricante" list="dl-fabricantes" value={v.fabricante} onChange={e => set("fabricante", e.target.value)}
            autoComplete="off" className={inputCls()} />
        </Campo>
        <Campo label="Modelo">
          <input name="modelo" list="dl-modelos" value={v.modelo} onChange={e => set("modelo", e.target.value)}
            autoComplete="off" autoCapitalize="characters" className={inputCls()} />
        </Campo>
        <Campo label="Capacidade (BTU/h)">
          <input name="capacidadeDeRefrigeracao" list="dl-capacidades" value={v.capacidadeDeRefrigeracao}
            onChange={e => set("capacidadeDeRefrigeracao", e.target.value)}
            placeholder="Ex.: 12000" autoComplete="off" className={inputCls()} />
        </Campo>
        <Campo label="Gás refrigerante">
          <input name="gas_refrigerante" list="dl-gases" value={v.gas_refrigerante}
            onChange={e => set("gas_refrigerante", e.target.value)}
            placeholder="Ex.: R-410A" autoComplete="off" className={inputCls()} />
        </Campo>
        <Campo label="Tensão">
          <input name="tensao" list="dl-tensoes" value={v.tensao} onChange={e => set("tensao", e.target.value)}
            placeholder="Ex.: 220V" autoComplete="off" className={inputCls()} />
        </Campo>
      </div>

      {/* Mais detalhes */}
      <div className="border border-gray-200 rounded-xl">
        <button type="button" onClick={() => setDetalhesAbertos(a => !a)}
          className="w-full flex items-center justify-between px-4 py-3 text-sm font-semibold text-gray-600">
          Mais detalhes (nº de série, patrimônio, observações...)
          {detalhesAbertos ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
        </button>
        {detalhesAbertos && (
          <div className="px-4 pb-4 grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Campo label="Nº de série">
              <input name="numeroSerie" value={v.numeroSerie} onChange={e => set("numeroSerie", e.target.value)} className={inputCls()} />
            </Campo>
            <Campo label="Patrimônio">
              <input name="patrimonio" value={v.patrimonio} onChange={e => set("patrimonio", e.target.value)} className={inputCls()} />
            </Campo>
            <Campo label="Fabricação">
              <input name="fabricacao" value={v.fabricacao} onChange={e => set("fabricacao", e.target.value)} placeholder="Ex.: Jan/2016" className={inputCls()} />
            </Campo>
            <Campo label="Frequência">
              <input name="frequencia" value={v.frequencia} onChange={e => set("frequencia", e.target.value)} placeholder="Ex.: 60Hz" className={inputCls()} />
            </Campo>
            <Campo label="Fases">
              <input name="faseamento" value={v.faseamento} onChange={e => set("faseamento", e.target.value)} placeholder="Ex.: Monofásico" className={inputCls()} />
            </Campo>
            <Campo label="Proteção">
              <input name="protecao" value={v.protecao} onChange={e => set("protecao", e.target.value)} placeholder="Ex.: IPX4" className={inputCls()} />
            </Campo>
            <div className="sm:col-span-2">
              <Campo label="Observações">
                <textarea name="observacoes" rows={2} value={v.observacoes} onChange={e => set("observacoes", e.target.value)}
                  className={`${inputCls()} resize-none`} />
              </Campo>
            </div>
          </div>
        )}
      </div>

      {/* Ações */}
      <div className="flex flex-col sm:flex-row gap-2 pt-2">
        {onCancelar && (
          <button type="button" onClick={onCancelar} disabled={salvando}
            className="sm:flex-1 py-3 rounded-xl border border-gray-300 text-gray-700 font-semibold hover:bg-gray-50 disabled:opacity-50">
            Cancelar
          </button>
        )}
        {modo === "novo" ? (
          <>
            <button type="button" onClick={() => enviar(false)} disabled={salvando}
              className="sm:flex-1 py-3 rounded-xl border border-[#7b8cd4] text-[#5a69b5] font-semibold hover:bg-[#f0f2ff] disabled:opacity-50">
              Salvar e sair
            </button>
            <button type="submit" disabled={salvando}
              className="sm:flex-[2] py-3 rounded-xl bg-[#7b8cd4] text-white font-bold hover:bg-[#6677be] disabled:opacity-50">
              {salvando ? "Salvando..." : "Salvar e cadastrar próximo"}
            </button>
          </>
        ) : (
          <button type="submit" disabled={salvando}
            className="sm:flex-[2] py-3 rounded-xl bg-[#7b8cd4] text-white font-bold hover:bg-[#6677be] disabled:opacity-50">
            {salvando ? "Salvando..." : "Salvar alterações"}
          </button>
        )}
      </div>
      {extraAcoes}
    </form>
  );
}
