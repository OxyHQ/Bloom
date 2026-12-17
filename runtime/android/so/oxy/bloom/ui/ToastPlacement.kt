// Where a host of the toasts places its stack (`.toastHost()`, Toast.kt's `BloomToastHost`), with no Compose, so the JVM conformance
// (tests/jvm/ToastPlacementConformance.kt) holds it to the old kit's geometry: the stack's foot `windowEdgeGap(inset, 8)` above what holds
// the host's foot (the old kit's single outlet over the bottom edge's claims, `getInsetValues`), and the host in front that came last draws.
package so.oxy.bloom.ui

/** The host that draws: the last of [hosts] (in the order they came in front); none, and the app's root draws. */
internal fun <H> drawingToastHost(hosts: List<H>): H? = hosts.lastOrNull()

/** [hosts] once [host] came in front: at the end, once (a screen popped back to is in front again). */
internal fun <H> toastHostsEntered(hosts: List<H>, host: H): List<H> = hosts.filter { it != host } + host

/**
 * The top of a host's stack, [rowsHeight] high, in a host [hostHeight] high. Its foot is `max(inset + gap, minGap)` (`windowEdgeGap`)
 * above the room the host's bottom toolbar claims ([room]: the bar's height, which already holds the system's insets, so [inset] counts
 * only with no bar), as the old kit's stack stood over the tallest claim on the bottom edge.
 */
internal fun toastStackTop(hostHeight: Int, rowsHeight: Int, room: Int, inset: Int, gap: Int, minGap: Int): Int {
  val uncovered = if (room > 0) 0 else inset
  return hostHeight - room - maxOf(uncovered + gap, minGap) - rowsHeight
}
