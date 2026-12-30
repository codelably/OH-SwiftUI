import Foundation
import OpenSwiftUICore

// OHOS controls backed by Native Drawing paragraphs.
struct Text: View {
    @Environment(\.self) private var environment
    private var fixedWidth = false
    private var fixedHeight = false
    private let title: String
    private var mirrorsTitle = false
    private var lines: Int32 = 1
    private var tap: (() -> Void)?

    init(_ title: String) { self.title = title }

    func onTapGesture(perform action: @escaping () -> Void) -> Self {
        var copy = self
        copy.tap = action
        return copy
    }

    func lineLimit(_ limit: Int) -> Self {
        var copy = self
        copy.lines = Int32(clamping: max(1, limit))
        return copy
    }

    // Keep the explicit label box, including the hit area of tappable text.
    func frame(width: CGFloat? = nil, height: CGFloat? = nil, alignment: Alignment = .center) -> some View {
        var copy = self
        copy.fixedWidth = width != nil
        copy.fixedHeight = height != nil
        return Group { copy }.frame(width: width, height: height, alignment: alignment)
    }

    // Share this label with the ArkUI counter outside the drawing surface.
    func nativeTitle() -> Self {
        var copy = self
        copy.mirrorsTitle = true
        return copy
    }

    var body: some View {
        OHControl(title, background: 0,
                  mirrorsTitle: mirrorsTitle, lineLimit: lines, environment: environment,
                  fixedWidth: fixedWidth, fixedHeight: fixedHeight, action: tap)
    }
}

struct Button: View {
    @Environment(\.self) private var environment
    private let title: String
    private let action: () -> Void

    init(_ title: String, action: @escaping () -> Void) {
        self.title = title
        self.action = action
    }

    var body: some View {
        OHControl(title, background: 0xFF146352, kind: 6,
                  environment: environment, fixedWidth: true, fixedHeight: true, action: action)
    }
}

struct Divider: View {
    @Environment(\.self) private var environment
    var body: some View {
        OHControl("", background: environment.foregroundColor?.resolve(in: environment).ohARGB ?? 0xFFD1D5DB,
                  kind: 5, environment: environment)
    }
}

struct Image: View {
    @Environment(\.self) private var environment
    private let name: String
    private let symbol: Bool
    private var mode: Int32 = 1

    init(_ name: String) { self.name = name; symbol = false }
    init(systemName: String) { name = systemName; symbol = true }

    func resizable() -> Self {
        var copy = self
        copy.mode = 2
        return copy
    }
    func scaledToFit() -> Self {
        var copy = self
        copy.mode = 3
        return copy
    }
    func scaledToFill() -> Self {
        var copy = self
        copy.mode = 4
        return copy
    }

    var body: some View {
        OHControl(name, background: 0, kind: symbol ? 7 : mode, environment: environment)
    }
}
