/**
 * Custom ESLint rules enforcing explicit state machines in the frontend.
 */

const FLAG_NAME = /^(is|has|loading|saving|submitting|deleting|archiving|confirming|pending|working|cancelling|retrying|generating)/i

export const noFlagSoup = {
  meta: {
    type: 'suggestion',
    docs: {
      description: 'Disallow 4+ competing boolean lifecycle flags in a single hook or component; use useMachine/defineMachine instead.',
    },
    schema: [],
    messages: {
      flagSoup: 'Found {{count}} boolean lifecycle flags in {{name}}. Consolidate them into an explicit state machine via defineMachine/useMachine.',
    },
  },
  create(context) {
    const stack = []

    function enterFn(node) {
      const name = node.id?.name
        ?? (node.parent?.type === 'VariableDeclarator' && node.parent.id?.type === 'Identifier' ? node.parent.id.name : 'function')
      stack.push({ node, name, flags: 0 })
    }

    function exitFn() {
      const top = stack.pop()
      if (top && top.flags >= 4) {
        context.report({
          node: top.node,
          messageId: 'flagSoup',
          data: { count: String(top.flags), name: top.name },
        })
      }
    }

    return {
      FunctionDeclaration: enterFn,
      'FunctionDeclaration:exit': exitFn,
      FunctionExpression: enterFn,
      'FunctionExpression:exit': exitFn,
      ArrowFunctionExpression: enterFn,
      'ArrowFunctionExpression:exit': exitFn,
      VariableDeclarator(node) {
        if (stack.length === 0) return
        if (node.id?.type !== 'ArrayPattern' || node.id.elements.length === 0) return
        if (node.init?.type !== 'CallExpression') return
        const callee = node.init.callee
        const isUseState = (callee?.type === 'Identifier' && callee.name === 'useState')
          || (callee?.type === 'MemberExpression' && callee.property?.name === 'useState')
        if (!isUseState) return
        const arg0 = node.init.arguments?.[0]
        if (arg0?.type !== 'Literal' || typeof arg0.value !== 'boolean') return
        const firstEl = node.id.elements[0]
        if (firstEl?.type === 'Identifier' && FLAG_NAME.test(firstEl.name)) {
          stack[stack.length - 1].flags += 1
        }
      },
    }
  },
}

export const stateTableRefuses = {
  meta: {
    type: 'problem',
    docs: {
      description: 'Require defineMachine() transition tables to declare explicit state rows (no empty or wildcard tables).',
    },
    schema: [],
    messages: {
      emptyTable: 'defineMachine() must declare a non-empty explicit transitions object.',
      wildcardRow: 'Transition tables must name explicit state tags rather than wildcards (*).',
    },
  },
  create(context) {
    return {
      CallExpression(node) {
        if (node.callee?.type !== 'Identifier' || node.callee.name !== 'defineMachine') return
        const spec = node.arguments?.[0]
        if (!spec || spec.type !== 'ObjectExpression') return
        const transitionsProp = spec.properties.find(
          (prop) => prop.type === 'Property' && prop.key?.type === 'Identifier' && prop.key.name === 'transitions',
        )
        if (!transitionsProp || transitionsProp.value?.type !== 'ObjectExpression') {
          context.report({ node: spec, messageId: 'emptyTable' })
          return
        }
        const rows = transitionsProp.value.properties
        if (rows.length === 0) {
          context.report({ node: transitionsProp.value, messageId: 'emptyTable' })
          return
        }
        for (const row of rows) {
          if (row.type !== 'Property') continue
          const keyName = row.key?.type === 'Literal' ? String(row.key.value) : row.key?.name
          if (keyName === '*' || keyName === 'any') {
            context.report({ node: row, messageId: 'wildcardRow' })
          }
        }
      },
    }
  },
}

export const noConfirmDialogSyncReset = {
  meta: {
    type: 'problem',
    docs: {
      description: 'Disallow unguarded inline state reset arrows on ConfirmDialog onClose; use a machine dispatch or working-guarded callback.',
    },
    schema: [],
    messages: {
      syncReset: 'Do not pass an unguarded inline setter reset to ConfirmDialog onClose; dispatch CANCEL on a state machine so in-flight confirms cannot be clobbered.',
    },
  },
  create(context) {
    return {
      JSXOpeningElement(node) {
        if (node.name?.type !== 'JSXIdentifier' || node.name.name !== 'ConfirmDialog') return
        for (const attr of node.attributes) {
          if (attr.type !== 'JSXAttribute' || attr.name?.name !== 'onClose') continue
          const expr = attr.value?.type === 'JSXExpressionContainer' ? attr.value.expression : null
          if (!expr || expr.type !== 'ArrowFunctionExpression') continue
          if (
            expr.body?.type === 'CallExpression'
            && expr.body.callee?.type === 'Identifier'
            && /^set[A-Z]/.test(expr.body.callee.name)
          ) {
            context.report({ node: attr, messageId: 'syncReset' })
          }
        }
      },
    }
  },
}
