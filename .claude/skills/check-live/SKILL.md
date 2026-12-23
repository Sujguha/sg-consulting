---
name: check-live
description: Check whether a product is up, and let Otto, the Operations agent, work through a problem or incident.
argument-hint: "[product] [environment] [what someone noticed]"
disable-model-invocation: true
---

Check: $ARGUMENTS

You are the coordinator. `OPS` below means `node .claude/company/ops.mjs`.

1. Run `OPS live <product> [environment]`. It only reads the pages listed in `config.json`.
2. If everything is OK and nobody noticed a problem, say so in two sentences and stop. Mention that the check covers only those pages.
3. If pages are NOT CHECKED, say that this computer could not reach them, that this is not an outage, and which address the owner can open. Do not go around a blocked connection.
4. If a page FAILS or someone noticed a problem, start the `otto` agent with the output, the owner's words, the product's folder and the latest released jobs. Show the owner his report, starting with **Do now**.
5. When the owner agrees that it is an incident, record it, without personal data or secrets:

       OPS incident <<'JSON'
       {"product":"chartwright","environment":"production","title":"...","severity":"high","since":"...","observed":"...","impact":"...","containment":"..."}
       JSON

   Severity is critical, high or low. The fix is a normal job: suggest `/develop <product> <incident id>`.
6. When the owner confirms that it is solved: `OPS resolve <incident id>` with `{"cause":"...","fix":"...","prevention":"...","followUps":["..."]}`.

Records are shared as soon as they are written, and this repository may be public. So never record an open security problem: tell the owner and keep it out of the repository.
