import Foundation
@_spi(StdoutRenderer) @_spi(ForOpenSwiftUIOnly) import OpenSwiftUICore

final class SettingsActions {
    private(set) var draft: Binding<Profile>?
    func connect(_ binding: Binding<Profile>?) { draft = binding }
}

private struct SettingsSnapshot: Encodable {
    let draft: Profile
    let preview: String
    let nameLength: Int
    let cityLength: Int
    let valid: Bool
    let dirty: Bool
}

@MainActor
private final class SettingsHost {
    private let actions = SettingsActions()
    private let host: StdoutRendererHost<SettingsPage>
    private var saved = Profile()
    private var preview = ""

    init() {
        host = StdoutRendererHost(rootView: SettingsPage(actions: actions), environment: .init(), options: .init())
        host.onFrame = { [weak self] fills, _ in
            self?.preview = fills.first?.control?.title ?? ""
        }
        host.renderOnce()
    }

    func update(_ command: String, value: String) -> Data? {
        guard let binding = actions.draft else { return nil }
        var next = binding.wrappedValue
        switch command {
        case "begin", "cancel": next = saved
        case "name": next.name = value
        case "city": next.city = value
        case "largeText": next.largeText = value == "1"
        case "save": if next.valid { saved = next }
        default: return nil
        }
        if next != binding.wrappedValue {
            binding.wrappedValue = next
            host.viewGraph.flushTransactions()
            host.renderOnce()
        }
        let draft = binding.wrappedValue
        let result = SettingsSnapshot(draft: draft, preview: preview, nameLength: draft.nameLength,
            cityLength: draft.city.count, valid: draft.valid, dirty: draft != saved)
        return try? JSONEncoder().encode(result)
    }

    func close() {
        host.onFrame = nil
        actions.connect(nil)
        host.invalidate()
    }
}

@MainActor @_cdecl("oh_settings_create")
public func createSettings() -> UnsafeMutableRawPointer {
    Update.dispatchImmediately(reason: nil) { Unmanaged.passRetained(SettingsHost()).toOpaque() }
}

@MainActor @_cdecl("oh_settings_update")
public func updateSettings(_ handle: UnsafeMutableRawPointer, _ command: UnsafePointer<CChar>,
                           _ bytes: UnsafePointer<UInt8>, _ count: Int, _ context: UnsafeMutableRawPointer,
                           _ emit: @convention(c) (UnsafeMutableRawPointer, UnsafePointer<CChar>) -> Void) {
    let host = Unmanaged<SettingsHost>.fromOpaque(handle).takeUnretainedValue()
    let value = String(decoding: UnsafeBufferPointer(start: bytes, count: count), as: UTF8.self)
    let result = Update.dispatchImmediately(reason: nil) { host.update(String(cString: command), value: value) }
    if let result { String(decoding: result, as: UTF8.self).withCString { emit(context, $0) } }
}

@MainActor @_cdecl("oh_settings_destroy")
public func destroySettings(_ handle: UnsafeMutableRawPointer) {
    Update.dispatchImmediately(reason: nil) { Unmanaged<SettingsHost>.fromOpaque(handle).takeRetainedValue().close() }
}
