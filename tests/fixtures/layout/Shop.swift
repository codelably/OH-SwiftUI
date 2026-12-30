import OpenSwiftUICore

struct ProductCard: View {
    let title: String
    let photo: String
    @State private var count = 0

    var body: some View {
        VStack(spacing: 8) {
            Image(photo).resizable().scaledToFill()
                .frame(width: 200, height: 80)
                .clipShape(RoundedRectangle(cornerRadius: 12))
            HStack(spacing: 8) {
                Text(title).font(.system(size: 20, weight: .bold))
                    .foregroundStyle(Color.red)
                Image(systemName: "star.fill").font(.system(size: 22))
                    .foregroundStyle(Color.blue)
            }
            Text("清香花茶 Jasmine Tea 🍃 每袋独立包装，适合冷泡或热饮，开封后请尽快饮用。")
                .lineLimit(2).font(.system(size: 14))
                .frame(width: 200, height: 42)
            Divider()
            HStack(spacing: 8) {
                Text("新品").frame(width: 60, height: 24).background(Color.red).padding(8)
                Text("包邮").frame(width: 60, height: 24).padding(8).background(Color.blue)
            }
            Button("加入购物车 \(count)") { count += 1 }
                .frame(width: 160, height: 40)
        }.frame(width: 240)
    }
}

struct Shop: View {
    var body: some View {
        ProductCard(title: "茉莉茶 Tea", photo: "tea")
    }
}
