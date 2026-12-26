import OpenSwiftUICore

struct Index: View {
    @State private var message = "Hello World"

    var body: some View {
        Text(message)
            .onTapGesture {
                message = "Welcome"
            }
            .frame(width: 220, height: 60)
    }
}
