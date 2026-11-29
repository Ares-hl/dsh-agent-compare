import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { createServer } from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { runBrowserCheck } from '../lib/core/checks.js'

const output = await mkdtemp(path.join(os.tmpdir(), 'ac-browser-text-'))
const server = createServer((request, response) => {
  if (request.url === '/favicon.ico') { response.writeHead(204).end(); return }
  response.setHeader('Content-Type', 'text/html; charset=utf-8')
  response.end(`<!doctype html><html><body>
    <p>Account <strong>settings</strong></p><p hidden>Private draft</p>
    <p style="display:none">Hidden confirmation</p><p id="ready"></p>
    <p style="opacity:0">Pending <em>approval</em></p>
    <p style="opacity:0">Receipt available</p><p>Receipt <strong>available</strong></p>
    <p>Final <span style="opacity:0">settlement</span></p>
    <p style="opacity:0">Sequential tokens</p><div>Sequential</div><div>tokens</div>
    <p style="text-transform:uppercase">audit <b>complete</b><i style="opacity:0"> private</i></p>
    <p><span style="display:contents">Nested <b>details</b></span></p>
    <div style="visibility:hidden"><span style="visibility:visible">Visible exception</span></div>
    <p id="fade" style="opacity:0">Ready after fade</p>
    <button id="save">Save</button><p id="status" role="status"></p>
    <script>
      setTimeout(() => document.querySelector('#ready').textContent = ['Page','ready'].join(' '), 1100)
      document.querySelector('#save').onclick = () => setTimeout(() =>
        document.querySelector('#status').textContent = ['Changes','saved'].join(' '), 600)
      setTimeout(() => { document.querySelector('#fade').style.opacity = '1' }, 1800)
      const internalLabel = 'Internal marker'
    </script>
  </body></html>`)
})
try {
  await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve))
  const url = 'http://127.0.0.1:' + server.address().port
  const exercise = (name, expectText, steps) => runBrowserCheck(url, { expectText, steps, mobileShot: false }, path.join(output, name + '.png'))
  const shown = await exercise('shown', 'Page ready', [{ expectText: 'Account settings' }, { click: '#save' }, { expectText: 'Changes saved' }])
  assert.equal(shown.outcome, 'passed', shown.reason)
  assert.ok(shown.steps.every(step => step.ok))
  const hidden = await exercise('hidden', 'Private draft', [{ expectText: 'Hidden confirmation' }, { expectText: 'Internal marker' }, { expectText: 'Absent text' }])
  assert.equal(hidden.outcome, 'failed')
  assert.match(hidden.reason, /Private draft/)
  assert.deepEqual(hidden.steps.map(step => step.ok), [false, false, false])
  const faded = await exercise('faded', 'Ready after fade', [
    { expectText: 'Receipt available' }, { expectText: 'AUDIT COMPLETE' },
    { expectText: 'Nested details' }, { expectText: 'Visible exception' },
  ])
  assert.equal(faded.outcome, 'passed', faded.reason)
  const transparent = await exercise('transparent', 'Pending approval', [{ expectText: 'Final settlement' }, { expectText: 'Sequential tokens' }])
  assert.equal(transparent.outcome, 'failed', 'Text inside a fully transparent parent must not qualify a page')
  assert.match(transparent.reason, /Pending approval/)
  assert.equal(transparent.steps[0].ok, false, 'A partially transparent phrase must not qualify an interaction')
  assert.equal(transparent.steps[1].ok, false, 'A hidden sentence cannot borrow visible words from different paragraphs')
  console.log('Rendered text verified across delayed actions, nested and transparent elements, and duplicate messages.')
} finally {
  server.closeAllConnections()
  if (server.listening) await new Promise(resolve => server.close(resolve))
  await rm(output, { recursive: true, force: true })
}
