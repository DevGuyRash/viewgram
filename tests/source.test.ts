import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mermaidBlocks,locateSource,replaceSource,labelEdit,applyLabel,encodeLabel,decodeLabel} from '../src/viewer/source';

test('fenced source edits preserve note boundaries, newline convention and later diagrams',()=>{
 const note='# Note\r\n\r\n```mermaid\r\nflowchart LR\r\n A[First] --> B[Second]\r\n```\r\nTail\r\n~~~mermaid\r\npie\r\n "x": 2\r\n~~~\r\n';
 const blocks=mermaidBlocks(note);assert.equal(blocks.length,2);assert.equal(blocks[0]!.line,2);
 const snap=locateSource(note,{line:2});const changed=replaceSource(note,snap,'flowchart LR\n A[New] --> B[Second]');
 assert.equal(changed,'# Note\r\n\r\n```mermaid\r\nflowchart LR\r\n A[New] --> B[Second]\r\n```\r\nTail\r\n~~~mermaid\r\npie\r\n "x": 2\r\n~~~\r\n');
});
test('ambiguous, stale and fence-breaking edits are rejected',()=>{
 const note='```mermaid\nflowchart LR\n A-->B\n```\n';const snap=locateSource(note);
 assert.throws(()=>locateSource(note+note),/safely/);assert.throws(()=>replaceSource(note+'new',snap,'pie'),/changed/);assert.throws(()=>replaceSource(note,snap,'```\nBAD'),/fences/);
});
test('flowchart targeted labels escape syntax and HTML-sensitive characters',()=>{
 const source='flowchart LR\n A["Old"] --> B[Second]\n';const edit=labelEdit(source,{id:'A',label:'Old',kind:'node'});assert.ok(edit);
 const value='a "quote" & <tag> [x] {y} | ; # \\ `\nnext';const result=applyLabel(source,edit,value);
 assert.equal(decodeLabel(encodeLabel(value)),value);assert.equal(result,'flowchart LR\n A["'+encodeLabel(value)+'"] --> B[Second]\n');
 assert.equal(labelEdit('pie\n "A": 2',{id:'A',label:'A',kind:'slice'}),null);
});
test('duplicate node declarations never pick an arbitrary label',()=>{
 assert.equal(labelEdit('flowchart LR\n A[One]-->B\n A[Two]-->C',{id:'A',label:'One',kind:'node'}),null);
});
test('Mermaid-looking fences inside other fenced code are not editable blocks',()=>{
 const doc='````markdown\n```mermaid\nflowchart LR\n A-->B\n```\n````\n';
 assert.deepEqual(mermaidBlocks(doc),[]);
});
test('rounded and subroutine labels preserve their native shape delimiters',()=>{
 for(const [open,close] of [['[(',')]'],['([','])'],['[[',']]'],['((', '))'],['{{','}}']]){
  const source=`flowchart LR\n A${open}"Old"${close} --> B\n`;const edit=labelEdit(source,{id:'A',label:'Old',kind:'node'});assert.ok(edit,source);assert.equal(edit.value,'Old');assert.equal(applyLabel(source,edit,'New'),`flowchart LR\n A${open}"New"${close} --> B\n`);
 }
});
test('node-shaped text inside another label or comment never becomes an editable declaration',()=>{
 assert.equal(labelEdit('flowchart LR\n B["A[Thing]"]\n A-->B',{id:'A',label:'Thing',kind:'node'}),null);
 assert.equal(labelEdit('flowchart LR\n %% A[Thing]\n A-->B',{id:'A',label:'Thing',kind:'node'}),null);
});
test('targeted label offsets remain UTF-16 correct after astral Unicode',()=>{
 const source='flowchart LR\n B["😀"] --> A["Old"]\n';const edit=labelEdit(source,{id:'A',label:'Old',kind:'node'});assert.ok(edit);assert.equal(applyLabel(source,edit,'New'),'flowchart LR\n B["😀"] --> A["New"]\n');
});
test('bare nodes never edit a declaration with a punctuation-prefixed ID',()=>{
 for(const id of ['X-A','X.A']) assert.equal(labelEdit(`flowchart LR\n${id}[A]\nA --> ${id}\n`,{id:'A',label:'A',kind:'node'}),null);
 const source='flowchart LR\nX-->A[Old]\n';const edit=labelEdit(source,{id:'A',label:'Old',kind:'node'});assert.ok(edit);assert.equal(applyLabel(source,edit,'New'),'flowchart LR\nX-->A["New"]\n');
});
test('source ranges require one fenced block and use current shifted positions',()=>{
 const block='```mermaid\nflowchart LR\nA[Same]\n```\n';const note=block+block+block;
 assert.equal(locateSource(note,{line:8,endLine:11}).start,mermaidBlocks(note)[2]!.start);
 assert.throws(()=>locateSource(note,{line:0,endLine:11}),/safely/);
 assert.throws(()=>locateSource(note,{line:3,endLine:4}),/safely/);
});

test('list fences expose deindented source and keep Markdown prefix and neighbors on save', () => {
  for (const [item, indent, newline] of [['- diagram', '  ', '\n'], ['1. diagram', '   ', '\r\n']] as const) {
    const before = ['```mermaid', 'flowchart TD', '  X --> Y', '```', '', item, '', indent + '~~~mermaid', ''].join(newline);
    const raw = [indent + 'flowchart LR', '', indent + '  A --> B', ''].join(newline);
    const after = [indent + '~~~', '', 'Following paragraph', '', '- Next item', ''].join(newline);
    const note = before + raw + after;
    const snapshot = locateSource(note, { line: 7, endLine: 11 });
    assert.equal(snapshot.source, ['flowchart LR', '', '  A --> B', ''].join(newline));
    assert.equal(note.slice(snapshot.start, snapshot.end), raw);

    const replacement = 'flowchart LR\n  A --> C\n\n    C --> D\n';
    const expected = [indent + 'flowchart LR', indent + '  A --> C', '', indent + '    C --> D', ''].join(newline);
    const changed = replaceSource(note, snapshot, replacement);
    assert.equal(changed, before + expected + after);
    assert.equal(locateSource(changed, { line: 7, endLine: 12 }).source, replacement.replaceAll('\n', newline));
    assert.equal(locateSource(changed, { line: 0, endLine: 3 }).source, ['flowchart TD', '  X --> Y', ''].join(newline));
    assert.throws(() => replaceSource(note, snapshot, 'flowchart LR\n\n~~~'), /fences/);
  }
});

test('unproven list indentation and unsupported containers are not mistaken for neighboring fences', () => {
  const note = [
    '- A list item', '',
    '  ```mermaid', '  flowchart LR', 'Out of the list', '```',
    '', '```mermaid', 'flowchart TD', '  Good --> Later', '```', '',
    '> ```mermaid', '> flowchart LR', '> ```', '',
    '- Outer', '  1. Inner', '', '     ```mermaid', '     flowchart LR', '     ```', '',
  ].join('\n');
  assert.throws(() => locateSource(note, { line: 2, endLine: 5 }), /safely/);
  assert.throws(() => locateSource(note, { line: 12, endLine: 14 }), /safely/);
  assert.throws(() => locateSource(note, { line: 19, endLine: 21 }), /safely/);
  // Reading view may report a whole section rather than the individual fence.
  assert.throws(() => locateSource(note, { line: 2, endLine: 10 }), /safely/);
  assert.throws(() => locateSource(note, { line: 7, endLine: 14 }), /safely/);
  assert.throws(() => locateSource(note, { line: 7, endLine: 21 }), /safely/);
  assert.equal(locateSource(note, { line: 7, endLine: 10 }).source, 'flowchart TD\n  Good --> Later\n');
});

test('a mixed-section hint starting inside an unsupported block cannot edit the next chart', () => {
  const note = [
    '> ```mermaid', '> flowchart LR', '> ```', '',
    '```mermaid', 'flowchart TD', '  Good --> Later', '```', '',
  ].join('\n');
  assert.throws(() => locateSource(note, { line: 1, endLine: 7 }), /safely/);
  assert.equal(locateSource(note, { line: 4, endLine: 7 }).source, 'flowchart TD\n  Good --> Later\n');
});

test('nested Markdown example contents never masquerade as editable Mermaid', () => {
  const source = 'flowchart LR\n  A --> B\n';
  const chart = '```mermaid\n' + source + '```\n';
  for (const literalLines of [[], ['      ````']]) {
    const lines = ['- ````markdown', ...literalLines, '  ```mermaid', '  flowchart LR', '    A --> B', '  ```', '  ````', '', ''];
    const example = lines.join('\n');
    const note = example + chart;
    const chartLine = lines.length - 1;
    assert.deepEqual(mermaidBlocks(note).map(block => block.line), [chartLine]);
    assert.throws(() => locateSource(note, { line: 0, endLine: chartLine + 3 }), /safely/);
    assert.throws(() => locateSource(note, { line: 1, endLine: chartLine - 2 }), /safely/);
    const target = locateSource(note, { line: chartLine, endLine: chartLine + 3 });
    assert.equal(target.source, source);
    const changed = 'flowchart TD\n  New --> Saved\n';
    assert.equal(replaceSource(note, target, changed), example + chart.replace(source, changed));
  }
});

test('unrecognized Mermaid fence metadata never falls through to the next diagram', () => {
  const note = [
    '```mermaid chart-title', 'flowchart LR', '  Wrong --> Target', '```', '',
    '```mermaid', 'flowchart TD', '  Good --> Later', '```', '',
  ].join('\n');
  assert.throws(() => locateSource(note, { line: 0, endLine: 8 }), /safely/);
  assert.throws(() => locateSource(note, { line: 1, endLine: 8 }), /safely/);
  assert.equal(locateSource(note, { line: 5, endLine: 8 }).source, 'flowchart TD\n  Good --> Later\n');
});
