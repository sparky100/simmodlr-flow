<h1 align="center">flow</h1>

<p align="center"><b>Draw your process. Run it a thousand times. See where it breaks before it does.</b></p>

<p align="center">
  <a href="https://flow.simmodlr.app/"><b>Open Flow</b></a> ·
  <a href="docs/quick-start-guide.md">Quick start</a> ·
  <a href="docs/Flow_User_Guide.md">User guide</a> ·
  <a href="mcp/README.md">Use it from your AI app</a>
</p>

![Drawing a production line in Flow](images/readme-draw.jpg)

Flow is a discrete-event simulation app from the [simmodlr](https://simmodlr.app) family. Jobs, patients, calls or orders arrive, wait for people and machines, and move through your process. Flow plays that out in your browser and tells you what it means: where queues build, which resource is the bottleneck, and what happens if you add a person, change a shift or lose a machine for an hour.

Nothing to install. Sign in, pick one of the **29 ready-made example models** (healthcare, manufacturing, logistics, service and more), and press Run.

## See it work

**Watch the model run.** The canvas is live: queues fill and drain, servers light up, and the numbers move as the clock advances. Step through it, run it on auto, or pause it when a condition you choose becomes true.

![A model running in Flow, with live counters and queues](images/readme-run.jpg)

**Get an answer you can defend.** Run several replications and Flow gives confidence intervals rather than a single lucky number, and flags what deserves attention. Here it has spotted that the machines run above 90% busy for long stretches and says what to do about it.

![Batch results with a key finding, utilisation and confidence intervals](images/readme-results.jpg)

**Look at the whole system.** Queue lengths over time, completions, waiting times and the full distribution of time in the system, with the numbers behind every chart.

![Charts of entities in system, completions, waiting time and journey time](images/readme-charts.jpg)

## What you can do

- **Build it your way.** Draw it on a canvas, describe it in plain English, or fill in structured editors. All three edit the same model, so you can switch whenever you like.
- **Ask "what if?"** Compare scenarios side by side, or sweep one or two settings to find the point where the system stops coping.
- **Model real operations.** Shift patterns and arrivals that change through the day, breakdowns and repairs, balking and reneging, priorities and pre-emption, batching, matching, splitting into separate routes, activities that need several resources at once, and stocks and containers.
- **Keep the evidence.** Attach sources and assumptions to the parts of a model they back, and see what is still unsupported.
- **Bring your data.** Import CSV data and fit distributions to it.
- **Share it.** Publish a model so anyone can open it, run it and try their own inputs in a browser.
- **Take it with you.** Export any model as a runnable [SimPy](https://simpy.readthedocs.io/) script. Flow's own engine is the only one that runs in the app, and the export warns you about anything a script cannot reproduce. See [`docs/user/simpy-export.md`](docs/user/simpy-export.md).

## Bring an AI along

- **Help** inside the app answers questions about Flow, and it is always free.
- **Describe** builds a model from plain English, and the **Simulation Assistant** helps you explore results. Use your own Anthropic key from Settings, or the free trial if your administrator has turned one on.
- **Your own AI app.** A local MCP server lets Claude Desktop, Claude Code, Cursor and similar apps read, validate, run, trace and edit Flow models on your computer. The model files stay on your computer, and Flow never uploads them. Your AI app does read whatever it works on, and that goes to its AI provider. See [`mcp/README.md`](mcp/README.md).

## Can you trust it?

Flow's engine uses the **Three-Phase Method**. Phase A advances the clock, Phase B runs the events that are due (arrivals, completions), and Phase C fires every conditional event whose conditions now hold, such as starting a service when a server and a waiting entity are both free. It is plain JavaScript with a seeded random generator, so the same seed gives the same answer. It is checked against queueing-theory results (M/M/1 and M/M/c), recorded reference models and a large automated test suite. Models run in the browser; Supabase provides sign-in, storage and run history.

Flow is in **beta (0.9.0)**, so expect rough edges, and check important results against your own knowledge of the system. Feedback is welcome through the app's feedback form or GitHub issues.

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

```bash
npm test                # fast tier: unit and UI tests (1-2 minutes)
npm run test:soak       # full simulations, replications, analytical benchmarks
npm run test:all        # everything, as CI runs it
npm run test:quick      # only tests related to uncommitted changes
npm run test:reference  # opt-in reference models (reference-models/README.md)
npm run typecheck
```

## Contributing

Pull requests are welcome. Read [`AGENTS.md`](AGENTS.md) first. It is the architectural contract. The main rules:

- Extend or fix in place; do not rewrite working components from scratch.
- Keep `src/engine/` pure JavaScript with no React or DOM access.
- Keep Supabase access inside `src/db/models.js` or `src/db/supabase.js`.
- Use structured pickers and the Predicate Builder for modelling logic. No free-text logic fields, no `eval` or `new Function`, and no LLM API keys in the browser.
- Use the seeded random generator in engine code, never `Math.random()`.
- One canonical `model_json` is shared by all authoring modes.
- Do not add dependencies without documenting the decision.

## Licence

Flow's source code is released under the [MIT licence](LICENSE). Third-party packages keep their own licences. The licence a person chooses when they publish a model in Flow applies to that model, not to Flow's code.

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
