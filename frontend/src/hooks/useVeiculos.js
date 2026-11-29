import { useCallback, useEffect, useState } from "react";
import { listarVeiculos, VEICULOS_PADRAO } from "../services/veiculoService";

// Cache da sessão: agenda, rotina e histórico usam a mesma lista.
const cache = new Map();

/**
 * Frota da empresa. Enquanto a coleção `veiculos` estiver vazia (frota ainda
 * não importada na tela de Frota), devolve a lista antiga fixa — assim nada
 * quebra antes da migração. `usandoPadrao` indica esse caso.
 */
export function useVeiculos(empresaId) {
  const [lista, setLista] = useState(() => cache.get(empresaId) || null);
  const [carregando, setCarregando] = useState(!cache.has(empresaId));

  const recarregar = useCallback(async () => {
    if (!empresaId) return;
    try {
      const v = await listarVeiculos(empresaId);
      cache.set(empresaId, v);
      setLista(v);
    } catch (e) {
      console.error("Erro ao carregar veículos:", e);
      setLista(prev => prev || []);
    } finally {
      setCarregando(false);
    }
  }, [empresaId]);

  useEffect(() => { recarregar(); }, [recarregar]);

  const usandoPadrao = !carregando && (!lista || lista.length === 0);
  const veiculos = usandoPadrao ? VEICULOS_PADRAO : (lista || []);

  return {
    veiculos,
    ativos: veiculos.filter(v => v.ativo !== false),
    carregando,
    usandoPadrao,
    recarregar,
  };
}

// Nomes para seleção: ativos + os já selecionados (ex.: veículo desativado
// num agendamento antigo continua aparecendo marcado).
export function nomesParaSelecao(ativos, selecionados = []) {
  const nomes = ativos.map(v => v.nome);
  selecionados.forEach(n => { if (n && !nomes.includes(n)) nomes.push(n); });
  return nomes;
}
