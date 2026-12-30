import Foundation
import Dispatch
@_spi(StdoutRenderer) @_spi(ForOpenSwiftUIOnly) import OpenSwiftUICore

public typealias WakePage = @convention(c) (UnsafeMutableRawPointer) -> Void

@MainActor
private final class Page {
    private static var lastID: UInt64 = 0
    static var live = 0
    let id: UInt64
    private(set) var fills: [OHFill] = []
    private(set) var version: Int64 = 0
    private(set) var layoutNS: UInt64 = 0
    private(set) var pressed: Int?
    let metrics = OHMetrics()
    private let host: StdoutRendererHost<AnyView>
    private var dirty = false
    private var rendering = false
    var wake: (() -> Void)?

    init(root: AnyView) {
        Page.lastID &+= 1
        id = Page.lastID
        Page.live += 1
        var environment = EnvironmentValues()
        environment.ohMetrics = metrics
        host = StdoutRendererHost(rootView: root, environment: environment, options: .init())
        host.onInvalidate = { [weak self] in self?.invalidate() }
        host.onFrame = { [weak self] fills, _ in
            self?.pressed = nil
            self?.fills = fills
            self?.version &+= 1
        }
    }

    // beginTransaction runs before the mutation is enqueued. Wake the UI loop,
    // but never enter the renderer from that callback.
    private func invalidate() {
        guard !rendering, !dirty else { return }
        dirty = true
        wake?()
    }

    func flush(size: CGSize? = nil) {
        guard !rendering, dirty || size != nil else { return }
        let start = DispatchTime.now().uptimeNanoseconds
        rendering = true
        dirty = false
        Update.dispatchImmediately(reason: nil) {
            if let size {
                host.options.surface = size
                host.updateSize()
                host.updateContainerSize()
            }
            host.renderOnce()
        }
        rendering = false
        layoutNS = DispatchTime.now().uptimeNanoseconds - start
    }

    func resize(_ width: Float, _ height: Float) {
        guard width.isFinite, height.isFinite, width > 0, height > 0 else { return }
        pressed = nil
        flush(size: CGSize(width: CGFloat(width), height: CGFloat(height)))
    }

    // The companion ArkUI button invokes the first action on the embedded page.
    func click(_ index: Int? = nil) {
        guard let target = index ?? fills.firstIndex(where: { $0.control?.action != nil }),
              fills.indices.contains(target), let action = fills[target].control?.action else { return }
        pressed = nil
        Update.dispatchImmediately(reason: nil) { action() }
        // Legacy synchronous hosts don't install a frame scheduler.
        if wake == nil { flush() }
    }

    func touch(_ action: Int32, _ x: Float, _ y: Float) {
        let surface = host.options.surface
        let point = CGPoint(x: CGFloat(x) * surface.width, y: CGFloat(y) * surface.height)
        let hit = fills.indices.last { fills[$0].control?.action != nil && fills[$0].frame.contains(point) &&
            fills[$0].clips.allSatisfy { $0.contains(point) } }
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
        host.onInvalidate = nil
        wake = nil
        metrics.measure = nil
        dirty = false
        Page.live -= 1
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
@_cdecl("oh_page_abi")
public func pageABI() -> UInt32 { 3 }

public typealias Measure = @convention(c) (UnsafeMutableRawPointer, UnsafePointer<CChar>, Int32,
    Float, Int32, Int32, Float, UnsafeMutablePointer<Float>, UnsafeMutablePointer<Float>) -> Void

@MainActor @_cdecl("oh_page_observe")
public func observe(_ handle: UnsafeMutableRawPointer, _ context: UnsafeMutableRawPointer,
                    _ callback: @escaping WakePage, _ cache: UnsafeMutableRawPointer,
                    _ measure: @escaping Measure) -> UInt64 {
    let current = page(handle)
    current.wake = { callback(context) }
    current.metrics.measure = { control, width in
        var w: Float = 0, h: Float = 0
        control.title.withCString {
            measure(cache, $0, control.kind, control.fontSize, control.bold ? 1 : 0,
                    control.lineLimit, Float(width ?? 0), &w, &h)
        }
        return CGSize(width: CGFloat(w), height: CGFloat(h))
    }
    return current.id
}

@MainActor @_cdecl("oh_page_flush")
public func flushPage(_ handle: UnsafeMutableRawPointer) {
    page(handle).flush()
}

public typealias Paint = @convention(c) (UnsafeMutableRawPointer, UInt32, Int32, Int32,
    Float, Float, Float, Float, UInt32, UnsafePointer<CChar>, Int32,
    Int32, UInt32, Float, Int32, Float, Int32, UnsafePointer<Float>?) -> Void

// The sequence belongs to this mount, including frames with zero commands.
@MainActor @_cdecl("oh_page_read")
public func readPage(_ handle: UnsafeMutableRawPointer, _ context: UnsafeMutableRawPointer,
                     _ emit: Paint, _ layoutNS: UnsafeMutablePointer<UInt64>,
                     _ live: UnsafeMutablePointer<Int32>) -> Int64 {
    let current = page(handle)
    layoutNS.pointee = current.layoutNS
    live.pointee = Int32(Page.live)
    for (index, fill) in current.fills.enumerated() {
        let r = fill.frame
        let control = fill.control
        let masks = fill.clips.flatMap { clip in
            [Float(clip.rect.minX), Float(clip.rect.minY), Float(clip.rect.width),
             Float(clip.rect.height), Float(clip.radius)]
        }
        masks.withUnsafeBufferPointer { clips in
            (control?.title ?? "").withCString { title in
                emit(context, fill.identity, control?.action == nil ? 0 : 2,
                     current.pressed == index ? 1 : 0, Float(r.minX), Float(r.minY),
                     Float(r.width), Float(r.height), fill.argb, title, control?.lineLimit ?? 1,
                     control?.kind ?? 0, control?.ink ?? 0, control?.fontSize ?? 17,
                     control?.bold == true ? 1 : 0, fill.opacity, Int32(fill.clips.count), clips.baseAddress)
            }
        }
    }
    return current.version
}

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
