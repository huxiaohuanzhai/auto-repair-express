/**
 * Pipeline Orchestrator
 *
 * Coordinates the full self-healing loop:
 * Mutate → Test → Detect Failure → LLM Repair → Validate → (Iterate or Done)
 */
const path = require('path');
const fs = require('fs');
const { Mutator } = require('./mutator');
const { TestRunner } = require('./testRunner');
const { RepairAgent } = require('./repairAgent');

class Pipeline {
  constructor(options = {}) {
    this.targetDir = options.targetDir || path.resolve(__dirname, './target-app');
    this.maxIterations = options.maxIterations || 3;
    this.resultsDir = options.resultsDir || path.resolve(__dirname, './results');

    this.mutator = new Mutator(options.mutatorOptions);
    this.testRunner = new TestRunner({ targetDir: this.targetDir });
    this.repairAgent = new RepairAgent({
      provider: options.llmProvider || 'openai',
      model: options.llmModel,
      apiKey: options.apiKey,
    });

    // Ensure results directory exists
    if (!fs.existsSync(this.resultsDir)) {
      fs.mkdirSync(this.resultsDir, { recursive: true });
    }
  }

  /**
   * Get all mutable source files from the target app
   */
  getSourceFiles() {
    const skipDirs = ['node_modules', 'tests', '.git'];
    const skipFiles = ['jest.config.js', 'package.json', 'package-lock.json'];
    const files = [];

    function walkDir(dir) {
      const entries = fs.readdirSync(dir, { withFileTypes: true });
      for (const entry of entries) {
        if (skipDirs.includes(entry.name)) continue;
        const fullPath = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          walkDir(fullPath);
        } else if (
          entry.name.endsWith('.js') &&
          !entry.name.includes('.test.') &&
          !entry.name.includes('.backup') &&
          !skipFiles.includes(entry.name)
        ) {
          files.push(fullPath);
        }
      }
    }

    walkDir(this.targetDir);
    return files;
  }

  /**
   * Run the baseline: verify all tests pass on original code
   */
  runBaseline() {
    console.log('\n📋 Running baseline tests on original code...');
    const result = this.testRunner.runTests();

    if (!result.passed) {
      console.error('❌ Baseline tests failed! Fix the original code first.');
      console.error(`   ${result.summary.failed}/${result.summary.total} tests failed.`);
      return false;
    }

    console.log(`✅ Baseline: All ${result.summary.total} tests pass.`);
    return true;
  }

  /**
   * Process a single mutant through the full repair loop.
   *
   * @param {object} mutant - mutant descriptor from the Mutator
   * @returns {object} result of the repair attempt
   */
  async processMutant(mutant) {
    const result = {
      mutantId: mutant.id,
      operator: mutant.operator,
      category: mutant.category,
      description: mutant.description,
      filePath: mutant.filePath,
      status: 'pending', // pending | repaired | failed | regression
      iterations: 0,
      repairHistory: [],
    };

    console.log(`\n🧬 Mutant ${mutant.id}: ${mutant.description}`);
    console.log(`   Category: ${mutant.category} | Operator: ${mutant.operator}`);

    // Step 1: Apply the mutant
    this.mutator.applyMutant(mutant);

    // Step 2: Run tests to confirm the mutant breaks them
    const initialTest = this.testRunner.runTests();
    if (initialTest.passed) {
      console.log('   ⚠️ Mutant survived (tests still pass) — skipping repair.');
      this.mutator.restoreOriginal(mutant.filePath);
      result.status = 'survived';
      return result;
    }

    console.log(`   💥 Tests broken: ${initialTest.summary.failed}/${initialTest.summary.total} failed`);

    // Step 3: Iterative repair loop
    let conversationHistory = [];
    let currentTestResult = initialTest;

    for (let iteration = 1; iteration <= this.maxIterations; iteration++) {
      result.iterations = iteration;
      console.log(`   🔧 Repair attempt ${iteration}/${this.maxIterations}...`);

      // Gather context
      const context = this.testRunner.gatherContext(currentTestResult, mutant);

      try {
        // Get repair from LLM
        const { patch, rawResponse, messages } = await this.repairAgent.getRepair(
          context,
          conversationHistory
        );

        conversationHistory = messages;

        result.repairHistory.push({
          iteration,
          patch,
          rawResponse: rawResponse.substring(0, 1000), // truncate for storage
        });

        if (!patch) {
          console.log('   ❌ LLM returned invalid patch');
          continue;
        }

        console.log(`   💡 Reasoning: ${patch.reasoning.substring(0, 100)}...`);
        console.log(`   📝 Applying ${patch.changes.length} change(s)...`);

        // Apply the patch
        const applied = this.repairAgent.applyPatch(mutant.filePath, patch);
        if (!applied) {
          console.log('   ❌ Failed to apply patch');
          continue;
        }

        // Re-run tests
        currentTestResult = this.testRunner.runTests();

        if (currentTestResult.passed) {
          console.log(`   ✅ All tests pass! Repaired in ${iteration} iteration(s).`);
          result.status = 'repaired';

          // Check for regressions (restore original and compare)
          this.mutator.restoreOriginal(mutant.filePath);
          return result;
        }

        // Check if we made progress or introduced regressions
        if (currentTestResult.summary.failed > initialTest.summary.failed) {
          console.log(`   ⚠️ Regression: ${currentTestResult.summary.failed} failures (was ${initialTest.summary.failed})`);
          result.status = 'regression';
        }

        console.log(`   ❌ Still failing: ${currentTestResult.summary.failed}/${currentTestResult.summary.total}`);

        // Feed back the new error for next iteration
        // (conversationHistory already includes the previous attempt)

      } catch (err) {
        console.error(`   ❌ Error during repair: ${err.message}`);
        result.repairHistory.push({
          iteration,
          error: err.message,
        });
      }
    }

    // Exhausted all iterations
    if (result.status === 'pending') {
      result.status = 'failed';
    }
    console.log(`   ❌ Failed to repair after ${this.maxIterations} iterations.`);

    // Restore original file
    this.mutator.restoreOriginal(mutant.filePath);
    return result;
  }

  /**
   * Run the zero-shot baseline (single attempt, no feedback loop)
   */
  async processZeroShot(mutant) {
    const result = {
      mutantId: mutant.id,
      operator: mutant.operator,
      category: mutant.category,
      description: mutant.description,
      status: 'pending',
      iterations: 1,
    };

    // Apply mutant
    this.mutator.applyMutant(mutant);

    // Run tests
    const testResult = this.testRunner.runTests();
    if (testResult.passed) {
      this.mutator.restoreOriginal(mutant.filePath);
      result.status = 'survived';
      return result;
    }

    // Single repair attempt (no history)
    const context = this.testRunner.gatherContext(testResult, mutant);

    try {
      const { patch } = await this.repairAgent.getRepair(context, []);

      if (patch) {
        this.repairAgent.applyPatch(mutant.filePath, patch);
        const verifyResult = this.testRunner.runTests();

        if (verifyResult.passed) {
          result.status = 'repaired';
        } else {
          result.status = 'failed';
        }
      } else {
        result.status = 'failed';
      }
    } catch (err) {
      result.status = 'failed';
    }

    this.mutator.restoreOriginal(mutant.filePath);
    return result;
  }

  /**
   * Run the full evaluation pipeline
   *
   * @param {object} options
   * @param {boolean} options.includeBaseline - also run zero-shot baseline for comparison
   * @param {number} options.maxMutants - limit total mutants (for quick testing)
   */
  async runEvaluation(options = {}) {
    const startTime = Date.now();
    console.log('🚀 Starting Self-Healing Framework Evaluation');
    console.log('='.repeat(60));

    // Verify baseline
    if (!this.runBaseline()) {
      return null;
    }

    // Generate mutants
    const sourceFiles = this.getSourceFiles();
    console.log(`\n📁 Found ${sourceFiles.length} source files to mutate`);

    const mutants = this.mutator.generateAllMutants(sourceFiles);
    const limit = options.maxMutants || mutants.length;
    const selectedMutants = mutants.slice(0, limit);

    console.log(`🧬 Generated ${mutants.length} mutants, processing ${selectedMutants.length}`);
    console.log('='.repeat(60));

    // Process each mutant with iterative agent
    const iterativeResults = [];
    for (const mutant of selectedMutants) {
      const result = await this.processMutant(mutant);
      iterativeResults.push(result);
    }

    // Optionally run zero-shot baseline
    let zeroShotResults = [];
    if (options.includeBaseline) {
      console.log('\n\n📊 Running Zero-Shot Baseline for comparison...');
      console.log('='.repeat(60));

      for (const mutant of selectedMutants) {
        const result = await this.processZeroShot(mutant);
        zeroShotResults.push(result);
      }
    }

    // Generate report
    const report = this.generateReport(iterativeResults, zeroShotResults, Date.now() - startTime);

    // Save results
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
    const reportPath = path.join(this.resultsDir, `report-${timestamp}.json`);
    fs.writeFileSync(reportPath, JSON.stringify(report, null, 2));
    console.log(`\n📄 Report saved to: ${reportPath}`);

    return report;
  }

  /**
   * Generate evaluation report with metrics
   */
  generateReport(iterativeResults, zeroShotResults, duration) {
    const calcMetrics = (results) => {
      const total = results.length;
      const survived = results.filter(r => r.status === 'survived').length;
      const repaired = results.filter(r => r.status === 'repaired').length;
      const failed = results.filter(r => r.status === 'failed').length;
      const regressions = results.filter(r => r.status === 'regression').length;

      const effective = total - survived; // mutants that actually broke tests
      const repairRate = effective > 0 ? (repaired / effective * 100).toFixed(1) : 0;

      const avgIterations = results
        .filter(r => r.status === 'repaired')
        .reduce((sum, r) => sum + r.iterations, 0) / (repaired || 1);

      // By category
      const byCategory = {};
      for (const r of results) {
        if (!byCategory[r.category]) {
          byCategory[r.category] = { total: 0, repaired: 0, failed: 0, survived: 0, regression: 0 };
        }
        byCategory[r.category].total++;
        byCategory[r.category][r.status] = (byCategory[r.category][r.status] || 0) + 1;
      }

      return {
        total,
        survived,
        effective,
        repaired,
        failed,
        regressions,
        repairRate: `${repairRate}%`,
        avgIterations: avgIterations.toFixed(2),
        regressionRate: effective > 0 ? `${(regressions / effective * 100).toFixed(1)}%` : '0%',
        byCategory,
      };
    };

    const report = {
      timestamp: new Date().toISOString(),
      duration: `${(duration / 1000).toFixed(1)}s`,
      iterativeAgent: calcMetrics(iterativeResults),
      iterativeDetails: iterativeResults,
    };

    if (zeroShotResults.length > 0) {
      report.zeroShotBaseline = calcMetrics(zeroShotResults);
      report.zeroShotDetails = zeroShotResults;
    }

    // Print summary
    console.log('\n' + '='.repeat(60));
    console.log('📊 EVALUATION REPORT');
    console.log('='.repeat(60));
    console.log(`\n⏱️  Duration: ${report.duration}`);
    console.log(`\n--- Iterative Agent ---`);
    console.log(`  Total Mutants: ${report.iterativeAgent.total}`);
    console.log(`  Survived (ineffective): ${report.iterativeAgent.survived}`);
    console.log(`  Effective Mutants: ${report.iterativeAgent.effective}`);
    console.log(`  ✅ Repaired: ${report.iterativeAgent.repaired} (${report.iterativeAgent.repairRate})`);
    console.log(`  ❌ Failed: ${report.iterativeAgent.failed}`);
    console.log(`  ⚠️  Regressions: ${report.iterativeAgent.regressions} (${report.iterativeAgent.regressionRate})`);
    console.log(`  📈 Avg Iterations: ${report.iterativeAgent.avgIterations}`);

    if (report.zeroShotBaseline) {
      console.log(`\n--- Zero-Shot Baseline ---`);
      console.log(`  ✅ Repaired: ${report.zeroShotBaseline.repaired} (${report.zeroShotBaseline.repairRate})`);
      console.log(`  ❌ Failed: ${report.zeroShotBaseline.failed}`);
    }

    console.log('\n--- By Category ---');
    for (const [cat, stats] of Object.entries(report.iterativeAgent.byCategory)) {
      const catRate = stats.total - (stats.survived || 0) > 0
        ? ((stats.repaired || 0) / (stats.total - (stats.survived || 0)) * 100).toFixed(1)
        : 0;
      console.log(`  ${cat}: ${stats.repaired || 0}/${stats.total - (stats.survived || 0)} repaired (${catRate}%)`);
    }

    return report;
  }
}

module.exports = { Pipeline };
