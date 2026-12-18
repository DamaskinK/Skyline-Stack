# S0012: Christmas Kosice

**Type:** feature (size L)
**Status:** approved (developer, 2026-12-18)
**Triage:** ready-for-agent
**Source:** docs/BRIEF.md S0012, changed by the developer on 2026-12-18. Branch `s/S0012-christmas-kosice` from `main` 1910a4a.

## Problem Statement

S0013 made the Christmas theme (snowy city, market, skaters, frozen fountain, On/Off setting applied by reload). What is still missing:

- After the story's epilogue the game simply ends; there is nothing more to play for a player who finished it.
- Tile roofs stay orange in the snow; the streets have no garlands; the hot-air balloon flies over a winter city.
- There is no holiday music.
- With Christmas on, Fero greets the player and leaves, then comes back for the tutorial: two dialogues in a row.

## Decisions (developer, 2026-12-18)

- **The setting stays.** Christmas On/Off in the settings keeps working as now, for the normal game.
- **Christmas Kosice campaign.** After the epilogue a second campaign opens: the same five plots in the Christmas theme (forced on, whatever
  the setting), harder: more floors per plot than in the normal campaign and stricter stars. Own progress in the save, own entry in the
  menu (locked with a short hint until the epilogue is seen). The normal campaign is unchanged.
- **Christmas stories.** Fero has his own lines for this campaign: a prologue, a 2-5 line briefing per plot with a true fact about Christmas
  or New Year in that place or in Kosice, and an epilogue on New Year's Eve with fireworks. Facts need a source in the ticket. Lines are
  written in English by the main session and approved by the developer before they ship.
- **One Fero.** When Christmas is on, his greeting and the tutorial are one dialogue; in the Christmas campaign his greeting is part of its
  prologue.
- **Look:** snow on tile roofs, garlands over the main streets, a sleigh with Santa and reindeer instead of the hot-air balloon.
- **Music:** 2-3 CC0 holiday tracks (download approved by the developer on 2026-12-18), listed in `CREDITS.md`, played in the Christmas
  campaign and when the theme is on.

## Budget

High at most +20 draw calls, Low at most +5. Music files together at most 6 MB (ogg/mp3, loaded only when needed).

## Out of Scope

New plots or cities, new block types, changing the normal campaign.
