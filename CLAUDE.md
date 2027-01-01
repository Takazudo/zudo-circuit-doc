@AGENTS.md

# Claude Code specifics

Everything shared lives in [AGENTS.md](./AGENTS.md); add only Claude Code-specific items here.

## Skills

Invoke the repo workflows as `/l-release`, `/l-release-audit`, `/l-release-recover`, `/l-zudo-bump` and `/l-deps-bump`. `/l-make-release` remains as a compatibility alias of `/l-release` and keeps its arguments. The `.claude/skills/` entries are generated; edit `.agents/skills/` instead.

## Heavy runs

On the owner's machine, heavy or port-based commands go through the shared queue/memory gate:

```
bash $HOME/.claude/scripts/heavy-guard.sh -- <command>
```

Exit 75 means machine contention — retry later, it is not a test failure. When the script is absent (for example in a cloud session), run the command directly.
