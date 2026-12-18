let options, studio, loading;
export function initCatalogStudio3D(value) { options = value; if (studio) studio.initCatalogStudio3D(value); }
export async function carregarStudio() {
  if (options?.sitePermitido === false) throw new Error("O módulo 3D precisa ser liberado pela nossa equipe.");
  if (!loading) loading = import('./catalogo-studio3d.mjs?v=20261215-painel-render').then(module => {
    studio = module;
    if (options) module.initCatalogStudio3D(options);
    return module;
  }).catch(error => { loading = null; throw error; });
  return loading;
}
const sync = {
  pronto: () => studio ? studio.cenaEditor.pronto() : Boolean(options),
  ocupado: () => studio?.cenaEditor.ocupado() || false,
  selecionado: () => studio?.cenaEditor.selecionado() || null,
  itens: () => studio ? studio.cenaEditor.itens() : (options?.items || []).filter(item => item.glb).map(item => ({ id: String(item.id), nome: item.name, foto: item.photo || '', categoria: item.catLabel || '', busca: String(item.name + ' ' + item.catLabel).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase() })),
  normalizar: value => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(),
  capturar: (...args) => studio.cenaEditor.capturar(...args),
  corpoIA: (...args) => studio.cenaEditor.corpoIA(...args),
  fechar: async (...args) => studio?.cenaEditor.fechar(...args),
};
export const cenaEditor = new Proxy(sync, { get(target, key) {
  if (key in target) return target[key];
  return async (...args) => (await carregarStudio()).cenaEditor[key](...args);
} });
