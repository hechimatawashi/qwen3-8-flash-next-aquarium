# Experiment boundary

## Artifact lifecycle

The public demo belongs to the **post-review repair** lifecycle, not the intervention-free scored-run lifecycle.

- Original scored run: no human source edits during execution.
- Post-review prompt: human feedback identified fish appearance and viewport/UI concerns.
- Model repair: Qwen revised the saved fish/UI implementation.
- Orchestrator repair: after Qwen selected a minimal camera mapping fix, the orchestrator applied the one-line `x/y/z` to `px/py/pz` mapping change used by the existing tween contract.
- Human playtest: live mouse input against this repaired version.
- Public demo: the same repaired product source, rebuilt for a GitHub Pages subpath using `--base=./`.

## Evidence boundaries

The live demo proves only that the published static artifact can load and accept the interactions verified in the release QA. It does not convert post-review verification into evidence about the original scored run.

The public repository does not include private prompts, session IDs, private paths, credentials, chain-of-thought, or internal telemetry.

## Deployment identity

- Model: `Qwen3.8-Flash-Next-UD-Q4_K_XL`
- Runtime alias: `Qwen3.8-Flash-Next-UD-Q4_K_XL-hermes-native-main-245760`
- Vision projector: Unsloth `mmproj-F16.gguf`
- Projector revision: `83cadfda58d30be06c110518208d1bb918b33f10`
- Projector SHA-256: `1f7b7f0b984cf065c604360c29c8098362ed61b290db0ff12c6f360bb1a8a980`
- llama.cpp commit: `e70802a01f03f0ed31a26338a5664796f3824371`
- llama.cpp build: `b10664-e70802a01`
- Context: 245,760 tokens

The earlier published aquarium video used a separate AtomicChat Vision projector deployment. Its AtomicChat labeling remains correct.
