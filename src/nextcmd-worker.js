import * as ort from "onnxruntime-web/wasm";
import wasm from "onnxruntime-web/ort-wasm-simd-threaded.wasm?url";
ort.env.wasm.numThreads = 1;
ort.env.wasm.wasmPaths = { wasm: new URL(wasm, self.location.href).href };
let session;
self.onmessage = async ({ data }) => {
  try {
    if (data.model) {
      session = await ort.InferenceSession.create(data.model);
      self.postMessage({ ready: true });
    } else {
      const { scores } = await session.run({ ids: new ort.Tensor("int32", data.ids, [1, 19]) });
      self.postMessage({ scores: scores.data, seq: data.seq });
    }
  } catch { self.postMessage({ failed: true }); }
};
