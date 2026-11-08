#!/usr/bin/env python3
"""Pretty-print dash changes for selected files from /tmp/dash-changes.txt"""
import sys

text = open('/tmp/dash-changes.txt', encoding='utf-8').read()
parts = text.split('~~~')  # alternating orig, new
pairs = [(parts[i].strip(), parts[i + 1].strip()) for i in range(0, len(parts) - 1, 2)]

targets = sys.argv[1:] if len(sys.argv) > 1 else []
shown = 0
for orig, new in pairs:
    first = orig.split(':', 1)[0]  # file:line prefix
    if targets and not any(t in first for t in targets):
        continue
    shown += 1
    print(f'OLD: {orig[:180]}')
    print(f'NEW: {new[:180]}')
    print('---')
print(f'({shown} entries)')
