/**
 * Component name pattern matching
 * @packageDocumentation
 */

/**
 * Match a component name against a simple glob pattern (`*` = any characters,
 * `?` = one character). All other characters match literally.
 * @param name - Component name
 * @param pattern - Glob pattern
 * @returns true if the name matches
 */
export function matchComponentPattern(name: string, pattern: string): boolean {
  let source = '';
  let prev = '';
  for (const ch of pattern) {
    // Collapse runs of '*' so patterns like '****' cannot cause heavy backtracking
    if (ch === '*' && prev === '*') continue;
    prev = ch;
    if (ch === '*') source += '.*';
    else if (ch === '?') source += '.';
    else source += ch.replace(/[.+^${}()|[\]\\]/g, '\\$&');
  }
  return new RegExp(`^${source}$`).test(name);
}
