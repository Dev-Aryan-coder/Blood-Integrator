// Runs the Blood program on a small sample: node try-sidecar.mjs [program] [args...]
import { fileURLToPath } from 'node:url';
import { runSidecar } from './call-sidecar.mjs';

const [program = fileURLToPath(new URL('./bin/blood-wordcount', import.meta.url)), ...args] = process.argv.slice(2);
const output = await runSidecar(program, args, { input: 'hello world\nsecond line\n' });
console.log(output.trim());
