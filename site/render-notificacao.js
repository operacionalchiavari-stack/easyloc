// Ready images stay here until the customer downloads or dismisses them.
let owner = "", database;
const cards = new Map();
function db(){
  if(!database) database = new Promise((resolve,reject) => {
    let blocked=false;
    const request = indexedDB.open("chiavari-render-notificacoes",2);
    request.onupgradeneeded = () => {
      const table=request.result.objectStoreNames.contains("imagens") ? request.transaction.objectStore("imagens") : request.result.createObjectStore("imagens",{keyPath:"id"});
      if(!table.indexNames.contains("owner")) table.createIndex("owner","owner");
    };
    request.onblocked = () => {blocked=true;reject(new Error("Armazenamento em uso por outra aba"));};
    request.onsuccess = () => {
      if(blocked){request.result.close();return;}
      request.result.onversionchange=()=>request.result.close();resolve(request.result);
    };
    request.onerror = () => reject(request.error);
  });
  return database;
}
async function stored(action, value){
  const connection = await db();
  return new Promise((resolve,reject) => {
    const transaction = connection.transaction("imagens", action === "getAll" ? "readonly" : "readwrite");
    const table=transaction.objectStore("imagens");
    const request = action === "getAll" ? table.index("owner").getAll(value) : table[action](value);
    transaction.oncomplete = () => resolve(request.result);
    transaction.onerror = () => reject(transaction.error);
    transaction.onabort = () => reject(transaction.error);
  });
}
export async function prepararNotificacoesRender(scope){
  owner = scope;
  try{
    const records = await stored("getAll",owner);
    for(const record of records.filter(item => item.owner === owner).sort((a,b)=>a.created-b.created)){
      if(!cards.has(record.id)) criarRenderNotificacao(record, true);
    }
  }catch{ /* The current card remains usable when browser storage is unavailable. */ }
}
export function criarRenderNotificacao(options = {}, restored = false){
  const record = {id:options.id || crypto.randomUUID(),owner:options.owner || owner,created:options.created || Date.now()};
  const element = document.createElement("article");
  element.className = "site-render-card";
  element.setAttribute("aria-label","Acompanhamento da renderização");
  element.innerHTML = '<header><strong></strong><b class="site-render-percent" aria-live="off">1%</b></header><p class="site-render-message"></p><progress max="100" value="1" aria-live="off" aria-label="Progresso estimado da renderização"></progress><small class="site-render-estimate">Progresso estimado · aguardando confirmação</small><div class="site-render-preview" hidden></div><div class="site-render-actions" hidden></div><p class="site-render-error" role="status" hidden></p>';
  const title = element.querySelector("strong"), message = element.querySelector(".site-render-message");
  const percent = element.querySelector(".site-render-percent"), progress = element.querySelector("progress");
  const estimate = element.querySelector(".site-render-estimate"), preview = element.querySelector(".site-render-preview");
  const actions = element.querySelector(".site-render-actions"), errorText = element.querySelector(".site-render-error");
  let timer, startedAt = 0, dismissed = false, completed = false, writing = Promise.resolve();
  const onDialogDownload = event => {
    const link = event.target.closest?.("#studioResultDownload");
    if(link && record.image && link.getAttribute("href") === record.image) close();
  };
  document.addEventListener("click",onDialogDownload);
  function setPercent(value){ percent.textContent = `${value}%`; progress.value = value; }
  function close(){
    if(dismissed) return;
    dismissed = true; clearInterval(timer); element.remove(); cards.delete(record.id);
    document.removeEventListener("click",onDialogDownload);
    writing = writing.catch(()=>{}).then(()=>stored("delete",record.id)).catch(()=>{});
  }
  function update(next){
    if(dismissed) return;
    if(next.title) title.textContent = next.title;
    if(next.message) message.textContent = next.message;
  }
  function start(){
    if(dismissed || startedAt || completed) return;
    startedAt = Date.now(); setPercent(8);
    estimate.textContent = "Progresso estimado · processando a imagem";
    timer = setInterval(()=>{
      const value = Math.min(94,Math.floor(8 + 87 * (1 - Math.exp(-(Date.now()-startedAt)/90000))));
      setPercent(value);
      if(value === 94) estimate.textContent = "Progresso estimado · aguardando a imagem final";
    },1000);
  }
  function addButton(label,handler,className=""){
    const button = document.createElement("button"); button.type="button"; button.textContent=label; button.className=className;
    button.addEventListener("click",handler); actions.append(button); return button;
  }
  async function download(){
    const button = actions.querySelector(".site-render-download");
    button.disabled=true; button.textContent="Baixando…"; errorText.hidden=true;
    try{
      const response = await fetch(record.image,{signal:AbortSignal.timeout(30000)});
      if(!response.ok) throw Error("download");
      const blob = await response.blob();
      const url=URL.createObjectURL(blob), link=document.createElement("a");
      const extension=blob.type === "image/jpeg" ? "jpg" : blob.type === "image/webp" ? "webp" : "png";
      link.href=url; link.download=`composicao-chiavari.${extension}`;
      document.body.append(link); link.click(); link.remove();
      setTimeout(()=>URL.revokeObjectURL(url),60000); close();
    }catch{
      errorText.textContent="Não foi possível baixar. A imagem continua aqui para tentar novamente."; errorText.hidden=false;
      button.disabled=false; button.textContent="Baixar imagem";
    }
  }
  function view(){
    if(options.onAction){ options.onAction(); return; }
    const dialog=document.createElement("dialog"); dialog.className="site-render-viewer";
    const image=document.createElement("img"); image.src=record.image; image.alt="Renderização pronta";
    const button=document.createElement("button"); button.type="button"; button.textContent="Voltar"; button.onclick=()=>dialog.close();
    dialog.append(button,image); document.body.append(dialog); dialog.addEventListener("close",()=>dialog.remove(),{once:true}); dialog.showModal();
  }
  async function complete(next){
    if(dismissed || completed || !next.image) return;
    completed=true; clearInterval(timer); Object.assign(record,{image:next.image,title:next.title,message:next.message});
    options={...options,...next}; update(next); setPercent(100);
    element.classList.add("is-ready"); progress.setAttribute("aria-label","Renderização concluída"); estimate.textContent="Pronta · fica aqui até baixar ou cancelar";
    const image=document.createElement("img"); image.src=record.image; image.alt="Foto da sua composição renderizada";
    const open=document.createElement("button"); open.type="button"; open.setAttribute("aria-label","Ampliar renderização"); open.append(image); open.onclick=view;
    preview.replaceChildren(open); preview.hidden=false; actions.hidden=false;
    addButton("Baixar imagem",download,"site-render-download"); addButton("Cancelar",close,"site-render-cancel");
    if(!restored) writing=stored("put",record).catch(()=>{
      if(!dismissed){errorText.textContent="Mantenha esta página aberta até baixar a imagem. Não foi possível guardá-la neste navegador.";errorText.hidden=false;}
    });
    await writing;
  }
  function fail(text){
    if(dismissed || completed) return;
    clearInterval(timer); element.classList.add("has-error"); title.textContent="Renderização não concluída";
    message.textContent=text; percent.hidden=true; progress.hidden=true; estimate.hidden=true; actions.hidden=false;
    addButton("Cancelar",close,"site-render-cancel");
  }
  update(options);
  const host=document.getElementById("studioNotificacoes");
  host?.append(element); cards.set(record.id,{close});
  if(restored || options.image) complete(options);
  return {start,update,complete,fail,close};
}
