import Foundation
@_spi(StdoutRenderer) @_spi(ForOpenSwiftUIOnly) import OpenSwiftUICore

@MainActor
private final class Page {
    private(set) var fills: [OHFill] = []
    private(set) var version: Int64 = 0
    private(set) var pressed: Int?
    private let host: StdoutRendererHost<AnyView>

    init(root: AnyView) {
        host = StdoutRendererHost(rootView: root, environment: EnvironmentValues(), options: .init())
        host.onFrame = { [weak self] fills, version in
            self?.pressed = nil
            self?.fills = fills
            self?.version = version
        }
    }

    func resize(_ width: Float, _ height: Float) {
        guard width.isFinite, height.isFinite, width > 0, height > 0 else { return }
        pressed = nil
        let size = CGSize(width: CGFloat(width), height: CGFloat(height))
        Update.dispatchImmediately(reason: nil) {
            host.options.surface = size
            host.updateSize()
            host.updateContainerSize()
            host.renderOnce()
        }
    }

    // The companion ArkUI button invokes the first action on the embedded page.
    func click(_ index: Int? = nil) {
        guard let target = index ?? fills.firstIndex(where: { $0.control?.action != nil }),
              fills.indices.contains(target), let action = fills[target].control?.action else { return }
        pressed = nil
        Update.dispatchImmediately(reason: nil) {
            action()
            host.viewGraph.flushTransactions()
            host.renderOnce()
        }
    }

    func touch(_ action: Int32, _ x: Float, _ y: Float) {
        let surface = host.options.surface
        let point = CGPoint(x: CGFloat(x) * surface.width, y: CGFloat(y) * surface.height)
        let hit = fills.indices.last { fills[$0].control?.action != nil && fills[$0].frame.contains(point) }
        switch action {
        case 1: pressed = hit
        case 2: if pressed != hit { pressed = nil }
        case 3:
            let start = pressed
            pressed = nil
            if let start, start == hit { click(start) }
        default: pressed = nil
        }
    }

    func close() {
        fills.removeAll()
        host.onFrame = nil
        host.invalidate()
    }
}

@MainActor
private func page(_ handle: UnsafeMutableRawPointer) -> Page {
    Unmanaged<Page>.fromOpaque(handle).takeUnretainedValue()
}

// ArkUI owns this handle on its UI thread.
#if OH_SWIFT_PAGE
@MainActor @_cdecl("oh_swift_node_create")
public func createNode(_ name: UnsafePointer<CChar>) -> UnsafeMutableRawPointer? {
    Update.dispatchImmediately(reason: nil) {
        guard let root = SwiftNodeRegistry.make(String(cString: name)) else { return nil }
        return Unmanaged.passRetained(Page(root: root)).toOpaque()
    }
}
#endif

@MainActor @_cdecl("oh_counter_create")
public func createCounter(_ reference: Int32) -> UnsafeMutableRawPointer {
    Update.dispatchImmediately(reason: nil) {
#if OH_SWIFT_PAGE
        let root = AnyView(Index())
#else
        let root = nativeHostRoot(reference)
#endif
        return Unmanaged.passRetained(Page(root: root)).toOpaque()
    }
}

@MainActor @_cdecl("oh_counter_resize")
public func resizeCounter(_ handle: UnsafeMutableRawPointer, _ width: Float, _ height: Float) {
    page(handle).resize(width, height)
}

@MainActor @_cdecl("oh_counter_destroy")
public func destroyCounter(_ handle: UnsafeMutableRawPointer) {
    Update.dispatchImmediately(reason: nil) {
        Unmanaged<Page>.fromOpaque(handle).takeRetainedValue().close()
    }
}

@MainActor @_cdecl("oh_counter_click")
public func clickCounter(_ handle: UnsafeMutableRawPointer) { page(handle).click() }

@MainActor @_cdecl("oh_counter_touch")
public func touchCounter(_ handle: UnsafeMutableRawPointer, _ action: Int32, _ x: Float, _ y: Float) {
    page(handle).touch(action, x, y)
}

public typealias Frame = @convention(c) (UnsafeMutableRawPointer, Int64, Int32, Int32, Int32,
    Float, Float, Float, Float, UInt32, UnsafePointer<CChar>, Int32) -> Void

@MainActor @_cdecl("oh_counter_frame")
public func readFrame(_ handle: UnsafeMutableRawPointer, _ context: UnsafeMutableRawPointer, _ emit: Frame) {
    let current = page(handle)
    for (index, fill) in current.fills.enumerated() {
        let r = fill.frame
        let role: Int32 = fill.control?.action != nil ? 2 : (fill.control?.mirrorsTitle == true ? 1 : 0)
        (fill.control?.title ?? "").withCString { title in
            emit(context, current.version, role, current.pressed == index ? 1 : 0, Int32(index),
                 Float(r.minX), Float(r.minY), Float(r.width), Float(r.height), fill.argb, title,
                 fill.control?.lineLimit ?? 1)
        }
    }
}
