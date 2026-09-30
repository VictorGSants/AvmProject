import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import logoUrl from "../images/Icon.png";

const NAVY   = [20, 33, 61];
const ORANGE = [217, 119, 6];
const LIGHT  = [244, 247, 251];
const MID    = [85, 85, 85];
const DARK   = [26, 26, 26];
const GREEN  = [22, 132, 79];

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload  = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

function drawPageFooter(doc, numero) {
  const total = doc.internal.getNumberOfPages();
  for (let i = 1; i <= total; i++) {
    doc.setPage(i);
    doc.setFontSize(7);
    doc.setTextColor(160, 160, 160);
    doc.setDrawColor(200, 200, 200);
    doc.line(14, 289, 196, 289);
    doc.text(
      "AVM AR Campinas · contato@avmarcampinas.com.br · (19) 4141-7244",
      14, 293
    );
    doc.text(`Relatório ${numero} · Pág. ${i} de ${total}`, 196, 293, { align: "right" });
  }
}

function secaoHeader(doc, numero, titulo, y) {
  doc.setFillColor(...NAVY);
  doc.rect(14, y, 182, 7, "F");
  doc.setFillColor(...ORANGE);
  doc.rect(14, y, 7, 7, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8);
  doc.setTextColor(255, 255, 255);
  doc.text(String(numero), 17.5, y + 4.8, { align: "center" });
  doc.setFontSize(8.5);
  doc.text(titulo, 24, y + 4.8);
  return y + 7 + 4;
}

function garantirEspaco(doc, curY, minimo = 30) {
  if (curY > 297 - minimo) {
    doc.addPage();
    return 20;
  }
  return curY;
}

function formatarData(ts) {
  if (!ts) return "—";
  const d = ts.toDate ? ts.toDate() : new Date(ts);
  return d.toLocaleDateString("pt-BR", { day: "2-digit", month: "long", year: "numeric" });
}

// Deriva a categoria do serviço a partir do texto livre de tipoServico
// (não existe campo de categoria estruturado na OS, só na Agenda) — mesma
// heurística usada pro orçamento, adaptada aos valores de TIPOS_SERVICO.
function categoriaServico(tipoServico) {
  const t = (tipoServico || "").toLowerCase();
  if (/instala/.test(t)) return "instalacao";
  if (/corretiv|emergen/.test(t)) return "corretiva";
  if (/manut|preventi|revis/.test(t)) return "manutencao";
  return "geral";
}

// Declaração padrão de conclusão — credita o serviço ao(s) técnico(s) e à
// empresa, mas não expõe o técnico individualmente: eventuais problemas
// externos ao escopo executado ficam sob os termos padrão da empresa, não
// sob responsabilidade pessoal de quem atendeu.
function textoDeclaracao(categoria, tecnicos) {
  const abertura = `O atendimento foi realizado por ${tecnicos}, técnico(s) responsável(is) da AVM AR Campinas, sob a responsabilidade técnica da empresa.`;

  const conclusao = {
    instalacao:
      "Certificamos que a instalação do(s) equipamento(s) foi executada e concluída com sucesso, em conformidade com as especificações técnicas do fabricante e as normas ABNT/NRs aplicáveis. O(s) equipamento(s) foi(ram) testado(s) ao final do atendimento e apresentou(aram) funcionamento normal.",
    corretiva:
      "Certificamos que o reparo foi executado e concluído com sucesso. O(s) equipamento(s) foi(ram) testado(s) ao final do atendimento e apresentou(aram) funcionamento normal, dentro das condições técnicas identificadas.",
    manutencao:
      "Certificamos que o serviço de manutenção foi executado e concluído com sucesso, conforme as boas práticas técnicas e a NBR 16280. O(s) equipamento(s) foi(ram) testado(s) ao final do atendimento e apresentou(aram) funcionamento normal.",
    geral:
      "Certificamos que o serviço foi executado e concluído com sucesso, conforme o escopo solicitado. O(s) equipamento(s) foi(ram) testado(s) ao final do atendimento e apresentou(aram) funcionamento normal.",
  }[categoria];

  const responsabilidade =
    "Eventuais problemas decorrentes de uso inadequado, falta de manutenção regular, intervenção de terceiros ou fatores externos ao serviço aqui descrito não são de responsabilidade do técnico executante nem da AVM AR Campinas.";

  return `${abertura} ${conclusao} ${responsabilidade}`;
}

// Desenha um selo circular com "✓" — usado no topo como certificado visual
// de conclusão, sem depender de nenhuma fonte de ícones externa.
function desenharSeloConcluido(doc, cx, cy, raio) {
  doc.setFillColor(...GREEN);
  doc.circle(cx, cy, raio, "F");
  doc.setDrawColor(255, 255, 255);
  doc.setLineWidth(1.1);
  doc.line(cx - raio * 0.45, cy + raio * 0.05, cx - raio * 0.12, cy + raio * 0.4);
  doc.line(cx - raio * 0.12, cy + raio * 0.4, cx + raio * 0.5, cy - raio * 0.35);
}

// ─────────────────────────────────────────────────────────────────────────────
// Gera o PDF do relatório de serviço de uma OS — documento enxuto pensado
// para ser entregue ao cliente do agendamento: identificação do
// atendimento, o que foi feito, uma declaração padrão de conclusão bem-
// sucedida e a assinatura coletada. Sem materiais/medições/fotos — esses
// ficam só no controle interno da empresa (tela "Ver OS").
// ─────────────────────────────────────────────────────────────────────────────
export async function gerarPdfRelatorioServico(os) {
  let logoImg = null;
  try { logoImg = await loadImage(logoUrl); } catch { /* segue sem logo */ }

  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });

  const numero      = os.numero || "---";
  const tecnicos     = os.tecnicosNomes?.length > 0 ? os.tecnicosNomes.join(", ") : (os.tecnicoNome || "—");
  const dataServico  = formatarData(os.dataServico);
  const dataEmissao  = new Date().toLocaleDateString("pt-BR", { day: "2-digit", month: "long", year: "numeric" });
  const categoria    = categoriaServico(os.tipoServico);

  let secNum = 1;
  let curY;

  // ── Cabeçalho ─────────────────────────────────────────────────────────────
  doc.setFillColor(...NAVY);
  doc.rect(0, 0, 210, 32, "F");

  if (logoImg) doc.addImage(logoImg, "PNG", 14, 8, 14, 14);
  const txtX = logoImg ? 31 : 14;

  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(12);
  doc.text("AVM AR CAMPINAS", txtX, 13);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.5);
  doc.text("AR CONDICIONADO E ELÉTRICA", txtX, 18);
  doc.setFontSize(6.5);
  doc.text(
    "André Gonçalves Santos · CNPJ 29.969.275/0001-10 · CFT 313.142.228-99",
    txtX, 22.5
  );
  doc.text("Rua Uruguai, 38 – NV Europa – Campinas/SP  ·  (19) 4141-7244 · (19) 99280-7850", txtX, 27);

  doc.setTextColor(...ORANGE);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9);
  doc.text("RELATÓRIO DE SERVIÇO", 196, 13, { align: "right" });
  doc.setFontSize(16);
  doc.text(numero, 196, 21, { align: "right" });
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.setTextColor(220, 225, 235);
  doc.text(`Serviço em ${dataServico}`, 196, 27, { align: "right" });

  // ── Título de certificado, com selo ───────────────────────────────────────
  curY = 44;
  desenharSeloConcluido(doc, 24, curY - 2.5, 6);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(14);
  doc.setTextColor(...NAVY);
  doc.text("CERTIFICADO DE CONCLUSÃO DE SERVIÇO", 105, curY, { align: "center" });
  doc.setDrawColor(...ORANGE);
  doc.setLineWidth(0.6);
  doc.line(60, curY + 3, 150, curY + 3);
  curY += 12;

  // ── Seção: Dados do atendimento ──────────────────────────────────────────
  const linhas = [
    ["Cliente / Local", os.clienteNome || "—"],
  ];
  if (os.endereco) linhas.push(["Endereço", os.endereco]);
  linhas.push(["Técnico(s) responsável(is)", tecnicos]);
  linhas.push(["Tipo de serviço", os.tipoServico || "—"]);
  if (os.equipamentoNome) linhas.push(["Equipamento", os.equipamentoNome]);
  linhas.push(["Data do serviço", dataServico]);
  if (os.descricaoAgendamento) linhas.push(["Observações", os.descricaoAgendamento]);

  curY = secaoHeader(doc, secNum++, "DADOS DO ATENDIMENTO", curY);
  autoTable(doc, {
    startY: curY,
    margin: { left: 14, right: 14 },
    body: linhas,
    styles: { fontSize: 8.5, cellPadding: 2.5, textColor: DARK, lineWidth: 0 },
    columnStyles: {
      0: { cellWidth: 48, fontStyle: "bold", textColor: NAVY },
      1: { cellWidth: "auto" },
    },
    alternateRowStyles: { fillColor: LIGHT },
  });
  curY = doc.lastAutoTable.finalY + 5;

  // ── Seção: Serviço executado ─────────────────────────────────────────────
  curY = garantirEspaco(doc, curY, 30);
  curY = secaoHeader(doc, secNum++, "SERVIÇO EXECUTADO", curY);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.setTextColor(...DARK);
  const servicoTexto = os.servicoExecutado?.trim() || "Não informado.";
  const servicoLinhas = doc.splitTextToSize(servicoTexto, 182);
  doc.text(servicoLinhas, 14, curY);
  curY += doc.getTextDimensions(servicoLinhas).h + 6;

  // ── Seção: Declaração de conclusão ───────────────────────────────────────
  curY = garantirEspaco(doc, curY, 40);
  curY = secaoHeader(doc, secNum++, "DECLARAÇÃO DE CONCLUSÃO", curY);
  const declaracaoTexto = textoDeclaracao(categoria, tecnicos);
  const declaracaoLinhas = doc.splitTextToSize(declaracaoTexto, 172);
  const alturaDeclaracao = doc.getTextDimensions(declaracaoLinhas).h + 10;
  doc.setFillColor(...LIGHT);
  doc.setDrawColor(...NAVY);
  doc.setLineWidth(0.3);
  doc.roundedRect(14, curY, 182, alturaDeclaracao, 2, 2, "FD");
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(...DARK);
  doc.text(declaracaoLinhas, 19, curY + 7);
  curY += alturaDeclaracao + 6;

  // ── Seção: Recomendações ─────────────────────────────────────────────────
  // Texto simples, sem caixa de destaque — são sugestões, não pendências.
  if (os.pendencias?.trim()) {
    curY = garantirEspaco(doc, curY, 26);
    curY = secaoHeader(doc, secNum++, "RECOMENDAÇÕES", curY);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    doc.setTextColor(...DARK);
    const recLinhas = doc.splitTextToSize(os.pendencias.trim(), 182);
    doc.text(recLinhas, 14, curY);
    curY += doc.getTextDimensions(recLinhas).h + 6;
  }

  // ── Seção: Assinatura do cliente ─────────────────────────────────────────
  curY = garantirEspaco(doc, curY, 44);
  curY = secaoHeader(doc, secNum++, "ASSINATURA DO CLIENTE", curY);

  if (os.assinatura) {
    doc.setDrawColor(220, 220, 220);
    doc.setLineWidth(0.3);
    doc.rect(14, curY, 182, 30);
    try {
      const imgAssinatura = await loadImage(os.assinatura);
      const escala = Math.min(170 / imgAssinatura.width, 24 / imgAssinatura.height);
      const w = imgAssinatura.width * escala;
      const h = imgAssinatura.height * escala;
      doc.addImage(imgAssinatura, "PNG", 14 + (182 - w) / 2, curY + (30 - h) / 2, w, h);
    } catch { /* segue sem a imagem */ }
    curY += 30 + 2;
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8.5);
    doc.setTextColor(...NAVY);
    doc.text(os.assinaturaClienteNome || "—", 105, curY + 4, { align: "center" });
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7);
    doc.setTextColor(...MID);
    doc.text("Assinatura coletada digitalmente no ato do atendimento", 105, curY + 8.5, { align: "center" });
    curY += 14;
  } else {
    doc.setFillColor(...LIGHT);
    doc.rect(14, curY, 182, 14, "F");
    doc.setFont("helvetica", "italic");
    doc.setFontSize(8.5);
    doc.setTextColor(...MID);
    doc.text("Assinatura ainda não coletada.", 105, curY + 8, { align: "center" });
    curY += 14 + 2;
  }

  // ── Faixa final ───────────────────────────────────────────────────────────
  curY = garantirEspaco(doc, curY, 16);
  doc.setFillColor(...GREEN);
  doc.rect(14, curY, 182, 9, "F");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.5);
  doc.setTextColor(255, 255, 255);
  doc.text("SERVIÇO CONCLUÍDO COM SUCESSO", 18, curY + 6);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.5);
  doc.text(`Emitido em ${dataEmissao}`, 192, curY + 6, { align: "right" });

  // ── Rodapé ────────────────────────────────────────────────────────────────
  drawPageFooter(doc, numero);

  const nomeArquivo = `Relatorio_Servico_${numero}_${(os.clienteNome || "cliente").replace(/\s+/g, "_")}.pdf`;
  doc.save(nomeArquivo);
}
