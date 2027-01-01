// Bloom (I/O): `HTTPClient`, async throwing requests with typed decoding and cancellation,
// over `URLSession`.
//
// A status outside 200–299 throws an `HTTPError` (its status and body); a network failure, a
// timeout (`URLError(.timedOut)`) or a cancellation (`CancellationError`) throws the
// platform's error. `cancellation:` stops the request when its signal fires; the task's own
// cancellation does too.
//
// A response handed on as it is, whatever its status (another server's answer relayed, a local model's stream passed to the app's
// server), is `streamBytes`: its status and headers first, then its body as bytes, a chunk at a time. `HTTPClient.reachable(url)`
// says whether any server answers there at all, to tell nothing running from a server that refuses this app.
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
  public var directOnly: Bool = false
}

/// What sends requests: `URLSession` by default; a test installs its own
/// (`HTTPClient.transport = …`).
public protocol HTTPTransport: Sendable {
  func send(_ request: HTTPRequest, cancellation: TaskSignal?) async throws -> HTTPReply
  /// `send`, the body handed to `onChunk` as it arrives (on the caller's actor, never split inside a character); the reply's
  /// `text` is empty unless the status is outside 200–299, whose body is read whole. A transport that has no streaming of its
  /// own (a test's) answers with `send` and hands a 200–299 body over as one chunk.
  func stream(
    _ request: HTTPRequest, cancellation: TaskSignal?, onChunk: (String) -> Void, isolation: isolated (any Actor)?
  ) async throws -> HTTPReply
  /// `request` whose body is the file `body` (a multipart form `HTTPClient.upload` wrote), streamed from it; `onProgress` hears
  /// the bytes sent, on the caller's actor. A transport that has no uploads of its own (a test's) sends the file as the body text.
  func upload(
    _ request: HTTPRequest, fromFile body: Foundation.URL, cancellation: TaskSignal?, onProgress: ((Int) -> Void)?,
    isolation: isolated (any Actor)?
  ) async throws -> HTTPReply
  /// `request`, whatever its status: `onHead` hears the status and the headers once, then `onChunk` each piece of the body as bytes
  /// (each 0 to 255) as it arrives, on the caller's actor; the reply's `text` is empty. A transport that has no streaming of its own
  /// (a test's) answers with `send` and hands its body over as one chunk.
  func streamBytes(
    _ request: HTTPRequest, cancellation: TaskSignal?, onHead: (Int, OrderedDictionary<String, String>) -> Void,
    onChunk: ([Int]) -> Void, isolation: isolated (any Actor)?
  ) async throws -> HTTPReply
  /// Whether any server answers a GET of `url`, whatever its status (its body unread, a redirect not followed): `false` when nothing
  /// answered (refused, no such host, `timeoutSeconds`); a cancellation throws. A transport with none of its own (a test's) asks `send`.
  func reachable(_ url: String, cancellation: TaskSignal?, timeoutSeconds: Double) async throws -> Bool
}

extension HTTPTransport {
  public func stream(
    _ request: HTTPRequest, cancellation: TaskSignal?, onChunk: (String) -> Void, isolation: isolated (any Actor)?
  ) async throws -> HTTPReply {
    let reply = try await send(request, cancellation: cancellation)
    guard reply.status >= 200 && reply.status < 300 else { return reply }
    if !reply.text.isEmpty { onChunk(reply.text) }
    return HTTPReply(status: reply.status, text: "", headers: reply.headers)
  }

  public func upload(
    _ request: HTTPRequest, fromFile body: Foundation.URL, cancellation: TaskSignal?, onProgress: ((Int) -> Void)?,
    isolation: isolated (any Actor)?
  ) async throws -> HTTPReply {
    let data = try Data(contentsOf: body)
    let whole = HTTPRequest(
      method: request.method, url: request.url, headers: request.headers, body: String(decoding: data, as: UTF8.self),
      timeoutSeconds: request.timeoutSeconds)
    let reply = try await send(whole, cancellation: cancellation)
    onProgress?(data.count)
    return reply
  }

  public func streamBytes(
    _ request: HTTPRequest, cancellation: TaskSignal?, onHead: (Int, OrderedDictionary<String, String>) -> Void,
    onChunk: ([Int]) -> Void, isolation: isolated (any Actor)?
  ) async throws -> HTTPReply {
    let reply = try await send(request, cancellation: cancellation)
    onHead(reply.status, reply.headers)
    let bytes = Array(reply.text.utf8)
    if !bytes.isEmpty { onChunk(bytes.map { Int($0) }) }
    return HTTPReply(status: reply.status, text: "", headers: reply.headers)
  }

  public func reachable(_ url: String, cancellation: TaskSignal?, timeoutSeconds: Double) async throws -> Bool {
    let request = HTTPRequest(method: "GET", url: url, headers: [:], body: nil, timeoutSeconds: timeoutSeconds)
    do {
      _ = try await send(request, cancellation: cancellation)
      return true
    } catch {
      if error is CancellationError || cancellation?.aborted == true || Task.isCancelled { throw CancellationError() }
      return false
    }
  }
}

/// A response: its status, headers (lower-cased names) and body.
/// One file of a multipart upload with several (`HTTPClient.uploadFiles`): `file`, a `file:` URL (a picked photo), sent as the part
/// `fieldName` called `name`, of type `mimeType` (`application/octet-stream` when none). Several files may share one `fieldName`.
public struct HTTPUploadFile: Equatable, Hashable, Sendable {
  public let file: BloomURL
  public var name: String
  public var fieldName: String
  public var mimeType: String?

  public init(file: BloomURL, name: String = "file", fieldName: String = "file", mimeType: String? = nil) {
    self.file = file
    self.name = name
    self.fieldName = fieldName
    self.mimeType = mimeType
  }
}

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
  public func json() throws -> JSONValue { try JSON.parseStrict(text) }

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

/// What an authorizer is told about the request it authorizes.
public struct HTTPRequestInfo: Equatable, Hashable, Sendable {
  /// The verb: "GET", "POST"…
  public let method: String
  /// The whole URL, its query included.
  public let url: BloomURL

  public init(method: String, url: BloomURL) {
    self.method = method
    self.url = url
  }
}

/// What authorizes a client's requests: the authorizer asked for each one and the hook asked on a 401. A class, so that two
/// clients are equal when they share the very same one (a closure has no equality of its own); it also keeps the one refresh
/// at a time that its 401s share (`singleFlight`).
public final class HTTPAuthorization: Hashable, Sendable {
  /// Asked before every request (a retry too) for its `Authorization` value ("Bearer …"): `none` leaves the request as the client's headers have it.
  public let authorizer: (@Sendable (HTTPRequestInfo) async -> String?)?
  /// Asked once when a response is 401, to refresh what `authorizer` reads: `true` sends the request again, `false` is the 401.
  public let onUnauthorized: (@Sendable () async -> Bool)?
  fileprivate let flight = Locked(HTTPRefreshFlight())

  public init(
    authorizer: (@Sendable (HTTPRequestInfo) async -> String?)? = nil, onUnauthorized: (@Sendable () async -> Bool)? = nil
  ) {
    self.authorizer = authorizer
    self.onUnauthorized = onUnauthorized
  }

  public static func == (a: HTTPAuthorization, b: HTTPAuthorization) -> Bool { a === b }
  public func hash(into hasher: inout Hasher) { hasher.combine(ObjectIdentifier(self)) }

  /// How many refreshes have succeeded: a request notes it before it is sent.
  var generation: Int { flight.withLock { $0.generation } }

  /// The one refresh at a time: the first caller runs `onUnauthorized`, whoever comes while it runs waits for that very answer,
  /// and a caller whose request was sent before the last successful refresh (`seen` is older) needs none and answers `true`.
  func singleFlight(_ seen: Int) async -> Bool {
    guard let work = onUnauthorized else { return false }
    enum Role { case done, leader, waiter }
    let role = flight.withLock { s -> Role in
      if s.generation > seen { return .done }
      if s.running { return .waiter }
      s.running = true
      return .leader
    }
    switch role {
    case .done:
      return true
    case .waiter:
      return await withCheckedContinuation { (c: CheckedContinuation<Bool, Never>) in
        let answered = flight.withLock { s -> Bool? in
          if s.running {
            s.waiters.append(c)
            return nil
          }
          return s.last
        }
        if let answered { c.resume(returning: answered) }
      }
    case .leader:
      let ok = await work()
      let waiters = flight.withLock { s -> [CheckedContinuation<Bool, Never>] in
        if ok { s.generation += 1 }
        s.running = false
        s.last = ok
        defer { s.waiters = [] }
        return s.waiters
      }
      for w in waiters { w.resume(returning: ok) }
      return ok
    }
  }
}

/// An `HTTPAuthorization`'s refresh: how many succeeded, whether one runs, who waits for it and what the last answered.
struct HTTPRefreshFlight {
  var generation = 0
  var running = false
  var last = false
  var waiters: [CheckedContinuation<Bool, Never>] = []
}

/// A client for one server: its base URL, the headers every request sends, a timeout, and optionally what authorizes each
/// request (`.authorizing`, `.whenUnauthorized`, as HTTP.bloom).
public struct HTTPClient: Equatable, Hashable, Sendable {
  public let baseURL: BloomURL
  public var headers: OrderedDictionary<String, String> = [:]
  /// Each request's timeout, in seconds (`timeout(_:)` sets it from a `Duration`).
  public var timeoutSeconds: Double = 30.0
  /// What authorizes each request, when something does.
  public var authorization: HTTPAuthorization? = nil
  /// The account the requests belong to (`scoped()`, AccountScope.swift), when they belong to one.
  public var owner: HTTPOwner? = nil

  public init(
    baseURL: BloomURL, headers: OrderedDictionary<String, String> = [:], timeoutSeconds: Double = 30.0,
    authorization: HTTPAuthorization? = nil, owner: HTTPOwner? = nil
  ) {
    self.baseURL = baseURL
    self.headers = headers
    self.timeoutSeconds = timeoutSeconds
    self.authorization = authorization
    self.owner = owner
  }

  private static let installed = Locked<any HTTPTransport>(URLSessionTransport())

  /// Where every client's requests go (`URLSessionTransport()` unless a test installs another).
  public static var transport: any HTTPTransport {
    get { installed.withLock { $0 } }
    set { installed.withLock { $0 = newValue } }
  }

  /// The client with one more header on every request.
  public func adding(header name: String, value: String) -> HTTPClient {
    HTTPClient(
      baseURL: baseURL, headers: headers.setting(name, value), timeoutSeconds: timeoutSeconds, authorization: authorization,
      owner: owner)
  }

  /// The client with this timeout per request.
  public func timeout(_ duration: Duration) -> HTTPClient {
    HTTPClient(baseURL: baseURL, headers: headers, timeoutSeconds: duration.seconds, authorization: authorization, owner: owner)
  }

  /// The client whose every request asks `authorizer` for its `Authorization` value (a session's current access token):
  /// `none` sends the request with the client's headers as they are.
  public func authorizing(_ authorizer: @escaping @Sendable (HTTPRequestInfo) async -> String?) -> HTTPClient {
    HTTPClient(
      baseURL: baseURL, headers: headers, timeoutSeconds: timeoutSeconds,
      authorization: HTTPAuthorization(authorizer: authorizer, onUnauthorized: authorization?.onUnauthorized), owner: owner)
  }

  /// The client that, on a 401, asks `refresh` once (a session refreshing its token) and, when it answers `true`, sends the
  /// request again with the authorizer asked anew. `false` leaves the 401 as the `HTTPError`.
  public func whenUnauthorized(_ refresh: @escaping @Sendable () async -> Bool) -> HTTPClient {
    HTTPClient(
      baseURL: baseURL, headers: headers, timeoutSeconds: timeoutSeconds,
      authorization: HTTPAuthorization(authorizer: authorization?.authorizer, onUnauthorized: refresh), owner: owner)
  }

  /// The refresh generation a request is sent in (see `HTTPAuthorization.singleFlight`).
  func refreshGeneration() -> Int { authorization?.generation ?? 0 }

  /// A 401's refresh: one for all the requests that got it, the others waiting for its answer. `true` sends the request again.
  func refreshed(_ seen: Int) async -> Bool {
    guard let authorization else { return false }
    return await authorization.singleFlight(seen)
  }

  /// The account the requests belong to (`scoped()`), none for whoever is in front.
  public var account: String? { owner?.account }

  /// Whether a request may go now: always, unless the client belongs to an account that is no longer in front (`AccountLeft`).
  func admit() async throws {
    guard let owner else { return }
    if await owner.front() != owner.account { throw AccountLeft.error(owner.account) }
  }

  /// `request` with the authorizer's `Authorization` over the client's (any spelling of the name replaced). Asked right before
  /// each request goes (a retry too), so it is where a scoped client refuses one (`admit`), before the authorizer and again after
  /// it, which may have waited for the session.
  func authorized(_ request: HTTPRequest) async throws -> HTTPRequest {
    try await admit()
    guard let authorize = authorization?.authorizer, let target = BloomURL.parse(request.url) else { return request }
    let answer = await authorize(HTTPRequestInfo(method: request.method, url: target))
    try await admit()
    guard let value = answer else { return request }
    let kept = request.headers.filter { name, _ in name.lowercased() != "authorization" }
    return HTTPRequest(
      method: request.method, url: request.url, headers: kept.setting("authorization", value), body: request.body,
      timeoutSeconds: request.timeoutSeconds, directOnly: request.directOnly)
  }

  /// The URL of `path` (relative to `baseURL`) with `query`.
  public func url(_ path: String, query: OrderedDictionary<String, String> = [:]) -> BloomURL {
    baseURL.appending(path: path).appendingQuery(query)
  }

  /// The request `send` makes.
  public func request(
    _ method: HTTPMethod, _ path: String, query: OrderedDictionary<String, String> = [:], json body: JSONValue? = nil,
    text plain: String? = nil
  ) -> HTTPRequest {
    let target = url(path, query: query)
    let headers =
      body != nil
      ? self.headers.setting("content-type", "application/json")
      : (plain != nil ? self.headers.setting("content-type", "text/plain;charset=UTF-8") : self.headers)
    return HTTPRequest(
      method: method.rawValue, url: target.absoluteString, headers: headers, body: body.map { JSON.stringify($0) } ?? plain,
      timeoutSeconds: timeoutSeconds)
  }

  /// One request; throws an `HTTPError` unless its status is 200–299. Its body is `json`, or `text` as plain text, or none.
  /// The authorizer (when there is one) is asked for its `Authorization`, and a 401 refreshes once (`whenUnauthorized`).
  @discardableResult
  public func send(
    _ method: HTTPMethod,
    _ path: String,
    query: OrderedDictionary<String, String> = [:],
    json body: JSONValue? = nil,
    text plain: String? = nil,
    cancellation: TaskSignal? = nil,
    directOnly: Bool = false
  ) async throws -> HTTPResponse {
    var request = self.request(method, path, query: query, json: body, text: plain)
    request.directOnly = directOnly
    let seen = refreshGeneration()
    var reply = try await HTTPClient.transport.send(try await authorized(request), cancellation: cancellation)
    if reply.status == 401, await refreshed(seen) {
      reply = try await HTTPClient.transport.send(try await authorized(request), cancellation: cancellation)
    }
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

  /// What went wrong, in words (`error.message` in a `catch`, as JS's).
  public var message: String { (self as? LocalizedError)?.errorDescription ?? String(describing: self) }
}

private final class DirectRequestDelegate: NSObject, URLSessionTaskDelegate, Sendable {
  func urlSession(
    _ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse,
    newRequest request: URLRequest, completionHandler: @escaping @Sendable (URLRequest?) -> Void
  ) {
    completionHandler(nil)
  }
}

/// Requests over `URLSession` (no cache, as `fetch` from an app reads the network).
public struct URLSessionTransport: HTTPTransport {
  private let session: URLSession
  private static let directSession: URLSession = {
    let configuration = URLSessionConfiguration.ephemeral
    configuration.urlCache = nil
    configuration.httpCookieStorage = nil
    configuration.urlCredentialStorage = nil
    return URLSession(configuration: configuration, delegate: DirectRequestDelegate(), delegateQueue: nil)
  }()

  public init(session: URLSession = .shared) { self.session = session }

  public func send(_ request: HTTPRequest, cancellation: TaskSignal?) async throws -> HTTPReply {
    guard let url = Foundation.URL(string: request.url) else { throw URLError(.badURL) }
    let session = request.directOnly ? Self.directSession : self.session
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
  /// `HTTPClient.upload` follows redirects (as Android's); a presigned part's PUT does not.
  private let followsRedirects: Bool

  init(onProgress: PutRangeProgress, followsRedirects: Bool = false) {
    self.onProgress = onProgress
    self.followsRedirects = followsRedirects
  }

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
    completionHandler(followsRedirects ? request : nil)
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
    // URLSession's progress is sampled: a small body can be sent and answered with no `didSendBodyData`, so the caller
    // last heard 0 bytes of a part that went whole. The count the task ends with is its last progress.
    if error == nil { onProgress.sent(Int(task.countOfBytesSent)) }
    if let error {
      continuation?.resume(throwing: error)
    } else if let response {
      continuation?.resume(returning: (body, response))
    } else {
      continuation?.resume(throwing: URLError(.badServerResponse))
    }
  }
}

// MARK: - Streamed responses, multipart uploads, beacons (HTTP.bloom's `stream`, `streamLines`, `upload`, `beacon`)

extension HTTPClient {
  /// One request whose body is read as it arrives: `onChunk` gets each piece of text (never split inside a character) while
  /// the request is open, on the caller's actor, and the call returns the status and headers (its `text` empty) when the body
  /// ends. Throws an `HTTPError` (the body read whole) when the status is outside 200–299, and `onChunk` is then never called; a
  /// network failure, a timeout (the silence between chunks) or a cancellation (`cancellation`, or the task's) throws the
  /// platform's error and stops the body. A 401 (which delivered no chunk) refreshes once and goes again, as `send`.
  @discardableResult
  public func stream(
    _ method: HTTPMethod,
    _ path: String,
    query: OrderedDictionary<String, String> = [:],
    json body: JSONValue? = nil,
    cancellation: TaskSignal? = nil,
    onChunk: (String) -> Void,
    isolation: isolated (any Actor)? = #isolation
  ) async throws -> HTTPResponse {
    let request = self.request(method, path, query: query, json: body)
    let seen = refreshGeneration()
    var reply = try await HTTPClient.transport.stream(
      try await authorized(request), cancellation: cancellation, onChunk: onChunk, isolation: isolation)
    if reply.status == 401, await refreshed(seen) {
      reply = try await HTTPClient.transport.stream(
        try await authorized(request), cancellation: cancellation, onChunk: onChunk, isolation: isolation)
    }
    let response = HTTPResponse(status: reply.status, headers: reply.headers, text: reply.text)
    if !response.isSuccess {
      throw HTTPError(status: reply.status, body: reply.text, message: "\(method.rawValue) \(request.url): \(reply.status)", response: response)
    }
    return response
  }

  /// `stream`, read a line at a time (`\n` or `\r\n`; a line is whole when it ends): what a server-sent events or a
  /// newline-delimited JSON body is read by. A last line with no ending is delivered when the body ends.
  @discardableResult
  public func streamLines(
    _ method: HTTPMethod,
    _ path: String,
    query: OrderedDictionary<String, String> = [:],
    json body: JSONValue? = nil,
    cancellation: TaskSignal? = nil,
    onLine: (String) -> Void,
    isolation: isolated (any Actor)? = #isolation
  ) async throws -> HTTPResponse {
    let splitter = HTTPLineSplitter()
    let response = try await stream(
      method, path, query: query, json: body, cancellation: cancellation, onChunk: { chunk in splitter.push(chunk, onLine) },
      isolation: isolation)
    splitter.finish(onLine)
    return response
  }

  /// One request whose answer is handed on as it is, whatever its status: `onHead` hears the status and the headers (lower-cased
  /// names) once, before any chunk, and `onChunk` each piece of the body as bytes (each 0 to 255) while the request is open, on the
  /// caller's actor; the call returns the status and headers (its `text` empty) when the body ends. A status outside 200–299 is not
  /// an error here: its body streams like any other, for the caller to hand on (a relay) or to read. Its body is `json`, or `text`,
  /// sent as the client's `content-type` header names it (`text/plain` when it names none). The authorizer is asked as for `send`; a
  /// 401 is not refreshed, since its body is already the caller's. A network failure, a timeout (the silence between chunks) or a
  /// cancellation (`cancellation`, or the task's) throws the platform's error and stops the body.
  @discardableResult
  public func streamBytes(
    _ method: HTTPMethod,
    _ path: String,
    query: OrderedDictionary<String, String> = [:],
    json body: JSONValue? = nil,
    text plain: String? = nil,
    cancellation: TaskSignal? = nil,
    onHead: ((Int, OrderedDictionary<String, String>) -> Void)? = nil,
    onChunk: ([Int]) -> Void,
    isolation: isolated (any Actor)? = #isolation
  ) async throws -> HTTPResponse {
    let target = url(path, query: query)
    let named = self.headers.keys.contains { $0.lowercased() == "content-type" }
    let headers =
      body != nil
      ? self.headers.setting("content-type", "application/json")
      : (plain != nil && !named ? self.headers.setting("content-type", "text/plain;charset=UTF-8") : self.headers)
    let request = try await authorized(
      HTTPRequest(
        method: method.rawValue, url: target.absoluteString, headers: headers, body: body.map { JSON.stringify($0) } ?? plain,
        timeoutSeconds: timeoutSeconds))
    let reply = try await HTTPClient.transport.streamBytes(
      request, cancellation: cancellation, onHead: { status, fields in onHead?(status, fields) }, onChunk: onChunk,
      isolation: isolation)
    return HTTPResponse(status: reply.status, headers: reply.headers, text: reply.text)
  }

  /// Whether any server answers at `url`, whatever it answers: after a request there failed, what tells "nothing is running there"
  /// from "a server is running and refuses this app". A GET whose status, any status, is an answer (a redirect is not followed, its
  /// body is not read). `false` when nothing answered: the connection refused, no such host, or `timeout` seconds without an answer.
  /// Nothing of a client's goes along (no header, no cookie, no credentials). A cancellation throws.
  ///
  ///     if try await HTTPClient.reachable(models) { failure = .refused } else { failure = .unreachable }
  public static func reachable(_ url: BloomURL, timeout: Double = 10.0, cancellation: TaskSignal? = nil) async throws -> Bool {
    try cancellation?.checkCancellation()
    try Task.checkCancellation()
    return try await HTTPClient.transport.reachable(url.absoluteString, cancellation: cancellation, timeoutSeconds: timeout)
  }

  /// A file as `multipart/form-data` (`POST` by default): `file`, a `file:` URL (a picked document, a captured photo, a
  /// recording), is the part `field` (`file`) called `name`, of type `mimeType` (`application/octet-stream` when none), and
  /// `fields` are the form's text fields, written first; the client's headers go along (`Authorization`, the authorizer's too),
  /// and its `content-type` is the multipart's own. The file is streamed, not held whole. `onProgress` hears the share of the
  /// file sent (0 to 1, on the caller's actor); `cancellation` (or the task's cancellation) stops it. Throws an `HTTPError`
  /// unless the status is 200–299. A 401 is not retried: the file was already sent.
  @discardableResult
  public func upload(
    _ method: HTTPMethod = .post,
    _ path: String,
    file: BloomURL,
    name: String = "file",
    field: String = "file",
    mimeType: String? = nil,
    fields: OrderedDictionary<String, String> = [:],
    query: OrderedDictionary<String, String> = [:],
    cancellation: TaskSignal? = nil,
    onProgress: ((Double) -> Void)? = nil,
    isolation: isolated (any Actor)? = #isolation
  ) async throws -> HTTPResponse {
    guard let source = HTTPClient.putRangeFileURL(file) else { throw URLError(.fileDoesNotExist) }
    try cancellation?.checkCancellation()
    try Task.checkCancellation()
    let target = url(path, query: query)
    let boundary = "----bloom" + UUID().uuidString.replacingOccurrences(of: "-", with: "").lowercased()
    let headers = self.headers.filter { name, _ in name.lowercased() != "content-type" }
      .setting("content-type", "multipart/form-data; boundary=\(boundary)")
    let request = try await authorized(
      HTTPRequest(method: method.rawValue, url: target.absoluteString, headers: headers, body: nil, timeoutSeconds: timeoutSeconds))
    let form = FileManager.default.temporaryDirectory.appendingPathComponent("bloom-form-\(UUID().uuidString.lowercased())")
    defer { try? FileManager.default.removeItem(at: form) }
    let kind = mimeType ?? "application/octet-stream"
    // Off the caller's actor (the main one, for a screen's upload): the file is copied into the form a slice at a time.
    let (prefix, length) = try await Task.detached {
      try HTTPClient.writeMultipart(
        to: form, boundary: boundary, fields: fields, field: field, fileName: name, mimeType: kind, source: source,
        cancellation: cancellation)
    }.value
    onProgress?(0.0)
    let share: ((Int) -> Void)? = onProgress.map { report in
      { sent in if length > 0 { report(Swift.min(1.0, Swift.max(0.0, Double(sent - prefix) / Double(length)))) } }
    }
    let reply = try await HTTPClient.transport.upload(
      request, fromFile: form, cancellation: cancellation, onProgress: share, isolation: isolation)
    onProgress?(1.0)
    let response = HTTPResponse(status: reply.status, headers: reply.headers, text: reply.text)
    if !response.isSuccess {
      throw HTTPError(status: reply.status, body: reply.text, message: "\(method.rawValue) \(request.url): \(reply.status)", response: response)
    }
    return response
  }

  /// Several files as one `multipart/form-data` request (`POST` by default), as a form with several file parts sends them: the text
  /// `fields` first, then each of `files` in order, each its own part (`HTTPUploadFile`: the file, its part's field name, its file name and
  /// type). The client's headers go along (`Authorization`, the authorizer's too), and its `content-type` is the multipart's own.
  /// Each file is streamed, not held whole. `onProgress` hears the share sent (0 to 1, on the caller's actor); `cancellation` (or
  /// the task's cancellation) stops it. Throws an `HTTPError` unless the status is 200–299. A 401 is not retried, as `upload`'s.
  @discardableResult
  public func uploadFiles(
    _ method: HTTPMethod = .post,
    _ path: String,
    files: [HTTPUploadFile],
    fields: OrderedDictionary<String, String> = [:],
    query: OrderedDictionary<String, String> = [:],
    cancellation: TaskSignal? = nil,
    onProgress: ((Double) -> Void)? = nil,
    isolation: isolated (any Actor)? = #isolation
  ) async throws -> HTTPResponse {
    var parts: [HTTPClient.MultipartFile] = []
    for file in files {
      guard let source = HTTPClient.putRangeFileURL(file.file) else { throw URLError(.fileDoesNotExist) }
      parts.append(
        HTTPClient.MultipartFile(
          field: file.fieldName, fileName: file.name, mimeType: file.mimeType ?? "application/octet-stream", source: source))
    }
    try cancellation?.checkCancellation()
    try Task.checkCancellation()
    let target = url(path, query: query)
    let boundary = "----bloom" + UUID().uuidString.replacingOccurrences(of: "-", with: "").lowercased()
    let headers = self.headers.filter { name, _ in name.lowercased() != "content-type" }
      .setting("content-type", "multipart/form-data; boundary=\(boundary)")
    let request = try await authorized(
      HTTPRequest(method: method.rawValue, url: target.absoluteString, headers: headers, body: nil, timeoutSeconds: timeoutSeconds))
    let form = FileManager.default.temporaryDirectory.appendingPathComponent("bloom-form-\(UUID().uuidString.lowercased())")
    defer { try? FileManager.default.removeItem(at: form) }
    let files = parts
    // Off the caller's actor (the main one, for a screen's upload): each file is copied into the form a slice at a time.
    let length = try await Task.detached {
      try HTTPClient.writeMultipart(to: form, boundary: boundary, fields: fields, files: files, cancellation: cancellation)
    }.value
    onProgress?(0.0)
    let share: ((Int) -> Void)? = onProgress.map { report in
      { sent in if length > 0 { report(Swift.min(1.0, Swift.max(0.0, Double(sent) / Double(length)))) } }
    }
    let reply = try await HTTPClient.transport.upload(
      request, fromFile: form, cancellation: cancellation, onProgress: share, isolation: isolation)
    onProgress?(1.0)
    let response = HTTPResponse(status: reply.status, headers: reply.headers, text: reply.text)
    if !response.isSuccess {
      throw HTTPError(status: reply.status, body: reply.text, message: "\(method.rawValue) \(request.url): \(reply.status)", response: response)
    }
    return response
  }

  /// One file part of a multipart form: where its bytes are, and how its part names it.
  struct MultipartFile: Sendable {
    let field: String
    let fileName: String
    let mimeType: String
    let source: Foundation.URL
  }

  /// The `multipart/form-data` body with several files written to `destination`: the text `fields`, then each of `files` (copied a
  /// slice at a time, never held whole) as its own part, in order, then the closing boundary. Answers the body's length in bytes.
  static func writeMultipart(
    to destination: Foundation.URL, boundary: String, fields: OrderedDictionary<String, String>, files: [MultipartFile],
    cancellation: TaskSignal? = nil
  ) throws -> Int {
    guard FileManager.default.createFile(atPath: destination.path, contents: nil) else { throw CocoaError(.fileWriteUnknown) }
    let writer = try FileHandle(forWritingTo: destination)
    defer { try? writer.close() }
    var written = 0
    func write(_ data: Data) throws {
      try writer.write(contentsOf: data)
      written += data.count
    }
    var head = ""
    for (name, value) in fields {
      head += "--\(boundary)\r\nContent-Disposition: form-data; name=\"\(multipartQuoted(name))\"\r\n\r\n\(value)\r\n"
    }
    try write(Data(head.utf8))
    for file in files {
      let part =
        "--\(boundary)\r\nContent-Disposition: form-data; name=\"\(multipartQuoted(file.field))\"; filename=\"\(multipartQuoted(file.fileName))\"\r\n"
        + "Content-Type: \(file.mimeType)\r\n\r\n"
      try write(Data(part.utf8))
      let reader = try FileHandle(forReadingFrom: file.source)
      defer { try? reader.close() }
      while true {
        try cancellation?.checkCancellation()
        try Task.checkCancellation()
        let slice = try reader.read(upToCount: 1 << 20) ?? Data()
        if slice.isEmpty { break }
        try write(slice)
      }
      try write(Data("\r\n".utf8))
    }
    try write(Data("--\(boundary)--\r\n".utf8))
    return written
  }

  /// A request that outlives the screen (`POST` by default): what a report flushed as the app leaves the front is sent with (an
  /// analytics batch), with the client's headers and the authorizer's `Authorization`. Its answer is not read, a 401 is not
  /// refreshed and a failure is dropped: it returns once the request is handed to the platform.
  public func beacon(
    _ path: String, method: HTTPMethod = .post, query: OrderedDictionary<String, String> = [:], json body: JSONValue? = nil
  ) async {
    // A scoped client's account that left sends nothing, as its other requests.
    guard let request = try? await authorized(self.request(method, path, query: query, json: body)) else { return }
    let sent = HTTPRequest(method: request.method, url: request.url, headers: request.headers, body: request.body, timeoutSeconds: 30)
    Task.detached { _ = try? await HTTPClient.transport.send(sent, cancellation: nil) }
  }

  /// A form field's or a file name's characters that would end its quotes or its line.
  static func multipartQuoted(_ text: String) -> String {
    text.replacingOccurrences(of: "\"", with: "%22").replacingOccurrences(of: "\r", with: "").replacingOccurrences(of: "\n", with: "")
  }

  /// The `multipart/form-data` body written to `destination`: the text `fields`, then `source` (copied a slice at a time, never
  /// held whole) as the part `field` named `fileName`, then the closing boundary. Answers how many bytes come before the file's
  /// and how many the file has.
  static func writeMultipart(
    to destination: Foundation.URL, boundary: String, fields: OrderedDictionary<String, String>, field: String, fileName: String,
    mimeType: String, source: Foundation.URL, cancellation: TaskSignal? = nil
  ) throws -> (prefix: Int, length: Int) {
    guard FileManager.default.createFile(atPath: destination.path, contents: nil) else { throw CocoaError(.fileWriteUnknown) }
    let writer = try FileHandle(forWritingTo: destination)
    defer { try? writer.close() }
    var head = ""
    for (name, value) in fields {
      head += "--\(boundary)\r\nContent-Disposition: form-data; name=\"\(multipartQuoted(name))\"\r\n\r\n\(value)\r\n"
    }
    head +=
      "--\(boundary)\r\nContent-Disposition: form-data; name=\"\(multipartQuoted(field))\"; filename=\"\(multipartQuoted(fileName))\"\r\n"
      + "Content-Type: \(mimeType)\r\n\r\n"
    let headBytes = Data(head.utf8)
    try writer.write(contentsOf: headBytes)
    let reader = try FileHandle(forReadingFrom: source)
    defer { try? reader.close() }
    var length = 0
    while true {
      try cancellation?.checkCancellation()
      try Task.checkCancellation()
      let slice = try reader.read(upToCount: 1 << 20) ?? Data()
      if slice.isEmpty { break }
      try writer.write(contentsOf: slice)
      length += slice.count
    }
    try writer.write(contentsOf: Data("\r\n--\(boundary)--\r\n".utf8))
    return (headBytes.count, length)
  }
}

/// Whole lines out of the chunks of a body: the end of a chunk is not the end of a line.
public final class HTTPLineSplitter {
  private var pending: String = ""

  public init() {}

  /// Calls `onLine` with each line `chunk` completes (without its ending, `\r\n` or `\n`).
  public func push(_ chunk: String, _ onLine: (String) -> Void) {
    let parts = (pending + chunk).replacingOccurrences(of: "\r\n", with: "\n").components(separatedBy: "\n")
    // The last part is a line still being written.
    pending = parts.last ?? ""
    for line in parts.dropLast() { onLine(line) }
  }

  /// Calls `onLine` with the line that has no ending, when there is one.
  public func finish(_ onLine: (String) -> Void) {
    let rest = pending
    pending = ""
    if !rest.isEmpty { onLine(rest) }
  }
}

/// Text out of a body's bytes as they arrive, never cut inside a character: the bytes of a character still arriving wait for
/// the next chunk.
struct HTTPUTF8Chunker {
  private var pending: [UInt8] = []

  /// The text `data` completes.
  mutating func push(_ data: Data) -> String {
    pending.append(contentsOf: data)
    let cut = HTTPUTF8Chunker.completeLength(pending)
    let text = String(decoding: pending[..<cut], as: UTF8.self)
    pending.removeFirst(cut)
    return text
  }

  /// What is left when the body ends (a broken character decodes as U+FFFD).
  mutating func finish() -> String {
    defer { pending = [] }
    return pending.isEmpty ? "" : String(decoding: pending, as: UTF8.self)
  }

  /// How many of `bytes` end on a whole character.
  static func completeLength(_ bytes: [UInt8]) -> Int {
    var i = bytes.count - 1
    var back = 0
    while i >= 0 && back < 4 {
      let byte = bytes[i]
      if byte & 0xC0 != 0x80 {
        let need = byte < 0x80 ? 1 : byte >= 0xF0 ? 4 : byte >= 0xE0 ? 3 : byte >= 0xC0 ? 2 : 1
        return bytes.count - i >= need ? bytes.count : i
      }
      i -= 1
      back += 1
    }
    return bytes.count
  }
}

/// A response's lower-cased headers, sorted (as `fetch`'s `Headers` iterates them).
private func bloomHeaders(of http: HTTPURLResponse) -> OrderedDictionary<String, String> {
  var headers: [(String, String)] = []
  for (name, value) in http.allHeaderFields {
    headers.append((String(describing: name).lowercased(), String(describing: value)))
  }
  headers.sort { $0.0 < $1.0 }
  return OrderedDictionary(headers)
}

extension URLSessionTransport {
  public func stream(
    _ request: HTTPRequest, cancellation: TaskSignal?, onChunk: (String) -> Void, isolation: isolated (any Actor)? = #isolation
  ) async throws -> HTTPReply {
    guard let url = Foundation.URL(string: request.url) else { throw URLError(.badURL) }
    // The timeout is the silence between chunks (URLSession's request timeout), as Android's read timeout.
    let timeout = request.timeoutSeconds > 0 ? request.timeoutSeconds : 60
    var r = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: timeout)
    r.httpMethod = request.method
    for (name, value) in request.headers { r.setValue(value, forHTTPHeaderField: name) }
    r.httpBody = request.body.map { Data($0.utf8) }
    try cancellation?.checkCancellation()
    try Task.checkCancellation()
    let (events, sink) = AsyncThrowingStream<HTTPStreamEvent, any Error>.makeStream()
    let configuration = URLSessionConfiguration.default
    configuration.urlCache = nil
    configuration.timeoutIntervalForRequest = timeout
    let session = URLSession(configuration: configuration, delegate: HTTPStreamDelegate(sink), delegateQueue: nil)
    defer { session.invalidateAndCancel() }
    let task = session.dataTask(with: r)
    let unsubscribe = cancellation?.onCancel { task.cancel() }
    defer { unsubscribe?() }
    var status = 0
    var headers: OrderedDictionary<String, String> = [:]
    var failed = Data()
    var text = HTTPUTF8Chunker()
    do {
      try await withTaskCancellationHandler {
        task.resume()
        for try await event in events {
          switch event {
          case .response(let code, let names):
            status = code
            headers = names
          case .data(let bytes):
            if status >= 200 && status < 300 {
              try cancellation?.checkCancellation()
              let chunk = text.push(bytes)
              if !chunk.isEmpty { onChunk(chunk) }
            } else {
              failed.append(bytes)
            }
          }
        }
      } onCancel: {
        task.cancel()
      }
    } catch {
      if cancellation?.aborted == true || Task.isCancelled { throw CancellationError() }
      throw error
    }
    if status >= 200 && status < 300 {
      let rest = text.finish()
      if !rest.isEmpty { onChunk(rest) }
      return HTTPReply(status: status, text: "", headers: headers)
    }
    var body = String(decoding: failed, as: UTF8.self)
    if body.hasPrefix("\u{FEFF}") { body.removeFirst() }
    return HTTPReply(status: status, text: body, headers: headers)
  }

  public func streamBytes(
    _ request: HTTPRequest, cancellation: TaskSignal?, onHead: (Int, OrderedDictionary<String, String>) -> Void,
    onChunk: ([Int]) -> Void, isolation: isolated (any Actor)? = #isolation
  ) async throws -> HTTPReply {
    guard let url = Foundation.URL(string: request.url) else { throw URLError(.badURL) }
    // The timeout is the silence between chunks (URLSession's request timeout), as Android's read timeout.
    let timeout = request.timeoutSeconds > 0 ? request.timeoutSeconds : 60
    var r = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: timeout)
    r.httpMethod = request.method
    for (name, value) in request.headers { r.setValue(value, forHTTPHeaderField: name) }
    r.httpBody = request.body.map { Data($0.utf8) }
    try cancellation?.checkCancellation()
    try Task.checkCancellation()
    let (events, sink) = AsyncThrowingStream<HTTPStreamEvent, any Error>.makeStream()
    let configuration = URLSessionConfiguration.default
    configuration.urlCache = nil
    configuration.timeoutIntervalForRequest = timeout
    let session = URLSession(configuration: configuration, delegate: HTTPStreamDelegate(sink), delegateQueue: nil)
    defer { session.invalidateAndCancel() }
    let task = session.dataTask(with: r)
    let unsubscribe = cancellation?.onCancel { task.cancel() }
    defer { unsubscribe?() }
    var status = 0
    var headers: OrderedDictionary<String, String> = [:]
    do {
      try await withTaskCancellationHandler {
        task.resume()
        for try await event in events {
          switch event {
          case .response(let code, let names):
            status = code
            headers = names
            onHead(code, names)
          case .data(let bytes):
            try cancellation?.checkCancellation()
            if !bytes.isEmpty { onChunk(bytes.map { Int($0) }) }
          }
        }
      } onCancel: {
        task.cancel()
      }
    } catch {
      if cancellation?.aborted == true || Task.isCancelled { throw CancellationError() }
      throw error
    }
    guard status != 0 else { throw URLError(.badServerResponse) }
    return HTTPReply(status: status, text: "", headers: headers)
  }

  public func reachable(_ url: String, cancellation: TaskSignal?, timeoutSeconds: Double) async throws -> Bool {
    guard let target = Foundation.URL(string: url) else { return false }
    let timeout = timeoutSeconds > 0 ? timeoutSeconds : 10
    var r = URLRequest(url: target, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: timeout)
    r.httpMethod = "GET"
    r.httpShouldHandleCookies = false
    try cancellation?.checkCancellation()
    try Task.checkCancellation()
    // Nothing of the app's goes along: no cookie store, no credentials, no cache; the whole ask ends at the timeout.
    let configuration = URLSessionConfiguration.ephemeral
    configuration.urlCache = nil
    configuration.httpCookieStorage = nil
    configuration.urlCredentialStorage = nil
    configuration.timeoutIntervalForRequest = timeout
    configuration.timeoutIntervalForResource = timeout
    let (events, sink) = AsyncThrowingStream<HTTPStreamEvent, any Error>.makeStream()
    let session = URLSession(
      configuration: configuration, delegate: HTTPStreamDelegate(sink, followsRedirects: false), delegateQueue: nil)
    defer { session.invalidateAndCancel() }
    let task = session.dataTask(with: r)
    let unsubscribe = cancellation?.onCancel { task.cancel() }
    defer { unsubscribe?() }
    do {
      return try await withTaskCancellationHandler {
        task.resume()
        // The first answer, its status whatever it is, is the server's: the body is never read.
        for try await event in events {
          if case .response = event {
            task.cancel()
            return true
          }
        }
        return false
      } onCancel: {
        task.cancel()
      }
    } catch {
      if cancellation?.aborted == true || Task.isCancelled { throw CancellationError() }
      return false
    }
  }

  public func upload(
    _ request: HTTPRequest, fromFile body: Foundation.URL, cancellation: TaskSignal?, onProgress: ((Int) -> Void)?,
    isolation: isolated (any Actor)? = #isolation
  ) async throws -> HTTPReply {
    guard let url = Foundation.URL(string: request.url) else { throw URLError(.badURL) }
    let timeout = request.timeoutSeconds > 0 ? request.timeoutSeconds : 60
    var r = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: timeout)
    r.httpMethod = request.method
    for (name, value) in request.headers { r.setValue(value, forHTTPHeaderField: name) }
    let configuration = URLSessionConfiguration.default
    configuration.urlCache = nil
    configuration.timeoutIntervalForRequest = timeout
    let progress = PutRangeProgress(report: onProgress, isolation: isolation)
    let delegate = PutRangeDelegate(onProgress: progress, followsRedirects: true)
    let session = URLSession(configuration: configuration, delegate: delegate, delegateQueue: nil)
    defer { session.finishTasksAndInvalidate() }
    let task = session.uploadTask(with: r, fromFile: body)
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
    var text = String(decoding: data, as: UTF8.self)
    if text.hasPrefix("\u{FEFF}") { text.removeFirst() }
    return HTTPReply(status: http.statusCode, text: text, headers: bloomHeaders(of: http))
  }
}

/// What a streamed request's delegate hands over: the response (status, headers), then the body's bytes as they arrive.
enum HTTPStreamEvent: Sendable {
  case response(Int, OrderedDictionary<String, String>)
  case data(Data)
}

/// A streamed request's delegate: every event into the stream the request reads, and its end (or failure) once.
private final class HTTPStreamDelegate: NSObject, URLSessionDataDelegate, @unchecked Sendable {
  private let sink: AsyncThrowingStream<HTTPStreamEvent, any Error>.Continuation
  /// Whether a redirect is followed (a stream's), or is itself the answer (`reachable`'s).
  private let followsRedirects: Bool

  init(_ sink: AsyncThrowingStream<HTTPStreamEvent, any Error>.Continuation, followsRedirects: Bool = true) {
    self.sink = sink
    self.followsRedirects = followsRedirects
  }

  func urlSession(
    _ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse,
    newRequest request: URLRequest, completionHandler: @escaping @Sendable (URLRequest?) -> Void
  ) {
    completionHandler(followsRedirects ? request : nil)
  }

  func urlSession(
    _ session: URLSession, dataTask: URLSessionDataTask, didReceive response: URLResponse,
    completionHandler: @escaping @Sendable (URLSession.ResponseDisposition) -> Void
  ) {
    if let http = response as? HTTPURLResponse {
      sink.yield(.response(http.statusCode, bloomHeaders(of: http)))
    }
    completionHandler(.allow)
  }

  func urlSession(_ session: URLSession, dataTask: URLSessionDataTask, didReceive data: Data) {
    sink.yield(.data(data))
  }

  func urlSession(_ session: URLSession, task: URLSessionTask, didCompleteWithError error: (any Error)?) {
    if let error { sink.finish(throwing: error) } else { sink.finish() }
  }
}
