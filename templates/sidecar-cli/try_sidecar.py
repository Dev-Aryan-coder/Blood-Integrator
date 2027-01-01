"""Runs the Blood program on a small sample: python try_sidecar.py [program] [args...]"""

import sys
from pathlib import Path

from call_sidecar import run_sidecar

program = sys.argv[1] if len(sys.argv) > 1 else str(Path(__file__).resolve().parent / "bin" / "blood-wordcount")
print(run_sidecar(program, sys.argv[2:], input_text="hello world\nsecond line\n").strip())
