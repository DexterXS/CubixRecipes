# Machine processing adapters

## When to use
Create or modify a machine-template, processing recipe, import, or script adapter.

## Required context
Read AGENTS.md, docs/MACHINE_WORKSPACE.md, backend/app/machines/model.py and adapter_registry.py, plus the relevant documentation for the exact Minecraft/mod version. Treat old project examples as historical observations, not current runtime evidence.

## Workflow
1. Separate visual template, typed recipe data, and executable-format adapter. Keep stored recipe values revision-bound; never silently rebind stale recipes.
2. Establish precise API method/argument order/types/optional suffix and units from official source or user-provided exact script. Label documented vs observed. Don't assume every machine accepts energy or time.
3. Add a registry operation and focused positive/negative tests. Reject ambiguous removal, wildcard/NBT deletion, arbitrary template execution, and unsupported or missing slot inputs.
4. Any exported item token passes the existing energy-NBT normalization boundary, while non-energy tags are preserved. Custom declarative templates produce only review text until an adapter is independently verified.
5. Keep server scope exact, use revision conflicts and atomic storage; no game or configuration writes from previews. Frontend reuses current NEI and the auth matrix. Unknown/legacy UI is visibly review-only.
6. Verify standalone model and FastAPI permissions, reload, stale revision, exact server isolation, and desktop/mobile UI; test production build without launching a local web server unless the user specifically requests it.
7. Update docs, knowledge tree, changelog, and test evidence. Never commit the user's private source project or generated legacy catalog to the public repository.
