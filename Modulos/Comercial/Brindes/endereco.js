/* Link público dos brindes (dez/2026): abre a campanha pelo código do link (?c=), mostra o recado e grava a resposta
   pela RPC brindes_link_enviar. O endereço só vale escolhido na lista do Google (traz a localização para a rota). */
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const sb = window.supabaseClient;
  const slug = new URLSearchParams(location.search).get("c") || (location.pathname.match(/\/b\/([^/]+)\/?$/) || [])[1] || "";
  const form = $("enForm");
  let end = null;
  const digitos = (v) => String(v || "").replace(/\D/g, "");
  function mascaraFone(v) { const d = digitos(v).slice(0, 11); if (d.length <= 2) return d.length ? "(" + d : ""; if (d.length <= 6) return "(" + d.slice(0, 2) + ") " + d.slice(2); if (d.length <= 10) return "(" + d.slice(0, 2) + ") " + d.slice(2, 6) + "-" + d.slice(6); return "(" + d.slice(0, 2) + ") " + d.slice(2, 7) + "-" + d.slice(7); }
  function mascaraCpf(v) { const d = digitos(v).slice(0, 11); return d.replace(/^(\d{3})(\d)/, "$1.$2").replace(/^(\d{3})\.(\d{3})(\d)/, "$1.$2.$3").replace(/\.(\d{3})(\d{1,2})$/, ".$1-$2"); }
  function cpfValido(v) {
    const d = digitos(v); if (d.length !== 11 || /^(\d)\1{10}$/.test(d)) return false;
    for (let t = 9; t < 11; t++) { let s = 0; for (let i = 0; i < t; i++) s += Number(d[i]) * (t + 1 - i); const dv = (s * 10) % 11 % 10; if (dv !== Number(d[t])) return false; }
    return true;
  }
  function fechado(msg) { $("enMsg").textContent = msg; form.hidden = true; }

  async function abrir() {
    if (!slug) return fechado("Link incompleto. Peça o link de novo para a nossa equipe.");
    const { data, error } = await sb.rpc("brindes_link_abrir", { p_slug: slug });
    if (error || !data || data.erro) return fechado(data?.erro || "Não foi possível abrir este link.");
    if (data.logo) { const img = $("enLogo"); img.onload = () => { if (img.naturalWidth / Math.max(1, img.naturalHeight) < 1.6) img.classList.add("is-quadrada"); img.hidden = false; }; img.src = data.logo; }
    $("enSobre").textContent = "Fim de ano " + data.ano;
    if (!data.aberto) return fechado("Este link não está mais recebendo respostas. Se precisar, fale com a nossa equipe.");
    $("enMsg").textContent = data.mensagem || "Queremos agradecer pela parceria deste ano com um presente especial. Confirme abaixo o endereço de entrega.";
    form.hidden = false;
    try { const salvo = JSON.parse(localStorage.getItem("brindes_eu") || "null"); if (salvo) { form.nome.value = salvo.nome || ""; form.telefone.value = mascaraFone(salvo.telefone); if (salvo.email) form.email.value = salvo.email; } } catch (_) {}
    window.BrindesEndereco.ligar($("enBusca"), {
      aoEscolher: (d) => { end = d; $("enEndOk").textContent = "✓ " + d.descricao; $("enEndOk").hidden = false; $("enErro").textContent = d.numero ? "" : "Esse endereço veio sem o número: digite a rua com o número e escolha de novo."; if (d.numero) form.complemento.focus(); },
      aoDigitar: () => { end = null; $("enEndOk").hidden = true; },
    });
  }
  form.cpf.addEventListener("input", () => { form.cpf.value = mascaraCpf(form.cpf.value); form.cpf.classList.remove("en-invalido"); });
  form.cpf.addEventListener("blur", () => { if (digitos(form.cpf.value).length && !cpfValido(form.cpf.value)) { form.cpf.classList.add("en-invalido"); $("enErro").textContent = "CPF inválido. Confira os números."; } });
  form.telefone.addEventListener("input", () => { form.telefone.value = mascaraFone(form.telefone.value); });
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const erro = (m, campo) => { $("enErro").textContent = m; campo?.focus(); };
    $("enErro").textContent = "";
    const nome = form.nome.value.trim().replace(/\s+/g, " ");
    if (nome.split(" ").length < 2) return erro("Escreva o seu nome completo.", form.nome);
    if (!cpfValido(form.cpf.value)) { form.cpf.classList.add("en-invalido"); return erro("CPF inválido. Confira os números.", form.cpf); }
    const email = form.email.value.trim().toLowerCase();
    if (!/^[^@\s]+@[^@\s]+\.[a-z]{2,}$/.test(email)) return erro("Informe um e-mail válido.", form.email);
    if (digitos(form.telefone.value).length < 10) return erro("Informe o telefone com DDD.", form.telefone);
    if (!end || !end.endereco) return erro("Comece a digitar o endereço e escolha uma opção da lista.", $("enBusca"));
    if (!end.numero) return erro("Esse endereço veio sem o número: digite a rua com o número e escolha de novo.", $("enBusca"));
    if (form.complemento.value.trim().length < 1) return erro("Informe o complemento (apto, bloco, casa).", form.complemento);
    if (form.referencia.value.trim().length < 3) return erro("Conte um ponto de referência perto do endereço.", form.referencia);
    if (form.ausencia.value.trim().length < 2) return erro("Conte para quem podemos entregar se você não estiver.", form.ausencia);
    const btn = $("enEnviar"); btn.disabled = true; btn.textContent = "Enviando…";
    const dados = { nome, cpf: digitos(form.cpf.value), email, telefone: digitos(form.telefone.value), endereco: end.endereco, numero: end.numero, complemento: form.complemento.value.trim(),
      bairro: end.bairro, cidade: end.cidade, uf: end.uf, cep: end.cep, lat: end.lat, lng: end.lng, place_id: end.place_id, referencia: form.referencia.value.trim(), ausencia: form.ausencia.value.trim() };
    // Só mostra "Recebemos" quando o banco confirma que gravou (devolve ok + o id da resposta).
    let data = null, error = null;
    try { ({ data, error } = await sb.rpc("brindes_link_enviar", { p_slug: slug, p_dados: dados })); } catch (e) { error = e; }
    btn.disabled = false; btn.textContent = "Confirmar endereço";
    if (data?.erro) return erro(data.erro);
    if (error || data?.ok !== true || !data?.id) return erro("Não conseguimos confirmar o envio. Confira a sua internet e toque em Confirmar endereço de novo.");
    try { localStorage.setItem("brindes_eu", JSON.stringify({ nome, telefone: dados.telefone, email })); } catch (_) {}
    form.hidden = true; $("enMsg").hidden = true; $("enPronto").hidden = false; window.scrollTo({ top: 0, behavior: "smooth" });
  });
  $("enOutro").addEventListener("click", () => { form.reset(); end = null; $("enEndOk").hidden = true; $("enPronto").hidden = true; $("enMsg").hidden = false; form.hidden = false; });
  abrir();
})();
