### 1. What is a Thread?

A process is a running program with its own memory. Every C program starts with one `main` thread. That main thread can create helper threads inside the same process so different parts of a task can run together. Think of a process as a kitchen and threads as chefs working in that kitchen: all chefs share the same ingredients on the counter, while each chef keeps track of their own current step.

### 2. Shared Memory vs. Private Thread Memory

In POSIX threads (pthreads), memory is divided into parts that every thread shares and parts that belong privately to each individual thread:

| Memory Part | Shared or Private? | What It Stores in Array Summation |
| :--- | :--- | :--- |
| Code | Shared by all threads | Program functions: `main()` and `worker_sum()` |
| Global Data | Shared by all threads | Input array `A[]` and shared variable `global_sum` |
| Heap | Shared by all threads | Dynamically allocated `results[]` array for partial thread sums |
| Stack | Private to each thread | Each thread's assigned slice `[start..end]` and private variable `my_sum` |
| Registers | Private to each thread | Each thread's current step and temporary CPU register value |

![Shared Code, Global Data, and Heap versus Private Stacks and Registers](images/process-thread-memory.png)

### 3. Thread Creation (pthread_create) and Joining (pthread_join)

- `pthread_create` starts a new worker thread and moves it from `NEW` to `READY` so a CPU core can run it (`RUNNING`).
- `pthread_join` makes `Main` wait (`WAITING`) until the worker thread finishes its work (`DONE`).

If `Main` skips `pthread_join`, `Main` finishes and closes the whole program before the worker threads finish adding their numbers, resulting in a wrong, incomplete sum.

### 4. Array Summation and Shared-Variable Data Races

When an array of $N$ numbers is divided equally among $T$ worker threads, each thread adds $k = N / T$ numbers.

If threads directly update a single shared variable (`global_sum = global_sum + 10` or `counter++`), the CPU performs two steps: (1) Read the shared value into the thread's private Register, and (2) Add and Write the result back to shared memory. If `T1` and `T2` both read `0` at the same time, both write back `10`, so the total becomes `10` instead of `20` (losing `+10`). The simple safe fix is for each thread to accumulate in its private Stack variable (storing its partial result in its own Heap slot) and let `Main` combine them after `pthread_join`.

### 5. Single-Core vs. Multicore Execution and Speedup

On 1 CPU core, threads take turns on the single core in time-slices ($T_1$). On $C$ CPU cores, up to $C$ threads run at the exact same millisecond in parallel ($T_C$), giving Estimated Speedup $S = T_1 / T_C$.
