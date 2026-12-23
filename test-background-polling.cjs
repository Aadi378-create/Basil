const assert = require('node:assert/strict'), fs = require('node:fs'), vm = require('node:vm')
const app = fs.readFileSync('app.js', 'utf8')
const functions = app.slice(app.indexOf('// Background polling policy.'))
let now = 0, focused = true, reads = 0
const events = {}
const host = {
  Date: { now: () => now }, document: { hidden: false, hasFocus: () => focused, addEventListener: (n, f) => events[n] = f },
  window: { addEventListener: (n, f) => events[n] = f },
  setInterval: f => events.interval = f, refreshServiceState: () => {},
  data: { role: 'guest', orders: [] }, guest: () => host.data.role === 'guest',
  local: {}, session: null, polling: false, busy: false, refresh: () => { reads++ }
}
vm.runInNewContext(functions, host)
assert.equal(reads, 1)
host.document.hidden = true; events.visibilitychange()
now += 120000; events.interval(); assert.equal(reads, 1, 'hidden pauses background reads')
focused = false; host.document.hidden = false; events.visibilitychange()
assert.equal(reads, 1, 'visible but unfocused still paused')
focused = true; events.focus(); events.visibilitychange(); events.interval()
assert.equal(reads, 2, 'focus plus visibility resumes once')
now += 60001; events.interval(); assert.equal(reads, 2, 'idle diner pauses')
events.pointermove(); events.keydown(); events.interval(); assert.equal(reads, 3, 'returning activity resumes once')
focused = false; events.blur(); now += 1000; events.interval(); assert.equal(reads, 3)
focused = true; host.busy = true; events.focus(); events.interval(); assert.equal(reads, 3, 'do not race intentional action')
host.busy = false; events.interval(); events.interval(); assert.equal(reads, 4, 'one refresh once action clears')
host.data.role = 'chef'; now += 60001; events.interval(); assert.equal(reads, 5, 'focused kitchen does not time out')
host.document.hidden = true; events.visibilitychange(); now += 1000; events.interval(); assert.equal(reads, 5)
host.polling = true; host.document.hidden = false; events.visibilitychange(); events.focus()
assert.equal(reads, 5, 'do not overlap prior request still in flight')
host.polling = false; events.interval(); events.interval()
assert.equal(reads, 6, 'one resume refresh after prior request settles')
console.log('PASS: hidden, blur, idle, return, in-flight coordination and focused kitchen polling')
