
// Appended to DisplayListStdoutRenderer.swift so the OHOS adapter can read
// private paint values without parsing formatted console text.
// A platform leaf participates in the same layout and transform traversal as ColorView.
// OHOS draws into one XComponent, so no per-leaf native view is allocated.
package struct OHControl: RendererLeafView, PlatformViewFactory, LeafViewLayout {
    package let kind: Int32
    package let ink: UInt32
    package let fontSize: Float
    package let bold: Bool
    private let metrics: OHMetrics?
    private let fixedWidth: Bool
    private let fixedHeight: Bool
    package let title: String
    package let background: UInt32
    package let mirrorsTitle: Bool
    package let lineLimit: Int32
    package let rowID: Int?
    package let action: (() -> Void)?

    package init(_ title: String, background: UInt32, mirrorsTitle: Bool = false,
                 lineLimit: Int32 = 1, kind: Int32 = 0,
                 environment: EnvironmentValues? = nil, fixedWidth: Bool = false,
                 fixedHeight: Bool = false, rowID: Int? = nil, action: (() -> Void)? = nil) {
        self.kind = kind
        self.metrics = environment?.ohMetrics
        self.fixedWidth = fixedWidth
        self.fixedHeight = fixedHeight
        let font = environment.flatMap { $0.font?.resolveTraits(in: $0) }
        self.fontSize = Float(max(1, min(512, (font?.pointSize ?? (action != nil && background == 0 ? 30 : 17)) * (environment?.swiftNodeFontScale ?? 1))))
        self.bold = (font?.weight ?? 0) >= 0.23
        self.ink = environment.flatMap { e in e.foregroundColor?.resolve(in: e).ohARGB }
            ?? (background == 0xFF146352 || environment?.colorScheme == .dark ? 0xFFFFFFFF : 0xFF153A38)
        self.title = title
        self.background = background
        self.mirrorsTitle = mirrorsTitle
        self.lineLimit = lineLimit
        self.rowID = rowID
        self.action = environment?.isEnabled == false ? nil : action
    }

    nonisolated package static func _makeView(view: _GraphValue<Self>, inputs: _ViewInputs) -> _ViewOutputs {
        var outputs = makeLeafView(view: view, inputs: inputs)
        makeLeafLayout(&outputs, view: view, inputs: inputs)
        return outputs
    }

    package func sizeThatFits(in proposal: _ProposedSize) -> CGSize {
        let w = proposal.width.flatMap { $0.isFinite ? $0 : nil }
        let h = proposal.height.flatMap { $0.isFinite ? $0 : nil }
        if kind == 5 { return CGSize(width: w ?? 10, height: 1) }
        // A fully constrained box needs a paragraph or pixel map only at paint time.
        if let w, let h, (fixedWidth && fixedHeight) || (2...4).contains(kind) {
            return CGSize(width: w, height: h)
        }
        guard let measure = metrics?.measure else { return CGSize(width: w ?? 10, height: h ?? 10) }
        let ideal = measure(self, w)
        if kind >= 2 && kind <= 4 { return CGSize(width: w ?? ideal.width, height: h ?? ideal.height) }
        if kind == 1 { return ideal }
        let width = (fixedWidth || kind == 6) ? (w ?? ideal.width) : min(w ?? ideal.width, ideal.width)
        return CGSize(width: width, height: fixedHeight ? (h ?? ideal.height) : min(h ?? ideal.height, ideal.height))
    }

    package func makePlatformView() -> AnyObject? { nil }
    package func updatePlatformView(_ view: inout AnyObject) {}
}

// Owned by one SwiftNode. The callback is disconnected before the graph is destroyed.
package final class OHMetrics {
    package init() {}
    package var measure: ((OHControl, CGFloat?) -> CGSize)?
}
private struct OHFontScaleKey: EnvironmentKey {
    static let defaultValue: CGFloat = 1
}

extension EnvironmentValues {
    package var swiftNodeFontScale: CGFloat {
        get { self[OHFontScaleKey.self] }
        set { self[OHFontScaleKey.self] = newValue }
    }
}

private struct OHMetricsKey: EnvironmentKey {
    static let defaultValue: OHMetrics? = nil
}
extension EnvironmentValues {
    package var ohMetrics: OHMetrics? {
        get { self[OHMetricsKey.self] }
        set { self[OHMetricsKey.self] = newValue }
    }
}

extension Color.Resolved {
    package var ohARGB: UInt32 {
        func byte(_ x: Float) -> UInt32 { UInt32((min(1, max(0, x)) * 255).rounded()) }
        return byte(opacity) << 24 | byte(red) << 16 | byte(green) << 8 | byte(blue)
    }
}

package struct OHClip {
    package var rect: CGRect
    package var radius: CGFloat
    init(_ path: Path, _ transform: CGAffineTransform) {
        switch path.storage {
        case let .roundedRect(rr): rect = rr.rect; radius = rr.cornerSize.width
        case let .ellipse(r): rect = r; radius = min(r.width, r.height) / 2
        case let .rect(r): rect = r; radius = 0
        default: rect = path.boundingRect; radius = 0
        }
        rect = rect.applying(transform)
        radius = min(max(0, radius), min(rect.width, rect.height) / 2)
    }
    package func contains(_ p: CGPoint) -> Bool {
        guard rect.contains(p) else { return false }
        let dx = max(0, abs(p.x - rect.midX) - rect.width / 2 + radius)
        let dy = max(0, abs(p.y - rect.midY) - rect.height / 2 + radius)
        return dx * dx + dy * dy <= radius * radius
    }
}

package struct OHFill {
    package var frame: CGRect
    package var argb: UInt32
    package var control: OHControl?
    package var identity: UInt32
    package var opacity: Float
    package var clips: [OHClip]
}

extension DisplayList {
    package func ohFills() -> [OHFill] {
        var result: [OHFill] = []
        func visit(_ list: DisplayList, _ transform: CGAffineTransform, _ opacity: Float, _ clips: [OHClip]) {
            guard opacity > 0 else { return }
            for item in list.items {
                let frame = item.frame.applying(transform)
                let local = CGAffineTransform(translationX: item.frame.minX, y: item.frame.minY).concatenating(transform)
                switch item.value {
                case let .content(content):
                    var masks = clips
                    let argb: UInt32
                    var leaf: OHControl?
                    switch content.value {
                    case let .platformView(control as OHControl):
                        leaf = control
                        argb = control.background
                    case let .color(color): argb = color.ohARGB
                    case let .shape(path, paint, _):
                        guard let color = paint.stdoutResolvedColor else { continue }
                        argb = color.ohARGB
                        masks.append(OHClip(path, local))
                    case let .flattened(child, offset, _):
                        visit(child, CGAffineTransform(translationX: offset.x, y: offset.y).concatenating(local), opacity, clips)
                        continue
                    default: continue
                    }
                    result.append(OHFill(frame: frame, argb: argb, control: leaf,
                        identity: item.identity.value, opacity: opacity, clips: masks))
                case let .effect(effect, child):
                    switch effect {
                    case let .opacity(alpha): visit(child, local, opacity * alpha, clips)
                    case let .clip(path, _, _): visit(child, local, opacity, clips + [OHClip(path, local)])
                    case let .transform(.affine(t)): visit(child, t.concatenating(local), opacity, clips)
                    default: visit(child, local, opacity, clips)
                    }
                case let .states(states):
                    for (_, child) in states { visit(child, transform, opacity, clips) }
                case .empty: break
                }
            }
        }
        visit(self, .identity, 1, [])
        return result
    }
}
