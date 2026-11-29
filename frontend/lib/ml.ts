import * as tf from '@tensorflow/tfjs';

const CLASSES = [
  'mancha_bacteriana',
  'pinta_preta',
  'requeima',
  'saudavel',
];

let modelPromise: Promise<tf.GraphModel | null> | null = null;

export function loadModel(): Promise<tf.GraphModel | null> {
  if (!modelPromise) {
    modelPromise = (async () => {
      try {
        const webglReady = await tf.setBackend('webgl');
        if (!webglReady) {
          throw new Error('Backend WebGL não está disponível.');
        }
        await tf.ready();
        return await tf.loadGraphModel('/model/model.json');
      } catch (webglError: unknown) {
        console.warn('Falha no backend WebGL; tentando CPU.', webglError);

        try {
          const cpuReady = await tf.setBackend('cpu');
          if (!cpuReady) {
            throw new Error('Backend CPU não está disponível.');
          }
          await tf.ready();
          return await tf.loadGraphModel('/model/model.json');
        } catch (cpuError: unknown) {
          console.error('Não foi possível carregar /model/model.json.', cpuError);
          return null;
        }
      }
    })();
  }

  return modelPromise;
}

export async function predictPest(
  imageElement: HTMLImageElement | HTMLCanvasElement
): Promise<{ pest_class: string; confidence: number }> {

  await tf.ready();
  const loadedModel = await loadModel();

  if (!loadedModel) {
    throw new Error('O modelo não pôde ser carregado.');
  }

  let input: tf.Tensor | null = null;
  let predictionTensors: tf.Tensor[] = [];

  try {
    input = tf.tidy(() =>
      tf.browser.fromPixels(imageElement)
        .resizeNearestNeighbor([224, 224])
        .toFloat()
        .div(255.0)
        .expandDims()
    );

    const predictions = loadedModel.predict(input);
    predictionTensors = Array.isArray(predictions) ? predictions : [predictions as tf.Tensor];

    if (predictionTensors.length === 0) {
      throw new Error('O modelo não retornou tensores válidos.');
    }

    const probabilityArrays = await Promise.all(
      predictionTensors.map((prediction) => prediction.data())
    );
    const probabilities = probabilityArrays.find((values) => values.length > 0);

    if (!probabilities) {
      throw new Error('O tensor de previsão não contém valores.');
    }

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
  } finally {
    tf.dispose(predictionTensors);
    if (input) {
      tf.dispose(input);
    }
  }
}