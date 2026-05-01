/**
 * Mutator - AST-based Fault Injector
 *
 * Parses JavaScript files into AST, applies mutation operators
 * to generate "mutants" that simulate real bugs.
 */
const fs = require('fs');
const path = require('path');
const parser = require('@babel/parser');
const traverse = require('@babel/traverse').default;
const generate = require('@babel/generator').default;
const t = require('@babel/types');
const { ALL_OPERATORS } = require('./operators');

class Mutator {
  constructor(options = {}) {
    this.operators = options.operators || ALL_OPERATORS;
    this.maxMutantsPerFile = options.maxMutantsPerFile || 20;
  }

  /**
   * Parse a JavaScript file into AST
   */
  parseFile(filePath) {
    const code = fs.readFileSync(filePath, 'utf-8');
    return parser.parse(code, {
      sourceType: 'module',
      plugins: ['dynamicImport'],
      allowReturnOutsideFunction: true,
    });
  }

  /**
   * Find all possible mutation sites in a file
   */
  findMutationSites(filePath) {
    const code = fs.readFileSync(filePath, 'utf-8');
    const ast = parser.parse(code, {
      sourceType: 'module',
      plugins: ['dynamicImport'],
      allowReturnOutsideFunction: true,
    });

    const sites = [];

    traverse(ast, {
      enter(nodePath) {
        for (const operator of ALL_OPERATORS) {
          if (operator.match(nodePath)) {
            sites.push({
              operator: operator.name,
              category: operator.category,
              description: operator.description,
              line: nodePath.node.loc?.start?.line || -1,
              column: nodePath.node.loc?.start?.column || -1,
              nodeType: nodePath.node.type,
            });
          }
        }
      },
    });

    return sites;
  }

  /**
   * Generate a single mutant by applying one operator at a specific site.
   *
   * @param {string} filePath - path to the source file
   * @param {string} operatorName - which operator to apply
   * @param {number} siteIndex - which occurrence (0-based) of that operator's match to mutate
   * @returns {{ mutatedCode: string, description: string, originalCode: string }}
   */
  generateMutant(filePath, operatorName, siteIndex = 0) {
    const originalCode = fs.readFileSync(filePath, 'utf-8');
    const ast = parser.parse(originalCode, {
      sourceType: 'module',
      plugins: ['dynamicImport'],
      allowReturnOutsideFunction: true,
    });

    const operator = this.operators.find(op => op.name === operatorName);
    if (!operator) {
      throw new Error(`Unknown operator: ${operatorName}`);
    }

    let currentIndex = 0;
    let mutationDescription = null;

    traverse(ast, {
      enter(nodePath) {
        if (mutationDescription) return; // already mutated
        if (operator.match(nodePath)) {
          if (currentIndex === siteIndex) {
            mutationDescription = operator.mutate(nodePath, t);
          }
          currentIndex++;
        }
      },
    });

    if (!mutationDescription) {
      throw new Error(`No mutation site found for operator '${operatorName}' at index ${siteIndex}`);
    }

    const { code: mutatedCode } = generate(ast, {
      retainLines: true,
      compact: false,
    });

    return {
      mutatedCode,
      originalCode,
      description: mutationDescription,
      operator: operatorName,
      category: operator.category,
      filePath,
      siteIndex,
    };
  }

  /**
   * Generate all possible mutants for a set of files.
   *
   * @param {string[]} filePaths - array of source file paths
   * @returns {Array} array of mutant descriptors
   */
  generateAllMutants(filePaths) {
    const mutants = [];

    for (const filePath of filePaths) {
      const sites = this.findMutationSites(filePath);

      // Group sites by operator
      const sitesByOperator = {};
      for (const site of sites) {
        if (!sitesByOperator[site.operator]) {
          sitesByOperator[site.operator] = [];
        }
        sitesByOperator[site.operator].push(site);
      }

      // Generate mutants per operator
      for (const [operatorName, operatorSites] of Object.entries(sitesByOperator)) {
        const limit = Math.min(operatorSites.length, this.maxMutantsPerFile);
        for (let i = 0; i < limit; i++) {
          try {
            const mutant = this.generateMutant(filePath, operatorName, i);
            mutant.id = `mutant-${mutants.length + 1}`;
            mutants.push(mutant);
          } catch (err) {
            // Skip failed mutations (some AST nodes can't be cleanly mutated)
            console.warn(`Skipping mutation: ${err.message}`);
          }
        }
      }
    }

    return mutants;
  }

  /**
   * Apply a mutant to the file system (temporarily replace the file)
   */
  applyMutant(mutant) {
    // Backup original
    const backupPath = mutant.filePath + '.backup';
    fs.copyFileSync(mutant.filePath, backupPath);
    // Write mutated code
    fs.writeFileSync(mutant.filePath, mutant.mutatedCode, 'utf-8');
    return backupPath;
  }

  /**
   * Restore original file from backup
   */
  restoreOriginal(filePath) {
    const backupPath = filePath + '.backup';
    if (fs.existsSync(backupPath)) {
      fs.copyFileSync(backupPath, filePath);
      fs.unlinkSync(backupPath);
    }
  }
}

module.exports = { Mutator };
