/**
 * Transform Plugin System
 *
 * Provides a plugin architecture for extensible AST transformations.
 *
 * @example
 * ```typescript
 * import { defaultRegistry, createPlugin } from '@ghidra-mcp/cpp-parser';
 *
 * // Use the default registry with built-in plugins
 * const pipeline = defaultRegistry.createPipeline({ preset: 'full' });
 * const result = pipeline.execute(ast);
 *
 * // Or create a custom plugin
 * const myPlugin = createPlugin(
 *   'my-transform',
 *   'My Transform',
 *   'Does something useful',
 *   () => myTransformer
 * );
 * defaultRegistry.register(myPlugin);
 * ```
 */

// ============================================
// TYPES
// ============================================

export type {
  TransformPlugin,
  PluginOptions,
  InstructionInfo,
  AsmPatternMatcher,
  PipelineOptions,
  EnabledOptions,
  PluginRegistryEvent,
  PluginRegistryListener,
  TransformCacheKey,
  CachedTransformResult,
  CacheStats,
  CodeInjection,
  InjectionContext,
  InjectionTransformer,
} from './types.js';

// ============================================
// INJECTION SYSTEM
// ============================================

export {
  InjectionCollector,
  createInclude,
  createInlineFunction,
  createMacro,
  createTypedef,
} from './injection.js';

// ============================================
// REGISTRY
// ============================================

export {
  PluginRegistry,
  defaultRegistry,
  createPlugin,
  registerPlugins,
} from './registry.js';

// ============================================
// BUILT-IN PLUGINS: GHIDRA CLEANUP
// ============================================

export {
  cleanGhidraNamesPlugin,
  removeRedundantCastsPlugin,
  simplifyBooleanExpressionsPlugin,
  simplifyNullChecksPlugin,
  simplifyPointerArithmeticPlugin,
  addAddressCommentsPlugin,
  ghidraCleanupPlugins,
  type CleanNamesOptions,
} from './builtins/ghidra-cleanup.js';

// ============================================
// BUILT-IN PLUGINS: LOOP CANONICALIZATION
// ============================================

export {
  loopCanonicalizePlugin,
  type LoopCanonicalizeOptions,
} from './builtins/loop-canonicalize.js';

// ============================================
// BUILT-IN PLUGINS: ARRAY ACCESS
// ============================================

export {
  arrayAccessPlugin,
  type ArrayAccessOptions,
} from './builtins/array-access.js';

// ============================================
// BUILT-IN PLUGINS: STRUCT FIELD
// ============================================

export {
  structFieldPlugin,
  type StructFieldOptions,
  type StructLayout,
  type FieldInfo,
} from './builtins/struct-field.js';

// ============================================
// BUILT-IN PLUGINS: MEMORY PATTERNS
// ============================================

export {
  memoryPatternsPlugin,
  type MemoryPatternsOptions,
} from './builtins/memory-patterns.js';


// ============================================
// BUILT-IN PLUGINS: TERNARY SIMPLIFICATION
// ============================================

export {
  ternarySimplifyPlugin,
  type TernarySimplifyOptions,
} from './builtins/ternary-simplify.js';

// ============================================
// BUILT-IN PLUGINS: VTABLE CALLS
// ============================================

export {
  vtableCallPlugin,
  type VTableCallOptions,
  type VTableInfo,
} from './builtins/vtable-calls.js';

// ============================================
// BUILT-IN PLUGINS: SWITCH RECONSTRUCTION
// ============================================

export {
  switchReconstructPlugin,
  type SwitchReconstructOptions,
} from './builtins/switch-reconstruct.js';

// ============================================
// BUILT-IN PLUGINS: NULLPTR CLEANUP
// ============================================

export {
  nullptrCleanupPlugin,
  type NullptrCleanupOptions,
} from './builtins/nullptr-cleanup.js';

// ============================================
// BUILT-IN PLUGINS: SIGNED LITERAL CLEANUP
// ============================================

export {
  signedLiteralPlugin,
  type SignedLiteralOptions,
} from './builtins/signed-literal.js';

// ============================================
// BUILT-IN PLUGINS: BOOLEAN CLEANUP
// ============================================

export {
  booleanCleanupPlugin,
  type BooleanCleanupOptions,
} from './builtins/boolean-cleanup.js';

// ============================================
// BUILT-IN PLUGINS: BOILERPLATE CLEANUP
// ============================================

export {
  boilerplateCleanupPlugin,
  type BoilerplateCleanupOptions,
} from './builtins/boilerplate-cleanup.js';

// ============================================
// BUILT-IN PLUGINS: INCREMENT SIMPLIFICATION
// ============================================

export {
  incrementSimplifyPlugin,
  type IncrementSimplifyOptions,
} from './builtins/increment-simplify.js';

// ============================================
// BUILT-IN PLUGINS: FOURCC LITERAL
// ============================================

export {
  fourccLiteralPlugin,
  type FourCCOptions,
} from './builtins/fourcc-literal.js';

// ============================================
// BUILT-IN PLUGINS: TYPE NORMALIZATION
// ============================================

export {
  typeNormalizePlugin,
  type TypeNormalizeOptions,
} from './builtins/type-normalize.js';

// ============================================
// BUILT-IN PLUGINS: CONCAT TRANSFORM
// ============================================

export {
  pseudoOpLowerPlugin,
  UnlowerableArtifactError,
  type PseudoOpLowerOptions,
  type ArtifactRecord,
  type ArtifactMode,
} from './builtins/pseudo-op-lower.js';

// ============================================
// BUILT-IN PLUGINS: GOTO CLEANUP
// ============================================

export {
  gotoCleanupPlugin,
  type GotoCleanupOptions,
} from './builtins/goto-cleanup/index.js';

// ============================================
// BUILT-IN PLUGINS: LOOP ROTATION UNDO
// ============================================

export {
  loopRotationUndoPlugin,
} from './builtins/loop-rotation-undo.js';
export {
  offsetInductionIndexPlugin,
  rewriteOffsetInductions,
  type OffsetInductionIndexOptions,
} from './builtins/offset-induction-index.js';
export {
  rotatedForLoopPlugin,
  createRotatedForLoopTransformer,
  type RotatedForLoopOptions,
} from './builtins/rotated-for-loop.js';
export { postStridedCountedLoopPlugin } from './builtins/post-strided-counted-loop.js';
export { loopStrideHoistPlugin } from './builtins/loop-stride-hoist.js';

// ============================================
// BUILT-IN PLUGINS: REDUNDANT PAREN CLEANUP
// ============================================

export {
  redundantParenCleanupPlugin,
  type RedundantParenCleanupOptions,
} from './builtins/redundant-paren-cleanup.js';

// ============================================
// BUILT-IN PLUGINS: SHORT-CIRCUIT FOLD
// ============================================

export {
  shortCircuitFoldPlugin,
} from './builtins/short-circuit-fold.js';

// ============================================
// BUILT-IN PLUGINS: DEAD BRANCH CLEANUP
// ============================================

export {
  deadBranchCleanupPlugin,
  type DeadBranchCleanupOptions,
} from './builtins/dead-branch-cleanup.js';

// ============================================
// BUILT-IN PLUGINS: REDUNDANT NEGATION
// ============================================

export {
  redundantNegationPlugin,
  type RedundantNegationOptions,
} from './builtins/redundant-negation.js';

// ============================================
// BUILT-IN PLUGINS: SBB BRANCHLESS CONDITIONAL
// ============================================

export {
  sbbBranchlessPlugin,
  type SbbBranchlessOptions,
} from './builtins/sbb-branchless.js';

export { extraoutSplicePlugin } from './builtins/extraout-splice.js';
export { registerAliasParamPlugin } from './builtins/register-alias-param.js';

export {
  branchlessSelectPlugin,
  type BranchlessSelectOptions,
} from './builtins/branchless-select.js';

export {
  earlyReturnPlugin,
  type EarlyReturnOptions,
} from './builtins/early-return.js';

export {
  commaExpandPlugin,
  commaExpandLatePlugin,
  type CommaExpandOptions,
} from './builtins/comma-expand.js';

export {
  arrayFillCollapsePlugin,
  type ArrayFillCollapseOptions,
} from './builtins/array-fill-collapse.js';

export {
  aggregateZeroInitPlugin,
  type AggregateZeroInitOptions,
} from './builtins/aggregate-zero-init.js';
export { nativeConstantStorePlugin, type NativeConstantStoreOptions } from './builtins/native-constant-store.js';

export {
  aggregateTableInitPlugin,
  type AggregateTableInitOptions,
} from './builtins/aggregate-table-init.js';

// ============================================
// BUILT-IN PLUGINS: DECLARATION-INITIALIZATION MERGE
// ============================================

export {
  declInitMergePlugin,
  type DeclInitMergeOptions,
} from './builtins/decl-init-merge.js';

export {
  haltSiteFoldPlugin,
  type HaltSiteFoldOptions,
  type HaltLineSite,
  type HaltLinePath,
  type HaltLineRepairEvent,
} from './builtins/halt-site-fold.js';

export {
  probeReturnStorePlugin,
  type ProbeReturnStoreOptions,
} from './builtins/probe-return-store.js';

export {
  assertOrderPlugin,
  negateCondition,
  type AssertOrderOptions,
} from './builtins/assert-order.js';

export {
  nestCallPlugin,
  type CallOrderEvidence,
  type CallSiteFact,
  type NestCallOptions,
} from './builtins/nest-call.js';

export {
  summarizeWriteEffects,
  writeEffectAnalyser,
  WRITE_CONTRACTS,
  type WriteEffect,
  type WriteEffectAnalysis,
  type EffectFunction,
  type WriteEffectOptions,
} from './builtins/write-effects.js';

export { type AggregateModel, type AggregateField } from './builtins/memory-regions.js';

export {
  baseRegisterLoadPlugin,
  type BaseRegisterLoadOptions,
} from './builtins/base-register-load.js';

export {
  storeOrderPlugin,
  type StoreOrderOptions,
} from './builtins/store-order.js';

export {
  rotateIntrinsicPlugin,
  type RotateIntrinsicOptions,
  type RotateFact,
} from './builtins/rotate-intrinsic.js';

export {
  crtIntrinsicCallPlugin,
  CRT_INTRINSICS,
  type CrtIntrinsicCallOptions,
  CRT_SOURCE_CALLS,
} from './builtins/crt-intrinsic-call.js';

export {
  pointeeClearMemsetPlugin,
  type PointeeClearMemsetOptions,
} from './builtins/pointee-clear-memset.js';

export {
  rangeReadInlinePlugin,
  type RangeReadInlineOptions,
} from './builtins/range-read-inline.js';

export {
  memberCopyAssignPlugin,
  type MemberCopyAssignOptions,
} from './builtins/member-copy-assign.js';

export {
  sharedTailJoinPlugin,
  type SharedTailJoinOptions,
} from './builtins/shared-tail-join.js';

export {
  selectArgumentPlugin,
  type SelectArgumentOptions,
} from './builtins/select-argument.js';

export { loopCompareDifferencePlugin } from './builtins/loop-compare-difference.js';

export {
  inPlaceOperandPlugin,
  type InPlaceOperandOptions,
} from './builtins/in-place-operand.js';

export {
  guardCopySinkPlugin,
  type GuardCopySinkOptions,
} from './builtins/guard-copy-sink.js';

export {
  tailWalkRereadPlugin,
  type TailWalkRereadOptions,
} from './builtins/tail-walk-reread.js';

export {
  copybackDropPlugin,
  type CopybackDropOptions,
} from './builtins/copyback-drop.js';

export {
  twinStepCoalescePlugin,
  type TwinStepCoalesceOptions,
} from './builtins/twin-step-coalesce.js';

export {
  dyingAccumulatorPlugin,
  type DyingAccumulatorOptions,
} from './builtins/dying-accumulator.js';

export {
  rotatedStepWhilePlugin,
  type RotatedStepWhileOptions,
} from './builtins/rotated-step-while.js';

export {
  copiedTestWhilePlugin,
  type CopiedTestWhileOptions,
} from './builtins/copied-test-while.js';

export {
  decidedBoolReturnPlugin,
  type DecidedBoolReturnOptions,
} from './builtins/decided-bool-return.js';

export {
  callResultDividePlugin,
  type CallResultDivideOptions,
  type CallDivideFact,
} from './builtins/call-result-divide.js';

export {
  paramLoadOrderPlugin,
  DEFAULT_PARAM_LOAD_ORDER,
  type ParamLoadOrderOptions,
  type ParamLoadOrderTable,
} from './builtins/param-load-order.js';

export {
  shortLocalWidenPlugin,
  type ShortLocalWidenOptions,
} from './builtins/short-local-widen.js';

export {
  guardNullNestPlugin,
  type GuardNullNestOptions,
} from './builtins/guard-null-nest.js';

export {
  returnCopySplitPlugin,
  returnCopyJoinPlugin,
  type ReturnCopyShapeOptions,
} from './builtins/return-copy-shape.js';

export {
  strlenDifferencePlugin,
  type StrlenDifferenceOptions,
} from './builtins/strlen-difference.js';

export {
  boolSelectFormPlugin,
  type BoolSelectFormOptions,
} from './builtins/bool-select-form.js';

export {
  compareBranchFormPlugin,
  type CompareBranchFormOptions,
} from './builtins/compare-branch-form.js';

export {
  compareValueFormPlugin,
  type CompareValueFormOptions,
} from './builtins/compare-value-form.js';

export {
  registerStoreSelectPlugin,
  type RegisterStoreSelectOptions,
} from './builtins/register-store-select.js';

export {
  linkNextSelectPlugin,
  type LinkNextSelectOptions,
} from './builtins/link-next-select.js';

export {
  heldAddressMemberPlugin,
  type HeldAddressMemberOptions,
  type StoreBaseFact,
} from './builtins/held-address-member.js';

export {
  stepFirstWalkPlugin,
  type StepFirstWalkOptions,
} from './builtins/step-first-walk.js';

export {
  accumulateSumPlugin,
  type AccumulateSumOptions,
} from './builtins/accumulate-sum.js';

export {
  inlinedStrcpyPlugin,
  type InlinedStrcpyOptions,
} from './builtins/inlined-strcpy.js';

export {
  searchLoopExitPlugin,
  type SearchLoopExitOptions,
} from './builtins/search-loop-exit.js';

export {
  recordGetterGuardPlugin,
  type RecordGetterGuardOptions,
} from './builtins/record-getter-guard.js';

export {
  armConstantCallPlugin,
  type ArmConstantCallOptions,
} from './builtins/arm-constant-call.js';

export {
  recordGetterSplitPlugin,
  type RecordGetterSplitOptions,
} from './builtins/record-getter-split.js';

export {
  getterTwinPlugin,
  type GetterTwin,
  type GetterTwinOptions,
} from './builtins/getter-twin.js';

export {
  hostTwinFoldPlugin,
  type HostTwin,
  type HostTwinFoldOptions,
} from './builtins/host-twin-fold.js';

export {
  recordNullFoldPlugin,
  type RecordNullFoldOptions,
} from './builtins/record-null-fold.js';

export {
  joinConstantReturnPlugin,
  type JoinConstantReturnOptions,
} from './builtins/join-constant-return.js';

export {
  caseReturnBreakPlugin,
  type CaseReturnBreakOptions,
} from './builtins/case-return-break.js';

export {
  hoistedReturnDropPlugin,
  type HoistedReturnDropOptions,
} from './builtins/hoisted-return-drop.js';

export {
  linkRetestForPlugin,
  type LinkRetestForOptions,
} from './builtins/link-retest-for.js';

export {
  linkSelectTailPlugin,
  type LinkSelectTailOptions,
} from './builtins/link-select-tail.js';

export {
  flagBitGetterPlugin,
  type FlagBitGetterOptions,
} from './builtins/flag-bit-getter.js';

export {
  applyVc8Forms,
  definitionOf,
  parseVc8Form,
  type Vc8Form,
  type Vc8FormSite,
  type Vc8FormOptions,
  type Vc8Accessor,
  type Vc8FormTables,
} from './builtins/vc8-form.js';

export {
  fieldPointerFoldPlugin,
  type FieldPointerFoldOptions,
} from './builtins/field-pointer-fold.js';

export {
  newResultTempPlugin,
  createNewResultTempTransformer,
  type NewResultTempOptions,
} from './builtins/new-result-temp.js';

export {
  loopCopySinkPlugin,
  createLoopCopySinkTransformer,
  type LoopCopySinkOptions,
} from './builtins/loop-copy-sink.js';

export {
  loopStepMergePlugin,
  createLoopStepMergeTransformer,
} from './builtins/loop-step-merge.js';
export {
  countdownIndexForPlugin,
  createCountdownIndexForTransformer,
} from './builtins/countdown-index-for.js';

export {
  derefWalkLoopPlugin,
  createDerefWalkLoopTransformer,
  type DerefWalkLoopOptions,
} from './builtins/deref-walk-loop.js';

export {
  copyCoalescePlugin,
  createCopyCoalesceTransformer,
  type CopyCoalesceOptions,
} from './builtins/copy-coalesce.js';

export {
  shiftDefPlugin,
  createShiftDefTransformer,
  type ShiftDefOptions,
} from './builtins/shift-def.js';

export {
  paramSlotLocalPlugin,
  createParamSlotLocalTransformer,
  type ParamSlotLocalOptions,
} from './builtins/param-slot-local.js';

export {
  joinStoreTempPlugin,
  createJoinStoreTempTransformer,
  type JoinStoreTempOptions,
} from './builtins/join-store-temp.js';

export {
  callTargetHoldPlugin,
  createCallTargetHoldTransformer,
  type CallTargetHoldOptions,
} from './builtins/call-target-hold.js';

export {
  stormTagWordPlugin,
  createStormTagWordTransformer,
  type StormTagWordOptions,
} from './builtins/storm-tag-word.js';

export {
  stormNextLinkPlugin,
  createStormNextLinkTransformer,
  STORM_LINK_SUPPORT_LINES,
  STORM_NEXT_LINK_HELPER,
  type StormNextLinkOptions,
} from './builtins/storm-next-link.js';

export {
  paramCheckBlockPlugin,
  createParamCheckBlockTransformer,
  CHECK_BLOCK_SUPPORT_LINES,
  type ParamCheckBlockOptions,
} from './builtins/param-check-block.js';

export {
  inlinedCallRestorePlugin,
  restoreInlinedCalls,
  compileInlinedCallee,
  type InlinedCallee,
  type InlinedCallForm,
  type InlinedCallSite,
  type InlinedCallRestoreOptions,
  type InlinedCallTables,
} from './builtins/inlined-call-restore.js';

export {
  guardedCallRestorePlugin,
  restoreGuardedCalls,
  compileGuardedCallee,
  haltGuardLine,
  type GuardedCallee,
  type GuardedCallForm,
  type GuardedCallSite,
  type GuardedCallRestoreOptions,
  type GuardedCallTables,
} from './builtins/guarded-call-restore.js';

export type {
  AccessOrderEvidence,
  ArgLoadFact,
  StoreFact,
} from './builtins/access-order-evidence.js';

export {
  branchLayoutPlugin,
  LayoutReader,
  type BranchLayoutEvidence,
  type BranchLayoutOptions,
} from './builtins/branch-layout/index.js';

export {
  switchChainPlugin,
  switchChainLatePlugin,
  type SwitchChainOptions,
} from './builtins/switch-chain.js';

export {
  caseLayoutPlugin,
  type CaseLayoutOptions,
} from './builtins/case-layout.js';

export {
  jumpTableCasePlugin,
  type JumpTableCaseOptions,
  type JumpTableFact,
} from './builtins/jump-table-case.js';

// ============================================
// BUILT-IN PLUGINS: DECLARATION SCOPE SINK
// ============================================

export {
  declScopeSinkPlugin,
  type DeclScopeSinkOptions,
} from './builtins/decl-scope-sink.js';

// ============================================
// BUILT-IN PLUGINS: PHI-NODE TERNARY
// ============================================

export {
  phiNodeTernaryPlugin,
  type PhiNodeTernaryOptions,
} from './builtins/phi-node-ternary.js';

// ============================================
// BUILT-IN PLUGINS: VOID RETURN CLEANUP
// ============================================

export {
  voidReturnCleanupPlugin,
  type VoidReturnCleanupOptions,
} from './builtins/void-return-cleanup.js';

// ============================================
// BUILT-IN PLUGINS: FUNCTION POINTER LITERAL
// ============================================

export {
  funcPtrLiteralPlugin,
  type FuncPtrLiteralOptions,
  type FuncPtrTarget,
} from './builtins/func-ptr-literal.js';

export {
  overloadPinCastPlugin,
  type OverloadPinCastOptions,
  type PinnedFunction,
} from './builtins/overload-pin-cast.js';

// ============================================
// BUILT-IN PLUGINS: GLOBAL ADDRESS LITERAL
// ============================================

export {
  addressRunBoundPlugin,
  type AddressRunBoundOptions,
} from './builtins/address-run-bound.js';

export {
  globalAddressLiteralPlugin,
  type GlobalAddressLiteralOptions,
  // The address-ownership rule, shared with the scope analysis that has to
  // count the references this pass is about to create.
  ownerOfAddress,
  addressLiteralFloor,
  hasAddressableInterior,
  ADDRESS_LITERAL_CEILING,
  ADDRESS_LITERAL_COMPLEMENT_FLOOR,
  type AddressExtent,
  type AddressOwnership,
} from './builtins/global-address-literal.js';

// ============================================
// BUILT-IN PLUGINS: PRNG TRANSFORM
// ============================================

export {
  prngTransformPlugin,
  type PrngTransformOptions,
} from './builtins/prng-transform.js';

// ============================================
// BUILT-IN PLUGINS: PRNG TEMP COLLAPSE
// ============================================

export {
  prngTempCollapsePlugin,
} from './builtins/prng-temp-collapse.js';

export {
  seedRollStepPlugin,
  type SeedRollStepOptions,
} from './builtins/seed-roll-step.js';

export {
  seedRollLimitedPlugin,
  type SeedRollLimitedOptions,
} from './builtins/seed-roll-limited.js';

export {
  seedProductFoldPlugin,
  foldSeedProducts,
} from './builtins/seed-product-fold.js';

// ============================================
// BUILT-IN PLUGINS: BITFIELD ACCESS
// ============================================

export {
  bitfieldAccessPlugin,
  type BitfieldAccessOptions,
  type BitfieldCatalog,
  type BitfieldEntry,
} from './builtins/bitfield-access.js';

// ============================================
// BUILT-IN PLUGINS: SUBPIECE ACCESS
// ============================================

export {
  subpieceAccessPlugin,
} from './builtins/subpiece-access.js';
export { threeByteAccessPlugin } from './builtins/three-byte-access.js';
export { comIUnknownCallPlugin } from './builtins/com-iunknown-call.js';
export { biasedTableIndexPlugin } from './builtins/biased-table-index.js';
export { indexBaseBeforeObjectPlugin, createIndexBaseBeforeObjectTransformer } from './builtins/index-base-before-object.js';
export { foldedAddressRebasePlugin, type FoldedAddress, type FoldedAddressRebaseOptions } from './builtins/folded-address-rebase.js';
export { globalDistanceIndexPlugin, type GlobalDistanceIndexOptions } from './builtins/global-distance-index.js';
export { compilerLiteralPlugin, createCompilerLiteralTransformer, type CompilerLiteralOptions } from './builtins/compiler-literal.js';
export { exactFloatConstantPlugin, createExactFloatConstantTransformer, significantDigits, exactDecimal, type ExactFloatConstantOptions } from './builtins/exact-float-constant.js';
export { globalRunClearPlugin, globalRunMembers, globalRunSpan, type GlobalRunClearOptions, type GlobalRunMember } from './builtins/global-run-clear.js';
export { immediateNotAddressPlugin, type ImmediateNotAddressOptions } from './builtins/immediate-not-address.js';
export { importAddressForwarderPlugin, IMPORT_ADDRESS_FORWARDERS } from './builtins/import-address-forwarder.js';
export { unsignedRangeComparePlugin } from './builtins/unsigned-range-compare.js';
export { rangeTestFormPlugin } from './builtins/range-test-form.js';
export { zextSitePlugin, createZextSiteTransformer, type ZextOperatorSite, type ZextSiteOptions } from './builtins/zext-site.js';
export { shiftMultiplyPlugin, addNestingPlugin, concatWidenPlugin, type ArithFact, type ArithSiteOptions } from './builtins/arith-sites.js';
export { signedDivideSitePlugin, createSignedDivideSiteTransformer, type SignedDivideOperatorSite, type SignedDivideSiteOptions } from './builtins/signed-divide-site.js';
export { truncatingRoundSitePlugin, createTruncatingRoundSiteTransformer, type TruncatingRoundSiteOptions } from './builtins/truncating-round-site.js';
export { zeroExtendSitePlugin, zeroExtendCastPlugin, createZeroExtendSiteTransformer, createZeroExtendCastTransformer, type ZeroExtendMaskSite, type ZeroExtendSiteOptions, type ZeroExtendCastOptions } from './builtins/zero-extend-cast.js';
export { shiftCountMaskPlugin, createShiftCountMaskTransformer, type ShiftCountMaskOptions } from './builtins/shift-count-mask.js';
export { createFunctionRanges, type ValueRange, type FunctionRanges } from './builtins/value-range.js';
export { compareFormPlugin, type CompareFormDecision, type CompareFormOptions } from './builtins/compare-form.js';
export { nullGetterEvidence, nullGetterTable, type NullGetterDefault, type NullGetterEvidence, type NullGetterTable } from './builtins/null-getter.js';
export { repStringFormPlugin, createRepStringFormTransformer, type RepStringOp, type RepStringFormOptions } from './builtins/rep-string-form.js';
export { compareSignednessPlugin } from './builtins/compare-signedness.js';
export { narrowLocalWidenPlugin } from './builtins/narrow-local-widen.js';
export { callSiteOverrideCastPlugin, type CallSiteOverride } from './builtins/call-site-override-cast.js';
export { ARTIFACT_SUPPORT_LINES, SHIFT_COUNT_SUPPORT_LINES, UNINIT_SUPPORT_LINES } from './builtins/artifact-support.js';

export { arrayCastAssignPlugin } from './builtins/array-cast-assign.js';

export { vtableStoreCastPlugin } from './builtins/vtable-store-cast.js';

// ============================================
// BUILT-IN PLUGINS: INDIRECT CALL CLEANUP
// ============================================

export {
  indirectCallCleanupPlugin,
  type IndirectCallCleanupOptions,
} from './builtins/indirect-call-cleanup.js';

// ============================================
// BUILT-IN PLUGINS: METHOD CALL REWRITE
// ============================================

export {
  methodCallRewritePlugin,
  type MethodCallRewriteOptions,
  type MethodCallMapping,
} from './builtins/method-call-rewrite.js';

// ============================================
// BUILT-IN PLUGINS: POINTER CAST NORMALIZE
// ============================================

export {
  pointerCastNormalizePlugin,
} from './builtins/pointer-cast-normalize.js';

// ============================================
// ALL BUILT-IN PLUGINS
// ============================================

import { ghidraCleanupPlugins } from './builtins/ghidra-cleanup.js';
import { loopCanonicalizePlugin } from './builtins/loop-canonicalize.js';
import { arrayAccessPlugin } from './builtins/array-access.js';
import { structFieldPlugin } from './builtins/struct-field.js';
import { arrayBlockAssignPlugin } from './builtins/array-block-assign.js';
export { arrayBlockAssignPlugin } from './builtins/array-block-assign.js';
import { bitfieldAliasLowerPlugin } from './builtins/bitfield-alias-lower.js';
import { unionArrowMemberPlugin } from './builtins/union-arrow-member.js';
export { unionArrowMemberPlugin } from './builtins/union-arrow-member.js';
export { bitfieldAliasLowerPlugin } from './builtins/bitfield-alias-lower.js';
import { enumConstantQualifyPlugin } from './builtins/enum-constant-qualify.js';
export { enumConstantQualifyPlugin } from './builtins/enum-constant-qualify.js';
import { memoryPatternsPlugin } from './builtins/memory-patterns.js';
import { ternarySimplifyPlugin } from './builtins/ternary-simplify.js';
import { vtableCallPlugin } from './builtins/vtable-calls.js';
import { switchReconstructPlugin } from './builtins/switch-reconstruct.js';
import { nullptrCleanupPlugin } from './builtins/nullptr-cleanup.js';
import { signedLiteralPlugin } from './builtins/signed-literal.js';
import { booleanCleanupPlugin } from './builtins/boolean-cleanup.js';
import { boilerplateCleanupPlugin } from './builtins/boilerplate-cleanup.js';
import { incrementSimplifyPlugin } from './builtins/increment-simplify.js';
import { fourccLiteralPlugin } from './builtins/fourcc-literal.js';
import { typeNormalizePlugin } from './builtins/type-normalize.js';
import { pseudoOpLowerPlugin } from './builtins/pseudo-op-lower.js';
import { redundantNegationPlugin } from './builtins/redundant-negation.js';
import { extraoutSplicePlugin } from './builtins/extraout-splice.js';
import { registerAliasParamPlugin } from './builtins/register-alias-param.js';
import { sbbBranchlessPlugin } from './builtins/sbb-branchless.js';
import { branchlessSelectPlugin } from './builtins/branchless-select.js';
import { earlyReturnPlugin } from './builtins/early-return.js';
import { commaExpandPlugin, commaExpandLatePlugin } from './builtins/comma-expand.js';
import { arrayFillCollapsePlugin } from './builtins/array-fill-collapse.js';
import { aggregateZeroInitPlugin } from './builtins/aggregate-zero-init.js';
import { nativeConstantStorePlugin } from './builtins/native-constant-store.js';
import { aggregateTableInitPlugin } from './builtins/aggregate-table-init.js';
import { funcPtrLiteralPlugin } from './builtins/func-ptr-literal.js';
import { overloadPinCastPlugin } from './builtins/overload-pin-cast.js';
import { globalAddressLiteralPlugin } from './builtins/global-address-literal.js';
import { addressRunBoundPlugin } from './builtins/address-run-bound.js';
import { prngTransformPlugin } from './builtins/prng-transform.js';
import { seedProductFoldPlugin } from './builtins/seed-product-fold.js';
import { prngTempCollapsePlugin } from './builtins/prng-temp-collapse.js';
import { seedRollStepPlugin } from './builtins/seed-roll-step.js';
import { seedRollLimitedPlugin } from './builtins/seed-roll-limited.js';
import { bitfieldAccessPlugin } from './builtins/bitfield-access.js';
import { scalarPieceArithmeticPlugin } from './builtins/scalar-piece-arithmetic.js';
export { scalarPieceArithmeticPlugin } from './builtins/scalar-piece-arithmetic.js';
import { subpieceAccessPlugin } from './builtins/subpiece-access.js';
import { threeByteAccessPlugin } from './builtins/three-byte-access.js';
import { comIUnknownCallPlugin } from './builtins/com-iunknown-call.js';
import { biasedTableIndexPlugin } from './builtins/biased-table-index.js';
import { indexBaseBeforeObjectPlugin } from './builtins/index-base-before-object.js';
import { foldedAddressRebasePlugin } from './builtins/folded-address-rebase.js';
import { globalDistanceIndexPlugin } from './builtins/global-distance-index.js';
import { globalRunClearPlugin } from './builtins/global-run-clear.js';
import { exactFloatConstantPlugin } from './builtins/exact-float-constant.js';
import { compilerLiteralPlugin } from './builtins/compiler-literal.js';
import { immediateNotAddressPlugin } from './builtins/immediate-not-address.js';
import { importAddressForwarderPlugin } from './builtins/import-address-forwarder.js';
import { unsignedRangeComparePlugin } from './builtins/unsigned-range-compare.js';
import { rangeTestFormPlugin } from './builtins/range-test-form.js';
import { shiftCountMaskPlugin } from './builtins/shift-count-mask.js';
import { zeroExtendSitePlugin, zeroExtendCastPlugin } from './builtins/zero-extend-cast.js';
import { zextSitePlugin } from './builtins/zext-site.js';
import { shiftMultiplyPlugin, addNestingPlugin, concatWidenPlugin } from './builtins/arith-sites.js';
import { signedDivideSitePlugin } from './builtins/signed-divide-site.js';
import { truncatingRoundSitePlugin } from './builtins/truncating-round-site.js';
import { compareFormPlugin } from './builtins/compare-form.js';
import { repStringFormPlugin } from './builtins/rep-string-form.js';
import { compareSignednessPlugin } from './builtins/compare-signedness.js';
import { narrowLocalWidenPlugin } from './builtins/narrow-local-widen.js';
import { callSiteOverrideCastPlugin } from './builtins/call-site-override-cast.js';
import { arrayCastAssignPlugin } from './builtins/array-cast-assign.js';
import { vtableStoreCastPlugin } from './builtins/vtable-store-cast.js';
import { arrayCastStripPlugin } from './builtins/array-cast-strip.js';
import { indirectCallCleanupPlugin } from './builtins/indirect-call-cleanup.js';
import { methodCallRewritePlugin } from './builtins/method-call-rewrite.js';
import { pointerCastNormalizePlugin } from './builtins/pointer-cast-normalize.js';
import { gotoCleanupPlugin, getGotoCleanupStats, resetGotoCleanupStats } from './builtins/goto-cleanup/index.js';
import { loopRotationUndoPlugin } from './builtins/loop-rotation-undo.js';
import { rotatedForLoopPlugin } from './builtins/rotated-for-loop.js';
import { offsetInductionIndexPlugin } from './builtins/offset-induction-index.js';
import { redundantParenCleanupPlugin } from './builtins/redundant-paren-cleanup.js';
import { shortCircuitFoldPlugin } from './builtins/short-circuit-fold.js';
import { deadBranchCleanupPlugin } from './builtins/dead-branch-cleanup.js';
import { declInitMergePlugin } from './builtins/decl-init-merge.js';
import { gotoCrossesInitPlugin } from './builtins/goto-crosses-init.js';
import { haltSiteFoldPlugin } from './builtins/halt-site-fold.js';
import { probeReturnStorePlugin } from './builtins/probe-return-store.js';
import { assertOrderPlugin } from './builtins/assert-order.js';
import { branchLayoutPlugin } from './builtins/branch-layout/index.js';
import { nestCallPlugin } from './builtins/nest-call.js';
import { baseRegisterLoadPlugin } from './builtins/base-register-load.js';
import { storeOrderPlugin } from './builtins/store-order.js';
import { rotateIntrinsicPlugin } from './builtins/rotate-intrinsic.js';
import { crtIntrinsicCallPlugin } from './builtins/crt-intrinsic-call.js';
import { pointeeClearMemsetPlugin } from './builtins/pointee-clear-memset.js';
import { rangeReadInlinePlugin } from './builtins/range-read-inline.js';
import { guardCopySinkPlugin } from './builtins/guard-copy-sink.js';
import { memberCopyAssignPlugin } from './builtins/member-copy-assign.js';
import { sharedTailJoinPlugin } from './builtins/shared-tail-join.js';
import { selectArgumentPlugin } from './builtins/select-argument.js';
import { inPlaceOperandPlugin } from './builtins/in-place-operand.js';
import { loopCompareDifferencePlugin } from './builtins/loop-compare-difference.js';
import { tailWalkRereadPlugin } from './builtins/tail-walk-reread.js';
import { dyingAccumulatorPlugin } from './builtins/dying-accumulator.js';
import { twinStepCoalescePlugin } from './builtins/twin-step-coalesce.js';
import { copybackDropPlugin } from './builtins/copyback-drop.js';
import { rotatedStepWhilePlugin } from './builtins/rotated-step-while.js';
import { copiedTestWhilePlugin } from './builtins/copied-test-while.js';
import { decidedBoolReturnPlugin } from './builtins/decided-bool-return.js';
import { callResultDividePlugin } from './builtins/call-result-divide.js';
import { paramLoadOrderPlugin } from './builtins/param-load-order.js';
import { searchLoopExitPlugin } from './builtins/search-loop-exit.js';
import { inlinedStrcpyPlugin } from './builtins/inlined-strcpy.js';
import { accumulateSumPlugin } from './builtins/accumulate-sum.js';
import { shortLocalWidenPlugin } from './builtins/short-local-widen.js';
import { guardNullNestPlugin } from './builtins/guard-null-nest.js';
import { returnCopySplitPlugin, returnCopyJoinPlugin } from './builtins/return-copy-shape.js';
import { strlenDifferencePlugin } from './builtins/strlen-difference.js';
import { boolSelectFormPlugin } from './builtins/bool-select-form.js';
import { compareBranchFormPlugin } from './builtins/compare-branch-form.js';
import { compareValueFormPlugin } from './builtins/compare-value-form.js';
import { registerStoreSelectPlugin } from './builtins/register-store-select.js';
import { linkNextSelectPlugin } from './builtins/link-next-select.js';
import { heldAddressMemberPlugin } from './builtins/held-address-member.js';
import { stepFirstWalkPlugin } from './builtins/step-first-walk.js';
import { recordGetterGuardPlugin } from './builtins/record-getter-guard.js';
import { recordGetterSplitPlugin } from './builtins/record-getter-split.js';
import { getterTwinPlugin } from './builtins/getter-twin.js';
import { hostTwinFoldPlugin } from './builtins/host-twin-fold.js';
import { recordNullFoldPlugin } from './builtins/record-null-fold.js';
import { flagBitGetterPlugin } from './builtins/flag-bit-getter.js';
import { linkSelectTailPlugin } from './builtins/link-select-tail.js';
import { linkRetestForPlugin } from './builtins/link-retest-for.js';
import { hoistedReturnDropPlugin } from './builtins/hoisted-return-drop.js';
import { caseReturnBreakPlugin } from './builtins/case-return-break.js';
import { joinConstantReturnPlugin } from './builtins/join-constant-return.js';
import { armConstantCallPlugin } from './builtins/arm-constant-call.js';
import { fieldPointerFoldPlugin } from './builtins/field-pointer-fold.js';
import { newResultTempPlugin } from './builtins/new-result-temp.js';
import { loopCopySinkPlugin } from './builtins/loop-copy-sink.js';
import { loopStepMergePlugin } from './builtins/loop-step-merge.js';
import { countdownIndexForPlugin } from './builtins/countdown-index-for.js';
import { derefWalkLoopPlugin } from './builtins/deref-walk-loop.js';
import { shiftDefPlugin } from './builtins/shift-def.js';
import { paramSlotLocalPlugin } from './builtins/param-slot-local.js';
import { joinStoreTempPlugin } from './builtins/join-store-temp.js';
import { callTargetHoldPlugin } from './builtins/call-target-hold.js';
import { stormNextLinkPlugin } from './builtins/storm-next-link.js';
import { stormTagWordPlugin } from './builtins/storm-tag-word.js';
import { paramCheckBlockPlugin } from './builtins/param-check-block.js';
import { inlinedCallRestorePlugin } from './builtins/inlined-call-restore.js';
import { guardedCallRestorePlugin } from './builtins/guarded-call-restore.js';
import { switchChainPlugin, switchChainLatePlugin } from './builtins/switch-chain.js';
import { caseLayoutPlugin } from './builtins/case-layout.js';
import { jumpTableCasePlugin } from './builtins/jump-table-case.js';
import { narrowCompareWidenPlugin } from './builtins/narrow-compare-widen.js';
import { declOrderFixPlugin } from './builtins/decl-order-fix.js';
import { declScopeSinkPlugin } from './builtins/decl-scope-sink.js';
import { phiNodeTernaryPlugin } from './builtins/phi-node-ternary.js';
import { voidReturnCleanupPlugin } from './builtins/void-return-cleanup.js';
import { undefinedGotoLabelPlugin } from './builtins/undefined-goto-label.js';
export { undefinedGotoLabelPlugin, getSynthesizedGotoLabels, resetSynthesizedGotoLabels } from './builtins/undefined-goto-label.js';
export type { SynthesizedGotoLabel } from './builtins/undefined-goto-label.js';
import { underscoreSlotLocalPlugin } from './builtins/underscore-slot-local.js';
export { underscoreSlotLocalPlugin } from './builtins/underscore-slot-local.js';
import { phantomLocalSynthesisPlugin } from './builtins/phantom-local-synthesis.js';
export { phantomLocalSynthesisPlugin } from './builtins/phantom-local-synthesis.js';
import { switchPointerNormalizePlugin } from './builtins/switch-pointer-normalize.js';
export { switchPointerNormalizePlugin } from './builtins/switch-pointer-normalize.js';

import { switchCaseSignednessPlugin } from './builtins/switch-case-signedness.js';
export { switchCaseSignednessPlugin } from './builtins/switch-case-signedness.js';

import { switchCaseDedupPlugin } from './builtins/switch-case-dedup.js';
import { testedValueArmPlugin } from './builtins/tested-value-arm.js';
export { testedValueArmPlugin, type TestedValueArmOptions } from './builtins/tested-value-arm.js';
export { switchCaseDedupPlugin, type SwitchCaseDedupOptions } from './builtins/switch-case-dedup.js';

import { duplicateLabelUniquifyPlugin } from './builtins/duplicate-label-uniquify.js';
export { duplicateLabelUniquifyPlugin, type DuplicateLabelUniquifyOptions } from './builtins/duplicate-label-uniquify.js';

import { underscoreStorageAliasPlugin } from './builtins/underscore-storage-alias.js';
export { underscoreStorageAliasPlugin, type UnderscoreStorageAliasOptions } from './builtins/underscore-storage-alias.js';
import { labelMacroCollisionPlugin } from './builtins/label-macro-collision.js';
export { labelMacroCollisionPlugin } from './builtins/label-macro-collision.js';
import { gotoLabelCanonicalPlugin, gotoLabelRestorePlugin } from './builtins/label-canonical.js';
import { labelUnreferencedDropPlugin } from './builtins/label-unreferenced-drop.js';
import { deadOutSlotStorePlugin } from './builtins/dead-out-slot-store.js';
import { loopPhiElementCopyPlugin } from './builtins/loop-phi-element-copy.js';
export { loopPhiElementCopyPlugin, createLoopPhiElementCopyTransformer, type LoopPhiElementCopyOptions } from './builtins/loop-phi-element-copy.js';
import { sunkStoreHoistPlugin } from './builtins/sunk-store-hoist.js';
export { sunkStoreHoistPlugin, hoistSunkStores, findSunkStores, functionEnv, createSunkStoreHoistTransformer, type SunkStore, type SunkStoreEnv, type SunkStoreHoistOptions } from './builtins/sunk-store-hoist.js';
import { adjShiftedPointerPlugin } from './builtins/adj-shifted-pointer.js';
export { adjShiftedPointerPlugin, type AdjShiftedPointerOptions } from './builtins/adj-shifted-pointer.js';
export { deadOutSlotStorePlugin, getDeadOutSlotStoresDropped, resetDeadOutSlotStoresDropped, type DeadOutSlotStoreOptions } from './builtins/dead-out-slot-store.js';
export { labelUnreferencedDropPlugin, getUnreferencedLabelsDropped, resetUnreferencedLabelsDropped } from './builtins/label-unreferenced-drop.js';
export { gotoLabelCanonicalPlugin, gotoLabelRestorePlugin, canonicalLabels } from './builtins/label-canonical.js';
import { funcdefCastCollapsePlugin } from './builtins/funcdef-cast-collapse.js';
export { funcdefCastCollapsePlugin } from './builtins/funcdef-cast-collapse.js';
import { pointerAssignCastPlugin } from './builtins/pointer-assign-cast.js';
export { pointerAssignCastPlugin } from './builtins/pointer-assign-cast.js';
import { callArgCastPlugin } from './builtins/call-arg-cast.js';
import { pointerCompareCastPlugin } from './builtins/pointer-compare-cast.js';
import { sizelessPointerArithPlugin } from './builtins/sizeless-pointer-arith.js';
import { ehStateGuardPlugin } from './builtins/eh-state-guard.js';
import { returnCastPlugin } from './builtins/return-cast.js';
export { returnCastPlugin, type ReturnCastOptions } from './builtins/return-cast.js';
import { floatPointerBitcastPlugin } from './builtins/float-pointer-bitcast.js';
import { arithIdiomsPlugin, pow2RemainderPlugin } from './builtins/arith-idioms.js';
export {
  arithIdiomsPlugin, createArithIdiomsTransformer, getArithIdiomStats, resetArithIdiomStats,
  pow2RemainderPlugin, createPow2RemainderTransformer,
  type ArithIdiomsOptions, type ArithIdiom,
} from './builtins/arith-idioms.js';
import { narrowCastThroughUintptrPlugin } from './builtins/narrow-cast-through-uintptr.js';
import { assignCastPlugin } from './builtins/assign-cast.js';
import { unprototypedCallCastPlugin } from './builtins/unprototyped-call-cast.js';
export { callArgCastPlugin } from './builtins/call-arg-cast.js';
export { pointerCompareCastPlugin } from './builtins/pointer-compare-cast.js';
export { sizelessPointerArithPlugin, type SizelessPointerArithOptions } from './builtins/sizeless-pointer-arith.js';
export { ehStateGuardPlugin, type EhStateGuardOptions } from './builtins/eh-state-guard.js';
export { floatPointerBitcastPlugin } from './builtins/float-pointer-bitcast.js';
export { narrowCastThroughUintptrPlugin } from './builtins/narrow-cast-through-uintptr.js';
import { unionValueMemberPlugin } from './builtins/union-value-member.js';
export { unionValueMemberPlugin, createUnionValueMemberTransformer, type UnionValueMemberOptions } from './builtins/union-value-member.js';
import { contextRegisterFieldPlugin } from './builtins/context-register-field.js';
export {
  contextRegisterFieldPlugin, createContextRegisterFieldTransformer, CONTEXT_FIELD_SUPPORT_LINES,
  X86_CONTEXT_FIELDS, getContextRegisterFieldCount, resetContextRegisterFieldCount,
  type ContextRegisterFieldOptions,
} from './builtins/context-register-field.js';
import { pointerWordCastPlugin } from './builtins/pointer-word-cast.js';
import { sdkHandleConstantPlugin } from './builtins/sdk-handle-constant.js';
export {
  sdkHandleConstantPlugin, createSdkHandleConstantTransformer, getSdkHandleConstantCount, resetSdkHandleConstantCount,
} from './builtins/sdk-handle-constant.js';
export {
  pointerWordCastPlugin, createPointerWordCastTransformer, getPointerWordCastStats, resetPointerWordCastStats,
  pointerWordFor, type PointerWordCastOptions, type PointerWordCastStats,
} from './builtins/pointer-word-cast.js';
export { assignCastPlugin } from './builtins/assign-cast.js';
export { unprototypedCallCastPlugin, type UnprototypedCallCastOptions, type UnprototypedFuncPtr } from './builtins/unprototyped-call-cast.js';
import { charArrayDwordAssignPlugin } from './builtins/char-array-dword-assign.js';
export { charArrayDwordAssignPlugin } from './builtins/char-array-dword-assign.js';
import { reservedFieldRenamePlugin } from './builtins/reserved-field-rename.js';
export { reservedFieldRenamePlugin, type ReservedFieldRenameOptions } from './builtins/reserved-field-rename.js';
import { rootScopeQualifyPlugin } from './builtins/root-scope-qualify.js';
export { rootScopeQualifyPlugin, type RootScopeQualifyOptions } from './builtins/root-scope-qualify.js';
import { namespaceShadowQualifyPlugin } from './builtins/namespace-shadow-qualify.js';
export { namespaceShadowQualifyPlugin, type NamespaceShadowQualifyOptions } from './builtins/namespace-shadow-qualify.js';
import { funcPtrArgCastPlugin } from './builtins/funcptr-arg-cast.js';
export { funcPtrArgCastPlugin, getFuncPtrArgCastArityMismatches, getFuncPtrArgCastArityMismatchList, resetFuncPtrArgCastStats, takeFuncPtrArgCastTypedefs, VOID_POINTER_SLOT, type ArityMismatch, type FuncPtrArgCastOptions } from './builtins/funcptr-arg-cast.js';
import { enclosingNamespaceStripPlugin } from './builtins/enclosing-namespace-strip.js';
export { enclosingNamespaceStripPlugin, type EnclosingNamespaceStripOptions } from './builtins/enclosing-namespace-strip.js';
import { qualifiedNameCleanupPlugin } from './builtins/qualified-name-cleanup.js';
import { functionNameReconcilePlugin } from './builtins/function-name-reconcile.js';
export { qualifiedNameCleanupPlugin, type QualifiedNameCleanupOptions } from './builtins/qualified-name-cleanup.js';
export { functionNameReconcilePlugin, type FunctionNameReconcileOptions } from './builtins/function-name-reconcile.js';
import { thisParamRewritePlugin } from './builtins/this-param-rewrite.js';
export { thisParamRewritePlugin, type ThisParamRewriteOptions } from './builtins/this-param-rewrite.js';
import { stackFrameAddressPlugin } from './builtins/stack-frame-address.js';
export { stackFrameAddressPlugin, stackNameOffset, type StackFrameAddressOptions, type StackSlot } from './builtins/stack-frame-address.js';
import { shadowedTypeQualifyPlugin } from './builtins/shadowed-type-qualify.js';
export { shadowedTypeQualifyPlugin, type ShadowedTypeQualifyOptions } from './builtins/shadowed-type-qualify.js';
import { functionShadowedGlobalPlugin } from './builtins/function-shadowed-global.js';
import { localShadowedGlobalPlugin } from './builtins/local-shadowed-global.js';
import { globalAliasResolvePlugin } from './builtins/global-alias-resolve.js';
import { tebFieldAccessPlugin } from './builtins/teb-field-access.js';
import { sehLoweringPlugin } from './builtins/seh-lowering.js';
import { baseClassAccessPlugin } from './builtins/base-class-access.js';
export { baseClassAccessPlugin, type BaseClassAccessOptions } from './builtins/base-class-access.js';
import { memberCallPlugin } from './builtins/member-call.js';
export { memberCallPlugin, memberCalls, type MemberCallOptions, type MemberCallModel, type MemberCalls } from './builtins/member-call.js';
export { sehLoweringPlugin, type SehLoweringOptions, type SehLoweringScope } from './builtins/seh-lowering.js';
export { globalAliasResolvePlugin, type GlobalAliasResolveOptions } from './builtins/global-alias-resolve.js';
export { tebFieldAccessPlugin, tebFieldExpression, type TebFieldAccessOptions, type TebField } from './builtins/teb-field-access.js';
export { functionShadowedGlobalPlugin, type FunctionShadowedGlobalOptions } from './builtins/function-shadowed-global.js';
export { localShadowedGlobalPlugin, type LocalShadowedGlobalOptions, type ShadowedGlobalFact } from './builtins/local-shadowed-global.js';
import { arrayGlobalAddressOfPlugin } from './builtins/array-global-address-of.js';
export { arrayGlobalAddressOfPlugin } from './builtins/array-global-address-of.js';
import { charLiteralEscapePlugin } from './builtins/char-literal-escape.js';
export { charLiteralEscapePlugin } from './builtins/char-literal-escape.js';
import { signBitTestPlugin } from './builtins/sign-bit-test.js';
export { signBitTestPlugin, createSignBitTestTransformer } from './builtins/sign-bit-test.js';
export { getGotoCleanupStats, resetGotoCleanupStats } from './builtins/goto-cleanup/index.js';
export type { GotoCleanupStats } from './builtins/goto-cleanup/index.js';
import { frameGroupLocalsPlugin } from './builtins/frame-group-locals.js';
import { warningCommentStripPlugin } from './builtins/ghidra-warning-facts.js';
export {
  warningCommentStripPlugin, collectWarningFacts, classifyWarning, isWarningComment,
  WARNING_TEMPLATES, TERMINAL_CALLEES, type WarningFact, type WarningTemplate, type WarningClass,
} from './builtins/ghidra-warning-facts.js';
export { frameGroupLocalsPlugin, frameTypeLayout, type FrameGroupLocalsOptions, type EscapeDecision, type RunTruncation, type TypeLayout as FrameTypeLayout } from './builtins/frame-group-locals.js';
import { stridedAccessPlugin } from './builtins/strided-access.js';
import { postStridedCountedLoopPlugin } from './builtins/post-strided-counted-loop.js';
import { loopStrideHoistPlugin } from './builtins/loop-stride-hoist.js';
import { reusedParamSlotPlugin } from './builtins/reused-param-slot.js';
export { reusedParamSlotPlugin, splitReusedParameterSlots, type ReusedParamSlotOptions } from './builtins/reused-param-slot.js';
import { splitLivesPlugin } from './builtins/split-lives.js';
export { splitLivesPlugin, splitLives, type SplitLivesOptions } from './builtins/split-lives.js';
export { stridedAccessPlugin, rewriteStridedAccesses, type StridedAccessOptions, type StructLayoutField } from './builtins/strided-access.js';
import { allocMacrosPlugin } from './builtins/alloc-macros.js';
export {
  allocMacrosPlugin, getAllocMacroStats, resetAllocMacroStats, allocMacroPreamble,
  allocMacroDefinition, allocNewSizeAssert, AllocMacroUse,
  type AllocMacrosOptions, type AllocMacroStats, type AllocUntouchedReason,
} from './builtins/alloc-macros.js';
import type { TransformPlugin } from './types.js';

/**
 * All built-in plugins in recommended registration order
 */
export const allBuiltinPlugins: TransformPlugin[] = [
  indirectCallCleanupPlugin, // Cleanup: strip jumptable warnings, clean fn-ptr casts (priority 5)
  immediateNotAddressPlugin,   // Correctness: &UNK_v for an unreferenced immediate v -> the constant v (priority 9)
  ...ghidraCleanupPlugins,
  biasedTableIndexPlugin,      // Correctness: *(byte*)((int)A + C + i) below the next table → Next[i - bias] (priority 12)
  indexBaseBeforeObjectPlugin, // Correctness: &DAT_x + i*C just below a global G → (uint8_t*)&G - d + i*C (priority 12)
  foldedAddressRebasePlugin,   // Correctness: a folded MOV X; SUB d address respelled X - n, from the instruction refs (priority 13)
  globalDistanceIndexPlugin,   // Correctness: (int)(p[-k].m + n) that is p - &G, from an encoded reference to G -> (int)((intptr_t)p - (intptr_t)&G) (priority 13)
  exactFloatConstantPlugin,    // Correctness: a float literal the decompiler rounded -> the exact value of the memory constant read (priority 8)
  globalRunClearPlugin,        // Correctness: memset(&G, 0, N) past G over the run of globals after it -> one clear per object (priority 13)
  adjShiftedPointerPlugin,     // Correctness: ADJ(p) on a shifted pointer -> (Container*)((char*)p - k), its containing record (priority 11)
  deadOutSlotStorePlugin,      // Correctness: a PUSH-reg slot store the next call overwrites through &local before any read -> dropped (priority 12.5)
  reusedParamSlotPlugin,       // Correctness: a dead parameter slot reused for a function pointer -> a funcdef local (priority 14)
  splitLivesPlugin,            // Correctness: values VC8 kept in one slot, merged into one variable -> a local per later value (priority 14.2)
  threeByteAccessPlugin,       // Correctness: *(uint3 *)p → d2_load24(p), exactly three bytes (priority 14)
  scalarPieceArithmeticPlugin, // Matching: a scalar local's x._N_M_ pieces as shifts and masks on the local (priority 14.5)
  typeNormalizePlugin,         // Cleanup: uint → uint32_t, undefined4 → auto/uint32_t (priority 15)
  pointerCastNormalizePlugin, // Cleanup: (int)&expr → (intptr_t)&expr, (uint32_t)&expr → (uintptr_t)&expr (priority 16)
  pseudoOpLowerPlugin,        // Cleanup: SUB/CONCAT/ZEXT/SEXT/CARRY/SBORROW → exact C++ (priority 20)
  testedValueArmPlugin,       // Matching: an if-chain arm that is the else arm at the tested constant -> dropped (priority 21.5)
  loopPhiElementCopyPlugin,   // Correctness: a loop-carried value merged into a local array element, stored by no instruction -> a local (priority 4.5)
  sunkStoreHoistPlugin,       // Correctness: a stack element store sunk past a read through its address -> back before the read (priority 21)
  fourccLiteralPlugin,        // Cleanup: (char[4])L'\x...' → "abcd" (priority 25)
  methodCallRewritePlugin,    // C++ method call rewrite (priority 25, disabled by default)
  nullptrCleanupPlugin,       // Cleanup: (Type*)0x0 → nullptr (priority 25)
  signedLiteralPlugin,        // Cleanup: 0xffffffff → -1 (priority 30)
  incrementSimplifyPlugin,    // Cleanup: x = x + 1 → x++ (priority 35)
  redundantNegationPlugin,    // Cleanup: x + -y → x - y (priority 40)
  bitfieldAccessPlugin,       // Cleanup: field_0xNN & MASK → bitfieldName (priority 45)
  callSiteOverrideCastPlugin, // Correctness: call through void*/code* → cast to the call-site override (priority 614)
  unsignedRangeComparePlugin, // Correctness: (x - lo) < n on an unsigned narrow/enum stays unsigned (priority 617)
  rangeReadInlinePlugin,      // Matching: a local holding a memory read that a two-compare constant range test reads is the read (priority 989.75)
  rangeTestFormPlugin,        // Matching: (unsigned)(x - lo) <= k guarding a branch -> lo <= x && x <= hi, VC8's ADD x,-lo (priority 989.8)
  shiftCountMaskPlugin,       // Matching: x << (n & 0x1f) -> x << n where n is proven to lie in [0, 31] (priority 621)
  zeroExtendSitePlugin,       // Matching: tag each byte/word mask a MOVZX computed (priority 3)
  zextSitePlugin,             // Correctness: tag each operation whose result the decompiler zero-extended (priority 3)
  shiftMultiplyPlugin,        // Fidelity: a * 2^k the original shifted -> (a << k) (priority 3)
  addNestingPlugin,           // Fidelity: x + a + b the p-code nests as x + (a + b); an in-place add as its own statement (priority 3)
  concatWidenPlugin,          // Fidelity: tag a CONCAT the p-code only widens; pseudo-op-lower drops its truncation (priority 3)
  signedDivideSitePlugin,     // Matching: tag each division of a cast dividend the original computes with IDIV (priority 3)
  truncatingRoundSitePlugin,  // Correctness: native-proven x87 truncation under an integer cast (priority 3)
  zeroExtendCastPlugin,       // Matching: a tagged x & 0xffff -> (uint16_t)x where value and type are kept (priority 622)
  compareFormPlugin,          // Fidelity: a comparison in the form its CMP/TEST and Jcc show (priority 3)
  repStringFormPlugin,        // Fidelity: a REP STOS fill as an index loop, a REP MOVS copy as memcpy, from the instruction (priority 4)
  narrowLocalWidenPlugin,     // Fidelity: a narrow local the original compares at four bytes is an int (priority 618)
  compareSignednessPlugin,    // Correctness: a comparison keeps the signedness its instructions show (priority 619)
  importAddressForwarderPlugin, // Platform: &InterlockedCompareExchange -> __stdcall forwarder (priority 31)
  comIUnknownCallPlugin,      // Platform: p->lpVtbl->Release(p) on IUnknown* → p->Release() (priority 616)
  subpieceAccessPlugin,       // Cleanup: expr._N_M_ → *(T *)((char *)expr + N) (priority 46)
  arrayCastAssignPlugin,      // Cleanup: a = (byte[4])x → *(uint32_t *)a = x (priority 16, before strip)
  vtableStoreCastPlugin,      // Cleanup: *(T**)x = name → *(T**)x = (T*)name (priority 48)
  arrayCastStripPlugin,       // Cleanup: drop (char[4])x array-type casts (priority 17)
  registerAliasParamPlugin,   // Correctness: fold a never-assigned register local onto its parameter (priority 40)
  extraoutSplicePlugin,       // Correctness: drop Ghidra's uninitialised extraout_* upper bytes (priority 41)
  sbbBranchlessPlugin,        // Cleanup: -(uint32_t)(cond) & addr → cond ? addr : nullptr (priority 42)
  branchlessSelectPlugin,     // Cleanup: (cond - 1 & mask) + off → cond ? off : off+mask (priority 43)
  hoistedReturnDropPlugin,    // Matching: a trailing arm's copy of the final return whose constant VC8 hoisted above the test goes (priority 59.9)
  earlyReturnPlugin,          // Readability: flatten nested if(C){...}return X; → if(!C)return X; ... (priority 60)
  commaExpandPlugin,          // Readability: lower comma/short-circuit side effects into statements + guards (priority 13)
  commaExpandLatePlugin,      // Readability: the same, on what goto structuring left (priority 59)
  armConstantCallPlugin,      // Matching: a call taking a constant chosen per if/else arm goes back into each arm (priority 59.4)
  nestCallPlugin,             // Matching: a temporary back into the argument list the original evaluated it in (priority 59.5)
  baseRegisterLoadPlugin,     // Matching: a call argument loaded into its own base register gets its local (priority 59.6)
  rotateIntrinsicPlugin,      // Matching: a shift pair the original rotates by more than 16 becomes _rotl/_rotr (priority 59.65)
  crtIntrinsicCallPlugin,     // Matching: a _CI* x87 math helper call is written as its <math.h> function (priority 59.66)
  callResultDividePlugin,     // Matching: a call result the original divides at once is divided in its assignment (priority 59.66)
  storeOrderPlugin,           // Matching: independent stores in the original's instruction order (priority 59.7)
  copybackDropPlugin,         // Matching: `B = A;` right after `A = B;` stores what B holds already and goes (priority 59.95)
  arrayFillCollapsePlugin,    // Cleanup: collapse arr[i]=0 runs into memset (priority 50)
  aggregateZeroInitPlugin,    // Matching: zero member stores that write a whole local become `T s = {0};` (priority 955)
  nativeConstantStorePlugin,
  aggregateTableInitPlugin,   // Matching: constant stores that fill a local record array become one initialiser (priority 956)
  gotoCleanupPlugin,          // Cleanup: if (cond) goto L; ... L: stmt; → if (!cond) { ... } stmt;
  redundantParenCleanupPlugin, // Cleanup: if((x)) → if(x) (priority 56)
  loopRotationUndoPlugin,     // Cleanup: if(C){do{...}while(C)} → while(C){...} (priority 56)
  offsetInductionIndexPlugin, // Fidelity: off = a - (int)b; do { *(off + (int)b); b++; } -> a[i], b[i] (priority 55.5)
  rotatedForLoopPlugin,       // Fidelity: if(C@X){i=X;do{...;step}while(C)} → for(i=X;C;step){...} (priority 56)
  shortCircuitFoldPlugin,     // Cleanup: if(a){if(b){...}} → if(a&&b){...} (priority 57)
  deadBranchCleanupPlugin,    // Cleanup: if(true)/if(false) dead branch elimination (priority 58)
  declInitMergePlugin,        // Cleanup: int x; x = expr; → int x = expr; (priority 60)
  recordGetterGuardPlugin,    // Matching: an inlined record getter's guard gets its pointer local, read through (priority 60.5)
  recordGetterSplitPlugin,    // Matching: a record getter's split range tests and null test become one conditional pointer again (priority 60.55)
  flagBitGetterPlugin,        // Matching: a flag bit the original ANDs in a register reads through a null-guarded getter (priority 989.9)
  hostTwinFoldPlugin,         // Matching: a header inline the callers expanded in place calls its forced-inline twin (priority 989.95)
  recordNullFoldPlugin,       // Matching: a null guard before a record lookup through the pointer goes into its condition (priority 60.56)
  getterTwinPlugin,           // Matching: a getter the callers expanded in place calls its forced-inline twin (priority 60.58)
  fieldPointerFoldPlugin,     // Matching: a field-pointer temporary goes; the field updated in place or the record held (priority 62.5)
  newResultTempPlugin,        // Matching: an allocation constructed in place gets a temporary; the result assigned after (priority 62.6)
  loopCopySinkPlugin,         // Matching: a loop-carried copy placed mid-body moves to the end of the body (priority 62.7)
  loopStepMergePlugin,        // Matching: a running loop variable split into a copy and a step from it is one variable (priority 62.72)
  countdownIndexForPlugin,    // Matching: a do-while counting an unread counter down from n >= 1 is a for loop up to n (priority 62.74)
  derefWalkLoopPlugin,        // Matching: a tail-link walk tests *pp, not a copy reloaded each round (priority 62.77)
  shiftDefPlugin,             // Matching: a call result every read shifts by one constant is shifted once, where it is stored (priority 62.8)
  paramSlotLocalPlugin,       // Matching: a local packed into a loaded parameter's slot gets its own variable back (priority 940)
  joinStoreTempPlugin,        // Matching: a member every arm stores into is stored once after the join, through a temporary (priority 970)
  callTargetHoldPlugin,       // Matching: a table handler tested and then called is held in a local, read once (priority 970.5)
  pointeeClearMemsetPlugin,   // Matching: zero stores to every member of *P the original makes from one register become the memset (priority 975)
  memberCopyAssignPlugin,     // Matching: piecewise copies of every byte of *P into a same-typed object are the struct assignment (priority 975.5)
  stormNextLinkPlugin,        // Matching: a flattened inline TSLink::NextLink(-1) becomes a call to the inline helper (priority 975)
  paramLoadOrderPlugin,       // Matching: field copies out of a parameter struct in the original's source order (priority 976)
  searchLoopExitPlugin,       // Matching: a search loop with its not-found exit printed twice loops on the pointer (priority 989.85)
  tailWalkRereadPlugin,       // Matching: a walk to a list's last node tests the link in memory, not a copy (priority 989.86)
  twinStepCoalescePlugin,     // Matching: two variables given one stepped value back to back are one, on a dataflow proof (priority 989.8645)
  rotatedStepWhilePlugin,     // Matching: a guarded do-while testing the copy its pointer is stepped to loops on the pointer (priority 989.865)
  copiedTestWhilePlugin,      // Matching: a loop testing a value of x through two copies tests and stores the value itself (priority 989.866)
  decidedBoolReturnPlugin,    // Matching: a bool `return v != 0;` a guard on v decided is the constant (priority 989.867)
  guardCopySinkPlugin,        // Matching: a copy of a value printed ahead of a guard on the value moves below it (priority 989.9)
  inlinedStrcpyPlugin,        // Matching: the byte loop VC8 expands strcpy into becomes the call (priority 989.9)
  accumulateSumPlugin,        // Matching: a sum of two single-use values accumulates into the first with += (priority 989.95)
  inPlaceOperandPlugin,       // Matching: a value worked on once before its one use is worked on in place, x OP= e (priority 989.951)
  loopCompareDifferencePlugin, // Matching: share a comparison loop's exit subtraction with its signed result (priority 989.952)
  dyingAccumulatorPlugin,     // Matching: a sum into a local that dies with its use updates the local, A op= E (priority 989.955)
  shortLocalWidenPlugin,      // Matching: a short local read only as an index is an int (priority 989.96)
  guardNullNestPlugin,        // Matching: a compound guard and a later null test of one return become one null-initialised test (priority 989.97)
  returnCopySplitPlugin,      // Matching: an else-if chain whose first arm falls into a constant return writes the return in that arm (priority 989.975)
  returnCopyJoinPlugin,       // Matching: an arm and a guard returning one constant before another final return become an else-if join (priority 989.98)
  joinConstantReturnPlugin,   // Matching: a zero return whose copy moves a register into EAX goes back to its join (priority 989.988)
  caseReturnBreakPlugin,      // Matching: a case ending in the return after its switch, one copy in the original, breaks (priority 989.987)
  linkRetestForPlugin,        // Matching: a walk to the last node the original re-tests after the copy becomes for (; p && p->next; p = p->next) (priority 989.986)
  linkSelectTailPlugin,       // Matching: a TSList::Next's two tail-duplicated returns become its one link pick (priority 989.985)
  sharedTailJoinPlugin,       // Matching: an arm ending in the statements after it becomes an if/else, the tail written once (priority 989.981)
  selectArgumentPlugin,       // Matching: a local set to one of two constants and read once by a call -> the select in the argument (priority 989.983)
  strlenDifferencePlugin,     // Matching: an inlined strlen scan's difference from its start is the length (priority 989.985)
  boolSelectFormPlugin,       // Matching: a materialised comparison spelled for the original's setcc or neg/sbb, from the compare sites (priority 989.99)
  compareBranchFormPlugin,    // Matching: a value-position comparison the original branched on -> a zeroed local set in one arm, from the compare sites (priority 989.991)
  compareValueFormPlugin,     // Matching: a comparison the original computed as a value -> one shared local, or an SBB select for a mask, from the compare sites (priority 989.9915)
  registerStoreSelectPlugin,  // Matching: two stores of one lvalue whose constant the original stores from a register become a select (priority 989.992)
  linkNextSelectPlugin,       // Matching: a loop-leaving sign test of a list link becomes the inlined next-node select and a null test (priority 989.993)
  heldAddressMemberPlugin,    // Matching: a member of the link an inlined TSLink member runs on is addressed through the local holding it (priority 989.994)
  stepFirstWalkPlugin,        // Matching: a list walk whose cursor the original reloads through itself steps first and frees a copy (priority 989.9945)
  paramCheckBlockPlugin,      // Matching: a Storm parameter check compiled as one neg/sbb mask chain -> a D2_CHECKS block (priority 980)
  inlinedCallRestorePlugin,   // Matching: a call where the decompiler printed an inlined helper's body (priority 0.5)
  gotoCrossesInitPlugin,      // Late: split T x=e; → T x; x=e; for goto-crossed locals (priority 700)
  haltSiteFoldPlugin,         // Cleanup: fold nLine/nAddress temporaries into the halt call, copy a shared halt tail to its jumps (priority 930)
  probeReturnStorePlugin,     // Fidelity: drop the stack probe's return address stored into the frame's top local (priority 12)
  assertOrderPlugin,          // Control-flow: if (c) { ..; return; } Halt; exit; -> if (!c) { Halt; exit; } ..; return; (priority 987)
  guardedCallRestorePlugin,   // Matching: a call where an inlined helper left its assertion and its value (priority 987.5)
  branchLayoutPlugin,         // Control-flow: if arms ordered as the original's addresses show (priority 988)
  caseLayoutPlugin,           // Control-flow: jump-table case groups ordered as the original's addresses show (priority 989)
  narrowCompareWidenPlugin,   // Matching: a byte/word local the original compares in a whole register becomes 32-bit (priority 989.985)
  jumpTableCasePlugin,        // Matching: a jump table's last case the decompiler folded into the code after the switch (priority 989.5)
  switchChainPlugin,          // Control-flow: if-chain the original counts down by subtraction -> switch (priority 44)
  switchChainLatePlugin,      // Control-flow: the same once more after arm-constant-call (priority 59.45)
  declOrderFixPlugin,         // Cleanup: reorder merged decls to respect initializer deps (priority 61)
  declScopeSinkPlugin,        // Cleanup: sink decls into single-use scope (priority 62)
  phiNodeTernaryPlugin,       // Cleanup: int x; if(c){x=a;}else{x=b;} → int x = c?a:b; (priority 63)
  boilerplateCleanupPlugin,   // Cleanup: Remove security cookies, simplify ERROR assertions (priority 500)
  allocMacrosPlugin,          // Cleanup: Fog allocator calls with a literal file/line -> D2_ALLOC_AT/D2_FREE_AT/D2_NEW_AT macros (priority 880)
  vtableCallPlugin,           // C++ vtable patterns (early)
  switchReconstructPlugin,    // Control flow reconstruction
  loopCanonicalizePlugin,
  arrayAccessPlugin,
  structFieldPlugin,
  unionArrowMemberPlugin, // Structs: U->f on a union of pointers held by value -> U.m->f, the one member whose pointee declares f (priority 52)
  bitfieldAliasLowerPlugin, // Structs: p->field_0xN the aggregate does not declare -> *((uint8_t*)p + N) (priority 55)
  enumConstantQualifyPlugin, // Enums: a constant two enums number differently -> <Enum>_ns::Name from the controlling type (priority 60)
  arrayBlockAssignPlugin, // Ghidra: whole-array assign -> memcpy/memset (priority 15)
  booleanCleanupPlugin,       // Cleanup: expr != false → expr (priority 50)
  ternarySimplifyPlugin,      // Boolean cleanup
  funcPtrLiteralPlugin,        // Cleanup: 0x5011f0 → FunctionName (priority 95)
  globalAddressLiteralPlugin,  // Correctness: a folded global address (incl. ~&g) → the symbol (priority 68)
  compilerLiteralPlugin,       // Correctness: a pooled string literal's label → the literal (priority 70)
  addressRunBoundPlugin,  // Correctness: a loop bound that is another global's address → a distance from the one being walked (priority 69)
  stridedAccessPlugin,    // Correctness: a strength-reduced byte offset / n*sizeof(T) interior constant -> T[i].f (priority 69.5)
  postStridedCountedLoopPlugin, // Fidelity: after the byte counter folds, recover a guarded counted for loop (priority 69.6)
  loopStrideHoistPlugin,       // Fidelity: compute an invariant byte stride before initializing its do-loop counter (priority 69.7)
  seedProductFoldPlugin,      // A seed step printed as a named product (priority 79)
  prngTransformPlugin,        // Pattern detection: PRNG (priority 80)
  prngTempCollapsePlugin,     // Cleanup: collapse PRNG temp variables (priority 85)
  seedRollStepPlugin,         // Matching: a seed step written back into its seed is the roll call (priority 619.5)
  seedRollLimitedPlugin,      // Matching: a draw below a limit, if/else on a power of two, is the limited roll (priority 619.6)
  voidReturnCleanupPlugin,    // Cleanup: trailing return; in void functions (priority 90)
  undefinedGotoLabelPlugin,   // Control-flow: define dropped Ghidra goto targets (priority 95)
  underscoreStorageAliasPlugin, // Declaration: bind `_<global>` to the global and `_<crt>(` to the CRT name (priority 599)
  underscoreSlotLocalPlugin,  // Declaration: synthesize Ghidra `_<base>` slot-locals (priority 95)
  phantomLocalSynthesisPlugin, // Declaration: synthesize Ghidra auto-name phantoms uVar3/unique0x… (priority 601)
  switchPointerNormalizePlugin, // Cleanup: strip pointer casts from pointer-typed switch condition + case labels (priority 40)
  switchCaseSignednessPlugin, // Type: sign the switch control when the switch carries a negative case label (priority 605)
  switchCaseDedupPlugin, // Control-flow: drop a repeated case value / second default in one switch (priority 691)
  duplicateLabelUniquifyPlugin, // Control-flow: rename the 2nd+ copy of a duplicated Ghidra label, retarget its gotos (priority 690)
  labelMacroCollisionPlugin, // Cleanup: rename goto labels colliding with Win32/CRT macros — ERROR/DELETE/… (priority 41)
  gotoLabelCanonicalPlugin,  // Control-flow: Ghidra-named labels spelled as default labels while the goto passes run (priority 1)
  gotoLabelRestorePlugin,    // Control-flow: the labels left standing get their Ghidra names back (priority 985)
  labelUnreferencedDropPlugin, // Control-flow: drop every label no goto of its function targets, after all goto passes (priority 986)
  funcdefCastCollapsePlugin,  // Type: collapse (Funcdef*) casts to (Funcdef) (priority 70)
  funcPtrArgCastPlugin,       // Type: cast a function address passed to a differing funcdef param (priority 71)
  pointerAssignCastPlugin,    // Type: insert reinterpret cast on pointer-to-pointer assignments (priority 600)
  callArgCastPlugin,          // Type: cast a call argument to its declared parameter type (priority 610)
  pointerCompareCastPlugin,   // Type: cast one side of a distinct-pointer comparison (priority 615)
  returnCastPlugin,           // Type: cast a returned pointer to the declared return type (priority 616)
  floatPointerBitcastPlugin,  // Type: reinterpret the four bytes a float/pointer cast moves (priority 618)
  arithIdiomsPlugin,          // Matching: division/remainder/64-bit helper idioms -> the operator (priority 619)
  pow2RemainderPlugin,        // Matching: VC8's signed remainder by 2^k (and; jns; dec; or; inc) -> x % 2^k (priority 51)
  narrowCastThroughUintptrPlugin, // Type: route a pointer->narrow-integer cast through uintptr_t (priority 620)
  unionValueMemberPlugin,         // Type: Ghidra's ((T*)value).member of a slot union -> (M)value (priority 6)
  contextRegisterFieldPlugin,     // Portability: x86-only CONTEXT registers through platform-header accessors, the member access itself on x86 (priority 996)
  stormTagWordPlugin,             // Portability: a Storm link's sign-tagged word in an intptr_t local, (intptr_t)p link offsets, T** back-link slots (priority 994.6)
  pointerWordCastPlugin,          // Portability: address arithmetic through int -> (char*)p + K / intptr_t / uintptr_t, same value and type (priority 995)
  sdkHandleConstantPlugin,        // Portability: (HKEY)0x80000001 -> HKEY_CURRENT_USER, a loader's (LPCSTR)id -> MAKEINTRESOURCEA(id) (priority 994)
  assignCastPlugin,           // Type: cast an assigned value to its slot's declared type (priority 615)
  overloadPinCastPlugin,      // Type: exact type of the shared-name member whose address the body takes (priority 627)
  unprototypedCallCastPlugin, // Type: give a FARPROC call the parameter list C left unspecified (priority 622)
  ehStateGuardPlugin,         // C++ EH: a one-state frame as the local guard object VC8 builds it for (priority 988)
  sizelessPointerArithPlugin, // Type: void*/function-pointer arithmetic as byte arithmetic on uint8_t* (priority 626)
  baseClassAccessPlugin,      // Structs: p->super_B.m -> p->m, &p->super_B -> p, f((B*)derived) -> f(derived) for real base classes (priority 625)
  memberCallPlugin,           // C++: C::Fn(&obj, a) -> obj.Fn(a) for a non-static member, the receiver param -> this (priority 960)
  charArrayDwordAssignPlugin, // Type: charArray = scalar -> *(uint32_t*)charArray = scalar (priority 75)
  reservedFieldRenamePlugin,  // Cleanup: ->int → ->int_ for header-renamed keyword fields (priority 47)
  rootScopeQualifyPlugin,     // Cleanup: crashy::vftable → ::vftable for root-scope symbols (priority 48)
  namespaceShadowQualifyPlugin, // Cleanup: Game::Launcher::f → ::Game::Launcher::f when an enclosing scope shadows `Game` (priority 49)
  qualifiedNameCleanupPlugin, // Cleanup: A::A::f → A::f, VisualStudio::f → f, f_exref → f (priority 46)
  enclosingNamespaceStripPlugin, // Cleanup: drop the enclosing namespace prefix from a reference (priority 900, last)
  functionNameReconcilePlugin, // Cleanup: respell a reference with the declaration's name+namespace (priority 20)
  globalAliasResolvePlugin,   // Cleanup: respell a secondary Ghidra label with its address's primary label (priority 19)
  tebFieldAccessPlugin,       // Cleanup: a thread-environment-block label as that field of NtCurrentTeb() (priority 20)
  sehLoweringPlugin,          // Correctness: an EH3/EH4 __try frame -> the D2_SEH_TRY macros (priority 680)
  thisParamRewritePlugin,     // Cleanup: __thiscall `this` → the free function's param name (priority 46)
  stackFrameAddressPlugin,    // Cleanup: `&stack0xNNNN` → the frame slot that owns it (priority 520)
  shadowedTypeQualifyPlugin,  // Cleanup: (Draw**)x → (::Draw**)x when a same-named namespace shadows the type (priority 47)
  functionShadowedGlobalPlugin,  // Cleanup: bare x → ::x when a same-named function hides the root-scope global (priority 49)
  localShadowedGlobalPlugin,     // Correctness: a global token a same-named parameter or local hides → ::x, from the markup (priority -1)
  arrayGlobalAddressOfPlugin, // Cleanup: &X_ARRAY_<hex> → X_ARRAY_<hex> (priority 46)
  charLiteralEscapePlugin,    // Cleanup: '²' → '\xb2' (priority 46)
  signBitTestPlugin,          // Matching: byte and key-state sign predicates become bit masks (priority 989.995)
  memoryPatternsPlugin,       // Pattern detection (late)
  frameGroupLocalsPlugin,     // Correctness: a contiguous frame run whose first slot's address escapes -> one struct-typed local (priority 950)
  warningCommentStripPlugin,  // Cleanup: drop Ghidra WARNING comments; warnings.tsv carries them (priority 990, last)
];

// ============================================
// REGISTER BUILT-IN PLUGINS
// ============================================

import { defaultRegistry, registerPlugins } from './registry.js';

// Auto-register all built-in plugins
registerPlugins(defaultRegistry, allBuiltinPlugins);
