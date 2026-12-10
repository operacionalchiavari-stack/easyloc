async function clicarAcaoVaga(pagina, nome){
 const botao=pagina.getByRole('button',{name:nome,exact:true});
 if(!await botao.isVisible()){
  await pagina.locator('#conteudo .free-card-resumo').and(pagina.locator('[data-acoes*="'+nome+'"]')).first().click();
 }
 await botao.click();
}
module.exports={clicarAcaoVaga};
