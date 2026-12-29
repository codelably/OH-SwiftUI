import Dispatch
import OpenSwiftUICore

struct LayoutLab: View {
    @State private var count = 0

    var body: some View {
        VStack(spacing: 12) {
            HStack(spacing: 0) {
                Text("Count \(count)").frame(width: 116, height: 48)
                Spacer(minLength: 8)
                ZStack {
                    Button("Under") { count = -1 }.frame(width: 88, height: 48)
                    Button("Add") { count += 1 }.frame(width: 64, height: 40)
                }
            }
            Button("Async") {
                DispatchQueue.main.async {
                    count += 1
                    count += 1
                }
            }.frame(width: 120, height: 44)
            Text("Long title with spaces for wrapping on a small screen")
                .lineLimit(2).frame(height: 56)
        }.padding(12)
    }
}
