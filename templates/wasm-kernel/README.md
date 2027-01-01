# WebAssembly Kernel Template

- **Node.js loader:** **tested** (`load-wasm.mjs`).
- **Blood `.wasm` build:** **verified** (`blood-checksum/`) on `blood 0.0.30` + `Ubuntu LLD 18.1.3` (`wasm-ld`, WSL2 Ubuntu 24.04, `2027-01-01`):
  - `blood check`: `ok: check`
  - `blood test`: `passed=1 failed=0` (FNV-1a 32-bit vectors `""`, `"a"`, `"foobar"`)
  - `blood build --target wasm32-unknown-unknown --emit cdylib --release`: **`4.2K`** raw `.wasm` with **zero host imports**
  - Loaded via `load-wasm.mjs` in Node.js: exports `memory`, `__wasm_call_ctors`, `blood_alloc`, `blood_free`, `__blood_last_trap_ptr`, `fnv1a_32`; `fnv1a_32("foobar") >>> 0 === 3214735720`.

### Minimal Node.js call pattern
```js
import { loadWasmKernel } from './load-wasm.mjs';
const e = await loadWasmKernel('blood-checksum.wasm', {
  requiredExports: ['memory', 'fnv1a_32', 'blood_alloc', 'blood_free'],
});
if (e.__wasm_call_ctors) e.__wasm_call_ctors();
const input = Buffer.from('foobar');
const ptr = e.blood_alloc(input.length, 16) >>> 0;
if (!ptr) throw new Error('blood_alloc failed');
new Uint8Array(e.memory.buffer, ptr, input.length).set(input);
const checksum = e.fnv1a_32(ptr, input.length) >>> 0;
e.blood_free(ptr, input.length);
```

See [../../playbooks/03-wasm-kernel.md](../../playbooks/03-wasm-kernel.md).
