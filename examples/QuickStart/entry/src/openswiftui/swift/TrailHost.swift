import Foundation
@_spi(StdoutRenderer) @_spi(ForOpenSwiftUIOnly) import OpenSwiftUICore

// Only the mounted graph owns the state. The native list receives immutable snapshots.
final class TrailActions {
    private(set) var state: Binding<TrailState>?
    func connect(_ binding: Binding<TrailState>?) { state = binding }
}

private struct TrailSnapshot: Encodable {
    let rows: [Trail]
    let detail: Trail?
    let savedOnly: Bool
    let dark: Bool
    let rowHeight: Int
}

@MainActor
private final class TrailHost {
    let actions = TrailActions()
    let host: StdoutRendererHost<TrailList>
    private var frames: [OHFill] = []
    private var active: [Int: OHFill] = [:]

    init() {
        host = StdoutRendererHost(rootView: TrailList(actions: actions), environment: .init(), options: .init())
        host.onFrame = { [weak self] fills, _ in self?.frames = fills }
        host.renderOnce()
    }

    func update(_ command: String, id: Int) -> String? {
        guard let binding = actions.state else { return nil }
        var state = binding.wrappedValue
        switch command {
        case "read": break
        case "open":
            // A late tap on a recycled cell cannot open a filtered or deleted row.
            active[id]?.control?.action?()
        case "back": state.selectedID = nil
        case "save": state.toggleSaved(id)
        case "add": state.add()
        case "delete": state.removeSelected()
        case "filter": state.savedOnly.toggle()
        case "theme": state.dark.toggle()
        default: return nil
        }
        if command != "open" && command != "read" { binding.wrappedValue = state }
        host.viewGraph.flushTransactions()
        host.renderOnce()

        let current = binding.wrappedValue
        // A removal transition can leave outgoing leaves in the display list.
        // Only live IDs are selectable. The last leaf for an ID is the frontmost one.
        let visible = current.visible
        let ids = Set(visible.map(\.id))
        active.removeAll(keepingCapacity: true)
        for frame in frames {
            if let key = frame.control?.rowID, ids.contains(key) { active[key] = frame }
        }
        guard visible.allSatisfy({ active[$0.id]?.control?.title == $0.name }) else { return nil }
        let snapshot = TrailSnapshot(rows: visible, detail: current.trails.first { $0.id == current.selectedID },
            savedOnly: current.savedOnly, dark: current.dark, rowHeight: Int(active.values.first?.frame.height ?? 0))
        guard let bytes = try? JSONEncoder().encode(snapshot) else { return nil }
        return String(decoding: bytes, as: UTF8.self)
    }

    func close() {
        host.onFrame = nil
        active.removeAll()
        frames.removeAll()
        actions.connect(nil)
        host.invalidate()
    }
}

@MainActor @_cdecl("oh_trails_create")
public func createTrails() -> UnsafeMutableRawPointer {
    Update.dispatchImmediately(reason: nil) { Unmanaged.passRetained(TrailHost()).toOpaque() }
}

@MainActor @_cdecl("oh_trails_update")
public func updateTrails(_ handle: UnsafeMutableRawPointer, _ command: UnsafePointer<CChar>, _ id: Int32,
                         _ context: UnsafeMutableRawPointer,
                         _ emit: @convention(c) (UnsafeMutableRawPointer, UnsafePointer<CChar>) -> Void) {
    let host = Unmanaged<TrailHost>.fromOpaque(handle).takeUnretainedValue()
    let result = Update.dispatchImmediately(reason: nil) { host.update(String(cString: command), id: Int(id)) }
    result?.withCString { emit(context, $0) }
}

@MainActor @_cdecl("oh_trails_destroy")
public func destroyTrails(_ handle: UnsafeMutableRawPointer) {
    Update.dispatchImmediately(reason: nil) { Unmanaged<TrailHost>.fromOpaque(handle).takeRetainedValue().close() }
}
