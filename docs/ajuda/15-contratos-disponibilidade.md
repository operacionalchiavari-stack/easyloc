---
grupo: Comercial
rotulo: Contratos e disponibilidade
tela: Comercial/Contratos,DisponibilidadeItens
---
# Modelos de contrato e disponibilidade de itens

## Modelos de contrato

O contrato de cada pedido é montado a partir de um modelo, trocando as **tags** pelos dados do pedido, do cliente e do local.

Onde fica: menu **Comercial → Contratos**.

| Nº | O que fazer | Onde |
|---|---|---|
| 1 | **Abra Contratos.** À esquerda os modelos; no meio o texto; à direita as **tags disponíveis**. | ![](img/contratos/tela.jpg) |
| 2 | **Clique numa tag** para inserir onde está o cursor (ex.: `{{CLIENTE_NOME}}`, `{{DATA_ENTREGA}}`, `{{VALOR_TOTAL}}`). Selecione um trecho para formatar (negrito, cores). | — |
| 3 | **Definir como modelo padrão** faz o modelo ser usado nos pedidos novos. **+ Novo modelo** cria outro. | — |
| 4 | **Regras do pedido:** texto que sai no fim de todo documento de pedido (prévia, PDF e link do cliente). | — |

> **Atenção:** com clientes finais preenchidos no pedido, as tags do cliente usam os dados deles. A assinatura da empresa fica em Parâmetros → Comercial.

## Disponibilidade de itens

Mostra quantas peças de cada item estão livres num período e quais pedidos as seguram.

Onde fica: menu **Comercial → Disponibilidade de Itens**.

| Nº | O que fazer | Onde |
|---|---|---|
| 1 | **Escolha o período** (De / Até) e pesquise o item. Os filtros escolhem categoria, cor, material, estilo, setor e situação. | ![](img/disponibilidade/tela.jpg) |
| 2 | **Leia as colunas:** Total, Manutenção, Reservado e **Disponível** (o pior dia do período). Depois, uma coluna por pedido do período com quanto ele usa. | — |
| 3 | **Passe o mouse** num número para ver o detalhe (pedidos, peças fora de uso, conta do disponível). Pré-reserva fica em amarelo. | — |

> **Dica:** é a mesma conta usada no pedido, no catálogo e pela Helena: o número é o mesmo em todo lugar.
