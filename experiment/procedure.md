1. Open the Simulation tab with the default settings (Array Sum, Threads = 2, Cores = 2, Items = 8, Safe (Private), pthread_join = ON) and click Run. Use the Speed slider or Pause button anytime, and check Result = 80 / 80.
2. Set Threads to 4 and run with Cores = 1, 2, 3, and 4. Check Timeline, State Trace, and 1-Core vs Multicore to compare 1-Core (T1), Multicore (TC), and Speedup.
3. Change Update Mode to Unsafe (Race) and click Run to see red race dots on Timeline and lost values in Result.
4. Change Interleaving to Manual (keeping Unsafe (Race)). Click Main: create(T1) and Main: create(T2), click T1: Read and T2: Read (both read 0), then click T1: Write and T2: Write to trigger a lost update, and click Finish.
5. Change pthread_join to OFF (Skip) and click Run to see Main exit early before workers finish. Optionally switch Type to Counter (counter++) to repeat with +1 increments.

| Control | Values to Try | What to Observe |
| :--- | :--- | :--- |
| Workload Type | Array Sum (+10) vs. Counter (counter++) | Expected 80 (+10 per item) versus Expected 8 (+1 per step) |
| Threads & Cores | 1, 2, 3, 4 | 1-Core (T1) vs. Multicore (TC) and Speedup = T1 / TC |
| Update Mode | Safe (Private) vs. Unsafe (Race) | Exact result from private Stacks versus lost updates on shared memory |
| pthread_join | ON (Wait) vs. OFF (Skip) | Main waiting in WAIT state versus early exit with incomplete result |
| Interleaving, Speed & Pause | Auto (Speed / Pause) vs. Manual | Slowing or pausing live execution versus manually stepping each thread |
