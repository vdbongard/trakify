function escapeRegExp(literal) {
  return literal.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// Translates the Firebase Hosting / Superstatic minimatch glob subset used in
// firebase.json (recursive `/**/`, trailing `/**`, `*`, flat `@(a|b)` extglobs,
// and glob-slasher leading-slash normalization) into a RegExp pattern string.
// Throws on unsupported glob metacharacters so future rules never silently diverge.
function globToRegExpPattern(glob) {
  let pattern = '';
  let i = 0;

  while (i < glob.length) {
    if (glob.startsWith('/**/', i)) {
      pattern += '/(?:.*/)?';
      i += 4;
      continue;
    }

    if (glob.startsWith('/**', i) && i + 3 === glob.length) {
      pattern += '/.*';
      i += 3;
      continue;
    }

    if (glob.startsWith('**', i)) {
      throw new Error(`Unsupported '**' glob placement in "${glob}"`);
    }

    const character = glob[i];

    if (character === '@' && glob[i + 1] === '(') {
      const closeIndex = glob.indexOf(')', i + 2);
      if (closeIndex === -1) {
        throw new Error(`Unclosed '@(' extglob in "${glob}"`);
      }
      const alternatives = glob.slice(i + 2, closeIndex).split('|');
      if (alternatives.some((alt) => /[?*+@![\]{}()]/.test(alt))) {
        throw new Error(`Unsupported nested glob syntax inside '@(...)' in "${glob}"`);
      }
      pattern += `(?:${alternatives.map(escapeRegExp).join('|')})`;
      i = closeIndex + 1;
      continue;
    }

    if (character === '*') {
      pattern += '[^/]*';
      i++;
      continue;
    }

    if ('?+![]{}()'.includes(character)) {
      throw new Error(`Unsupported glob metacharacter "${character}" in "${glob}"`);
    }

    pattern += escapeRegExp(character);
    i++;
  }

  return pattern;
}

export function compileFirebaseHeaderRules(rules) {
  return rules.map((rule) => {
    const normalizedSource = rule.source.startsWith('/') ? rule.source : `/${rule.source}`;
    return {
      pattern: new RegExp(`^${globToRegExpPattern(normalizedSource)}$`),
      headers: rule.headers,
    };
  });
}

export function mergeHeaders(...headerSets) {
  const byLower = new Map();
  for (const headers of headerSets) {
    for (const [key, value] of Object.entries(headers)) {
      byLower.set(key.toLowerCase(), { key, value });
    }
  }
  const merged = {};
  for (const { key, value } of byLower.values()) {
    merged[key] = value;
  }
  return merged;
}

export function resolveFirebaseHeaders(pathname, compiledRules) {
  const byLower = new Map();
  for (const rule of compiledRules) {
    if (rule.pattern.test(pathname)) {
      for (const header of rule.headers) {
        byLower.set(header.key.toLowerCase(), header);
      }
    }
  }
  const resolved = {};
  for (const { key, value } of byLower.values()) {
    resolved[key] = value;
  }
  return resolved;
}
