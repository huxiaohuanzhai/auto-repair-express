# Auto-Repair Express: LLM-Driven Self-Healing Framework

A self-healing framework that uses LLM-driven agents to autonomously detect, diagnose, and patch runtime errors in Node.js/Express applications.

## Architecture

```
┌─────────────────┐     ┌─────────────────────┐     ┌─────────────┐
│  Fault Injector  │────▶│  Target Express App  │────▶│ Test Runner │
│   (Mutator)      │     │   (with mutant)      │     │  (Jest)     │
└─────────────────┘     └─────────────────────┘     └──────┬──────┘
                                                           │
                              ┌─────────────────┐         │ Tests Fail
                              │    Pipeline      │◀────────┘
                              │  (Orchestrator)  │
                              └────────┬─────────┘
                                       │
                              ┌────────▼─────────┐
                              │  Context Gatherer │
                              │  (error + code)   │
                              └────────┬─────────┘
                                       │
                              ┌────────▼─────────┐
                              │  LLM Repair Agent │
                              │  (GPT-4 / Claude) │
                              └────────┬─────────┘
                                       │ Patch
                              ┌────────▼─────────┐
                              │  Apply & Validate │──▶ Loop if still failing
                              └──────────────────┘
```

## Quick Start

```bash
# 1. Install dependencies
npm install
cd target-app && npm install && cd ..

# 2. Copy env file and add your API key
cp .env.example .env

# 3. Run baseline tests
node index.js test

# 4. Scan for mutation sites
node index.js scan

# 5. Demo (dry run, no LLM needed)
node index.js demo

# 6. Full evaluation
node index.js evaluate --provider openai --api-key YOUR_KEY
# or
node index.js evaluate --provider claude --api-key YOUR_KEY
```

## Commands

| Command    | Description                                    |
| ---------- | ---------------------------------------------- |
| `scan`     | List all possible mutation sites in source code |
| `test`     | Run the target app's test suite                |
| `mutate`   | Generate and list all mutants                  |
| `demo`     | Inject a mutant and show LLM context (no API)  |
| `evaluate` | Run full evaluation pipeline with metrics       |

## Mutation Operators

| Operator                     | Category       | Example                          |
| ---------------------------- | -------------- | -------------------------------- |
| operator-replacement         | Logic/Operator | `===` → `!==`                    |
| logical-operator-replacement | Logic/Operator | `&&` → `\|\|`                      |
| statement-deletion           | Control-Flow   | Remove `next()` call             |
| status-code-alteration       | Logic/Operator | `res.status(200)` → `res.status(404)` |
| response-key-alteration      | Syntax/Typo    | `{ data: ... }` → `{ dat: ... }` |
| negation-insertion           | Logic/Operator | `if (x)` → `if (!x)`            |

## Project Structure

```
auto-repair-express/
├── index.js              # CLI entry point
├── mutator.js            # AST-based fault injector
├── operators.js          # Mutation operator definitions
├── testRunner.js         # Test execution & context gathering
├── repairAgent.js        # LLM repair agent (OpenAI + Claude)
├── pipeline.js           # Orchestrator (closed-loop control)
├── target-app/           # Sample Express REST API (testbed)
│   ├── app.js
│   ├── taskStore.js
│   ├── userStore.js
│   ├── projectStore.js
│   ├── routes/
│   ├── middleware/
│   └── tests/
├── results/              # Evaluation reports (JSON)
├── .env.example
└── package.json
```
