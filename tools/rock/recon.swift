import Foundation
import RealityKit
import simd
// recon <images> <out dir> <detail>
let a=CommandLine.arguments
let out=URL(fileURLWithPath:a[2]); try? FileManager.default.createDirectory(at:out,withIntermediateDirectories:true)
var c=PhotogrammetrySession.Configuration(); c.sampleOrdering = a.last == "unordered" ? .unordered : .sequential; c.featureSensitivity = .high; c.isObjectMaskingEnabled=false
let d:PhotogrammetrySession.Request.Detail = ["preview":.preview,"reduced":.reduced,"medium":.medium,"full":.full,"raw":.raw][a[3]]!
let s=try PhotogrammetrySession(input:URL(fileURLWithPath:a[1]),configuration:c)
let t=Date()
Task{ do{ for try await o in s.outputs{ switch o{
 case .requestComplete(_,let r): switch r{
   case .modelFile(let u): print("model",u.path)
   case .poses(let p): var n=0; var txt=""; for (id,q) in p.posesBySample{n+=1; let u=p.urlsBySample[id]?.lastPathComponent ?? "\(id)"; let t=q.translation, r=q.rotation.vector; txt+="\(u) \(t.x) \(t.y) \(t.z) \(r.x) \(r.y) \(r.z) \(r.w)\n"}; try! txt.write(to:out.appendingPathComponent("poses.txt"),atomically:true,encoding:.utf8); print("poses",n)
   case .bounds(let b): print("bounds",b)
   default: print("other") }
 case .requestError(let r,let e): print("ERR",r,e)
 case .processingComplete: print("done",Int(Date().timeIntervalSince(t)),"s"); exit(0)
 case .invalidSample(let i,let r): print("invalid",i,r)
 case .skippedSample(let i): print("skipped",i)
 case .automaticDownsampling: print("downsampled")
 default: break }; fflush(stdout)} }catch{print("fail",error);exit(1)} }
try s.process(requests:[.poses,.bounds,.modelFile(url:out.appendingPathComponent("m.usdz"),detail:d)])
RunLoop.main.run()
