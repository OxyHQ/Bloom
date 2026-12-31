// Geometry from Geography.bloom. SwiftUI can display an offline map without a location grant.
import Foundation

public struct GeoCoordinate: Equatable, Hashable, Sendable {
  public let latitude: Double
  public let longitude: Double

  public init(latitude: Double, longitude: Double) {
    self.latitude = latitude
    self.longitude = longitude
  }
}

public struct GeoBounds: Equatable, Hashable, Sendable {
  public let west: Double
  public let south: Double
  public let east: Double
  public let north: Double

  public init(west: Double, south: Double, east: Double, north: Double) {
    self.west = west
    self.south = south
    self.east = east
    self.north = north
  }

  public static func around(_ coordinates: [GeoCoordinate]) -> GeoBounds? {
    guard let first = coordinates.first else { return nil }
    var west = first.longitude, east = west
    var south = first.latitude, north = south
    for point in coordinates.dropFirst() {
      west = min(west, point.longitude)
      east = max(east, point.longitude)
      south = min(south, point.latitude)
      north = max(north, point.latitude)
    }
    return GeoBounds(west: west, south: south, east: east, north: north)
  }
}

public struct MapMarker: Equatable, Identifiable, Hashable, Sendable {
  public let id: String
  public let coordinate: GeoCoordinate
  public var label: String?

  public init(id: String, coordinate: GeoCoordinate, label: String? = nil) {
    self.id = id
    self.coordinate = coordinate
    self.label = label
  }
}

public struct MercatorPoint: Equatable, Hashable, Sendable {
  public let x: Double
  public let y: Double

  public init(x: Double, y: Double) {
    self.x = x
    self.y = y
  }

  public static func project(_ coordinate: GeoCoordinate) -> MercatorPoint {
    let lat = max(-85.0511287798066, min(85.0511287798066, coordinate.latitude)) * Double.pi / 180
    let y = (1 - asinh(tan(lat)) / Double.pi) / 2
    return MercatorPoint(x: (coordinate.longitude + 180) / 360, y: max(0, min(1, y)))
  }

  public var coordinate: GeoCoordinate {
    let lat = atan(sinh(Double.pi * (1 - 2 * max(0, min(1, y))))) * 180 / Double.pi
    return GeoCoordinate(latitude: lat, longitude: x * 360 - 180)
  }
}
