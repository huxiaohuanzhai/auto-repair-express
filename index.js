#!/usr/bin/env node

/**
 * CLI Entry Point for the Self-Healing Framework
 *
 * Commands:
 *   scan       - Scan source files and list possible mutation sites
 *   mutate     - Generate and list all possible mutants
 *   repair     - Run a single mutant through the repair pipeline
 *   evaluate   - Run full evaluation (all mutants with metrics)
 */
const path = require('path');
const fs = require('fs');
const { Command } = require('commander');
const { Mutator } = require('./mutator');
const { TestRunner } = require('./testRunner');
const { Pipeline } = require('./pipeline');

// Load env vars
try {
  require('dotenv').config({ path: path.resolve(__dirname, './.env') });
} catch (e) {
  // dotenv not critical
}

// Helper: walk directory for source files (skip node_modules, tests, configs)
const SKIP_DIRS = ['node_modules', 'tests', '.git'];
const SKIP_FILES = ['jest.config.js', 'package.json', 'package-lock.json'];

function walkDir(dir) {
  const files = [];
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    if (SKIP_DIRS.includes(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...walkDir(full));
    } else if (
      entry.name.endsWith('.js') &&
      !entry.name.includes('.test.') &&
      !SKIP_FILES.includes(entry.name) &&
      !entry.name.includes('.backup')
    ) {
      files.push(full);
    }
  }
  return files;
}

const program = new Command();

program
  .name('auto-repair')
  .description('LLM-Driven Self-Healing Framework for Express.js Applications')
  .version('1.0.0');

// ── scan ──
program
  .command('scan')
  .description('Scan source files and list all possible mutation sites')
  .option('-d, --dir <path>', 'Target app directory', path.resolve(__dirname, './target-app'))
  .action((opts) => {
    const mutator = new Mutator();
    const files = walkDir(opts.dir);
    let totalSites = 0;

    for (const file of files) {
      const sites = mutator.findMutationSites(file);
      if (sites.length === 0) continue;

      console.log(`\n📄 ${path.relative(opts.dir, file)}`);
      for (const site of sites) {
        console.log(`   Line ${site.line}: [${site.category}] ${site.operator} (${site.nodeType})`);
        totalSites++;
      }
    }

    console.log(`\n📊 Total mutation sites found: ${totalSites}`);
  });

// ── test ──
program
  .command('test')
  .description('Run the test suite on the target app')
  .option('-d, --dir <path>', 'Target app directory', path.resolve(__dirname, './target-app'))
  .action((opts) => {
    const runner = new TestRunner({ targetDir: opts.dir });
    const result = runner.runTests();

    if (result.passed) {
      console.log(`✅ All tests pass (${result.summary.total} total)`);
    } else {
      console.log(`❌ ${result.summary.failed}/${result.summary.total} tests failed`);
      for (const f of result.failedTests) {
        console.log(`\n  ● ${f.testName}`);
        console.log(`    ${f.errorMessage.trim()}`);
      }
    }
  });

// ── mutate ──
program
  .command('mutate')
  .description('Generate all possible mutants and show details')
  .option('-d, --dir <path>', 'Target app directory', path.resolve(__dirname, './target-app'))
  .option('-n, --max <number>', 'Maximum mutants per file per operator', '20')
  .action((opts) => {
    const mutator = new Mutator({ maxMutantsPerFile: parseInt(opts.max) });
    const files = walkDir(opts.dir);
    const mutants = mutator.generateAllMutants(files);

    // Summary by category
    const byCat = {};
    for (const m of mutants) {
      byCat[m.category] = (byCat[m.category] || 0) + 1;
    }

    console.log(`\n🧬 Generated ${mutants.length} mutants:\n`);
    for (const [cat, count] of Object.entries(byCat)) {
      console.log(`   ${cat}: ${count}`);
    }

    console.log('\n--- Mutant List ---');
    for (const m of mutants) {
      console.log(`  ${m.id} | [${m.category}] ${m.description}`);
    }
  });

// ── evaluate ──
program
  .command('evaluate')
  .description('Run full evaluation pipeline with metrics')
  .option('-d, --dir <path>', 'Target app directory', path.resolve(__dirname, './target-app'))
  .option('-n, --max <number>', 'Maximum mutants to process', '0')
  .option('-p, --provider <name>', 'LLM provider (openai or claude)', process.env.LLM_PROVIDER || 'openai')
  .option('-m, --model <name>', 'LLM model name', '')
  .option('-k, --api-key <key>', 'API key', '')
  .option('-i, --iterations <number>', 'Max repair iterations per mutant', process.env.MAX_REPAIR_ITERATIONS || '3')
  .option('--baseline', 'Also run zero-shot baseline for comparison', false)
  .action(async (opts) => {
    const apiKey = opts.apiKey || (opts.provider === 'claude'
      ? process.env.ANTHROPIC_API_KEY
      : process.env.OPENAI_API_KEY);

    if (!apiKey) {
      console.error('❌ API key is required. Set it via --api-key, or env vars OPENAI_API_KEY / ANTHROPIC_API_KEY');
      process.exit(1);
    }

    const pipeline = new Pipeline({
      targetDir: opts.dir,
      maxIterations: parseInt(opts.iterations),
      llmProvider: opts.provider,
      llmModel: opts.model || undefined,
      apiKey,
    });

    const report = await pipeline.runEvaluation({
      maxMutants: parseInt(opts.max) || undefined,
      includeBaseline: opts.baseline,
    });

    if (!report) {
      process.exit(1);
    }
  });

// ── demo (dry run without LLM) ──
program
  .command('demo')
  .description('Demo: inject a mutant, show what the LLM would receive')
  .option('-d, --dir <path>', 'Target app directory', path.resolve(__dirname, './target-app'))
  .option('--mutant-index <number>', 'Which mutant to demo (0-based)', '0')
  .action((opts) => {
    const mutator = new Mutator();
    const runner = new TestRunner({ targetDir: opts.dir });
    const files = walkDir(opts.dir);
    const mutants = mutator.generateAllMutants(files);
    const idx = parseInt(opts.mutantIndex);

    if (idx >= mutants.length) {
      console.error(`Only ${mutants.length} mutants available (index ${idx} out of range)`);
      process.exit(1);
    }

    const mutant = mutants[idx];
    mutant.id = `demo-${idx}`;

    console.log('🧬 MUTANT INFO:');
    console.log(`   ID: ${mutant.id}`);
    console.log(`   File: ${mutant.filePath}`);
    console.log(`   Operator: ${mutant.operator}`);
    console.log(`   Category: ${mutant.category}`);
    console.log(`   Description: ${mutant.description}`);

    // Apply mutant
    console.log('\n📝 Applying mutant...');
    mutator.applyMutant(mutant);

    // Run tests
    console.log('🧪 Running tests...');
    const testResult = runner.runTests();

    console.log(`\n📊 Test Result: ${testResult.passed ? 'PASS' : 'FAIL'}`);
    console.log(`   ${testResult.summary.passed} passed, ${testResult.summary.failed} failed, ${testResult.summary.total} total`);

    if (!testResult.passed) {
      // Show what the LLM would receive
      const context = runner.gatherContext(testResult, mutant);
      console.log('\n📋 CONTEXT THAT WOULD BE SENT TO LLM:');
      console.log('─'.repeat(60));
      console.log(`File: ${context.fileName}`);
      console.log(`\nFailed Tests:`);
      for (const f of context.failedTests) {
        console.log(`  ● ${f.testName}`);
        console.log(`    Error: ${f.errorMessage.trim()}`);
        if (f.expected) console.log(`    Expected: ${f.expected}`);
        if (f.received) console.log(`    Received: ${f.received}`);
      }
      console.log('─'.repeat(60));
    }

    // Restore original
    mutator.restoreOriginal(mutant.filePath);
    console.log('\n♻️  Original file restored.');
  });

program.parse();
