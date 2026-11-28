import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Window } from 'happy-dom';
import { SemanticHighlighter, type SemanticTarget } from '../src/viewer/semantics';
import { sourceElement } from '../src/viewer/source-mapping';
import { setDomCreationPlatform } from '../src/viewer/dom';
import { browserDomCreation } from '../demo/browser-dom.mjs';
setDomCreationPlatform(browserDomCreation);

test('Pele 1.13 flowchart output preserves SVG identities, edit mapping and direction without browser geometry', () => {
  const window = new Window();
  const fixture = (file: string) => readFileSync(new URL('./fixtures/pele/' + file, import.meta.url), 'utf8');
  window.document.body.innerHTML = fixture('flowchart.svg');
  const svg = window.document.querySelector('svg')! as unknown as SVGSVGElement;
  const original = svg.outerHTML;
  const select = (selector: string) => svg.querySelector(selector)!;
  const a = select('g.pele-node[data-id="A"]');
  const b = select('g.pele-node[data-id="B"]');
  const edge = select('g.pele-edge[data-id="L_A_B_0"]');
  const label = select('g.pele-edge-label[data-id="L_A_B_0"]');
  const edits: SemanticTarget[] = [];
  const viewer = new SemanticHighlighter(svg, target => edits.push(target));
  a.querySelector('rect')!.dispatchEvent(new window.MouseEvent('dblclick', { bubbles: true }) as unknown as Event);
  assert.deepEqual(edits, [{ id: 'A', label: 'Shared label', kind: 'node' }]);
  const source = fixture('flowchart.mmd');
  const edit = sourceElement(source, edits[0]!);
  assert.equal(edit.label?.start, source.indexOf('"Shared label"'));
  assert.equal(edit.relationships.length, 1);
  assert.equal(edge.getAttribute('data-kmv-relation'), null);
  viewer.setSource(source);
  b.dispatchEvent(new window.PointerEvent('pointerover', { bubbles: true }) as unknown as Event);
  assert.equal(edge.getAttribute('data-kmv-relation'), 'incoming');
  assert.equal(label.getAttribute('data-kmv-relation'), 'incoming');
  viewer.dispose();
  assert.equal(svg.outerHTML, original);
});

test('Pele authored edge ID wins over a generated-looking pair, and no source never claims a pair', () => {
  const window = new Window();
  const fixture = (file: string) => readFileSync(new URL('./fixtures/pele/' + file, import.meta.url), 'utf8');
  window.document.body.innerHTML = fixture('named.svg');
  const svg = window.document.querySelector('svg')! as unknown as SVGSVGElement;
  const hover = (id: string) => svg.querySelector(`g.pele-node[data-id="${id}"]`)!
    .dispatchEvent(new window.PointerEvent('pointerover', { bubbles: true }) as unknown as Event);
  const edge = svg.querySelector('g.pele-edge[data-id="L_C_D_0"]')!;
  const viewer = new SemanticHighlighter(svg);
  hover('C'); assert.equal(edge.getAttribute('data-kmv-relation'), null);
  viewer.setSource(fixture('named.mmd'));
  hover('C'); assert.equal(edge.getAttribute('data-kmv-relation'), null);
  hover('A'); assert.equal(edge.getAttribute('data-kmv-relation'), 'outgoing');
  hover('B'); assert.equal(edge.getAttribute('data-kmv-relation'), 'incoming');
  viewer.dispose();
});

test('Pele rewritten edge ID collision does not invent an association with another source pair', () => {
  const window = new Window();
  const fixture = (file: string) => readFileSync(new URL('./fixtures/pele/' + file, import.meta.url), 'utf8');
  window.document.body.innerHTML = fixture('colliding.svg');
  const svg = window.document.querySelector('svg')! as unknown as SVGSVGElement;
  const viewer = new SemanticHighlighter(svg);
  viewer.setSource(fixture('colliding.mmd'));
  svg.querySelector('g.pele-node[data-id="A"]')!.dispatchEvent(new window.PointerEvent('pointerover', { bubbles: true }) as unknown as Event);
  assert.equal(svg.querySelectorAll('g.pele-edge[data-kmv-relation]').length, 0);
  viewer.dispose();
});
