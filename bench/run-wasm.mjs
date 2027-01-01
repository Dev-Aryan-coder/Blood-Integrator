import { performance } from 'node:perf_hooks';
import os from 'node:os';
import { loadWasmKernel } from '../templates/wasm-kernel/load-wasm.mjs';

const wasmPath = process.argv[2];
if (!wasmPath) {
  console.error('Usage: node bench/run-wasm.mjs <path-to-blood-checksum.wasm>');
  process.exit(2);
}

const sizeBytes = 4 * 1024 * 1024;
const data = new Uint8Array(sizeBytes);
let s = 0x12345678;
for (let i = 0; i < sizeBytes; i += 1) {
  s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
  data[i] = (s >>> 24) & 0xff;
}

function jsFnv1a32(bytes) {
  let hash = 2166136261 >>> 0;
  for (let i = 0; i < bytes.length; i += 1) {
    hash ^= bytes[i];
    hash = Math.imul(hash, 16777619) >>> 0;
  }
  return hash >>> 0;
}

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

const tLoad0 = performance.now();
const e = await loadWasmKernel(wasmPath, {
  requiredExports: ['memory', 'fnv1a_32', 'blood_alloc', 'blood_free'],
});
if (e.__wasm_call_ctors) e.__wasm_call_ctors();
const loadMs = performance.now() - tLoad0;

const expected = jsFnv1a32(data);

function wasmWithCopy() {
  const ptr = e.blood_alloc(data.length, 16) >>> 0;
  if (!ptr) throw new Error('blood_alloc failed');
  new Uint8Array(e.memory.buffer, ptr, data.length).set(data);
  const res = e.fnv1a_32(ptr, data.length) >>> 0;
  e.blood_free(ptr, data.length);
  return res;
}

// Pre-allocated buffer to measure pure kernel speed separately from JS->Wasm copy.
const fixedPtr = e.blood_alloc(data.length, 16) >>> 0;
if (!fixedPtr) throw new Error('blood_alloc failed');
new Uint8Array(e.memory.buffer, fixedPtr, data.length).set(data);
function wasmKernelOnly() {
  return e.fnv1a_32(fixedPtr, data.length) >>> 0;
}

// Warmup & checksum gate
if (wasmWithCopy() !== expected) throw new Error('Wasm checksum mismatch (with copy)');
if (wasmKernelOnly() !== expected) throw new Error('Wasm checksum mismatch (kernel only)');

const runs = 15;
function measure(label, fn) {
  const times = [];
  for (let i = 0; i < runs; i += 1) {
    const t0 = performance.now();
    const got = fn();
    const t1 = performance.now();
    if (got !== expected) throw new Error(`${label} checksum mismatch`);
    times.push(t1 - t0);
  }
  const med = median(times);
  console.log(`  ${label.padEnd(34)} median=${med.toFixed(2).padStart(7)} ms  min=${Math.min(...times).toFixed(2).padStart(7)} ms  max=${Math.max(...times).toFixed(2).padStart(7)} ms  (n=${runs})`);
  return med;
}

console.log('=== BENCHMARK B: 4 MB FNV-1a 32-bit (Node.js vs Blood Wasm) ===');
console.log(`Date (UTC): ${new Date().toISOString()}`);
console.log(`Node: ${process.version} | OS: ${os.platform()} ${os.arch()} | CPU: ${os.cpus()[0].model}`);
console.log(`Checksum (both verified): ${expected} | Cold Wasm load: ${loadMs.toFixed(2)} ms`);

const tJs = measure('Node.js pure JS loop', () => jsFnv1a32(data));
const tCopy = measure('Blood Wasm (alloc + copy + free)', wasmWithCopy);
const tKern = measure('Blood Wasm (kernel only)', wasmKernelOnly);

e.blood_free(fixedPtr, data.length);

console.log(`  Ratio (kernel only vs JS): ${tJs / tKern >= 1 ? `${(tJs / tKern).toFixed(2)}x Blood faster` : `${(tKern / tJs).toFixed(2)}x JS faster`}`);
console.log(`  Ratio (incl. copy vs JS):  ${tJs / tCopy >= 1 ? `${(tJs / tCopy).toFixed(2)}x Blood faster` : `${(tCopy / tJs).toFixed(2)}x JS faster`}`);
