# Flow

**Model a queue, a clinic, a production line or a call centre in the browser, run it, and see where it breaks.**

Flow is a discrete-event simulation app from the [simmodlr](https://simmodlr.app) family. You describe how entities (patients, orders, calls, parts) arrive, wait for resources and move through your process. Flow runs it thousands of times with a seeded random generator and shows you waits, queue lengths, utilisation and bottlenecks, with confidence intervals.

**Try it: https://flow.simmodlr.app/**

![Flow: drawing a model](images/screenshot-draw.jpg)

## What you can do

- **Build a model your way.** Draw it on a canvas, describe it in plain English to the AI assistant, fill in structured forms, or start from a ready-made example. All three ways edit the same model, so you can switch at any time.
- **Ask "what if?"** Change staffing, arrival rates or service times, then compare scenarios side by side, or sweep one or two parameters to find the point where a queue stops coping.
- **Trust the numbers.** Runs use replications, warm-up, confidence intervals and a statistical analyser, so you can tell a real difference from noise. Models can carry their evidence and assumptions, and the engine is checked against queueing-theory results and recorded reference models.
- **Model real operations.** Shift patterns and time-varying arrivals, breakdowns and repairs, balking and reneging, priorities and pre-emption, batching, matching, fork/join, co-seizing several resources, containers and stocks, and splitting into separate routes.
- **Bring your data.** Import CSV data and fit distributions to it.
- **Share it.** Publish a model so that others can open it, run it and try their own inputs in a browser, with nothing to install.
- **Take it with you.** Export any model as a runnable [SimPy](https://simpy.readthedocs.io/) script. Flow's own engine is the only one that runs in the app, and the export warns you about anything the script cannot reproduce.
- **Use your own AI app.** A local MCP server lets Claude Desktop, Claude Code, Cursor and similar apps read, validate, run, trace and edit Flow models. See [`mcp/README.md`](mcp/README.md).

More screenshots: [Explore](images/screenshot-explore.jpg) and [Compare](images/screenshot-compare.jpg).

## How it works

Flow's engine uses the **Three-Phase Method**: Phase A advances the clock, Phase B runs the bound events that are due (arrivals, completions), and Phase C fires every conditional event whose conditions now hold (start a service when a server and an entity are both free). The engine is plain JavaScript in `src/engine/`, with no React or DOM code, and it is deterministic for a given seed. Models run in the browser; Supabase provides sign-in, model storage, settings and run history.

## Documentation

| Read this | If you want to |
|---|---|
| [`docs/quick-start-guide.md`](docs/quick-start-guide.md) | Build and run your first model |
| [`docs/Flow_User_Guide.md`](docs/Flow_User_Guide.md) | Learn every part of the app |
| [`docs/Template Models Guide.md`](docs/Template%20Models%20Guide.md) | Understand the example models |
| [`docs/patterns/`](docs/patterns/) | Copy common modelling patterns |
| [`docs/user/simpy-export.md`](docs/user/simpy-export.md) | Export to SimPy |
| [`mcp/README.md`](mcp/README.md) | Connect an AI app |
| [`docs/Flow_Deploy_Guide.md`](docs/Flow_Deploy_Guide.md) | Put changes live: web app, AI service, database |
| [`docs/Flow_Product_Spec.md`](docs/Flow_Product_Spec.md) | See what Flow does and does not do |
| [`docs/Flow_Engineering_Spec.md`](docs/Flow_Engineering_Spec.md) | Understand the engine, data model and validation rules |
| [`docs/Flow_Specification.md`](docs/Flow_Specification.md) | Find your way around all the docs |
| [`docs/decisions/`](docs/decisions/) | Read the architectural decision records |

## Run it yourself

You need Node.js 20.

```bash
npm install
```

Create `.env.local` with your Supabase project's browser credentials:

```text
VITE_SUPABASE_URL=https://your-project-ref.supabase.co
VITE_SUPABASE_ANON_KEY=your-anon-key
```

```bash
npm run dev       # development server
npm run build     # production build
npm run preview   # preview the production build
```

### Tests

```bash
npm test                # fast tier: unit and UI tests (1-2 minutes)
npm run test:soak       # full simulations, replications, analytical benchmarks
npm run test:all        # everything, as CI runs it
npm run test:quick      # only tests related to uncommitted changes
npm run test:reference  # opt-in reference models (reference-models/README.md)
npm run typecheck
```

## Contributing

Read [`AGENTS.md`](AGENTS.md) first. It is the architectural contract. The main rules:

- Extend or fix in place; do not rewrite working components from scratch.
- Keep `src/engine/` pure JavaScript with no React or DOM access.
- Keep Supabase access inside `src/db/models.js` or `src/db/supabase.js`.
- Use structured pickers and the Predicate Builder for modelling logic. No free-text logic fields, no `eval` or `new Function`, and no LLM API keys in the browser.
- Use the seeded random generator in engine code, never `Math.random()`.
- One canonical `model_json` is shared by all authoring modes.
- Do not add dependencies without documenting the decision.

Flow is in beta (version 0.9.0), so expect rough edges. Feedback is welcome through the app's feedback form or GitHub issues.

## Macro Vocabulary

flow supports 24 macros across B-Events and C-Events (the `MACROS` array in `src/engine/macros.js` is the authoritative list):

| Macro | Phase | Purpose |
|---|---|---|
| `ARRIVE` | B-Event | Creates entity, places in queue, schedules next arrival |
| `ASSIGN` | C-Event | Seizes resource for entity, schedules completion. `ASSIGN(Queue, ServerType, PREEMPT[, …])` also takes a server from a lower-ranked job when none is idle (preemptive priority) |
| `COMPLETE` | B-Event | Releases resource, records stats, entity departs |
| `RELEASE` | B-Event | Frees resource and routes entity to another queue |
| `RENEGE` | B-Event | Removes waiting entity from queue on timeout (abandonment) |
| `RENEGE_OLDEST` | B-Event | Removes the oldest waiting entity of a given type from queue |
| `BATCH` | C-Event | Accumulates N entities into one batch |
| `UNBATCH` | B-Event | Restores children from parent batch |
| `PREEMPT` | C-Event | Interrupts busy server; re-queues entity with remaining service (its original completion never fires) |
| `FAIL` | B-Event | Sets matching servers to failed status |
| `REPAIR` | B-Event | Restores failed servers to idle |
| `SPLIT` | B/C-Event | Creates N-1 clones of context entity |
| `COSEIZE` | C-Event | Atomically seizes multiple server types simultaneously |
| `MATCH` | C-Event | Pairs entities from two queues into batch |
| `FILL` | B-Event | Adds a quantity to a named container (tank/stock) |
| `DRAIN` | C-Event | Removes a quantity from a named container; blocks if insufficient |
| `SET` | B/C-Event | Computes state variable via safe arithmetic expression |
| `SET_ATTR` | B/C-Event | Computes entity attribute via safe arithmetic expression |
| `COST` | B/C-Event | Records cost events for economic analysis |
| `DELAY` | C-Event | Resource-free timed activity — entities leave the queue without seizing a server; optional slot capacity |
| `FINISH` | C-Event | Ends an in-progress service immediately when a condition becomes true |
| `RELEASE_COSEIZED` | B-Event | Atomically releases all co-seized servers held by the entity |
| `CANCEL` | B/C-Event | Removes a pending scheduled event for the context entity (e.g. a competing timeout) |
| `ROUND_ROBIN` | B/C-Event | Cycles a state variable through 0..N-1 to rotate entities across N destinations |
