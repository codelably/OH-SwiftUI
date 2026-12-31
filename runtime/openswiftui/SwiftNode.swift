import Foundation
import OpenSwiftUICore

enum SwiftNodeValue: Codable, Equatable, Sendable {
    case string(String), number(Double), bool(Bool), null

    init(from decoder: Decoder) throws {
        let value = try decoder.singleValueContainer()
        if value.decodeNil() { self = .null }
        else if let flag = try? value.decode(Bool.self) { self = .bool(flag) }
        else if let n = try? value.decode(Double.self), n.isFinite { self = .number(n) }
        else { self = .string(try value.decode(String.self)) }
    }

    func encode(to encoder: Encoder) throws {
        var value = encoder.singleValueContainer()
        switch self {
        case .string(let s): try value.encode(s)
        case .number(let n): try value.encode(n)
        case .bool(let b): try value.encode(b)
        case .null: try value.encodeNil()
        }
    }
}

typealias SwiftNodeData = [String: SwiftNodeValue]

@MainActor
final class SwiftNodeChannel {
    var deliver: ((String) -> Void)?
}

struct SwiftNodeContext: Sendable {
    let instanceId: String
    let input: SwiftNodeData
    fileprivate let channel: SwiftNodeChannel?

    init(instanceId: String, input: SwiftNodeData, channel: SwiftNodeChannel?) {
        self.instanceId = instanceId
        self.input = input
        self.channel = channel
    }

    private struct Message: Encodable {
        let instanceId: String
        let name: String
        let data: SwiftNodeData
        let path: String
        let message: String
    }

    @MainActor func send(_ name: String, _ data: SwiftNodeData = [:]) {
        guard !name.isEmpty else { return reportError("event.name", "Expected a non-empty event name") }
        for (key, value) in data {
            if case .number(let n) = value, !n.isFinite {
                return reportError("event.data.\(key)", "Expected a finite number")
            }
        }
        publish(name, data, "", "")
    }

    @MainActor func reportError(_ path: String, _ message: String) {
        publish("", [:], path, message)
    }

    @MainActor private func publish(_ name: String, _ data: SwiftNodeData, _ path: String, _ message: String) {
        guard let deliver = channel?.deliver else { return }
        let event = Message(instanceId: instanceId, name: name, data: data, path: path, message: message)
        guard let bytes = try? JSONEncoder().encode(event) else { return }
        deliver(String(decoding: bytes, as: UTF8.self))
    }
}

private struct SwiftNodeKey: EnvironmentKey {
    static let defaultValue = SwiftNodeContext(instanceId: "", input: [:], channel: nil)
}

extension EnvironmentValues {
    var swiftNode: SwiftNodeContext {
        get { self[SwiftNodeKey.self] }
        set { self[SwiftNodeKey.self] = newValue }
    }
}
