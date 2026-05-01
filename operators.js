/**
 * Mutation Operators
 *
 * Each operator defines:
 * - name: unique identifier
 * - category: Syntax/Typo, Logic/Operator, or Control-Flow
 * - description: what it does
 * - match(path): returns true if this AST node can be mutated
 * - mutate(path, t): performs the mutation, returns description of change
 */

/**
 * Operator Replacement: === to !==, !== to ===, etc.
 */
const operatorReplacement = {
  name: 'operator-replacement',
  category: 'Logic/Operator',
  description: 'Replaces binary/comparison operators (e.g., === to !==, > to <)',

  match(path) {
    return (
      path.isBinaryExpression() &&
      ['===', '!==', '==', '!=', '>', '<', '>=', '<='].includes(path.node.operator)
    );
  },

  mutate(path, t) {
    const swaps = {
      '===': '!==',
      '!==': '===',
      '==': '!=',
      '!=': '==',
      '>': '<',
      '<': '>',
      '>=': '<=',
      '<=': '>=',
    };
    const original = path.node.operator;
    const replacement = swaps[original];
    if (!replacement) return null;

    path.node.operator = replacement;
    return `Changed operator '${original}' to '${replacement}' at line ${path.node.loc?.start?.line || '?'}`;
  },
};

/**
 * Logical Operator Replacement: && to ||, || to &&
 */
const logicalOperatorReplacement = {
  name: 'logical-operator-replacement',
  category: 'Logic/Operator',
  description: 'Replaces logical operators (&& to ||, || to &&)',

  match(path) {
    return (
      path.isLogicalExpression() &&
      ['&&', '||'].includes(path.node.operator)
    );
  },

  mutate(path, t) {
    const original = path.node.operator;
    const replacement = original === '&&' ? '||' : '&&';
    path.node.operator = replacement;
    return `Changed logical operator '${original}' to '${replacement}' at line ${path.node.loc?.start?.line || '?'}`;
  },
};

/**
 * Statement Deletion: Remove a statement (e.g., next() call, return statement)
 */
const statementDeletion = {
  name: 'statement-deletion',
  category: 'Control-Flow',
  description: 'Removes critical statements like next() calls, return statements, or response calls',

  match(path) {
    if (!path.isExpressionStatement() && !path.isReturnStatement()) return false;

    // Target: next() calls in middleware
    if (path.isExpressionStatement()) {
      const expr = path.node.expression;
      if (
        expr.type === 'CallExpression' &&
        expr.callee.type === 'Identifier' &&
        expr.callee.name === 'next'
      ) {
        return true;
      }
    }

    // Target: return statements with res.status(...).json(...)
    if (path.isReturnStatement() && path.node.argument) {
      const code = path.toString();
      if (code.includes('res.status') || code.includes('res.json')) {
        return true;
      }
    }

    return false;
  },

  mutate(path, t) {
    const line = path.node.loc?.start?.line || '?';
    const original = path.toString().substring(0, 60);
    path.remove();
    return `Deleted statement '${original}...' at line ${line}`;
  },
};

/**
 * Status Code Alteration: Change HTTP status codes
 */
const statusCodeAlteration = {
  name: 'status-code-alteration',
  category: 'Logic/Operator',
  description: 'Changes HTTP status codes (e.g., 200 to 404, 201 to 500)',

  match(path) {
    if (!path.isCallExpression()) return false;
    const callee = path.node.callee;

    // Match res.status(NUMBER)
    if (
      callee.type === 'MemberExpression' &&
      callee.property.name === 'status' &&
      path.node.arguments.length === 1 &&
      path.node.arguments[0].type === 'NumericLiteral'
    ) {
      const code = path.node.arguments[0].value;
      return [200, 201, 400, 404, 500].includes(code);
    }
    return false;
  },

  mutate(path, t) {
    const arg = path.node.arguments[0];
    const original = arg.value;
    const swaps = {
      200: 404,
      201: 200,
      400: 200,
      404: 200,
      500: 200,
    };
    const replacement = swaps[original];
    if (!replacement) return null;

    arg.value = replacement;
    return `Changed status code ${original} to ${replacement} at line ${path.node.loc?.start?.line || '?'}`;
  },
};

/**
 * Response Key Alteration: Change JSON response object keys
 */
const responseKeyAlteration = {
  name: 'response-key-alteration',
  category: 'Syntax/Typo',
  description: 'Modifies expected JSON response keys (e.g., "data" to "dat", "error" to "err")',

  match(path) {
    if (!path.isObjectProperty()) return false;
    const key = path.node.key;
    if (key.type === 'Identifier') {
      return ['data', 'error', 'message', 'count', 'status'].includes(key.name);
    }
    if (key.type === 'StringLiteral') {
      return ['data', 'error', 'message', 'count', 'status'].includes(key.value);
    }
    return false;
  },

  mutate(path, t) {
    const key = path.node.key;
    const typos = {
      data: 'dat',
      error: 'err',
      message: 'msg',
      count: 'cnt',
      status: 'stat',
    };

    let original;
    if (key.type === 'Identifier') {
      original = key.name;
      key.name = typos[original] || original + '_x';
    } else {
      original = key.value;
      key.value = typos[original] || original + '_x';
    }

    return `Changed response key '${original}' to '${typos[original]}' at line ${path.node.loc?.start?.line || '?'}`;
  },
};

/**
 * Negation Insertion: Add ! before boolean expressions
 */
const negationInsertion = {
  name: 'negation-insertion',
  category: 'Logic/Operator',
  description: 'Inserts negation (!) before conditional expressions',

  match(path) {
    if (!path.isIfStatement()) return false;
    // Only negate simple conditions, not already negated ones
    const test = path.node.test;
    return test.type !== 'UnaryExpression' || test.operator !== '!';
  },

  mutate(path, t) {
    const line = path.node.loc?.start?.line || '?';
    path.node.test = t.unaryExpression('!', path.node.test);
    return `Inserted negation (!) in condition at line ${line}`;
  },
};

// Export all operators
const ALL_OPERATORS = [
  operatorReplacement,
  logicalOperatorReplacement,
  statementDeletion,
  statusCodeAlteration,
  responseKeyAlteration,
  negationInsertion,
];

module.exports = { ALL_OPERATORS };
