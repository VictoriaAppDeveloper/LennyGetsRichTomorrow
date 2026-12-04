# Skill: art-pipeline

Use this skill when the user asks to continue, review, or organize production of art assets for the v3 project.

## Goal
Make Codex act as the project operator for the art pipeline: choose the next asset, surface the exact prompt and references, update statuses, and keep production consistent.

## Required repository context
- `art-brief.md`
- `art-manifest.json`
- `prompts/`
- `references/`
- `process.py`
- `validate.py`
- `tools/artctl.py`

## Repository integration
All paths in Required repository context are relative to `art-pipeline-v3/`.
Game outputs are relative to the repository root. Read `art-pipeline-v3/PROGRESS.md`
when resuming. Use built-in `image_gen.imagegen`; keep prompt snapshots, declared
references and originals in a versioned run. CLI/API fallback requires user authorization.
Do not silently replace approved images.

## Fast-start checklist
1. Read `AGENTS.md`.
2. From repository root run `pnpm art summary`.
3. Run `pnpm art next` (explicit production order and approved references).
4. Run `pnpm art show <asset_id>`, then `pnpm art prepare <asset_id>`.
5. Use the prompt in `prompts/...` and only the resolved references.
6. Record the result with `pnpm art record <run> <source>`; keep review until explicit user approval.

## Generation discipline
### Characters
- Generate one character at a time.
- For insets, use only the approved base pose reference for that character.
- If the result resembles a different character, reject it and regenerate in a clean interaction.

### Scenes
- Generate the full master scene first.
- Only then derive far/back/mid/near/fore layers.
- For objects, isolate only the named hotspot object in scene coordinates.
- For dive close-ups, generate a new full-frame close-up based on the object reference.

### Visual review checklist
Reject if any of the following is true:
- wrong character silhouette
- wrong clothing category
- too much pink
- any text or numbers
- facial hatching on inset face
- camera angle mismatch for `finale` versus `alarm`
- layer content does not preserve the shared framing

## Suggested commands
```bash
pnpm art summary
pnpm art next
pnpm art show sanya_pose
pnpm art:process sanya_pose path/to/raw.png --candidate
pnpm art:validate
pnpm art status sanya_pose approved_visual --user-approved
pnpm art status sanya_pose ready
```

## User-facing behavior
When reporting back, always include:
- selected asset ID
- status before/after
- prompt file used
- reference files used
- blockers or assumptions

## Notes specific to this project
- The brief mentions ~65 files, but the concrete manifest is smaller; rely on the manifest, not the rough estimate.
- Only 8 unique insets are explicitly defined.
- `sanya_pose` is not yet approved and should remain visually distinct from Gosha.
- `dima_pose` needs revision because the previous attempt drifted from the brief.
