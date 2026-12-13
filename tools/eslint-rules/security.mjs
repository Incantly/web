/**
 * Custom ESLint security rules for the frontend.
 */

function isSafeLiteralHref(value) {
  return typeof value === 'string' && (
    value === ''
    || value.startsWith('/')
    || value.startsWith('#')
    || value.startsWith('https://')
    || value.startsWith('mailto:')
  )
}

function isWrappedInSafeUrl(node) {
  return node?.type === 'CallExpression'
    && node.callee?.type === 'Identifier'
    && /^(safeExternalUrl|safeHref|youtubeLink|authRedirect|signInUrl)$/i.test(node.callee.name)
}

function isSameOriginUrlExpr(node) {
  if (!node) return false
  if (node.type === 'MemberExpression' && node.property?.name === 'href') {
    return isSameOriginUrlExpr(node.object)
  }
  if (node.type === 'NewExpression' && node.callee?.name === 'URL') {
    const arg0 = node.arguments?.[0]
    if (arg0?.type === 'Literal' && typeof arg0.value === 'string' && arg0.value.startsWith('/')) return true
    if (arg0?.type === 'TemplateLiteral' && arg0.quasis[0]?.value?.raw?.startsWith('/')) return true
  }
  return false
}

function collectSafeUrlInit(node, safeVars) {
  if (node.id?.type !== 'Identifier') return
  const init = node.init
  if (!init) return
  if (
    isWrappedInSafeUrl(init)
    || isSameOriginUrlExpr(init)
    || (init.type === 'ConditionalExpression' && (isWrappedInSafeUrl(init.consequent) || isWrappedInSafeUrl(init.alternate)))
  ) {
    safeVars.add(node.id.name)
  }
}

export const noUnsafeHref = {
  meta: {
    type: 'problem',
    docs: {
      description: 'Require external or dynamic <a href> URLs to be static safe paths/https literals or validated with safeExternalUrl().',
    },
    schema: [],
    messages: {
      unsafeHref: 'Dynamic or non-https href must be validated with safeExternalUrl() to prevent javascript:/data: URL injection.',
    },
  },
  create(context) {
    const safeVars = new Set()
    return {
      VariableDeclarator(node) {
        collectSafeUrlInit(node, safeVars)
      },
      JSXAttribute(node) {
        if (node.name?.name !== 'href') return
        const parent = node.parent
        if (parent?.type !== 'JSXOpeningElement' || parent.name?.type !== 'JSXIdentifier') return
        if (parent.name.name !== 'a') return
        if (!node.value) return
        if (node.value.type === 'Literal') {
          if (!isSafeLiteralHref(node.value.value)) {
            context.report({ node, messageId: 'unsafeHref' })
          }
          return
        }
        if (node.value.type !== 'JSXExpressionContainer') return
        const expr = node.value.expression
        if (expr.type === 'Literal') {
          if (!isSafeLiteralHref(expr.value)) {
            context.report({ node, messageId: 'unsafeHref' })
          }
          return
        }
        if (expr.type === 'TemplateLiteral' && expr.quasis[0]?.value?.raw) {
          const prefix = expr.quasis[0].value.raw
          if (prefix.startsWith('/') || prefix.startsWith('#') || prefix.startsWith('https://') || prefix.startsWith('mailto:')) {
            return
          }
        }
        if (isWrappedInSafeUrl(expr) || isSameOriginUrlExpr(expr)) return
        if (expr.type === 'LogicalExpression' && (isWrappedInSafeUrl(expr.left) || isSafeLiteralHref(expr.right?.value))) {
          return
        }
        if (expr.type === 'Identifier' && (safeVars.has(expr.name) || /^safe[A-Z]/.test(expr.name))) return
        context.report({ node, messageId: 'unsafeHref' })
      },
    }
  },
}

export const noUnsafeRedirect = {
  meta: {
    type: 'problem',
    docs: {
      description: 'Disallow passing unvalidated dynamic URLs to window.location.assign/replace/href or window.open.',
    },
    schema: [],
    messages: {
      unsafeRedirect: 'Validate dynamic redirect URLs with safeExternalUrl() before passing them to window.location or window.open.',
    },
  },
  create(context) {
    const safeVars = new Set()

    function isSafeTarget(arg) {
      if (!arg) return true
      if (arg.type === 'Literal' && typeof arg.value === 'string' && (arg.value === '' || arg.value.startsWith('/'))) return true
      if (arg.type === 'TemplateLiteral' && arg.quasis[0]?.value?.raw?.startsWith('/')) return true
      if (isWrappedInSafeUrl(arg) || isSameOriginUrlExpr(arg)) return true
      if (arg.type === 'BinaryExpression' && arg.operator === '+' && isSafeTarget(arg.left)) return true
      if (arg.type === 'Identifier' && (safeVars.has(arg.name) || /^(safe|target)/i.test(arg.name))) return true
      return false
    }

    return {
      VariableDeclarator(node) {
        collectSafeUrlInit(node, safeVars)
      },
      CallExpression(node) {
        if (node.callee?.type !== 'MemberExpression') return
        const obj = node.callee.object
        const prop = node.callee.property?.name
        const isLocationCall = (prop === 'assign' || prop === 'replace')
          && obj?.type === 'MemberExpression'
          && obj.object?.name === 'window'
          && obj.property?.name === 'location'
        const isWindowOpen = prop === 'open' && obj?.type === 'Identifier' && obj.name === 'window'
        if (!isLocationCall && !isWindowOpen) return
        const target = node.arguments?.[0]
        if (!isSafeTarget(target)) {
          context.report({ node, messageId: 'unsafeRedirect' })
        }
      },
      AssignmentExpression(node) {
        if (
          node.left?.type === 'MemberExpression'
          && node.left.property?.name === 'href'
          && node.left.object?.type === 'MemberExpression'
          && node.left.object.object?.name === 'window'
          && node.left.object.property?.name === 'location'
        ) {
          if (!isSafeTarget(node.right)) {
            context.report({ node, messageId: 'unsafeRedirect' })
          }
        }
      },
    }
  },
}

export const noRawHtmlInjection = {
  meta: {
    type: 'problem',
    docs: {
      description: 'Disallow dangerouslySetInnerHTML, innerHTML, outerHTML, and document.write (exempts JSON-LD scripts and KaTeX renderToString).',
    },
    schema: [],
    messages: {
      rawHtml: 'Avoid raw HTML injection ({{api}}). Render structured React elements instead.',
    },
  },
  create(context) {
    function isTrustedKatexOrJsonLd(attrNode) {
      const parent = attrNode.parent
      if (parent?.type === 'JSXOpeningElement' && parent.name?.name === 'script') {
        const typeAttr = parent.attributes.find((a) => a.type === 'JSXAttribute' && a.name?.name === 'type')
        if (typeAttr?.value?.type === 'Literal' && typeAttr.value.value === 'application/ld+json') {
          return true
        }
      }
      const source = context.sourceCode?.getText?.(attrNode.value) ?? ''
      if (source.includes('renderToString') || source.includes('katex') || source.includes('renderMath')) {
        return true
      }
      return false
    }

    return {
      JSXAttribute(node) {
        if (node.name?.name === 'dangerouslySetInnerHTML' && !isTrustedKatexOrJsonLd(node)) {
          context.report({ node, messageId: 'rawHtml', data: { api: 'dangerouslySetInnerHTML' } })
        }
      },
      AssignmentExpression(node) {
        if (
          node.left?.type === 'MemberExpression'
          && (node.left.property?.name === 'innerHTML' || node.left.property?.name === 'outerHTML')
        ) {
          context.report({ node, messageId: 'rawHtml', data: { api: node.left.property.name } })
        }
      },
      CallExpression(node) {
        if (
          node.callee?.type === 'MemberExpression'
          && node.callee.object?.name === 'document'
          && (node.callee.property?.name === 'write' || node.callee.property?.name === 'writeln')
        ) {
          context.report({ node, messageId: 'rawHtml', data: { api: `document.${node.callee.property.name}` } })
        }
      },
    }
  },
}

export const noUnscopedQueryKey = {
  meta: {
    type: 'problem',
    docs: {
      description: 'Require authenticated React Query keys in src/hooks/ to include a dynamic scope (such as userId) instead of static string-only arrays.',
    },
    schema: [],
    messages: {
      unscopedKey: 'React Query queryKey in hooks must be scoped by userId (not a static string-only array) to prevent cross-account cache bleed.',
    },
  },
  create(context) {
    const filename = context.filename ?? context.getFilename?.() ?? ''
    if (!filename.includes('/hooks/') && !filename.endsWith('<input>')) return {}
    return {
      CallExpression(node) {
        const callee = node.callee
        if (callee?.type !== 'Identifier') return
        if (callee.name !== 'useQuery' && callee.name !== 'useInfiniteQuery') return
        const arg0 = node.arguments?.[0]
        if (!arg0 || arg0.type !== 'ObjectExpression') return
        const qk = arg0.properties.find(
          (prop) => prop.type === 'Property' && prop.key?.type === 'Identifier' && prop.key.name === 'queryKey',
        )
        if (!qk || qk.value?.type !== 'ArrayExpression') return
        const elements = qk.value.elements
        if (elements.length > 0 && elements.every((el) => el && el.type === 'Literal' && typeof el.value === 'string')) {
          context.report({ node: qk.value, messageId: 'unscopedKey' })
        }
      },
    }
  },
}
