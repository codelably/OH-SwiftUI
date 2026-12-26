import OpenSwiftUICore

struct Trail: Identifiable, Encodable {
    let id: Int
    let name: String
    let city: String
    let minutes: Int
    let note: String
    var saved: Bool

    init(id: Int, saved: Bool) {
        let cities = ["杭州", "苏州", "成都", "厦门", "南京", "广州"]
        let walks = [
            ("河岸晨光", "沿着水边慢慢走，在第一座石桥旁停一停，看看清晨的倒影。"),
            ("老街寻味", "从街角的早餐铺出发，穿过小巷，找一家喜欢的茶馆。"),
            ("树影小径", "沿林荫道走到公园深处，留意叶片在阳光下的不同颜色。"),
            ("书店漫游", "挑两家独立书店，给自己留一点随意翻阅的时间。"),
            ("市集一角", "穿过花市和菜场，带一束当季的花回家。"),
            ("灯火入夜", "在日落前出发，沿街寻找第一盏亮起的灯。")
        ]
        let walk = walks[(id - 1 + (id - 1) / cities.count) % walks.count]
        self.id = id
        self.city = cities[(id - 1) % cities.count]
        self.name = walk.0
        self.note = walk.1
        self.minutes = 25 + (id * 7 % 10) * 5
        self.saved = saved
    }
}

struct TrailState {
    var trails = (1...36).map { Trail(id: $0, saved: $0 % 4 == 1) }
    private var nextID = 37
    var savedOnly = false
    var selectedID: Int?
    var dark = false

    var visible: [Trail] { savedOnly ? trails.filter(\.saved) : trails }

    mutating func add() {
        trails.insert(Trail(id: nextID, saved: savedOnly), at: 0)
        nextID += 1
    }

    mutating func removeSelected() {
        guard let selectedID else { return }
        trails.removeAll { $0.id == selectedID }
        self.selectedID = nil
    }

    mutating func toggleSaved(_ id: Int) {
        guard let index = trails.firstIndex(where: { $0.id == id }) else { return }
        trails[index].saved.toggle()
    }
}

struct TrailList: View {
    @State private var state = TrailState()
    let actions: TrailActions

    var body: some View {
        let _ = actions.connect($state)
        VStack(spacing: 0) {
            ForEach(state.visible) { trail in
                TrailRow(trail: trail) { state.selectedID = trail.id }
                    .frame(height: 76)
            }
        }
    }
}

private struct TrailRow: View {
    let trail: Trail
    let select: () -> Void

    var body: some View {
        OHControl(trail.name, background: 0, rowID: trail.id, action: select)
    }
}
