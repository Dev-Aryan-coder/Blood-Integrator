import { readFile } from 'node:fs/promises';

/**
 * Load and validate a pure WebAssembly module once at startup.
 * Refuses unexpected host imports by default and verifies required exports.
 *
 * @param {string} wasmPath Path to the .wasm file.
 * @param {{ requiredExports?: string[], allowImports?: boolean, imports?: WebAssembly.Imports }} [options]
 * @returns {Promise<WebAssembly.Exports>}
 */
export async function loadWasmKernel(wasmPath, options = {}) {
  if (!wasmPath || typeof wasmPath !== 'string') {
    throw new Error('wasmPath must be a non-empty string.');
  }
  const requiredExports = options.requiredExports ?? [];
  const allowImports = Boolean(options.allowImports);
  const imports = options.imports ?? {};

  const bytes = await readFile(wasmPath);
  const module = await WebAssembly.compile(bytes);
  const declaredImports = WebAssembly.Module.imports(module);

  if (!allowImports && declaredImports.length > 0) {
    const names = declaredImports.map((i) => `${i.module}.${i.name}`).join(', ');
    throw new Error(`Wasm module unexpectedly requires host imports: ${names}`);
  }

  const instance = await WebAssembly.instantiate(module, imports);
  for (const name of requiredExports) {
    if (!(name in instance.exports)) {
      throw new Error(`Wasm module is missing required export "${name}".`);
    }
  }
  return instance.exports;
}
