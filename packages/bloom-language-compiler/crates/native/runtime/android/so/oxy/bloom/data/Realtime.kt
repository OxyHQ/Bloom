// A socket's events written into the stores (`@oxy.so/bloom-data`'s realtime.ts). Events are queued
// as they arrive and applied together after the next frame, in arrival order, batched per store
// (one notification for a burst). Each is applied to the store in scope when it arrived; an event
// whose store closed meanwhile (an account switch) is dropped. The transport is the app's.
package so.oxy.bloom.data

/** What `realtime` needs of a socket: socket.io's `on` and `off`. */
interface EventSocket {
  fun on(event: String, listener: (Any?) -> Unit)

  fun off(event: String, listener: (Any?) -> Unit)
}

private class Queued(val store: Store, val handler: (Any?) -> Unit, val payload: Any?)

/** Listens to `handlers`' events on `socket`; returns the unsubscribe. */
fun realtime(socket: EventSocket, handlers: Map<String, (Any?) -> Unit>): () -> Unit {
  val queue = ArrayList<Queued>()
  var cancel: (() -> Unit)? = null

  val flush = {
    val events = locked {
      cancel = null
      ArrayList(queue).also { queue.clear() }
    }
    for (store in events.map { it.store }.distinct()) {
      if (store.closed) continue
      store.batch {
        for (event in events) {
          if (event.store !== store) continue
          try {
            withStore(store) { event.handler(event.payload) }
          } catch (error: Throwable) {
            reportError(error)
          }
        }
      }
    }
  }

  val listeners =
    handlers.map { (event, handler) ->
      val listener = { payload: Any? ->
        locked {
          queue.add(Queued(currentStore(), handler, payload))
          if (cancel == null) cancel = afterFrame(flush)
        }
      }
      socket.on(event, listener)
      event to listener
    }

  return {
    for ((event, listener) in listeners) socket.off(event, listener)
    locked {
      cancel?.invoke()
      cancel = null
      queue.clear()
    }
  }
}
