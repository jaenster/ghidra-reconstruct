/**
 * Step-First Walk Plugin
 *
 * Ghidra prints two list walks the same way:
 *
 *     while (pTileGrid != 0) {
 *       pNextTileGrid = pTileGrid->pRoomTileNext;
 *       Free(pMemory, pTileGrid, ...);
 *       pTileGrid = pNextTileGrid;
 *     }
 *
 * One saves the next link and frees the cursor: VC8 loads the link into a second register
 * and copies it back after the call (`mov esi, [ecx + 8]` ... `mov ecx, esi`, FreePlayerList
 * 004dc2b0). The other steps the cursor first and frees a copy of the node: the cursor's
 * register is reloaded through itself (`mov edx, esi; mov esi, [esi + 4]`,
 * DRLGROOMEX_FreeDrlgRoomTile 0066b4f0). For the second the source was
 *
 *     while (pTileGrid != 0) {
 *       pNextTileGrid = pTileGrid;
 *       pTileGrid = pTileGrid->pRoomTileNext;
 *       Free(pMemory, pNextTileGrid, ...);
 *     }
 *
 * The choice is per loop. The fact is the load's: the `=` of `N = V->F;` is a LOAD whose MOV
 * loads a register off that same register (reconstruct extract/store-bases.ts, kind `r`).
 * The saved local keeps its name and declaration and now holds the node.
 *
 * Shape: `while (V) { [T N;] N = V->F; S; V = N; }`, or the rotated `do { ... } while (N)`
 * (or `while (V)`), V and N locals or parameters of the function. Value-preserving, made only
 * when: S does not name N, stores V nowhere (no assignment, increment or address), declares
 * neither name and holds no break, continue, goto or label; N is named nowhere outside the
 * loop but in a bare declaration; neither has its address taken anywhere. Then V is the node
 * through S in the original, and N is in the rewrite; F is read before S in both; and V at
 * the loop's test is the old N in both. A rotated loop that tested N tests V.
 */

import { NodeKind } from '../../../ast/kinds.js';
import type {
  ASTNode, AssignExpr, BinaryExpr, CompoundStmt, DeclStmt, DoWhileStmt, Expression, ExprStmt, FunctionDecl,
  Identifier, MemberExpr, ParenExpr, Statement, UnaryExpr, VariableDecl, WhileStmt, CStyleCastExpr,
  IntegerLiteralExpr, PostfixExpr,
} from '../../../ast/nodes.js';
import { traverseAST } from '../../../ast/visitor.js';
import { Decl, Expr, Stmt } from '../../../ast/factory.js';
import { createTransformer, updateNode, cloneNode, type Transformer } from '../../transformer.js';
import type { TransformPlugin, PluginOptions } from '../types.js';
import { placed } from './access-order-evidence.js';
import type { StoreBaseFact } from './held-address-member.js';

export interface StepFirstWalkOptions extends PluginOptions {
  /** Parsed-text line -> its `=` facts (reconstruct extract/store-bases.ts); absent: nothing changes. */
  storeBases?: ReadonlyMap<number, readonly StoreBaseFact[]>;
  onSite?: (e: { function: string; cursor: string; node: string }) => void;
}

function unwrap(e: Expression): Expression {
  for (;;) {
    if (e.kind === NodeKind.ParenExpr) e = (e as ParenExpr).expression;
    else if (e.kind === NodeKind.CStyleCastExpr) e = (e as CStyleCastExpr).expression;
    else return e;
  }
}

const isId = (e: Expression | null | undefined, name: string): boolean =>
  !!e && unwrap(e).kind === NodeKind.Identifier && (unwrap(e) as Identifier).name === name;

function isNull(e: Expression): boolean {
  const x = unwrap(e);
  if (x.kind === NodeKind.IntegerLiteral) return (x as IntegerLiteralExpr).value === 0n;
  if (x.kind === NodeKind.NullptrLiteral) return true;
  return x.kind === NodeKind.Identifier && (x as Identifier).name === 'NULL';
}

/** The variable a loop condition tests for non-null: `V` or `V != 0`. */
function testedName(c: Expression): string | null {
  const x = unwrap(c);
  if (x.kind === NodeKind.Identifier) return (x as Identifier).name;
  if (x.kind === NodeKind.BinaryExpr && (x as BinaryExpr).operator === '!=') {
    const b = x as BinaryExpr;
    if (isNull(b.right) && unwrap(b.left).kind === NodeKind.Identifier) return (unwrap(b.left) as Identifier).name;
    if (isNull(b.left) && unwrap(b.right).kind === NodeKind.Identifier) return (unwrap(b.right) as Identifier).name;
  }
  return null;
}

/** `A = B;` as [A, B], or null. */
function assignOf(s: Statement): AssignExpr | null {
  if (s.kind !== NodeKind.ExprStmt) return null;
  const e = unwrap((s as ExprStmt).expression);
  return e.kind === NodeKind.AssignExpr && (e as AssignExpr).operator === '=' ? e as AssignExpr : null;
}

function singleDecl(s: Statement): VariableDecl | null {
  if (s.kind !== NodeKind.DeclStmt) return null;
  const d = (s as DeclStmt).declarations;
  return d.length === 1 && d[0].kind === NodeKind.VariableDecl ? d[0] as VariableDecl : null;
}

/** Every Identifier reference to `name` in n, leaving out member names and declared names. */
function references(n: ASTNode, name: string): Identifier[] {
  const out: Identifier[] = [];
  const visit = (x: ASTNode): void => {
    if (x.kind === NodeKind.Identifier) { if ((x as Identifier).name === name) out.push(x as Identifier); return; }
    for (const [k, v] of Object.entries(x)) {
      if (k === 'location') continue;
      if (x.kind === NodeKind.MemberExpr && k === 'member') continue;
      if (x.kind === NodeKind.VariableDecl && k === 'name') continue;
      if (Array.isArray(v)) { for (const c of v) if (c && typeof c === 'object' && 'kind' in c) visit(c as ASTNode); }
      else if (v && typeof v === 'object' && 'kind' in (v as object)) visit(v as ASTNode);
    }
  };
  visit(n);
  return out;
}

/** Whether n stores `name` or takes its address. */
function writes(n: ASTNode, name: string): boolean {
  for (const x of traverseAST(n)) {
    if (x.kind === NodeKind.AssignExpr && isId((x as AssignExpr).left, name)) return true;
    if (x.kind === NodeKind.PostfixExpr && isId((x as PostfixExpr).operand, name)) return true;
    if (x.kind === NodeKind.UnaryExpr && ['++', '--', '&'].includes((x as UnaryExpr).operator) && isId((x as UnaryExpr).operand, name)) return true;
  }
  return false;
}

const JUMPS = new Set<string>([NodeKind.BreakStmt, NodeKind.ContinueStmt, NodeKind.GotoStmt, NodeKind.LabelStmt]);

/** `name` replaced by `to` in every reference. */
function rename<T extends ASTNode>(n: T, name: string, to: string): T {
  const c = cloneNode(n) as T;
  for (const id of references(c, name)) id.name = to;
  return c;
}

/** The step-first rewrite of one loop, or null. */
function rewriteLoop(fn: FunctionDecl, loop: WhileStmt | DoWhileStmt, opts: StepFirstWalkOptions): Statement | null {
  if (loop.body.kind !== NodeKind.CompoundStmt) return null;
  const st = (loop.body as CompoundStmt).statements;
  let i = 0;
  const bare = st.length > 0 ? singleDecl(st[0]) : null;
  if (bare && !bare.initializer) i = 1;
  else if (bare) return null;
  if (st.length - i < 3) return null;
  // `N = V->F;` or `T N = V->F;`.
  const step = st[i];
  let n: string, load: Expression, stepDecl: VariableDecl | null = null;
  const a = assignOf(step);
  if (a && unwrap(a.left).kind === NodeKind.Identifier) { n = (unwrap(a.left) as Identifier).name; load = a.right; }
  else {
    stepDecl = singleDecl(step);
    if (!stepDecl || !stepDecl.initializer || stepDecl.initializer.kind === NodeKind.InitListExpr || bare) return null;
    n = stepDecl.name.name;
    load = stepDecl.initializer as Expression;
  }
  if (bare && bare.name.name !== n) return null;
  const m = unwrap(load);
  if (m.kind !== NodeKind.MemberExpr || !(m as MemberExpr).isArrow || unwrap((m as MemberExpr).object).kind !== NodeKind.Identifier) return null;
  const v = (unwrap((m as MemberExpr).object) as Identifier).name;
  if (v === n) return null;
  // `V = N;` last.
  const back = assignOf(st[st.length - 1]);
  if (!back || !isId(back.left, v) || !isId(back.right, n)) return null;
  // The loop tests V (a rotated one V or N).
  const tested = testedName(loop.condition);
  if (tested !== v && !(loop.kind === NodeKind.DoWhileStmt && tested === n)) return null;
  const s = st.slice(i + 1, st.length - 1);
  for (const x of s) {
    if (references(x, n).length > 0 || writes(x, v)) return null;
    for (const y of traverseAST(x)) {
      if (JUMPS.has(y.kind)) return null;
      if (y.kind === NodeKind.VariableDecl && [v, n].includes((y as VariableDecl).name.name)) return null;
    }
  }
  if (!s.some(x => references(x, v).length > 0)) return null;
  // Neither escapes; N is named nowhere outside the loop but in a bare declaration.
  for (const x of traverseAST(fn.body!)) {
    if (x.kind === NodeKind.UnaryExpr && (x as UnaryExpr).operator === '&' && (isId((x as UnaryExpr).operand, v) || isId((x as UnaryExpr).operand, n))) return null;
  }
  const inside = new Set(references(loop, n));
  if (references(fn.body!, n).some(r => !inside.has(r))) return null;
  for (const x of traverseAST(fn.body!)) {
    if (x.kind === NodeKind.VariableDecl && (x as VariableDecl).name.name === n && x !== bare && x !== stepDecl && (x as VariableDecl).initializer) return null;
  }
  // V and N belong to the function.
  const declared = new Set<string>(fn.parameters.map(p => (p as unknown as { name?: Identifier }).name?.name ?? ''));
  for (const x of traverseAST(fn.body!)) if (x.kind === NodeKind.VariableDecl) declared.add((x as VariableDecl).name.name);
  if (!declared.has(v) || !declared.has(n)) return null;
  // The fact: the load of the link reloads the cursor's register through itself.
  if (!placed(step) || step.location.start.line !== step.location.end.line) return null;
  const facts = opts.storeBases?.get(step.location.start.line);
  if (!facts?.some(f => f.ord === 0 && f.kind === 'r')) return null;

  const copy: Statement = bare || stepDecl
    ? Stmt.declStmt([Decl.variable(n, cloneNode((bare ?? stepDecl)!.type), Expr.identifier(v))])
    : Stmt.expr(Expr.assign(Expr.identifier(n), Expr.identifier(v)));
  const stepped = Stmt.expr(Expr.assign(Expr.identifier(v), cloneNode(load)));
  const body = updateNode(loop.body as CompoundStmt, {
    statements: [copy, stepped, ...s.map(x => rename(x, v, n))],
  } as Partial<CompoundStmt>);
  const condition = tested === n ? rename(loop.condition, n, v) : loop.condition;
  opts.onSite?.({ function: (fn as unknown as { name?: { name?: string } }).name?.name ?? '', cursor: v, node: n });
  return updateNode(loop, { body, condition } as Partial<WhileStmt>);
}

function rewriteFunction(fn: FunctionDecl, opts: StepFirstWalkOptions): FunctionDecl | undefined {
  if (!fn.body || !opts.storeBases) return undefined;
  let changed = false;
  const visit = (n: ASTNode): ASTNode => {
    let out = n;
    for (const [k, v] of Object.entries(n)) {
      if (k === 'location') continue;
      if (Array.isArray(v)) {
        const mapped = v.map(x => x && typeof x === 'object' && 'kind' in x ? visit(x as ASTNode) : x);
        if (mapped.some((x, j) => x !== v[j])) out = updateNode(out, { [k]: mapped } as Partial<ASTNode>);
      } else if (v && typeof v === 'object' && 'kind' in (v as object)) {
        const r = visit(v as ASTNode);
        if (r !== v) out = updateNode(out, { [k]: r } as Partial<ASTNode>);
      }
    }
    if (out.kind === NodeKind.WhileStmt || out.kind === NodeKind.DoWhileStmt) {
      const r = rewriteLoop(fn, out as WhileStmt | DoWhileStmt, opts);
      if (r) { changed = true; return r; }
    }
    return out;
  };
  const body = visit(fn.body);
  return changed ? updateNode(fn, { body } as Partial<FunctionDecl>) : undefined;
}

export const stepFirstWalkPlugin: TransformPlugin = {
  id: 'step-first-walk',
  name: 'Step-First Walk',
  description: 'A list walk whose cursor the original reloads through itself steps first and frees a copy',
  version: '1.0.0',
  defaultEnabled: true,
  priority: 989.9945,
  tags: ['matching'],
  createTransformer: (options: StepFirstWalkOptions = {}): Transformer => createTransformer({
    visitFunctionDecl(node: FunctionDecl): ASTNode | undefined {
      return rewriteFunction(node, options);
    },
  }),
};
