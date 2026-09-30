// Rascunho local (por agendamento) do formulário de finalização da OS.
// Autosalva o que o técnico já digitou/selecionou para que fechar o app,
// perder o modal ou trocar de tela no meio do atendimento não obrigue a
// preencher tudo de novo (nem re-pedir a assinatura do cliente).
const PREFIXO = "os_rascunho_";

export function salvarRascunhoLocal(agendamentoId, dados) {
  if (!agendamentoId) return;
  try {
    localStorage.setItem(PREFIXO + agendamentoId, JSON.stringify({ ...dados, salvoEm: Date.now() }));
  } catch {
    // localStorage indisponível (modo privado, cota cheia etc.) — segue sem rascunho.
  }
}

export function carregarRascunhoLocal(agendamentoId) {
  if (!agendamentoId) return null;
  try {
    const raw = localStorage.getItem(PREFIXO + agendamentoId);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function limparRascunhoLocal(agendamentoId) {
  if (!agendamentoId) return;
  try {
    localStorage.removeItem(PREFIXO + agendamentoId);
  } catch {
    // nada a fazer
  }
}
