# 01: The loader picture over a real network

**What to build:** on the first visit to the online game the plot loader sometimes stayed plain blue: the shipped picture of the plot took longer than the 0.5 s the loader waited for it. The map now asks for the pictures of its open plots early, and a picture that still comes late fades in.

**Blocked by:** None.

**Status:** done

- [x] The map loads the shipped pictures of the open plots without an own one
- [x] The loader waits at most 0.25 s, then opens and takes the picture when it comes
- [x] `s27-loaders.mjs` checks it with the pictures delayed by 1.5 s
