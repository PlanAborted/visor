# Third-party notices

visor is under the MIT licence in [LICENSE](LICENSE). Some of its files copy or adapt work by others, under the
licences below.

## mattpocock/skills

Source: <https://github.com/mattpocock/skills>, MIT licence, Copyright (c) 2026 Matt Pocock. The licence text is in
[bb-plugin-visor/skills/grilling/LICENSE](bb-plugin-visor/skills/grilling/LICENSE).

| File in visor | What it takes |
|---|---|
| [bb-plugin-visor/skills/grilling/SKILL.md](bb-plugin-visor/skills/grilling/SKILL.md) | The `grilling` skill, copied unchanged ([VENDORED.md](bb-plugin-visor/skills/grilling/VENDORED.md) names the commit) |
| [claude/skills/grill-me/SKILL.md](claude/skills/grill-me/SKILL.md) | The `grill-me` skill, with a closing section of visor's own |
| [claude/CONTEXT-FORMAT.md](claude/CONTEXT-FORMAT.md) | The format of a `CONTEXT.md` file, adapted |

## multica-ai/andrej-karpathy-skills

Source: <https://github.com/multica-ai/andrej-karpathy-skills> (forrestchang/andrej-karpathy-skills until it moved), by forrestchang, MIT licence (its README and its
plugin manifest, at commit 2c60614).

| File in visor | What it takes |
|---|---|
| [claude/rules/working-rules.md](claude/rules/working-rules.md) | The headings and lead lines of sections 1 to 4, the guidelines against common LLM coding mistakes |

## bb's plugin registry

Source: <https://github.com/get-bb/bb>, MIT licence. [bb-plugin-visor/components.json](bb-plugin-visor/components.json)
names the registry.

| File in visor | What it takes |
|---|---|
| [bb-plugin-visor/components/ui/](bb-plugin-visor/components/ui/) and [bb-plugin-visor/lib/utils.ts](bb-plugin-visor/lib/utils.ts) | The base controls and their helper, which start from the registry's |

## Colour palettes

| File in visor | Palette | Licence |
|---|---|---|
| [theme/catppuccin-vivid/theme.css](theme/catppuccin-vivid/theme.css) | [Catppuccin](https://github.com/catppuccin/catppuccin) Mocha and Latte | MIT |
| [theme/tokyonight/theme.css](theme/tokyonight/theme.css) | [Tokyo Night](https://github.com/folke/tokyonight.nvim) Night and Day | Apache 2.0 |
