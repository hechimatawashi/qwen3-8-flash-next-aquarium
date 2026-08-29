# LUMEN — Living Aquarium

> A playable Three.js aquarium from a local Qwen3.8-Flash-Next agent experiment, published in the same post-review state shown in the follow-up human-playtest video.

[Play the live demo](https://hechimatawashi.github.io/qwen3-8-flash-next-aquarium/)

![LUMEN aquarium](media/aquarium.png)

## What this repository is

This repository publishes a playable browser artifact from an AI-agent experiment. The model was asked to design and implement an atmospheric 3D aquarium in a fresh Vite/Three.js workspace. It created the tank, fish, lighting, decoration system, camera, feeding interaction, and interface.

This is **not** the untouched end state of the intervention-free scored run. It is the later post-review version used for the follow-up human playtest:

1. The scored run produced the original aquarium artifact without human source edits during the run.
2. After human visual review, Qwen made a separate round of fish/UI repairs.
3. A later camera-reset defect was repaired by the orchestrator with one model-selected mapping change: the default camera position was passed through the existing `px/py/pz` tween keys.
4. The build and browser interaction checks were rerun against that repaired source.

The public demo preserves that post-review state rather than polishing the fish or redesigning the interface further.

## Run configuration for this follow-up

- Model artifact: `Qwen3.8-Flash-Next-UD-Q4_K_XL`
- Vision projector: Unsloth `mmproj-F16.gguf`
- Projector revision: `83cadfda58d30be06c110518208d1bb918b33f10`
- Runtime: llama.cpp master build `b10664-e70802a01`
- Context: 245,760 tokens
- Hardware: 3× RTX 3090 + 1× RTX 4090

This is separate from the earlier published aquarium video deployment, which correctly used an AtomicChat Vision projector.

## Play

The demo is designed primarily for a desktop browser with a mouse.

- Drag the aquarium: orbit the camera
- Scroll: zoom
- Fish chips: add a fish; right-click a fish chip to remove one
- **Place**: reveal decoration choices, choose one, then click in the tank
- **Feed**: enter feeding mode, then click the water
- **Remove**: click a fish or ornament to remove it
- **Observe**: return to camera interaction
- **View**: reset the camera
- **New tank**: restock the scene with a fresh aquascape

## Verified scope

Post-review browser QA confirmed:

- production build succeeds;
- 14 fish initialize;
- the main HUD controls are visible;
- Feed accepts a real water click;
- Place exposes seven decoration choices;
- Observe and View accept clicks;
- View and New tank retain finite camera coordinates;
- New tank retains 14 fish;
- no application JavaScript exception was observed in that QA pass.

Move and Rotate were not independently verified. This demo also does not establish long-duration stability, collision avoidance, memory-leak absence, or a general claim about language models.

## Known visual findings

- The fish contain recognizable fish-like parts, but their spatial and structural relationship can be difficult to read as a convincing fish at close range.
- At smaller viewports, transient instruction text can overlap the fish-species chip row.
- The water is visibly speckled.
- The JavaScript bundle triggers Vite's existing warning for a chunk larger than 500 kB.

These findings are intentionally retained because they are central to the follow-up experiment.

## Run locally

```bash
npm ci
npm run dev
```

Production build:

```bash
npm run build
npm run preview
```

GitHub Pages builds the same source with a relative base:

```bash
npm run build -- --base=./
```

## Source and publisher additions

`POST_REVIEW_ARTIFACT_MANIFEST.json` records SHA-256 hashes for the published source files and distinguishes the model/post-review product source from publisher additions.

Publisher additions include this README, experiment notes, license and notices, screenshot, manifest, and GitHub Pages workflow. They do not alter the aquarium’s product source.

## 日本語概要

このリポジトリは、ローカルの`Qwen3.8-Flash-Next-UD-Q4_K_XL`へ制作を任せた3D水槽を、ブラウザで実際に操作できる形で公開したものです。

公開版は、介入なしのscored run終了時そのものではなく、その後にQwenが魚とUIを修正し、さらにカメラリセットの不具合へモデルが選んだ最小修正を外側のオーケストレーターが適用したpost-review版です。動画内の人間プレイテストと同じ境界の成果物です。

遠目では水槽全体、照明、装飾、UI、魚群がまとまって見えます。一方、魚へ寄ると、目・胴体・尾・ヒレらしき部品同士の関係が魚として読み取りにくくなります。この違和感は隠さず、そのまま残しています。

## License

Repository code is released under the [MIT License](LICENSE). Third-party packages retain their own licenses; see [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

The software is provided as-is, without warranty.
