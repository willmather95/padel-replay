// Run with Swift 5.9+ on macOS 13+. Only the JSON result goes to stdout.
import AVFoundation
import Foundation
import Vision

struct Failure: Error, CustomStringConvertible {
    let description: String
    init(_ message: String) { description = message }
}
struct Sample: Encodable {
    let t: Double
    let joints: [String: [Double]]
}
struct Track: Encodable {
    let version = 1
    let duration: Double
    let contact: Double
    let aspect: Double
    let box: [Double]
    let samples: [Sample]
}

let keys: [(String, VNHumanBodyPoseObservation.JointName)] = [
    ("nose", .nose), ("neck", .neck),
    ("rs", .rightShoulder), ("re", .rightElbow), ("rw", .rightWrist),
    ("ls", .leftShoulder), ("le", .leftElbow), ("lw", .leftWrist),
    ("rh", .rightHip), ("rk", .rightKnee), ("ra", .rightAnkle),
    ("lh", .leftHip), ("lk", .leftKnee), ("la", .leftAnkle)
]

func detect(_ image: CGImage, box b: [Double]) throws -> [String: [Double]] {
    let w = Double(image.width), h = Double(image.height)
    let area = CGRect(x: w*b[0], y: h*b[1], width: w*b[2], height: h*b[3])
        .integral.intersection(CGRect(x: 0, y: 0, width: w, height: h))
    guard let crop = image.cropping(to: area) else { throw Failure("Cannot crop the frame.") }
    let request = VNDetectHumanBodyPoseRequest()
    try VNImageRequestHandler(cgImage: crop).perform([request])
    // Never pick a player at random on doubles courts.
    guard let poses = request.results, poses.count == 1 else { return [:] }
    let points = try poses[0].recognizedPoints(.all)
    var output: [String: [Double]] = [:]
    for (key, name) in keys {
        guard let p = points[name], p.confidence > 0 else { continue }
        let x = (area.minX + p.location.x * area.width) / w
        let y = (area.minY + (1 - p.location.y) * area.height) / h
        if (0...1).contains(x), (0...1).contains(y) {
            output[key] = [x, y, Double(p.confidence)]
        }
    }
    return output
}

func analyze(_ args: [String]) async throws -> Track {
    guard (args.count == 3 || args.count == 4), let contact = Double(args[2]),
          contact.isFinite, contact >= 0 else {
        throw Failure("Usage: swift track.swift video.mp4 contact_seconds [x,y,width,height] > pose.json")
    }
    let parts = (args.count == 4 ? args[3] : "0,0,1,1").split(separator: ",", omittingEmptySubsequences: false)
    let b = parts.compactMap { Double($0) }
    guard parts.count == 4, b.count == 4, b.allSatisfy({ (0...1).contains($0) }),
          b[2] > 0, b[3] > 0, b[0]+b[2] <= 1.000001, b[1]+b[3] <= 1.000001 else {
        throw Failure("Use a box inside the frame in fractions from 0 to 1.")
    }
    let url = URL(fileURLWithPath: args[1])
    guard ["mov","mp4","m4v"].contains(url.pathExtension.lowercased()),
          FileManager.default.isReadableFile(atPath: url.path) else {
        throw Failure("Choose a readable local MOV, MP4 or M4V clip.")
    }
    let clip = AVURLAsset(url: url)
    let duration = try await clip.load(.duration).seconds
    guard duration.isFinite, contact < duration else { throw Failure("Contact is outside this clip.") }
    let generator = AVAssetImageGenerator(asset: clip)
    generator.appliesPreferredTrackTransform = true
    generator.requestedTimeToleranceBefore = .zero
    generator.requestedTimeToleranceAfter = .zero
    var samples: [Sample] = []
    var aspect = 0.0
    // Preserve presentation times. A 30 fps clip may return the same frame twice.
    for index in -36...36 {
        let t = contact + Double(index)/60
        guard t >= 0, t < duration else { continue }
        let (image, actual) = try await generator.image(at: CMTime(seconds: t, preferredTimescale: 60000))
        guard actual.seconds.isFinite, actual.seconds >= 0,
              actual.seconds > (samples.last?.t ?? -1) else { continue }
        aspect = Double(image.width) / Double(image.height)
        let points = try autoreleasepool { try detect(image, box: b) }
        samples.append(Sample(t: actual.seconds, joints: points))
    }
    let found = samples.filter { $0.joints.values.contains { $0[2] >= 0.55 } }.count
    guard found > 0 else { throw Failure("No clear single player. Tighten the crop or try another clip.") }
    FileHandle.standardError.write(Data("One visible pose in \(found) of \(samples.count) sampled frames. Check the overlay.\n".utf8))
    return Track(duration: duration, contact: contact, aspect: aspect, box: b, samples: samples)
}
do {
    let result = try await analyze(CommandLine.arguments)
    let encoder = JSONEncoder()
    encoder.outputFormatting = [.sortedKeys]
    FileHandle.standardOutput.write(try encoder.encode(result))
} catch {
    FileHandle.standardError.write(Data("Tracking failed: \(error)\n".utf8))
    exit(1)
}
