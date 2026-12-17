// Generated from stdlib/Bloom/HTML.bloom by the Swift backend (compiler/crates/native/tests/swift_std_html.rs). Do not
// edit: change HTML.bloom, then `BLESS=1 cargo test -p bloom_native --test swift_std_html`.

import Foundation

/// One attribute of an element, as written (its name lower-cased, its value with character references decoded).
nonisolated public struct HTMLAttribute: Equatable, Sendable {
  public let name: String
  public let value: String

  public init(name: String, value: String) {
    self.name = name
    self.value = value
  }
}

/// An element: its tag (lower-cased), its attributes and what is inside it.
nonisolated public struct HTMLElement: Equatable {
  public let name: String
  public let attributes: [HTMLAttribute]
  public let children: [HTMLNode]

  public init(name: String, attributes: [HTMLAttribute], children: [HTMLNode]) {
    self.name = name
    self.attributes = attributes
    self.children = children
  }

  public func attribute(_ name: String) -> String? {
    for attribute in attributes where attribute.name == name {
      return attribute.value
    }
    return nil
  }
}

/// A node of a document: an element or a run of text.
nonisolated public enum HTMLNode: Equatable {
  case element(HTMLElement)
  case text(String)
}

/// The text a node holds, its elements' text in order (`textContent`).
nonisolated public func htmlText(_ node: HTMLNode) -> String {
  switch node {
  case .text(let t):
    return t
  case .element(let e):
    return e.children.map { c in htmlText(c) }.joined(separator: "")
  }
}

/// The named references a mail writes (the full HTML table is two thousand names; one not here is left as written, which is text).
nonisolated private let HTML_NAMED: OrderedDictionary<String, Int> = (["amp": 38, "lt": 60, "gt": 62, "quot": 34, "apos": 39, "nbsp": 160, "copy": 169, "reg": 174, "trade": 8482, "hellip": 8230, "mdash": 8212, "ndash": 8211, "lsquo": 8216, "rsquo": 8217, "sbquo": 8218, "ldquo": 8220, "rdquo": 8221, "bdquo": 8222, "laquo": 171, "raquo": 187, "lsaquo": 8249, "rsaquo": 8250, "bull": 8226, "middot": 183, "euro": 8364, "pound": 163, "yen": 165, "cent": 162, "curren": 164, "deg": 176, "plusmn": 177, "times": 215, "divide": 247, "frac12": 189, "frac14": 188, "frac34": 190, "sup1": 185, "sup2": 178, "sup3": 179, "sect": 167, "para": 182, "iexcl": 161, "iquest": 191, "shy": 173, "zwnj": 8204, "zwj": 8205, "lrm": 8206, "rlm": 8207, "ensp": 8194, "emsp": 8195, "thinsp": 8201, "dagger": 8224, "Dagger": 8225, "permil": 8240, "prime": 8242, "larr": 8592, "uarr": 8593, "rarr": 8594, "darr": 8595, "harr": 8596, "hearts": 9829, "check": 10003, "ordf": 170, "ordm": 186, "macr": 175, "acute": 180, "micro": 181, "cedil": 184, "uml": 168, "not": 172, "brvbar": 166, "agrave": 224, "aacute": 225, "acirc": 226, "atilde": 227, "auml": 228, "aring": 229, "aelig": 230, "ccedil": 231, "egrave": 232, "eacute": 233, "ecirc": 234, "euml": 235, "igrave": 236, "iacute": 237, "icirc": 238, "iuml": 239, "eth": 240, "ntilde": 241, "ograve": 242, "oacute": 243, "ocirc": 244, "otilde": 245, "ouml": 246, "oslash": 248, "ugrave": 249, "uacute": 250, "ucirc": 251, "uuml": 252, "yacute": 253, "thorn": 254, "yuml": 255, "szlig": 223, "Agrave": 192, "Aacute": 193, "Acirc": 194, "Atilde": 195, "Auml": 196, "Aring": 197, "AElig": 198, "Ccedil": 199, "Egrave": 200, "Eacute": 201, "Ecirc": 202, "Euml": 203, "Igrave": 204, "Iacute": 205, "Icirc": 206, "Iuml": 207, "ETH": 208, "Ntilde": 209, "Ograve": 210, "Oacute": 211, "Ocirc": 212, "Otilde": 213, "Ouml": 214, "Oslash": 216, "Ugrave": 217, "Uacute": 218, "Ucirc": 219, "Uuml": 220, "Yacute": 221, "THORN": 222, "oelig": 339, "OElig": 338, "scaron": 353, "Scaron": 352, "Yuml": 376, "fnof": 402, "circ": 710, "tilde": 732] as OrderedDictionary)

/// The character a code point is (U+FFFD for none, a surrogate or zero), through JSON's `\u` escapes, which every backend decodes.
nonisolated private func characterOf(_ codePoint: Int) -> String {
  let point = codePoint <= 0 || codePoint > 1114111 || (codePoint >= 55296 && codePoint <= 57343) ? 65533 : codePoint
  let hex = { (n: Int) in
    let digits = "0123456789abcdef".characters
    var out = ""
    for shift in [12, 8, 4, 0] {
      out += digits[(n >> shift) & 15]
    }
    return out
  }
  let escaped = point < 65536 ? "\\u\(hex(point))" : "\\u\(hex(55296 + ((point - 65536) >> 10)))\\u\(hex(56320 + ((point - 65536) & 1023)))"
  return (try? JSON.decode(String.self, from: "\"\(escaped)\"")) ?? ""
}

nonisolated private let AMP = 38

nonisolated private let SEMI = 59

nonisolated private let HASH = 35

nonisolated private func isAsciiDigit(_ u: Int) -> Bool {
  return u >= 48 && u <= 57
}

nonisolated private func isAsciiHex(_ u: Int) -> Bool {
  return isAsciiDigit(u) || (u >= 65 && u <= 70) || (u >= 97 && u <= 102)
}

nonisolated private func isAsciiAlpha(_ u: Int) -> Bool {
  return (u >= 65 && u <= 90) || (u >= 97 && u <= 122)
}

nonisolated private func isHtmlSpace(_ u: Int) -> Bool {
  return u == 32 || u == 9 || u == 10 || u == 12 || u == 13
}

/// `text` with its character references decoded (`&amp;`, `&#233;`, `&#xe9;`); a reference that names nothing stays as written.
nonisolated public func decodeHTMLEntities(_ text: String) -> String {
  if !text.contains("&") {
    return text
  }
  let units = text.bloomUTF16.codeUnits
  var out = ""
  var start = 0
  var i = 0
  while i < units.count {
    if units[i] != AMP {
      i += 1
      continue
    }
    var j = i + 1
    var decoded: String? = nil
    if j < units.count && units[j] == HASH {
      j += 1
      let hex = j < units.count && (units[j] == 120 || units[j] == 88)
      if hex {
        j += 1
      }
      let digitsStart = j
      var value = 0
      while j < units.count && (hex ? isAsciiHex(units[j]) : isAsciiDigit(units[j])) && j - digitsStart < 8 {
        let u = units[j]
        let digit = isAsciiDigit(u) ? u - 48 : (u >= 97 ? u - 87 : u - 55)
        value = value * (hex ? 16 : 10) + digit
        j += 1
      }
      if j > digitsStart {
        decoded = characterOf(value)
        if j < units.count && units[j] == SEMI {
          j += 1
        }
      }
    } else {
      let nameStart = j
      while j < units.count && (isAsciiAlpha(units[j]) || isAsciiDigit(units[j])) && j - nameStart < 10 {
        j += 1
      }
      if j > nameStart && j < units.count && units[j] == SEMI {
        if let point = HTML_NAMED[text.bloomUTF16.slice(nameStart, j)] {
          decoded = characterOf(point)
          j += 1
        }
      }
    }
    if let character = decoded {
      out += text.bloomUTF16.slice(start, i) + character
      start = j
      i = j
    } else {
      i += 1
    }
  }
  return out + text.bloomUTF16.slice(start, units.count)
}

/// Elements with no content and no end tag.
nonisolated private let HTML_VOID: OrderedSet<String> = ["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "param", "source", "track", "wbr", "keygen", "frame"]

/// Elements whose content is raw text up to their end tag (never markup).
nonisolated private let HTML_RAW_TEXT: OrderedSet<String> = ["script", "style", "textarea", "title", "xmp", "iframe", "noembed", "noframes", "noscript", "plaintext"]

/// Elements that close an open `p` before them.
nonisolated private let HTML_CLOSES_P: OrderedSet<String> = ["address", "article", "aside", "blockquote", "center", "details", "dir", "div", "dl", "fieldset", "figcaption", "figure", "footer", "form", "h1", "h2", "h3", "h4", "h5", "h6", "header", "hgroup", "hr", "li", "main", "menu", "nav", "ol", "p", "pre", "section", "summary", "table", "ul"]

/// An element still open while the tree is built.
nonisolated private struct OpenElement {
  let name: String
  let attributes: [HTMLAttribute]
  var children: [HTMLNode]

  fileprivate init(name: String, attributes: [HTMLAttribute], children: [HTMLNode]) {
    self.name = name
    self.attributes = attributes
    self.children = children
  }
}

/// `html` read into a tree, as a browser would read it for display (tolerantly: an unclosed element closes at its parent's end, a stray end
/// tag is ignored, a `p` closes before a block). Comments, doctypes and processing instructions are dropped; the raw text of `script`,
/// `style` and their like is kept as one text node of their element.
nonisolated public func parseHTML(_ html: String) -> [HTMLNode] {
  let units = html.bloomUTF16.codeUnits
  let count = units.count
  var stack: [OpenElement] = [OpenElement(name: "#root", attributes: [], children: [])]
  var textStart = 0
  var i = 0
  func flushText(_ end: Int) {
    if end > textStart {
      let text = decodeHTMLEntities(html.bloomUTF16.slice(textStart, end))
      var top = stack[stack.count - 1]
      top.children.append(.text(text))
      stack[stack.count - 1] = top
    }
  }
  func closeTop() {
    let done = stack.removeLast()
    var parent = stack[stack.count - 1]
    parent.children.append(.element(HTMLElement(name: done.name, attributes: done.attributes, children: done.children)))
    stack[stack.count - 1] = parent
  }
  func isOpen(_ name: String) -> Bool {
    var k = stack.count - 1
    while k > 0 {
      if stack[k].name == name {
        return true
      }
      if stack[k].name == "table" && name != "table" {
        return false
      }
      if name == "li" && (stack[k].name == "ul" || stack[k].name == "ol") {
        return false
      }
      if (name == "dd" || name == "dt") && stack[k].name == "dl" {
        return false
      }
      k -= 1
    }
    return false
  }
  func closeUpTo(_ name: String) {
    while stack.count > 1 {
      let top = stack[stack.count - 1].name
      closeTop()
      if top == name {
        return
      }
    }
  }
  func lowerAscii(_ s: String) -> String {
    return s.lowercased()
  }
  while i < count {
    if units[i] != 60 {
      i += 1
      continue
    }
    let next = i + 1 < count ? units[i + 1] : -1
    if next == 33 {
      flushText(i)
      if i + 3 < count && units[i + 2] == 45 && units[i + 3] == 45 {
        var j = i + 4
        while j + 2 < count && !(units[j] == 45 && units[j + 1] == 45 && units[j + 2] == 62) {
          j += 1
        }
        i = j + 2 < count ? j + 3 : count
      } else {
        var j = i + 2
        while j < count && units[j] != 62 {
          j += 1
        }
        i = j < count ? j + 1 : count
      }
      textStart = i
      continue
    }
    if next == 63 {
      flushText(i)
      var j = i + 2
      while j < count && units[j] != 62 {
        j += 1
      }
      i = j < count ? j + 1 : count
      textStart = i
      continue
    }
    let end = next == 47
    let nameAt = end ? i + 2 : i + 1
    if nameAt >= count || !isAsciiAlpha(units[nameAt]) {
      if end && nameAt < count && units[nameAt] == 62 {
        flushText(i)
        i = nameAt + 1
        textStart = i
      } else if end && nameAt < count {
        flushText(i)
        var j = nameAt
        while j < count && units[j] != 62 {
          j += 1
        }
        i = j < count ? j + 1 : count
        textStart = i
      } else {
        i += 1
      }
      continue
    }
    flushText(i)
    var j = nameAt
    while j < count && !isHtmlSpace(units[j]) && units[j] != 47 && units[j] != 62 {
      j += 1
    }
    let name = lowerAscii(html.bloomUTF16.slice(nameAt, j))
    var attributes: [HTMLAttribute] = []
    var seen: OrderedSet<String> = []
    var selfClosing = false
    while j < count && units[j] != 62 {
      if isHtmlSpace(units[j]) {
        j += 1
        continue
      }
      if units[j] == 47 {
        selfClosing = j + 1 < count && units[j + 1] == 62
        j += 1
        continue
      }
      let attrStart = j
      j += 1
      while j < count && !isHtmlSpace(units[j]) && units[j] != 47 && units[j] != 62 && units[j] != 61 {
        j += 1
      }
      let attrName = lowerAscii(html.bloomUTF16.slice(attrStart, j))
      while j < count && isHtmlSpace(units[j]) {
        j += 1
      }
      var value = ""
      if j < count && units[j] == 61 {
        j += 1
        while j < count && isHtmlSpace(units[j]) {
          j += 1
        }
        if j < count && (units[j] == 34 || units[j] == 39) {
          let quote = units[j]
          let valueStart = j + 1
          j = valueStart
          while j < count && units[j] != quote {
            j += 1
          }
          value = decodeHTMLEntities(html.bloomUTF16.slice(valueStart, j))
          if j < count {
            j += 1
          }
        } else {
          let valueStart = j
          while j < count && !isHtmlSpace(units[j]) && units[j] != 62 {
            j += 1
          }
          value = decodeHTMLEntities(html.bloomUTF16.slice(valueStart, j))
        }
      }
      if !seen.contains(attrName) {
        seen.insert(attrName)
        attributes.append(HTMLAttribute(name: attrName, value: value))
      }
    }
    i = j < count ? j + 1 : count
    textStart = i
    if end {
      if isOpen(name) {
        closeUpTo(name)
      } else if name == "p" {
        var top = stack[stack.count - 1]
        top.children.append(.element(HTMLElement(name: "p", attributes: [], children: [])))
        stack[stack.count - 1] = top
      }
      continue
    }
    if HTML_CLOSES_P.contains(name) && isOpen("p") {
      closeUpTo("p")
    }
    if name == "li" && isOpen("li") {
      closeUpTo("li")
    }
    if (name == "dt" || name == "dd") {
      if isOpen("dd") {
        closeUpTo("dd")
      }
      if isOpen("dt") {
        closeUpTo("dt")
      }
    }
    if name == "tr" && isOpen("tr") {
      closeUpTo("tr")
    }
    if (name == "td" || name == "th") {
      if isOpen("td") {
        closeUpTo("td")
      }
      if isOpen("th") {
        closeUpTo("th")
      }
    }
    if name == "option" && isOpen("option") {
      closeUpTo("option")
    }
    if HTML_VOID.contains(name) || (selfClosing && !HTML_RAW_TEXT.contains(name)) {
      var top = stack[stack.count - 1]
      top.children.append(.element(HTMLElement(name: name, attributes: attributes, children: [])))
      stack[stack.count - 1] = top
      continue
    }
    if HTML_RAW_TEXT.contains(name) {
      var k = i
      var close = count
      while k + 1 < count {
        if units[k] == 60 && units[k + 1] == 47 && lowerAscii(html.bloomUTF16.slice(k + 2, min(k + 2 + name.bloomUTF16.count, count))) == name {
          let after = k + 2 + name.bloomUTF16.count
          if after >= count || isHtmlSpace(units[after]) || units[after] == 62 || units[after] == 47 {
            close = k
            break
          }
        }
        k += 1
      }
      let raw = html.bloomUTF16.slice(i, close)
      let content = name == "textarea" || name == "title" ? decodeHTMLEntities(raw) : raw
      var top = stack[stack.count - 1]
      top.children.append(.element(HTMLElement(name: name, attributes: attributes, children: content.isEmpty ? [] : [.text(content)])))
      stack[stack.count - 1] = top
      var m = close
      while m < count && units[m] != 62 {
        m += 1
      }
      i = m < count ? m + 1 : count
      textStart = i
      continue
    }
    stack.append(OpenElement(name: name, attributes: attributes, children: []))
  }
  flushText(count)
  while stack.count > 1 {
    closeTop()
  }
  return stack[0].children
}

/// Text escaped for an element's content.
nonisolated private func escapeText(_ text: String) -> String {
  return text.replacingOccurrences(of: "&", with: "&amp;").replacingOccurrences(of: "<", with: "&lt;").replacingOccurrences(of: ">", with: "&gt;")
}

/// Text escaped for a double-quoted attribute value.
nonisolated private func escapeAttribute(_ text: String) -> String {
  return escapeText(text).replacingOccurrences(of: "\"", with: "&quot;")
}

/// Nodes written back as HTML: every text and attribute escaped, so the markup a browser reads again is exactly this tree; a `style`'s text
/// is written as it is (a safe stylesheet holds no `<`).
nonisolated public func serializeHTML(_ nodes: [HTMLNode]) -> String {
  var out = ""
  for node in nodes {
    switch node {
    case .text(let t):
      out += escapeText(t)
    case .element(let e):
      out += "<\(e.name)"
      for attribute in e.attributes {
        out += " \(attribute.name)=\"\(escapeAttribute(attribute.value))\""
      }
      out += ">"
      if HTML_VOID.contains(e.name) {
        continue
      }
      if e.name == "style" {
        out += e.children.map { c in htmlText(c) }.joined(separator: "")
      } else {
        out += serializeHTML(e.children)
      }
      out += "</\(e.name)>"
    }
  }
  return out
}

/// How `sanitizeHTML` routes what a document would load.
nonisolated public struct HTMLPolicy: Sendable, Equatable {
  public var imageProxy: String?
  public var internalHosts: [String]
  public var inlineImages: OrderedDictionary<String, String>
  public var videoLinkLabel: String
  public var audioLinkLabel: String

  public init(imageProxy: String? = nil, internalHosts: [String] = [], inlineImages: OrderedDictionary<String, String> = [:], videoLinkLabel: String = "", audioLinkLabel: String = "") {
    self.imageProxy = imageProxy
    self.internalHosts = internalHosts
    self.inlineImages = inlineImages
    self.videoLinkLabel = videoLinkLabel
    self.audioLinkLabel = audioLinkLabel
  }
}

/// A document made safe to draw: only `sanitizeHTML` makes one.
nonisolated public struct SafeHTML: Equatable {
  public let nodes: [HTMLNode]

  init(nodes: [HTMLNode]) {
    self.nodes = nodes
  }

  public var isEmpty: Bool {
    return !htmlVisible(nodes)
  }
}

/// Elements kept, with their allowed attributes.
nonisolated private let HTML_ALLOWED: OrderedSet<String> = ["a", "abbr", "acronym", "address", "area", "article", "aside", "b", "bdi", "bdo", "big", "blockquote", "br", "caption", "center", "cite", "code", "col", "colgroup", "dd", "del", "details", "dfn", "div", "dl", "dt", "em", "figcaption", "figure", "font", "footer", "h1", "h2", "h3", "h4", "h5", "h6", "header", "hgroup", "hr", "i", "img", "ins", "kbd", "li", "main", "map", "mark", "nav", "ol", "p", "picture", "pre", "q", "rp", "rt", "ruby", "s", "samp", "section", "small", "source", "span", "strike", "strong", "style", "sub", "summary", "sup", "table", "tbody", "td", "tfoot", "th", "thead", "time", "tr", "tt", "u", "ul", "var", "wbr"]

/// Elements dropped with everything inside them: what runs, embeds, submits, styles from elsewhere or is foreign content (inside `svg`
/// and `math` a browser reads `style` as markup).
nonisolated private let HTML_DROPPED: OrderedSet<String> = ["script", "iframe", "frame", "frameset", "object", "embed", "applet", "param", "meta", "base", "link", "template", "noscript", "noembed", "noframes", "xmp", "plaintext", "title", "form", "input", "button", "textarea", "select", "option", "optgroup", "datalist", "output", "keygen", "svg", "math", "canvas", "dialog", "portal", "slot", "track", "head"]

/// Attributes every kept element may carry.
nonisolated private let HTML_GLOBAL_ATTRIBUTES: OrderedSet<String> = ["align", "bgcolor", "border", "cellpadding", "cellspacing", "class", "color", "colspan", "dir", "face", "height", "hspace", "id", "lang", "name", "rowspan", "size", "span", "start", "style", "summary", "title", "type", "valign", "vspace", "width", "abbr", "scope", "headers", "nowrap", "reversed", "datetime", "alt", "role", "aria-label", "aria-hidden", "open"]

/// The schemes a link may open.
nonisolated private let HTML_LINK_SCHEMES: OrderedSet<String> = ["http", "https", "mailto", "tel"]

/// `value` as a URL parser reads it: no C0 controls or spaces around it, no tab or line break inside.
nonisolated private func cleanURL(_ value: String) -> String {
  let units = value.bloomUTF16.codeUnits
  var start = 0
  var end = units.count
  while start < end && units[start] <= 32 {
    start += 1
  }
  while end > start && units[end - 1] <= 32 {
    end -= 1
  }
  var out = ""
  var run = start
  var k = start
  while k < end {
    if units[k] == 9 || units[k] == 10 || units[k] == 13 {
      out += value.bloomUTF16.slice(run, k)
      run = k + 1
    }
    k += 1
  }
  return out + value.bloomUTF16.slice(run, end)
}

/// A URL's scheme, lower-cased (`https`), or none for a reference without one.
nonisolated private func urlScheme(_ url: String) -> String? {
  let units = url.bloomUTF16.codeUnits
  if units.isEmpty || !isAsciiAlpha(units[0]) {
    return nil
  }
  var k = 1
  while k < units.count {
    let u = units[k]
    if u == 58 {
      return url.bloomUTF16.slice(0, k).lowercased()
    }
    if !(isAsciiAlpha(u) || isAsciiDigit(u) || u == 43 || u == 45 || u == 46) {
      return nil
    }
    k += 1
  }
  return nil
}

/// A link's address, or none when it may not be opened: http(s), mailto and tel, or a `#` jump inside the document.
nonisolated public func safeLinkURL(_ value: String) -> String? {
  let url = cleanURL(value)
  if url.isEmpty {
    return nil
  }
  if url.hasPrefix("#") {
    return url
  }
  guard let scheme = urlScheme(url), HTML_LINK_SCHEMES.contains(scheme) else {
    return nil
  }
  if (scheme == "http" || scheme == "https") && hostOf(url) == nil {
    return nil
  }
  return url
}

/// The host of an http(s) URL, lower-cased, or none when it names none (a backslash is a slash to a browser).
nonisolated private func hostOf(_ url: String) -> String? {
  guard let scheme = urlScheme(url), scheme == "http" || scheme == "https" else {
    return nil
  }
  var rest = url.bloomUTF16.slice(scheme.bloomUTF16.count + 1, url.bloomUTF16.count).replacingOccurrences(of: "\\", with: "/")
  while rest.hasPrefix("/") {
    rest = String(rest.dropFirst())
  }
  var host = ""
  for char in rest.characters {
    if char == "/" || char == "?" || char == "#" {
      break
    }
    host += char
  }
  if let at = host.lastIndex(of: "@") {
    host = String(host.dropFirst(at + 1))
  }
  if host.hasPrefix("[") {
    if let close = host.firstIndex(of: "]") {
      host = String(host.prefix(close + 1))
    }
  } else if let colon = host.firstIndex(of: ":") {
    host = String(host.prefix(colon))
  }
  let lowered = host.lowercased()
  return lowered.isEmpty ? nil : lowered
}

/// `text` as UTF-8 bytes.
nonisolated private func utf8Bytes(_ text: String) -> [Int] {
  let units = text.bloomUTF16.codeUnits
  var out: [Int] = []
  var k = 0
  while k < units.count {
    var point = units[k]
    if point >= 55296 && point <= 56319 && k + 1 < units.count && units[k + 1] >= 56320 && units[k + 1] <= 57343 {
      point = 65536 + ((point - 55296) << 10) + (units[k + 1] - 56320)
      k += 1
    }
    if point < 128 {
      out.append(point)
    } else if point < 2048 {
      out.append(192 | (point >> 6))
      out.append(128 | (point & 63))
    } else if point < 65536 {
      out.append(224 | (point >> 12))
      out.append(128 | ((point >> 6) & 63))
      out.append(128 | (point & 63))
    } else {
      out.append(240 | (point >> 18))
      out.append(128 | ((point >> 12) & 63))
      out.append(128 | ((point >> 6) & 63))
      out.append(128 | (point & 63))
    }
    k += 1
  }
  return out
}

/// `bytes` as standard base64 with padding (RFC 4648 section 4).
nonisolated private func base64Encoded(_ bytes: [Int]) -> String {
  let alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/".characters
  var out = ""
  var k = 0
  while k < bytes.count {
    let b0 = bytes[k]
    let b1 = k + 1 < bytes.count ? bytes[k + 1] : 0
    let b2 = k + 2 < bytes.count ? bytes[k + 2] : 0
    let n = (b0 << 16) | (b1 << 8) | b2
    out += alphabet[(n >> 18) & 63]
    out += alphabet[(n >> 12) & 63]
    out += k + 1 < bytes.count ? alphabet[(n >> 6) & 63] : "="
    out += k + 2 < bytes.count ? alphabet[n & 63] : "="
    k += 3
  }
  return out
}

/// Whether a host is one of the app's own (or under one).
nonisolated private func isInternalHost(_ host: String, _ policy: HTMLPolicy) -> Bool {
  for own in policy.internalHosts {
    let lowered = own.lowercased()
    if host == lowered || host.hasSuffix(".\(lowered)") {
      return true
    }
  }
  return false
}

/// The form a Content-ID is compared in: no `cid:`, percent-decoded, no angle brackets, lower-cased.
nonisolated public func normalizeContentId(_ value: String) -> String {
  var id = value.trimmed()
  if id.lowercased().hasPrefix("cid:") {
    id = String(id.dropFirst(4))
  }
  id = percentDecoded(id)
  if id.hasPrefix("<") {
    id = String(id.dropFirst())
  }
  if id.hasSuffix(">") {
    id = String(id.dropLast())
  }
  return id.lowercased()
}

/// What a picture loads instead of `value`: an inline image by its Content-ID, an http(s) picture through the proxy (the app's own hosts as
/// they are), none for anything else (a `data:`, `javascript:`, a relative or a broken reference loads nothing).
nonisolated public func routedImageURL(_ value: String, _ policy: HTMLPolicy) -> String? {
  let url = cleanURL(value)
  if url.isEmpty {
    return nil
  }
  let scheme = urlScheme(url)
  if scheme == "cid" {
    var inline: OrderedDictionary<String, String> = [:]
    for (key, resolved) in policy.inlineImages {
      inline[normalizeContentId(key)] = resolved
    }
    return inline[normalizeContentId(url)]
  }
  let absolute = scheme == nil && (url.hasPrefix("//") || url.hasPrefix("\\\\") || url.hasPrefix("/\\") || url.hasPrefix("\\/")) ? "https:\(url)" : url
  guard let s = urlScheme(absolute), s == "http" || s == "https", let host = hostOf(absolute) else {
    return nil
  }
  let withoutFragment = absolute.firstIndex(of: "#").map { at in String(absolute.prefix(at)) } ?? absolute
  if isInternalHost(host, policy) {
    return withoutFragment
  }
  guard let proxy = policy.imageProxy else {
    return nil
  }
  return "\(proxy)?url=\(percentEncoded(base64Encoded(utf8Bytes(withoutFragment))))"
}

/// `srcset` with each candidate's URL routed, the ones that cannot be dropped (its candidates split as the HTML spec splits them).
nonisolated private func routedSrcset(_ srcset: String, _ policy: HTMLPolicy) -> String? {
  var out: [String] = []
  for candidate in srcset.components(separatedBy: ",") {
    let parts = candidate.trimmed().components(separatedBy: " ").filter { p in !p.isEmpty }
    guard let first = parts.first else {
      continue
    }
    guard let url = routedImageURL(first, policy) else {
      continue
    }
    out.append(([url] + Array(Array(parts.dropFirst()))).joined(separator: " "))
  }
  return out.isEmpty ? nil : out.joined(separator: ", ")
}

/// What no kept stylesheet may hold, after its comments are removed (lower-cased): anything that runs, binds or loads a stylesheet or a font,
/// and what would style the view around the document (`:host`) rather than the document.
nonisolated(unsafe) private let CSS_FORBIDDEN = ["expression", "javascript:", "vbscript:", "behavior", "-moz-binding", "@import", "@namespace", "@font-face", "image-set", "src(", "<", "\\", ":host", "::part", "::slotted"]

/// A stylesheet or a `style` attribute made safe, or none when it is dropped whole: comments removed; one holding an escape, a `<` or
/// anything in `CSS_FORBIDDEN` dropped (losing a mail's styling is the recoverable failure, loading a tracker is not); every `url(…)` routed
/// as a picture, and the sheet dropped when one cannot be.
nonisolated public func sanitizeCSS(_ css: String, _ policy: HTMLPolicy) -> String? {
  var text = css
  while let open = text.firstIndex(of: "/*") {
    let close = text.firstIndex(of: "*/", from: open + 2)
    text = String(text.prefix(open)) + " " + (close.map { c in String(text.dropFirst(c + 2)) } ?? "")
  }
  let lowered = text.lowercased()
  for word in CSS_FORBIDDEN where lowered.contains(word) {
    return nil
  }
  var out = ""
  var rest = text
  while true {
    guard let at = rest.lowercased().firstIndex(of: "url(") else {
      break
    }
    out += String(rest.prefix(at))
    let inner = String(rest.dropFirst(at + 4))
    guard let close = inner.firstIndex(of: ")") else {
      return nil
    }
    var raw = String(inner.prefix(close)).trimmed()
    if (raw.hasPrefix("\"") && raw.hasSuffix("\"") && raw.count >= 2) || (raw.hasPrefix("'") && raw.hasSuffix("'") && raw.count >= 2) {
      raw = String(String(raw.dropFirst()).dropLast())
    }
    guard let routed = routedImageURL(raw, policy) else {
      return nil
    }
    if routed.contains("\"") || routed.contains(")") {
      return nil
    }
    out += "url(\"\(routed)\")"
    rest = String(inner.dropFirst(close + 1))
  }
  return out + rest
}

/// Whether nodes draw anything: text that is not only spaces, or a picture.
nonisolated private func htmlVisible(_ nodes: [HTMLNode]) -> Bool {
  for node in nodes {
    switch node {
    case .text(let t):
      if !t.trimmed().isEmpty {
        return true
      }
    case .element(let e):
      if e.name == "img" {
        return true
      }
      if e.name != "style" && htmlVisible(e.children) {
        return true
      }
    }
  }
  return false
}

/// A kept element's attributes: the allowed ones, links and pictures routed, styles made safe.
nonisolated private func safeAttributes(_ element: HTMLElement, _ policy: HTMLPolicy) -> [HTMLAttribute] {
  var out: [HTMLAttribute] = []
  for attribute in element.attributes {
    let name = attribute.name
    let value = attribute.value
    if name == "href" && (element.name == "a" || element.name == "area") {
      if let url = safeLinkURL(value) {
        out.append(HTMLAttribute(name: "href", value: url))
      }
    } else if name == "src" && (element.name == "img" || element.name == "source") {
      if let url = routedImageURL(value, policy) {
        out.append(HTMLAttribute(name: "src", value: url))
      }
    } else if name == "srcset" && (element.name == "img" || element.name == "source") {
      if let set = routedSrcset(value, policy) {
        out.append(HTMLAttribute(name: "srcset", value: set))
      }
    } else if name == "background" && ["table", "td", "th", "tr", "tbody", "body", "div"].contains(element.name) {
      if let url = routedImageURL(value, policy) {
        out.append(HTMLAttribute(name: "background", value: url))
      }
    } else if name == "style" {
      if let css = sanitizeCSS(value, policy) {
        out.append(HTMLAttribute(name: "style", value: css))
      }
    } else if (name == "coords" || name == "shape") && element.name == "area" {
      out.append(attribute)
    } else if name == "usemap" && element.name == "img" {
      if value.hasPrefix("#") {
        out.append(attribute)
      }
    } else if (name == "media" || name == "sizes") && (element.name == "source" || element.name == "img" || element.name == "style") {
      out.append(attribute)
    } else if HTML_GLOBAL_ATTRIBUTES.contains(name) {
      out.append(attribute)
    }
  }
  return out
}

/// A `video` or an `audio` (which cannot play here: the proxy serves only pictures) as its fallback content and a link to its file, which
/// loads nothing until it is pressed and then opens outside.
nonisolated private func mediaReplacement(_ element: HTMLElement, _ policy: HTMLPolicy) -> [HTMLNode] {
  var sources: [String] = []
  if let src = element.attribute("src") {
    sources.append(src)
  }
  var fallback: [HTMLNode] = []
  for child in element.children {
    if case .element(let e) = child, e.name == "source" || e.name == "track" {
      if e.name == "source", let src = e.attribute("src") {
        sources.append(src)
      }
    } else {
      fallback.append(child)
    }
  }
  var out = sanitizeNodes(fallback, policy)
  for source in sources {
    if let url = safeLinkURL(source), url.hasPrefix("http") {
      let label = element.name == "audio" ? policy.audioLinkLabel : policy.videoLinkLabel
      out.append(.element(HTMLElement(name: "a", attributes: [HTMLAttribute(name: "href", value: url)], children: [.text(label.isEmpty ? url : label)])))
      break
    }
  }
  return out
}

/// Nodes made safe: kept elements with their safe attributes, dropped ones gone with their content, any other unwrapped to its content.
nonisolated private func sanitizeNodes(_ nodes: [HTMLNode], _ policy: HTMLPolicy) -> [HTMLNode] {
  var out: [HTMLNode] = []
  for node in nodes {
    switch node {
    case .text(_):
      out.append(node)
    case .element(let e):
      if HTML_DROPPED.contains(e.name) {
        if e.name == "head" {
          for child in e.children {
            if case .element(let h) = child, h.name == "style" {
              out.append(contentsOf: sanitizeNodes([child], policy))
            }
          }
        }
        continue
      }
      if e.name == "video" || e.name == "audio" {
        out.append(contentsOf: mediaReplacement(e, policy))
        continue
      }
      if e.name == "style" {
        let css = e.children.map { c in htmlText(c) }.joined(separator: "")
        if let safe = sanitizeCSS(css, policy) {
          out.append(.element(HTMLElement(name: "style", attributes: safeAttributes(e, policy).filter { a in a.name == "media" }, children: [.text(safe)])))
        }
        continue
      }
      if HTML_ALLOWED.contains(e.name) {
        out.append(.element(HTMLElement(name: e.name, attributes: safeAttributes(e, policy), children: sanitizeNodes(e.children, policy))))
      } else {
        out.append(contentsOf: sanitizeNodes(e.children, policy))
      }
    }
  }
  return out
}

/// `html` made safe to draw by `policy` (see the top of this file).
nonisolated public func sanitizeHTML(_ html: String, policy: HTMLPolicy = HTMLPolicy()) -> SafeHTML {
  return SafeHTML(nodes: sanitizeNodes(parseHTML(html), policy))
}

/// Nodes already read (a part of a document an app split off, as a mail's quote) made safe to draw by `policy`.
nonisolated public func sanitizeHTMLNodes(_ nodes: [HTMLNode], policy: HTMLPolicy = HTMLPolicy()) -> SafeHTML {
  return SafeHTML(nodes: sanitizeNodes(nodes, policy))
}

/// Nodes as the web's renderer builds them: a text is a string, an element `[name, {attributes}, [children]]`.
nonisolated public func htmlTreeJSON(_ nodes: [HTMLNode]) -> JSONValue {
  return [HTMLNode].encode(nodes, { node in htmlNodeJSON(node) })
}

/// One node of `htmlTreeJSON`: text as a string, an element as `[name, {attributes}, [children]]`.
nonisolated private func htmlNodeJSON(_ node: HTMLNode) -> JSONValue {
  switch node {
  case .text(let t):
    return (String.encode(t) as JSONValue)
  case .element(let e):
    var attributes: OrderedDictionary<String, JSONValue> = [:]
    for attribute in e.attributes {
      attributes[attribute.name] = (String.encode(attribute.value) as JSONValue)
    }
    let parts: [JSONValue] = [(String.encode(e.name) as JSONValue), jsonObject(attributes), htmlTreeJSON(e.children)]
    return [JSONValue].encode(parts, { v in v })
  }
}

/// The hosts a sanitised document loads pictures from (its `src`, `srcset`, `background` and stylesheet `url(…)`s): what a web view that
/// draws it may fetch, and nothing else.
nonisolated public func htmlLoadedHosts(_ nodes: [HTMLNode]) -> [String] {
  var hosts: [String] = []
  func add(_ url: String) {
    if let host = hostOf(url), !hosts.contains(host) {
      hosts.append(host)
    }
  }
  func cssURLs(_ css: String) {
    var rest = css
    while let at = rest.firstIndex(of: "url(\"") {
      let inner = String(rest.dropFirst(at + 5))
      guard let close = inner.firstIndex(of: "\"") else {
        return
      }
      add(String(inner.prefix(close)))
      rest = String(inner.dropFirst(close + 1))
    }
  }
  func visit(_ list: [HTMLNode]) {
    for node in list {
      guard case .element(let e) = node else {
        continue
      }
      for attribute in e.attributes {
        if attribute.name == "src" || attribute.name == "background" {
          add(attribute.value)
        }
        if attribute.name == "srcset" {
          for candidate in attribute.value.components(separatedBy: ", ") {
            add(candidate.components(separatedBy: " ").first ?? "")
          }
        }
        if attribute.name == "style" {
          cssURLs(attribute.value)
        }
      }
      if e.name == "style" {
        cssURLs(e.children.map { c in htmlText(c) }.joined(separator: ""))
      } else {
        visit(e.children)
      }
    }
  }
  visit(nodes)
  return hosts
}

