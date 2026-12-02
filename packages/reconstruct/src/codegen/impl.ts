/**
 * Implementation file generation
 *
 * Generates .cpp files with function implementations
 */

import { zeroEnumMember } from './enum-lookups.js';
import { platformDeclaredFunctionNames, rootQualifyShadowedArguments, rootQualifyShadowedType } from './platform-types.js';
import { isMsvcEhHandlerStub } from './eh-handler-stub.js';
import { appendFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { threadId } from 'node:worker_threads';

import type {
  ExtractedFunction,
  DetectedClass,
  ReconstructOptions,
  AnalyzedDataSymbol,
  StructField,
} from '../types.js';
import { isPlatformOrBuiltinType, isStructType, castPointerInitializer, normalizeDataValue, isCharacterValueType } from './platform-types.js';
import { crtFunctionNames, EXTERNAL_IMPORT_REFERENCE_RENAMES } from './crt-mapping.js';
import { CPP_KEYWORDS, INLINE_MARKER, INLINE_END_MARKER, declarationMarkersOn } from './header.js';

// Import cpp-parser for code transformation
import { branchLayoutLines } from './branch-layout-spec.js';
import { isInlineHost } from './inline-hosts.js';
import { callOrderLines } from './call-order-spec.js';
import { accessOrderLines } from './access-order-spec.js';
import { rotateSiteLines } from './rotate-sites-spec.js';
import { arithSiteLines } from './arith-sites-spec.js';
import { storeBaseLines } from './store-bases-spec.js';
import { callDivideLines } from './call-divides-spec.js';
import { shadowedGlobalLines } from './shadowed-globals-spec.js';
import type { BranchLayoutFacts } from '../extract/branch-layout.js';
import type { CallOrderFacts } from '../extract/call-order.js';
import type { AccessOrderFacts } from '../extract/access-order.js';
import type { HaltLineFacts } from '../extract/halt-lines.js';
import { transformGhidraCode, preprocessGhidraCode, enclosingNamespaceStripPlugin, type InlinedCallee, type InlinedCallTables, type GuardedCallee, type GuardedCallTables, type GuardedCallSite, type CallExpr, type FunctionDecl, isGhidraGeneratedName, suggestBetterName, takeFuncPtrArgCastTypedefs, type TransformResult, type FuncPtrTarget, type ArtifactMode, type ArtifactRecord, type RunTruncation } from '@ghidra-mcp/cpp-parser';
import { parseTemplateName, collapseConsecutiveDuplicates } from './namespace.js';
import { getGlobalReferenceAliases, globalAliasComment } from './global-aliases.js';
import { getTebFields } from './teb-fields.js';
import { globalGuardLine, guardQualifiedName, hasDefinitionInitializer } from './global-guards.js';
import { sehLoweringDecision, type SehLoweringDecision } from './seh-lowering-spec.js';
import { displacementTargets, foldedAddressFacts, type FoldedAddressFact } from './folded-address-spec.js';
import { immediateConstantFacts, referencedDataAddresses, dataAtAddress, type ImmediateConstantFact } from './immediate-constant-spec.js';
import { compareFormSpec, type CompareFormSpec } from './compare-form-spec.js';
import { repStringOps } from './rep-string-spec.js';
import { vc8FormSpec, vc8formHashRecord, type Vc8FormSpec } from './vc8form-spec.js';
import type { GetterTwinDef } from './getter-twins.js';
import type { RepStringOp, Expression, NullGetterTable, ASTNode, SelectArgumentOptions, Vc8Accessor } from '@ghidra-mcp/cpp-parser';
import { ROOT_CLASS_SCOPE, namespaceResolution, renderNamespace, type ResolvedNamespace } from './namespace-resolution.js';
import { cleanFunctionComment, declaredParameters, externEntryDeclaration, guardedFuncDefTypedef, emittedFunctionName, returnSigType, sigType } from './header.js';
import { COMDAT_SPECIFIERS, classScopeOf, memberCallModel, memberDefinitionScope, orphanMarker, signatureParameters } from './templates/index.js';
import { pointeeClass } from './templates/members.js';
import { templateRegistry } from './templates/registry.js';
import { declarationHead } from './calling-convention.js';
import { fileStaticKey, keepAliveSpellable } from './file-static-functions.js';
import { emittedParameterName, getAggregateTypeNames } from './platform-types.js';
import { derivedTemplateInstance, globalDefinition, emittedNamespaceOf, sanitizeSymbolName, setCentralInitializerScope, normalizeGlobalDeclType, generateStaticLocalsBlock, emitDataValue, setInitializerOwnerAddress, inferArrayDeclaration, isWideTextDatum, normalizeArrayDeclaration, braceArrayInitializer, isFuncDefTypedefName, getKnownFuncDefTypedefs, getKnownEnumConstants, setInitializerNamespace, renderGlobalScalarInitializer, recordDeclaredName } from './globals-header.js';


/**
 * Clean a parameter name: apply the same renaming the body transform does
 */
const aggregateModels = new WeakMap<FuncPtrArgCastTables, import('@ghidra-mcp/cpp-parser').AggregateModel>();

const boundaryMemo = new WeakMap<Record<string, number>, Set<number>>();

/** The addresses where one global starts and another (with a known size) ends, one set per table. */
function globalBoundaries(addresses: Record<string, number> | undefined, sizes: Record<string, number> | undefined): Set<number> {
  if (!addresses) return new Set();
  let set = boundaryMemo.get(addresses);
  if (!set) {
    const starts = new Set(Object.values(addresses));
    set = new Set<number>();
    for (const [name, address] of Object.entries(addresses)) {
      const size = sizes?.[name];
      if (typeof size === 'number' && size > 0 && starts.has(address + size)) set.add(address + size);
    }
    boundaryMemo.set(addresses, set);
  }
  return set;
}

/** The aggregates as nest-call's region rules read them, one object per table set. */
function nestCallAggregates(t: FuncPtrArgCastTables | undefined): import('@ghidra-mcp/cpp-parser').AggregateModel | undefined {
  if (!t?.structLayouts) return undefined;
  let m = aggregateModels.get(t);
  if (!m) {
    m = { layouts: t.structLayouts, unions: t.unionNames, sizes: t.aggregateSizes, typedefs: t.typedefTargets };
    aggregateModels.set(t, m);
  }
  return m;
}

function cleanParamName(name: string): string {
  if (name === 'this') return 'pThis';
  if (!isGhidraGeneratedName(name)) return name;
  return suggestBetterName(name) ?? name;
}

/**
 * Renumber param_N / param_N_NN names sequentially to fix Ghidra's
 * mixed calling convention duplicate naming
 */
/**
 * The parameter names of the prototype Ghidra's DECOMPILER emitted, in order.
 * They are not always the names the symbol table holds: a prototype whose
 * storage was never committed decompiles with `param_1`, `param_2`, … while the
 * symbol table already carries the real names.
 *
 * Returns undefined when the prototype cannot be located or a parameter's name
 * cannot be read (a function-pointer parameter, varargs, an unnamed slot) —
 * a partial pairing would rename the wrong identifier.
 */
/**
 * The return type of the prototype Ghidra's DECOMPILER emitted.
 *
 * The emitter takes a function's return type from `Function.getReturnType()` —
 * the raw database field — but its BODY from the decompiler, which resolves its
 * own prototype through `HighFunction`. The two disagree whenever the database
 * field was never curated: the field says `undefined`, which normalises to
 * `uint8_t`, while the decompiler produced a `void` body full of bare `return;`
 * statements. The emitted function then cannot compile ("return-statement with
 * no value, in function returning 'uint8_t'").
 *
 * Returns undefined when the prototype cannot be read, so the caller keeps the
 * database's answer rather than guessing.
 */
export function decompiledReturnType(decompiled: string | undefined): string | undefined {
  if (!decompiled) return undefined;
  const open = prototypeOpenParen(decompiled);
  if (open === undefined) return undefined;

  // Everything before the `(` is a PLATE comment, then
  // `<return type> [convention] <qualified name>` — which Ghidra wraps across up
  // to three lines when it is long, so the whole head is normalised rather than
  // just its last line.
  let head = decompiled.slice(0, open);
  head = head.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/\/\/[^\n]*/g, ' ');
  head = head.replace(/\s+/g, ' ').trim();
  // Drop the function name (the final identifier, possibly qualified).
  head = head.replace(/[A-Za-z_][\w:]*\s*$/, '').trim();
  // Drop the calling convention, which is not part of the type.
  head = head.replace(/\b__(?:fastcall|cdecl|stdcall|thiscall|clrcall|vectorcall)\b/g, '').trim();
  head = head.replace(/\s+/g, ' ').replace(/\s+\*/g, ' *').trim();
  return head === '' ? undefined : head;
}

/**
 * The (possibly qualified) name the DECOMPILER printed for this function.
 *
 * This is the spelling every call site in every other body is written with,
 * which is not necessarily the spelling the symbol table hands the emitter for
 * the declaration — the two are separate round-trips, so a rename or a namespace
 * move landing between them splits the pair. Reading it back is what lets the
 * reference be respelled as the declaration (see `function-name-reconcile`).
 *
 * Returns undefined when the prototype cannot be located.
 */
export function decompiledFunctionName(decompiled: string | undefined): string | undefined {
  if (!decompiled) return undefined;
  const open = prototypeOpenParen(decompiled);
  if (open === undefined) return undefined;
  let head = decompiled.slice(0, open);
  head = head.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/\/\/[^\n]*/g, ' ');
  head = head.replace(/\s+/g, ' ').trim();
  const m = head.match(/([A-Za-z_][\w:]*)\s*$/);
  return m ? m[1] : undefined;
}

/** Index of the `(` that opens the decompiled prototype's parameter list. */
function prototypeOpenParen(decompiled: string): number | undefined {
  const bodyStart = decompiled.search(/\)[\s\n]*\{/);
  if (bodyStart === -1) return undefined;
  let depth = 0;
  for (let i = bodyStart; i >= 0; i--) {
    const c = decompiled[i];
    if (c === ')') depth++;
    else if (c === '(') {
      depth--;
      if (depth === 0) return i;
    }
  }
  return undefined;
}

export function decompiledParameterNames(decompiled: string | undefined): string[] | undefined {
  if (!decompiled) return undefined;
  const open = prototypeOpenParen(decompiled);
  if (open === undefined) return undefined;
  const bodyStart = decompiled.search(/\)[\s\n]*\{/);

  const inner = decompiled.slice(open + 1, bodyStart).trim();
  if (inner === '' || inner === 'void') return [];
  if (inner.includes('(')) return undefined;  // function-pointer parameter

  const names: string[] = [];
  for (const part of inner.split(',')) {
    const m = part.trim().match(/([A-Za-z_]\w*)\s*(?:\[[^\]]*\])?$/);
    if (!m) return undefined;
    names.push(m[1]);
  }
  return names;
}

/**
 * The parameters of the prototype Ghidra's DECOMPILER emitted, type and name, in order.
 *
 * Returns undefined when any parameter cannot be read as `<type> <name>` - a
 * function-pointer parameter, varargs, an array - because a partial list would
 * shift every parameter after the unreadable one.
 */
export function decompiledParameters(decompiled: string | undefined): { name: string; dataType: string }[] | undefined {
  if (!decompiled) return undefined;
  const open = prototypeOpenParen(decompiled);
  if (open === undefined) return undefined;
  const bodyStart = decompiled.search(/\)[\s\n]*\{/);
  const inner = decompiled.slice(open + 1, bodyStart).replace(/\s+/g, ' ').trim();
  if (inner === '' || inner === 'void') return [];
  if (/[()\[\]]|\.\.\./.test(inner)) return undefined;
  const params: { name: string; dataType: string }[] = [];
  for (const part of inner.split(',')) {
    const m = part.trim().match(/^(.*?[\w*])\s*\b([A-Za-z_]\w*)$/);
    if (!m) return undefined;
    const dataType = m[1].replace(/\s*\*/g, ' *').replace(/\s+/g, ' ').trim();
    if (!/^(?:(?:const|struct|unsigned|signed)\s+)*[A-Za-z_][\w:]*(?: \*)*$/.test(dataType)) return undefined;
    params.push({ name: m[2], dataType });
  }
  return params;
}

function renumberParams(params: Array<{ name: string; dataType: string }>): Array<{ name: string; dataType: string }> {
  let counter = 1;
  return params.map(p => {
    let name = cleanParamName(p.name);
    if (/^param_\d+(_\d+)?$/.test(name)) {
      name = `param_${counter}`;
      counter++;
    }
    return { name, dataType: p.dataType };
  });
}
import type { OverrideRegistry } from '../overrides/index.js';
import type { OverrideEntry } from '../config/schema.js';
import type { LibraryRegistry } from '../library/index.js';
import type { MethodConversionRegistry, MethodCallMapping } from '../methods/index.js';
import { applyPatches } from '../overrides/patches.js';

// ── Parse error logging ─────────────────────────────────────────────────────

let parseErrorLogPath: string | null = null;
let parseErrorCount = 0;

/**
 * Set the file path for logging parse errors during reconstruction.
 * Errors are appended so the file accumulates across runs — truncate it
 * yourself if you want a clean slate.
 */
export function getParseErrorLogPath(): string | undefined {
  return parseErrorLogPath ?? undefined;
}

export function setParseErrorLogPath(path: string): void {
  parseErrorLogPath = path;
  parseErrorCount = 0;
  try {
    mkdirSync(join(path, '..'), { recursive: true });
  } catch {
    // directory already exists
  }
}

/**
 * Get the number of parse errors logged so far in this run.
 */
export function getParseErrorCount(): number {
  return parseErrorCount;
}

function logParseError(
  message: string,
  funcName: string,
  funcAddress: string,
  code?: string,
  warnings?: string[]
): void {
  parseErrorCount++;

  if (!parseErrorLogPath) return;

  const separator = '━'.repeat(80);
  const timestamp = new Date().toISOString();
  let entry = `\n${separator}\n`;
  entry += `[${timestamp}] PARSE ERROR #${parseErrorCount}\n`;
  entry += `Function : ${funcName}\n`;
  entry += `Address  : ${funcAddress}\n`;
  entry += `Error    : ${message}\n`;

  if (warnings && warnings.length > 0) {
    entry += `Warnings : ${warnings.join('; ')}\n`;
  }

  if (code) {
    // Show the full code so errors can be reproduced, but cap at 5000 chars
    // to avoid multi-MB log files from huge functions
    const truncated = code.length > 5000
      ? code.slice(0, 5000) + `\n... (truncated, ${code.length} chars total)`
      : code;
    entry += `\n--- Code (${code.length} chars) ---\n${truncated}\n--- End Code ---\n`;
  }

  try {
    appendFileSync(parseErrorLogPath, entry);
  } catch {
    // If we can't write the log, give up silently
  }
}

/**
 * Quest function prefix → correct D2QuestSpecificDataUnion member name.
 * Ghidra always picks the first union member (pA1Q1) regardless of which
 * quest the function belongs to. This map lets us rewrite to the correct one.
 */
const QUEST_PREFIX_TO_UNION_MEMBER: Record<string, string> = {
  'Q00_': 'pA1Q0', 'Q01_': 'pA1Q1', 'Q02_': 'pA1Q2', 'Q03_': 'pA1Q3',
  'Q04_': 'pA1Q4', 'Q05_': 'pA1Q5', 'Q06_': 'pA1Q6', 'Q07_': 'pA1Q7',
  'Q08_': 'pA2Q0', 'Q09_': 'pA2Q1', 'Q10_': 'pA2Q2', 'Q11_': 'pA2Q3',
  'Q12_': 'pA2Q4', 'Q13_': 'pA2Q5', 'Q14_': 'pA2Q6', 'Q15_': 'pA2Q7',
  'Q16_': 'pA2Q8', 'Q17_': 'pA3Q0', 'Q18_': 'pA3Q1', 'Q19_': 'pA3Q2',
  'Q20_': 'pA3Q3', 'Q21_': 'pA3Q4', 'Q22_': 'pA3Q5', 'Q23_': 'pA3Q6',
  'Q24_': 'pA3Q7', 'Q25_': 'pA4Q0', 'Q26_': 'pA4Q1', 'Q27_': 'pA4Q2',
  'Q28_': 'pA4Q3', 'Q30_': 'pA4Q4', 'Q31_': 'pA5Q1', 'Q32_': 'pA5Q2',
  'Q33_': 'pA5Q3', 'Q34_': 'pA5Q4', 'Q35_': 'pA5Q5', 'Q36_': 'pA5Q6',
  // Q40_ omitted: Quest40 is cross-quest utility code accessing multiple quest structs
};

/**
 * Declaration-time struct field renames: Ghidra field name → emitted C++ member
 * name. header.ts renames a field whose name is a C++ keyword (`int` → `int_`),
 * so every reference to it has to use the same spelling. The map is built from
 * the same struct model the declarations come from and from the same keyword
 * set, then applied on MemberExpr nodes by the `reserved-field-rename` pass.
 */
const structFieldRenames = new Map<string, string>();

export function setStructFieldRenames(
  structs: Iterable<{ fields?: StructField[] }>,
): void {
  structFieldRenames.clear();
  for (const dt of structs) {
    for (const f of dt.fields ?? []) {
      const raw = (f.name ?? '').replace(/\[\d+\](?:\[\d+\])*$/, '');
      if (!raw || !CPP_KEYWORDS.has(raw)) continue;
      structFieldRenames.set(raw, `${raw}_`);
    }
  }
}

/** The declaration-time field renames, as the plugin option shape. */
export function getStructFieldRenames(): Record<string, string> {
  return Object.fromEntries(structFieldRenames);
}

/**
 * Per-quest struct field layout: offset↔name maps for each D2QuestDataA#Q#Strc,
 * keyed by the quest tag (e.g. "A5Q5"). Populated from the extracted structs so
 * the union-member rewrite can remap a field by its BYTE OFFSET when it switches
 * union members (Ghidra emits the field name of the arbitrary member it picked).
 */
interface QuestStructLayout {
  byOffset: Map<number, string>;
  byName: Map<string, number>;
}
const questStructLayouts = new Map<string, QuestStructLayout>();

export function setQuestStructLayouts(
  structs: Iterable<{ name: string; fields: StructField[] }>,
): void {
  questStructLayouts.clear();
  for (const dt of structs) {
    const m = dt.name.match(/^D2QuestData(A[1-5]Q\d+)Strc$/);
    if (!m) continue;
    const byOffset = new Map<number, string>();
    const byName = new Map<string, number>();
    for (const f of dt.fields ?? []) {
      byOffset.set(f.offset, f.name);
      byName.set(f.name, f.offset);
    }
    questStructLayouts.set(m[1], { byOffset, byName });
  }
}

/** Resolve the byte offset a quest-struct field name refers to: `field_0xNN`
 *  encodes the offset directly; a named field is looked up in its own struct's
 *  layout. Returns undefined when unknown (caller leaves the access untouched). */
function questFieldOffset(srcTag: string, field: string): number | undefined {
  const fm = field.match(/^field_0x([0-9A-Fa-f]+)$/);
  if (fm) return parseInt(fm[1], 16);
  return questStructLayouts.get(srcTag)?.byName.get(field);
}

/**
 * Rewrite wrong quest union member accesses based on function name or source file.
 * e.g. in Q04_xxx: `.pA1Q1->` → `.pA1Q4->`
 *
 * Matches three patterns (in priority order):
 * 1. QNN_ prefix (quest callback naming): Q04_DespawnRogueGuards
 * 2. A#Q# in function name (object/operation naming): OBJOP_A1Q4_ActivateInifussTree
 * 3. A#Q# in source file path: D2Game/Quests/A1Q4.cpp
 */
function rewriteQuestUnionMembers(
  code: string,
  funcName: string,
  sourceFile?: string,
  locals?: ReadonlyArray<{ name: string; dataType: string }>,
): string {
  // 1. Function-quest heuristic: Ghidra picks an arbitrary union member (usually
  //    pA1Q1); rewrite to the member for the quest this function belongs to.
  let member: string | null = null;
  const prefixMatch = funcName.match(/\b(Q\d+)_/);
  if (prefixMatch) member = QUEST_PREFIX_TO_UNION_MEMBER[prefixMatch[1] + '_'] ?? null;
  if (!member) {
    const aqMatch = funcName.match(/\b(A[1-5]Q\d+)\b/); // OBJOP_A1Q4_, QUEST_A3Q5_
    if (aqMatch) member = `p${aqMatch[1]}`;
  }
  if (!member && sourceFile) {
    const fileMatch = sourceFile.match(/\b(A[1-5]Q\d+)\b/); // D2Game/Quests/A1Q4
    if (fileMatch) member = `p${fileMatch[1]}`;
  }
  if (member) {
    const tgtTag = member.slice(1); // "pA5Q5" → "A5Q5"
    const tgtLayout = questStructLayouts.get(tgtTag);
    // 1a. INLINE field access `.pSRC)->FIELD`: Ghidra resolved the union to an
    //     arbitrary member (pSRC) so FIELD is that member's name at the touched
    //     offset. Switching the member to the function's own quest (pTGT) leaves
    //     FIELD pointing at the wrong name → "has no member". Remap FIELD by its
    //     byte offset to pTGT's field at the same offset. (The decompiler picks
    //     the member by offset-fit, so the offset is the stable invariant.)
    //
    //     EXCEPT when the access CONTINUES into a subfield/array/arrow
    //     (`->FIELD.x`, `->FIELD[i]`, `->FIELD->`): the decompiler only emits such
    //     a chain when the member it picked genuinely HAS FIELD as a struct/array
    //     at that offset (e.g. `->sQuestGUID.aPlayerGUID`), so its member choice is
    //     VALID — switching it would deref a scalar ("non-class type 'bool'").
    //     Leave those untouched.
    code = code.replace(
      /\.p(A[1-5]Q\d+)(\s*\)?\s*->\s*)([A-Za-z_]\w*)([.[]|->)?/g,
      (full, srcTag: string, mid: string, field: string, cont: string | undefined) => {
        if (cont === '.' || cont === '[' || cont === '->') return full; // valid structured access — keep member
        // The union members all alias offset 0, so `.pSRC->FIELD` already COMPILES
        // whenever FIELD is a real named member of pSRC — and reads the same bytes
        // any other member would. The decompiler only emits such a real-named access
        // when it deliberately picked pSRC (e.g. a genuine cross-quest read of
        // another quest's state). Leave those untouched; only `field_0xNN` (or a
        // stale name not present on pSRC) signals an arbitrary offset-fit member
        // that must be remapped to the function's own quest to resolve.
        if (questStructLayouts.get(srcTag)?.byName.has(field)) return full;
        let remapped = field;
        if (tgtLayout) {
          const off = questFieldOffset(srcTag, field);
          if (off !== undefined) {
            const tf = tgtLayout.byOffset.get(off);
            if (tf) remapped = tf;
          }
        }
        return `.${member}${mid}${remapped}`;
      },
    );
    // 1b. BARE member uses (no `->`, e.g. passed as a pointer value or assigned to
    //     a typed local): plain member rewrite, no field involved. Skip members
    //     followed by `->` — those are field accesses handled/kept by 1a.
    code = code.replace(/\.p(A[1-5]Q\d+)\b(?!\s*\)?\s*->)/g, `.${member}`);
  }

  // 2. Type-driven correction: a local declared `D2QuestDataA#Q#Strc* x = …pA?Q?`
  //    must read its OWN union member regardless of the enclosing function's quest
  //    — cross-quest functions (e.g. an A1Q5 function with a D2QuestDataA1Q4Strc*
  //    local) otherwise keep the wrong member and fail with an unrelated-pointer
  //    conversion (not downgraded by -fpermissive). The union members are all
  //    offset-0 pointers, so matching the declared type is correct.
  code = code.replace(
    /(D2QuestData(A[1-5]Q\d+)Strc\s*\*\s*\w+\s*=\s*[^;]*?\.p)A[1-5]Q\d+\b/g,
    '$1$2',
  );

  // 3. Bare-assignment type-driven correction: `pX = …pA?Q?;` where pX is a local
  //    declared `D2QuestDataA#Q#Strc*` (declared on its own line, so step 2's
  //    in-statement-type rule misses it). step 1b forced the function's quest
  //    member, breaking the assignment ("cannot convert A1Q5Strc* to A1Q4Strc*").
  //    Rewrite the member to match pX's OWN declared quest. (All members are
  //    offset-0 pointers, so this is the same address read as the correct type.)
  //    The var→quest map is built from the BODY's declarations (Ghidra body-local
  //    decls are not in func.localVariables) plus any passed locals/params.
  const localMember = new Map<string, string>();
  for (const v of locals ?? []) {
    const m = v.dataType.match(/^D2QuestData(A[1-5]Q\d+)Strc\s*\*/);
    if (m) localMember.set(v.name, m[1]);
  }
  for (const m of code.matchAll(/\bD2QuestData(A[1-5]Q\d+)Strc\s*\*\s*(\w+)\b/g)) {
    localMember.set(m[2], m[1]); // body decl wins (it's the actual emitted type)
  }
  if (localMember.size > 0) {
    code = code.replace(
      /(^|[\s{};])(\w+)(\s*=\s*[^;=]*?\.p)A[1-5]Q\d+\b/gm,
      (full, lead: string, varName: string, mid: string) => {
        const tag = localMember.get(varName);
        return tag ? `${lead}${varName}${mid}${tag}` : full;
      },
    );
  }
  return code;
}

/**
 * Check if a name is a valid C++ namespace (not a template instantiation)
 */
function isValidNamespace(name: string): boolean {
  // A template spelling is not a namespace name. A flattened instantiation
  // (`TSExplicitList_CELLIST__572662307_`) is an ordinary identifier and is.
  // Reject names with angle brackets
  if (name.includes('<') || name.includes('>')) return false;
  // Also reject names with commas (mangled template params)
  if (name.includes(',')) return false;
  // Reject switch table artifacts
  if (name.startsWith('switchD_') || name.includes('::switchD_')) return false;
  return true;
}

/**
 * Function names the platform resolves at ROOT scope, whatever namespace Ghidra
 * files them under.
 *
 * `main` and `wmain` are NOT among them, and cannot be. C++ reserves `::main`:
 * it must return `int`, it may not be declared `extern "C"`, and it may not
 * carry a calling convention — so a forwarder for it is ill-formed whatever the
 * function behind it looks like. Nor is one ever wanted here: the only `main`
 * 1.14d has is `Fog::Engine::Application::Service::main` @ 004065e0, which
 * returns `void` and is stored into a `SERVICE_TABLE_ENTRYA.lpServiceProc` two
 * statements before `StartServiceCtrlDispatcherA`. The service control manager
 * dispatches that by the name STRING in the table, not through the linker, so
 * the process entry point is `WinMain` and this function needs no root-scope
 * symbol at all.
 */
const ENTRY_POINT_NAMES = new Set(['WinMain', 'wWinMain', 'DllMain']);

/**
 * Context for code generation, carrying optional registries
 */
/**
 * What a thunk forwards to, already spelled the way the target's own definition
 * is emitted. Resolved once per run, in codegen/index.ts, from the run's
 * namespace resolution — so the forwarder names exactly the symbol the target's
 * declaration and definition agree on, and never re-derives it from a string.
 */
export interface ThunkForward {
  /** Root-qualified callee, e.g. "::D2Client::UI::QuestLog::Handler". */
  qualified: string;
  /** Return type as the target's own definition spells it. */
  returnType: string;
  /** Declared parameter count of the target, excluding varargs. */
  parameterCount: number;
  /**
   * When the target is a non-static member (templates/members.ts): its class as
   * the tree spells it and its name. The forwarder calls it on its own first
   * argument.
   */
  member?: { cls: string; name: string };
}

export interface ImplGenContext {
  /** Architecture and pointer width of the extracted binary, for target-specific forms. */
  targetLanguageId?: string;
  targetPointerSize?: number;
  /**
   * Thunk address → the forwarder's callee. Absent for a thunk whose target
   * Ghidra could not resolve, or which is not emitted anywhere in this tree;
   * such a thunk stays declared and undefined, which is the honest state.
   */
  thunkForwards?: Map<string, ThunkForward>;
  overrides?: OverrideRegistry | null;
  libraries?: LibraryRegistry | null;
  methodConversions?: MethodConversionRegistry | null;
  /**
   * Functions defined `static` in their unit (file-static-functions.ts), by address
   * key, with the functions of that unit that reference them.
   */
  fileStaticFunctions?: ReadonlyMap<string, { unit: string; referrers: ReadonlySet<string>; inline?: boolean; keepAlive?: boolean }>;
  /**
   * Functions hand-written source calls through an extern entry (`<name>_Extern`,
   * file-static-functions.ts), by address key: the unit defines the entry after the
   * function, its header declares it.
   */
  externEntries?: ReadonlySet<string>;
  /**
   * Calls the original made and VC8 inlined (inlined-calls.ts): per site function's
   * address key, the callees the `inlined-call-restore` pass writes calls to there,
   * and the declarations their arguments are typed from.
   */
  inlinedCalls?: { calleesBySite: ReadonlyMap<string, InlinedCallee[]>; tables: InlinedCallTables };
  /**
   * The guarded form of `inlinedCalls` (guarded-call-restore.ts): per site function's
   * address key, the guarded callees whose calls are written back there. `probe` is set
   * only while the plan reads functions as the pipeline has them at that pass.
   */
  guardedCalls?: {
    calleesBySite: ReadonlyMap<string, GuardedCallee[]>;
    tables: GuardedCallTables;
    probe?: { capture: (fn: FunctionDecl) => void; onSite: (e: GuardedCallSite) => void };
  };
  /**
   * The null default of each field the original reads through a null-guarded getter
   * (null-getters.ts), keyed `<pointee type>|<member path>`, for `compare-form` and
   * `branch-layout`.
   */
  nullGetters?: NullGetterTable;
  /** Enumerator name -> value (null-getters.ts), for the constant such a getter is compared with. */
  nullGetterEnums?: Record<string, number>;
  /** Optional precomputed method mappings for call-site rewriting */
  methodMappings?: Record<string, MethodCallMapping>;
  /** Analyzed globals for static-local injection into function bodies */
  analyzedGlobals?: AnalyzedDataSymbol[];
  /**
   * Where the program is mapped, as Ghidra reports it (`ProgramInfo.imageBase`,
   * hex, e.g. `"00400000"`). `global-address-literal` uses it as the floor below
   * which an "address" is not one: a symbol under the base is a Ghidra
   * placeholder, and the literal matching it is a size or a count — `0x30000`
   * clears the 64KB platform reserve and is still a byte count.
   */
  imageBase?: string;
  /**
   * The image's data blocks, [start, end) (`ProgramInfo.dataSections`). Only an address
   * inside one is taken as an address when it is an operand of integer `+`/`-`.
   */
  dataSections?: ReadonlyArray<readonly [number, number]>;
  /** File-local globals for the current impl file */
  fileLocalGlobals?: AnalyzedDataSymbol[];
  /** Struct/union/enum names, for the qualified-name cleanup on reference sites. */
  _namespaceCollisionTypeNames?: string[];
  /** `Ns::Class::name` data references whose class segment is kept. */
  _keptTypeQualifiedNames?: string[];
  /** Emitted spellings of root-scope classes. */
  _rootClassQualifiers?: string[];
  /** The resolved entity behind `_enclosingNamespace`; passes segments around
   *  without anyone re-splitting the rendered text. */
  _enclosingResolvedNamespace?: ResolvedNamespace;
  /** Internal: accumulated preambles from injection-aware plugins */
  _preambles?: Set<string>;
  /**
   * The header inlines whose fields `acc` vc8form tags read through an inline twin
   * (accessor-twins.ts), and, while one function is generated, the twin definitions its
   * applied forms call: written once per file, ahead of the first function calling each.
   */
  accessorTwins?: Vc8Accessor[];
  /** Getters the callers expanded in place, with the forced-inline twins sites call (getter-twins.ts). */
  getterTwins?: GetterTwinDef[];
  /** Header inlines the callers expanded in place, with their forced-inline twins (host-twins.ts). */
  hostTwins?: import('./host-twins.js').HostTwinDef[];
  _fnPrefix?: string[];
  /**
   * Internal: the namespace block the current impl file's bodies are emitted
   * inside. C++ name lookup for a reference's leading qualifier starts here, so
   * `namespace-shadow-qualify` needs it to tell a shadowed reference from a
   * correct one. Set per file by `generateImplementation`.
   */
  _enclosingNamespace?: string;
  /** Enum type names moved to shared d2_enums.h — skip in per-file headers */
  _sharedEnumTypes?: Set<string>;
  /**
   * Constant names that more than one enum declares with DIFFERENT values, so
   * `d2_enums.h` exports none of them at global scope. Only the qualified
   * `<Enum>_ns::Name` spelling means anything for these.
   */
  _ambiguousEnumConstants?: string[];
  /** Enum name → the member names it declares, un-deduplicated. */
  _enumMembers?: Record<string, string[]>;
  /** Enum name → member name → value. */
  _enumMemberValues?: Record<string, Record<string, number>>;
  /**
   * Full set of namespace paths that exist in the project (e.g.
   * "D2Common::Unit::Path", "D2Common::Path::DynamicPath"). Used to make
   * redundant-qualifier stripping collision-aware: a prefix is only stripped
   * if the remaining leading segment can't be captured by a sibling namespace
   * reachable from a deeper enclosing scope.
   */
  knownNamespaces?: Set<string>;
  /**
   * Type names that are ALSO an emitted namespace component (`ButtonWrapper`,
   * `Draw`). The type lives at root scope, so every reference to it from inside
   * the shadowing namespace must be spelled `::ButtonWrapper`.
   */
  shadowedTypeNames?: Set<string>;
  /** Aggregates a same-named function hides, with their elaborating keyword. */
  functionHiddenTypes?: ReadonlyMap<string, 'struct' | 'union' | 'enum'>;
  /**
   * Map from function address (bigint) to the function defined there, carrying
   * the namespace a reference to it has to name. Built once, from the run's
   * namespace resolution, so a func-ptr literal is spelled the way the
   * definition is.
   */
  functionAddressMap?: Map<bigint, FuncPtrTarget>;
  /** Map from function name to its header path — for adding includes when func-ptr-literal resolves references */
  functionNameToHeader?: Map<string, string>;
  /**
   * Every header that declares a given bare function name, each tagged with the
   * qualified name a reference to it is spelled with. A bare name is not a key:
   * `Initialize` is declared by four different renderers, so a reference has to
   * be resolved from the qualifier written at the reference site.
   */
  functionNameCandidates?: Map<string, { qualified: string; header: string }[]>;
  /**
   * Reference spelling the DECOMPILER printed for a function → the spelling its
   * emitted DECLARATION uses. Non-empty only where the two round-trips
   * disagree, i.e. where a rename or a namespace move landed between them; the
   * body then references a name the tree never declares. Applied on the AST by
   * `function-name-reconcile`.
   */
  functionRefAliases?: Record<string, string>;
  /** Bitfield catalog: "field_0xNN:mask" → bitfield member name */
  bitfieldCatalog?: Map<string, string>;
  /** Current source file name (e.g., "D2Game/Quests/A1Q4") — used for quest union rewriting */
  sourceFileName?: string;
  /** BuildInfo output — populated by generateFilesForFunctions after graph resolution */
  _buildInfo?: import('../modules/buildinfo.js').BuildInfo;
  /** What the foreign sources read for this generation hash to (readForeignSourcesAt). */
  _foreignSourcesFingerprint?: string;
  /** Internal: accumulated identifiers from all function bodies in the current file */
  _fileIdentifiers?: Set<string>;
  /**
   * Internal: function-pointer typedef names `funcptr-arg-cast` spelled into the
   * current file's bodies. They have to be declared in the file — the callee's
   * header need not be included there.
   */
  _castTypedefs?: Set<string>;
  /**
   * Internal: for each body identifier, how many distinct function bodies (across
   * ALL files) reference it. Drives the globals.h "referenced-but-undeclared"
   * safety net — a static-local symbol named in >1 body needs an extern so those
   * other bodies compile. Unlike `_fileIdentifiers`, this is NOT reset per file.
   */
  bodyIdentifierFnCounts?: Map<string, number>;
  /**
   * Tables that let `funcptr-arg-cast` decide, per call site, whether the
   * function whose address is being passed really has a different prototype
   * from the funcdef the parameter is declared with. Built once per run.
   */
  funcPtrArgCasts?: FuncPtrArgCastTables;
  /** The data the compiler made (compiler-data.ts): labels the bodies spell as literals. */
  compilerLiterals?: import('./compiler-data.js').CompilerDataResult;
  /** `compiler-literal`'s options, built once so its transformer cache hits. */
  _compilerLiteralOptions?: Record<string, unknown>;
}

/**
 * Per-enclosing-scope views of the shared `funcptr-arg-cast` tables. The plugin
 * caches its transformer on the options OBJECT, so a fresh object per function
 * would rebuild it every time; one object per distinct scope keeps that cache
 * useful while still letting the plugin resolve unqualified names the way C++
 * does.
 */
const funcPtrArgCastScopeViews = new WeakMap<object, Map<string, FuncPtrArgCastTables>>();

function funcPtrArgCastsForScope(
  tables: FuncPtrArgCastTables,
  segments: readonly string[] | undefined,
): FuncPtrArgCastTables {
  if (!segments || segments.length === 0) return tables;
  const key = segments.join('::');
  let views = funcPtrArgCastScopeViews.get(tables);
  if (!views) { views = new Map(); funcPtrArgCastScopeViews.set(tables, views); }
  let view = views.get(key);
  if (!view) {
    view = { ...tables, enclosingSegments: [...segments] } as FuncPtrArgCastTables;
    views.set(key, view);
  }
  return view;
}

/** @see ImplGenContext.funcPtrArgCasts */
/**
 * One member of a set of functions that share their whole qualified name - the
 * same namespace AND the same leaf, at different addresses (`D2Win::Src::
 * D2WinImage::Draw` at 004fd1f0 and at 004fd470). Every name-keyed table drops
 * such a name as ambiguous, and the decompile spells both the same, so only the
 * address the code takes (`operandRefs.functions`) says which one a body means.
 * These are the entries the tables would hold for this member alone.
 */
export interface PinnableOverload {
  /** The spellings a reference to the set carries: the Ghidra path and its emitted forms. */
  keys: string[];
  /** `functionSignatures`' comparison key. */
  signature: string;
  /** `functionGhidraConventions`' value. */
  ghidraConvention: string;
  /** `functionParamTypes`' value. */
  paramTypes: string[];
  /** `functionReturnTypes`' value. */
  returnType: string;
  /** `functionConventions`' value. */
  convention: string;
}

export interface FuncPtrArgCastTables {
  /** Callable spelling -> what a call to it may write (codegen/write-effects-table.ts). */
  writeEffects?: Record<string, import('@ghidra-mcp/cpp-parser').WriteEffect>;
  /** Function address -> its entries, for each function whose qualified name another shares. */
  pinnableOverloads?: Record<string, PinnableOverload>;
  /**
   * Set only for ONE body: each spelling of a shared qualified name whose member the body's
   * instructions identify, with that member's exact type (see `pinnedOverloadTables`).
   */
  pinnedFunctions?: Record<string, { returnType: string; paramTypes: string[]; convention: string }>;
  /** Shifted pointer typedef -> its container, offset and member (shifted-pointers.ts). */
  shiftedPointers?: Record<string, { container: string; offset: number; member?: string }>;
  /** Out-parameter facts read from each callee's own body, on demand (out-params.ts). */
  outParams?: import('./out-params.js').OutParamOracle;
  /** Each callee's reach through each pointer parameter, read from its own body (param-reach.ts). */
  paramReach?: import('./param-reach.js').ParamReachOracle;
  /** Every enum type name. */
  enumTypes?: string[];
  /** Enums with no negative member: unsigned in Ghidra's type system. */
  unsignedEnums?: string[];
  /** Every enum constant name. */
  enumConstantNames?: string[];
  /** Enum constant -> the enum declaring it, for names only one enum declares. */
  enumConstantTypes?: Record<string, string>;
  /** Enum constant → value, for constant names unique program-wide. */
  enumValues?: Record<string, number>;
  /** Callable name (bare AND qualified) → param index → funcdef typedef name */
  paramFuncdefs: Record<string, Record<number, string>>;
  /**
   * System-header callee → slot → the callback typedef that slot declares.
   * Cast into only when the supplied function takes no parameters at all.
   */
  zeroArityCallbackSlots?: Record<string, Record<number, string>>;
  /**
   * The same, for a slot the SDK leaves unnamed: the callback type in parts,
   * built rather than named. Same arity-0 gate.
   */
  zeroArityCallbackCasts?: Record<string, Record<number, {
    returnType: string; paramTypes: string[]; convention?: string;
  }>>;
  /**
   * Slots whose callee discards the callback's return value, in the same parts:
   * cast into when the function's parameters match in number, convention and
   * pointer-ness.
   */
  discardedReturnCallbackCasts?: Record<string, Record<number, {
    returnType: string; paramTypes: string[]; convention?: string;
  }>>;
  /** Funcdef typedef name → its normalized signature key */
  funcdefSignatures: Record<string, string>;
  /** Funcdef name -> Ghidra's calling convention. */
  funcdefConventions?: Record<string, string>;
  /**
   * Funcdef name -> the convention keyword its emitted typedef carries ('' for
   * none), comparable with `functionConventions`.
   */
  funcdefConventionKeywords?: Record<string, string>;
  /** Function name (qualified and bare) -> Ghidra's calling convention. */
  functionGhidraConventions?: Record<string, string>;
  /** Function name (qualified and bare) -> the funcdefs it is stored as elsewhere. */
  functionStoredAs?: Record<string, string[]>;
  /** auto_proto `dt_xxxxxxxx` -> the one named funcdef with the same contract. */
  autoProtoAliases?: Record<string, string>;
  /** Function name (bare AND qualified) → its own normalized signature key */
  functionSignatures: Record<string, string>;
  /** Data-symbol names — a name that denotes data is never cast as a function */
  variableNames: string[];
  /** Names (bare AND qualified) of functions that return `void*` */
  voidPointerFunctions: string[];
  /** Funcdef typedefs a same-named function hides — the cast must say `::T` */
  rootQualifiedTypedefs: string[];
  /** Field names declared `void*` by every struct/union that has them */
  voidPointerFields?: string[];
  /** Callable name (bare AND qualified) → its emitted parameter type spellings, in order */
  functionParamTypes?: Record<string, string[]>;
  /**
   * Imported-SDK callee → its parameter type spellings, read off Ghidra's own
   * argument annotations (see `win32-signatures.ts`). A slot from this table is
   * cast into ONLY when both the parameter and the argument are pointers.
   */
  pointerOnlyParamTypes?: Record<string, string[]>;
  /** Callable name (bare AND qualified) → its emitted return type spelling */
  functionReturnTypes?: Record<string, string>;
  /**
   * Callable name (bare AND qualified) → the calling convention its emitted
   * declaration carries, for the conventions the emitter spells. A cast that
   * selects one member of an overload set has to name the member's whole type,
   * and the convention is part of it.
   */
  functionConventions?: Record<string, string>;
  /**
   * Every spelling that denotes a FUNCTION. Not pruned on signature collision -
   * two functions sharing a bare name disagree about the signature, not about
   * being functions.
   */
  functionNames?: string[];
  /** Bare names more than one function carries - i.e. an overload set */
  overloadedFunctionNames?: string[];
  /** Global leaf names owned by more than one namespace - never strip these bare. */
  ambiguousGlobalNames?: string[];
  /** Global variable name (as emitted) → its emitted declaration type spelling */
  globalTypes?: Record<string, string>;
  /**
   * Global variable name (as emitted) → its address in the image. Read by the
   * `stack-frame-address` fold solver — a folded `frameSlot - globalAddress`
   * literal cannot be undone without knowing where the global is — and by
   * `global-address-literal`, which turns a bare image address back into the
   * symbol it points into.
   */
  globalAddresses?: Record<string, number>;
  /**
   * Global variable name (as emitted) → its size in bytes, as the extraction
   * reports it. Paired with `globalAddresses` so an address that lands INSIDE a
   * global can be anchored to it at the right offset. The extent is never
   * inferred from the gap to the next symbol: that would hand a global storage
   * it does not own and anchor a store to the wrong object.
   */
  globalSizes?: Record<string, number>;
  /**
   * Global name → the stride of one element, for the globals Ghidra typed as
   * arrays. Read by `global-address-literal`: it is the exact width of the
   * window in which a loop bound can still belong to the object being walked,
   * and its absence says the global is not a declared array at all.
   */
  globalElementSizes?: Record<string, number>;
  /**
   * Every global and string Ghidra holds as [start, end, name], sorted by start, with no
   * name filtering: whether anything at all is at an address (`immediate-not-address`).
   */
  dataExtents?: Array<[number, number, string]>;
  /**
   * The entries of `globalAddresses` that are STRING CONSTANTS — `char[N]`
   * objects the declaration closure declares and defines from Ghidra's bytes.
   * A reference to one is the BARE NAME, which decays to `char*`; `&name` would
   * be `char(*)[N]`. Only the spelling differs; the resolution does not.
   */
  stringConstantNames?: string[];
  /** Global name -> the size Ghidra declares, not clamped at the next label. */
  globalDeclaredSizes?: Record<string, number>;
  /** Address (normalized) -> the exact value of the float/double datum there. */
  floatConstantValues?: Record<string, { name: string; value: number }>;
  /** A string's text -> the one address it is at (texts at two addresses are absent). */
  stringLiteralAddresses?: Record<string, number>;
  /**
   * Global variable name (as emitted) → the namespace segments its DEFINITION is
   * emitted in, empty for root scope. Read by `global-address-literal` so an
   * address resolved to a global is spelled with the scope that global actually
   * lives in — a literal address is folded into a body anywhere, and the bare
   * name only resolves where the definition happens to be in scope. The same
   * fact `func-ptr-literal` already carries for a function.
   */
  globalNamespaces?: Record<string, readonly string[]>;
  /**
   * The same, for the names a DATA INITIALIZER spells: every scope but a
   * function's static local, since an initializer names a struct-colocated extern
   * or a file-local static of its own unit as well as a `global`.
   */
  initializerDataNamespaces?: Record<string, readonly string[]>;
  /** Callables with a `...` tail — arguments past the declared ones have no type */
  varArgFunctions?: string[];
  /** Field name → declared type, where every aggregate declaring it agrees */
  fieldTypes?: Record<string, string>;
  /** Typedef name → the spelling it stands for, so hidden indirection is visible */
  typedefTargets?: Record<string, string>;
  /** Aggregate name → field name → declared type, exact where the walk is known */
  structFields?: Record<string, Record<string, string>>;
  /**
   * The aggregates whose emitted declaration carries a converting constructor,
   * so a C cast to one of them is legal C++ and already means the four-byte
   * reinterpretation. Every other aggregate has to have the cast written out.
   */
  convertingAggregates?: string[];
  /** Aggregate name → every member name its emitted declaration carries */
  aggregateMembers?: Record<string, string[]>;
  /** The aggregates that are unions */
  unionNames?: string[];
  /** Aggregate name -> field name -> byte offset. */
  structFieldOffsets?: Record<string, Record<string, number>>;
  /** Aggregate name -> size in bytes. */
  aggregateSizes?: Record<string, number>;
  /** Aggregate name -> size and alignment as the emitted declaration lays it out. */
  aggregateLayouts?: Record<string, { size: number; align: number }>;
  /** Aggregate name -> every field's offset, size and Ghidra type, in offset order. */
  structLayouts?: Record<string, Array<{ name: string; offset: number; size: number; type: string; bitSize?: number }>>;
  /**
   * Funcdef name → the return and parameter spellings the funcdef declares. A
   * call made THROUGH a function-pointer field or variable has no callee name
   * for a name table to match, so this is the only record of what that call
   * returns and what it takes.
   */
  funcdefDecls?: Record<string, FuncdefDecl>;
  /** Aggregate name → field name → the funcdef its declared type names */
  structFieldFuncdefs?: Record<string, Record<string, string>>;
  /** Field name → funcdef, where every aggregate declaring that name agrees */
  fieldFuncdefs?: Record<string, string>;
  /** Enclosing namespace segments for the body being transformed, outermost first */
  enclosingSegments?: string[];
  /** Typed vtables: where each class keeps its vtable pointer and what every slot takes */
  vtableDispatch?: import('./vtable-dispatch.js').VtableDispatchTables;
}

/** @see FuncPtrArgCastTables.funcdefDecls */
export interface FuncdefDecl {
  returnType: string;
  paramTypes: string[];
  varArgs: boolean;
}

/**
 * Generate an implementation file
 */
export function generateImplementation(
  name: string,
  functions: ExtractedFunction[],
  classInfo: DetectedClass | undefined,
  headerPath: string,
  options: ReconstructOptions,
  context?: ImplGenContext,
  extraIncludes?: string[],
  crtHeaders?: Set<string>,
  internalFunctions?: Set<string>,
  /** Set of data type names (struct/union/enum) that collide with namespace
   *  components. Kept in the signature for callers; the collision itself is now
   *  resolved on the AST by `qualified-name-cleanup`. */
  dataTypeNames?: Set<string>,
  /**
   * The unit's inline header instead of its .cpp (inline-hosts.ts): `functions` are
   * its inline hosts, each defined with the COMDAT specifiers its declaration has.
   */
  asInlineHeader?: boolean,
): string {
  // Set source file name for quest union rewriting
  if (context) {
    context.sourceFileName = name;
  }
  const lines: string[] = [];

  // Generated file banner
  lines.push('// Auto-generated by ghidra-mcp — DO NOT EDIT');
  lines.push('');
  if (asInlineHeader) {
    lines.push('#pragma once');
    lines.push('');
  }

  // Include header
  const headerInclude = headerPath.replace(/\\/g, '/');
  lines.push(`#include "${headerInclude}"`);

  // Cross-file includes — deduped; the globals header and a type-owner header can
  // resolve to the same file, and the own header is already emitted above.
  if (extraIncludes && extraIncludes.length > 0) {
    const seen = new Set([headerInclude]);
    for (const inc of [...extraIncludes].sort()) {
      const normalized = inc.replace(/\\/g, '/');
      if (seen.has(normalized)) continue;
      seen.add(normalized);
      lines.push(`#include "${normalized}"`);
    }
  }
  lines.push('');

  // Collect library headers needed by referenced functions
  const libraryHeaders = new Set<string>();
  if (context?.libraries) {
    for (const func of functions) {
      for (const called of func.calledFunctions ?? []) {
        const libFunc = context.libraries.getByName(called);
        if (libFunc) {
          libraryHeaders.add(libFunc.header);
        }
      }
    }
  }

  // CRT/stdlib includes — use precise headers when provided, otherwise fall back to blanket includes
  if (crtHeaders && crtHeaders.size > 0) {
    for (const header of [...crtHeaders].sort()) {
      lines.push(`#include ${header}`);
    }
  } else if (!crtHeaders) {
    // Legacy fallback: blanket includes when no CRT analysis was performed
    lines.push('#include <cstring>');
    lines.push('#include <cstdlib>');
  }
  // Add any extra library headers (not already covered by CRT headers)
  for (const header of [...libraryHeaders].sort()) {
    if (!crtHeaders?.has(header)) {
      lines.push(`#include ${header}`);
    }
  }
  lines.push('');

  const { resolvedNamespace, namespace, useNamespace } = unitNamespace(functions, classInfo, options);


  // Funcdef typedefs the body casts to must be declared at ROOT scope, before
  // the namespace opens: a cast may spell one `::T` to escape a same-named
  // function that would otherwise hide it.
  const rootTypedefInsertIndex = lines.length;

  // Open namespace
  if (useNamespace) {
    lines.push(`namespace ${namespace} {`);
    lines.push('');
  }

  // Bodies are transformed below and their references resolve from inside this
  // block — tell the shadow-qualifier which scope that is.
  if (context) {
    context._enclosingNamespace = useNamespace ? namespace : undefined;
    context._enclosingResolvedNamespace = useNamespace ? resolvedNamespace : undefined;
  }

  // A static function has no declaration in the header; one a function above its
  // definition references is declared here.
  const fileStatic = (func: ExtractedFunction) =>
    context?.fileStaticFunctions?.get(fileStaticKey(func.address));
  {
    const forward: string[] = [];
    const seen = new Set<string>();
    for (const func of functions) {
      const entry = fileStatic(func);
      if (entry && [...entry.referrers].some(r => seen.has(r))) {
        forward.push(`static ${generateFunctionSignature(func)};`);
      }
      seen.add(fileStaticKey(func.address));
    }
    if (forward.length > 0) lines.push(...forward, '');
  }

  // File-local globals are emitted after the bodies, at rootTypedefInsertIndex.
  // Reset accumulated identifiers for this file
  if (context) {
    context._fileIdentifiers = undefined;
    context._castTypedefs = undefined;
  }

  // The keep-alive references of unreferenced statics (keepAliveDefinition), written
  // after every definition: a symbol declared ahead of a function shifts the order VC8
  // breaks its register ties in (SKILLDESC_CalcElemDamageRange 004e89a0).
  const keepAlive: string[] = [];
  const emittedTwins = new Set<string>();
  if (context) context._fnPrefix = undefined;
  // Generate function implementations, grouping consecutive same-ifdef functions
  let currentIfdef: string | undefined;
  for (const func of functions) {
    // Skip external functions (they're just declarations)
    if (func.isExternal) continue;

    // Skip library functions — they don't get implementations
    if (func.isLibrary) continue;

    // A thunk is a single JMP. It gets a forwarder, never a decompiled body:
    // `decompile` on a thunk returns the TARGET's body under the thunk's name,
    // so emitting that text would copy every target under a second name.
    if (func.isThunk) {
      const forwarder = unitThunkForwarder(
        func, classInfo, context, useNamespace ? resolvedNamespace : undefined
      );
      if (!forwarder) continue;
      if (func.ifdef !== currentIfdef) {
        if (currentIfdef) {
          lines.push(`#endif // ${currentIfdef}`);
          lines.push('');
        }
        if (func.ifdef) lines.push(`#ifdef ${func.ifdef}`);
        currentIfdef = func.ifdef;
      }
      lines.push(forwarder);
      lines.push('');
      continue;
    }

    // Group consecutive functions with the same ifdef under one guard
    if (func.ifdef !== currentIfdef) {
      if (currentIfdef) {
        lines.push(`#endif // ${currentIfdef}`);
        lines.push('');
      }
      if (func.ifdef) {
        lines.push(`#ifdef ${func.ifdef}`);
      }
      currentIfdef = func.ifdef;
    }

    const isInternal = (internalFunctions?.has(func.name) ?? false) || fileStatic(func) !== undefined;
    const isInline = fileStatic(func)?.inline === true;
    let impl: string;
    // A compiler-generated C++ EH handler stub gets the body of a frame that
    // handles nothing (see eh-handler-stub.ts), not its decompiled one.
    if (context?.funcPtrArgCasts && isMsvcEhHandlerStub(func, context.funcPtrArgCasts.globalTypes ?? {})) {
      lines.push(generateEhHandlerDefinition(func));
      lines.push('');
      continue;
    }
    // A template member defined in a namespaced unit (the COMDAT that unit's object
    // compiled) is an explicit specialization: it is defined at root scope, which
    // encloses the template, so the unit's namespace closes around it.
    const rootMember = useNamespace && memberDefinitionScope(func) !== undefined;
    if (rootMember) {
      lines.push(`} // namespace ${namespace}`, '');
      if (context) {
        context._enclosingNamespace = undefined;
        context._enclosingResolvedNamespace = undefined;
      }
    }
    const definitionNamespace = useNamespace && !rootMember ? resolvedNamespace : undefined;
    try {
      impl = generateFunctionImplementation(func, classInfo, options, context, isInternal, definitionNamespace, isInline, asInlineHeader);
    } catch (err) {
      if (err instanceof RangeError && /call stack|stack size/i.test(String(err.message))) {
        parseErrorCount++;
        console.error(`[STACK OVERFLOW] ${func.name} @ ${func.address} — using raw body`);
        // Emit raw decompiled code as fallback
        const rawBody = func.decompiled ?? '    // Decompilation not available';
        const hexAddr = func.address.includes(':') ? func.address.slice(func.address.lastIndexOf(':') + 1) : func.address;
        impl = `// 1.14d: ${hexAddr}\n${rawBody}`;
      } else {
        throw err;
      }
    }
    // The inline twins this function's forms call, each once per scope of the file.
    const twins = context?._fnPrefix;
    if (context) context._fnPrefix = undefined;
    for (const t of twins ?? []) {
      const k = `${rootMember ? 'root' : 'unit'}\0${t}`;
      if (emittedTwins.has(k)) continue;
      emittedTwins.add(k);
      lines.push(t, '');
    }
    // An inline header's body is marked for the module pass, which may publish it.
    const markInline = asInlineHeader && declarationMarkersOn() && !!func.address;
    if (markInline) lines.push(`${INLINE_MARKER}${func.address}`);
    lines.push(impl);
    if (markInline) lines.push(INLINE_END_MARKER);
    lines.push('');
    if (fileStatic(func)?.keepAlive) {
      const keep = keepAliveDefinition(func);
      if (keep) keepAlive.push(keep);
    }
    if (context?.externEntries?.has(fileStaticKey(func.address))) {
      const entry = externEntryDefinition(func, definitionNamespace);
      if (entry) lines.push(entry, '');
    }
    if (rootMember) {
      lines.push(`namespace ${namespace} {`, '');
      if (context) {
        context._enclosingNamespace = namespace;
        context._enclosingResolvedNamespace = resolvedNamespace;
      }
    }
  }
  // Close any trailing ifdef
  if (currentIfdef) {
    lines.push(`#endif // ${currentIfdef}`);
    lines.push('');
  }
  if (keepAlive.length > 0) lines.push(...keepAlive, '');

  // Now that all function bodies have been generated and _fileIdentifiers accumulated,
  // emit file-local globals filtered by actual usage, spliced at the deferred position.
  if (context?.fileLocalGlobals && context.fileLocalGlobals.length > 0) {
    // A file-local is a ROOT symbol (namespaced ones are never demoted), so it is
    // defined at root scope, BEFORE the namespace opens - where globals.h declared
    // it and globals.cpp defined it until it moved here. Its type and its
    // initializer then resolve exactly as they did there: inside the namespace a
    // same-named namespace hides a root struct (`IgnoreList`), and a body's `::x`
    // finds nothing in it.
    setInitializerNamespace(undefined);
    const fileLocalLines: string[] = [];
    // A homed global (file-local-globals.ts assignDataHomes) sits in the same run,
    // in address order, with EXTERNAL linkage: several TUs name it and declare it
    // through this TU's data header. It is defined exactly as a globals unit
    // defined it - same renderer, same initializer scope, inside its own
    // namespace block - so moving it here moves storage and changes no value.
    let openNamespace: string | undefined;
    const closeNamespace = () => {
      if (openNamespace === undefined) return;
      fileLocalLines.push(`} // namespace ${openNamespace}`);
      openNamespace = undefined;
      setInitializerNamespace(undefined);
    };
    for (const global of context.fileLocalGlobals) {
      if (global.scope === 'global' && global.homeFile !== undefined) {
        const resolved = emittedNamespaceOf(global);
        const rendered = renderNamespace(resolved);
        if (rendered !== openNamespace) {
          closeNamespace();
          if (rendered) {
            fileLocalLines.push(`namespace ${rendered} {`);
            openNamespace = rendered;
            setInitializerNamespace(resolved);
          }
        }
        const name = sanitizeSymbolName(global.suggestedName || global.name);
        const aliasLine = globalAliasComment(global);
        if (aliasLine) fileLocalLines.push(aliasLine);
        recordDeclaredName(name);
        setCentralInitializerScope(true);
        const definition = globalDefinition(global, name);
        setCentralInitializerScope(false);
        fileLocalLines.push(`${definition} ${globalGuardLine(name, guardQualifiedName(rendered, name), 'external', hasDefinitionInitializer(global))}`);
        continue;
      }
      closeNamespace();
      // The spelling globals.h and globals.cpp give the same symbol.
      let type = normalizeGlobalDeclType(global.suggestedType || global.dataType);
      let name = global.suggestedName || global.name;
      const aliasLine = globalAliasComment(global);
      if (aliasLine) fileLocalLines.push(aliasLine);

      // Sanitize name
      name = name.replace(/[^A-Za-z0-9_]/g, '_');
      if (/^\d/.test(name)) name = '_' + name;
      if (!name || name === '_') name = `_global_${global.address}`;

      // NOTE: do NOT skip on `_fileIdentifiers` membership here. These globals are
      // file-local precisely because computeFileLocalGlobals saw all their
      // referencing functions in THIS file — they're used by construction. The
      // identifier set is built from transform output and misses bare lowercase
      // global-variable refs (e.g. `gbNetworkPacketSyncFlag++`), so the old skip
      // dropped genuinely-used globals → "'x' was not declared". An emitted-but-
      // unused static is at worst a warning, never an error.

      // `auto` is a one-byte `undefined` slot, and it must resolve to the SAME
      // type globals.h gives the same symbol when it is not file-local - `int`
      // here made `&sym` an `int*` against a `uint8_t*` reference.
      if (type === 'auto') type = 'uint8_t';

      // A file-local static IS a declaration — and the only one this symbol
      // gets. The closure pass must not add an `extern` for it: that would be a
      // conflicting declaration in this TU and a phantom symbol in every other.
      recordDeclaredName(name);

      const guardLine = globalGuardLine(name, guardQualifiedName(undefined, name),
        'static', hasDefinitionInitializer(global));
      if (global.initializedData) {
        const arrayInfo = inferArrayDeclaration(global);
        // The declared type must travel with the value: without it the walk has
        // no element/field types and every pointer slot is emitted uncast — the
        // same call in globals.cpp has always passed it.
        setInitializerOwnerAddress(global.address);
        const initializer = emitDataValue(global.initializedData, 0, type);
        setInitializerOwnerAddress(undefined);
        // As globalDefinition writes it: an empty list is no aggregate init in C++03.
        if (initializer === '{}' && derivedTemplateInstance(type)) {
          fileLocalLines.push(`static ${normalizeArrayDeclaration(type, name)};`);
        } else if (arrayInfo && (global.initializedData.kind === 'array' || isWideTextDatum(global, type))) {
          fileLocalLines.push(`static ${rootQualifyShadowedType(arrayInfo.type)} ${name}[${arrayInfo.count}] = ${initializer};`);
        } else {
          fileLocalLines.push(`static ${normalizeArrayDeclaration(type, name)} = ${braceArrayInitializer(type, initializer)};`);
        }
      } else if (global.isInitialized) {
        // The one renderer globals.h and globals.cpp use. The local copy of it
        // quoted a single character and nothing else, so Ghidra's rendered text
        // for a `char[N]` went out bare (`= { end }`) and its all-numeric
        // addresses (`00304096`) were read by C++ as OCTAL.
        const arrayInfo = inferArrayDeclaration(global);
        setInitializerOwnerAddress(global.address);
        let value = renderGlobalScalarInitializer(global.value, type, arrayInfo?.count);
        setInitializerOwnerAddress(undefined);
        if (!arrayInfo && value === '{}' && derivedTemplateInstance(type)) {
          fileLocalLines.push(`static ${normalizeArrayDeclaration(type, name)};`);
        } else if (arrayInfo) {
          fileLocalLines.push(`static ${rootQualifyShadowedType(arrayInfo.type)} ${name}[${arrayInfo.count}] = { ${value} };`);
        } else {
          const decl = normalizeArrayDeclaration(type, name);
          const isArray = /\[\d+\]/.test(decl);
          if (isArray) {
            fileLocalLines.push(`static ${decl} = { ${value} };`);
          } else {
            fileLocalLines.push(`static ${decl} = ${value};`);
          }
        }
      } else {
        if (type === 'auto') type = 'uint8_t';
        const arrayInfo = inferArrayDeclaration(global);
        if (arrayInfo) {
          fileLocalLines.push(`static ${rootQualifyShadowedType(arrayInfo.type)} ${name}[${arrayInfo.count}];`);
        } else {
          fileLocalLines.push(`static ${normalizeArrayDeclaration(type, name)};`);
        }
      }
      fileLocalLines[fileLocalLines.length - 1] += ` ${guardLine}`;
    }
    closeNamespace();

    setInitializerNamespace(undefined);

    if (fileLocalLines.length > 0) {
      lines.splice(rootTypedefInsertIndex, 0, ...fileLocalLines, '');
    }
  }

  // `funcptr-arg-cast` spells a funcdef typedef into a cast whose callee lives in
  // another module, so no header this file includes declares it ("error: expected
  // ')' before 'fpInsertExpansionCd'"). Declare exactly the typedefs the casts
  // used — NOT every body identifier that happens to share a FUNCTION_DEFINITION
  // name, which turns a local called `length` into a typedef. The RECON_FPTD
  // guard is the same one the headers use, so at most one definition expands.
  if (context?._castTypedefs && context._castTypedefs.size > 0) {
    const typedefs: string[] = [];
    for (const name of context._castTypedefs) {
      const decl = guardedFuncDefTypedef(name);
      if (decl) typedefs.push(decl);
    }
    if (typedefs.length > 0) {
      lines.splice(rootTypedefInsertIndex, 0, ...typedefs, '');
    }
  }

  // Close namespace
  if (useNamespace) {
    lines.push(`} // namespace ${namespace}`);
  }

  // ── Generate wrapper functions for methods with namespace ──────────────────
  // Methods are always at global scope. If the original function had a namespace,
  // generate a wrapper in that namespace to preserve the original calling convention.
  if (classInfo && options.organization === 'namespace') {
    const methodsWithWrappers = functions.filter(f =>
      f.parentClass === classInfo.name &&
      f.namespace &&  // Has a namespace (methods are global, so any namespace means wrapper needed)
      !f.isExternal &&
      !f.isThunk &&
      !f.isLibrary
    );

    if (methodsWithWrappers.length > 0) {
      lines.push('');
      lines.push('// =============================================================================');
      lines.push('// Wrapper functions (preserve original namespace calling conventions)');
      lines.push('// =============================================================================');
      lines.push('');

      // Group by namespace
      const byNamespace = new Map<string, typeof methodsWithWrappers>();
      for (const func of methodsWithWrappers) {
        if (!byNamespace.has(func.namespace!)) {
          byNamespace.set(func.namespace!, []);
        }
        byNamespace.get(func.namespace!)!.push(func);
      }

      // Emit wrappers grouped by namespace
      for (const [wrapperNs, funcs] of byNamespace) {
        if (isValidNamespace(wrapperNs)) {
          lines.push(`namespace ${wrapperNs} {`);
          lines.push('');

          for (const func of funcs) {
            // Generate wrapper function signature
            const params = func.parameters || [];
            const returnType = func.returnType || 'void';
            const paramList = params.map(p => `${p.dataType} ${p.name}`).join(', ');

            lines.push(`// Wrapper for ${classInfo.name}::${func.name} (original location)`);
            lines.push(`${returnType} ${func.name}(${paramList}) {`);

            // Generate method call
            const thisParam = params[0]?.name || 'pThis';
            const argList = params.slice(1).map(p => p.name).join(', ');

            if (returnType !== 'void') {
              if (params.length > 1) {
                lines.push(`    return ${thisParam}->${func.name}(${argList});`);
              } else {
                lines.push(`    return ${thisParam}->${func.name}();`);
              }
            } else {
              if (params.length > 1) {
                lines.push(`    ${thisParam}->${func.name}(${argList});`);
              } else {
                lines.push(`    ${thisParam}->${func.name}();`);
              }
            }
            lines.push(`}`);
            lines.push('');
          }

          lines.push(`} // namespace ${wrapperNs}`);
          lines.push('');
        }
      }
    }
  }

  let output = lines.join('\n');

  // (`Forms::D2WinImage::FuncName` → `Forms::FuncName` when D2WinImage is a
  //  struct is decided on the QualifiedId node by `qualified-name-cleanup`, not
  //  on this file's text — see transformDecompiledCode.)

  // (Redundant enclosing-namespace prefixes are dropped on the reference's own
  //  QualifiedId by `enclosing-namespace-strip` — see transformDecompiledCode.)

  const entryPointLines: string[] = [];
  // ── Process entry point ───────────────────────────────────────────────────
  // The PE entry symbol is `WinMain@16` at ROOT scope. Ghidra hangs the function
  // under the namespace of the file it belongs to, so the emitted definition
  // mangles as `D2Client::Engine::Application::WinMain(...)` and no link can ever
  // find an entry point. Emit a forwarder that has the name the linker wants.
  //
  // The forwarder takes exactly the STACK parameters. Ghidra's recovered
  // prototype for 1.14d has three further parameters whose storage is EBP/ESI/EBX
  // — registers, inherited at entry, never pushed by the OS. They are part of the
  // body's model of itself, not of the call contract, so they cannot appear in
  // the entry signature; they are forwarded as zero and the comment says so.
  if (useNamespace && options.organization === 'namespace') {
    for (const func of functions) {
      if (func.isExternal || func.isThunk || func.isLibrary) continue;
      if (func.parentClass) continue;
      if (!ENTRY_POINT_NAMES.has(func.name)) continue;
      const params = func.parameters ?? [];
      const isStackParam = (p: { storage?: string }) => !p.storage || /^Stack\[/.test(p.storage);
      const stackParams = params.filter(isStackParam);
      // A prototype with no stack parameters at all says nothing about the ABI;
      // do not invent one.
      if (params.length > 0 && stackParams.length === 0) continue;
      const registerParams = params.filter(p => !isStackParam(p));
      const declArgs = stackParams.length > 0
        ? stackParams.map(p => `${p.dataType} ${p.name}`).join(', ')
        : 'void';
      const callArgs = [
        ...stackParams.map(p => p.name),
        ...registerParams.map(() => '0'),
      ].join(', ');
      const ret = func.returnType && func.returnType !== 'void' ? 'return ' : '';
      entryPointLines.push('');
      entryPointLines.push(`// Process entry point — the linker resolves \`${func.name}\` at root scope,`);
      entryPointLines.push(`// not \`${namespace}::${func.name}\`.`);
      if (registerParams.length > 0) {
        entryPointLines.push(`// ${registerParams.map(p => p.name).join(', ')} are register-storage in Ghidra's`);
        entryPointLines.push('// prototype (inherited, not pushed by the caller); they are not entry arguments.');
      }
      entryPointLines.push(`extern "C" ${func.returnType || 'int'} __stdcall ${func.name}(${declArgs}) {`);
      entryPointLines.push(`    ${ret}${namespace}::${func.name}(${callArgs});`);
      entryPointLines.push('}');
    }
  }
  if (entryPointLines.length > 0) {
    // Appended AFTER the qualifier stripper: it removes the enclosing namespace
    // from a qualified name, which would turn the forwarder's
    // `D2Client::Engine::Application::WinMain(...)` into a call to ITSELF.
    output = output + '\n' + entryPointLines.join('\n');
  }

  // Prepend any accumulated preambles (deduplicated inline helpers, etc.)
  if (context?._preambles && context._preambles.size > 0) {
    // Deduplicate by splitting each preamble into individual lines/blocks and merging
    const allPreambleLines = new Set<string>();
    for (const preamble of context._preambles) {
      // Each preamble block is already deduplicated per-function, but across
      // functions the same helpers may appear. Split on double-newline (block separator).
      for (const block of preamble.split('\n\n')) {
        const trimmed = block.trim();
        if (trimmed) allPreambleLines.add(trimmed);
      }
    }

    if (allPreambleLines.size > 0) {
      const preambleSection = [...allPreambleLines].join('\n\n') + '\n\n';
      // Insert after the #include block: find the first blank line after includes
      const includeEndIdx = output.indexOf('\n\n', output.lastIndexOf('#include'));
      if (includeEndIdx !== -1) {
        output = output.slice(0, includeEndIdx + 2) + preambleSection + output.slice(includeEndIdx + 2);
      } else {
        output = preambleSection + output;
      }
    }
  }

  return output;
}

/**
 * One function as the transform pipeline has it where `guarded-call-restore` runs, and
 * the calls that pass writes in it to `callees`. The body is generated exactly as its
 * unit generates it, inside the namespace block the unit opens, and the text is
 * discarded; nothing the generation records reaches `context`, and what it prints is
 * dropped.
 */
export function probeGuardedCalls(
  func: ExtractedFunction,
  options: ReconstructOptions,
  context: ImplGenContext,
  callees: GuardedCallee[],
  tables: GuardedCallTables,
): { fn: FunctionDecl | undefined; sites: GuardedCallSite[] } {
  const sites: GuardedCallSite[] = [];
  let fn: FunctionDecl | undefined;
  if (!func.decompiled || func.parentClass) return { fn, sites };
  const resolved = namespaceResolution().of(func);
  const namespace = renderNamespace(resolved);
  const useNamespace = !!namespace && !resolved?.classScope && options.organization === 'namespace' && isValidNamespace(namespace);
  const probe: ImplGenContext = {
    ...context,
    _fileIdentifiers: undefined,
    _castTypedefs: undefined,
    _preambles: undefined,
    bodyIdentifierFnCounts: new Map(),
    // Tables memoised on this array would be built before the unit generation fills
    // in what they read (functionNameToHeader); a copy keeps them out of the cache.
    analyzedGlobals: context.analyzedGlobals ? [...context.analyzedGlobals] : undefined,
    _enclosingNamespace: useNamespace ? namespace : undefined,
    _enclosingResolvedNamespace: useNamespace ? resolved : undefined,
    guardedCalls: {
      calleesBySite: new Map([[fileStaticKey(func.address), callees]]),
      tables,
      probe: { capture: f => { fn = f; }, onSite: s => { sites.push(s); } },
    },
  };
  const quiet = { log: console.log, warn: console.warn, error: console.error };
  const errors = { path: parseErrorLogPath, count: parseErrorCount };
  console.log = console.warn = console.error = () => {};
  parseErrorLogPath = null;
  try {
    generateFunctionImplementation(func, undefined, options, probe, false, useNamespace ? resolved : undefined);
  } catch {
    return { fn: undefined, sites: [] };
  } finally {
    Object.assign(console, quiet);
    parseErrorLogPath = errors.path;
    parseErrorCount = errors.count;
  }
  return { fn, sites };
}

/**
 * Generate a single function implementation
 *
 * Override priority:
 * 1. If an override with action "replace" exists, use sourceFile content as body
 * 2. If an override with action "patch" exists, transform then patch
 * 3. Otherwise, use standard cpp-parser transform
 */
export function generateFunctionImplementation(
  func: ExtractedFunction,
  classInfo: DetectedClass | undefined,
  options: ReconstructOptions,
  context?: ImplGenContext,
  isInternal?: boolean,
  /**
   * The namespace block this body is emitted inside, as the resolved entity.
   * Passed explicitly rather than read back off the rendered text: the body's
   * references are shortened against these segments, and a file that opens no
   * namespace block must not have anything shortened.
   */
  enclosingNamespace?: ResolvedNamespace,
  /** Defined `inline`: the original inlined every call to it (inlined-calls.ts). */
  isInline?: boolean,
  /** Defined in a header with the COMDAT specifiers: a header inline (inline-hosts.ts). */
  isComdat?: boolean,
): string {
  const lines: string[] = [];

  // Add function comment if available (strip Ghidra metadata)
  if (func.comment) {
    const cleaned = cleanFunctionComment(func.comment, context?.functionAddressMap);
    if (cleaned) {
      for (const commentLine of cleaned.split('\n')) {
        lines.push(`// ${commentLine}`);
      }
    }
  }

  const orphan = orphanMarker(func);
  if (orphan) lines.push(orphan);

  // Add address comment — with cross-platform reference if available
  {
    const stripAddr = (a: string) => a.includes(':') ? a.slice(a.lastIndexOf(':') + 1) : a;
    if (func.crossPlatformAddress) {
      const xplat = func.crossPlatformAddress;
      if (func.platform) {
        lines.push(`// 1.14d ${func.platform}: ${stripAddr(func.address)}`);
      } else {
        lines.push(`// 1.14d win: ${stripAddr(func.address)} | ${xplat.platform}: ${stripAddr(xplat.address)}`);
      }
    } else if (func.platform) {
      lines.push(`// 1.14d ${func.platform}: ${stripAddr(func.address)}`);
    } else {
      lines.push(`// 1.14d: ${stripAddr(func.address)}`);
    }
  }

  // Determine body — check overrides first
  let body: string;
  let bodyIdentifiers: Set<string> | undefined;
  let overrideApplied = false;
  const override = context?.overrides?.get(func.address);

  const isMethod = classInfo && classInfo.methods.some(m => m.address === func.address);

  // Ghidra spells the hidden __thiscall argument `this`; a free function has no
  // `this`, so the body must name the parameter the signature actually declares.
  // Applied on the `this` EXPRESSION by the `this-param-rewrite` pass — a `this`
  // in a comment or a string stays as written.
  const thisName = func.parameters?.some(p => p.name === 'this')
    ? 'pThis'
    : (!isMethod && func.parameters.length > 0
        ? cleanParamName(func.parameters[0].name)
        : undefined);

  // Identifier renames the SIGNATURE performs and the body must mirror, applied
  // on the AST by the transform's rename map rather than by word-boundary text
  // substitution:
  //  - Ghidra's mixed-calling-convention duplicate `param_N_NN` names are
  //    renumbered sequentially (see renumberParams, which the signature uses).
  //  - A param whose name equals its own base type (`fpLevelDataFn1
  //    fpLevelDataFn1`) is renamed to `n<name>`, else a body reference resolves
  //    to the TYPE and `(int)fpLevelDataFn1` is a cast-of-a-type.
  const bodyRenames: Record<string, string> = {};
  {
    // `preprocessGhidraCode` rewrites Ghidra's `this` to `self` in the raw TEXT,
    // before the body is ever parsed — so `this-param-rewrite` finds no `this`
    // expression to rewrite and the body keeps saying `self` while the emitted
    // signature says `pThis`. Two renamers, one parameter, two answers. Carry
    // the preprocessor's spelling into the rename map so they agree.
    if (func.parameters?.some(p => p.name === 'this')) {
      bodyRenames['self'] = 'pThis';
    }
    let counter = 1;
    for (const p of func.parameters ?? []) {
      const origName = p.name === 'this' ? 'pThis' : p.name;
      if (/^param_\d+(_\d+)?$/.test(origName)) {
        const newName = `param_${counter}`;
        if (origName !== newName) bodyRenames[origName] = newName;
        counter++;
      }
    }
    // Ghidra can hold a NAMED parameter list whose storage was never committed to
    // the decompiler (`storage: <UNASSIGNED>`). The signature then reads
    // `BNCLIENT_SendLogonRequest(char *szUsername, char *szPassword)` while the
    // body it decompiled still says `param_1`/`param_2` — the emitted function
    // uses identifiers it never declares. Pair the two lists positionally and
    // rename the body to the names the signature actually declares.
    const decompiledNames = decompiledParameterNames(func.decompiled);
    const declaredNames = renumberParams(func.parameters ?? []).map(p => p.name);
    //
    // The two lists can also differ in LENGTH: with an unknown calling
    // convention the decompiler recovers only the parameters it could place
    // (`SCOMP_ADPCMEncode` decompiles as 5 `param_N` against a 6-name committed
    // prototype), or invents extras beyond it. Ghidra numbers `param_N` by
    // position in the prototype it printed, so the two lists still agree on
    // their common prefix — pair that prefix and leave the remainder alone.
    if (decompiledNames) {
      decompiledNames.slice(0, declaredNames.length).forEach((fromName, i) => {
        const toName = declaredNames[i];
        if (!/^param_\d+(_\d+)?$/.test(fromName)) return;
        if (!toName || /^param_\d+(_\d+)?$/.test(toName)) return;
        if (fromName in bodyRenames) return;
        bodyRenames[fromName] = toName;
      });
    }

    for (const p of renumberParams(func.parameters ?? [])) {
      const emitted = emittedParameterName(p.name, sigType(p.dataType));
      if (emitted !== p.name) bodyRenames[p.name] = emitted;
    }
    // Locals carry the same hazard as parameters and by the same rule: Ghidra
    // names a `sockaddr_in` local `sockaddr` and a `fpTimerFunction *` local
    // `fpTimerFunction`, and the declaration then hides the type the rest of the
    // scope still spells. The rename map is applied on the AST, and the visitor
    // gives a TypedefType no children, so a cast's type name is not touched —
    // only the declaration and its references move.
    for (const v of func.localVariables ?? []) {
      if (!v.name || v.name in bodyRenames) continue;
      const emitted = emittedParameterName(v.name, sigType(v.dataType ?? ''));
      if (emitted !== v.name) bodyRenames[v.name] = emitted;
    }
  }

  if (override?.action === 'replace') {
    // Full replacement — body will be loaded async, so we use a sync placeholder.
    // The actual async loading happens in generateImplementationAsync() below.
    // For sync callers, we mark it for later resolution.
    body = `    // [OVERRIDE:REPLACE] ${override.sourceFile ?? 'unknown'}`;
    overrideApplied = true;
  } else {
    // Start with decompiled code or placeholder
    if (func.decompiled) {
      const slotVarTypes: Record<string, string> = {};
      for (const p of func.parameters ?? []) {
        const n = cleanParamName(p.name);
        if (n && p.dataType) slotVarTypes[n] = rootQualifyShadowedArguments(p.dataType);
      }
      for (const v of func.localVariables ?? []) {
        if (!v.name || !v.dataType) continue;
        const n = emittedParameterName(v.name, sigType(v.dataType));
        if (!(n in slotVarTypes)) slotVarTypes[n] = rootQualifyShadowedArguments(v.dataType);
      }
      // A body that takes the address of one member of a shared qualified name is
      // transformed against tables that hold that member under the name. The cast
      // typedefs it records still have to reach the unit, so the set is shared.
      const pinnedTables = pinnedOverloadTables(context?.funcPtrArgCasts, func.operandRefs?.functions);
      if (pinnedTables && context) context._castTypedefs ??= new Set();
      const bodyContext = pinnedTables && context ? { ...context, funcPtrArgCasts: pinnedTables } : context;
      const transformed = transformDecompiledCode(
        func.decompiled, options, func.name, func.address, bodyContext, slotVarTypes,
        {
          thisName,
          // A non-static member's body names its receiver `this` (templates/members.ts).
          receiver: templateRegistry()?.isInstanceMember(func.address) ? thisName : undefined,
          returnsNonPointer: !!func.returnType && !func.returnType.includes('*'),
          returnsVoid: (func.returnType ?? '').replace(/\bconst\b/g, '').trim() === 'void',
          // The wrapper the body is parsed inside carries the definition's own
          // signature, spelled by the same code that emits it, so the two cannot
          // drift apart.
          signature: wrapperSignature(func),
          renames: bodyRenames,
          namespaceSegments: enclosingNamespace?.segments,
          // Ghidra's own path for this scope, taken from the resolution — NOT
          // the emitted one: `D2Client::Forms::D2WinList::Draw` is emitted as a
          // bare `Draw` inside `namespace D2Client::Forms`, because the unit
          // segment would shadow the same-named struct. The signature tables are
          // keyed by the Ghidra path, so that is what an unqualified name has to
          // be resolved against.
          ghidraNamespaceSegments: enclosingNamespace?.ghidraSegments,
          stackSlots: frameSlots(func),
          registerAliases: registerAliases(func),
          callSiteOverrides: func.callSiteOverrides,
          labelFlow: func.labelFlow,
          branchLayout: func.branchLayout,
          inlineHost: isInlineHost(func),
          callOrder: func.callOrder,
          // A text patch anchors on the statements as Ghidra printed them.
          accessOrder: override?.action === 'patch' ? undefined : func.accessOrder,
          haltLines: func.haltLines,
          jumpTables: func.jumpTables,
          zeroStores: func.zeroStores,
          constantStores: func.constantStores,
          // A text patch anchors on the masks as Ghidra printed them.
          maskSites: override?.action === 'patch' ? undefined : func.maskSites,
          zextSites: override?.action === 'patch' ? undefined : func.zextSites,
          signedDivides: override?.action === 'patch' ? undefined : func.signedDivides,
          truncatingRounds: override?.action === 'patch' ? undefined : func.truncatingRounds,
          // A text patch anchors on the stores as Ghidra printed them.
          registerStores: override?.action === 'patch' ? undefined : func.registerStores,
          // A text patch anchors on the shifts as Ghidra printed them.
          rotateSites: override?.action === 'patch' ? undefined : func.rotateSites,
          arithSites: override?.action === 'patch' ? undefined : func.arithSites,
          // A text patch anchors on the stores as Ghidra printed them.
          storeBases: override?.action === 'patch' ? undefined : func.storeBases,
          // A text patch anchors on the divisions as Ghidra printed them.
          callDivides: override?.action === 'patch' ? undefined : func.callDivides,
          // A text patch anchors on the names as Ghidra printed them.
          shadowedGlobals: override?.action === 'patch' ? undefined : func.shadowedGlobals,
          // A text patch anchors on the comparisons as Ghidra printed them.
          compareSites: override?.action === 'patch' ? undefined : func.compareSites,
          sehLowering: sehLoweringDecision(func),
          foldedAddresses: foldedAddressFacts(func),
          displacementTargets: displacementTargets(func),
          immediateConstants: immediateConstantFacts(func),
          referencedDataAddresses: referencedDataAddresses(func),
          pushSlotInits: pushSlotInits(func),
          // A text patch anchors on the comparisons as Ghidra printed them.
          compareForm: override?.action === 'patch' ? undefined : compareFormSpec(func) ?? undefined,
          repStringOps: override?.action === 'patch' ? undefined : repStringOps(func),
          // A text patch anchors on the body as Ghidra printed it; a form tag on the body as emitted.
          vc8Forms: override?.action === 'patch' ? undefined : vc8FormSpec(func),
        },
      );
      // The decompile hashes of each tagged function as this pass sees it, for
      // scripts/vc8form-rehash.ts (a measurement switch: the output is unchanged).
      const vc8Hashes = process.env.GHIDRA_VC8FORM_HASHES;
      if (vc8Hashes && override?.action !== 'patch') {
        const rec = vc8formHashRecord(func);
        if (rec) appendFileSync(vc8Hashes, JSON.stringify(rec) + '\n');
      }
      body = func.name ? rewriteQuestUnionMembers(transformed.code, func.name, context?.sourceFileName, [...(func.parameters ?? []), ...(func.localVariables ?? [])]) : transformed.code;
      bodyIdentifiers = transformed.identifiers;
      // A body can DECLARE a local of a funcdef type Ghidra applied to the
      // variable (`pfnEHHandlerRoutine pExcHandler = …`) without any signature
      // in this file naming it, so no header declares it. Restricted to the
      // `fp`/`fn`/`pfn` + CamelCase spelling of a function-pointer typedef, so a
      // local that merely shares a FUNCTION_DEFINITION name is not caught.
      if (context) {
        for (const name of transformed.typeNames ?? []) {
          if (!isFuncDefTypedefName(name)) continue;
          if (!context._castTypedefs) context._castTypedefs = new Set();
          context._castTypedefs.add(name);
        }
      }
      const castTypedefs = takeFuncPtrArgCastTypedefs();
      if (context && castTypedefs.length > 0) {
        if (!context._castTypedefs) context._castTypedefs = new Set();
        for (const name of castTypedefs) context._castTypedefs.add(name);
      }
      if (context && transformed.prefix?.length) context._fnPrefix = transformed.prefix;
      if (transformed.preamble) {
        // Store preamble on the context for accumulation by generateImplementation
        if (context) {
          if (!context._preambles) context._preambles = new Set();
          context._preambles.add(transformed.preamble);
        }
      }
    } else {
      body = '    // TODO: Decompilation not available';
    }

    // Apply patches if override is a "patch" type
    // A patch that no longer matches exactly once stops the regen (patches.ts).
    if (override?.action === 'patch' && override.patches) {
      try {
        body = applyPatches(body, override.patches).code;
      } catch (err) {
        throw new Error(`override ${override.address}${override.name ? ` ${override.name}` : ''}: ${(err as Error).message}`);
      }
      overrideApplied = true;
    }
  }

  if (overrideApplied) {
    lines.push(`// [override: ${override!.action}]`);
  }

  // Generate function signature
  if (isMethod) {
    // Method implementation with class prefix
    const methodInfo = classInfo!.methods.find(m => m.address === func.address);
    // For method conversions, skip the this-param by index instead of by name
    const conversion = context?.methodConversions?.get(func.address);
    const isStatic = methodInfo?.isStatic || false;
    // For registry entries use configured thisParam; for auto-detected instance methods default to 0
    const thisParamIndex = conversion ? (conversion.thisParam ?? 0) : (isStatic ? undefined : 0);
    const signature = generateMethodSignature(func, classInfo!.name, isStatic, thisParamIndex);
    lines.push(signature + ' {');
  } else {
    // Standalone function — prefix with `static` if internal to this unit
    const staticPrefix = isInternal ? (isInline ? 'static inline ' : 'static ') : isComdat ? COMDAT_SPECIFIERS : '';
    const signature = generateFunctionSignature(func);
    lines.push(overrideAttributePrefix(override) + staticPrefix + signature + ' {');
  }

  // Inject static-local globals owned by this function
  if (context?.analyzedGlobals) {
    // The block lands inside the file's namespace block, so its pointer
    // initializers resolve from in there — same shadowing rule as the bodies.
    setInitializerNamespace(context._enclosingResolvedNamespace);
    const block = generateStaticLocalsBlock(
      context.analyzedGlobals, func.name, options.includeAddressComments, bodyIdentifiers,
      guardQualifiedName(context._enclosingNamespace, func.name)
    );
    setInitializerNamespace(undefined);
    // Drop spurious `&` on Ghidra array globals (`&X_ARRAY_<hex>` is `T(*)[N]`, but
    // the array name alone decays to the `T*` the pointer-array element expects).
    if (block) lines.push(block.replace(/&\s*(\w+_ARRAY_[0-9a-fA-F]+)\b(?!\s*\[)/g, '$1'));
  }

  // (`this` → the declared parameter name, `nullptr` → `0` where an integer is
  //  meant, the spurious `&` on a `<name>_ARRAY_<hex>` global, and a repeated
  //  `case` value in one switch are all done on the AST by `this-param-rewrite`,
  //  `nullptr-cleanup`, `array-global-address-of`, `switch-case-dedup`,
  //  `duplicate-label-uniquify` and `underscore-storage-alias` — see
  //  transformDecompiledCode.)
  //
  // Nothing between here and the closing brace rewrites the body's text any
  // more. One text pass over a body is left in the pipeline and it runs
  // earlier: `rewriteQuestUnionMembers`, at the transform call above, which
  // still regexes the emitted code and is owed the same move.
  //
  // `hoistSwitchPreCaseDecls` stood here and is GONE, not moved: it hoisted a
  // declaration-with-initializer sitting between `switch (x) {` and the first
  // `case`, and over the whole corpus it fires on zero bodies. Nothing puts a
  // declaration there any more - `decl-scope-sink` is the pass that used to, and
  // it now refuses to sink into a switch body for this exact reason.

  // Add function body
  lines.push(body);
  lines.push('}');

  // Accumulate body identifiers onto the context for file-local global filtering
  if (bodyIdentifiers && context) {
    if (!context._fileIdentifiers) context._fileIdentifiers = new Set();
    for (const id of bodyIdentifiers) context._fileIdentifiers.add(id);
    // Cross-file tally: count how many distinct function bodies name each
    // identifier. `bodyIdentifiers` is one set per function, so a single bump
    // per id here equals one referencing function body.
    if (!context.bodyIdentifierFnCounts) context.bodyIdentifierFnCounts = new Map();
    const counts = context.bodyIdentifierFnCounts;
    for (const id of bodyIdentifiers) counts.set(id, (counts.get(id) ?? 0) + 1);
  }

  let result = lines.join('\n');

  return result;
}

/**
 * `__attribute__((a, b)) ` for a replaced body that declares attributes, else ''.
 * A replaced body is hand-written against the binary; some only mean what the binary
 * does under an attribute (a body reading its own return address must not be inlined).
 */
export function overrideAttributePrefix(override: OverrideEntry | undefined): string {
  if (override?.action !== 'replace' || !override.attributes?.length) return '';
  for (const a of override.attributes) {
    if (!/^[A-Za-z_]\w*$/.test(a)) throw new Error(`override ${override.address}: attribute "${a}" is not a plain GCC attribute name`);
  }
  return `__attribute__((${override.attributes.join(', ')})) `;
}

/**
 * Resolve all override placeholders in generated implementation code.
 *
 * This is the async counterpart that reads override source files from disk.
 * Call this after generateImplementation() to replace [OVERRIDE:REPLACE] markers.
 */
export async function resolveOverridePlaceholders(
  code: string,
  overrides: OverrideRegistry
): Promise<{ code: string; warnings: string[] }> {
  const fsModule = await import('node:fs/promises');

  const warnings: string[] = [];
  const regex = /    \/\/ \[OVERRIDE:REPLACE\] (.+)/g;
  let result = code;
  let match: RegExpExecArray | null;

  // Collect all matches first (to avoid mutation during iteration)
  const replacements: { full: string; sourceFile: string }[] = [];
  while ((match = regex.exec(code)) !== null) {
    replacements.push({ full: match[0], sourceFile: match[1] });
  }

  for (const { full, sourceFile } of replacements) {
    // Unreadable is fatal: the placeholder is a comment, so the function would be
    // emitted with an empty body that compiles and does nothing.
    const content = await fsModule.readFile(overrides.resolveSource(sourceFile), 'utf-8');
    const indented = content
      .trim()
      .split('\n')
      .map(line => (line.trim() ? '    ' + line : ''))
      .join('\n');
    result = result.replace(full, () => indented);
  }

  return { code: result, warnings };
}

/**
 * Generate function signature for standalone function
 */
/**
 * The parameter list of the definition (`declared`: without a non-static member's
 * receiver, as the declaration spells it), or of the wrapper the body is parsed
 * in, which declares every parameter the body names, the receiver included.
 */
function signatureParameterList(func: ExtractedFunction, which: 'declared' | 'body'): string {
  let params = renumberParams(which === 'declared' ? signatureParameters(func) : func.parameters)
    .map(p => {
      const type = sigType(p.dataType);
      // Avoid param name shadowing its own type
      return `${type} ${emittedParameterName(p.name, type)}`;
    })
    .join(', ');
  if (func.hasVarArgs) params = params ? `${params}, ...` : '...';
  return params;
}

/**
 * The return type and parameter list the emitted definition declares, for the
 * wrapper the body is parsed inside. Returns undefined when the return type is
 * not spellable, so the caller keeps the signature-less wrapper rather than
 * emitting one that will not parse.
 */
/** One shared options object, so the plugin's transformer cache (keyed on it) still hits. */
const VTABLE_CALLS_FREE_FUNCTION = Object.freeze({ thisIsClassInstance: false });

export function wrapperSignature(func: ExtractedFunction): { returnType: string; params: string } | undefined {
  const returnType = returnSigType(func.returnType).trim();
  if (!returnType) return undefined;
  return { returnType, params: signatureParameterList(func, 'body') };
}

/**
 * The namespace a unit's implementation opens: `useNamespace` is false when it
 * opens none. The source map (sourcemap.ts) asks too, to list exactly the thunk
 * forwarders the implementation defines.
 */
export function unitNamespace(
  functions: ExtractedFunction[],
  classInfo: DetectedClass | undefined,
  options: ReconstructOptions,
): { resolvedNamespace: ResolvedNamespace | undefined; namespace: string; useNamespace: boolean } {
  // Get namespace from class or first function
  // CRITICAL: Methods must follow their parent struct's scope, not the function's namespace.
  // If the struct is at global scope (classInfo.namespace is undefined), methods should
  // also be at global scope, even if the functions have a namespace in Ghidra.
  const rawNamespace = classInfo?.namespace || functions[0]?.namespace;

  // Check if all functions are methods (have parentClass)
  const allMethods = functions.length > 0 && functions.every(f => f.parentClass);

  // CRITICAL FIX: For method-only units, don't use namespace wrapping.
  // Methods are always scoped as StructName::Method() at global scope.
  // The classInfo.namespace is often wrong (set from function namespace, not struct location).
  // Wrapper functions will preserve the original namespace for compatibility.
  // The namespace is the one resolved for THIS symbol's address - the same
  // entity the header declaration, globals.h and every call site render from.
  const namespaceOwner = allMethods
    ? undefined
    : (classInfo?.namespace ? { address: undefined, namespace: rawNamespace } : functions[0]);
  const resolvedNamespace = namespaceOwner
    ? namespaceResolution().of(namespaceOwner)
    : undefined;
  const namespace = renderNamespace(resolvedNamespace);

  // Only emit namespace block if it's a valid C++ namespace (not a template instantiation,
  // not a class the template header defines: its members are qualified by it)
  const useNamespace = Boolean(namespace) && !resolvedNamespace?.classScope
    && options.organization === 'namespace' && isValidNamespace(namespace);
  return { resolvedNamespace, namespace, useNamespace };
}

/**
 * The forwarder a unit's implementation defines for one of its thunks, or
 * undefined when it defines none. A method is declared and defined as
 * `Class::name` at root scope, which is a different signature path; no thunk is
 * one today.
 */
export function unitThunkForwarder(
  func: ExtractedFunction,
  classInfo: DetectedClass | undefined,
  context: ImplGenContext | undefined,
  enclosingNamespace: ResolvedNamespace | undefined,
): string | undefined {
  const isMethodThunk =
    Boolean(func.parentClass) || Boolean(classInfo?.methods.some(m => m.address === func.address));
  return isMethodThunk ? undefined : generateThunkForwarder(func, context, enclosingNamespace);
}

/**
 * A thunk's honest C++ definition: a one-line forwarder to the function it
 * jumps to.
 *
 * The callee is written from the ROOT. That is not style. Ten of these forward
 * to a function carrying the same leaf name in a different namespace, and the
 * four import thunks forward to a Win32 function of exactly their own name — an
 * unqualified call inside `namespace Fog { namespace System {` binds to the
 * enclosing function, and infinite recursion that compiles and links clean is
 * strictly worse than no definition at all.
 *
 * Returns undefined — leaving the thunk declared and undefined — whenever the
 * forwarder cannot be written honestly: no resolved target, a target this tree
 * does not emit, a signature the call cannot satisfy, or a callee that would
 * name this very function.
 */
export function generateThunkForwarder(
  func: ExtractedFunction,
  context: ImplGenContext | undefined,
  enclosingNamespace: ResolvedNamespace | undefined,
): string | undefined {
  const forward = context?.thunkForwards?.get(func.address);
  if (!forward) return undefined;

  // `...` cannot be passed on without va_list plumbing the binary does not have.
  if (func.hasVarArgs) return undefined;

  const returnType = returnSigType(func.returnType).trim();
  if (!returnType) return undefined;

  // The thunk and its target are one function in the binary, so a disagreement
  // here is a database defect. Forwarding across it would either drop a return
  // value or invent one.
  const returnsVoid = returnType === 'void';
  const targetReturnsVoid = forward.returnType.trim() === 'void';
  if (returnsVoid !== targetReturnsVoid) return undefined;
  if (func.parameters.length !== forward.parameterCount) return undefined;

  const ownName = emittedFunctionName(func);
  const ownQualified = ['', ...(enclosingNamespace?.segments ?? []), ownName].join('::');
  if (forward.qualified === ownQualified) {
    console.warn(
      `[thunk] ${ownQualified} @ ${func.address} would forward to itself — left undefined`
    );
    return undefined;
  }

  const names = renumberParams(func.parameters).map(p => emittedParameterName(p.name, sigType(p.dataType)));
  // A thunk that is a non-static member itself was handed its receiver as `this`.
  if (templateRegistry()?.isInstanceMember(func.address)) names[0] = 'this';
  let call = `${forward.qualified}(${names.join(', ')})`;
  if (forward.member) {
    // A non-static member is called on the receiver the thunk was handed.
    if (names.length === 0) return undefined;
    const { cls, name } = forward.member;
    const calls = memberCallModel();
    const own = pointeeClass(func.parameters[0].dataType);
    const qualify = !calls || calls.needsQualifier(own && calls.classOf(own), calls.classOf(cls) ?? cls, name);
    call = `${names[0]}->${qualify ? `${cls}::` : ''}${name}(${names.slice(1).join(', ')})`;
  }

  const stripAddr = (a: string) => (a.includes(':') ? a.slice(a.lastIndexOf(':') + 1) : a);
  const orphan = orphanMarker(func);
  return [
    ...(orphan ? [orphan] : []),
    `// 1.14d: ${stripAddr(func.address)} — JMP thunk`,
    `${generateFunctionSignature(func)} {`,
    `    ${returnsVoid ? '' : 'return '}${call};`,
    `}`,
  ].join('\n');
}

/**
 * The extern entry hand-written code calls a function through
 * (file-static-functions.ts): `<name>_Extern`, the function's own return type,
 * convention and parameters, forwarding every argument. The callee is written from
 * the root, as a thunk's is, so the call cannot bind to a same-named function of an
 * enclosing namespace. Undefined for a variadic function, which cannot be forwarded.
 */
export function externEntryDefinition(
  func: ExtractedFunction,
  enclosingNamespace: ResolvedNamespace | undefined,
): string | undefined {
  if (func.hasVarArgs) return undefined;
  const returnType = returnSigType(func.returnType).trim();
  if (!returnType) return undefined;
  const ownName = emittedFunctionName(func);
  const callee = ['', ...(enclosingNamespace?.segments ?? []), ownName].join('::');
  const args = declaredParameters(func).map(p => p.name).join(', ');
  return [
    `// Extern entry for hand-written callers: ${ownName} itself keeps its unit's linkage.`,
    `${externEntryDeclaration(func)} {`,
    `    ${returnType === 'void' ? '' : 'return '}${callee}(${args});`,
    `}`,
  ].join('\n');
}

/**
 * The reference that keeps a file-local function nothing calls (file-static-functions.ts,
 * `keepAlive`): a call in the unevaluated arm of a constant conditional. It compiles to
 * no code and no data, yet VC8 emits the static's body, in the register convention it
 * picks for a function that is only called in its file - the original's copy of a
 * function every caller inlined (TOKTBLS_GetTokenIndex 0065c300: EAX and `ret 4`). A
 * function whose address is taken would get a stack convention instead, and an extern
 * caller could inline the only call and drop the body.
 */
export function keepAliveDefinition(func: ExtractedFunction): string | undefined {
  if (!keepAliveSpellable(func)) return undefined;
  const args = declaredParameters(func).map(p => `*(${p.type} *)0`);
  const hexAddr = func.address.includes(':') ? func.address.slice(func.address.lastIndexOf(':') + 1) : func.address;
  return `static void * keep_${hexAddr} = (0 ? (${emittedFunctionName(func)}(${args.join(', ')}), (void *)0) : (void *)0);`;
}

/**
 * A compiler-generated C++ EH handler stub's definition: it returns
 * ExceptionContinueSearch, the answer of a frame that handles nothing.
 *
 * The decompiled frames that install one chain through the `ExceptionList`
 * global, not fs:[0], so the OS never calls it; only its address is taken.
 */
export function generateEhHandlerDefinition(func: ExtractedFunction): string {
  const hexAddr = func.address.includes(':') ? func.address.slice(func.address.lastIndexOf(':') + 1) : func.address;
  return [
    `// 1.14d: ${hexAddr} — compiler-generated C++ EH handler; its frame is never registered with the OS`,
    `${generateFunctionSignature(func)} {`,
    `    return ExceptionContinueSearch;`,
    `}`,
  ].join('\n');
}

function generateFunctionSignature(func: ExtractedFunction): string {
  const params = signatureParameterList(func, 'declared');
  // The declaration side spells the name with the SAME function, so a definition
  // and its declaration cannot legalize a Ghidra name differently.
  const cleanName = emittedFunctionName(func);
  const member = memberDefinitionScope(func);
  return `${member?.prefix ?? ''}${declarationHead(returnSigType(func.returnType), func)}${member?.qualifier ?? ''}${cleanName}(${params})`;
}

/**
 * Generate method signature with class prefix
 *
 * @param thisParamIndex - If set, skip param at this index (for method conversions
 *   where the this-param has a real name like "pDrlg" instead of "this")
 */
function generateMethodSignature(
  func: ExtractedFunction,
  className: string,
  isStatic: boolean,
  thisParamIndex?: number
): string {
  // Filter out 'this' parameter for methods
  const filtered = func.parameters
    .filter((p, i) => p.name === 'this' || i === thisParamIndex ? false : true);
  let params = renumberParams(filtered)
    .map(p => `${sigType(p.dataType)} ${p.name}`)
    .join(', ');
  if (func.hasVarArgs) params = params ? `${params}, ...` : '...';

  // Check if this is a constructor or destructor
  if (func.name === className || func.name.includes('constructor')) {
    return `${className}::${className}(${params})`;
  } else if (func.name === `~${className}` || func.name.includes('destructor')) {
    return `${className}::~${className}()`;
  }

  return `${sigType(func.returnType)} ${className}::${func.name}(${params})`;
}

/**
 * Result from transforming decompiled code
 */
interface TransformDecompiledResult {
  code: string;
  preamble?: string;
  /** Definitions the applied vc8 forms call, to precede the function (`acc` twins). */
  prefix?: string[];
  identifiers?: Set<string>;
  /** Names the body used as TYPES (see TransformResult.typeNames). */
  typeNames?: Set<string>;
}

/**
 * The function's stack frame as Ghidra models it: parameters (whose offsets come
 * out of their `Stack[0xN]:size` storage) and locals with a committed stack
 * offset. Both are frame slots; a `&stack0xNNNN` address is resolved against them.
 */
type FrameSlot = { name: string; offset: number; size: number; isParameter?: boolean; isArray?: boolean };

/** Ghidra spells an array slot `undefined1[260]`, `char[250]`, `int16_t[3]`. */
function isArrayTypeName(dataType: string | undefined): boolean {
  return !!dataType && /\[\s*\d+\s*\]\s*$/.test(dataType);
}

/**
 * The locals whose stack slot the prologue reserved with `PUSH reg` while that register
 * held a parameter: the decompiler prints `local = param;` for the push (prologue-slots.ts).
 */
function pushSlotInits(func: ExtractedFunction): Array<{ local: string; value: string }> {
  const out: Array<{ local: string; value: string }> = [];
  if (!func.pushSlots?.length) return out;
  const byReg = new Map<string, string>();
  for (const p of func.parameters ?? []) {
    const m = /^([A-Z]{3}):4$/.exec((p.storage ?? '').trim());
    if (m && p.name) byReg.set(m[1], p.name);
  }
  for (const v of func.localVariables ?? []) {
    // A raw byte/word stack record can resolve to a wider decompiler local.
    // PUSH wrote the whole four-byte slot; the out-call proof below still uses
    // the emitted local's type to require a complete overwrite before any read.
    const m = /^Stack\[(-?0x[0-9a-f]+)\]:([1-4])$/i.exec((v.storage ?? '').trim());
    if (!m || !v.name) continue;
    const off = parseInt(m[1], 16);
    const slot = func.pushSlots.find(s => s.offset === off);
    const value = slot && byReg.get(slot.reg);
    if (value) out.push({ local: v.name, value });
  }
  return out;
}

function frameSlots(func: ExtractedFunction): FrameSlot[] {
  const slots: FrameSlot[] = [];
  for (const p of func.parameters ?? []) {
    const m = /^Stack\[(-?0x[0-9a-fA-F]+)\]:(\d+)/.exec(p.storage ?? '');
    if (!m) continue;
    const name = cleanParamName(p.name);
    if (!name) continue;
    slots.push({ name, offset: Number.parseInt(m[1], 16), size: Number.parseInt(m[2], 10), isParameter: true, isArray: isArrayTypeName(p.dataType) });
  }
  for (const v of func.localVariables ?? []) {
    if (!v.name || typeof v.stackOffset !== 'number' || typeof v.size !== 'number') continue;
    // The same name the body was renamed to — a slot address has to resolve to
    // an identifier the body actually declares.
    const name = emittedParameterName(v.name, sigType(v.dataType ?? ''));
    slots.push({ name, offset: v.stackOffset, size: v.size, isArray: isArrayTypeName(v.dataType) });
  }
  return slots;
}

/**
 * Locals that share a REGISTER with one of the function's own parameters.
 *
 * Ghidra's calling-convention model kills EAX/ECX/EDX across every call. When a
 * callee does not really touch them - `SKILLDESC_ElemTypeToColorIndex` @0x004e6fb0
 * is five instructions long and writes EAX only - the decompiler still assumes the
 * caller's ECX died, so it invents a FRESH local in the same storage and the emitted
 * C++ declares it, never assigns it, and passes it on:
 *
 *     D2UnitStrc *pUnitUnused;                       // storage ECX, never assigned
 *     SKILLDESC_DrawElemDamageWithRange(pUnitUnused, ...);   // callee dereferences it
 *
 * The machine kept the parameter in that register the whole time, so the local IS the
 * parameter. Folding them is value-preserving: the body never writes the local, so
 * every read sees whatever the register held, and the original program only works if
 * that is the parameter.
 *
 * Deliberately conservative - exactly one parameter may claim the register, and the
 * plugin still refuses to fold a local the body assigns or takes the address of.
 */
function registerAliases(func: ExtractedFunction): Record<string, { param: string; type: string }> {
  const reg = (storage: string | undefined): string | null => {
    const m = /^([A-Z][A-Z0-9]*):\d+$/.exec((storage ?? '').trim());
    return m ? m[1] : null;
  };
  const byRegister = new Map<string, string | null>();
  const paramTypes = new Map<string, string>();
  for (const p of func.parameters ?? []) {
    const r = reg(p.storage);
    if (!r) continue;
    const name = cleanParamName(p.name);
    if (!name) continue;
    paramTypes.set(name, p.dataType ?? '');
    // Two parameters in one register cannot happen, but a malformed prototype can
    // claim it does; refuse the register rather than pick one.
    byRegister.set(r, byRegister.has(r) ? null : name);
  }
  if (byRegister.size === 0) return {};

  const aliases: Record<string, { param: string; type: string }> = {};
  for (const v of func.localVariables ?? []) {
    if (!v.name) continue;
    const r = reg(v.storage) ?? (v.register ? v.register.toUpperCase() : null);
    if (!r) continue;
    const param = byRegister.get(r);
    if (!param) continue;
    const local = emittedParameterName(v.name, sigType(v.dataType ?? ''));
    if (!local || local === param) continue;
    // Hand the parameter's EMITTED type down and let the plugin compare it against
    // the declaration the AST actually holds. Comparing Ghidra's raw types here is
    // the wrong comparison in both directions: it is too loose (a struct seeded from
    // a pointer, `D2GfxLightStrc sLight = pGameView;`, failed Draw.cpp and took six
    // drawing symbols undefined at link) and too strict (Ghidra types the very locals
    // this pass exists for as `undefined4` while emitting them as the resolved
    // pointer, so an exact match on raw types rejected every real case and emitted
    // nothing at all).
    aliases[local] = { param, type: sigType(paramTypes.get(param) ?? '') };
  }
  return aliases;
}

/**
 * The `struct-field` options for this run: the aggregate-type names, listed once.
 * Cached on the set itself so a per-function call does not rebuild a 3000-entry
 * array 15,000 times.
 */
const structFieldOptionsCache = new WeakMap<Set<string>, { aggregateTypeNames: string[] }>();

function structFieldPluginOptions(): { aggregateTypeNames: string[] } | undefined {
  const names = getAggregateTypeNames();
  if (!names || names.size === 0) return undefined;
  let entry = structFieldOptionsCache.get(names);
  if (!entry) {
    entry = { aggregateTypeNames: [...names] };
    structFieldOptionsCache.set(names, entry);
  }
  return entry;
}

/**
 * How a decompiler artifact the generator cannot lower faithfully is handled:
 * `report` (the default) leaves it in place and logs it, `strict` makes it a hard
 * error in the emitted function. `RECON_ARTIFACT_LOWERING=strict` selects strict.
 */
function artifactLoweringMode(): ArtifactMode {
  return process.env.RECON_ARTIFACT_LOWERING === 'strict' ? 'strict' : 'report';
}

/** A pseudo-op left in place by `pseudo-op-lower`, logged with the function it is in. */
function reportArtifact(funcName: string | undefined, funcAddress: string | undefined, r: ArtifactRecord): void {
  console.warn(`[artifact] ${funcAddress ?? '???'} ${funcName ?? '<unknown>'}: ${r.op}: ${r.reason}`);
}

/**
 * The body emitted for a decompilation that never reached the AST - no parsable
 * `{ … }`, or a transform that threw. None of the passes ran on it, so it is still
 * Ghidra's notation, `&stack0xNNNN` frame addresses included. It is emitted exactly
 * as Ghidra wrote it: an unbound frame address then fails to compile instead of
 * silently reading address 0, which is what rewriting it to `0` here used to do. In
 * strict mode the function body is a hard error that names the function.
 */
function unparsedBody(code: string, funcName: string | undefined, funcAddress: string | undefined, why: string): string {
  if (artifactLoweringMode() !== 'strict') return code;
  const text = `body of ${funcName ?? '<unknown>'} @ ${funcAddress ?? '???'} was not transformed: ${why}`
    .replace(/[\\"\n\r]/g, ' ').slice(0, 300);
  return `#error "${text}"`;
}

/**
 * Replace inline Diablo 2 PRNG LCG expressions with D2_SEED_NEXT(seed) macro calls.
 * (Text-level fallback for expressions the AST transformer can't handle)
 */
export function replacePrngWithMacro(code: string): string {
  // Pattern: (D2SeedStrc)(/* PRNG: ... */ ... * 0x6ac690c5 + ...)
  // We need to match balanced parens for the outer cast expression.
  // Strategy: find "(D2SeedStrc)(" anchors, then scan for the matching close paren.
  const anchor = '(D2SeedStrc)(';
  let result = '';
  let pos = 0;

  while (pos < code.length) {
    const idx = code.indexOf(anchor, pos);
    if (idx === -1) {
      result += code.slice(pos);
      break;
    }

    result += code.slice(pos, idx);

    // Find matching close paren for the cast expression
    const exprStart = idx + anchor.length;
    let depth = 1;
    let i = exprStart;
    while (i < code.length && depth > 0) {
      if (code[i] === '(') depth++;
      else if (code[i] === ')') depth--;
      i++;
    }

    if (depth !== 0) {
      // Unbalanced — emit as-is
      result += anchor;
      pos = exprStart;
      continue;
    }

    const innerExpr = code.slice(exprStart, i - 1);

    // Check if this contains the LCG multiplier
    if (!innerExpr.includes('0x6ac690c5')) {
      result += code.slice(idx, i);
      pos = i;
      continue;
    }

    // Try to extract seed source from nSeedLow/nSeedHigh member accesses.
    // The expression contains chains of casts like (uint64_t)(uint32_t)X->sSeed.nSeedLow
    // We want to extract "X->sSeed" (i.e. everything between the last cast and .nSeedLow).
    //
    // Strategy: find ".nSeedLow" or "->nSeedLow", walk backwards to get the object,
    // then strip casts.
    const nSeedLowIdx = innerExpr.indexOf('.nSeedLow');
    const arrowSeedLowIdx = innerExpr.indexOf('->nSeedLow');

    if (nSeedLowIdx !== -1 || arrowSeedLowIdx !== -1) {
      // Pick the first occurrence
      const seedLowPos = arrowSeedLowIdx !== -1 && (nSeedLowIdx === -1 || arrowSeedLowIdx < nSeedLowIdx)
        ? arrowSeedLowIdx
        : nSeedLowIdx;

      // Extract everything before .nSeedLow
      let beforeSeedLow = innerExpr.slice(0, seedLowPos).trim();

      // Strip PRNG comment
      beforeSeedLow = beforeSeedLow.replace(/\/\*[^*]*\*\//g, '').trim();

      // Strip all leading C-style casts: (uint64_t), (uint32_t), (uint), (int), etc.
      // These appear as (type) prefixes
      while (/^\(\s*(?:u?int(?:8|16|32|64)_t|uint|int|unsigned\s+int|ulonglong|uint64_t|uint32_t)\s*\)/.test(beforeSeedLow)) {
        beforeSeedLow = beforeSeedLow.replace(/^\(\s*(?:u?int(?:8|16|32|64)_t|uint|int|unsigned\s+int|ulonglong|uint64_t|uint32_t)\s*\)\s*/, '');
      }

      // Also strip (uint64_t) or (uint32_t) that may appear after other content (rare)
      beforeSeedLow = beforeSeedLow.trim();

      // Strip trailing -> or . (accessor to nSeedLow)
      let seedExpr = beforeSeedLow.replace(/(?:->|\.)$/, '').trim();

      // Handle "this" special case: this->nSeedLow means the seed is *this
      if (seedExpr === 'this') {
        result += 'D2_SEED_NEXT(*this)';
      } else {
        result += `D2_SEED_NEXT(${seedExpr})`;
      }
      pos = i;
      continue;
    }

    // Pattern 2: value form — ((uint64_t)DVar1 & -1) * 0x6ac690c5 + ((uint64_t)DVar1 >> 0x20)
    const valueFormMatch = innerExpr.match(
      /\((?:uint64_t|ulonglong)\)\s*(\w+)\s*&\s*(?:-1|0xffffffff)\)\s*\*\s*0x6ac690c5/
    );
    if (valueFormMatch) {
      result += `D2_SEED_NEXT_VAL(${valueFormMatch[1]})`;
      pos = i;
      continue;
    }

    // Pattern 3: mixed form — nSeedLow was extracted to a local but nSeedHigh still
    // references the seed object: ... nRandom * 0x6ac690c5 + ... X->sSeed.nSeedHigh
    const nSeedHighMatch = innerExpr.match(
      /(\b[\w.>-]+?)(?:->|\.)\s*nSeedHigh\b/
    );
    if (nSeedHighMatch) {
      let highObj = nSeedHighMatch[1].trim();
      // Strip casts from the high-side too
      while (/^\(\s*(?:u?int(?:8|16|32|64)_t|uint|int|unsigned\s+int|ulonglong)\s*\)/.test(highObj)) {
        highObj = highObj.replace(/^\(\s*(?:u?int(?:8|16|32|64)_t|uint|int|unsigned\s+int|ulonglong)\s*\)\s*/, '');
      }
      highObj = highObj.replace(/(?:->|\.)$/, '').trim();
      if (highObj === 'this') {
        result += 'D2_SEED_NEXT(*this)';
      } else {
        result += `D2_SEED_NEXT(${highObj})`;
      }
      pos = i;
      continue;
    }

    // No recognized pattern — emit as-is
    result += code.slice(idx, i);
    pos = i;
  }

  return result;
}

/**
 * Transform decompiled code using cpp-parser
 */
/**
 * Symbol tables for the `root-scope-qualify` pass: which data-symbol names the
 * generator emits at global scope, and which fully qualified names really do
 * live in a namespace. Cached per analyzed-globals array — the tables are
 * project-wide, but every function body needs them.
 */
interface RootScopeSymbolTables {
  rootScopeSymbols: string[];
  scopedSymbols: string[];
  /**
   * Root-scope data symbols, and root-scope functions, a namespaced function of the
   * same name hides. They are NOT in `rootScopeSymbols` — a qualified reference to one
   * of these names means the namespaced function — but a BARE reference means the
   * root-scope one and has to say `::name`.
   */
  functionShadowedGlobals: string[];
  /**
   * Header-declared (root-scope) functions a namespaced project function of the same name
   * hides, with the namespaces that declare one: a bare call inside such a namespace (or
   * one nested in it) binds to the namespaced function and has to say `::name`.
   */
  importShadows: Map<string, string[]>;
}
const rootScopeSymbolCache = new WeakMap<AnalyzedDataSymbol[], RootScopeSymbolTables>();

function collectRootScopeSymbols(context?: ImplGenContext): RootScopeSymbolTables | undefined {
  const globals = context?.analyzedGlobals;
  if (!globals || globals.length === 0) return undefined;

  const cached = rootScopeSymbolCache.get(globals);
  if (cached) return cached;

  const rootScopeSymbols = new Set<string>();
  const scopedSymbols = new Set<string>();
  for (const g of globals) {
    // A file-local is a root-scope `static` (only root symbols are demoted), so a
    // namespaced function of its name hides it exactly as it hides an extern.
    if (g.scope !== 'global' && g.scope !== 'file-local') continue;
    const name = g.suggestedName || g.name;
    if (!name || !/^[A-Za-z_]\w*$/.test(name)) continue;
    const ns = g.namespace ? collapseConsecutiveDuplicates(g.namespace) : undefined;
    // A static data member of a class the template header defines is that class's.
    const classScope = classScopeOf(g);
    if (classScope) scopedSymbols.add(`${classScope}::${name}`);
    else if (ns && !/[<>,*]/.test(ns)) scopedSymbols.add(`${ns}::${name}`);
    else rootScopeSymbols.add(name);
  }

  // A name that also denotes a function must keep its qualifier — the call is
  // resolved by the function declaration, not by the same-named global. The
  // reverse case is the bare spelling, which still means the global.
  const functionShadowedGlobals = new Set<string>();
  if (context?.functionNameToHeader) {
    for (const fn of context.functionNameToHeader.keys()) {
      const bare = fn.includes('::') ? fn.slice(fn.lastIndexOf('::') + 2) : fn;
      if (rootScopeSymbols.delete(bare)) functionShadowedGlobals.add(bare);
    }
  }
  // A root-scope FUNCTION is shadowed the same way, but only inside the namespaces that
  // declare its namesake (shadowedInNamespace). The header map is keyed by the bare name;
  // the namespaces are in the candidates' qualified spellings (index.ts). Only
  // header-declared functions qualify: they are at root scope in every build, where a
  // project function without a Ghidra namespace may still be filed under its directory's.
  const importShadows = new Map<string, string[]>();
  if (context?.functionNameToHeader) {
    const rootFunctions = platformDeclaredFunctionNames();
    for (const [bare, candidates] of context.functionNameCandidates ?? []) {
      if (!rootFunctions.has(bare) || functionShadowedGlobals.has(bare)) continue;
      const spaces = candidates
        .filter(c => c.qualified.endsWith(`::${bare}`))
        .map(c => c.qualified.slice(0, -(bare.length + 2)));
      if (spaces.length > 0) importShadows.set(bare, [...new Set(spaces)]);
    }
  }

  const tables: RootScopeSymbolTables = {
    rootScopeSymbols: [...rootScopeSymbols],
    scopedSymbols: [...scopedSymbols],
    functionShadowedGlobals: [...functionShadowedGlobals],
    importShadows,
  };
  rootScopeSymbolCache.set(globals, tables);
  return tables;
}

/**
 * The names a bare reference must spell `::name` inside `enclosing`: every shadowed root
 * data symbol, and each header-declared function that a function in `enclosing` or in a
 * namespace around it also names. Ghidra prints a direct import call bare and a call to the
 * namespaced function qualified (Fog::SMem::GetTickCount, the JMP thunk at 004112b0, beside
 * Win32 GetTickCount): inside `namespace Fog::SMem` the bare spelling bound to the thunk, so
 * SMemResetHeapStats (00411280) called through it instead of the IAT. Memoised per namespace
 * so the plugin's transformer cache, keyed on the options object, still hits.
 */
const shadowedInNamespaceCache = new WeakMap<RootScopeSymbolTables, Map<string, { functionShadowedGlobals: string[] }>>();
function shadowedInNamespace(tables: RootScopeSymbolTables, enclosing: string | undefined): { functionShadowedGlobals: string[] } {
  let perNamespace = shadowedInNamespaceCache.get(tables);
  if (!perNamespace) shadowedInNamespaceCache.set(tables, perNamespace = new Map());
  const key = enclosing ?? '';
  let entry = perNamespace.get(key);
  if (!entry) {
    const names = [...tables.functionShadowedGlobals];
    if (enclosing) {
      for (const [bare, spaces] of tables.importShadows) {
        if (spaces.some(ns => enclosing === ns || enclosing.startsWith(`${ns}::`))) names.push(bare);
      }
    }
    entry = { functionShadowedGlobals: names };
    perNamespace.set(key, entry);
  }
  return entry;
}

/**
 * Options for `namespace-shadow-qualify`, memoised per namespace-table identity —
 * the table is project-wide and every function body in the run needs it.
 */
interface ShadowQualifyOptions {
  enclosingNamespace: string;
  knownNamespaces: string[];
  scopedSymbols: string[];
}
const shadowQualifyCache = new WeakMap<Set<string>, Map<string, ShadowQualifyOptions>>();

function shadowQualifyOptions(
  context?: ImplGenContext,
  scopedSymbols: string[] = [],
): ShadowQualifyOptions | undefined {
  const enclosing = context?._enclosingNamespace;
  const known = context?.knownNamespaces;
  if (!enclosing || !known || known.size === 0) return undefined;

  let perNamespace = shadowQualifyCache.get(known);
  if (!perNamespace) {
    perNamespace = new Map();
    shadowQualifyCache.set(known, perNamespace);
  }
  let entry = perNamespace.get(enclosing);
  if (!entry) {
    entry = { enclosingNamespace: enclosing, knownNamespaces: [...known], scopedSymbols };
    perNamespace.set(enclosing, entry);
  } else if (entry.scopedSymbols.length === 0 && scopedSymbols.length > 0) {
    // The symbol table comes from the analyzed globals, which a caller may not
    // have had on the first body through this namespace. The plugin memoises its
    // transformer on the options OBJECT, so the table has to arrive as a new one
    // rather than as a mutation of the one already handed out.
    entry = { enclosingNamespace: enclosing, knownNamespaces: entry.knownNamespaces, scopedSymbols };
    perNamespace.set(enclosing, entry);
  }
  return entry;
}

/**
 * The shadowed-type table is project-wide and identical for every body, so the
 * array form the plugin wants is built once per (Set) rather than per function.
 */
const shadowedTypeCache = new WeakMap<Set<string>, {
  shadowedTypeNames: string[];
  elaboratedKeywords?: Record<string, 'struct' | 'union' | 'enum'>;
}>();

function shadowedTypeQualifyOptions(
  context?: ImplGenContext,
): { shadowedTypeNames: string[]; elaboratedKeywords?: Record<string, 'struct' | 'union' | 'enum'> } | undefined {
  const names = context?.shadowedTypeNames;
  if (!names || names.size === 0) return undefined;
  let entry = shadowedTypeCache.get(names);
  if (!entry) {
    const hidden = context?.functionHiddenTypes;
    entry = {
      shadowedTypeNames: [...names],
      ...(hidden && hidden.size > 0 ? { elaboratedKeywords: Object.fromEntries(hidden) } : {}),
    };
    shadowedTypeCache.set(names, entry);
  }
  return entry;
}

/**
 * Global names for `underscore-storage-alias`, memoized per context.
 *
 * Built from the analyzed globals' own `name`, which is the spelling Ghidra
 * refers to the reused slot by (`_<name>`). Rebuilding the set per function
 * would cost a pass over every global in the unit, 15k times over.
 */
const underscoreAliasCache = new WeakMap<object, { globalNames: string[]; crtFunctionNames: string[] }>();
function underscoreAliasOptions(context?: ImplGenContext): { globalNames: string[]; crtFunctionNames: string[] } {
  const crt = crtFunctionNames();
  if (!context) return { globalNames: [], crtFunctionNames: crt };
  const hit = underscoreAliasCache.get(context);
  if (hit) return hit;
  const built = {
    globalNames: (context.analyzedGlobals ?? []).map(g => g.name),
    crtFunctionNames: crt,
  };
  underscoreAliasCache.set(context, built);
  return built;
}

/** Program function names plus the platform's declared ones, built once per table. */
const declaredCalleeCache = new WeakMap<object, string[]>();
const EMPTY_NAMES: string[] = [];
function declaredCalleeNames(functionNames: string[] | undefined): string[] {
  const key = functionNames ?? EMPTY_NAMES;
  let names = declaredCalleeCache.get(key);
  if (!names) {
    names = [...key, ...platformDeclaredFunctionNames()];
    declaredCalleeCache.set(key, names);
  }
  return names;
}

/** One options object per alias table, so the plugin's transformer cache still hits. */
const globalAliasOptionsCache = new WeakMap<Record<string, string>, { globalAliases: Record<string, string> }>();
function globalAliasResolveOptions(aliases: Record<string, string>): { globalAliases: Record<string, string> } {
  let o = globalAliasOptionsCache.get(aliases);
  if (!o) globalAliasOptionsCache.set(aliases, (o = { globalAliases: aliases }));
  return o;
}

/**
 * A decompile's body, between its braces, and the signature match it was found by
 * (null when only the brace fallback found it).
 *
 * Matched from the signature's closing paren, so a `{field:size}` in a plate
 * comment is never taken for the body; without a signature, the last `{` before
 * the last `}`.
 */
export function splitDecompiledBody(decompiled: string): { body: string; funcBodyMatch: RegExpMatchArray | null } | undefined {
  // This handles both "func(...) {" and "func(...)\n{"
  const funcBodyMatch = decompiled.match(/\)[\s\n]*\{([\s\S]*)\}[\s\S]*$/);
  if (funcBodyMatch) return { body: funcBodyMatch[1], funcBodyMatch };
  const lastBraceIndex = decompiled.lastIndexOf('}');
  if (lastBraceIndex === -1) return undefined;
  const beforeLastBrace = decompiled.substring(0, lastBraceIndex);
  const lastOpenBraceIndex = beforeLastBrace.lastIndexOf('{');
  if (lastOpenBraceIndex === -1) return undefined;
  return { body: decompiled.substring(lastOpenBraceIndex + 1, lastBraceIndex), funcBodyMatch: null };
}

/**
 * The cast tables for a body whose instructions take the address of a function that
 * shares its whole qualified name with another (`PinnableOverload`), or undefined when
 * the body takes none.
 *
 * The tables dropped the shared name because it is ambiguous program-wide. Within this
 * body it is not: the operand that loads `0x4fd1f0` says which `D2WinImage::Draw` the
 * printed name stands for. That member's entries are put back under the name, so the
 * slot casts are decided against its signature, and `pinnedFunctions` lets
 * `overload-pin-cast` spell its exact type wherever the name is not called. A body that
 * takes the address of two members of one set says nothing about which reference is
 * which, and that set stays unresolved.
 */
export function pinnedOverloadTables(
  tables: FuncPtrArgCastTables | undefined,
  functionRefs: ReadonlyArray<{ to: string }> | undefined,
): FuncPtrArgCastTables | undefined {
  const pinnable = tables?.pinnableOverloads;
  if (!tables || !pinnable || !functionRefs || functionRefs.length === 0) return undefined;
  const byKey = new Map<string, PinnableOverload | null>();
  for (const ref of functionRefs) {
    const member = pinnable[ref.to];
    if (!member) continue;
    for (const key of member.keys) {
      const seen = byKey.get(key);
      byKey.set(key, seen === undefined || seen === member ? member : null);
    }
  }
  const pinned = [...byKey].filter((e): e is [string, PinnableOverload] => e[1] !== null);
  if (pinned.length === 0) return undefined;
  const functionSignatures = { ...tables.functionSignatures };
  const functionGhidraConventions = { ...tables.functionGhidraConventions };
  const functionParamTypes = { ...tables.functionParamTypes };
  const functionReturnTypes = { ...tables.functionReturnTypes };
  const functionConventions = { ...tables.functionConventions };
  const pinnedFunctions: NonNullable<FuncPtrArgCastTables['pinnedFunctions']> = {};
  for (const [key, m] of pinned) {
    functionSignatures[key] = m.signature;
    functionGhidraConventions[key] = m.ghidraConvention;
    functionParamTypes[key] = m.paramTypes;
    functionReturnTypes[key] = m.returnType;
    functionConventions[key] = m.convention;
    pinnedFunctions[key] = { returnType: m.returnType, paramTypes: m.paramTypes, convention: m.convention };
  }
  return {
    ...tables,
    functionSignatures, functionGhidraConventions, functionParamTypes,
    functionReturnTypes, functionConventions, pinnedFunctions,
  };
}

/** Per globals list: each function-local static's name -> the function that owns it. */
const staticOwnersMemo = new WeakMap<readonly AnalyzedDataSymbol[], Map<string, string>>();

/** The function-local statics a body other than their owner's cannot name. */
function foreignStatics(globals: readonly AnalyzedDataSymbol[] | undefined, funcName: string | undefined): Set<string> {
  if (!globals) return new Set();
  let owners = staticOwnersMemo.get(globals);
  if (!owners) {
    owners = new Map();
    for (const g of globals) {
      if (g.scope === 'static-local' && g.ownerFunction) owners.set(g.suggestedName || g.name, g.ownerFunction);
    }
    staticOwnersMemo.set(globals, owners);
  }
  const out = new Set<string>();
  for (const [name, owner] of owners) if (owner !== funcName) out.add(name);
  return out;
}

function transformDecompiledCode(
  decompiled: string,
  options: ReconstructOptions,
  funcName?: string,
  funcAddress?: string,
  context?: ImplGenContext,
  // name → Ghidra type string for this function's params + locals. The transform
  // wraps the body as `void dummy() {...}` (no signature), so the underscore-slot
  // plugin can't see param types from the AST — pass them in.
  varTypes?: Record<string, string>,
  // Facts about the ENCLOSING function that the body AST cannot show, because
  // the body is parsed on its own inside a `void dummy()` wrapper.
  enclosing?: {
    thisName?: string;
    /** The receiver parameter of a non-static member's body, spelled `this` once every pass has read it. */
    receiver?: string;
    returnsNonPointer?: boolean;
    /**
     * The function's own signature, spelled exactly as the emitted definition
     * spells it. The body is parsed inside a wrapper that carries it, so the
     * AST holds the real return type and the real parameter declarations - the
     * type environment every cast pass needs, from the AST rather than from a
     * side channel.
     */
    signature?: { returnType: string; params: string };
    /** Segments of the enclosing namespace block, from the resolution. */
    namespaceSegments?: readonly string[];
    /** @see the call site — the function's own Ghidra namespace path. */
    ghidraNamespaceSegments?: readonly string[];
    /** Only read when no `signature` is available - see the goto-cleanup option. */
    returnsVoid?: boolean;
    renames?: Record<string, string>;
    /**
     * Ghidra's stack frame for this function: every parameter and local with
     * committed stack storage. `stack-frame-address` resolves a bare
     * `&stack0xNNNN` frame address against it; the AST cannot show the frame,
     * because the body is parsed without one.
     */
    stackSlots?: FrameSlot[];
    /**
     * local name -> the parameter that shares its register. @see registerAliases.
     * The AST cannot show storage, so the pairing arrives here.
     */
    registerAliases?: Record<string, { param: string; type: string }>;
    /** Ghidra's prototype overrides on this function's indirect calls. */
    callSiteOverrides?: { funcdef: string; arity: number }[];
    /** How control enters each label, from the instructions (extract/label-flow.ts). */
    labelFlow?: Record<string, { back: number; first: string; pushedArgs: boolean; address?: string; computed?: number }>;
    /** Code offsets per decompile line and per `if` (extract/branch-layout.ts). */
    branchLayout?: BranchLayoutFacts;
    /** The function is a header inline (inline-hosts.ts): its body may be published to a header. */
    inlineHost?: boolean;
    /** Direct calls per decompile line and the pushes before each (extract/call-order.ts). */
    callOrder?: CallOrderFacts;
    /** Argument loads and store instructions per decompile line (extract/access-order.ts). */
    accessOrder?: AccessOrderFacts;
    /** The compare-sites rows (extract/compare-sites.ts): each comparison's CMP/TEST and its flag reader. */
    compareSites?: string;
    /** The line each way into a halt pushes; stack-probe return addresses (extract/halt-lines.ts). */
    haltLines?: HaltLineFacts;
    /** The decompiler's jump tables and their bound checks' fallbacks (extract/jump-tables.ts). */
    jumpTables?: import('../extract/jump-tables.js').JumpTableFacts;
    /** Per struct-typed stack local, what the original's opening stores write (extract/zero-stores.ts). */
    zeroStores?: import('../extract/zero-stores.js').ZeroStoreFacts;
    constantStores?: import('../extract/constant-stores.js').ConstantStoreFacts;
    /** The decompile's byte/word masks and the instruction behind each (extract/mask-sites.ts). */
    maskSites?: import('../extract/mask-sites.js').MaskSiteFacts;
    /** The operators whose result the decompiler zero-extends to 64 bits (extract/zext-sites.ts). */
    zextSites?: import('../extract/zext-sites.js').ZextSiteFacts;
    /** The `/` and `%` operators the original computes with IDIV (extract/signed-divides.ts). */
    signedDivides?: import('../extract/signed-divides.js').SignedDivideFacts;
    truncatingRounds?: import('../extract/truncating-rounds.js').TruncatingRoundFacts;
    /** The constants the original stores from a register (extract/register-stores.ts). */
    registerStores?: import('../extract/register-stores.js').RegisterStoreFacts;
    /** The rotates by an immediate the original performs, per line (extract/rotate-sites.ts). */
    rotateSites?: import('../extract/rotate-sites.js').RotateSiteFacts;
    /** Per line, the instructions behind its `*`, `+` and CONCAT tokens (extract/arith-sites.ts). */
    arithSites?: import('../extract/arith-sites.js').ArithSiteFacts;
    /** The registers stores are addressed off and LEAs write, per line (extract/store-bases.ts). */
    storeBases?: import('../extract/store-bases.js').StoreBaseFacts;
    /** The calls the original divides right after they return, per line (extract/call-divides.ts). */
    callDivides?: import('../extract/call-divides.js').CallDivideFacts;
    /** The global references a parameter or local's name shadows, per line (extract/shadowed-globals.ts). */
    shadowedGlobals?: import('../extract/shadowed-globals.js').ShadowedGlobalFacts;
    /** The function's EH3 frame as `seh-lowering` needs it (codegen/seh-lowering-spec.ts). */
    sehLowering?: SehLoweringDecision;
    /** Addresses the instructions derive from a global's start (codegen/folded-address-spec.ts). */
    foldedAddresses?: FoldedAddressFact[];
    /** Addresses the instructions encode with a plain reference (codegen/folded-address-spec.ts). */
    displacementTargets?: number[];
    /** Immediates the instructions hold as constants, not addresses (codegen/immediate-constant-spec.ts). */
    immediateConstants?: ImmediateConstantFact[];
    /** The data addresses this function's instructions reference (operandRefs), normalized. */
    referencedDataAddresses?: string[];
    /** Locals in a prologue `PUSH reg` slot, with the register parameter the push stored. */
    pushSlotInits?: Array<{ local: string; value: string }>;
    /** Each comparison's source form, from its CMP/TEST and Jcc (codegen/compare-form-spec.ts). */
    compareForm?: CompareFormSpec;
    /** The REP STOS/MOVS instructions with a constant count (codegen/rep-string-spec.ts). */
    repStringOps?: RepStringOp[];
    /** The source forms the function's `vc8form` tags record (codegen/vc8form-spec.ts). */
    vc8Forms?: Vc8FormSpec;
  },
): TransformDecompiledResult {
  try {
    const split = splitDecompiledBody(decompiled);
    if (!split) {
      return { code: unparsedBody(indentCode(decompiled, 4), funcName, funcAddress, 'no function body found') };
    }
    const { body, funcBodyMatch } = split;

    // Pre-process Ghidra quirks before parsing
    const preprocessedBody = preprocessGhidraCode(body);

    // Try to transform through cpp-parser.
    // The wrapper carries the function's REAL signature, so the AST knows the
    // return type and the parameters. `void dummy()` used to stand here and lied
    // about both: it told `goto-cleanup` every function returned void, and it
    // hid every parameter from the type environment.
    const sig = enclosing?.signature;
    const wrapperPrefix = sig ? `${sig.returnType} dummy(${sig.params}) {` : `void dummy() {`;
    const wrapped = `${wrapperPrefix}${preprocessedBody}}`;
    // The original's addresses for the ifs, keyed by line of `wrapped` (branch-layout-spec.ts).
    const layout = funcBodyMatch && funcBodyMatch.index !== undefined
      ? branchLayoutLines(enclosing?.branchLayout, decompiled, funcBodyMatch.index + funcBodyMatch[0].indexOf('{'), body, preprocessedBody, wrapperPrefix)
      : undefined;
    // The original's call order, keyed by line of `wrapped` (call-order-spec.ts).
    const callOrder = funcBodyMatch && funcBodyMatch.index !== undefined
      ? callOrderLines(enclosing?.callOrder, decompiled, funcBodyMatch.index + funcBodyMatch[0].indexOf('{'), body, preprocessedBody, wrapperPrefix)
      : undefined;

    // The original's argument loads and store order, keyed by line of `wrapped` (access-order-spec.ts).
    const accessOrder = funcBodyMatch && funcBodyMatch.index !== undefined
      ? accessOrderLines(enclosing?.accessOrder, decompiled, funcBodyMatch.index + funcBodyMatch[0].indexOf('{'), body, preprocessedBody, wrapperPrefix)
      : undefined;
    // The original's rotates by an immediate, keyed by line of `wrapped` (rotate-sites-spec.ts).
    const rotates = funcBodyMatch && funcBodyMatch.index !== undefined
      ? rotateSiteLines(enclosing?.rotateSites, decompiled, funcBodyMatch.index + funcBodyMatch[0].indexOf('{'), body, preprocessedBody, wrapperPrefix)
      : undefined;
    // The original's multiplies, sums and CONCATs, keyed by line of `wrapped` (arith-sites-spec.ts).
    const arith = funcBodyMatch && funcBodyMatch.index !== undefined
      ? arithSiteLines(enclosing?.arithSites, decompiled, funcBodyMatch.index + funcBodyMatch[0].indexOf('{'), body, preprocessedBody, wrapperPrefix)
      : undefined;
    // The calls the original divides at once, keyed by line of `wrapped` (call-divides-spec.ts).
    const divides = funcBodyMatch && funcBodyMatch.index !== undefined
      ? callDivideLines(enclosing?.callDivides, decompiled, funcBodyMatch.index + funcBodyMatch[0].indexOf('{'), body, preprocessedBody, wrapperPrefix)
      : undefined;
    // The global references a same-named parameter or local hides, keyed by line of `wrapped`
    // and spelled with the path they are emitted in (shadowed-globals-spec.ts).
    const shadowedGlobals = funcBodyMatch && funcBodyMatch.index !== undefined
      ? shadowedGlobalLines(enclosing?.shadowedGlobals, context?.analyzedGlobals, decompiled, funcBodyMatch.index + funcBodyMatch[0].indexOf('{'), body, preprocessedBody, wrapperPrefix)
      : undefined;

    // Build plugin options for method-call-rewrite when mappings or current context exist
    let pluginOptions: Record<string, unknown> | undefined;
    const registry = context?.methodConversions;
    const mappings = context?.methodMappings ?? registry?.buildPluginMappings();

    // Check if THIS function is a converted method (for body rewriting)
    let currentFunction: { className: string; thisParamName: string } | undefined;
    if (registry && funcAddress) {
      const conversion = registry.get(funcAddress);
      if (conversion && conversion.thisParamName) {
        currentFunction = {
          className: conversion.className,
          thisParamName: conversion.thisParamName,
        };
      }
    }
    const enablePlugins: string[] = [];
    const perPluginOptions: Record<string, unknown> = {};
    const allocWrapperSignatures: Record<string, { parameterTypes: string[]; implicitParameterTypes: string[] }> = {};
    const flagPrefix: string[] = [];
    const overrideCastTypedefs = new Set<string>();
    // A walk to a list's last node tests the link in memory, not a copy (tail-walk-reread.ts).
    perPluginOptions['tail-walk-reread'] = {
      onSite: (e: { variable: string; pointer: string }) =>
        console.warn(`[tail-walk] ${funcAddress ?? '???'} ${funcName ?? '<unknown>'}: ${e.variable} (${e.pointer})`),
    };
    // A guarded do-while testing the copy its pointer is stepped to loops on the pointer
    // (rotated-step-while.ts).
    perPluginOptions['rotated-step-while'] = {
      onSite: (e: { variable: string; copy: string; zeroStore: boolean }) =>
        console.warn(`[step-while] ${funcAddress ?? '???'} ${funcName ?? '<unknown>'}: ${e.variable} <- ${e.copy}${e.zeroStore ? ' (zero store dropped)' : ''}`),
    };
    // A loop testing a value of x through two copies tests and stores the value itself
    // (copied-test-while.ts).
    perPluginOptions['copied-test-while'] = {
      onSite: (e: { variable: string; copies: [string, string] }) =>
        console.warn(`[copied-test] ${funcAddress ?? '???'} ${funcName ?? '<unknown>'}: ${e.variable} (${e.copies.join(', ')})`),
    };
    // A bool `return v != 0;` a guard on v decided is the constant (decided-bool-return.ts).
    perPluginOptions['decided-bool-return'] = {
      onSite: (e: { variable: string; value: boolean }) =>
        console.warn(`[decided-bool] ${funcAddress ?? '???'} ${funcName ?? '<unknown>'}: ${e.variable} -> ${e.value}`),
    };

    // Method-conversion is dropped (free functions only), so mappings/currentFunction
    // are normally empty; keep the original guard so any stray mapping still no-ops.
    if ((mappings && Object.keys(mappings).length > 0) || currentFunction) {
      enablePlugins.push('method-call-rewrite');
      perPluginOptions['method-call-rewrite'] = { methodMappings: mappings ?? {}, currentFunction };
    }

    if (context?.functionAddressMap && context.functionAddressMap.size > 0) {
      perPluginOptions['func-ptr-literal'] = { functionAddressMap: context.functionAddressMap };
    }
    if (context?.funcPtrArgCasts?.pinnedFunctions) {
      perPluginOptions['overload-pin-cast'] = { pinnedFunctions: context.funcPtrArgCasts.pinnedFunctions };
    }

    const tebFields = getTebFields();
    perPluginOptions['subpiece-access'] = { littleEndian: context?.targetLanguageId?.split(':')[1] === 'LE' };
    // Under every preset: a TEB label has no declaration left to fall back on.
    if (Object.keys(tebFields).length > 0) {
      enablePlugins.push('teb-field-access');
      perPluginOptions['teb-field-access'] = { tebFields };
    }

    const globalAliases = getGlobalReferenceAliases();
    if (Object.keys(globalAliases).length > 0) {
      perPluginOptions['global-alias-resolve'] = globalAliasResolveOptions(globalAliases);
    }

    if (context?.functionRefAliases && Object.keys(context.functionRefAliases).length > 0) {
      perPluginOptions['function-name-reconcile'] = { aliases: context.functionRefAliases };
    }

    if (context?.bitfieldCatalog && context.bitfieldCatalog.size > 0) {
      perPluginOptions['bitfield-access'] = { bitfieldCatalog: context.bitfieldCatalog };
    }

    if ((varTypes && Object.keys(varTypes).length > 0) || context?.funcPtrArgCasts) {
      perPluginOptions['underscore-slot-local'] = {
        varTypes: varTypes ?? {},
        functionReturnTypes: context?.funcPtrArgCasts?.functionReturnTypes,
        enclosingSegments: enclosing?.ghidraNamespaceSegments ?? enclosing?.namespaceSegments,
        typedefTargets: context?.funcPtrArgCasts?.typedefTargets,
        accessOrder,
      };
    }

    // The two `_<name>` aliases that are NOT a stack slot: a global's reused slot
    // and an MSVC-decorated CRT call. Both are name-resolution facts the AST
    // cannot hold — which symbols this unit's globals are, and which names the
    // CRT headers declare — so they arrive here. Memoized per context so the
    // plugin's transformer cache (keyed on the options object) still hits.
    perPluginOptions['underscore-storage-alias'] = {
      ...underscoreAliasOptions(context),
      varTypes: varTypes ?? {},
    };


    const fieldRenames = getStructFieldRenames();
    if (Object.keys(fieldRenames).length > 0) {
      perPluginOptions['reserved-field-rename'] = { fieldRenames };
    }

    const rootScope = collectRootScopeSymbols(context);
    if (rootScope) {
      perPluginOptions['root-scope-qualify'] = rootScope;
      const shadowed = shadowedInNamespace(rootScope, context?._enclosingNamespace);
      if (shadowed.functionShadowedGlobals.length > 0) {
        perPluginOptions['function-shadowed-global'] = shadowed;
      }
    }

    const shadowOptions = shadowQualifyOptions(context, rootScope?.scopedSymbols ?? []);
    if (shadowOptions) {
      perPluginOptions['namespace-shadow-qualify'] = shadowOptions;
    }

    // The body is parsed inside a `void dummy()` wrapper, so the AST never
    // shows a PARAMETER's type — and a parameter handed straight on to
    // another call is the commonest argument there is. Pass them in, spelled
    // the way the signature spells them.
    const enclosingVarTypes: Record<string, string> = {};
    for (const [n, t] of Object.entries(varTypes ?? {})) {
      const spelled = sigType(t);
      enclosingVarTypes[n] = spelled;
      const renamed = enclosing?.renames?.[n];
      if (renamed) enclosingVarTypes[renamed] = spelled;
    }

    if (context?.funcPtrArgCasts) {
      // The tables are shared, but the enclosing scope is not: a bare `Draw`
      // resolves to a different function in each `D2Client::Forms::*` unit. Hand
      // the plugin the scope it must look the name up in — memoized per scope so
      // the plugin's own transformer cache (keyed on the options object) still
      // hits.
      perPluginOptions['funcptr-arg-cast'] = funcPtrArgCastsForScope(
        context.funcPtrArgCasts,
        enclosing?.ghidraNamespaceSegments ?? enclosing?.namespaceSegments,
      );
      perPluginOptions['pointer-assign-cast'] = {
        voidPointerFunctions: context.funcPtrArgCasts.voidPointerFunctions,
        structFields: context.funcPtrArgCasts.structFields,
      };
      perPluginOptions['global-address-literal'] = {
        globalAddresses: context.funcPtrArgCasts.globalAddresses,
        globalSizes: context.funcPtrArgCasts.globalSizes,
        globalElementSizes: context.funcPtrArgCasts.globalElementSizes,
        globalNamespaces: context.funcPtrArgCasts.globalNamespaces,
        stringConstantNames: context.funcPtrArgCasts.stringConstantNames,
        imageBase: context.imageBase,
        // An operand of integer `+`/`-` inside a data block is spelled against the
        // member it lands in: the types say which member that is.
        dataSections: context.dataSections,
        globalTypes: context.funcPtrArgCasts.globalTypes,
        structLayouts: context.funcPtrArgCasts.structLayouts,
        aggregateMembers: context.funcPtrArgCasts.aggregateMembers,
        unionNames: context.funcPtrArgCasts.unionNames,
        // `&global` is pointer-typed and does not convert to an integer return,
        // so it is spelled `(T)(uintptr_t)&global` there rather than withdrawn.
        // The T is the wrapper's own return type — the same spelling the emitted
        // definition carries, so the cast cannot name a type this tree does not
        // declare.
        enclosingReturnType: enclosing?.signature?.returnType,
      };
      // Same tables as `global-address-literal`: this pass reads the `&sym`
      // form that one produces, and needs the same addresses to turn it back
      // into a distance.
      perPluginOptions['address-run-bound'] = {
        globalAddresses: context.funcPtrArgCasts.globalAddresses,
        globalNamespaces: context.funcPtrArgCasts.globalNamespaces,
        globalSizes: context.funcPtrArgCasts.globalSizes,
        globalElementSizes: context.funcPtrArgCasts.globalElementSizes,
      };
      perPluginOptions['assign-cast'] = {
        functionReturnTypes: context.funcPtrArgCasts.functionReturnTypes,
        functionParamTypes: context.funcPtrArgCasts.functionParamTypes,
        functionConventions: context.funcPtrArgCasts.functionConventions,
        overloadedFunctionNames: context.funcPtrArgCasts.overloadedFunctionNames,
        enclosingSegments: enclosing?.ghidraNamespaceSegments ?? enclosing?.namespaceSegments,
        functionNames: context.funcPtrArgCasts.functionNames,
        variableNames: context.funcPtrArgCasts.variableNames,
        globalTypes: context.funcPtrArgCasts.globalTypes,
        funcdefNames: Object.keys(context.funcPtrArgCasts.funcdefSignatures ?? {}),
        zeroArityCallbackSlots: context.funcPtrArgCasts.zeroArityCallbackSlots,
        fieldTypes: context.funcPtrArgCasts.fieldTypes,
        typedefTargets: context.funcPtrArgCasts.typedefTargets,
        structFields: context.funcPtrArgCasts.structFields,
        funcdefDecls: context.funcPtrArgCasts.funcdefDecls,
        structFieldFuncdefs: context.funcPtrArgCasts.structFieldFuncdefs,
        fieldFuncdefs: context.funcPtrArgCasts.fieldFuncdefs,
        rootQualifiedTypedefs: context.funcPtrArgCasts.rootQualifiedTypedefs,
        enclosingVarTypes,
      };
      perPluginOptions['reused-param-slot'] = {
        functionSignatures: context.funcPtrArgCasts.functionSignatures,
        functionConventions: context.funcPtrArgCasts.functionGhidraConventions,
        funcdefSignatures: context.funcPtrArgCasts.funcdefSignatures,
        funcdefConventions: context.funcPtrArgCasts.funcdefConventions,
        functionStoredAs: context.funcPtrArgCasts.functionStoredAs,
        // The value split (a reused stack-argument slot): which parameters have a
        // 4-byte stack slot, and the return types that say what a store holds.
        stackParameters: (enclosing?.stackSlots ?? []).filter(s => s.isParameter && s.size === 4).map(s => s.name),
        functionReturnTypes: context.funcPtrArgCasts.functionReturnTypes,
        structFields: context.funcPtrArgCasts.structFields,
        fieldTypes: context.funcPtrArgCasts.fieldTypes,
        globalTypes: context.funcPtrArgCasts.globalTypes,
        enumConstants: context.funcPtrArgCasts.enumConstantNames,
        enumValues: context.funcPtrArgCasts.enumValues,
        // An array member's address on an integer second value: its offset and element size.
        structLayouts: context.funcPtrArgCasts.structLayouts,
      };
      perPluginOptions['split-lives'] = {
        functionReturnTypes: context.funcPtrArgCasts.functionReturnTypes,
        structFields: context.funcPtrArgCasts.structFields,
        // Where a member address through a moved value lands: its integer is the value's plus this.
        structLayouts: context.funcPtrArgCasts.structLayouts,
        aggregateSizes: context.funcPtrArgCasts.aggregateSizes,
        fieldTypes: context.funcPtrArgCasts.fieldTypes,
        globalTypes: context.funcPtrArgCasts.globalTypes,
        enumConstants: context.funcPtrArgCasts.enumConstantNames,
        // The frame and the callee reach frame-group-locals is given: a local it may
        // make a member of a frame object is not split.
        slots: enclosing?.stackSlots,
        // ...and one it may: its lives become members of a union in its slot.
        slotUnions: true,
        reportName: `${funcAddress ?? '???'}\t${funcName ?? '<unknown>'}`,
        // A call storing through `&v` before it reads (from the callee's body) starts a new value.
        ...(context.funcPtrArgCasts.outParams ? {
          outParamWidth: (callee: string, index: number) => context.funcPtrArgCasts!.outParams!.outParamWidth(callee, index),
          outParamWidthNonNull: (callee: string, index: number) => context.funcPtrArgCasts!.outParams!.outParamWidthNonNull(callee, index),
        } : {}),
        // Where an argument's value goes: an uncast read's type.
        functionParamTypes: context.funcPtrArgCasts.functionParamTypes,
        ...(context?.funcPtrArgCasts?.paramReach ? {
          argReach: (callee: string, index: number, argCount: number) => context.funcPtrArgCasts!.paramReach!.argReach(callee, index, argCount),
          computedArgReach: (callee: Expression, index: number, argCount: number) => context.funcPtrArgCasts!.paramReach!.argReachThrough(callee, index, argCount),
          bodyReach: (body: ASTNode, name: string, type: string, opts: { include: (use: ASTNode) => boolean }) =>
            context.funcPtrArgCasts!.paramReach!.bodyReach(body, name, type, opts),
        } : {}),
      };
      perPluginOptions['aggregate-zero-init'] = {
        structLayouts: context.funcPtrArgCasts.structLayouts,
        aggregateSizes: context.funcPtrArgCasts.aggregateSizes,
        typedefTargets: context.funcPtrArgCasts.typedefTargets,
        enumValues: context.funcPtrArgCasts.enumValues,
        convertingAggregates: context.funcPtrArgCasts.convertingAggregates,
        zeroStores: enclosing?.zeroStores,
      };
      perPluginOptions['native-constant-store'] = {
        targetPointerSize: context.targetPointerSize,
        targetLanguageId: context.targetLanguageId,
        structLayouts: context.funcPtrArgCasts.structLayouts,
        aggregateSizes: context.funcPtrArgCasts.aggregateSizes,
        unionNames: context.funcPtrArgCasts.unionNames,
        constantStores: enclosing?.constantStores,
      };
      perPluginOptions['aggregate-table-init'] = {
        structLayouts: context.funcPtrArgCasts.structLayouts,
        aggregateSizes: context.funcPtrArgCasts.aggregateSizes,
        typedefTargets: context.funcPtrArgCasts.typedefTargets,
        enumValues: context.funcPtrArgCasts.enumValues,
        convertingAggregates: context.funcPtrArgCasts.convertingAggregates,
        functionNames: context.funcPtrArgCasts.functionNames,
      };
      perPluginOptions['strided-access'] = {
        structLayouts: context.funcPtrArgCasts.structLayouts,
        aggregateSizes: context.funcPtrArgCasts.aggregateSizes,
        aggregateMembers: context.funcPtrArgCasts.aggregateMembers,
        unionNames: context.funcPtrArgCasts.unionNames,
        globalTypes: context.funcPtrArgCasts.globalTypes,
        structFields: context.funcPtrArgCasts.structFields,
        fieldTypes: context.funcPtrArgCasts.fieldTypes,
        functionReturnTypes: context.funcPtrArgCasts.functionReturnTypes,
        typedefTargets: context.funcPtrArgCasts.typedefTargets,
        funcdefNames: Object.keys(context.funcPtrArgCasts.funcdefSignatures ?? {}),
        enclosingVarTypes,
      };
      // The indexed loop needs each access's size against the stride: the same tables.
      perPluginOptions['offset-induction-index'] = {
        structLayouts: context.funcPtrArgCasts.structLayouts,
        aggregateSizes: context.funcPtrArgCasts.aggregateSizes,
        typedefTargets: context.funcPtrArgCasts.typedefTargets,
        enclosingVarTypes,
        globalTypes: context.funcPtrArgCasts.globalTypes,
        branchLayout: layout,
      };
      // D2_NEW(T) folds an allocation only when the literal size is Ghidra's size
      // for the struct the result is cast to; the sizes and the typedefs that name
      // a struct come from the same type tables `strided-access` reads.
      perPluginOptions['alloc-macros'] = {
        aggregateSizes: context.funcPtrArgCasts.aggregateSizes,
        unionNames: context.funcPtrArgCasts.unionNames,
        typedefTargets: context.funcPtrArgCasts.typedefTargets,
        functionParamTypes: context.funcPtrArgCasts.functionParamTypes,
        enclosingSegments: enclosing?.ghidraNamespaceSegments ?? enclosing?.namespaceSegments,
        wrapperSignatures: allocWrapperSignatures,
      };
      perPluginOptions['union-arrow-member'] = {
        unionNames: context.funcPtrArgCasts.unionNames,
        aggregateMembers: context.funcPtrArgCasts.aggregateMembers,
        structFields: context.funcPtrArgCasts.structFields,
        globalTypes: context.funcPtrArgCasts.globalTypes,
        typedefTargets: context.funcPtrArgCasts.typedefTargets,
        enclosingVarTypes,
      };
      perPluginOptions['bitfield-alias-lower'] = {
        aggregateMembers: context.funcPtrArgCasts.aggregateMembers,
        structFields: context.funcPtrArgCasts.structFields,
        fieldTypes: context.funcPtrArgCasts.fieldTypes,
        globalTypes: context.funcPtrArgCasts.globalTypes,
        returnTypes: context.funcPtrArgCasts.functionReturnTypes,
        typedefTargets: context.funcPtrArgCasts.typedefTargets,
        enclosingVarTypes,
      };
      perPluginOptions['pointer-compare-cast'] = {
        globalTypes: context.funcPtrArgCasts.globalTypes,
        fieldTypes: context.funcPtrArgCasts.fieldTypes,
        structFields: context.funcPtrArgCasts.structFields,
        typedefTargets: context.funcPtrArgCasts.typedefTargets,
        functionReturnTypes: context.funcPtrArgCasts.functionReturnTypes,
        enclosingVarTypes,
      };
      perPluginOptions['sizeless-pointer-arith'] = {
        globalTypes: context.funcPtrArgCasts.globalTypes,
        fieldTypes: context.funcPtrArgCasts.fieldTypes,
        structFields: context.funcPtrArgCasts.structFields,
        typedefTargets: context.funcPtrArgCasts.typedefTargets,
        functionReturnTypes: context.funcPtrArgCasts.functionReturnTypes,
        funcdefNames: Object.keys(context.funcPtrArgCasts.funcdefSignatures ?? {}),
        rootQualifiedTypedefs: context.funcPtrArgCasts.rootQualifiedTypedefs,
        enclosingVarTypes,
      };
      // A draw below a limit: the limit's and the result's types decide what the block
      // computes (seed-roll-limited.ts).
      perPluginOptions['seed-roll-limited'] = {
        globalTypes: context.funcPtrArgCasts.globalTypes,
        fieldTypes: context.funcPtrArgCasts.fieldTypes,
        structFields: context.funcPtrArgCasts.structFields,
        typedefTargets: context.funcPtrArgCasts.typedefTargets,
        functionReturnTypes: context.funcPtrArgCasts.functionReturnTypes,
        enclosingVarTypes,
        onSite: (e: { seed: string; limit: string; result: string }) =>
          console.warn(`[seed-limited] ${funcAddress ?? '???'} ${funcName ?? '<unknown>'}: ${e.result} = D2_SeedRollLimited(${e.seed}, ${e.limit})`),
        onReject: process.env.D2_SEED_LIMITED_DEBUG
          ? (e: { line: number; why: string }) => console.warn(`[seed-limited] ${funcAddress ?? '???'} left line ${e.line}: ${e.why}`)
          : undefined,
      };
      perPluginOptions['unsigned-range-compare'] = {
        unsignedEnums: context.funcPtrArgCasts.unsignedEnums,
        enumTypes: context.funcPtrArgCasts.enumTypes,
        enumConstants: context.funcPtrArgCasts.enumConstantNames,
        globalTypes: context.funcPtrArgCasts.globalTypes,
        fieldTypes: context.funcPtrArgCasts.fieldTypes,
        structFields: context.funcPtrArgCasts.structFields,
        typedefTargets: context.funcPtrArgCasts.typedefTargets,
        functionReturnTypes: context.funcPtrArgCasts.functionReturnTypes,
        enclosingVarTypes,
      };
      // A local holding a memory read that a two-compare constant range test reads is the
      // read itself: VC8 would fold the test on the local (range-read-inline.ts).
      // Stores that copy every byte of *P into a same-typed object are the struct assignment
      // VC8 expands into those pieces (member-copy-assign.ts).
      perPluginOptions['member-copy-assign'] = {
        structLayouts: context.funcPtrArgCasts.structLayouts,
        aggregateSizes: context.funcPtrArgCasts.aggregateSizes,
        typedefTargets: context.funcPtrArgCasts.typedefTargets,
        globalTypes: context.funcPtrArgCasts.globalTypes,
        onSite: (e: { target: string; source: string; type: string; pieces: number }) =>
          console.warn(`[copy-assign] ${funcAddress ?? '???'} ${funcName ?? '<unknown>'}: ${e.target} = *${e.source} (${e.type}, ${e.pieces} pieces)`),
      };
      perPluginOptions['range-read-inline'] = {
        enumTypes: context.funcPtrArgCasts.enumTypes,
        globalTypes: context.funcPtrArgCasts.globalTypes,
        fieldTypes: context.funcPtrArgCasts.fieldTypes,
        structFields: context.funcPtrArgCasts.structFields,
        typedefTargets: context.funcPtrArgCasts.typedefTargets,
        functionReturnTypes: context.funcPtrArgCasts.functionReturnTypes,
        enclosingVarTypes,
        onSite: (e: { variable: string; read: string; uses: number }) =>
          console.warn(`[range-read] ${funcAddress ?? '???'} ${funcName ?? '<unknown>'}: ${e.variable} = ${e.read} (${e.uses} reads)`),
      };
      perPluginOptions['range-test-form'] = {
        enumTypes: context.funcPtrArgCasts.enumTypes,
        enumValues: context.funcPtrArgCasts.enumValues,
        globalTypes: context.funcPtrArgCasts.globalTypes,
        fieldTypes: context.funcPtrArgCasts.fieldTypes,
        structFields: context.funcPtrArgCasts.structFields,
        typedefTargets: context.funcPtrArgCasts.typedefTargets,
        functionReturnTypes: context.funcPtrArgCasts.functionReturnTypes,
        enclosingVarTypes,
      };
      perPluginOptions['shift-count-mask'] = {
        countMacro: 'D2_SHIFT_COUNT',
        enumTypes: context.funcPtrArgCasts.enumTypes,
        enumValues: context.funcPtrArgCasts.enumValues,
        globalTypes: context.funcPtrArgCasts.globalTypes,
        fieldTypes: context.funcPtrArgCasts.fieldTypes,
        structFields: context.funcPtrArgCasts.structFields,
        typedefTargets: context.funcPtrArgCasts.typedefTargets,
        functionReturnTypes: context.funcPtrArgCasts.functionReturnTypes,
        enclosingVarTypes,
      };
      perPluginOptions['zero-extend-cast'] = {
        onSite: (e: { line: number; rewritten: boolean; reason: string }) => {
          if (!e.rewritten) console.warn(`[zero-extend] ${funcAddress ?? '???'} ${funcName ?? '<unknown>'}: line ${e.line} kept (${e.reason})`);
        },
        enumTypes: context.funcPtrArgCasts.enumTypes,
        enumValues: context.funcPtrArgCasts.enumValues,
        globalTypes: context.funcPtrArgCasts.globalTypes,
        fieldTypes: context.funcPtrArgCasts.fieldTypes,
        structFields: context.funcPtrArgCasts.structFields,
        typedefTargets: context.funcPtrArgCasts.typedefTargets,
        functionReturnTypes: context.funcPtrArgCasts.functionReturnTypes,
        enclosingVarTypes,
      };
      perPluginOptions['narrow-local-widen'] = {
        functionParamTypes: context.funcPtrArgCasts.functionParamTypes,
        varArgFunctions: context.funcPtrArgCasts.varArgFunctions,
        enumTypes: context.funcPtrArgCasts.enumTypes,
        enumConstantNames: context.funcPtrArgCasts.enumConstantNames,
        globalTypes: context.funcPtrArgCasts.globalTypes,
        fieldTypes: context.funcPtrArgCasts.fieldTypes,
        structFields: context.funcPtrArgCasts.structFields,
        typedefTargets: context.funcPtrArgCasts.typedefTargets,
        functionReturnTypes: context.funcPtrArgCasts.functionReturnTypes,
        enclosingVarTypes,
      };
      perPluginOptions['compare-signedness'] = {
        enumTypes: context.funcPtrArgCasts.enumTypes,
        enumConstantTypes: context.funcPtrArgCasts.enumConstantTypes,
        globalTypes: context.funcPtrArgCasts.globalTypes,
        fieldTypes: context.funcPtrArgCasts.fieldTypes,
        structFields: context.funcPtrArgCasts.structFields,
        typedefTargets: context.funcPtrArgCasts.typedefTargets,
        functionReturnTypes: context.funcPtrArgCasts.functionReturnTypes,
        enclosingVarTypes,
      };
      // A local set to one of two constants and read once by a call (select-argument.ts).
      perPluginOptions['select-argument'] = {
        typedefTargets: context?.funcPtrArgCasts?.typedefTargets,
        globalTypes: context.funcPtrArgCasts.globalTypes,
        fieldTypes: context.funcPtrArgCasts.fieldTypes,
        structFields: context.funcPtrArgCasts.structFields,
        functionReturnTypes: context.funcPtrArgCasts.functionReturnTypes,
        enclosingVarTypes,
        enumValues: context.funcPtrArgCasts.enumValues,
        functionParamTypes: context.funcPtrArgCasts.functionParamTypes,
        enclosingSegments: enclosing?.ghidraNamespaceSegments ?? enclosing?.namespaceSegments,
        onSite: (e: { variable: string; line: number }) =>
          console.warn(`[select-arg] ${funcAddress ?? '???'} ${funcName ?? '<unknown>'}: ${e.variable} at line ${e.line}`),
      };
      perPluginOptions['sign-bit-test'] = {
        enumTypes: context.funcPtrArgCasts.enumTypes,
        globalTypes: context.funcPtrArgCasts.globalTypes,
        fieldTypes: context.funcPtrArgCasts.fieldTypes,
        structFields: context.funcPtrArgCasts.structFields,
        typedefTargets: context.funcPtrArgCasts.typedefTargets,
        functionReturnTypes: context.funcPtrArgCasts.functionReturnTypes,
        enclosingVarTypes,
      };
      // An arm ending in the statements after it was written as an if/else with the tail
      // once after it; VC8 tail-duplicated the exit (shared-tail-join.ts).
      perPluginOptions['shared-tail-join'] = {
        globalTypes: context.funcPtrArgCasts.globalTypes,
        fieldTypes: context.funcPtrArgCasts.fieldTypes,
        structFields: context.funcPtrArgCasts.structFields,
        functionReturnTypes: context.funcPtrArgCasts.functionReturnTypes,
        enclosingVarTypes,
        onSite: (e: { statements: number; line: number; withElse: boolean; select: boolean }) =>
          console.warn(`[tail-join] ${funcAddress ?? '???'} ${funcName ?? '<unknown>'}: ${e.statements} tail statements${e.withElse ? ', else' : ''}${e.select ? ', select' : ''}`),
      };
      perPluginOptions['join-store-temp'] = {
        globalTypes: context.funcPtrArgCasts.globalTypes,
        fieldTypes: context.funcPtrArgCasts.fieldTypes,
        structFields: context.funcPtrArgCasts.structFields,
        functionReturnTypes: context.funcPtrArgCasts.functionReturnTypes,
        enclosingVarTypes,
      };
      perPluginOptions['call-target-hold'] = {
        globalTypes: context.funcPtrArgCasts.globalTypes,
        funcdefNames: Object.keys(context.funcPtrArgCasts.funcdefSignatures ?? {}),
        fieldTypes: context.funcPtrArgCasts.fieldTypes,
        structFields: context.funcPtrArgCasts.structFields,
        functionReturnTypes: context.funcPtrArgCasts.functionReturnTypes,
        enclosingVarTypes,
        onSite: (e: { line: number; target: string }) =>
          console.warn(`[call-target-hold] ${funcAddress ?? '???'} ${funcName ?? '<unknown>'}: ${e.target}`),
      };
      perPluginOptions['storm-tag-word'] = {
        globalTypes: context.funcPtrArgCasts.globalTypes,
        fieldTypes: context.funcPtrArgCasts.fieldTypes,
        structFields: context.funcPtrArgCasts.structFields,
        functionReturnTypes: context.funcPtrArgCasts.functionReturnTypes,
        enclosingVarTypes,
        reportName: `${funcAddress ?? '???'}\t${funcName ?? '<unknown>'}`,
      };
      perPluginOptions['storm-next-link'] = {
        globalTypes: context.funcPtrArgCasts.globalTypes,
        fieldTypes: context.funcPtrArgCasts.fieldTypes,
        structFields: context.funcPtrArgCasts.structFields,
        structFieldOffsets: context.funcPtrArgCasts.structFieldOffsets,
        aggregateSizes: context.funcPtrArgCasts.aggregateSizes,
        typedefTargets: context.funcPtrArgCasts.typedefTargets,
        functionReturnTypes: context.funcPtrArgCasts.functionReturnTypes,
        enclosingVarTypes,
      };
      perPluginOptions['early-return'] = perPluginOptions['rotated-for-loop'] = {
        enumTypes: context.funcPtrArgCasts.enumTypes,
        globalTypes: context.funcPtrArgCasts.globalTypes,
        fieldTypes: context.funcPtrArgCasts.fieldTypes,
        structFields: context.funcPtrArgCasts.structFields,
        typedefTargets: context.funcPtrArgCasts.typedefTargets,
        functionReturnTypes: context.funcPtrArgCasts.functionReturnTypes,
        enclosingVarTypes,
      };
      if (context.compilerLiterals && (context.compilerLiterals.literalTextByName.size > 0 || context.compilerLiterals.renames.size > 0)) {
        context._compilerLiteralOptions ??= {
          literals: Object.fromEntries(context.compilerLiterals.literalTextByName),
          renames: Object.fromEntries(context.compilerLiterals.renames),
          onRefusal: (reason: string) => console.warn(`[literal] left as a label: ${reason}`),
        };
        perPluginOptions['compiler-literal'] = context._compilerLiteralOptions;
      }
      perPluginOptions['post-strided-counted-loop'] = perPluginOptions['rotated-for-loop'];
      const floatValues = context.funcPtrArgCasts.floatConstantValues;
      const floatConstants = floatValues
        ? [...new Set(enclosing?.referencedDataAddresses ?? [])].flatMap(a => floatValues[a] ? [floatValues[a]] : [])
        : [];
      if (floatConstants.length > 0) {
        perPluginOptions['exact-float-constant'] = {
          constants: floatConstants,
          onRewrite: (r: { name: string; from: string; to: string }) =>
            console.warn(`[float] ${funcAddress ?? '???'} ${funcName ?? '<unknown>'}: ${r.from} -> ${r.to} (${r.name}, read by the instruction)`),
          onRefusal: (reason: string) => console.warn(`[float] ${funcAddress ?? '???'} ${funcName ?? '<unknown>'}: left as printed: ${reason}`),
        };
      }
      if (enclosing?.immediateConstants && enclosing.immediateConstants.length > 0) {
        const extents = context.funcPtrArgCasts.dataExtents ?? [];
        perPluginOptions['immediate-not-address'] = {
          constants: enclosing.immediateConstants,
          globalNames: Object.keys(context.funcPtrArgCasts.globalAddresses ?? {}),
          dataAt: (v: number) => dataAtAddress(extents, v),
          onRewrite: (r: { name: string; value: number; ins: string; form: string }) =>
            console.warn(`[immediate] ${funcAddress ?? '???'} ${funcName ?? '<unknown>'}: &${r.name} -> the constant 0x${r.value.toString(16)} (${r.form}; ins ${r.ins}, a scalar with no reference)`),
          onRefusal: (reason: string) => console.warn(`[immediate] ${funcAddress ?? '???'} ${funcName ?? '<unknown>'}: left as printed: ${reason}`),
        };
      }
      // Only a plain reference to a global that starts where another global ends can
      // retarget a tail address; without one the references are not passed.
      const tailTargets = (enclosing?.displacementTargets ?? [])
        .some(d => globalBoundaries(context.funcPtrArgCasts.globalAddresses, context.funcPtrArgCasts.globalSizes).has(d))
        ? enclosing!.displacementTargets! : [];
      if ((enclosing?.foldedAddresses && enclosing.foldedAddresses.length > 0) || tailTargets.length > 0) {
        perPluginOptions['folded-address-rebase'] = {
          rebases: enclosing?.foldedAddresses ?? [],
          displacements: tailTargets,
          stringAddresses: context.funcPtrArgCasts.stringLiteralAddresses,
          globalTypes: context.funcPtrArgCasts.globalTypes,
          structLayouts: context.funcPtrArgCasts.structLayouts,
          globalAddresses: context.funcPtrArgCasts.globalAddresses,
          globalSizes: context.funcPtrArgCasts.globalSizes,
          globalElementSizes: context.funcPtrArgCasts.globalElementSizes,
          globalNamespaces: context.funcPtrArgCasts.globalNamespaces,
          onRewrite: (r: { value: number; from: string; to: string; ins?: string }) =>
            console.warn(`[fold] ${funcAddress ?? '???'} ${funcName ?? '<unknown>'}: 0x${r.value.toString(16)} ${r.from} -> ${r.to} (ins ${r.ins ?? '?'})`),
          onRefusal: (reason: string) => console.warn(`[fold] ${funcAddress ?? '???'} ${funcName ?? '<unknown>'}: left as printed: ${reason}`),
        };
      }
      if (/\bmemset\b/.test(decompiled)) {
        perPluginOptions['global-run-clear'] = {
          globalAddresses: context.funcPtrArgCasts.globalAddresses,
          globalSizes: context.funcPtrArgCasts.globalSizes,
          globalDeclaredSizes: context.funcPtrArgCasts.globalDeclaredSizes,
          globalElementSizes: context.funcPtrArgCasts.globalElementSizes,
          globalNamespaces: context.funcPtrArgCasts.globalNamespaces,
          unreachable: foreignStatics(context.analyzedGlobals, funcName),
          onRewrite: (r: { name: string; length: number; members: number }) =>
            console.warn(`[run-clear] ${funcAddress ?? '???'} ${funcName ?? '<unknown>'}: memset(&${r.name}, 0, 0x${r.length.toString(16)}) -> ${r.members} clears`),
          onRefusal: (reason: string) => console.warn(`[run-clear] ${funcAddress ?? '???'} ${funcName ?? '<unknown>'}: left as printed: ${reason}`),
        };
      }
      if (enclosing?.displacementTargets && enclosing.displacementTargets.length > 0) {
        perPluginOptions['global-distance-index'] = {
          displacements: enclosing.displacementTargets,
          enclosingVarTypes,
          aggregateSizes: context.funcPtrArgCasts.aggregateSizes,
          structLayouts: context.funcPtrArgCasts.structLayouts,
          globalAddresses: context.funcPtrArgCasts.globalAddresses,
          globalSizes: context.funcPtrArgCasts.globalSizes,
          globalTypes: context.funcPtrArgCasts.globalTypes,
          globalNamespaces: context.funcPtrArgCasts.globalNamespaces,
          onRewrite: (r: { value: number; from: string; to: string }) =>
            console.warn(`[distance] ${funcAddress ?? '???'} ${funcName ?? '<unknown>'}: ${r.from} -> ${r.to}`),
        };
      }
      if (context.funcPtrArgCasts.shiftedPointers && Object.keys(context.funcPtrArgCasts.shiftedPointers).length > 0) {
        perPluginOptions['adj-shifted-pointer'] = {
          shiftedPointers: context.funcPtrArgCasts.shiftedPointers,
          globalTypes: context.funcPtrArgCasts.globalTypes,
          structFields: context.funcPtrArgCasts.structFields,
          fieldTypes: context.funcPtrArgCasts.fieldTypes,
          returnTypes: context.funcPtrArgCasts.functionReturnTypes,
          enclosingVarTypes,
        };
      }
      if (context.funcPtrArgCasts.outParams) {
        const oracle = context.funcPtrArgCasts.outParams;
        perPluginOptions['dead-out-slot-store'] = {
          // This pass only hands the callee &local, so its null-output branch
          // cannot leave the local unwritten.
          outParamWidth: (callee: string, index: number) => oracle.outParamWidthNonNull(callee, index),
          typeSize: (spelling: string) => oracle.typeSize(spelling),
          pushSlotInits: enclosing?.pushSlotInits ?? [],
          unionNames: context.funcPtrArgCasts.unionNames,
          aggregateSizes: context.funcPtrArgCasts.aggregateSizes,
          aggregateMembers: context.funcPtrArgCasts.aggregateMembers,
          structLayouts: context.funcPtrArgCasts.structLayouts,
          convertingAggregates: context.funcPtrArgCasts.convertingAggregates,
        };
      }
      perPluginOptions['branchless-select'] = {
        enumValues: context.funcPtrArgCasts.enumValues,
        enumMemberValues: context._enumMemberValues,
        ambiguousConstants: context._ambiguousEnumConstants,
      };
      // A default label used only as a scaled index base a stride below a global:
      // respelled against that global, or the label becomes a private static.
      perPluginOptions['index-base-before-object'] = {
        globalAddresses: context.funcPtrArgCasts.globalAddresses,
        globalSizes: context.funcPtrArgCasts.globalSizes,
        globalNamespaces: context.funcPtrArgCasts.globalNamespaces,
        globalTypes: context.funcPtrArgCasts.globalTypes,
        onRewrite: (r: { label: string; target: string; distance: number }) =>
          console.warn(`[index-base] ${funcAddress ?? '???'} ${funcName ?? '<unknown>'}: &${r.label} -> ${r.target} - 0x${r.distance.toString(16)}`),
      };
      perPluginOptions['biased-table-index'] = {
        globalAddresses: context.funcPtrArgCasts.globalAddresses,
        globalSizes: context.funcPtrArgCasts.globalSizes,
        globalElementSizes: context.funcPtrArgCasts.globalElementSizes,
        enumValues: context.funcPtrArgCasts.enumValues,
      };
      perPluginOptions['call-site-override-cast'] = {
        // Only funcdefs the run can declare: the cast spells the typedef by name.
        overrides: (enclosing?.callSiteOverrides ?? [])
          .filter(o => o.funcdef in (context.funcPtrArgCasts.funcdefSignatures ?? {}))
          .map(o => ({ ...o, funcdef: context.funcPtrArgCasts!.autoProtoAliases?.[o.funcdef] ?? o.funcdef })),
        usedTypedefs: overrideCastTypedefs,
        functionNames: declaredCalleeNames(context.funcPtrArgCasts.functionNames),
        globalTypes: context.funcPtrArgCasts.globalTypes,
        fieldTypes: context.funcPtrArgCasts.fieldTypes,
        structFields: context.funcPtrArgCasts.structFields,
        typedefTargets: context.funcPtrArgCasts.typedefTargets,
        functionReturnTypes: context.funcPtrArgCasts.functionReturnTypes,
        enclosingVarTypes,
      };
      perPluginOptions['com-iunknown-call'] = {
        globalTypes: context.funcPtrArgCasts.globalTypes,
        fieldTypes: context.funcPtrArgCasts.fieldTypes,
        structFields: context.funcPtrArgCasts.structFields,
        typedefTargets: context.funcPtrArgCasts.typedefTargets,
        functionReturnTypes: context.funcPtrArgCasts.functionReturnTypes,
        enclosingVarTypes,
      };
      perPluginOptions['array-block-assign'] = {
        globalTypes: context.funcPtrArgCasts.globalTypes,
      };
      perPluginOptions['unprototyped-call-cast'] = {
        globalTypes: context.funcPtrArgCasts.globalTypes,
        fieldTypes: context.funcPtrArgCasts.fieldTypes,
        structFields: context.funcPtrArgCasts.structFields,
        returnTypes: context.funcPtrArgCasts.functionReturnTypes,
        enclosingVarTypes,
      };
      perPluginOptions['indirect-call-cleanup'] = {
        globalTypes: context.funcPtrArgCasts.globalTypes,
        fieldTypes: context.funcPtrArgCasts.fieldTypes,
        structFields: context.funcPtrArgCasts.structFields,
        fieldFuncdefs: context.funcPtrArgCasts.fieldFuncdefs,
        structFieldFuncdefs: context.funcPtrArgCasts.structFieldFuncdefs,
        typedefTargets: context.funcPtrArgCasts.typedefTargets,
        enclosingVarTypes,
      };
      perPluginOptions['union-value-member'] = {
        globalTypes: context.funcPtrArgCasts.globalTypes,
        fieldTypes: context.funcPtrArgCasts.fieldTypes,
        structFields: context.funcPtrArgCasts.structFields,
        typedefTargets: context.funcPtrArgCasts.typedefTargets,
        functionReturnTypes: context.funcPtrArgCasts.functionReturnTypes,
        enclosingVarTypes,
      };
      perPluginOptions['context-register-field'] = {
        globalTypes: context.funcPtrArgCasts.globalTypes,
        fieldTypes: context.funcPtrArgCasts.fieldTypes,
        structFields: context.funcPtrArgCasts.structFields,
        typedefTargets: context.funcPtrArgCasts.typedefTargets,
        functionReturnTypes: context.funcPtrArgCasts.functionReturnTypes,
        enclosingVarTypes,
      };
      perPluginOptions['pointer-word-cast'] = {
        globalTypes: context.funcPtrArgCasts.globalTypes,
        fieldTypes: context.funcPtrArgCasts.fieldTypes,
        structFields: context.funcPtrArgCasts.structFields,
        typedefTargets: context.funcPtrArgCasts.typedefTargets,
        functionReturnTypes: context.funcPtrArgCasts.functionReturnTypes,
        funcdefNames: Object.keys(context.funcPtrArgCasts.funcdefSignatures ?? {}),
        enclosingVarTypes,
        // A size argument (`memset(p, 0, <words>)`) is a pointer-sized slot.
        functionParamTypes: context.funcPtrArgCasts.functionParamTypes,
      };
      perPluginOptions['narrow-cast-through-uintptr'] = {
        globalTypes: context.funcPtrArgCasts.globalTypes,
        fieldTypes: context.funcPtrArgCasts.fieldTypes,
        structFields: context.funcPtrArgCasts.structFields,
        typedefTargets: context.funcPtrArgCasts.typedefTargets,
        functionReturnTypes: context.funcPtrArgCasts.functionReturnTypes,
        funcdefNames: Object.keys(context.funcPtrArgCasts.funcdefSignatures ?? {}),
        enclosingVarTypes,
      };
      perPluginOptions['float-pointer-bitcast'] = {
        globalTypes: context.funcPtrArgCasts.globalTypes,
        fieldTypes: context.funcPtrArgCasts.fieldTypes,
        structFields: context.funcPtrArgCasts.structFields,
        convertingAggregates: context.funcPtrArgCasts.convertingAggregates,
        aggregateSizes: context.funcPtrArgCasts.aggregateSizes,
        typedefTargets: context.funcPtrArgCasts.typedefTargets,
        functionReturnTypes: context.funcPtrArgCasts.functionReturnTypes,
        enclosingVarTypes,
      };
      perPluginOptions['arith-idioms'] = {
        branchLayout: layout,
        globalTypes: context.funcPtrArgCasts.globalTypes,
        fieldTypes: context.funcPtrArgCasts.fieldTypes,
        structFields: context.funcPtrArgCasts.structFields,
        structFieldOffsets: context.funcPtrArgCasts.structFieldOffsets,
        aggregateSizes: context.funcPtrArgCasts.aggregateSizes,
        unionNames: context.funcPtrArgCasts.unionNames,
        typedefTargets: context.funcPtrArgCasts.typedefTargets,
        functionReturnTypes: context.funcPtrArgCasts.functionReturnTypes,
        enclosingVarTypes,
      };
      perPluginOptions['pow2-remainder'] = perPluginOptions['arith-idioms'];
      perPluginOptions['loop-stride-hoist'] = {
        globalTypes: context.funcPtrArgCasts.globalTypes,
        fieldTypes: context.funcPtrArgCasts.fieldTypes,
        structFields: context.funcPtrArgCasts.structFields,
        typedefTargets: context.funcPtrArgCasts.typedefTargets,
        enclosingVarTypes,
      };
      perPluginOptions['pseudo-op-lower'] = {
        stackSlots: enclosing?.stackSlots,
        unionNames: context.funcPtrArgCasts.unionNames,
        structFieldOffsets: context.funcPtrArgCasts.structFieldOffsets,
        aggregateSizes: context.funcPtrArgCasts.aggregateSizes,
        mode: artifactLoweringMode(),
        onArtifact: (r: ArtifactRecord) => reportArtifact(funcName, funcAddress, r),
        globalTypes: context.funcPtrArgCasts.globalTypes,
        structFields: context.funcPtrArgCasts.structFields,
        fieldTypes: context.funcPtrArgCasts.fieldTypes,
        functionReturnTypes: context.funcPtrArgCasts.functionReturnTypes,
        typedefTargets: context.funcPtrArgCasts.typedefTargets,
        enclosingVarTypes,
      };
      perPluginOptions['call-arg-cast'] = {
        functionParamTypes: context.funcPtrArgCasts.functionParamTypes,
        pointerOnlyParamTypes: context.funcPtrArgCasts.pointerOnlyParamTypes,
        functionReturnTypes: context.funcPtrArgCasts.functionReturnTypes,
        functionNames: context.funcPtrArgCasts.functionNames,
        variableNames: context.funcPtrArgCasts.variableNames,
        globalTypes: context.funcPtrArgCasts.globalTypes,
        varArgFunctions: context.funcPtrArgCasts.varArgFunctions,
        funcdefNames: Object.keys(context.funcPtrArgCasts.funcdefSignatures ?? {}),
        fieldTypes: context.funcPtrArgCasts.fieldTypes,
        typedefTargets: context.funcPtrArgCasts.typedefTargets,
        structFields: context.funcPtrArgCasts.structFields,
        funcdefDecls: context.funcPtrArgCasts.funcdefDecls,
        structFieldFuncdefs: context.funcPtrArgCasts.structFieldFuncdefs,
        fieldFuncdefs: context.funcPtrArgCasts.fieldFuncdefs,
        enumTypes: context.funcPtrArgCasts.enumTypes,
        enclosingVarTypes,
      };
    }

    // Comparisons in the form their instructions show. A tie that falls back from the
    // position zip, or leaves decisions untied, is reported.
    // A low-piece store the original wrote whole is a whole store; one it wrote as just
    // the piece stays one (scalar-piece-arithmetic.ts).
    if (accessOrder) {
      perPluginOptions['scalar-piece-arithmetic'] = { accessOrder, enumTypes: context?.funcPtrArgCasts?.enumTypes };
    }
    // A loop-carried value the decompiler merged into a local array element, printed as a
    // store no instruction makes, goes into a local (loop-phi-element-copy.ts).
    if (accessOrder) {
      perPluginOptions['loop-phi-element-copy'] = { accessOrder };
    }
    if (context?.funcPtrArgCasts?.globalElementSizes || accessOrder) {
      perPluginOptions['array-fill-collapse'] = { globalElementSizes: context?.funcPtrArgCasts?.globalElementSizes, accessOrder };
    }
    if (enclosing?.repStringOps?.length) {
      perPluginOptions['rep-string-form'] = {
        ops: enclosing.repStringOps,
        globalSizes: context?.funcPtrArgCasts?.globalSizes,
        globalElementSizes: context?.funcPtrArgCasts?.globalElementSizes,
        structLayouts: context?.funcPtrArgCasts?.structLayouts,
        aggregateSizes: context?.funcPtrArgCasts?.aggregateSizes,
        typedefTargets: context?.funcPtrArgCasts?.typedefTargets,
        thisName: enclosing.thisName,
      };
    }
    // Masks a MOVZX computed, tagged before any pass reshapes the printed `&`.
    if (enclosing?.maskSites) {
      perPluginOptions['zero-extend-site'] = {
        count: enclosing.maskSites.count, sites: enclosing.maskSites.sites,
        onCensus: (c: { tagged: number; zipped: boolean; untied: number }) => {
          if (c.untied) console.warn(`[zero-extend] ${funcAddress ?? '???'} ${funcName ?? '<unknown>'}: ${c.untied} mask fact(s) untied${c.zipped ? '' : ' (positions do not zip)'}`);
        },
      };
    }
    // Operators whose result the decompiler zero-extends, tagged before any pass reshapes them.
    if (enclosing?.zextSites) {
      perPluginOptions['zext-site'] = { counts: enclosing.zextSites.counts, sites: enclosing.zextSites.sites };
    }
    // Divisions the original computes with IDIV, tagged before any pass reshapes them.
    if (enclosing?.signedDivides) {
      perPluginOptions['signed-divide-site'] = { counts: enclosing.signedDivides.counts, sites: enclosing.signedDivides.sites };
    }
    if (enclosing?.truncatingRounds) {
      perPluginOptions['truncating-round-site'] = enclosing.truncatingRounds;
    }
    if (enclosing?.compareForm) {
      perPluginOptions['compare-form'] = {
        sites: enclosing.compareForm.sites,
        decisions: enclosing.compareForm.decisions,
        ...(context?.funcPtrArgCasts ? {
          enumTypes: context.funcPtrArgCasts.enumTypes,
          enumConstantTypes: context.funcPtrArgCasts.enumConstantTypes,
          globalTypes: context.funcPtrArgCasts.globalTypes,
          fieldTypes: context.funcPtrArgCasts.fieldTypes,
          structFields: context.funcPtrArgCasts.structFields,
          typedefTargets: context.funcPtrArgCasts.typedefTargets,
          functionReturnTypes: context.funcPtrArgCasts.functionReturnTypes,
        } : {}),
        enumMemberValues: context?._enumMemberValues,
        // Recorded per unit (enum-lookups.ts): the answer reads enums the body never names.
        zeroEnumMember: zeroEnumMember(context?._enumMemberValues),
        enclosingVarTypes,
        nullGetters: context?.nullGetters,
        onCensus: (c: { tied: number; rewritten: number; untied: number; zipped: boolean }) => {
          if (c.untied > 0) console.warn(`[cmp-form] ${funcAddress ?? '???'} ${funcName ?? '<unknown>'}: untied ${c.untied} of ${c.tied + c.untied}${c.zipped ? '' : ' (comparisons differ from the decompile)'}`);
        },
      };
    }

    perPluginOptions['pseudo-op-lower'] ??= {
      mode: artifactLoweringMode(),
      onArtifact: (r: ArtifactRecord) => reportArtifact(funcName, funcAddress, r),
      enclosingVarTypes,
    };

    if (enclosing?.thisName) {
      perPluginOptions['this-param-rewrite'] = { thisName: enclosing.thisName };
    }

    // A free function's `this` is its untyped ECX argument, not an instance of a class
    // that declares `vmethod_N`; only a converted method has one. A receiver whose
    // declared type carries a typed vtable is called through it; the tables are
    // shared, the receiver types are this body's own.
    if (!currentFunction) {
      const dispatch = context?.funcPtrArgCasts?.vtableDispatch;
      perPluginOptions['vtable-calls'] = dispatch && Object.keys(dispatch.classes).length > 0
        ? {
          thisIsClassInstance: false,
          dispatch: {
            classes: dispatch.classes,
            vtables: dispatch.vtables,
            // Ghidra's `this` is still spelled `this` when this pass runs; the
            // parameter list already carries it under the name the signature gives it.
            receiverTypes: enclosing?.thisName && enclosingVarTypes[enclosing.thisName]
              ? { ...enclosingVarTypes, this: enclosingVarTypes[enclosing.thisName] }
              : enclosingVarTypes,
            globalTypes: context?.funcPtrArgCasts?.globalTypes,
          },
        }
        : VTABLE_CALLS_FREE_FUNCTION;
    }

    if (enclosing?.registerAliases && Object.keys(enclosing.registerAliases).length > 0) {
      perPluginOptions['register-alias-param'] = { aliases: enclosing.registerAliases };
    }

    if (enclosing?.stackSlots && enclosing.stackSlots.length > 0) {
      perPluginOptions['stack-frame-address'] = {
        slots: enclosing.stackSlots,
        globalAddresses: context.funcPtrArgCasts?.globalAddresses,
      };
      // The same frame, read for a different question: which locals the original
      // kept as ONE object on the stack, addressed through the first slot.
      // A call-argument escape groups only when the callee reaches past the local.
      const reach = context?.funcPtrArgCasts?.paramReach;
      // A struct local joins a run at the size and alignment its declaration has.
      const aggregateLayouts = context?.funcPtrArgCasts?.aggregateLayouts;
      perPluginOptions['frame-group-locals'] = {
        slots: enclosing.stackSlots,
        ...(reach ? {
          argReach: (callee: string, index: number, argCount: number) => reach.argReach(callee, index, argCount),
          computedArgReach: (callee: Expression, index: number, argCount: number) => reach.argReachThrough(callee, index, argCount),
        } : {}),
        ...(aggregateLayouts ? { aggregateLayout: (name: string) => aggregateLayouts[name] ?? null } : {}),
        ...(process.env.GHIDRA_FRAME_GROUP_REPORT_DIR
          ? { onEscape: (e: object) => frameGroupReport({ fn: funcAddress, name: funcName, ...e }) }
          : {}),
        // A run cut inside the object its seed stands for leaves the rest of the
        // object a free local. Only a known reach that stops before the cut is quiet.
        onTruncated: (e: RunTruncation) => {
          if (e.reachEnd !== null && e.reachEnd <= e.at) return;
          console.warn(`[frame-group] ${funcAddress ?? '???'} ${funcName ?? '<unknown>'}: run from ${e.seed} cut at ${e.local}${e.typeName ? ` (${e.typeName})` : ''} (+${e.at}, ${e.why}), reach ${e.reachEnd === null ? 'unknown' : `+${e.reachEnd}`}${e.grouped ? '' : ', not grouped'}`);
          frameGroupReport({ fn: funcAddress, name: funcName, kind: 'truncated', ...e });
        },
      };
    }

    const shadowedTypes = shadowedTypeQualifyOptions(context);
    if (shadowedTypes) {
      perPluginOptions['shadowed-type-qualify'] = shadowedTypes;
    }

    // An EH3/EH4 __try frame: spelled with the D2_SEH macros when the instructions prove
    // its filter and handler, reported otherwise.
    if (enclosing?.sehLowering) {
      const seh: SehLoweringDecision = enclosing.sehLowering;
      if ('scopes' in seh) {
        perPluginOptions['seh-lowering'] = {
          sehScopes: seh.scopes,
          onRefusal: (reason: string) => console.warn(`[seh] ${funcAddress ?? '???'} ${funcName ?? '<unknown>'}: frame left as printed: ${reason}`),
        };
      } else {
        console.warn(`[seh] ${funcAddress ?? '???'} ${funcName ?? '<unknown>'}: frame left as printed: ${seh.reason}`);
      }
    }

    // goto-cleanup reads the enclosing return type off the AST. It is the real one
    // whenever the wrapper carries a signature; a caller that parses a bare body
    // without one still has to say so, or a fabricated bare `return;` at the tail
    // of a non-void function would drop the value the caller reads.
    // `functionAddress` only attributes the pass's reported events (GHIDRA_GOTO_REPORT_DIR).
    // Labels Ghidra prints under a name are spelled as its default labels while the goto
    // passes run, and get the name back after (label-canonical.ts): a name is not structure.
    // Arm order from the original's addresses: `early-return` makes a guard only where the
    // binary has one, `branch-layout` reorders arms the layout contradicts, `case-layout`
    // prints a jump-table switch's cases in the order of their bodies, and `comma-expand`
    // nests an `||` guard with a side effect where its return lies after the rest;
    // `rotated-for-loop` keeps the rotated form of a loop whose computed bound the original
    // computes once for the guard and the test. Without the
    // facts (an older snapshot) early-return keeps its unconditional behaviour.
    // Byte matching over readability (GHIDRA_EARLY_RETURN_KEEP_NEST=1): early-return keeps
    // Ghidra's nest wherever the layout cannot decide, instead of making a guard.
    if (process.env.GHIDRA_EARLY_RETURN_KEEP_NEST === '1') {
      perPluginOptions['early-return'] = { ...(perPluginOptions['early-return'] as object | undefined), keepNestWhenUndecided: true };
    }
    if (layout) {
      perPluginOptions['early-return'] = { ...(perPluginOptions['early-return'] as object | undefined), branchLayout: layout };
      perPluginOptions['rotated-for-loop'] = { ...(perPluginOptions['rotated-for-loop'] as object | undefined), branchLayout: layout };
      perPluginOptions['branch-layout'] = {
        branchLayout: layout,
        haltLines: enclosing?.haltLines?.halts,
        functionAddress: funcAddress,
        enumTypes: context?.funcPtrArgCasts?.enumTypes,
        nullGetters: context?.nullGetters,
        enumValues: context?.nullGetterEnums,
        ...(process.env.GHIDRA_BRANCH_LAYOUT_REPORT ? {
          onSite: (e: { rule: string; line: number; why?: string }) =>
            console.warn(`[branch-layout] ${funcAddress ?? '???'} ${funcName ?? '<unknown>'}: ${e.rule} at line ${e.line}${e.why ? ` (${e.why})` : ''}`),
        } : {}),
      };
      perPluginOptions['case-layout'] = {
        branchLayout: layout,
        jumpTables: enclosing?.jumpTables,
        enumValues: context?.funcPtrArgCasts?.enumValues,
        ...(process.env.GHIDRA_BRANCH_LAYOUT_REPORT ? {
          onSite: (e: { rule: string; line: number; groups?: number; why?: string }) =>
            console.warn(`[case-layout] ${funcAddress ?? '???'} ${funcName ?? '<unknown>'}: ${e.rule === 'order' ? `${e.groups ?? '?'} groups ordered` : `left: ${e.why}`} at line ${e.line}`),
        } : {}),
      };
      // Storm's parameter checks set ERROR_INVALID_PARAMETER through SErrSetLastError; where the
      // original evaluated them as one mask chain they go back into a check block.
      if ((enclosing?.ghidraNamespaceSegments ?? enclosing?.namespaceSegments)?.[0] === 'Storm') {
        perPluginOptions['param-check-block'] = {
          branchLayout: layout,
          errorSetter: 'SErrSetLastError',
          errorCode: 0x57,
          // A check that reads through a pointer is taken where the original materialised it.
          compareSites: enclosing?.compareSites,
          entry: funcAddress,
          ...(process.env.GHIDRA_BRANCH_LAYOUT_REPORT ? {
            onSite: (e: { line: number; checks: number; form: string }) =>
              console.warn(`[param-check] ${funcAddress ?? '???'} ${funcName ?? '<unknown>'}: ${e.checks} check${e.checks === 1 ? '' : 's'} (${e.form}) at line ${e.line}`),
            onLeft: (e: { line: number; why: string }) =>
              console.warn(`[param-check] ${funcAddress ?? '???'} ${funcName ?? '<unknown>'}: left at line ${e.line} (${e.why})`),
          } : {}),
        };
      }
      if (enclosing?.jumpTables) {
        perPluginOptions['jump-table-case'] = {
          branchLayout: layout,
          jumpTables: enclosing.jumpTables,
          onSite: (e: { rule: string; line: number; value?: number; why?: string }) =>
            console.warn(`[jump-table-case] ${funcAddress ?? '???'} ${funcName ?? '<unknown>'}: ${e.rule === 'case' ? `case ${e.value} restored` : `left: ${e.why}`} at line ${e.line}`),
        };
      }
      perPluginOptions['comma-expand'] = { ...(perPluginOptions['comma-expand'] as object | undefined), branchLayout: layout };
      // A call taking a constant chosen per arm goes back into each arm where the original
      // pushes it per arm and jumps to the call the arms share.
      if (layout.pushes) {
        perPluginOptions['arm-constant-call'] = {
          branchLayout: layout,
          callOrder,
          enumValues: context?.nullGetterEnums,
          globalNames: addressConstantNames(context),
          onSite: (e: { line: number; locals: string[]; arms: number; statements: number }) =>
            console.warn(`[arm-call] ${funcAddress ?? '???'} ${funcName ?? '<unknown>'}: ${e.locals.join(', ')} into ${e.arms} arms (${e.statements} statement${e.statements === 1 ? '' : 's'}) at line ${e.line}`),
        };
      }
      // A record getter whose range tests and null test were split apart is written back
      // as one conditional pointer where the original left them through one block.
      perPluginOptions['record-getter-split'] = {
        branchLayout: layout,
        functionReturnTypes: context?.funcPtrArgCasts?.functionReturnTypes,
        globalTypes: context?.funcPtrArgCasts?.globalTypes,
        typedefTargets: context?.funcPtrArgCasts?.typedefTargets,
        structFields: context?.funcPtrArgCasts?.structFields,
        fieldTypes: context?.funcPtrArgCasts?.fieldTypes,
        enclosingVarTypes,
        shadowedTypeNames: shadowedTypeQualifyOptions(context)?.shadowedTypeNames,
        onSite: (e: { line: number; name: string; form: string; tests: number }) =>
          console.warn(`[record-split] ${funcAddress ?? '???'} ${funcName ?? '<unknown>'}: ${e.name} (${e.form}, ${e.tests} test${e.tests === 1 ? '' : 's'}) on line ${e.line}`),
      };
      // A flag bit the original ANDs in a register reads through a null-guarded getter
      // (flag-bit-getter.ts), defined ahead of the function like the accessor twins; not in a
      // header inline, whose body the module pass may publish without what precedes it.
      if (!enclosing?.inlineHost) perPluginOptions['flag-bit-getter'] = {
        branchLayout: layout,
        onPrefix: (d: string) => { if (!flagPrefix.includes(d)) flagPrefix.push(d); },
        ...(process.env.GHIDRA_BRANCH_LAYOUT_REPORT ? {
          onSite: (e: { line: number; getter: string }) =>
            console.warn(`[flag-bit] ${funcAddress ?? '???'} ${funcName ?? '<unknown>'}: ${e.getter} on line ${e.line}`),
        } : {}),
      };
      // A trailing arm's copy of the final return whose constant VC8 hoisted above the test
      // (hoisted-return-drop.ts).
      perPluginOptions['hoisted-return-drop'] = {
        branchLayout: layout,
        onSite: (e: { line: number }) =>
          console.warn(`[hoisted-return] ${funcAddress ?? '???'} ${funcName ?? '<unknown>'}: dropped at line ${e.line}`),
      };
      // A zero return whose copy moves a register into EAX: the join VC8 tail-duplicated
      // (join-constant-return.ts).
      perPluginOptions['join-constant-return'] = {
        branchLayout: layout,
        onSite: (e: { line: number; form: string }) =>
          console.warn(`[join-return] ${funcAddress ?? '???'} ${funcName ?? '<unknown>'}: ${e.form} at line ${e.line}`),
      };
      // A case ending in the return after its switch, one copy in the original (case-return-break.ts).
      perPluginOptions['case-return-break'] = {
        branchLayout: layout,
        onSite: (e: { line: number }) =>
          console.warn(`[case-break] ${funcAddress ?? '???'} ${funcName ?? '<unknown>'}: at line ${e.line}`),
      };
      // A walk to the last node whose original re-tests the copied pointer (link-retest-for.ts).
      perPluginOptions['link-retest-for'] = {
        branchLayout: layout,
        onSite: (e: { line: number; form: string; pointer: string }) =>
          console.warn(`[link-retest] ${funcAddress ?? '???'} ${funcName ?? '<unknown>'}: ${e.form} on ${e.pointer} at line ${e.line}`),
      };
      // A TSList::Next whose two returns VC8 tail-duplicated from one link pick (link-select-tail.ts).
      perPluginOptions['link-select-tail'] = {
        branchLayout: layout,
        onSite: (e: { line: number; form: string }) =>
          console.warn(`[link-select] ${funcAddress ?? '???'} ${funcName ?? '<unknown>'}: ${e.form} on line ${e.line}`),
      };
      // A null guard before a record lookup through the pointer goes into the lookup's
      // condition where the original leaves both through one exit (record-null-fold.ts).
      perPluginOptions['record-null-fold'] = {
        branchLayout: layout,
        onSite: (e: { line: number; pointer: string; record: string }) =>
          console.warn(`[record-null] ${funcAddress ?? '???'} ${funcName ?? '<unknown>'}: ${e.pointer} into ${e.record} on line ${e.line}`),
      };
    }
    // A pointer scan's difference from its start is the string's length (strlen-difference.ts):
    // the comparison's row says whether the original compared it with 1.
    if (enclosing?.compareSites) {
      perPluginOptions['narrow-compare-widen'] = {
        compareSites: enclosing.compareSites,
        onSite: (e: { name: string; from: string; to: string }) =>
          console.warn(`[narrow-compare-widen] ${funcAddress ?? '???'} ${funcName ?? '<unknown>'}: ${e.name} ${e.from} -> ${e.to}`),
      };
    }
    perPluginOptions['strlen-difference'] = {
      compareSites: enclosing?.compareSites,
      functionParamTypes: context?.funcPtrArgCasts?.functionParamTypes,
      varArgFunctions: context?.funcPtrArgCasts?.varArgFunctions,
      globalTypes: context?.funcPtrArgCasts?.globalTypes,
      typedefTargets: context?.funcPtrArgCasts?.typedefTargets,
      structFields: context?.funcPtrArgCasts?.structFields,
      enclosingVarTypes,
    };
    // A materialised comparison spelled as VC8 compiles the original's setcc or neg/sbb
    // (bool-select-form.ts): the rows give each comparison's flag reader, the decompile the
    // neg/sbb selects the generator folds.
    if (enclosing?.compareSites) {
      perPluginOptions['bool-select-form'] = { compareSites: enclosing.compareSites, decompile: decompiled };
      // A value-position comparison the original branched on (compare-branch-form.ts): the
      // rows give where the decompiler printed it and how the original read its flags.
      perPluginOptions['compare-branch-form'] = {
        compareSites: enclosing.compareSites,
        onSite: (e: { kind: string; text: string }) =>
          console.warn(`[compare-branch-form] ${funcAddress ?? '???'} ${funcName ?? '<unknown>'}: ${e.kind} ${e.text}`),
      };
      // A comparison the original computed as a value: one compare printed as several tests
      // goes into one local, a mask it made with SBB into a select (compare-value-form.ts).
      perPluginOptions['compare-value-form'] = {
        compareSites: enclosing.compareSites,
        onSite: (e: { kind: string; text: string }) =>
          console.warn(`[compare-value-form] ${funcAddress ?? '???'} ${funcName ?? '<unknown>'}: ${e.kind} ${e.text}`),
      };
    }
    // Two stores of one lvalue whose constant the original stores from the register of a
    // merged value become one store of a select (register-store-select.ts).
    // A store the original addresses off the register holding a local's `&E` goes through
    // the local (held-address-member.ts).
    const storeBases = funcBodyMatch && funcBodyMatch.index !== undefined
      ? storeBaseLines(enclosing?.storeBases, decompiled, funcBodyMatch.index + funcBodyMatch[0].indexOf('{'), body, preprocessedBody, wrapperPrefix)
      : undefined;
    if (storeBases) {
      // A list walk whose cursor the original reloads through itself steps first (step-first-walk.ts).
      perPluginOptions['step-first-walk'] = {
        storeBases,
        onSite: (e: { cursor: string; node: string }) =>
          console.warn(`[step-first-walk] ${funcAddress ?? '???'} ${funcName ?? '<unknown>'}: ${e.cursor} steps before ${e.node}`),
      };
      perPluginOptions['held-address-member'] = {
        storeBases,
        accessOrder,
        onSite: (e: { function: string; name: string; uses: number }) =>
          console.warn(`[held-address] ${funcAddress ?? '???'} ${funcName ?? '<unknown>'}: ${e.uses} through ${e.name}`),
      };
    }

    // A multiply the original shifted, a sum it nested, a CONCAT it never truncated (arith-sites.ts).
    if (arith) {
      const report = (e: { line: number; rule: string }) =>
        console.warn(`[arith-sites] ${funcAddress ?? '???'} ${funcName ?? '<unknown>'}: ${e.rule} at line ${e.line}`);
      // The operand's declared type decides whether the shift is defined (redivivus#511).
      const types = context?.funcPtrArgCasts;
      perPluginOptions['shift-multiply'] = {
        arith, onSite: report,
        globalTypes: types?.globalTypes, fieldTypes: types?.fieldTypes,
        structFields: types?.structFields, typedefTargets: types?.typedefTargets,
      };
      perPluginOptions['add-nesting'] = { arith, onSite: report };
      perPluginOptions['concat-widen'] = { arith, onSite: report };
    }

    // A shift pair, multiply pair or byte swap the original performs with rotates (rotate-intrinsic.ts).
    if (rotates) {
      const t = context?.funcPtrArgCasts;
      perPluginOptions['rotate-intrinsic'] = {
        rotates,
        ...(t ? {
          globalTypes: t.globalTypes,
          fieldTypes: t.fieldTypes,
          structFields: t.structFields,
          typedefTargets: t.typedefTargets,
          functionReturnTypes: t.functionReturnTypes,
          enclosingVarTypes,
        } : {}),
        onSite: (e: { line: number; spelling: string }) =>
          console.warn(`[rotate] ${funcAddress ?? '???'} ${funcName ?? '<unknown>'}: ${e.spelling} on line ${e.line}`),
      };
    }

    // A global a same-named parameter or local hides is spelled `::name` (local-shadowed-global.ts).
    if (shadowedGlobals) {
      perPluginOptions['local-shadowed-global'] = {
        shadowedGlobals,
        onSite: (e: { line: number; name: string; ord: number }) =>
          console.warn(`[shadowed-global] ${funcAddress ?? '???'} ${funcName ?? '<unknown>'}: ${e.name} #${e.ord} on line ${e.line} is the global`),
      };
    }

    // A call result the original divides at once is divided in its assignment (call-result-divide.ts).
    if (divides) {
      perPluginOptions['call-result-divide'] = {
        divides,
        onSite: (e: { line: number; name: string; k: number }) =>
          console.warn(`[call-divide] ${funcAddress ?? '???'} ${funcName ?? '<unknown>'}: ${e.name} / ${e.k} on line ${e.line}`),
      };
    }

    if (enclosing?.registerStores) {
      perPluginOptions['register-store-select'] = {
        registerStores: enclosing.registerStores,
        structFields: context?.funcPtrArgCasts?.structFields,
        typedefTargets: context?.funcPtrArgCasts?.typedefTargets,
      };
    }
    if (enclosing?.registerStores || enclosing?.zeroStores) {
      // Zero stores to every member of *P that the original makes from one zeroed register
      // are the inlined memset; so is a clear printed in pieces, evidenced by those stores or
      // a local's zero-store facts (pointee-clear-memset.ts).
      perPluginOptions['pointee-clear-memset'] = {
        registerStores: enclosing.registerStores,
        zeroStores: enclosing.zeroStores,
        structLayouts: context?.funcPtrArgCasts?.structLayouts,
        aggregateSizes: context?.funcPtrArgCasts?.aggregateSizes,
        typedefTargets: context?.funcPtrArgCasts?.typedefTargets,
        onSite: (e: { pointer: string; type: string; members: number; partial?: boolean }) =>
          console.warn(`[clear-memset] ${funcAddress ?? '???'} ${funcName ?? '<unknown>'}: ${e.pointer} (${e.type}, ${e.members} ${e.partial ? 'pieces, partial' : 'members'})`),
      };
    }
    // A temporary goes back into the argument list where the original evaluated the
    // arguments right of it first (nest-call.ts); without the facts nothing changes.
    perPluginOptions['in-place-operand'] = {
      onSite: (e: { variable: string; operator: string; form: string }) =>
        console.warn(`[in-place] ${funcAddress ?? '???'} ${funcName ?? '<unknown>'}: ${e.variable} ${e.operator}= (${e.form})`),
    };
    if (callOrder) {
      perPluginOptions['nest-call'] = {
        callOrder,
        functionReturnTypes: context?.funcPtrArgCasts?.functionReturnTypes,
        functionParamTypes: context?.funcPtrArgCasts?.functionParamTypes,
        globalTypes: context?.funcPtrArgCasts?.globalTypes,
        varArgFunctions: context?.funcPtrArgCasts?.varArgFunctions,
        enumConstants: context?.funcPtrArgCasts?.enumConstantNames,
        writeEffects: context?.funcPtrArgCasts?.writeEffects,
        typedefTargets: context?.funcPtrArgCasts?.typedefTargets,
        aggregates: nestCallAggregates(context?.funcPtrArgCasts),
        enclosingSegments: enclosing?.ghidraNamespaceSegments ?? enclosing?.namespaceSegments,
        onSite: (e: { line: number; temps: number }) =>
          console.warn(`[nest] ${funcAddress ?? '???'} ${funcName ?? '<unknown>'}: ${e.temps} temporar${e.temps === 1 ? 'y' : 'ies'} into the call on line ${e.line}`),
      };
    }

    // A getter the callers expanded in place calls its forced-inline twin (getter-twin.ts).
    if (context?.getterTwins && context.getterTwins.length > 0) {
      perPluginOptions['getter-twin'] = {
        twins: context.getterTwins,
        branchLayout: layout ?? null,
        onSite: (e: { call: string; held: string | null }) =>
          console.warn(`[getter-twin] ${funcAddress ?? '???'} ${funcName ?? '<unknown>'}: ${e.call}${e.held ? ` (held in ${e.held})` : ''}`),
      };
    }

    // A header inline the callers expanded in place calls its forced-inline twin (host-twin-fold.ts).
    if (context?.hostTwins && context.hostTwins.length > 0) {
      perPluginOptions['host-twin-fold'] = {
        twins: context.hostTwins,
        enumValues: context.funcPtrArgCasts?.enumValues,
        typedefTargets: context.funcPtrArgCasts?.typedefTargets,
        globalTypes: context.funcPtrArgCasts?.globalTypes,
        fieldTypes: context.funcPtrArgCasts?.fieldTypes,
        structFields: context.funcPtrArgCasts?.structFields,
        functionReturnTypes: context.funcPtrArgCasts?.functionReturnTypes,
        enclosingVarTypes,
        onSite: (e: { call: string; arg: string; form: string }) =>
          console.warn(`[host-twin] ${funcAddress ?? '???'} ${funcName ?? '<unknown>'}: ${e.form} ${e.call}(${e.arg})`),
        onReject: process.env.D2_HOST_TWIN_DEBUG
          ? (e: { call: string; why: string }) => console.warn(`[host-twin] ${funcAddress ?? '???'} left ${e.call}: ${e.why}`)
          : undefined,
      };
    }

    // A call the original made and VC8 inlined is written back where the decompiler
    // printed the callee's body (inlined-call-restore.ts, codegen/inlined-calls.ts).
    const inlinedCallees = funcAddress ? context?.inlinedCalls?.calleesBySite.get(fileStaticKey(funcAddress)) : undefined;
    if (inlinedCallees && context?.inlinedCalls) {
      perPluginOptions['inlined-call-restore'] = {
        callees: inlinedCallees,
        ...context.inlinedCalls.tables,
        // The plan admitted a callee whose body names only its parameters where its site
        // is the one copy in the unit, and lists only the callees planned for this site.
        unanchored: true,
        onSite: (e: { line: number; callee: string; form: string }) =>
          console.warn(`[inlined-call] ${funcAddress} ${funcName ?? '<unknown>'}: ${e.callee} (${e.form}) on line ${e.line}`),
      };
    }

    // The guarded form, once the halts are folded (guarded-call-restore.ts): the call is
    // spelled as the namespace strip has spelled the body's other references by then.
    const guarded = context?.guardedCalls;
    const guardedCallees = funcAddress ? guarded?.calleesBySite.get(fileStaticKey(funcAddress)) : undefined;
    if (guarded && (guardedCallees || guarded.probe)) {
      perPluginOptions['guarded-call-restore'] = {
        callees: guardedCallees ?? [],
        ...guarded.tables,
        capture: guarded.probe?.capture,
        spellCall: (call: CallExpr) => {
          const strip = perPluginOptions['enclosing-namespace-strip'];
          return strip ? enclosingNamespaceStripPlugin.createTransformer(strip as Record<string, unknown>)(call) as Expression : call;
        },
        onSite: guarded.probe?.onSite ?? ((e: GuardedCallSite) =>
          console.warn(`[guarded-call] ${funcAddress} ${funcName ?? '<unknown>'}: ${e.callee} (${e.form}) on line ${e.line}`)),
      };
    }

    // An inlined record getter's guard gets its pointer local back, and the reads after
    // it go through it (record-getter-guard.ts). Needs only the declarations.
    perPluginOptions['record-getter-guard'] = {
      functionReturnTypes: context?.funcPtrArgCasts?.functionReturnTypes,
      globalTypes: context?.funcPtrArgCasts?.globalTypes,
      typedefTargets: context?.funcPtrArgCasts?.typedefTargets,
      structFields: context?.funcPtrArgCasts?.structFields,
      fieldTypes: context?.funcPtrArgCasts?.fieldTypes,
      enclosingVarTypes,
      shadowedTypeNames: shadowedTypeQualifyOptions(context)?.shadowedTypeNames,
      onSite: (e: { line: number; name: string; reads: number; negated: boolean }) =>
        console.warn(`[record-guard] ${funcAddress ?? '???'} ${funcName ?? '<unknown>'}: ${e.name} on line ${e.line}, ${e.reads} read${e.reads === 1 ? '' : 's'}${e.negated ? ' (after the guard)' : ''}`),
    };

    // A field-pointer temporary goes: the field updated in place, or the record held and
    // the field addressed at each use (field-pointer-fold.ts). The declarations, and the
    // lines' offsets to see the original reload the record after an update.
    perPluginOptions['field-pointer-fold'] = {
      branchLayout: layout ?? null,
      functionReturnTypes: context?.funcPtrArgCasts?.functionReturnTypes,
      globalTypes: context?.funcPtrArgCasts?.globalTypes,
      typedefTargets: context?.funcPtrArgCasts?.typedefTargets,
      structFields: context?.funcPtrArgCasts?.structFields,
      fieldTypes: context?.funcPtrArgCasts?.fieldTypes,
      enclosingVarTypes,
      shadowedTypeNames: shadowedTypeQualifyOptions(context)?.shadowedTypeNames,
      ...(process.env.GHIDRA_FIELD_POINTER_REPORT ? {
        onSite: (e: { rule: string; line: number; name: string; why?: string; reloaded?: boolean }) =>
          console.warn(`[field-pointer] ${funcAddress ?? '???'} ${funcName ?? '<unknown>'}: ${e.rule} ${e.name} on line ${e.line}${e.why ? ` left: ${e.why}` : e.reloaded ? ' folded (record reloaded)' : ' folded'}`),
      } : {}),
    };

    // A call result shifted at every read is shifted once where it is stored (shift-def.ts);
    // the callee's return type says whether the value needs its local's type first.
    perPluginOptions['shift-def'] = {
      functionReturnTypes: context?.funcPtrArgCasts?.functionReturnTypes,
      onSite: (e: { line: number; name: string; shift: number; reads: number }) =>
        console.warn(`[shift-def] ${funcAddress ?? '???'} ${funcName ?? '<unknown>'}: ${e.name} >> ${e.shift} (${e.reads} reads) on line ${e.line}`),
    };

    // A call argument the original loaded into its own base register gets a local
    // (base-register-load.ts); independent stores go in the original's instruction order
    // (store-order.ts). Without the facts nothing changes.
    if (accessOrder) {
      const tables = {
        functionReturnTypes: context?.funcPtrArgCasts?.functionReturnTypes,
        globalTypes: context?.funcPtrArgCasts?.globalTypes,
        typedefTargets: context?.funcPtrArgCasts?.typedefTargets,
        structFields: context?.funcPtrArgCasts?.structFields,
        fieldTypes: context?.funcPtrArgCasts?.fieldTypes,
        enclosingVarTypes,
      };
      perPluginOptions['base-register-load'] = {
        accessOrder,
        ...tables,
        shadowedTypeNames: shadowedTypeQualifyOptions(context)?.shadowedTypeNames,
        enclosingSegments: enclosing?.ghidraNamespaceSegments ?? enclosing?.namespaceSegments,
        onSite: (e: { line: number; name: string; folded: boolean }) =>
          console.warn(`[base-load] ${funcAddress ?? '???'} ${funcName ?? '<unknown>'}: ${e.name} on line ${e.line}${e.folded ? ' (folded)' : ''}`),
      };
      perPluginOptions['store-order'] = {
        accessOrder,
        ...tables,
        structLayouts: context?.funcPtrArgCasts?.structLayouts,
        onSite: (e: { line: number; kind: string; count: number }) =>
          console.warn(`[store-order] ${funcAddress ?? '???'} ${funcName ?? '<unknown>'}: ${e.kind} ${e.count} on line ${e.line}`),
      };
    }

    // Each way into a shared halt gets the line its own PUSH chose (halt-site-fold.ts); a
    // stack probe's return address stored into a local is dropped (probe-return-store.ts).
    if (enclosing?.haltLines) {
      const facts = enclosing.haltLines;
      perPluginOptions['halt-site-fold'] = {
        haltLines: facts.halts,
        branchLayout: layout,
        onRepair: (e: { entries: number; lines: number[]; refused?: string }) => e.refused
          ? console.warn(`[halt-lines] ${funcAddress ?? '???'} ${funcName ?? '<unknown>'}: left as printed: ${e.refused}`)
          : console.warn(`[halt-lines] ${funcAddress ?? '???'} ${funcName ?? '<unknown>'}: ${e.entries} way${e.entries === 1 ? '' : 's'} given line ${e.lines.map(l => '0x' + l.toString(16)).join(', ')}`),
      };
      if (facts.probeReturns && facts.probeReturns.length > 0) {
        perPluginOptions['probe-return-store'] = {
          returnAddresses: facts.probeReturns,
          onSite: (e: { value: number; kept?: string }) => console.warn(
            `[probe-return] ${funcAddress ?? '???'} ${funcName ?? '<unknown>'}: 0x${e.value.toString(16)} ${e.kept ? `kept: ${e.kept}` : 'dropped'}`),
        };
      }
    }

    perPluginOptions['goto-label-canonical'] = { labelFlow: enclosing?.labelFlow };
    perPluginOptions['goto-label-restore'] = { labelFlow: enclosing?.labelFlow };
    perPluginOptions['goto-cleanup'] = {
      ...(sig ? {} : { enclosingReturnsVoid: enclosing?.returnsVoid === true }),
      functionAddress: funcAddress,
      // Instruction evidence for the copy policy's E6 rule (copy-policy.ts); absent in a
      // snapshot that predates the field, which leaves E6 without A1/A3.
      labelFlow: enclosing?.labelFlow,
    };

    // `x = nullptr` / `return nullptr` where an integer is meant does not compile
    // ("cannot convert nullptr_t to uint32_t"); `0` is valid for both pointers and
    // integers. The return form is only safe once the return type is known not to
    // be a pointer, which only the caller can say.
    perPluginOptions['nullptr-cleanup'] = {
      globalTypes: context?.funcPtrArgCasts?.globalTypes,
      zeroForAssignedNullptr: true,
      zeroForReturnedNullptr: enclosing?.returnsNonPointer === true,
    };

    // Inside a namespace block the enclosing scopes are already open, so the
    // callee's full path is redundant — but only where the shortened form still
    // resolves to the same entity. Segments come from the resolution.
    const enclosingSegments = enclosing?.namespaceSegments;
    if (enclosingSegments && enclosingSegments.length > 0) {
      perPluginOptions['enclosing-namespace-strip'] = {
        enclosingSegments: [...enclosingSegments],
        knownNamespaces: context?.knownNamespaces ? [...context.knownNamespaces] : undefined,
        // Leaf names the program gives to more than one function. Stripping to such a
        // bare name hands the choice to C++ inner-scope lookup, and RoomTile::InitGridCells
        // then called itself instead of D2Common::Drlg::InitGridCells - unbounded
        // recursion and a stack overflow on the Act 1 path.
        // Data symbols collide the same way functions do: `vftable` exists under several
        // classes, and a stripped D2Client::UIWidget::vftable bound to another class's
        // table - a type error at best, the wrong table at worst.
        ambiguousLeafNames: [...new Set([
          ...(context?.funcPtrArgCasts?.overloadedFunctionNames ?? []),
          ...(context?.funcPtrArgCasts?.ambiguousGlobalNames ?? []),
        ])].filter(n => !n.includes('::')),
      };
    }

    // Ghidra hangs a class's members under a namespace named after the class;
    // the emitter puts them in the parent. The reference side has to agree, and
    // it is decided on the name node.
    //
    // The same pass carries the external-import undecoration, so a call site and
    // the declaration in d2_platform.h always spell the import the same way.
    // Unconditional: it is the declaration table's own rule, not a property of
    // this unit.
    const collisionTypeNames = context?._namespaceCollisionTypeNames;
    const keptTypeQualifiedNames = context?._keptTypeQualifiedNames;
    // The data this function's static block declares (globals-header.ts,
    // generateStaticLocalsBlock): a reference Ghidra qualified by the datum's own
    // namespace must name the static local, not a namespace that no longer holds it.
    let functionStaticLocals: Record<string, string> | undefined;
    for (const g of context?.analyzedGlobals ?? []) {
      if (g.scope !== 'static-local' || g.ownerFunction !== funcName) continue;
      const segments = namespaceResolution().of(g).ghidraSegments;
      if (segments.length > 0) (functionStaticLocals ??= {})[g.name] = segments[segments.length - 1];
    }
    perPluginOptions['qualified-name-cleanup'] = {
      importRenames: EXTERNAL_IMPORT_REFERENCE_RENAMES,
      ...(collisionTypeNames && collisionTypeNames.length > 0
        ? { typeQualifierNames: collisionTypeNames }
        : {}),
      ...(keptTypeQualifiedNames && keptTypeQualifiedNames.length > 0
        ? { keepTypeQualifierOf: keptTypeQualifiedNames }
        : {}),
      ...(context?._rootClassQualifiers && context._rootClassQualifiers.length > 0
        ? { rootClassQualifiers: context._rootClassQualifiers, rootClassScope: ROOT_CLASS_SCOPE }
        : {}),
      ...(functionStaticLocals ? { functionStaticLocals } : {}),
    };

    // Which pointee types have members. Without it `struct-field` reads a Win32
    // pointer typedef as a struct and writes `((HANDLE*)p)->field_10`, which
    // Ghidra never said and nothing declares.
    const structFieldOptions = structFieldPluginOptions();
    if (structFieldOptions) perPluginOptions['struct-field'] = structFieldOptions;

    // A base class the tree declares for real (templates/bases.ts): bodies read
    // the inherited member, not Ghidra's `super_` component of it.
    const bases = templateRegistry()?.bases();
    if (bases && bases.componentNames.length > 0) {
      perPluginOptions['base-class-access'] = {
        baseComponents: bases.componentNames,
        hiddenMembers: bases.hiddenMembers,
        bases: bases.bases,
        globalTypes: context?.funcPtrArgCasts?.globalTypes,
        structFields: context?.funcPtrArgCasts?.structFields,
        fieldTypes: context?.funcPtrArgCasts?.fieldTypes,
        functionReturnTypes: context?.funcPtrArgCasts?.functionReturnTypes,
        typedefTargets: context?.funcPtrArgCasts?.typedefTargets,
        enclosingVarTypes,
      };
    }

    // A non-static member of a class the tree defines is called on its object
    // (templates/members.ts); inside one, the receiver is `this`.
    const members = templateRegistry()?.members();
    if (members && Object.keys(members.instanceMembers).length > 0) {
      perPluginOptions['member-call'] = {
        instanceMembers: members.instanceMembers,
        declaredNames: bases?.declaredNames,
        bases: bases?.bases,
        receiver: enclosing?.receiver,
        globalTypes: context?.funcPtrArgCasts?.globalTypes,
        structFields: context?.funcPtrArgCasts?.structFields,
        fieldTypes: context?.funcPtrArgCasts?.fieldTypes,
        functionReturnTypes: context?.funcPtrArgCasts?.functionReturnTypes,
        typedefTargets: context?.funcPtrArgCasts?.typedefTargets,
        enclosingVarTypes,
      };
    }

    const funcdefTypedefs = getKnownFuncDefTypedefs();
    if (funcdefTypedefs.length > 0) {
      perPluginOptions['funcdef-cast-collapse'] = { funcdefTypedefs };
    }

    // A case label must be a constant expression; only an enumerator identifier
    // is one. Without this set switch-reconstruct treats every identifier as a
    // constant and manufactures a switch over pointer-typed globals.
    const enumConstants = getKnownEnumConstants();
    if (enumConstants.length > 0) {
      perPluginOptions['switch-reconstruct'] = { enumConstants };
    }
    // An if-chain the original tests by running subtractions is the source's switch.
    if (layout?.tests) {
      perPluginOptions['switch-chain'] = {
        branchLayout: layout,
        enumConstants,
        // A switch needs an integral or enum operand: the operand's declared type decides.
        varTypes: { ...(context?.funcPtrArgCasts?.globalTypes ?? {}), ...enclosingVarTypes },
        fieldTypes: context?.funcPtrArgCasts?.fieldTypes,
        structFields: context?.funcPtrArgCasts?.structFields,
        typedefTargets: context?.funcPtrArgCasts?.typedefTargets,
        enumTypes: context?.funcPtrArgCasts?.enumTypes,
        ...(process.env.GHIDRA_SWITCH_CHAIN_REPORT ? {
          onSite: (e: { rule: string; line: number; cases: number; why?: string }) =>
            console.warn(`[switch-chain] ${funcAddress ?? '???'} ${funcName ?? '<unknown>'}: ${e.rule} ${e.cases} case(s) at line ${e.line}${e.why ? ` (${e.why})` : ''}`),
        } : {}),
      };
      perPluginOptions['switch-chain-late'] = perPluginOptions['switch-chain'];
    }

    // A constant name several enums number differently is exported by none of
    // them, so the only spelling that resolves is the qualified one. Which enum
    // is meant comes from the controlling type, which needs the same object-type
    // tables `call-arg-cast` reads.
    const ambiguousEnumConstants = context?._ambiguousEnumConstants;
    if (ambiguousEnumConstants && ambiguousEnumConstants.length > 0) {
      perPluginOptions['enum-constant-qualify'] = {
        ambiguousConstants: ambiguousEnumConstants,
        enumMembers: context?._enumMembers,
        structFields: context?.funcPtrArgCasts?.structFields,
        fieldTypes: context?.funcPtrArgCasts?.fieldTypes,
        globalTypes: context?.funcPtrArgCasts?.globalTypes,
        returnTypes: context?.funcPtrArgCasts?.functionReturnTypes,
        functionParamTypes: context?.funcPtrArgCasts?.functionParamTypes,
        enclosingSegments: enclosing?.ghidraNamespaceSegments ?? enclosing?.namespaceSegments,
        enclosingVarTypes,
      };
    }

    if (enablePlugins.length > 0 || Object.keys(perPluginOptions).length > 0) {
      pluginOptions = {
        ...(enablePlugins.length > 0 ? { enablePlugins } : {}),
        pluginOptions: perPluginOptions,
      };
    }

    const vc8 = enclosing?.vc8Forms;
    for (const t of vc8?.stale ?? []) console.warn(`[vc8form] ${funcAddress ?? '???'} ${funcName ?? '<unknown>'}: stale ${t.tag} (${t.why})`);
    const vc8Prefix: string[] = [];
    const result = transformGhidraCode(wrapped, {
      vc8Forms: vc8 && vc8.forms.length > 0 ? {
        forms: vc8.forms,
        selectTables: {
          ...(perPluginOptions['select-argument'] as SelectArgumentOptions | undefined),
          writeEffects: context?.funcPtrArgCasts?.writeEffects,
          structLayouts: context?.funcPtrArgCasts?.structLayouts,
          aggregateSizes: context?.funcPtrArgCasts?.aggregateSizes,
          aggregateMembers: context?.funcPtrArgCasts?.aggregateMembers,
          unionNames: context?.funcPtrArgCasts?.unionNames,
          accessors: context?.accessorTwins,
          macroSignatures: allocWrapperSignatures,
          ...(context?.funcPtrArgCasts?.outParams ? {
            outParamWidth: (callee: string, index: number) => context.funcPtrArgCasts!.outParams!.outParamWidthDocumented(callee, index),
            typeSize: (spelling: string) => context.funcPtrArgCasts!.outParams!.typeSize(spelling),
          } : {}),
          structFieldOffsets: context?.funcPtrArgCasts?.structFieldOffsets,
          targetLanguageId: context?.targetLanguageId,
          targetPointerSize: context?.targetPointerSize,
        },
        onSite: s => {
          if (s.applied) for (const d of s.prefix ?? []) if (!vc8Prefix.includes(d)) vc8Prefix.push(d);
          if (!s.applied) console.warn(`[vc8form] ${funcAddress ?? '???'} ${funcName ?? '<unknown>'}: refused ${s.tag} (${s.why})`);
          else if (process.env.GHIDRA_VC8FORM_REPORT) console.warn(`[vc8form] ${funcAddress ?? '???'} ${funcName ?? '<unknown>'}: applied ${s.tag}`);
        },
      } : undefined,
      preset: options.transformPreset === 'custom' ? 'quick' : options.transformPreset,
      tolerateErrors: true,
      usePluginRegistry: true,  // Enable all registered plugins including fourcc
      pluginOptions: pluginOptions as any,
      // Signature-driven identifier renames, applied on the AST after the pipeline
      renames: enclosing?.renames,
      // Always brace single-statement control-flow bodies (no `if (c) return;`)
      // and space loops/blocks apart with blank lines for readability.
      emitOptions: { alwaysUseBraces: true, blankLineAroundControlFlow: true },
    });

    if (context && overrideCastTypedefs.size > 0) {
      if (!context._castTypedefs) context._castTypedefs = new Set();
      for (const name of overrideCastTypedefs) context._castTypedefs.add(name);
    }

    if (result.success) {
      // Extract transformed body
      const transformedMatch = result.code.match(/\{([\s\S]*)\}/);
      if (transformedMatch) {
        return {
          // No frame-address rewrite: `stack-frame-address` has already bound every
          // frame address the frame can account for, and a name that survives it
          // is one no local owns. Rewriting it to `0` here is what turned sixteen
          // of them into silent reads of the wrong address.
          code: indentCode(transformedMatch[1], 4),
          preamble: result.preamble,
          ...(vc8Prefix.length || flagPrefix.length ? { prefix: [...vc8Prefix, ...flagPrefix.filter(d => !vc8Prefix.includes(d))] } : {}),
          identifiers: result.identifiers,
          typeNames: result.typeNames,
        };
      }
    }

    // Log parse failure with all available context
    const errorDetail = result.error ?? 'transform returned success=false';
    logParseError(
      errorDetail,
      funcName ?? '<unknown>',
      funcAddress ?? '???',
      wrapped,
      result.warnings
    );

    // Fall back to original body if transformation fails
    return { code: unparsedBody(indentCode(body, 4), funcName, funcAddress, errorDetail.split('\n')[0]) };
  } catch (err) {
    // Stack overflow: do minimal work to avoid overflowing again in the handler
    if (err instanceof RangeError && /call stack|stack size/i.test(err.message)) {
      parseErrorCount++;
      console.error(`[STACK OVERFLOW] ${funcName ?? '<unknown>'} @ ${funcAddress ?? '???'} — using raw body`);
      return { code: unparsedBody(indentCode(decompiled, 4), funcName, funcAddress, 'stack overflow in the transform') };
    }

    const msg = err instanceof Error
      ? `${err.message}${err.stack ? '\n' + err.stack : ''}`
      : String(err);
    logParseError(msg, funcName ?? '<unknown>', funcAddress ?? '???', decompiled);

    // If transformation fails, return original code indented
    const why = err instanceof Error ? err.message.split('\n')[0] : String(err);
    return { code: unparsedBody(indentCode(decompiled, 4), funcName, funcAddress, why) };
  }
}

/**
 * Indent code by specified amount, preserving relative indentation
 */
function indentCode(code: string, baseSpaces: number): string {
  const lines = code.split('\n');

  // Strip blank lines at the top/bottom WITHOUT touching interior indentation.
  // (Callers must not .trim() the input: trimming dedents the first line, which
  // would collapse minIndent to 0 and under-indent that line vs the rest.)
  while (lines.length && lines[0].trim().length === 0) lines.shift();
  while (lines.length && lines[lines.length - 1].trim().length === 0) lines.pop();

  // Find minimum indentation (ignoring empty lines)
  let minIndent = Infinity;
  for (const line of lines) {
    if (line.trim().length === 0) continue;
    const leadingSpaces = line.match(/^ */)?.[0].length ?? 0;
    minIndent = Math.min(minIndent, leadingSpaces);
  }
  if (minIndent === Infinity) minIndent = 0;

  return lines
    .map(line => {
      if (line.trim().length === 0) return '';
      const leadingSpaces = line.match(/^ */)?.[0].length ?? 0;
      const relativeIndent = leadingSpaces - minIndent;
      return ' '.repeat(baseSpaces + relativeIndent) + line.trimStart();
    })
    .join('\n');
}

/**
 * Generate implementation for all functions in a class
 */
export function generateClassImplementation(
  classInfo: DetectedClass,
  functions: ExtractedFunction[],
  options: ReconstructOptions,
  context?: ImplGenContext
): string {
  const lines: string[] = [];

  // Group methods by type
  const constructors = classInfo.methods.filter(m => m.isConstructor);
  const destructors = classInfo.methods.filter(m => m.isDestructor);
  const virtualMethods = classInfo.methods.filter(m => m.isVirtual && !m.isDestructor);
  const regularMethods = classInfo.methods.filter(
    m => !m.isConstructor && !m.isDestructor && !m.isVirtual
  );

  // Constructor implementations
  for (const method of constructors) {
    const func = functions.find(f => f.address === method.address);
    if (func) {
      lines.push(generateFunctionImplementation(func, classInfo, options, context));
      lines.push('');
    }
  }

  // Destructor implementations
  for (const method of destructors) {
    const func = functions.find(f => f.address === method.address);
    if (func) {
      lines.push(generateFunctionImplementation(func, classInfo, options, context));
      lines.push('');
    }
  }

  // Virtual method implementations
  for (const method of virtualMethods) {
    const func = functions.find(f => f.address === method.address);
    if (func) {
      lines.push(generateFunctionImplementation(func, classInfo, options, context));
      lines.push('');
    }
  }

  // Regular method implementations
  for (const method of regularMethods) {
    const func = functions.find(f => f.address === method.address);
    if (func) {
      lines.push(generateFunctionImplementation(func, classInfo, options, context));
      lines.push('');
    }
  }

  return lines.join('\n');
}

/**
 * One line per call-argument escape the frame-group run rule judged, appended to
 * `$GHIDRA_FRAME_GROUP_REPORT_DIR/escapes-<pid>-<thread>.ndjson` (generation runs in
 * worker threads, each writes its own file). Unset, nothing is written; the output
 * never depends on it.
 */
function frameGroupReport(event: Record<string, unknown>): void {
  const dir = process.env.GHIDRA_FRAME_GROUP_REPORT_DIR;
  if (!dir) return;
  mkdirSync(dir, { recursive: true });
  appendFileSync(join(dir, `escapes-${process.pid}-${threadId}.ndjson`), JSON.stringify(event) + '\n');
}

const addressConstantNamesCache = new WeakMap<object, string[]>();

/** Every global and function name, bare and qualified: what `&name` makes a constant of. */
function addressConstantNames(context: { funcPtrArgCasts?: { globalTypes?: Record<string, string>; functionReturnTypes?: Record<string, string> } } | undefined): string[] {
  const casts = context?.funcPtrArgCasts;
  if (!casts) return [];
  const hit = addressConstantNamesCache.get(casts);
  if (hit) return hit;
  const names = new Set<string>();
  for (const k of [...Object.keys(casts.globalTypes ?? {}), ...Object.keys(casts.functionReturnTypes ?? {})]) {
    names.add(k);
    names.add(k.split('::').pop()!);
  }
  const out = [...names];
  addressConstantNamesCache.set(casts, out);
  return out;
}
