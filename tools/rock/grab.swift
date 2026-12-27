import AVFoundation
import AppKit
let a=CommandLine.arguments; let asset=AVURLAsset(url:URL(fileURLWithPath:a[1])); let out=a[2]; let w=Double(a[3])!
let g=AVAssetImageGenerator(asset:asset); g.appliesPreferredTrackTransform=true; g.maximumSize=CGSize(width:w,height:w)
g.requestedTimeToleranceBefore = .init(seconds:0.2,preferredTimescale:600); g.requestedTimeToleranceAfter = .init(seconds:0.2,preferredTimescale:600)
for s in a[4].split(separator:","){let t=Double(s)!; if let c=try? g.copyCGImage(at:CMTime(seconds:t,preferredTimescale:600),actualTime:nil){let r=NSBitmapImageRep(cgImage:c);try! r.representation(using:.jpeg,properties:[.compressionFactor:0.88])!.write(to:URL(fileURLWithPath:String(format:"%@/%05.1f.jpg",out,t)))}}
