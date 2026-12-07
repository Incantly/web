/**
 * Custom ESLint architecture and style rules for the frontend.
 */

const RAW_COLOR_PATTERN = /(#[0-9a-fA-F]{3,8}\b|\brgba?\s*\(|\bhsla?\s*\(|--palette-)/
const AI_CREDIT_PATTERN = /\b(co-authored-by:\s*(claude|anthropic|chatgpt|openai|copilot)|generated\s+by\s+(claude|chatgpt|anthropic|openai)|written\s+by\s+(claude|chatgpt))\b/i

export const noDirectV1Fetch = {
  meta: {
    type: 'problem',
    docs: {
      description: 'Disallow raw fetch("/v1/...") calls outside src/lib/api/; use apiFetch() wrappers instead.',
    },
    schema: [],
    messages: {
      directFetch: 'Do not call fetch() directly against /v1/* outside src/lib/api/. Use an apiFetch() module instead.',
    },
  },
  create(context) {
    const filename = context.filename ?? context.getFilename?.() ?? ''
    if (filename.includes('/lib/api/') || filename.endsWith('.test.ts') || filename.endsWith('.test.tsx')) {
      return {}
    }
    return {
      CallExpression(node) {
        if (node.callee?.type !== 'Identifier' || node.callee.name !== 'fetch') return
        const arg0 = node.arguments?.[0]
        if (!arg0) return
        if (arg0.type === 'Literal' && typeof arg0.value === 'string' && arg0.value.includes('/v1/')) {
          context.report({ node, messageId: 'directFetch' })
        } else if (
          arg0.type === 'TemplateLiteral'
          && arg0.quasis.some((q) => q.value.raw.includes('/v1/'))
        ) {
          context.report({ node, messageId: 'directFetch' })
        }
      },
    }
  },
}

export const noRawColors = {
  meta: {
    type: 'problem',
    docs: {
      description: 'Disallow raw hex/rgb/hsl colors and --palette-* tokens in product JSX; use semantic --ui-* / Tailwind theme tokens.',
    },
    schema: [],
    messages: {
      rawColor: 'Avoid raw color values or --palette-* in product UI components; use semantic theme tokens instead.',
    },
  },
  create(context) {
    const filename = context.filename ?? context.getFilename?.() ?? ''
    if (!filename.includes('/components/product/') && !filename.endsWith('<input>')) return {}
    if (filename.endsWith('.test.ts') || filename.endsWith('.test.tsx')) return {}
    return {
      JSXAttribute(node) {
        const name = node.name?.name
        if (name !== 'className' && name !== 'style') return
        const checkString = (str, reportNode) => {
          if (typeof str === 'string' && RAW_COLOR_PATTERN.test(str)) {
            context.report({ node: reportNode, messageId: 'rawColor' })
          }
        }
        if (node.value?.type === 'Literal') {
          checkString(node.value.value, node.value)
        } else if (node.value?.type === 'JSXExpressionContainer') {
          const expr = node.value.expression
          if (expr.type === 'Literal') checkString(expr.value, expr)
          else if (expr.type === 'TemplateLiteral') {
            for (const quasi of expr.quasis) checkString(quasi.value.raw, expr)
          } else if (expr.type === 'ObjectExpression') {
            for (const prop of expr.properties) {
              if (prop.type === 'Property' && prop.value?.type === 'Literal') {
                checkString(prop.value.value, prop.value)
              }
            }
          }
        }
      },
    }
  },
}

export const noAiCredit = {
  meta: {
    type: 'problem',
    docs: {
      description: 'Disallow AI attribution/credit strings in source code or comments.',
    },
    schema: [],
    messages: {
      aiCredit: 'Remove AI attribution text from source code and comments.',
    },
  },
  create(context) {
    return {
      Program(node) {
        const sourceCode = context.sourceCode ?? context.getSourceCode?.()
        for (const comment of sourceCode.getAllComments()) {
          if (AI_CREDIT_PATTERN.test(comment.value)) {
            context.report({ loc: comment.loc, messageId: 'aiCredit' })
          }
        }
      },
      Literal(node) {
        if (typeof node.value === 'string' && AI_CREDIT_PATTERN.test(node.value)) {
          context.report({ node, messageId: 'aiCredit' })
        }
      },
    }
  },
}
