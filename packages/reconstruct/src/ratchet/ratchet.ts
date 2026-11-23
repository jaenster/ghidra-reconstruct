/**
 * The MATCH ratchet: regenerating the tree never silently replaces a body that byte-matched
 * the original with one that might not, and never overwrites a body pinned by hand.
 *
 * Capture takes a function's body from a tree (the measured one for `match`, the hand-edited
 * one for `pin`) with the binding of every reference. Apply runs on every generated tree,
 * full regen and live daemon alike (codegen/index.ts writeProject): per record it compares
 * the fresh body with the stored one modulo spelling, and where they differ prints the stored
 * body again under the current names. See docs/ratchet.md.
 */
import { matchParams, paramIds, type ParamMatch } from './params.js';
import { migrateBinding, migrateStored, renameTypeSpelling, type PreviousTree } from './previous.js';
import { bindSites, bodyFormSites, bindingKey, scanSites, siteSpellings, type Binding, type SiteScan } from './refs.js';
import { rewriteBody } from './rewrite.js';
import { carryStaticLocals } from './static-locals.js';
import { bodyHash, isHandOwned, type RatchetRecord, type RecordKind, type StoredBody } from './store.js';
import type { SymbolIndex } from './symbol-index.js';
import { TokenKind } from '@ghidra-mcp/cpp-parser';
import { definitionSignature, lexTokens, misparsedTypes, type FunctionExtent } from './scan.js';
import { neutralParamRetype, neutralReturnRetype } from './neutral.js';

export interface Located {
  file: string;
  extent: FunctionExtent;
  text: string;
  /** The definition, signature and body. */
  definition: string;
  scope: string[];
}

export function locate(index: SymbolIndex, address: string): Located | undefined {
  const e = index.extents.get(address);
  if (!e) return undefined;
  const text = index.texts.get(e.file);
  if (text === undefined) return undefined;
  return {
    file: e.file,
    extent: e.extent,
    text,
    definition: text.slice(e.extent.start, e.extent.end),
    scope: [...e.extent.scope, ...e.extent.declarator.slice(0, -1)],
  };
}

export function storeBody(index: SymbolIndex, address: string): { body?: StoredBody; scan?: SiteScan; bindings?: Array<Binding | undefined>; error?: string } {
  const loc = locate(index, address);
  if (!loc) return { error: 'not defined in the tree' };
  const scan = scanSites(loc.definition);
  if (!scan) return { error: 'does not parse' };
  const bindings = bindSites(scan, index, loc.scope);
  const body: StoredBody = {
    address,
    name: index.fnByAddr.get(address)?.qname ?? [...loc.scope, loc.extent.declarator[loc.extent.declarator.length - 1]].join('::'),
    file: loc.file,
    scope: loc.scope,
    text: loc.definition,
    params: scan.params,
    ...(index.fnByAddr.get(address)?.storage && sameNames(index.fnByAddr.get(address)!.params, scan.params) ? { paramStorage: index.fnByAddr.get(address)!.storage } : {}),
    ...(index.fnByAddr.get(address)?.paramTypes ? { paramTypes: index.fnByAddr.get(address)!.paramTypes } : {}),
    ...(index.fnByAddr.get(address)?.retText !== undefined ? { ret: index.fnByAddr.get(address)!.retText } : {}),
    siteHash: scan.siteHash,
    bindings: bindings.flatMap((b, i) => (b ? [[i, b] as [number, Binding]] : [])),
  };
  return { body, scan, bindings };
}

/**
 * The file-static callees whose bodies decide a function's code: VC8 gives a static function
 * a custom register convention and may inline it, so the caller's bytes follow the callee's
 * shape. Transitive, same file only.
 */
export function staticClosure(index: SymbolIndex, root: string, bindingsOf: (a: string) => Array<Binding | undefined> | undefined): string[] {
  const file = index.extents.get(root)?.file;
  const out: string[] = [];
  const seen = new Set([root]);
  const queue = [root];
  while (queue.length) {
    const a = queue.shift()!;
    for (const b of bindingsOf(a) ?? []) {
      if (!b || b.k !== 'fn' || b.a.length !== 1) continue;
      const c = b.a[0];
      if (seen.has(c)) continue;
      const info = index.fnByAddr.get(c);
      if (!info || info.file !== file || !(info.isStatic || info.isInline)) continue;
      seen.add(c);
      out.push(c);
      queue.push(c);
    }
  }
  return out;
}

export function capture(index: SymbolIndex, address: string, kind: RecordKind, evidence: string, opts: { dh?: string; note?: string; closure?: boolean; hand?: boolean; declaration?: boolean } = {}): { record?: RatchetRecord; error?: string } {
  const root = storeBody(index, address);
  if (!root.body) return { error: root.error };
  const members: StoredBody[] = [root.body];
  if (opts.closure !== false && kind === 'match') {
    const cache = new Map<string, Array<Binding | undefined> | undefined>([[address, root.bindings]]);
    const bodies = new Map<string, StoredBody>();
    const bindingsOf = (a: string) => {
      if (!cache.has(a)) {
        const r = storeBody(index, a);
        cache.set(a, r.bindings);
        if (r.body) bodies.set(a, r.body);
      }
      return cache.get(a);
    };
    for (const c of staticClosure(index, address, bindingsOf)) {
      const b = bodies.get(c);
      if (!b) return { error: `static callee ${c} does not parse` };
      members.push(b);
    }
  }
  return {
    record: {
      address,
      kind,
      ...(opts.hand && kind === 'pin' ? { owner: 'hand' as const } : {}),
      evidence,
      captured: new Date().toISOString().slice(0, 10),
      ...(opts.dh ? { dh: opts.dh } : {}),
      ...(opts.note ? { note: opts.note } : {}),
      ...(opts.hand && opts.declaration && kind === 'pin' ? { declaration: 'hand' as const } : {}),
      members,
    },
  };
}

export type ApplyStatus = 'equal' | 'kept' | 'pinned' | 'released' | 'unresolved' | 'gone' | 'shadowed' | 'stale';

export interface ApplyRow {
  address: string;
  name: string;
  /** The record this row is for, when it is a closure member. */
  record: string;
  kind: RecordKind;
  /** The record is hand-owned (store.ts RecordOwner). */
  hand?: boolean;
  status: ApplyStatus;
  detail: string;
  /**
   * A `kept` closure member of a match record: the generated body the stored one replaced.
   * `ratchet advance` compiles it against the record (members.ts) to decide its release.
   */
  fresh?: string;
}

export interface ApplyOptions {
  /** Addresses whose generated body goes through (release.tsv plus `ratchet:release` tags). */
  releases?: Set<string>;
  /**
   * The addresses of release.tsv alone. A hand-owned record leaves only through such a row;
   * `releases` is used where this is not given.
   */
  releaseRows?: Set<string>;
  /** address -> the `bodyHash` a release is for: only that generated body goes through. */
  releaseBodies?: Map<string, string>;
  /** Re-spell every stored body even where the fresh one is equivalent (a rewrite test). */
  forceKeep?: boolean;
  /**
   * The tree this one replaces (previous.ts): what an unbound site of a stored body meant,
   * the storage of parameters captured without it, and the types renamed since.
   */
  previous?: PreviousTree;
  /** The previous tree of one record (evidence.ts); `previous` where it gives none. */
  previousFor?: (rec: RatchetRecord) => PreviousTree | undefined;
}

export interface ApplyOutcome {
  rows: ApplyRow[];
  /** file -> new content, for every file that changed. */
  changed: Map<string, string>;
}

interface Planned { start: number; end: number; text: string }

function sameNames(a: string[] | undefined, b: string[]): boolean {
  return !!a && a.length === b.length && a.every((x, k) => x === b[k]);
}

/**
 * The stored parameter names with a variadic signature's `...` last. A record captured while
 * the body scanner left `...` out of its names has it in its types alone; without it the
 * stored list is one shorter than its types and than the fresh names.
 */
export function storedParams(stored: StoredBody): string[] {
  const types = storedSignature(stored).paramTypes;
  const variadic = types !== undefined && types.length === stored.params.length + 1 && types[types.length - 1] === '...';
  return variadic && stored.params[stored.params.length - 1] !== '...' ? [...stored.params, '...'] : stored.params;
}

/** Where each stored parameter is in the current signature (params.ts). */
function paramsNow(stored: StoredBody, freshParams: string[], index: SymbolIndex): ParamMatch {
  const info = index.fnByAddr.get(stored.address);
  const storage = info?.storage && sameNames(info.params, freshParams) ? info.storage : undefined;
  const params = storedParams(stored);
  return matchParams(paramIds(params, params === stored.params ? stored.paramStorage : undefined), paramIds(freshParams, storage));
}

/**
 * The stored signature's types. A record captured while the scanner read an attribute
 * group's parentheses as the parameter list (`__attribute__((noinline)) inline ..`) has
 * them wrong; its stored text has them right, so they are read again from it.
 */
export function storedSignature(stored: StoredBody): { paramTypes?: string[]; ret?: string } {
  if (!misparsedTypes(stored.paramTypes)) return { paramTypes: stored.paramTypes, ret: stored.ret };
  const sig = definitionSignature(stored.text);
  return sig && !misparsedTypes(sig.types) ? { paramTypes: sig.types, ret: sig.retText } : {};
}

/** Bindings with every parameter moved to where it is now. */
function remapParams(bindings: Array<Binding | undefined>, map: number[]): Array<Binding | undefined> {
  return bindings.map(b => (b && b.k === 'param' ? { k: 'param', i: map[b.i] } : b));
}

/**
 * Compare a stored body with the fresh one: equal modulo spelling? A site the stored
 * bindings leave unbound (a record captured by an index that could not bind it) compares by
 * its spelling, as the record was written to.
 */
function compare(stored: StoredBody, storedScan: SiteScan, storedBindings: Array<Binding | undefined>, fresh: Located, freshScan: SiteScan | undefined, index: SymbolIndex): boolean {
  if (stored.text === fresh.definition) return true;
  if (!freshScan) return false;
  const m = paramsNow(stored, freshScan.params, index);
  if ('error' in m) return false;
  const fb = bindSites(freshScan, index, fresh.scope);
  const a = bodyFormSites(storedScan, remapParams(storedBindings, m.map));
  const b = bodyFormSites(freshScan, fb);
  if (a.form.length !== b.form.length) return false;
  const freshSp = siteSpellings(freshScan);
  return a.form.every((x, i) => x === b.form[i] || (a.spelling[i] !== undefined && b.site[i] && a.spelling[i] === freshSp[i]));
}

/**
 * A stored field site bound by candidate owners alone, bound to its one field where the
 * stored text resolves it: by the tree the body compiled in when there is one, so the binding
 * carries the field's type THEN and the rewrite refuses a field retyped since. A record
 * captured before the scanner read the body's own structs bound every field reached through
 * a frame record (`__frame0.dwTickCount.sHash`) this way, and a retype of such a field went
 * through: the stored `&x.sHash`, right for a struct, was printed again for an array.
 */
function typedFields(scan: SiteScan, bindings: Array<Binding | undefined>, scope: string[], index: SymbolIndex, previous: PreviousTree | undefined): Array<Binding | undefined> {
  if (!bindings.some(b => b?.k === 'fdc')) return bindings;
  const there = bindSites(scan, previous?.index ?? index, scope);
  return bindings.map((b, i) => {
    const t0 = there[i];
    if (!b || b.k !== 'fdc' || !t0 || t0.k !== 'fd') return b;
    const t = previous ? migrateBinding(t0, previous) : t0;
    return t.k === 'fd' && b.c.some(([s, o]) => s === t.s && o === t.o) ? t : b;
  });
}

/**
 * Apply the store to a generated tree. `index` is the tree's own index (it holds the file
 * texts); the outcome lists the files that change.
 */
export function applyRecords(index: SymbolIndex, records: RatchetRecord[], opts: ApplyOptions = {}): ApplyOutcome {
  const rows: ApplyRow[] = [];
  const releases = opts.releases ?? new Set<string>();
  const releaseBodies = opts.releaseBodies ?? new Map<string, string>();
  const releaseRows = opts.releaseRows ?? releases;
  /** Released, and the generated body is the one the release names (if it names one). */
  const isReleased = (address: string, fresh: string | undefined) =>
    releases.has(address) && (!releaseBodies.has(address) || (fresh !== undefined && bodyHash(fresh) === releaseBodies.get(address)));
  const planned = new Map<string, Planned[]>();
  const claimed = new Map<string, string>();
  const inserts = new Map<string, Planned[]>();
  // Pins first, then the newest evidence: the first record to claim a body keeps it.
  const ordered = [...records].sort((a, b) =>
    (a.kind === b.kind ? 0 : a.kind === 'pin' ? -1 : 1) || (b.captured.localeCompare(a.captured)) || a.address.localeCompare(b.address));

  for (const rec of ordered) {
    const rootName = rec.members[0]?.name ?? rec.address;
    const hand = isHandOwned(rec);
    const row = (m: StoredBody, status: ApplyStatus, detail = '') =>
      rows.push({ address: m.address, name: index.fnByAddr.get(m.address)?.qname ?? m.name, record: rec.address, kind: rec.kind, ...(hand ? { hand } : {}), status, detail });
    // A hand-owned body goes only through a release row (never a source-map tag); a match
    // record through either.
    if (hand && releaseRows.has(rec.address) && isReleased(rec.address, locate(index, rec.address)?.definition)) {
      row(rec.members[0], 'released', 'hand-owned; release.tsv');
      continue;
    }
    if (rec.kind === 'match' && isReleased(rec.address, locate(index, rec.address)?.definition)) {
      row(rec.members[0], 'released', 'release.tsv or ratchet:release');
      continue;
    }
    // Per member: where it is now, and whether its fresh body already is the stored one.
    type M = { stored: StoredBody; loc?: Located; scan?: SiteScan; bindings?: Array<Binding | undefined>; freshScan?: SiteScan; equal?: boolean; released: boolean };
    const ms: M[] = rec.members.map(stored => ({ stored, released: false }));
    const previous = opts.previousFor?.(rec) ?? opts.previous;
    let broken = '';
    for (const m of ms) {
      m.loc = locate(index, m.stored.address);
      if (!m.loc) { broken = `${m.stored.address} (${m.stored.name}) is not defined in the tree`; break; }
      m.released = rec.kind === 'match' && isReleased(m.stored.address, m.loc.definition);
      if (m.released) continue;
      m.scan = scanSites(m.stored.text);
      if (!m.scan) { broken = `stored body of ${m.stored.address} no longer parses`; break; }
      if (m.scan.siteHash !== m.stored.siteHash) { broken = `stored body of ${m.stored.address} parses to other sites (parser changed): recapture it`; break; }
      m.bindings = new Array(m.scan.sites.length);
      for (const [i, b] of m.stored.bindings) m.bindings[i] = b;
      if (previous) ({ stored: m.stored, bindings: m.bindings } = migrateStored(m.stored, m.scan, m.bindings, previous));
      m.bindings = typedFields(m.scan, m.bindings, m.stored.scope, index, previous);
      if (m.stored.text === m.loc.definition) { m.equal = true; continue; }
      m.freshScan = scanSites(m.loc.definition);
      m.equal = compare(m.stored, m.scan, m.bindings, m.loc, m.freshScan, index);
    }
    if (broken) {
      row(rec.members[0], broken.includes('not defined') ? 'gone' : 'stale', broken);
      continue;
    }
    const differs = ms.filter(m => !m.released && !m.equal);
    if (differs.length === 0 && !opts.forceKeep) {
      for (const m of ms) row(m.stored, m.released ? 'released' : 'equal');
      continue;
    }
    // Re-spell every member whose fresh body differs (all of them under forceKeep).
    const out: Array<{ m: M; text: string; renames: string[] }> = [];
    const errors: Array<{ m: M; errors: string[] }> = [];
    const declKept: Array<{ m: M; why: string[] }> = [];
    for (const m of ms) {
      if (m.released || (m.equal && !opts.forceKeep)) continue;
      const fresh = m.loc!;
      const freshScan = m.freshScan ?? scanSites(fresh.definition);
      const preferred = new Map<string, string>();
      if (freshScan) {
        const fb = bindSites(freshScan, index, fresh.scope);
        freshScan.sites.forEach((s, i) => {
          const b = fb[i];
          if (b && b.k !== 'param' && b.k !== 'fd' && b.k !== 'fdc') preferred.set(bindingKey(b), fresh.definition.slice(s.start, s.end));
        });
      }
      const params = freshScan?.params ?? index.fnByAddr.get(m.stored.address)?.params ?? [];
      const now = index.fnByAddr.get(m.stored.address);
      // Each stored parameter by its identity in the current signature, never its position.
      const pm = paramsNow(m.stored, params, index);
      if ('error' in pm) {
        if (handDeclaration(rec, m.stored)) { declKept.push({ m, why: [pm.error] }); continue; }
        errors.push({ m, errors: [pm.error] });
        continue;
      }
      const retyped: string[] = [];
      const sig0 = storedSignature(m.stored);
      const sig = previous
        ? { paramTypes: sig0.paramTypes?.map(t => renameTypeSpelling(t, previous)!), ret: renameTypeSpelling(sig0.ret, previous) }
        : sig0;
      // A retype the stored body cannot see (neutral.ts) is no reason to refuse it.
      if (sig.ret !== undefined && now?.retText !== undefined && now.retText !== sig.ret
        && !neutralReturnRetype(m.scan!, sig.ret, now.retText)) retyped.push(`returns ${now.retText}, was ${sig.ret}`);
      if (sig.paramTypes && now?.paramTypes && sig.paramTypes.length === now.paramTypes.length) {
        sig.paramTypes.forEach((t, k) => {
          const j = pm.map[k];
          if (t !== now.paramTypes![j] && !neutralParamRetype(m.scan!, m.bindings!, k, t, now.paramTypes![j])) {
            retyped.push(`parameter ${k} retyped: ${t} -> ${now.paramTypes![j]}`);
          }
        });
      }
      if (retyped.length > 0) {
        if (handDeclaration(rec, m.stored)) { declKept.push({ m, why: retyped }); continue; }
        errors.push({ m, errors: retyped });
        continue;
      }
      const r = rewriteBody(m.stored.text, m.scan!, m.bindings!, { index, scope: fresh.scope, params, paramMap: pm.map, preferred });
      if (r.text === undefined) {
        // A callee, field or global the hand tree retyped ahead of this tree: the hand tree owns
        // those declarations too, so the stored body goes in whole as it does for its own signature.
        if (handDeclaration(rec, m.stored)) { declKept.push({ m, why: r.errors }); continue; }
        errors.push({ m, errors: r.errors });
        continue;
      }
      const carried = carryStaticLocals(r.text, fresh.definition, fresh.extent.bodyStart - fresh.extent.start, { handOwned: isHandOwned(rec) });
      if (carried.text === undefined) { errors.push({ m, errors: [carried.error!] }); continue; }
      out.push({ m, text: relabel(carried.text, m.stored.name, now?.qname), renames: r.renames });
    }
    if (errors.length > 0) {
      // Loud, per function, and the old body kept beside the new one for whoever fixes it.
      for (const e of errors) {
        row(e.m.stored, 'unresolved', e.errors.join('; '));
        const loc = e.m.loc!;
        const why = e.errors.join('; ').replace(/\n/gu, ' ');
        const block = `#if 0 // ratchet: the ${rec.kind} body of ${e.m.stored.address} (evidence ${rec.evidence}) could not be re-spelled: ${why}\n${e.m.stored.text}\n#endif\n`;
        const l = inserts.get(loc.file) ?? [];
        l.push({ start: loc.extent.markerStart, end: loc.extent.markerStart, text: block });
        inserts.set(loc.file, l);
      }
      for (const o of out) row(o.m.stored, 'unresolved', `not kept: ${rootName} could not be re-spelled as a whole`);
      continue;
    }
    for (const d of declKept) {
      // The hand tree owns this declaration: the stored definition goes in whole, signature
      // included, and the header declaration follows it.
      const a = d.m.stored.address;
      const holder = claimed.get(a);
      if (holder) { row(d.m.stored, 'shadowed', `body already taken from record ${holder}`); continue; }
      claimed.set(a, rec.address);
      const loc = d.m.loc!;
      const l = planned.get(loc.file) ?? [];
      l.push({ start: loc.extent.start, end: loc.extent.end, text: relabel(d.m.stored.text, d.m.stored.name, index.fnByAddr.get(a)?.qname) });
      planned.set(loc.file, l);
      const hd = headerDeclarationEdit(index, a, d.m.stored.text);
      if (hd) { const h = planned.get(hd.file) ?? []; h.push(hd.edit); planned.set(hd.file, h); }
      row(d.m.stored, 'pinned', `declaration from the hand tree: ${d.why.join('; ')}`);
    }
    for (const o of out) {
      const a = o.m.stored.address;
      const loc0 = o.m.loc!;
      if (o.text === loc0.text.slice(loc0.extent.bodyStart, loc0.extent.end) && !opts.forceKeep) {
        // Re-spelled, the stored body is the fresh one (a callee's arguments re-ordered, say).
        row(o.m.stored, 'equal', o.renames.length ? `after ${o.renames.join('; ')}` : '');
        continue;
      }
      const holder = claimed.get(a);
      if (holder) { row(o.m.stored, 'shadowed', `body already taken from record ${holder}`); continue; }
      claimed.set(a, rec.address);
      const loc = o.m.loc!;
      const l = planned.get(loc.file) ?? [];
      l.push({ start: loc.extent.bodyStart, end: loc.extent.end, text: o.text });
      planned.set(loc.file, l);
      const notes = [...(releases.has(a) ? [`the release names another body than ${bodyHash(loc.definition)}`] : []), ...o.renames];
      row(o.m.stored, rec.kind === 'pin' ? 'pinned' : 'kept', notes.join('; '));
      if (rec.kind === 'match' && a !== rec.address) rows[rows.length - 1].fresh = loc.definition;
    }
    for (const m of ms) if (m.released) row(m.stored, 'released', `member of ${rec.address}`);
    for (const m of ms) if (m.equal && !m.released && !opts.forceKeep && !out.some(o => o.m === m)) row(m.stored, 'equal');
  }

  const changed = new Map<string, string>();
  for (const file of new Set([...planned.keys(), ...inserts.keys()])) {
    const text = index.texts.get(file) ?? index.headerTexts.get(file)!;
    const edits = [...(planned.get(file) ?? []), ...(inserts.get(file) ?? [])].sort((a, b) => b.start - a.start || b.end - a.end);
    let s = text;
    for (const e of edits) s = s.slice(0, e.start) + e.text + s.slice(e.end);
    changed.set(file, s);
  }
  return { rows, changed };
}

/**
 * A body names its own function in string labels the generator derives from it
 * (`D2_STATIC_GUARD(x, "NS::Fn::x")`): after a move or rename they follow the function.
 */
function relabel(body: string, oldName: string, newName: string | undefined): string {
  if (!newName || newName === oldName) return body;
  const toks = lexTokens(body);
  if (!toks) return body;
  const prefix = `"${oldName}::`;
  let out = body;
  for (const t of [...toks].reverse()) {
    if (t.kind === TokenKind.StringLiteral && t.text.startsWith(prefix)) {
      out = `${out.slice(0, t.start)}"${newName}::${t.text.slice(prefix.length)}${out.slice(t.end)}`;
    }
  }
  return out;
}

export function formatApplyReport(rows: ApplyRow[]): string {
  const order: ApplyStatus[] = ['unresolved', 'stale', 'gone', 'kept', 'pinned', 'released', 'shadowed', 'equal'];
  const sorted = [...rows].sort((a, b) => order.indexOf(a.status) - order.indexOf(b.status) || a.address.localeCompare(b.address));
  return `status\taddress\tname\trecord\tkind\tdetail\n${sorted.map(r => `${r.status}\t${r.address}\t${r.name}\t${r.record}\t${r.kind}\t${r.detail.replace(/[\t\n]/gu, ' ')}`).join('\n')}\n`;
}

export function summarize(rows: ApplyRow[]): Record<ApplyStatus, number> {
  const out = { equal: 0, kept: 0, pinned: 0, released: 0, unresolved: 0, gone: 0, shadowed: 0, stale: 0 } as Record<ApplyStatus, number>;
  for (const r of rows) out[r.status]++;
  return out;
}

/** A hand pin that owns its declarations (store.ts `declaration`), for its root body. */
function handDeclaration(rec: RatchetRecord, _stored: StoredBody): boolean {
  // Every body of the record: the members were captured against the same hand-owned headers.
  return rec.declaration === 'hand' && isHandOwned(rec);
}

/**
 * The header line declaring `address` (`...; // 1.14d: address`) re-spelled with the stored
 * definition's signature, so declaration and definition agree.
 */
function headerDeclarationEdit(index: SymbolIndex, address: string, definition: string): { file: string; edit: Planned } | undefined {
  const file = index.fnByAddr.get(address)?.header;
  const text = file ? index.headerTexts.get(file) : undefined;
  if (!file || text === undefined) return undefined;
  const brace = definition.indexOf('{');
  if (brace < 0) return undefined;
  const sig = definition.slice(0, brace).trim().replace(/^static\s+/u, '');
  const marker = new RegExp(`^([ \\t]*)([^\\n]*?);([ \\t]*//[ \\t]*1\\.14d:[ \\t]*0*${address}\\b[^\\n]*)$`, 'mu');
  const m = marker.exec(text);
  if (!m) return undefined;
  const start = m.index + m[1].length;
  return { file, edit: { start, end: start + m[2].length, text: sig } };
}
