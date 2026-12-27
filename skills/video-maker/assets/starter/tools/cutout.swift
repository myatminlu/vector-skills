// Cuts the subject out of a photo with the Vision framework of macOS.
//   cutout <photo> <out.png> [instance numbers, like 1,2]
// Without numbers every subject is kept. The picture keeps the size of the photo. Prints how many subjects there are.
import AppKit
import CoreImage
import Vision

let args = CommandLine.arguments
guard args.count >= 3 else { print("cutout <photo> <out.png> [1,2]"); exit(2) }
guard let image = CIImage(contentsOf: URL(fileURLWithPath: args[1]), options: [.applyOrientationProperty: true]) else {
    print("cannot read \(args[1])"); exit(1)
}
let request = VNGenerateForegroundInstanceMaskRequest()
let handler = VNImageRequestHandler(ciImage: image, options: [:])
do {
    try handler.perform([request])
    guard let result = request.results?.first else { print("no subject"); exit(3) }
    var chosen = result.allInstances
    if args.count > 3 { chosen = IndexSet(args[3].split(separator: ",").compactMap { Int($0) }) }
    let buffer = try result.generateMaskedImage(ofInstances: chosen, from: handler, croppedToInstancesExtent: false)
    let cut = CIImage(cvPixelBuffer: buffer)
    let context = CIContext()
    try context.writePNGRepresentation(of: cut, to: URL(fileURLWithPath: args[2]), format: .RGBA8,
                                       colorSpace: CGColorSpace(name: CGColorSpace.sRGB)!)
    print("subjects \(result.allInstances.count) kept \(chosen.map(String.init).joined(separator: ",")) size \(Int(cut.extent.width))x\(Int(cut.extent.height))")
} catch { print("failed: \(error)"); exit(4) }
