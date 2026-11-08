#!/usr/bin/env python3
"""Remove em/en dashes from site copy (src/ + prisma schema comments).
Rules:
  - '?? '—'' / '|| '—''        -> 'not set'        (placeholder values)
  - '—:—'                      -> '--:--'          (clock placeholder)
  - 'Cortex Pro — monthly|annual' -> 'Cortex Pro monthly|annual'
  - ' — <month/day/time>'      -> ': '             (titles before a date read better with colon)
  - specific phrase fixes (appositives, list intros, JSX dash prefixes)
  - default ' — '              -> ', '
  - trailing ' —' at EOL/ */   -> dropped
  - en dash: digit–digit -> digit-digit (plain hyphen); ' – ' -> ' - '
Logs every change to /tmp/dash-changes.txt for review.
"""
import os, re

ROOTS = ['/home/z/my-project/src', '/home/z/my-project/prisma']
EM, EN = '\u2014', '\u2013'
LOG = open('/tmp/dash-changes.txt', 'w', encoding='utf-8')
stats = {}

SPECIFIC = [
    # list intro: colon reads better than comma before an enumerated list
    ('components/landing/features.tsx', 'AI world \u2014 labs', 'AI world: labs'),
    # JSX dash prefixes -> middle dot (matches the app's existing separator)
    ('components/views/news.tsx', '\u2014 {a.summary', '\u00b7 {a.summary'),
    ('components/views/plans.tsx', '\u2014 appear only on the days', '\u00b7 appear only on the days'),
    # appositives -> parentheses / commas
    ('app/terms/page.tsx', 'and \u2014 very rarely \u2014', 'and, very rarely,'),
    ('app/privacy/page.tsx', 'email \u2014 verification codes, password resets \u2014 and',
     'email (verification codes, password resets) and'),
    ('components/views/reader.tsx', '\u2014 one passage, one question \u2014', '(one passage, one question)'),
]

MONTHS = r'(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*'
DAYS = r'(?:Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday|Mon|Tue|Tues|Wed|Wednes|Thur|Thurs|Fri|Sat|Satur|Sun)'
TIME = r'\d{1,2}:\d{2}'
DATEISH = re.compile(rf' \u2014 (?=(?:{MONTHS}|{DAYS}|{TIME})\b)')

def fix(line: str):
    orig = line
    # en dash first
    line = re.sub(r'(\d)\u2013(\d)', r'\1-\2', line)          # 20–30 -> 20-30
    line = line.replace(f' {EN} ', ' - ')                     # week pager ranges
    line = line.replace(EN, '-')                              # any leftover en dash
    # placeholder values
    line = line.replace("?? '\u2014'", "?? 'not set'").replace("|| '\u2014'", "|| 'not set'")
    line = line.replace("'\u2014:\u2014'", "'--:--'")
    # plan names
    line = line.replace('Cortex Pro \u2014 monthly', 'Cortex Pro monthly')
    line = line.replace('Cortex Pro \u2014 annual', 'Cortex Pro annual')
    # specific phrases
    for f, old, new in SPECIFIC:
        if old in line:
            line = line.replace(old, new)
    # title before a date/time -> colon
    line = DATEISH.sub(': ', line)
    # default spaced em dash
    line = line.replace(f' {EM} ', ', ')
    # trailing em dash at end of comment / line
    line = re.sub(rf' {EM}(?=\s*(?:\*/|$))', '', line)
    # any leftover unspaced em dash (should be none, but be safe)
    if EM in line:
        line = line.replace(EM, ',')
    if line != orig:
        LOG.write(f'{orig}~~~{line}\n')
    return line

for root in ROOTS:
    for dp, dn, fn in os.walk(root):
        for f in fn:
            if not f.endswith(('.ts', '.tsx', '.css', '.prisma')):
                continue
            p = os.path.join(dp, f)
            with open(p, encoding='utf-8') as fh:
                lines = fh.readlines()
            changed = 0
            for i, ln in enumerate(lines):
                if EM in ln or EN in ln:
                    new = fix(ln)
                    if new != ln:
                        lines[i] = new
                        changed += 1
            if changed:
                with open(p, 'w', encoding='utf-8') as fh:
                    fh.writelines(lines)
                stats[p.replace('/home/z/my-project/', '')] = changed

LOG.close()
print(f'{len(stats)} files changed, {sum(stats.values())} lines')
for k, v in sorted(stats.items(), key=lambda x: -x[1])[:25]:
    print(f'{v:4d}  {k}')
