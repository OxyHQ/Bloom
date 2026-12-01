// The route table on the Kotlin backend (tests/jvm/routes): each path opens the route routing.ts's
// `routeOfPath` gives it (core28's #1381 cases), and each route writes the path back.
import bloom.routesjvm.routes.*

private var failed = 0

private fun check(what: String, got: Any?, want: Any?) {
  if (got != want) {
    failed++
    println("routes: $what is $got, expected $want")
  }
}

private fun open(path: String): Any? =
  Route.Home.routeTable?.route(path.split('/').filter { it.isNotEmpty() })

fun main() {
  // An enumerated segment outranks a free one of the same shape; a raw value only matches it.
  check("/@nate/followers", open("/@nate/followers"), Route.Connections("nate", ConnectionList.followers))
  check("/@nate/in-common", open("/@nate/in-common"), Route.Connections("nate", ConnectionList.inCommon))
  check("/@nate/inCommon", open("/@nate/inCommon"), Route.Profile("nate", "inCommon"))
  check("/@nate/likes", open("/@nate/likes"), Route.Profile("nate", "likes"))
  check("/@nate", open("/@nate"), Route.Profile("nate", null))
  // A literal suffix is stripped from the value; a literal segment outranks a value.
  check("/tags/x.rss", open("/tags/x.rss"), Route.Feed("x"))
  check("/tags/.rss", open("/tags/.rss"), null)
  check("/post/42", open("/post/42"), Route.Post("42"))
  check("/page/7", open("/page/7"), Route.Page(7L))
  check("/page/x", open("/page/x"), null)
  check("/trend-graph", open("/trend-graph"), Route.TrendGraph)
  check("/search", open("/search"), Route.Search(null))
  check("/search/bloom", open("/search/bloom"), Route.Search("bloom"))
  check("/nowhere/at/all", open("/nowhere/at/all"), null)
  check("/nate", open("/nate"), null)
  // The way back: each route's path.
  check("connections' path", Route.Connections("nate", ConnectionList.whoMayKnow).routeSegments, listOf("@nate", "who-may-know"))
  check("profile's path", Route.Profile("nate", null).routeSegments, listOf("@nate"))
  check("feed's path", Route.Feed("x").routeSegments, listOf("tags", "x.rss"))
  check("trendGraph's path", Route.TrendGraph.routeSegments, listOf("trend-graph"))
  println("routes (Kotlin backend, JVM): $failed failure(s)")
  if (failed > 0) kotlin.system.exitProcess(1)
}
