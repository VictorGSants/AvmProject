import { useState } from "react";
import { X, Download, Loader2 } from "lucide-react";
import { toast } from "sonner";

// Baixa a foto de fato (blob) em vez de só abrir em outra aba — o atributo
// `download` sozinho é ignorado quando a URL é de outra origem (Storage).
// Se o fetch falhar (CORS, offline), cai pra abrir em nova aba, onde o
// usuário ainda consegue salvar manualmente.
async function baixarFoto(url) {
  const nome = `foto-os-${Date.now()}.jpg`;
  try {
    const resp = await fetch(url);
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const blob = await resp.blob();
    const objUrl = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = objUrl;
    a.download = nome;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(objUrl);
  } catch (err) {
    console.warn("Download direto falhou, abrindo em nova aba:", err.message);
    window.open(url, "_blank", "noopener");
    toast.info("Abri a foto em outra aba — toque e segure (ou clique com o botão direito) para salvar.");
  }
}

export default function VisualizadorFoto({ url, onClose }) {
  const [baixando, setBaixando] = useState(false);
  if (!url) return null;

  async function handleDownload(e) {
    e.stopPropagation();
    setBaixando(true);
    try {
      await baixarFoto(url);
    } finally {
      setBaixando(false);
    }
  }

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-[100] bg-black/90 flex items-center justify-center p-4 cursor-zoom-out"
    >
      <div className="absolute top-4 right-4 flex items-center gap-4">
        <button
          onClick={handleDownload}
          disabled={baixando}
          title="Baixar foto"
          className="text-white/80 hover:text-white disabled:opacity-50"
        >
          {baixando ? <Loader2 size={26} className="animate-spin" /> : <Download size={26} />}
        </button>
        <button onClick={onClose} title="Fechar" className="text-white/80 hover:text-white">
          <X size={28} />
        </button>
      </div>
      <img
        src={url}
        alt="Foto ampliada"
        onClick={e => e.stopPropagation()}
        className="max-w-full max-h-full object-contain rounded-lg cursor-default"
      />
    </div>
  );
}
