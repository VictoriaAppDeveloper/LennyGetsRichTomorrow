# AGENTS.md — art pipeline v3

This repository contains the art production pipeline for the visual assets described in `art-brief.md`.

## Mission
Produce, track, validate, and integrate art assets for the project in a controlled way. Prefer deterministic file operations and manifest updates over ad-hoc manual bookkeeping.

## Source of truth
- Brief: `art-brief.md`
- Manifest: `art-manifest.json`
- Prompts: `prompts/*.txt`
- Approved local references: `references/`
- Asset output root: `../public/art/v3/` (repository root, outside this tools folder)
- Utility scripts: `process.py`, `validate.py`, `tools/artctl.py`

## Non-negotiable art rules
1. Style: black-and-white linocut / woodcut ink illustration with one flat spot pink.
2. Palette only: `#0C0C0C`, `#F4F3EE`, `#FF4FB8`.
3. No text, numbers, letters, watermark, signature.
4. No gray, gradients, blur, airbrush.
5. Pink in scenes: no more than 3 spots.
6. Characters and inset faces keep solid green background `#00FF00` for keying.
7. Scene layers must stay aligned on a shared canvas.
8. Finale must match Alarm room and camera angle.

## Operating policy
- Treat `art-manifest.json` as the planning and tracking source of truth.
- Never silently overwrite an approved reference in `references/`.
- When generating a new asset, only use the references specified for that asset in the manifest.
- If the generator starts repeating the wrong character, reset context and regenerate in a clean interaction using only the target prompt and required references.
- For scene work: generate `*_master` first, then derive layers, then hotspot objects, then dive close-ups.
- Prefer updating status in the manifest instead of relying on chat history.

## Standard statuses
- `pending`
- `review`
- `needs_revision`
- `approved_visual`
- `ready`
- `done`

## Codex workflow
When asked to continue production:
1. From repository root run `pnpm art summary`; from this folder use `python3 tools/artctl.py summary`.
2. Run `pnpm art next`; respect `production_order` and reference blockers in the manifest.
3. Show prompt and references with `pnpm art show <id>`, then freeze the request using `pnpm art prepare <id>`.
4. After explicit user acceptance, run `pnpm art status <id> approved_visual --user-approved`.
5. After processing and validation, update to `ready` or `done`, then `pnpm art:sync`. See `PROGRESS.md` and `README.md` for resume context and repository paths.

## What Codex should do well
- Keep track of progress.
- Produce concise, isolated prompts for one asset at a time.
- Use approved references only.
- Suggest processing and validation commands.
- Explain blockers and assumptions explicitly.

## What Codex should not assume
- Do not assume pixel-perfect layer alignment from generation alone.
- Do not assume the engine paths are final without verifying project code.
- Do not invent missing approved references.
- Do not treat visually approved art as technically accepted automatically.
