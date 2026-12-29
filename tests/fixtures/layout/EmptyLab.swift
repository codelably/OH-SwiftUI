import OpenSwiftUICore

struct EmptyLab: View {
    @State private var visible = true
    var body: some View {
        if visible {
            Button("Clear") { visible = false }.frame(width: 80, height: 40)
        }
    }
}
