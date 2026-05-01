/**
 * Test Runner & Context Gatherer
 *
 * Executes the test suite against the (possibly mutated) codebase,
 * captures pass/fail results, stack traces, and error context.
 */
const { execSync } = require('child_process');
const path = require('path');
const fs = require('fs');

class TestRunner {
  constructor(options = {}) {
    this.targetDir = options.targetDir || path.resolve(__dirname, './target-app');
    this.timeout = options.timeout || 30000; // 30s
  }

  /**
   * Run the full test suite and return structured results.
   *
   * @returns {{
   *   passed: boolean,
   *   exitCode: number,
   *   stdout: string,
   *   stderr: string,
   *   failedTests: Array,
   *   summary: { total: number, passed: number, failed: number }
   * }}
   */
  runTests() {
    let stdout = '';
    let stderr = '';
    let exitCode = 0;

    try {
      stdout = execSync('npx jest --forceExit --detectOpenHandles --verbose --no-coverage 2>&1', {
        cwd: this.targetDir,
        timeout: this.timeout,
        encoding: 'utf-8',
        env: { ...process.env, NODE_ENV: 'test' },
      });
    } catch (err) {
      // Jest exits with code 1 when tests fail — that's expected
      exitCode = err.status || 1;
      stdout = err.stdout || '';
      stderr = err.stderr || '';
    }

    const combinedOutput = stdout + '\n' + stderr;
    const failedTests = this.parseFailedTests(combinedOutput);
    const summary = this.parseSummary(combinedOutput);

    return {
      passed: exitCode === 0 && failedTests.length === 0,
      exitCode,
      stdout,
      stderr,
      failedTests,
      summary,
      rawOutput: combinedOutput,
    };
  }

  /**
   * Parse failed test details from Jest output
   */
  parseFailedTests(output) {
    const failures = [];
    const lines = output.split('\n');

    let currentFailure = null;
    let inFailureBlock = false;

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];

      // Detect failed test line: "✕ should do something (5 ms)" or "× ..."
      if (line.match(/[✕×✗]|FAIL/) && !inFailureBlock) {
        // Look for the "● test name" pattern that follows
        continue;
      }

      // Jest failure block starts with "● "
      if (line.trim().startsWith('●')) {
        if (currentFailure) {
          failures.push(currentFailure);
        }
        currentFailure = {
          testName: line.trim().replace(/^● /, ''),
          errorMessage: '',
          stackTrace: '',
          expected: '',
          received: '',
        };
        inFailureBlock = true;
        continue;
      }

      if (inFailureBlock && currentFailure) {
        // Capture expected/received
        if (line.includes('Expected:')) {
          currentFailure.expected = line.trim().replace('Expected: ', '');
        } else if (line.includes('Received:')) {
          currentFailure.received = line.trim().replace('Received: ', '');
        }

        // Capture error message (first meaningful line after ●)
        if (!currentFailure.errorMessage && line.trim() && !line.trim().startsWith('at ')) {
          currentFailure.errorMessage += line.trim() + '\n';
        }

        // Capture stack trace
        if (line.trim().startsWith('at ')) {
          currentFailure.stackTrace += line.trim() + '\n';
        }

        // End of failure block
        if (line.trim() === '' && currentFailure.stackTrace) {
          inFailureBlock = false;
        }
      }
    }

    if (currentFailure) {
      failures.push(currentFailure);
    }

    return failures;
  }

  /**
   * Parse test summary (Tests: X passed, Y failed, Z total)
   */
  parseSummary(output) {
    const summary = { total: 0, passed: 0, failed: 0 };

    const testsMatch = output.match(/Tests:\s+(?:(\d+)\s+failed,?\s*)?(?:(\d+)\s+passed,?\s*)?(\d+)\s+total/);
    if (testsMatch) {
      summary.failed = parseInt(testsMatch[1] || '0', 10);
      summary.passed = parseInt(testsMatch[2] || '0', 10);
      summary.total = parseInt(testsMatch[3] || '0', 10);
    }

    return summary;
  }

  /**
   * Gather rich context for the LLM repair agent.
   *
   * @param {object} testResult - result from runTests()
   * @param {object} mutant - the mutant descriptor
   * @returns {object} structured context for the LLM
   */
  gatherContext(testResult, mutant) {
    // Read the current (mutated) file content
    let currentCode = '';
    try {
      currentCode = fs.readFileSync(mutant.filePath, 'utf-8');
    } catch (err) {
      currentCode = '[Could not read file]';
    }

    // Add line numbers for easier reference
    const numberedCode = currentCode
      .split('\n')
      .map((line, i) => `${i + 1}: ${line}`)
      .join('\n');

    return {
      // File under repair
      filePath: mutant.filePath,
      fileName: path.basename(mutant.filePath),
      currentCode: numberedCode,
      originalCode: mutant.originalCode,

      // Mutation info
      mutationDescription: mutant.description,
      mutationCategory: mutant.category,
      mutationOperator: mutant.operator,

      // Test failure info
      failedTests: testResult.failedTests,
      stderr: testResult.stderr,
      rawTestOutput: testResult.rawOutput,
      testSummary: testResult.summary,
    };
  }
}

module.exports = { TestRunner };
