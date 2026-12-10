// Bloom (I/O): `HTTPClient`, async throwing requests with typed decoding and cancellation,
// over `URLSession`.
//
// A status outside 200–299 throws an `HTTPError` (its status and body); a network failure, a
// timeout (`URLError(.timedOut)`) or a cancellation (`CancellationError`) throws the
// platform's error. `cancellation:` stops the request when its signal fires; the task's own
// cancellation does too.
import Foundation

#if canImport(FoundationNetworking)
import FoundationNetworking
#endif

/// What the runtime answers for a request.
public struct HTTPReply: Equatable, Hashable, Sendable {
  public let status: Int
  public let text: String
  /// Lower-cased names, sorted (as `fetch`'s `Headers` iterates them).
  public let headers: OrderedDictionary<String, String>

  public init(status: Int, text: String, headers: OrderedDictionary<String, String>) {
    self.status = status
    self.text = text
    self.headers = headers
  }
}

/// A request's verb.
public enum HTTPMethod: String, Sendable, Hashable, CaseIterable {
  case get = "GET"
  case post = "POST"
  case put = "PUT"
  case patch = "PATCH"
  case delete = "DELETE"
}

/// One request, as `HTTPClient` sends it to its transport.
public struct HTTPRequest: Equatable, Hashable, Sendable {
  public let method: String
  public let url: String
  public let headers: OrderedDictionary<String, String>
  public let body: String?
  public let timeoutSeconds: Double
}

/// What sends requests: `URLSession` by default; a test installs its own
/// (`HTTPClient.transport = …`).
public protocol HTTPTransport: Sendable {
  func send(_ request: HTTPRequest, cancellation: TaskSignal?) async throws -> HTTPReply
}

/// A response: its status, headers (lower-cased names) and body.
public struct HTTPResponse: Equatable, Hashable, Sendable {
  public let status: Int
  public let headers: OrderedDictionary<String, String>
  public let text: String

  public init(status: Int, headers: OrderedDictionary<String, String>, text: String) {
    self.status = status
    self.headers = headers
    self.text = text
  }

  /// Whether the status is 200–299.
  public var isSuccess: Bool { status >= 200 && status < 300 }

  /// The body as JSON.
  public func json() throws -> JSONValue { try JSON.parse(text) }

  /// The body decoded as a `T` (`response.decode(Post.self)`).
  public func decode<T: Decodable>(_ type: T.Type) throws -> T { try JSON.decode(type, from: text) }
}

/// A response whose status is outside 200–299.
public struct HTTPError: Error, Equatable, Hashable, Sendable, LocalizedError, CustomStringConvertible {
  public let status: Int
  /// The response's body (often the server's error JSON).
  public let body: String
  /// "GET https://…: 404".
  public let message: String
  /// The response itself: its status, headers and body.
  public let response: HTTPResponse

  public init(status: Int, body: String, message: String, response: HTTPResponse) {
    self.status = status
    self.body = body
    self.message = message
    self.response = response
  }

  public var errorDescription: String? { message }
  public var description: String { message }

  /// The `HTTPError` an error is, or `none` (`error as? HTTPError`).
  public static func cast(_ error: any Error) -> HTTPError? { error as? HTTPError }
}

/// A client for one server: its base URL, the headers every request sends and a timeout.
public struct HTTPClient: Equatable, Hashable, Sendable {
  public let baseURL: BloomURL
  public var headers: OrderedDictionary<String, String> = [:]
  /// Each request's timeout, in seconds (`timeout(_:)` sets it from a `Duration`).
  public var timeoutSeconds: Double = 30.0

  public init(baseURL: BloomURL, headers: OrderedDictionary<String, String> = [:], timeoutSeconds: Double = 30.0) {
    self.baseURL = baseURL
    self.headers = headers
    self.timeoutSeconds = timeoutSeconds
  }

  private static let installed = Locked<any HTTPTransport>(URLSessionTransport())

  /// Where every client's requests go (`URLSessionTransport()` unless a test installs another).
  public static var transport: any HTTPTransport {
    get { installed.withLock { $0 } }
    set { installed.withLock { $0 = newValue } }
  }

  /// The client with one more header on every request.
  public func adding(header name: String, value: String) -> HTTPClient {
    HTTPClient(baseURL: baseURL, headers: headers.setting(name, value), timeoutSeconds: timeoutSeconds)
  }

  /// The client with this timeout per request.
  public func timeout(_ duration: Duration) -> HTTPClient {
    HTTPClient(baseURL: baseURL, headers: headers, timeoutSeconds: duration.seconds)
  }

  /// The URL of `path` (relative to `baseURL`) with `query`.
  public func url(_ path: String, query: OrderedDictionary<String, String> = [:]) -> BloomURL {
    baseURL.appending(path: path).appendingQuery(query)
  }

  /// The request `send` makes.
  public func request(_ method: HTTPMethod, _ path: String, query: OrderedDictionary<String, String> = [:], json body: JSONValue? = nil) -> HTTPRequest {
    let target = url(path, query: query)
    let headers = body == nil ? self.headers : self.headers.setting("content-type", "application/json")
    return HTTPRequest(
      method: method.rawValue, url: target.absoluteString, headers: headers, body: body.map { JSON.stringify($0) },
      timeoutSeconds: timeoutSeconds)
  }

  /// One request; throws an `HTTPError` unless its status is 200–299.
  @discardableResult
  public func send(
    _ method: HTTPMethod,
    _ path: String,
    query: OrderedDictionary<String, String> = [:],
    json body: JSONValue? = nil,
    cancellation: TaskSignal? = nil
  ) async throws -> HTTPResponse {
    let request = self.request(method, path, query: query, json: body)
    let reply = try await HTTPClient.transport.send(request, cancellation: cancellation)
    let response = HTTPResponse(status: reply.status, headers: reply.headers, text: reply.text)
    if !response.isSuccess {
      throw HTTPError(status: reply.status, body: reply.text, message: "\(method.rawValue) \(request.url): \(reply.status)", response: response)
    }
    return response
  }

  /// `GET path`, its body decoded as a `T`.
  public func get<T: Decodable>(
    _ path: String, as type: T.Type, query: OrderedDictionary<String, String> = [:], cancellation: TaskSignal? = nil
  ) async throws -> T {
    try await send(.get, path, query: query, cancellation: cancellation).decode(type)
  }

  /// `POST path` with `body` (encoded as `encoding`), the answer decoded as a `T`.
  public func post<B: Encodable, T: Decodable>(
    _ path: String, body: B, encoding: B.Type, as type: T.Type, cancellation: TaskSignal? = nil
  ) async throws -> T {
    try await send(.post, path, json: encodeValue(body), cancellation: cancellation).decode(type)
  }

  /// `method path` with a JSON body, the answer ignored (`POST /posts/:id/like`).
  public func perform(_ method: HTTPMethod, _ path: String, json body: JSONValue? = nil, cancellation: TaskSignal? = nil) async throws {
    try await send(method, path, json: body, cancellation: cancellation)
  }
}

extension Error {
  /// The status, when this is an `HTTPError`; else `none` (a network failure, a timeout, a
  /// cancellation).
  public var httpStatus: Int? { (self as? HTTPError)?.status }

  /// The response's body, when this is an `HTTPError`.
  public var httpBody: String? { (self as? HTTPError)?.body }
}

/// Requests over `URLSession` (no cache, as `fetch` from an app reads the network).
public struct URLSessionTransport: HTTPTransport {
  private let session: URLSession

  public init(session: URLSession = .shared) { self.session = session }

  public func send(_ request: HTTPRequest, cancellation: TaskSignal?) async throws -> HTTPReply {
    guard let url = Foundation.URL(string: request.url) else { throw URLError(.badURL) }
    var r = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: request.timeoutSeconds > 0 ? request.timeoutSeconds : 60)
    r.httpMethod = request.method
    for (name, value) in request.headers { r.setValue(value, forHTTPHeaderField: name) }
    r.httpBody = request.body.map { Data($0.utf8) }
    try cancellation?.checkCancellation()
    try Task.checkCancellation()
    // A data task and a continuation resumed once: by its answer, by the signal, by the task's
    // cancellation or by the timeout (whichever comes first; the task is cancelled for the rest).
    // URLSession's own async `data(for:)` does not always return when cancelled on Linux.
    let once = Locked<CheckedContinuation<(Data, URLResponse), any Error>?>(nil)
    let unsubscribe = Locked<(@Sendable () -> Void)?>(nil)
    let finish: @Sendable (Result<(Data, URLResponse), any Error>) -> Void = { result in
      let continuation = once.withLock { c in
        defer { c = nil }
        return c
      }
      continuation?.resume(with: result)
      if continuation != nil { unsubscribe.withLock { $0 }?() }
    }
    let box = Locked<URLSessionDataTask?>(nil)
    let stop: @Sendable (any Error) -> Void = { error in
      box.withLock { $0 }?.cancel()
      finish(.failure(error))
    }
    let (data, response): (Data, URLResponse) = try await withTaskCancellationHandler {
      try await withCheckedThrowingContinuation { continuation in
        once.withLock { $0 = continuation }
        let task = session.dataTask(with: r) { data, response, error in
          if let error {
            finish(.failure(error))
          } else if let data, let response {
            finish(.success((data, response)))
          } else {
            finish(.failure(URLError(.badServerResponse)))
          }
        }
        box.withLock { $0 = task }
        if let cancellation {
          // Outside the lock: a signal that already fired runs the handler at once.
          let off = cancellation.onCancel { stop(CancellationError()) }
          unsubscribe.withLock { $0 = off }
        }
        if request.timeoutSeconds > 0 {
          let deadline = DispatchTime.now() + request.timeoutSeconds
          DispatchQueue.global().asyncAfter(deadline: deadline) { stop(URLError(.timedOut)) }
        }
        task.resume()
      }
    } onCancel: {
      stop(CancellationError())
    }
    guard let http = response as? HTTPURLResponse else { throw URLError(.badServerResponse) }
    var headers: [(String, String)] = []
    for (name, value) in http.allHeaderFields {
      headers.append((String(describing: name).lowercased(), String(describing: value)))
    }
    headers.sort { $0.0 < $1.0 }
    var text = String(decoding: data, as: UTF8.self)
    if text.hasPrefix("\u{FEFF}") { text.removeFirst() }
    return HTTPReply(status: http.statusCode, text: text, headers: OrderedDictionary(headers))
  }
}

// MARK: - A file's byte range PUT to storage

extension HTTPClient {
  /// One part of a file PUT straight to storage (a presigned multipart upload's part): bytes `start..<end` of `file` (a `file:` URL a
  /// picker, the camera or the recorder gave) sent to `url`, an absolute presigned URL. Nothing else rides along, no header of the
  /// caller's and no credentials (no cookies), as the URL signs exactly the part's length; a redirect is not followed. The range is
  /// uploaded from a file (URLSession streams it, never holding it whole) and `onProgress` hears how many bytes were sent. The status
  /// is the caller's to read (a 403 is an expired URL to ask again for); a network failure, the `timeout` (seconds without progress)
  /// or `cancellation` (or the task's cancellation, as `CancellationError`) throws.
  ///
  ///     let reply = try await HTTPClient.putFileRange(partURL, file: document.url, start: 0, end: partSize)
  ///     if reply.status == 403 { … ask for a fresh URL … }
  public static func putFileRange(
    _ url: BloomURL,
    file: BloomURL,
    start: Int,
    end: Int,
    timeout: Double = 300.0,
    cancellation: TaskSignal? = nil,
    onProgress: ((Int) -> Void)? = nil,
    isolation: isolated (any Actor)? = #isolation
  ) async throws -> HTTPResponse {
    guard let target = Foundation.URL(string: url.absoluteString) else { throw URLError(.badURL) }
    guard let source = putRangeFileURL(file) else { throw URLError(.fileDoesNotExist) }
    try cancellation?.checkCancellation()
    try Task.checkCancellation()
    let length = max(0, end - start)
    let whole = (try? FileManager.default.attributesOfItem(atPath: source.path)[.size] as? Int) ?? -1
    // The whole file is uploaded as it is; a part is copied out first (a temporary file URLSession streams from).
    var upload = source
    var temporary: Foundation.URL?
    if !(start == 0 && whole == length) {
      let part = FileManager.default.temporaryDirectory.appendingPathComponent("bloom-part-\(UUID().uuidString.lowercased())")
      temporary = part
      do {
        // Off the caller's actor (the main one, for a screen's upload): a part is megabytes.
        try await Task.detached { try copyRange(of: source, start: start, end: end, to: part, cancellation: cancellation) }.value
        try Task.checkCancellation()
      } catch {
        try? FileManager.default.removeItem(at: part)
        throw error
      }
      upload = part
    }
    defer { if let temporary { try? FileManager.default.removeItem(at: temporary) } }

    var request = URLRequest(url: target, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: timeout > 0 ? timeout : 60)
    request.httpMethod = "PUT"
    request.httpShouldHandleCookies = false
    let configuration = URLSessionConfiguration.ephemeral
    configuration.httpCookieStorage = nil
    configuration.urlCredentialStorage = nil
    configuration.urlCache = nil
    configuration.timeoutIntervalForRequest = timeout > 0 ? timeout : 60
    let progress = PutRangeProgress(report: onProgress, isolation: isolation)
    let delegate = PutRangeDelegate(onProgress: progress)
    let session = URLSession(configuration: configuration, delegate: delegate, delegateQueue: nil)
    defer { session.finishTasksAndInvalidate() }
    let task = session.uploadTask(with: request, fromFile: upload)
    let unsubscribe = cancellation?.onCancel { task.cancel() }
    defer { unsubscribe?() }
    let (data, response): (Data, URLResponse)
    do {
      (data, response) = try await withTaskCancellationHandler {
        try await withCheckedThrowingContinuation { continuation in
          delegate.begin(continuation)
          task.resume()
        }
      } onCancel: {
        task.cancel()
      }
    } catch {
      await progress.drain()
      if cancellation?.aborted == true || Task.isCancelled { throw CancellationError() }
      throw error
    }
    await progress.drain()
    guard let http = response as? HTTPURLResponse else { throw URLError(.badServerResponse) }
    var headers: [(String, String)] = []
    for (name, value) in http.allHeaderFields {
      headers.append((String(describing: name).lowercased(), String(describing: value)))
    }
    headers.sort { $0.0 < $1.0 }
    var text = String(decoding: data, as: UTF8.self)
    if text.hasPrefix("\u{FEFF}") { text.removeFirst() }
    return HTTPResponse(status: http.statusCode, headers: OrderedDictionary(headers), text: text)
  }

  /// The local file a `putFileRange` reads: a `file:` URL, or a bare path.
  static func putRangeFileURL(_ file: BloomURL) -> Foundation.URL? {
    let text = file.absoluteString
    if text.hasPrefix("/") { return Foundation.URL(fileURLWithPath: text) }
    guard let url = Foundation.URL(string: text), url.isFileURL else { return nil }
    return url
  }

  /// Bytes `start..<end` of `source` written to `destination`, a slice at a time (never held whole); `cancellation` stops it between
  /// slices. A file shorter than `end` throws.
  static func copyRange(
    of source: Foundation.URL, start: Int, end: Int, to destination: Foundation.URL, cancellation: TaskSignal? = nil
  ) throws {
    let length = max(0, end - start)
    let reader = try FileHandle(forReadingFrom: source)
    defer { try? reader.close() }
    guard FileManager.default.createFile(atPath: destination.path, contents: nil) else { throw CocoaError(.fileWriteUnknown) }
    let writer = try FileHandle(forWritingTo: destination)
    defer { try? writer.close() }
    try reader.seek(toOffset: UInt64(max(0, start)))
    var copied = 0
    while copied < length {
      try cancellation?.checkCancellation()
      try Task.checkCancellation()
      let slice = try reader.read(upToCount: min(1 << 20, length - copied)) ?? Data()
      if slice.isEmpty { throw CocoaError(.fileReadCorruptFile) }
      try writer.write(contentsOf: slice)
      copied += slice.count
    }
  }
}

/// A caller's progress closure, called from URLSession's delegate queue (as Android calls it from its I/O thread).
/// A caller's progress closure, called back on the caller's actor (the main one, for a screen), never with fewer bytes than before.
private final class PutRangeProgress: @unchecked Sendable {
  private let report: ((Int) -> Void)?
  private let isolation: (any Actor)?
  private let delivered = Locked(-1)

  init(report: ((Int) -> Void)?, isolation: (any Actor)?) {
    self.report = report
    self.isolation = isolation
  }

  private let pending = Locked<[Task<Void, Never>]>([])

  /// From URLSession's delegate queue: `sent` handed to the caller on its actor.
  func sent(_ bytes: Int) {
    guard report != nil else { return }
    let hop = Task { await self.deliver(bytes, isolation: self.isolation) }
    pending.withLock { $0.append(hop) }
  }

  /// Returns once every count sent so far has reached the caller: none arrives after `putFileRange` returns.
  func drain() async {
    let hops = pending.withLock { all -> [Task<Void, Never>] in
      defer { all = [] }
      return all
    }
    for hop in hops { await hop.value }
  }

  private func deliver(_ bytes: Int, isolation: isolated (any Actor)?) {
    // The hops may arrive out of order: a count below the last is dropped.
    let newer = delivered.withLock { last -> Bool in
      if bytes <= last { return false }
      last = bytes
      return true
    }
    if newer { report?(bytes) }
  }
}

/// One `putFileRange`'s delegate: the bytes sent, no redirect followed, the answer's body, and its end once.
private final class PutRangeDelegate: NSObject, URLSessionDataDelegate, @unchecked Sendable {
  private struct State {
    var continuation: CheckedContinuation<(Data, URLResponse), any Error>?
    var body = Data()
    var response: URLResponse?
  }

  private let state = Locked(State())
  private let onProgress: PutRangeProgress

  init(onProgress: PutRangeProgress) { self.onProgress = onProgress }

  func begin(_ continuation: CheckedContinuation<(Data, URLResponse), any Error>) {
    state.withLock { $0.continuation = continuation }
  }

  func urlSession(
    _ session: URLSession, task: URLSessionTask, didSendBodyData bytesSent: Int64, totalBytesSent: Int64,
    totalBytesExpectedToSend: Int64
  ) {
    onProgress.sent(Int(totalBytesSent))
  }

  func urlSession(
    _ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse,
    newRequest request: URLRequest, completionHandler: @escaping @Sendable (URLRequest?) -> Void
  ) {
    completionHandler(nil)
  }

  func urlSession(
    _ session: URLSession, dataTask: URLSessionDataTask, didReceive response: URLResponse,
    completionHandler: @escaping @Sendable (URLSession.ResponseDisposition) -> Void
  ) {
    state.withLock { $0.response = response }
    completionHandler(.allow)
  }

  func urlSession(_ session: URLSession, dataTask: URLSessionDataTask, didReceive data: Data) {
    state.withLock { $0.body.append(data) }
  }

  func urlSession(_ session: URLSession, task: URLSessionTask, didCompleteWithError error: (any Error)?) {
    let (continuation, body, response) = state.withLock { s -> (CheckedContinuation<(Data, URLResponse), any Error>?, Data, URLResponse?) in
      defer { s.continuation = nil }
      return (s.continuation, s.body, s.response ?? task.response)
    }
    if let error {
      continuation?.resume(throwing: error)
    } else if let response {
      continuation?.resume(returning: (body, response))
    } else {
      continuation?.resume(throwing: URLError(.badServerResponse))
    }
  }
}
