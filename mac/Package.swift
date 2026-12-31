// swift-tools-version:5.9
import PackageDescription

let package = Package(
    name: "EpicPDF",
    platforms: [.macOS(.v13)],
    targets: [
        .executableTarget(name: "EpicPDF", path: "Sources/EpicPDF"),
    ]
)
