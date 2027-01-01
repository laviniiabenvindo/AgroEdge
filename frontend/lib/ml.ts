import * as tf from '@tensorflow/tfjs';

const MODEL_URL = '/model/model.json';
const MODEL_STORAGE_URL = 'indexeddb://agroedge-pest-model-v1';

function getMinimumConfidence(): number {
  const configuredValue = process.env.NEXT_PUBLIC_MINIMUM_CONFIDENCE;
  if (configuredValue === undefined || configuredValue.trim() === '') {
    return 0.7;
  }

  const minimumConfidence = Number(configuredValue);
  if (
    !Number.isFinite(minimumConfidence) ||
    minimumConfidence < 0 ||
    minimumConfidence > 1
  ) {
    throw new Error(
      'NEXT_PUBLIC_MINIMUM_CONFIDENCE deve ser um número entre 0 e 1.',
    );
  }

  return minimumConfidence;
}

export const MINIMUM_CONFIDENCE = getMinimumConfidence();

const CLASSES = [
  'mancha_bacteriana',
  'pinta_preta',
  'requeima',
  'saudavel',
];

let loadedModel: tf.GraphModel | null = null;
let modelPromise: Promise<tf.GraphModel> | null = null;

const describeError = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

async function setAvailableBackend(): Promise<void> {
  const backendErrors: string[] = [];

  for (const backend of ['webgl', 'cpu'] as const) {
    try {
      const backendReady = await tf.setBackend(backend);
      if (!backendReady) {
        throw new Error(`Backend ${backend.toUpperCase()} não está disponível.`);
      }
      await tf.ready();
      return;
    } catch (error) {
      backendErrors.push(`${backend}: ${describeError(error)}`);
      if (backend === 'webgl') {
        console.warn('Falha no backend WebGL; tentando CPU.', error);
      }
    }
  }

  throw new Error(backendErrors.join('; '));
}

export function loadModel(): Promise<tf.GraphModel> {
  if (loadedModel) {
    return Promise.resolve(loadedModel);
  }
  if (modelPromise) {
    return modelPromise;
  }

  modelPromise = (async () => {
    const failures: string[] = [];
    const online = typeof navigator !== 'undefined' && navigator.onLine;

    try {
      await setAvailableBackend();
    } catch (error) {
      failures.push(`Backend TensorFlow.js: ${describeError(error)}`);
    }

    if (online) {
      try {
        const model = await tf.loadGraphModel(MODEL_URL);
        loadedModel = model;
        try {
          await model.save(MODEL_STORAGE_URL);
        } catch (error) {
          console.warn(
            'Não foi possível persistir o modelo no IndexedDB; o cache HTTP/Service Worker continuará disponível.',
            error,
          );
        }
        return model;
      } catch (error) {
        failures.push(`Carregamento de ${MODEL_URL}: ${describeError(error)}`);
      }
    }

    try {
      const model = await tf.loadGraphModel(MODEL_STORAGE_URL);
      loadedModel = model;
      return model;
    } catch (error) {
      failures.push(
        `Carregamento do IndexedDB (${MODEL_STORAGE_URL}): ${describeError(error)}`,
      );
    }

    try {
      const model = await tf.loadGraphModel(MODEL_URL);
      loadedModel = model;
      return model;
    } catch (error) {
      failures.push(
        `Carregamento pelo cache HTTP/Service Worker (${MODEL_URL}): ${describeError(error)}`,
      );
    }

    const message = `O modelo não pôde ser carregado. ${failures.join(' | ')}`;
    console.error(message);
    throw new Error(message);
  })();

  const pendingModel = modelPromise;
  return pendingModel.catch((error: unknown) => {
    modelPromise = null;
    throw error;
  });
}

export async function preloadPestModel(): Promise<void> {
  await loadModel();
}

export async function predictPest(
  imageElement: HTMLImageElement | HTMLCanvasElement
): Promise<{ pest_class: string; confidence: number }> {

  await tf.ready();
  const loadedModel = await loadModel();

  let input: tf.Tensor | null = null;
  let predictionTensors: tf.Tensor[] = [];

  try {
    input = tf.tidy(() =>
      tf.browser.fromPixels(imageElement)
        .resizeNearestNeighbor([224, 224])
        .toFloat()
        .div(255)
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