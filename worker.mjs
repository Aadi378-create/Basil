import { DurableObject } from 'cloudflare:workers'
import page from './generated/menu.html'
import { create } from './core.mjs'
import { route } from './routes.mjs'
export default {
  async fetch(request, env) {
    return route(request, env, page, async (slug, b, ctx) => {
      const r = await env.SERVICE.getByName(slug).fetch('https://internal/', {
        method: 'POST',
        body: JSON.stringify({ b, ctx }),
      })
      const data = await r.json()
      if (!r.ok) throw Error(data.error)
      return data
    })
  },
}
export class DiningRoom extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env)
    const db = ctx.storage.sql
    this.atomic = (fn) => ctx.storage.transactionSync(fn)
    this.api = this.atomic(() =>
      create(
        (q) => db.exec(q),
        (q, ...p) => db.exec(q, ...p).toArray(),
        (q, ...p) => {
          db.exec(q, ...p)
        },
      ),
    )
  }
  async fetch(request) {
    const { b, ctx } = await request.json()
    try {
      return Response.json(this.atomic(() => this.api(b, ctx)))
    } catch (e) {
      return Response.json({ error: e.message }, { status: 400 })
    }
  }
}
