/**
 * LLM Repair Agent
 *
 * Takes error context and source code, uses Chain-of-Thought reasoning
 * to diagnose the root cause and generate a code patch.
 * Supports both OpenAI and Anthropic Claude APIs.
 */
const fs = require('fs');

class RepairAgent {
  constructor(options = {}) {
    this.provider = options.provider || 'openai'; // 'openai' or 'claude'
    this.model = options.model || (this.provider === 'openai' ? 'gpt-4-turbo' : 'claude-sonnet-4-20250514');
    this.apiKey = options.apiKey;
    this.maxTokens = options.maxTokens || 2048;
    this.client = null;
  }

  /**
   * Initialize the LLM client
   */
  async init() {
    if (this.provider === 'openai') {
      const { default: OpenAI } = await import('openai');
      this.client = new OpenAI({ apiKey: this.apiKey });
    } else if (this.provider === 'claude') {
      const { default: Anthropic } = await import('@anthropic-ai/sdk');
      this.client = new Anthropic({ apiKey: this.apiKey });
    } else {
      throw new Error(`Unknown LLM provider: ${this.provider}`);
    }
  }

  /**
   * Build the repair prompt from gathered context
   */
  buildPrompt(context) {
    const systemPrompt = `You are an expert backend developer specializing in Node.js and Express.js applications. Your task is to diagnose and fix bugs in a web application based on failing test results and error context.

IMPORTANT RULES:
1. Use Chain-of-Thought reasoning: First explain WHY the code is failing, then propose the fix.
2. Output your fix in a STRICT JSON format (described below).
3. Only fix the specific bug — do NOT refactor or change unrelated code.
4. Your fix must make ALL failing tests pass without breaking any passing tests.

OUTPUT FORMAT (you MUST respond with valid JSON and nothing else):
{
  "reasoning": "Step-by-step explanation of why the code is failing",
  "fix": {
    "file": "filename",
    "changes": [
      {
        "lineNumber": <number>,
        "oldCode": "the exact line of code to replace",
        "newCode": "the corrected line of code"
      }
    ]
  },
  "confidence": "high|medium|low"
}`;

    const userPrompt = `The following Express.js source file has a bug that causes test failures. Please diagnose and fix it.

## File: ${context.fileName}
## File Path: ${context.filePath}

### Source Code (with line numbers):
\`\`\`javascript
${context.currentCode}
\`\`\`

### Test Failure Details:
${context.failedTests.map((f, i) => `
**Failure ${i + 1}:** ${f.testName}
- Error: ${f.errorMessage}
- Expected: ${f.expected}
- Received: ${f.received}
- Stack Trace: ${f.stackTrace}
`).join('\n')}

### Test Output (stderr):
\`\`\`
${(context.rawTestOutput || '').substring(0, 3000)}
\`\`\`

Please analyze the code and test failures, then provide your fix in the required JSON format.`;

    return { systemPrompt, userPrompt };
  }

  /**
   * Call the LLM to get a repair patch
   */
  async getRepair(context, conversationHistory = []) {
    if (!this.client) {
      await this.init();
    }

    const { systemPrompt, userPrompt } = this.buildPrompt(context);

    // Build messages array including conversation history (for iterative repair)
    const messages = [
      ...conversationHistory,
      { role: 'user', content: userPrompt },
    ];

    let responseText;

    if (this.provider === 'openai') {
      const response = await this.client.chat.completions.create({
        model: this.model,
        messages: [
          { role: 'system', content: systemPrompt },
          ...messages,
        ],
        max_tokens: this.maxTokens,
        temperature: 0.2,
      });
      responseText = response.choices[0].message.content;
    } else if (this.provider === 'claude') {
      const response = await this.client.messages.create({
        model: this.model,
        system: systemPrompt,
        messages,
        max_tokens: this.maxTokens,
        temperature: 0.2,
      });
      responseText = response.content[0].text;
    }

    // Parse the JSON response
    const patch = this.parseResponse(responseText);
    return {
      patch,
      rawResponse: responseText,
      messages: [
        ...messages,
        { role: 'assistant', content: responseText },
      ],
    };
  }

  /**
   * Parse the LLM's JSON response into a structured patch
   */
  parseResponse(responseText) {
    // Try to extract JSON from the response (handle markdown code blocks)
    let jsonStr = responseText;

    // Remove markdown code fences if present
    const jsonMatch = responseText.match(/```(?:json)?\s*\n?([\s\S]*?)\n?```/);
    if (jsonMatch) {
      jsonStr = jsonMatch[1];
    }

    // Try to find JSON object directly
    const objectMatch = jsonStr.match(/\{[\s\S]*\}/);
    if (objectMatch) {
      jsonStr = objectMatch[0];
    }

    try {
      const parsed = JSON.parse(jsonStr);

      if (!parsed.fix || !parsed.fix.changes || !Array.isArray(parsed.fix.changes)) {
        throw new Error('Invalid patch format: missing fix.changes array');
      }

      return {
        reasoning: parsed.reasoning || '',
        changes: parsed.fix.changes,
        confidence: parsed.confidence || 'unknown',
      };
    } catch (err) {
      console.error('Failed to parse LLM response:', err.message);
      console.error('Raw response:', responseText.substring(0, 500));
      return null;
    }
  }

  /**
   * Apply a patch to the source file
   *
   * @param {string} filePath - path to the file
   * @param {object} patch - parsed patch from parseResponse
   * @returns {boolean} whether the patch was applied successfully
   */
  applyPatch(filePath, patch) {
    if (!patch || !patch.changes || patch.changes.length === 0) {
      return false;
    }

    try {
      let code = fs.readFileSync(filePath, 'utf-8');
      const lines = code.split('\n');

      // Sort changes by line number (descending) to apply from bottom to top
      // This prevents line number shifts from affecting earlier changes
      const sortedChanges = [...patch.changes].sort((a, b) => b.lineNumber - a.lineNumber);

      for (const change of sortedChanges) {
        const lineIdx = change.lineNumber - 1;

        if (lineIdx < 0 || lineIdx >= lines.length) {
          console.warn(`Line ${change.lineNumber} out of range (file has ${lines.length} lines)`);
          continue;
        }

        // Verify old code matches (fuzzy match - trim whitespace)
        const currentLine = lines[lineIdx].trim();
        const expectedOld = change.oldCode.trim();

        if (currentLine !== expectedOld) {
          // Try fuzzy match — the old code might be a substring
          if (!currentLine.includes(expectedOld) && !expectedOld.includes(currentLine)) {
            console.warn(`Line ${change.lineNumber} doesn't match expected. Current: "${currentLine}", Expected: "${expectedOld}"`);
            // Still try to apply the fix
          }
        }

        // Preserve indentation
        const indent = lines[lineIdx].match(/^(\s*)/)[1];
        lines[lineIdx] = indent + change.newCode.trim();
      }

      fs.writeFileSync(filePath, lines.join('\n'), 'utf-8');
      return true;
    } catch (err) {
      console.error('Failed to apply patch:', err.message);
      return false;
    }
  }
}

module.exports = { RepairAgent };
