import { describe, it } from 'node:test';
import assert from 'node:assert';
import { parseStoreBaseRow, printsLinkStep, printsMemberAddress } from './store-bases.js';
import { parseFunctionFacts, selectFacts } from './function-facts.js';

describe('store-bases row', () => {
  it('parses stores off a register and LEAs into one', () => {
    assert.deepStrictEqual(parseStoreBaseRow('33\t24:0.l.EDX;26:0.s.EDX.4|1.s.EAX.-8'), {
      lineCount: 33,
      lines: [
        [24, [{ ord: 0, kind: 'l', reg: 'EDX', disp: 0 }]],
        [26, [{ ord: 0, kind: 's', reg: 'EDX', disp: 4 }, { ord: 1, kind: 's', reg: 'EAX', disp: -8 }]],
      ],
    });
  });

  // DRLGROOMEX_FreeDrlgRoomTile 0066b4f0: `mov esi, [esi + 4]`, the cursor stepped through itself.
  it('parses a load of a register off itself', () => {
    assert.deepStrictEqual(parseStoreBaseRow('12\t7:0.r.ESI.4'), {
      lineCount: 12, lines: [[7, [{ ord: 0, kind: 'r', reg: 'ESI', disp: 4 }]]],
    });
    assert.strictEqual(parseStoreBaseRow('12\t7:0.r.ESI'), null);
  });

  it('reads a list walk that saves the next link and steps to it', () => {
    assert.ok(printsLinkStep('  while (p != 0) {\n    pNext = p->pNext;\n    Free(p);\n    p = pNext;\n  }\n'));
    assert.ok(!printsLinkStep('  pNext = p->pNext;\n  Free(p);\n'));
    const text = 'void f(T *p) {\n  while (p != 0) {\n    n = p->next;\n    g(p);\n    p = n;\n  }\n}\n';
    const out = parseFunctionFacts('F\t0066b4f0\tself\t1f\t10\t1\nW\t0066b4f0\t8\t3:0.r.ESI.4\nD\t\n');
    assert.deepStrictEqual(selectFacts(text, '0066b4f0', out.rows.get('0066b4f0')!, false).storeBases?.lines, [[3, [{ ord: 0, kind: 'r', reg: 'ESI', disp: 4 }]]]);
  });

  it('rejects a malformed or empty row', () => {
    assert.strictEqual(parseStoreBaseRow('33\t'), null);
    assert.strictEqual(parseStoreBaseRow('33\t24:0.x.EDX'), null);
    assert.strictEqual(parseStoreBaseRow('33\t24:0.s.EDX'), null);
  });

  it('reaches the facts through the script output', () => {
    const text = 'void f(T *p) {\n  q = &p->m_link;\n  (p->m_link).m_next = 0;\n}\n';
    const out = parseFunctionFacts('F\t006023b0\tself\t1f\t10\t1\nW\t006023b0\t4\t2:0.l.EDX;3:0.s.EDX.4\nD\t\n');
    const row = out.rows.get('006023b0');
    assert.ok(row && printsMemberAddress(text));
    assert.strictEqual(selectFacts(text, '006023b0', row, false).storeBases?.lines.length, 2);
    assert.strictEqual(selectFacts('void f() {}\n', '006023b0', row, false).storeBases, undefined);
  });
});
