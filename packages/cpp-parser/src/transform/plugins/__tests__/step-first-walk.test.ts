/**
 * A list walk whose cursor the original reloads through itself (`mov esi, [esi + 4]`) steps
 * first and frees a copy (step-first-walk); one that loads the link into another register
 * keeps the saved next link.
 */

import { describe, it } from 'node:test';
import assert from 'node:assert';
import { parse } from '../../../parser/index.js';
import { emit } from '../../../emit/index.js';
import type { AnyNode } from '../../../ast/nodes.js';
import { stepFirstWalkPlugin, type StepFirstWalkOptions } from '../builtins/step-first-walk.js';

const flat = (s: string) => s.replace(/\s+/g, ' ').trim();

/** The step `N = V->F;` sits on `line` of the code; `kind` is its load's fact. */
function run(lines: string[], line: number, kind: 'r' | 's' | 'l' = 'r'): string {
  const opts: StepFirstWalkOptions = { storeBases: new Map([[line, [{ ord: 0, kind, reg: 'ESI', disp: 4 }]]]) };
  return flat(emit(stepFirstWalkPlugin.createTransformer(opts)(parse(lines.join('\n'))) as AnyNode));
}

// DRLGROOMEX_FreeDrlgRoomTile 0066b4f0.
const TILE = [
  'void f(Pool* pMemory, Room* pRoomEx) {',
  '  Node* pNextTileGrid;',
  '  Node* pTileGrid;',
  '  pTileGrid = pRoomEx->pRoomTileNodes;',
  '  while (pTileGrid != (Node*)0x0) {',
  '    pNextTileGrid = pTileGrid->pRoomTileNext;',
  '    FreeServerMemory(pMemory, pTileGrid, "x.cpp", 0x58, 0);',
  '    pTileGrid = pNextTileGrid;',
  '  }',
  '  pRoomEx->pRoomTileNodes = (Node*)0x0;',
  '}',
];

describe('step-first-walk', () => {
  it('steps the cursor first where its register is reloaded through itself', () => {
    assert.strictEqual(run(TILE, 6),
      'void f(Pool* pMemory, Room* pRoomEx) { Node* pNextTileGrid; Node* pTileGrid; pTileGrid = pRoomEx->pRoomTileNodes; '
      + 'while (pTileGrid != (Node*)0x0) { pNextTileGrid = pTileGrid; pTileGrid = pTileGrid->pRoomTileNext; '
      + 'FreeServerMemory(pMemory, pNextTileGrid, "x.cpp", 0x58, 0); } pRoomEx->pRoomTileNodes = (Node*)0x0; }');
  });

  it('keeps the save-next walk, whose link goes to another register (FreePlayerList 004dc2b0)', () => {
    const out = run(TILE, 6, 's');
    assert.match(out, /pNextTileGrid = pTileGrid->pRoomTileNext; FreeServerMemory\(pMemory, pTileGrid,/);
    assert.match(run(TILE, 7), /pNextTileGrid = pTileGrid->pRoomTileNext;/);
  });

  it('declares the copy where the loop declared the saved link, and turns a rotated loop', () => {
    const out = run([
      'void f(Pool* m, Node* p) {',
      '  do {',
      '    Node* pNext;',
      '    pNext = p->next;',
      '    Free(m, p);',
      '    p = pNext;',
      '  } while (pNext != 0);',
      '}',
    ], 4);
    assert.strictEqual(out, 'void f(Pool* m, Node* p) { do { Node* pNext = p; p = p->next; Free(m, pNext); } while (p != 0); }');
  });

  it('refuses where the body reads the saved link, stores the cursor or jumps', () => {
    const body = (s: string) => run([
      'void f(Node* p) {', '  Node* n;', '  while (p) {', '    n = p->next;', `    ${s}`, '    p = n;', '  }', '}',
    ], 4);
    assert.match(body('g(p, n);'), /n = p->next; g\(p, n\); p = n;/);
    assert.match(body('if (g(p)) p = 0;'), /n = p->next;/);
    assert.match(body('if (g(p)) break;'), /n = p->next;/);
    assert.match(body('g(p);'), /n = p; p = p->next; g\(n\);/);
  });

  it('refuses where the saved link is named after the loop', () => {
    const out = run([
      'void f(Node* p) {', '  Node* n;', '  while (p) {', '    n = p->next;', '    g(p);', '    p = n;', '  }', '  h(n);', '}',
    ], 4);
    assert.match(out, /n = p->next; g\(p\); p = n;/);
  });
});
