#!/usr/bin/env python3
"""Checks every text in listing.md against the length limit written on its code block (```text max=N [each])."""
import re, sys, pathlib
src = pathlib.Path(__file__).with_name('listing.md').read_text(encoding='utf-8')
bad = 0
for m in re.finditer(r'```text max=(\d+)( each)?\n(.*?)\n```', src, re.S):
    limit, each, body = int(m.group(1)), m.group(2), m.group(3)
    for part in (body.split('\n') if each else [body]):
        n = len(part); ok = n <= limit; bad += not ok
        print(f"{'ok ' if ok else 'TOO LONG'} {n:5d}/{limit:<5d} {part.splitlines()[0][:60]}")
sys.exit(1 if bad else 0)
