/**
 * UX Wave 6 — Tiny ICU MessageFormat parser.
 *
 * Supports the three patterns we actually use in W1–W8 surfaces:
 *   "Hello {name}"
 *   "{count, plural, one {1 mission} other {# missions}}"
 *   "{role, select, professor {Professor view} student {Student view} other {Default}}"
 *
 * Not supported (intentional): nested plurals, offset, gender, ordinals,
 * date/number style overrides inside the template (use Intl wrappers in
 * format.ts instead). For anything beyond these, prefer composing
 * pre-formatted strings via the format helpers and feeding the result
 * back into a `{var}` slot.
 */

type Params = Record<string, string | number | boolean>;

export function formatICU(
  template: string,
  params: Params,
  locale: string = "en",
): string {
  let out = "";
  let i = 0;
  while (i < template.length) {
    const ch = template[i];
    if (ch === "{") {
      const { value, next } = readExpression(template, i + 1, params, locale);
      out += value;
      i = next;
    } else {
      out += ch;
      i++;
    }
  }
  return out;
}

function readExpression(
  src: string,
  start: number,
  params: Params,
  locale: string,
): { value: string; next: number } {
  let i = start;
  i = skipWhitespace(src, i);
  const nameStart = i;
  while (i < src.length && /[\w-]/.test(src[i] ?? "")) i++;
  const name = src.slice(nameStart, i);
  i = skipWhitespace(src, i);
  if (src[i] === "}") {
    const value = params[name];
    return {
      value: value === undefined ? `{${name}}` : String(value),
      next: i + 1,
    };
  }
  if (src[i] !== ",") {
    // malformed; consume to next '}' and return the literal
    const close = src.indexOf("}", i);
    return {
      value: src.slice(start - 1, close + 1),
      next: close + 1,
    };
  }
  i++; // skip ','
  i = skipWhitespace(src, i);
  const kindStart = i;
  while (i < src.length && /\w/.test(src[i] ?? "")) i++;
  const kind = src.slice(kindStart, i);
  i = skipWhitespace(src, i);
  if (src[i] === ",") i++;
  i = skipWhitespace(src, i);
  const { branches, next } = readBranches(src, i);
  const raw = params[name];
  let chosen = "";
  if (kind === "plural") {
    const count = typeof raw === "number" ? raw : Number(raw);
    if (Number.isFinite(count)) {
      const rule = new Intl.PluralRules(locale).select(count);
      chosen = branches[`=${count}`] ?? branches[rule] ?? branches.other ?? "";
      chosen = chosen.replace(/#/g, String(count));
    } else {
      chosen = branches.other ?? "";
    }
  } else if (kind === "select") {
    chosen = branches[String(raw)] ?? branches.other ?? "";
  } else {
    chosen = `{${name}}`;
  }
  // Recursively expand nested {var} interpolations inside the chosen branch.
  const expanded = formatICU(chosen, params, locale);
  return { value: expanded, next };
}

function readBranches(
  src: string,
  start: number,
): { branches: Record<string, string>; next: number } {
  const branches: Record<string, string> = {};
  let i = start;
  while (i < src.length && src[i] !== "}") {
    i = skipWhitespace(src, i);
    if (src[i] === "}") break;
    const labelStart = i;
    while (i < src.length && /[\w=#-]/.test(src[i] ?? "")) i++;
    const label = src.slice(labelStart, i);
    i = skipWhitespace(src, i);
    if (src[i] !== "{") break;
    i++; // skip {
    let depth = 1;
    const bodyStart = i;
    while (i < src.length && depth > 0) {
      const c = src[i];
      if (c === "{") depth++;
      else if (c === "}") depth--;
      if (depth > 0) i++;
    }
    branches[label] = src.slice(bodyStart, i);
    i++; // skip closing }
    i = skipWhitespace(src, i);
  }
  return { branches, next: i + 1 }; // +1 to consume outer '}'
}

function skipWhitespace(src: string, i: number): number {
  while (i < src.length && /\s/.test(src[i] ?? "")) i++;
  return i;
}
