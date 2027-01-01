// Runs the Blood Wasm sample: node try-wasm.mjs [text]
import { fileURLToPath } from 'node:url';
import { loadWasmKernel } from './load-wasm.mjs';

const kernel = await loadWasmKernel(fileURLToPath(new URL('./bin/blood-checksum.wasm', import.meta.url)), {
  requiredExports: ['memory', 'fnv1a_32', 'blood_alloc', 'blood_free'],
});
if (kernel.__wasm_call_ctors) kernel.__wasm_call_ctors();

const input = new TextEncoder().encode(process.argv[2] ?? 'foobar');
const ptr = kernel.blood_alloc(input.length, 16) >>> 0;
if (!ptr) throw new Error('blood_alloc failed');
try {
  new Uint8Array(kernel.memory.buffer, ptr, input.length).set(input);
  console.log(kernel.fnv1a_32(ptr, input.length) >>> 0);
} finally {
  kernel.blood_free(ptr, input.length);
}
