/**
 * Minimal model of React's double-buffered fiber trees for tests.
 *
 * React keeps two versions of every fiber (`current` and `alternate`). On each
 * commit the work-in-progress tree becomes current. Untouched subtrees are
 * reused: the parent's new fiber points at the very same child objects as its
 * alternate. Component fibers whose render function ran carry the
 * `PerformedWork` flag (1).
 */
import type { FiberNode } from '../../../src/types.js';
import { FiberTag } from '../../../src/core/fiber.js';

export interface Spec {
  name: string;
  tag?: number;
  props?: Record<string, unknown>;
  children?: Spec[];
}

export function fn(name: string): () => null {
  const f = (): null => null;
  Object.defineProperty(f, 'name', { value: name });
  return f;
}

const types = new Map<string, () => null>();
function typeFor(name: string): () => null {
  let t = types.get(name);
  if (!t) {
    t = fn(name);
    types.set(name, t);
  }
  return t;
}

export function makeFiber(spec: Spec, parent: FiberNode | null = null): FiberNode {
  const fiber: FiberNode = {
    tag: spec.tag ?? FiberTag.FunctionComponent,
    type: spec.tag === FiberTag.HostRoot ? null : typeFor(spec.name),
    key: null,
    stateNode: null,
    return: parent,
    child: null,
    sibling: null,
    memoizedProps: spec.props ?? {},
    memoizedState: null,
    alternate: null,
    flags: 1,
  };
  let prev: FiberNode | null = null;
  for (const childSpec of spec.children ?? []) {
    const child = makeFiber(childSpec, fiber);
    if (prev) prev.sibling = child;
    else fiber.child = child;
    prev = child;
  }
  return fiber;
}

/** Find a fiber by component name in a tree */
export function find(root: FiberNode, name: string): FiberNode {
  const stack: FiberNode[] = [root];
  while (stack.length > 0) {
    const f = stack.pop()!;
    const t = f.type as { name?: string } | null;
    if (t?.name === name) return f;
    if (f.sibling) stack.push(f.sibling);
    if (f.child) stack.push(f.child);
  }
  throw new Error(`fiber ${name} not found`);
}

/**
 * Produce the next committed tree: `rendered` names re-render (their direct
 * children are cloned too, like React does when a parent renders); everything
 * else bails out. Returns the new current root.
 */
export function commit(
  current: FiberNode,
  rendered: Set<string>,
  newProps: Record<string, Record<string, unknown>> = {}
): FiberNode {
  const clone = (
    fiber: FiberNode,
    parent: FiberNode | null,
    parentRendered: boolean
  ): FiberNode => {
    const name = (fiber.type as { name?: string } | null)?.name ?? 'Root';
    const didRender = rendered.has(name);
    const next: FiberNode = {
      ...fiber,
      return: parent,
      alternate: fiber,
      memoizedProps:
        newProps[name] ??
        (parentRendered ? { ...(fiber.memoizedProps ?? {}) } : fiber.memoizedProps),
      flags: didRender ? 1 : 0,
      child: null,
      sibling: null,
    };
    fiber.alternate = next;

    // Does anything below need work?
    const subtreeHasWork = (f: FiberNode | null): boolean => {
      for (let c = f; c; c = c.sibling) {
        const n = (c.type as { name?: string } | null)?.name ?? '';
        if (rendered.has(n) || subtreeHasWork(c.child)) return true;
      }
      return false;
    };

    if (!didRender && !subtreeHasWork(fiber.child) && fiber.tag !== FiberTag.HostRoot) {
      // Bail out: reuse the exact same child objects
      next.child = fiber.child;
      return next;
    }

    let prev: FiberNode | null = null;
    for (let c = fiber.child; c; c = c.sibling) {
      const nc = clone(c, next, didRender);
      if (prev) prev.sibling = nc;
      else next.child = nc;
      prev = nc;
    }
    return next;
  };
  return clone(current, null, false);
}
