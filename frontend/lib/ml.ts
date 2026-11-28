import * as tf from '@tensorflow/tfjs';

const CLASSES = [
  'ferrugem_asiatica',
  'mancha_alvo',
  'mosaico_dourado',
  'saudavel',
];

let modelPromise: Promise<tf.GraphModel | null> | null = null;

export function loadModel(): Promise<tf.GraphModel | null> {
  if (!modelPromise) {
    modelPromise = tf.loadGraphModel('/model/model.json').catch((error: unknown) => {
      console.warn('Não foi possível carregar /model/model.json.', error);
      return null;
    });
  }

  return modelPromise;
}

export async function predictPest(
  imageElement: HTMLImageElement | HTMLCanvasElement
): Promise<{ pest_class: string; confidence: number }> {

  await tf.ready();
  const loadedModel = await loadModel();

  if (!loadedModel) {
    return { pest_class: 'modelo_nao_carregado', confidence: 0.0 };
  }

  return tf.tidy(() => {
    const input = tf.browser.fromPixels(imageElement)
      .resizeNearestNeighbor([224, 224])
      .toFloat()
      .div(255.0)
      .expandDims();

    const predictions = loadedModel.predict(input) as tf.Tensor;
    const probabilities = predictions.dataSync();
    let classIndex = 0;
    let maxConfidence = probabilities[0];

    for (let index = 1; index < probabilities.length; index += 1) {
      if (probabilities[index] > maxConfidence) {
        maxConfidence = probabilities[index];
        classIndex = index;
      }
    }

    return {
      pest_class: CLASSES[classIndex] ?? 'modelo_nao_carregado',
      confidence: maxConfidence,
    };
  });
}