/* Colar foto copiada de outro lugar (Ctrl+V ou botão "Colar").
   A foto entra pelo mesmo <input type="file"> de sempre: prévia e Salvar não mudam.
   Ctrl+V: vai para o quadro que está embaixo do mouse; fora de um quadro, para a foto principal. */

const QUADRO = ".item-photo-card, .kit-photo-slot, .kit-foto-box, .item-foto-box";
const FORMATOS = ["image/png", "image/jpeg", "image/webp", "image/avif"];
const visivel = (el) => !!el && el.getClientRects().length > 0;
const avisar = (texto, tipo = "Atenção") => window.alerta ? window.alerta(texto, tipo) : alert(texto);

let mouse = null;
document.addEventListener("mousemove", (e) => { mouse = { x: e.clientX, y: e.clientY }; }, { passive: true });

const inputDoQuadro = (quadro) => quadro?.querySelector('input[type="file"]') || null;

function quadroAlvo(){
  const sob = mouse && document.elementFromPoint(mouse.x, mouse.y)?.closest(QUADRO);
  if(inputDoQuadro(sob)) return sob;
  return ["itensFotoInput", "kitFotoInput"]
    .map((id) => document.getElementById(id)?.closest(QUADRO))
    .find(visivel) || null;
}

async function colocar(quadro, arquivo){
  const input = inputDoQuadro(quadro);
  if(!input || !arquivo) return false;

  let blob = arquivo;
  if(!FORMATOS.includes(blob.type)){
    // Formato que o envio não aceita (gif, bmp): converte para PNG.
    const bitmap = await createImageBitmap(blob);
    const canvas = document.createElement("canvas");
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    canvas.getContext("2d").drawImage(bitmap, 0, 0);
    blob = await new Promise((ok) => canvas.toBlob(ok, "image/png"));
  }

  const dados = new DataTransfer();
  dados.items.add(new File([blob], "foto-colada." + blob.type.split("/")[1], { type: blob.type }));
  input.files = dados.files;
  input.dispatchEvent(new Event("change", { bubbles: true }));

  quadro.classList.remove("foto-colada");
  void quadro.offsetWidth;
  quadro.classList.add("foto-colada");
  setTimeout(() => quadro.classList.remove("foto-colada"), 1300);
  return true;
}

document.addEventListener("paste", async (e) => {
  const dados = e.clipboardData;
  const arquivo = [...(dados?.files || [])].find((f) => f.type.startsWith("image/"));
  const emCampo = e.target?.closest?.("input, textarea, [contenteditable='true']");
  const texto = dados?.getData("text/plain");

  // Num campo de texto, texto copiado continua sendo colado no campo.
  if(emCampo && (texto || !arquivo)) return;
  const quadro = quadroAlvo();
  if(!quadro) return;

  if(!arquivo){
    if(/<img/i.test(dados?.getData("text/html") || "")){
      avisar('Veio só o endereço da foto, não a foto. Clique com o botão direito na foto e escolha "Copiar imagem".');
    }
    return;
  }

  e.preventDefault();
  try { await colocar(quadro, arquivo); }
  catch(erro){ console.error("Erro ao colar foto:", erro); avisar("Não foi possível colar essa foto."); }
});

window.itens_colarFoto = async function(botao){
  const quadro = botao.closest(QUADRO);
  let itens;
  try { itens = await navigator.clipboard.read(); }
  catch(erro){
    console.warn("Leitura da área de transferência recusada:", erro);
    avisar("O navegador não deixou ler a foto copiada. Deixe o mouse em cima do quadro e aperte Ctrl+V.");
    return;
  }

  for(const item of itens){
    const tipo = item.types.find((t) => t.startsWith("image/"));
    if(!tipo) continue;
    try { await colocar(quadro, await item.getType(tipo)); }
    catch(erro){ console.error("Erro ao colar foto:", erro); avisar("Não foi possível colar essa foto."); }
    return;
  }
  avisar('Nenhuma foto copiada. Clique com o botão direito na foto, escolha "Copiar imagem" e tente de novo.');
};
