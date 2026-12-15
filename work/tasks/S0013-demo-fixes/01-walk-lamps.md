# 01: Walk lamps and walkers agree

**What to build:** At every signalled zebra the walk lamp turns green when the cars of that arm stop and people cross only then. Nobody
starts at red; someone caught by the change finishes. Cars with green are never held by people who started at red. First on Juzna trieda
and Terasa (the developer's recording: Terasa, the zebras at the tram junction by Galeria), then every plot.

**Blocked by:** None (can start immediately)

**Type:** fix
**Status:** ready-for-agent
**Model:** opus (traffic and signals, as in S0007)

- [ ] The cause is named: where the lamp and the walkers use different rules (lamp state, `walkOpen`, the hold of the turning cars, the wide-walk rule of S0007 08)
- [ ] A test steps signals and walkers over many cycles on every plot: no walker leaves the kerb at red; every lamp shows green in every cycle in which its walkers may go
- [ ] The browser soak counts walkers that start at red (new counter, must be 0) on all plots, seeds 1-3, High and Low, with all other counters 0
- [ ] Shots of the junctions from the recording at walk green and at red, looked at
- [ ] `npm test` green, `check.mjs all` PASS High and Low (the known `flicker shadow ground` line on Low aside)
