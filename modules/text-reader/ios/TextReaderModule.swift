import ExpoModulesCore
import PDFKit
import Vision

/// Reads text and where it sits, for payment screenshots and PDF statements. Everything happens on the phone.
/// Positions are fractions of the page, from its top-left corner.
public class TextReaderModule: Module {
  public func definition() -> ModuleDefinition {
    Name("TextReader")

    /// The lines of text in an image.
    AsyncFunction("readImage") { (url: URL) -> [[String: Any]] in
      let request = VNRecognizeTextRequest()
      request.recognitionLevel = .accurate
      request.recognitionLanguages = ["en-US", "fr-FR"]
      // Correction turns references and names into dictionary words.
      request.usesLanguageCorrection = false
      try VNImageRequestHandler(url: url).perform([request])
      return (request.results ?? []).compactMap { line in
        guard let text = line.topCandidates(1).first?.string else { return nil }
        let box = line.boundingBox
        return word(text, x: box.minX, y: 1 - box.maxY, w: box.width, h: box.height, page: 0)
      }
    }

    /// The words of a PDF. `locked` when it needs a password, or a different one.
    AsyncFunction("readPdf") { (url: URL, password: String?) -> [String: Any] in
      guard let document = PDFDocument(url: url) else { throw UnreadableFileException() }
      if document.isLocked, !document.unlock(withPassword: password ?? "") {
        return ["locked": true, "words": []]
      }
      var words: [[String: Any]] = []
      for index in 0..<document.pageCount {
        guard let page = document.page(at: index), let text = page.string else { continue }
        let area = page.bounds(for: .cropBox)
        guard area.width > 0, area.height > 0 else { continue }
        let string = text as NSString
        let pattern = try NSRegularExpression(pattern: "\\S+")
        var breaks = 0
        var counted = 0
        for match in pattern.matches(in: text, range: NSRange(location: 0, length: string.length)) {
          while counted < match.range.location {
            if string.character(at: counted) == 10 { breaks += 1 }
            counted += 1
          }
          guard let coarse = page.selection(for: match.range)?.bounds(for: page) else { continue }
          let box = letters(page, match.range, coarse: coarse, breaks: breaks) ?? coarse
          words.append(
            word(
              string.substring(with: match.range),
              x: (box.minX - area.minX) / area.width, y: (area.maxY - box.maxY) / area.height,
              w: box.width / area.width, h: box.height / area.height, page: index))
        }
      }
      return ["locked": false, "words": words]
    }
  }
}

/// The exact box around a word. A selection's own box can cover the lines above and below. `characterBounds` doesn't
/// count the line breaks PDFKit adds to the text, so they are taken off; nil when that lands on another word.
private func letters(_ page: PDFPage, _ range: NSRange, coarse: CGRect, breaks: Int) -> CGRect? {
  let box = (range.location..<NSMaxRange(range)).reduce(CGRect.null) { $0.union(page.characterBounds(at: $1 - breaks)) }
  let around = coarse.insetBy(dx: -4, dy: -4)
  return !box.isNull && !box.isEmpty && around.contains(box) ? box : nil
}

private func word(_ text: String, x: CGFloat, y: CGFloat, w: CGFloat, h: CGFloat, page: Int) -> [String: Any] {
  ["text": text, "x": Double(x), "y": Double(y), "w": Double(w), "h": Double(h), "page": page]
}

private final class UnreadableFileException: Exception, @unchecked Sendable {
  override var reason: String { "The file isn't a PDF this phone can read" }
}
