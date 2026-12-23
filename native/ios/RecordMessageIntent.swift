import AppIntents
import Foundation

/// The "Record message" action in the Shortcuts app. A Message automation runs it for each payment SMS, without
/// opening KunguBook. It only stores the text in the app's private folder; the app reads and records it when
/// it's next unlocked (src/features/capture/inbox.ts).
struct RecordMessageIntent: AppIntent {
  static let title: LocalizedStringResource = "Record message"
  static let description = IntentDescription(
    "Records a payment message from mobile money or your bank. The message stays on this phone.")
  static let openAppWhenRun = false
  static let authenticationPolicy: IntentAuthenticationPolicy = .alwaysAllowed

  @Parameter(title: "Message")
  var message: String

  static var parameterSummary: some ParameterSummary {
    Summary("Record \(\.$message)")
  }

  func perform() async throws -> some IntentResult {
    let text = String(message.trimmingCharacters(in: .whitespacesAndNewlines).prefix(2000))
    // Anything without an amount isn't a payment, so it's never stored.
    guard text.range(of: "(RWF|FRW|USD|EUR)", options: [.regularExpression, .caseInsensitive]) != nil,
      text.rangeOfCharacter(from: .decimalDigits) != nil
    else { return .result() }

    var folder = try FileManager.default
      .url(for: .documentDirectory, in: .userDomainMask, appropriateFor: nil, create: true)
      .appendingPathComponent("message-inbox", isDirectory: true)
    try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
    var values = URLResourceValues()
    values.isExcludedFromBackup = true
    try folder.setResourceValues(values)

    let body = try JSONEncoder().encode([
      "text": text,
      "received_at": ISO8601DateFormatter().string(from: Date()),
    ])
    // Readable after the first unlock, so it also works while the phone is locked.
    try body.write(
      to: folder.appendingPathComponent("\(UUID().uuidString).json"),
      options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
    return .result()
  }
}
