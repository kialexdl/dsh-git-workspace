import { clientRequestSchema } from '@deepseek-ai/dsh-client-connection'
import type { ConnectionRpcHandler, HostConnectionHandle } from '@deepseek-ai/dsh-client-connection'
import { RPC, RPC_CHANNEL, rpcMethod } from '../shared/protocol.ts'

/**
 * Exact routes participate in Connection's authenticated /api carrier without
 * intercepting its gateway. DSH authenticates exact Fetch routes before
 * dispatch. New hosts name the shared browser Peer browserPeer; older hosts
 * expose it as operator. Exact routes admit only owner Peers.
 */
type TransportConnection = Pick<HostConnectionHandle, 'fetch'> & (
  | { readonly browserPeer: Parameters<ConnectionRpcHandler>[3] }
  | { readonly operator: Parameters<ConnectionRpcHandler>[3] }
)

export function registerTransport(connection: TransportConnection, handler: ConnectionRpcHandler): void {
  const peer = 'browserPeer' in connection ? connection.browserPeer : connection.operator
  if (peer === undefined) throw new Error('dsh-git-workspace: authenticated browser Peer unavailable')
  for (const endpoint of Object.values(RPC)) {
    connection.fetch.register({
      path: `${RPC_CHANNEL}/${rpcMethod(endpoint)}`,
      methods: ['POST'],
      requestBody: 'buffered',
      async fetch(request) {
        const mediaType = request.headers.get('content-type')?.split(';', 1)[0]?.trim().toLowerCase()
        if (mediaType !== 'application/json') return new Response('Expected application/json', { status: 415 })
        let body: unknown
        try { body = await request.json() } catch { return new Response('Invalid JSON', { status: 400 }) }
        const envelope = clientRequestSchema.safeParse(body)
        if (!envelope.success) return new Response('Invalid RPC envelope', { status: 400 })
        const message = envelope.data
        if (message.method !== rpcMethod(endpoint)) return new Response('RPC method does not match endpoint', { status: 400 })
        const result = await handler(endpoint, message.payload, request.signal, peer)
        return Response.json({ type: 'server-response', rpcId: message.rpcId, result })
      },
    })
  }
}
