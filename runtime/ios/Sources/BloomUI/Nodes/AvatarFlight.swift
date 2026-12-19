// `AvatarAnchor` and `AvatarFlightLayer` (stdlib/Bloom/AvatarFlight.bloom) on iOS: the anchor draws its avatar where it is and the
// layer draws nothing, since SwiftUI flies nothing yet (`AvatarFlights.launch` is false there).
#if canImport(SwiftUI)
import SwiftUI
import Bloom

public struct AvatarAnchor<Content: View>: View {
  let flights: AvatarFlights
  let key: String
  let content: Content

  public init(flights: AvatarFlights, key: String, @ViewBuilder content: () -> Content) {
    self.flights = flights
    self.key = key
    self.content = content()
  }

  public var body: some View { content }
}

public struct AvatarFlightLayer: View {
  let flights: AvatarFlights

  public init(flights: AvatarFlights) { self.flights = flights }

  public var body: some View { EmptyView() }
}
#endif
