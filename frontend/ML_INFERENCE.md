# Inferência de pragas no navegador

## Objetivo

Substituir a classificação simulada por inferência real no navegador usando o
TensorFlow.js já presente no projeto (`@tensorflow/tfjs`).

## Alterações em `frontend/lib/ml.ts`

- O modelo é carregado com `tf.loadGraphModel('/model/model.json')`.
- A Promise de carregamento é mantida em cache para reutilizar o mesmo modelo
  entre chamadas de `predictPest`.
- Se o carregamento falhar — por exemplo, se o arquivo do modelo não estiver
  disponível em `public/model/model.json` — é emitido um `console.warn` e a
  predição retorna `{ pest_class: 'modelo_nao_carregado', confidence: 0.0 }`.
- A assinatura pública de `predictPest` foi mantida:
  `predictPest(imageElement: HTMLImageElement | HTMLCanvasElement): Promise<{ pest_class: string; confidence: number }>`.
- A imagem é convertida com `tf.browser.fromPixels`, redimensionada para
  `224 × 224` com `resizeNearestNeighbor`, convertida para `float`, normalizada
  dividindo por `255.0` e expandida para incluir a dimensão de batch.
- O pré-processamento, a inferência e a leitura síncrona das probabilidades
  acontecem dentro de `tf.tidy`, que descarta os tensores intermediários ao
  final da execução.
- A maior probabilidade e seu índice determinam a classe. O índice é associado
  à seguinte ordem de classes:
  1. `ferrugem_asiatica`
  2. `mancha_alvo`
  3. `mosaico_dourado`
  4. `saudavel`

## Pré-requisito do modelo

Disponibilize o modelo GraphModel e seus arquivos associados em
`frontend/public/model/`, com o arquivo de entrada em
`frontend/public/model/model.json`. A ordem das saídas do modelo deve
corresponder à ordem das classes acima.

## Verificações executadas

- `yarn eslint lib/ml.ts` — concluído sem erros.
- `yarn tsc --noEmit` — concluído sem erros.

O `git diff --check` também apontou whitespace preexistente em `README.md`;
esse arquivo não foi alterado como parte da implementação da inferência.
