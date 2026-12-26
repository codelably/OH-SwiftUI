import OpenSwiftUICore

struct CountView: View {
    @State private var count = 0

    var body: some View {
        Button("Count: \(count)") { count += 1 }
            .frame(width: 200, height: 48)
    }
}
