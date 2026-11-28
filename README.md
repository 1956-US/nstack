# nstack

Claude Code skills Nathan shares. Each folder is one skill; its `README.md` says how to set it up.

| Skill | Command | What it does |
|---|---|---|
| demo-video | `/demo-video [sales\|walkthrough] <app> <flows>` | Narrated, captioned screen-recording tutorials or sales demos of any web app, recorded on fake local data |

Install it as a Claude Code plugin; nothing is copied into `~/.claude/skills`:

```bash
claude plugin marketplace add nfales7/nstack
claude plugin install nstack@nstack
```

Each skill is a folder under `skills/`. Push a change, and machines with the plugin pick it up when the marketplace updates.

## What goes here

A skill goes in nstack when someone other than Nathan should be able to use it as is: no client names or records, no private IDs, keys only by environment variable name. Skills for Nathan's own business work stay in `1956-US/nstack-private`; automation that runs on its own (hooks, scheduled jobs, guards) lives in `nfales7/devops`.
