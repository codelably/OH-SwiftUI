import OpenSwiftUICore

struct PictureLab: View {
    var body: some View {
        VStack(spacing: 0) {
            HStack(spacing: 0) {
                Image("tea").resizable().scaledToFit().frame(width: 80, height: 80)
                Image("tea").resizable().scaledToFill().frame(width: 80, height: 80)
                    .clipShape(Circle())
            }
            HStack(spacing: 0) {
                Image("portrait").resizable().scaledToFit().frame(width: 80, height: 80)
                Image("portrait").resizable().scaledToFill().frame(width: 80, height: 80)
                    .cornerRadius(12).overlay(Color.red.frame(width: 24, height: 24).opacity(0.5))
            }
            HStack(spacing: 0) {
                Image("missing").frame(width: 80, height: 40)
                Image(systemName: "unknown").frame(width: 80, height: 40)
            }
            Text("花 Tea 🍃").font(.system(size: 12))
            Text("花 Tea 🍃").font(.system(size: 24))
        }
    }
}
