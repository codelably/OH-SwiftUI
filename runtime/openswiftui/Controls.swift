import OpenSwiftUICore

// OHOS controls backed by Native Drawing paragraphs.
struct Text: View {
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

    // Share this label with the ArkUI counter outside the drawing surface.
    func nativeTitle() -> Self {
        var copy = self
        copy.mirrorsTitle = true
        return copy
    }

    var body: some View {
        OHControl(title, background: tap == nil ? 0xFFE8F5F2 : 0,
                  mirrorsTitle: mirrorsTitle, lineLimit: lines, action: tap)
    }
}

struct Button: View {
    private let title: String
    private let action: () -> Void

    init(_ title: String, action: @escaping () -> Void) {
        self.title = title
        self.action = action
    }

    var body: some View {
        OHControl(title, background: 0xFF146352, action: action)
    }
}
