import OpenCoreGraphicsShims
import OpenQuartzCoreShims

@main
struct GeometryProbe {
    static func main() {
        for y in [245, 250] {
            let origin = CGPoint(x: 12, y: 0)
            let offset = CGAffineTransform(translationX: 0, y: CGFloat(y))
            let translated = origin.applying(offset)
            precondition(translated.x == 12 && translated.y == CGFloat(y))
            precondition(translated.applying(offset.inverted()) == origin)
            let transform = CATransform3DMakeAffineTransform(offset)
            precondition(transform == CATransform3DMakeTranslation(0, CGFloat(y), 0))
        }
        print("PASS OpenCoreGraphics OpenQuartzCore affine round trip")
    }
}
