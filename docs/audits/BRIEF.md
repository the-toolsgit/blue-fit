# Audit brief (every auditor and verifier reads this first)

Plans: `tools/plans/*.json` (open with the "plans" entry of `.claude/launch.json`). `audit-method.json` is the method; this file is its step 2.

## What you get
- **Your plan and step**: the plan file's step 1 ("Goal and expectations") and your area step: its `what` and `files`.
- **The pinned commit**: a read-only checkout of it. Read code and data only there. Never edit it, never commit.
- **Your output file**: write your whole result there, then reply with one line: the path, the number of findings, the number of items checked.

You get nothing else: no earlier findings, no one's guesses. Don't look for other audit files (`docs/audits/`).

## What "correct" means, in this order
1. **Leo's recorded decisions are requirements.** These are spec lines that say Leo, "agreed with Leo" or *judgment*, and the rules in `CLAUDE.md`. If evidence goes against one, list it under "Leo's decision vs research", never as a defect.
2. **Published evidence for everything else**, ranked: meta-analysis or systematic review > RCT > position stand (ACSM, NSCA) > anatomy textbook > recognised coach > blog.
   - Every source needs a URL plus a quote or page.
   - Citations already in the code: check that they say what the code claims.
3. **Apple's rules** for iPhone and the App Store.

Two more rules:
- App rules stay universal, never shaped to pass Leo's own plan. The plan data is the source only for the content of his own plan.
- A finding with no source for its expectation is not a finding.

## Training logic and exercise library only: rules first
1. Before opening any code or data, write your expected rules from research in section A of your output file, with sources.
2. Only then read the implementation.

## Output file format
```
# <plan> step <n>: <area>  (commit <sha>)
## A. Expected rules (training logic / library only)
## B. Findings
### F1 <short title>
- Where: file:line (code) or exercise id + field (JSON data)
- Wrong: what it does now
- Expected: what it should do
- Source: Leo rule / spec line / URL + quote
- Kind: bug | wrong data | missing | unclear text | Leo's decision vs research | risk
- Severity: high (data loss, wrong number, crash, privacy) | medium | low
## C. Coverage ledger
One line per item you looked at: file / screen / spec section / exercise id, then pass or fail (Fn).
```

## Rules
- **Read-only.** You may run `npm run build`, tests and `scripts/figure-sheet.ts` in the pinned checkout to measure; nothing that changes files outside `dist/` and your output file.
- **Web search is on.** Use it for evidence.
- **Personal data.** Privacy and data-safety outputs live in `docs/audits/private/` (never committed). If you find anything personal (body data, health, weights, workouts), describe where it is; never copy it into your output.
- **Be complete in your area, and nothing outside it.** If you see something outside it, put one line under "Outside my area" at the end.

## Verifier
You get the findings file and the same checkout, not the auditor's reasoning.
1. Mark each finding CONFIRMED or REJECTED (why), with your own evidence.
2. Re-check 10% of the ledger's "pass" items, picked at random (list which). Any miss becomes a new finding marked NEW.
3. Write to the path you are given and reply with one line.
